import FaultReport from '../models/FaultReport.js'
import Machine from '../models/Machine.js'
import MachineHistory from '../models/MachineHistory.js'
import Booking from '../models/Booking.js'
import User from '../models/User.js'
import ApiError from '../utils/ApiError.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { paginate } from '../validators/common.js'
import { reportId } from '../utils/ids.js'
import { notify } from '../services/notificationService.js'
import { logActivity } from '../services/activityService.js'

function accessFilter(user) {
  if (user.role === 'admin') return {}
  if (user.role === 'staff') return { buildingId: { $in: user.buildingIds || [] } }
  return { userId: user._id }
}

function assertReportAccess(user, report) {
  if (user.role === 'admin') return
  if (user.role === 'staff' && (user.buildingIds || []).includes(report.buildingId)) return
  if (user.role === 'student' && report.userId === user._id) return
  throw ApiError.forbidden('You do not have access to this report', 'REPORT_FORBIDDEN')
}

export const listReports = asyncHandler(async (req, res) => {
  const { page, limit, status, category, machineId, search, mine } = req.query
  const filter = { ...accessFilter(req.user) }
  if (req.user.role !== 'student' && mine === 'true') filter.userId = req.user._id
  if (status && status !== 'all') filter.status = status
  if (category) filter.category = category
  if (machineId) filter.machineId = machineId
  if (search) {
    filter.$or = [
      { reportNo: { $regex: search, $options: 'i' } },
      { description: { $regex: search, $options: 'i' } },
      { category: { $regex: search, $options: 'i' } },
    ]
  }

  const [total, reports] = await Promise.all([
    FaultReport.countDocuments(filter),
    FaultReport.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
  ])

  const [machines, users] = await Promise.all([
    Machine.find({ _id: { $in: [...new Set(reports.map((r) => r.machineId))] } }).lean(),
    User.find({ _id: { $in: [...new Set(reports.map((r) => r.userId))] } }).lean(),
  ])
  const machineById = new Map(machines.map((m) => [m._id, m]))
  const userById = new Map(users.map((u) => [u._id, u]))

  res.json({
    data: reports.map((report) => ({
      ...report,
      id: String(report._id),
      machine: machineById.get(report.machineId)
        ? { id: report.machineId, label: machineById.get(report.machineId).label, type: machineById.get(report.machineId).type }
        : null,
      reporter: userById.get(report.userId)
        ? { id: report.userId, name: userById.get(report.userId).name }
        : null,
    })),
    pagination: paginate(page, limit, total),
  })
})

export const getReport = asyncHandler(async (req, res) => {
  const report = await FaultReport.findById(req.params.id).lean()
  if (!report) throw ApiError.notFound('Report not found', 'REPORT_NOT_FOUND')
  assertReportAccess(req.user, report)

  const [machine, reporter, repairs] = await Promise.all([
    Machine.findById(report.machineId).lean(),
    User.findById(report.userId).lean(),
    MachineHistory.find({ machineId: report.machineId, type: 'Repair' })
      .sort({ date: -1 })
      .limit(5)
      .lean(),
  ])

  res.json({
    data: {
      ...report,
      id: String(report._id),
      machine: machine ? { id: machine._id, label: machine.label, type: machine.type } : null,
      reporter: reporter ? { id: reporter._id, name: reporter.name, email: reporter.email } : null,
      recentRepairs: repairs.map((r) => ({ ...r, id: String(r._id) })),
    },
  })
})

export const createReport = asyncHandler(async (req, res) => {
  const machine = await Machine.findById(req.body.machineId)
  if (!machine) throw ApiError.notFound('Machine not found', 'MACHINE_NOT_FOUND')
  if (req.user.role !== 'admin' && !(req.user.role === 'staff'
    ? (req.user.buildingIds || []).includes(machine.buildingId)
    : req.user.buildingId === machine.buildingId)) {
    throw ApiError.forbidden('You can only report machines in your building', 'MACHINE_FORBIDDEN')
  }

  const { id, reportNo } = await reportId()
  const report = await FaultReport.create({
    _id: id,
    reportNo,
    machineId: machine._id,
    buildingId: machine.buildingId,
    userId: req.user._id,
    category: req.body.category,
    description: req.body.description,
    photoName: req.body.photoName,
  })

  machine.status = 'out-of-order'
  machine.faultNote = `Reported: ${req.body.category.toLowerCase()}. Awaiting triage.`
  machine.outSince = new Date()
  await machine.save()

  const staff = await User.find({ role: 'staff', buildingIds: machine.buildingId }).lean()
  await Promise.all(
    staff.map((member) =>
      notify(member._id, {
        title: `New fault report · ${machine.label}`,
        body: `A student reported “${req.body.category}” in Building ${machine.buildingId}.`,
        link: '/staff/reports',
        kind: 'report',
      }),
    ),
  )
  await logActivity({
    actor: req.user,
    buildingId: machine.buildingId,
    text: `Reported ${req.body.category.toLowerCase()} on ${machine.label} (${reportNo}).`,
    type: 'report',
  })

  res.status(201).json({ data: { report } })
})

async function loadForStaff(req, res) {
  const report = await FaultReport.findById(req.params.id)
  if (!report) throw ApiError.notFound('Report not found', 'REPORT_NOT_FOUND')
  if (req.user.role !== 'admin' && !(req.user.buildingIds || []).includes(report.buildingId)) {
    throw ApiError.forbidden('You do not have access to this report', 'BUILDING_FORBIDDEN')
  }
  const machine = await Machine.findById(report.machineId)
  return { report, machine }
}

export const confirmReport = asyncHandler(async (req, res) => {
  const { report, machine } = await loadForStaff(req, res)
  if (!['open', 'confirmed'].includes(report.status)) {
    throw new ApiError(409, 'Only open reports can be confirmed', 'REPORT_STATE')
  }

  report.status = 'confirmed'
  report.confirmedAt ??= new Date()
  report.priority = req.body.priority
  report.staffNote = req.body.staffNote || report.staffNote
  await report.save()

  let cancelledBookings = 0
  if (machine) {
    machine.status = 'out-of-order'
    machine.faultNote = `Confirmed: ${report.category}. Awaiting repair.`
    machine.outSince = machine.outSince || new Date()
    await machine.save()

    const affected = await Booking.find({
      machineId: machine._id,
      status: 'upcoming',
      start: { $gte: new Date() },
    })
    for (const booking of affected) {
      booking.status = 'cancelled'
      booking.cancelledAt = new Date()
      booking.cancelReason = 'Machine taken out of service'
      await booking.save()
      await notify(booking.userId, {
        title: `Booking cancelled · ${machine.label}`,
        body: `${machine.label} was taken out of service for a confirmed fault (${report.reportNo}). Please book another slot.`,
        link: '/app/board',
        kind: 'booking',
      })
    }
    cancelledBookings = affected.length

    await MachineHistory.create({
      machineId: machine._id,
      buildingId: machine.buildingId,
      date: new Date(),
      type: 'Report',
      details: `${report.category} (confirmed, ${req.body.priority})`,
      by: req.user.name,
      reportId: report._id,
    })
  }

  await notify(report.userId, {
    title: `Report confirmed · ${machine?.label || report.machineId}`,
    body: `Your report ${report.reportNo} was confirmed and is queued for repair.`,
    link: '/app/history',
    kind: 'report',
  })
  await logActivity({
    actor: req.user,
    buildingId: report.buildingId,
    text: `Confirmed ${report.reportNo} (${req.body.priority}).`,
    type: 'report',
  })

  res.json({ data: { report, cancelledBookings } })
})

export const dismissReport = asyncHandler(async (req, res) => {
  const { report, machine } = await loadForStaff(req, res)
  if (!['open', 'confirmed'].includes(report.status)) {
    throw new ApiError(409, 'Only open reports can be dismissed', 'REPORT_STATE')
  }

  report.status = 'dismissed'
  report.dismissReason = req.body.reason
  report.staffNote = req.body.staffNote || report.staffNote
  await report.save()

  if (machine && machine.status === 'out-of-order') {
    const stillOpen = await FaultReport.exists({
      machineId: machine._id,
      status: { $in: ['open', 'confirmed', 'in-repair'] },
    })
    if (!stillOpen) {
      machine.status = 'available'
      machine.faultNote = null
      machine.outSince = null
      await machine.save()
    }
  }

  await notify(report.userId, {
    title: `Report closed · ${machine?.label || report.machineId}`,
    body: `Your report ${report.reportNo} was dismissed: ${req.body.reason}`,
    link: '/app/history',
    kind: 'report',
  })
  await logActivity({
    actor: req.user,
    buildingId: report.buildingId,
    text: `Dismissed ${report.reportNo}: ${req.body.reason}.`,
    type: 'report',
  })

  res.json({ data: { report } })
})

export const setReportStatus = asyncHandler(async (req, res) => {
  const { report, machine } = await loadForStaff(req, res)
  if (report.status === 'dismissed') {
    throw new ApiError(409, 'A dismissed report cannot change status', 'REPORT_STATE')
  }

  report.status = req.body.status
  if (req.body.staffNote) report.staffNote = req.body.staffNote
  if (req.body.status === 'resolved') {
    report.resolvedAt = new Date()
    report.resolvedBy = req.user._id
  }
  await report.save()

  if (req.body.status === 'resolved' && machine) {
    const stillOpen = await FaultReport.exists({
      machineId: machine._id,
      status: { $in: ['open', 'confirmed', 'in-repair'] },
    })
    if (!stillOpen) {
      machine.status = 'available'
      machine.faultNote = null
      machine.outSince = null
      await machine.save()
    }
  }

  await notify(report.userId, {
    title: `Report updated · ${machine?.label || report.machineId}`,
    body: `${report.reportNo} is now ${req.body.status}.`,
    link: '/app/history',
    kind: 'report',
  })
  res.json({ data: { report } })
})
