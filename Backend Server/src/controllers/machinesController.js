import Building from '../models/Building.js'
import Machine from '../models/Machine.js'
import Booking from '../models/Booking.js'
import FaultReport from '../models/FaultReport.js'
import MachineHistory from '../models/MachineHistory.js'
import InventoryPart from '../models/InventoryPart.js'
import UnattendedFlag from '../models/UnattendedFlag.js'
import User from '../models/User.js'
import ApiError from '../utils/ApiError.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { flagId, randomId } from '../utils/ids.js'
import { getSlots } from '../services/bookingService.js'
import { notify, notifyMany } from '../services/notificationService.js'
import { logActivity } from '../services/activityService.js'
import { addMinutes } from '../services/time.js'

export function machineScope(user, requestedBuildingId) {
    if (requestedBuildingId) {
        if (user.role === 'admin') return { buildingId: requestedBuildingId }
        if (user.role === 'staff' && (user.buildingIds || []).includes(requestedBuildingId)) {
        return { buildingId: requestedBuildingId }
        }
        if (user.role === 'student' && user.buildingId === requestedBuildingId) {
        return { buildingId: requestedBuildingId }
        }
        throw ApiError.forbidden('You do not have access to this building', 'BUILDING_FORBIDDEN')
    }
    if (user.role === 'admin') return {}
    if (user.role === 'staff') return { buildingId: { $in: user.buildingIds || [] } }
    return { buildingId: user.buildingId }
}

function assertMachineAccess(user, machine) {
    if (user.role === 'admin') return
    if (user.role === 'staff' && (user.buildingIds || []).includes(machine.buildingId)) return
    if (user.role === 'student' && user.buildingId === machine.buildingId) return
    throw ApiError.forbidden('You do not have access to this machine', 'MACHINE_FORBIDDEN')
}

export const listMachines = asyncHandler(async (req, res) => {
    const filter = { ...machineScope(req.user, req.query.buildingId), isRetired: { $ne: true } }
    if (req.query.type) filter.type = req.query.type
    if (req.query.status) filter.status = req.query.status
    if (req.query.includeRetired === 'true' && req.user.role === 'admin') delete filter.isRetired

    const machines = await Machine.find(filter).sort({ buildingId: 1, label: 1 }).lean()
    res.json({ data: machines.map((m) => ({ ...m, id: String(m._id) })) })
})

/** Staff/admin activity feed for every machine in scope. */
export const listMachineHistory = asyncHandler(async (req, res) => {
    const machines = await Machine.find(machineScope(req.user, req.query.buildingId))
        .select('_id')
        .lean()
    const ids = machines.map((m) => m._id)
    const filter = { machineId: { $in: ids } }
    if (req.query.type) filter.type = req.query.type
    if (req.query.days) {
        filter.date = { $gte: new Date(Date.now() - Number(req.query.days) * 86_400_000) }
    }
    const history = await MachineHistory.find(filter).sort({ date: -1 }).limit(400).lean()
    res.json({ data: history.map((h) => ({ ...h, id: String(h._id) })) })
    })

    export const getMachine = asyncHandler(async (req, res) => {
    const machine = await Machine.findById(req.params.id).lean()
    if (!machine) throw ApiError.notFound('Machine not found', 'MACHINE_NOT_FOUND')
    assertMachineAccess(req.user, machine)
    const [building, repairs] = await Promise.all([
        Building.findById(machine.buildingId).lean(),
        MachineHistory.find({ machineId: machine._id }).sort({ date: -1 }).limit(10).lean(),
    ])
    res.json({
        data: {
        ...machine,
        id: String(machine._id),
        building: building ? { id: building._id, name: building.name, opens: building.opens, closes: building.closes } : null,
        recentHistory: repairs.map((h) => ({ ...h, id: String(h._id) })),
        },
    })
})

export const createMachine = asyncHandler(async (req, res) => {
    const { buildingId, label, type, model, cycle, status, qr } = req.body
    const building = await Building.findOne({ _id: buildingId, isActive: true }).lean()
    if (!building) throw ApiError.validation({ buildingId: 'Choose a valid building' })

    const id = req.body.id || `${buildingId}-${label}`
    if (await Machine.exists({ _id: id })) {
        throw ApiError.conflict('A machine with that label already exists in this building', 'MACHINE_EXISTS', { id: 'Already exists' })
    }
    const qrValue = qr || `${buildingId}-${label}-${randomId('q').split('-')[1].slice(0, 4).toUpperCase()}`

    const machine = await Machine.create({
        _id: id,
        buildingId,
        label,
        type,
        model,
        cycle,
        status,
        qr: qrValue,
        lastServiced: new Date(),
    })
    await logActivity({ actor: req.user, buildingId, text: `Added ${type} ${label} (${id}).`, type: 'machine' })
    res.status(201).json({ data: { machine } })
})

export const updateMachine = asyncHandler(async (req, res) => {
    const machine = await Machine.findById(req.params.id)
    if (!machine) throw ApiError.notFound('Machine not found', 'MACHINE_NOT_FOUND')
    if (req.user.role !== 'admin') assertMachineAccess(req.user, machine)

    const { label, model, cycle, qr, buildingId, isRetired } = req.body
    if (buildingId && buildingId !== machine.buildingId) {
        if (req.user.role !== 'admin') throw ApiError.forbidden('Only an administrator can move a machine')
        if (!(await Building.exists({ _id: buildingId }))) {
        throw ApiError.validation({ buildingId: 'Unknown building' })
        }
        machine.buildingId = buildingId
    }
    if (label !== undefined) machine.label = label
    if (model !== undefined) machine.model = model
    if (cycle !== undefined) machine.cycle = cycle
    if (qr !== undefined) machine.qr = qr
    if (isRetired !== undefined) machine.isRetired = isRetired
    await machine.save()
    await logActivity({ actor: req.user, buildingId: machine.buildingId, text: `Updated machine ${machine.label}.`, type: 'machine' })
    res.json({ data: { machine } })
})

export const retireMachine = asyncHandler(async (req, res) => {
    const machine = await Machine.findById(req.params.id)
    if (!machine) throw ApiError.notFound('Machine not found', 'MACHINE_NOT_FOUND')

    const upcoming = await Booking.find({
        machineId: machine._id,
        status: 'upcoming',
        start: { $gte: new Date() },
    })
    for (const booking of upcoming) {
        booking.status = 'cancelled'
        booking.cancelledAt = new Date()
        booking.cancelReason = 'Machine retired'
        await booking.save()
        await notify(booking.userId, {
        title: `Booking cancelled · ${machine.label}`,
        body: `${machine.label} has been retired from service. Please choose another machine.`,
        link: '/app/board',
        kind: 'booking',
        })
    }

    machine.isRetired = true
    machine.status = 'out-of-order'
    await machine.save()
    await logActivity({ actor: req.user, buildingId: machine.buildingId, text: `Retired machine ${machine.label}.`, type: 'machine' })
    res.json({ data: { retired: true, cancelled: upcoming.length, machine } })
})

export const setMachineStatus = asyncHandler(async (req, res) => {
    const machine = await Machine.findById(req.params.id)
    if (!machine) throw ApiError.notFound('Machine not found', 'MACHINE_NOT_FOUND')
    if (req.user.role !== 'admin') assertMachineAccess(req.user, machine)

    const { status, note } = req.body
    if (['in-use', 'finished', 'reserved'].includes(status) && req.user.role !== 'admin') {
        throw ApiError.badRequest('That status is controlled by bookings, not staff', 'STATUS_MANAGED')
    }

    machine.status = status
    if (status === 'out-of-order') {
        machine.faultNote = note || machine.faultNote || 'Out of order'
        machine.outSince = new Date()
    } else if (status === 'maintenance') {
        machine.faultNote = note || 'Under maintenance'
        machine.outSince = machine.outSince || new Date()
    } else {
        machine.faultNote = null
        machine.outSince = null
        machine.startedAt = null
        machine.endsAt = null
        machine.reservedFor = null
        machine.reservedBookingId = null
        machine.endedAt = null
    }
    await machine.save()
    await logActivity({ actor: req.user, buildingId: machine.buildingId, text: `Set ${machine.label} to ${status}.`, type: 'machine' })
    res.json({ data: { machine } })
})

export const getMachineSlots = asyncHandler(async (req, res) => {
    const machine = await Machine.findById(req.params.id).lean()
    if (!machine) throw ApiError.notFound('Machine not found', 'MACHINE_NOT_FOUND')
    assertMachineAccess(req.user, machine)
    const result = await getSlots(machine._id, req.query.date)
    res.json({ data: result })
})

export const getMachineHistory = asyncHandler(async (req, res) => {
    const machine = await Machine.findById(req.params.id).lean()
    if (!machine) throw ApiError.notFound('Machine not found', 'MACHINE_NOT_FOUND')
    assertMachineAccess(req.user, machine)
    const filter = { machineId: machine._id }
    if (req.query.type) filter.type = req.query.type
    if (req.query.days) {
        filter.date = { $gte: new Date(Date.now() - Number(req.query.days) * 86_400_000) }
    }
    const history = await MachineHistory.find(filter).sort({ date: -1 }).limit(200).lean()
    res.json({ data: history.map((h) => ({ ...h, id: String(h._id) })) })
})

export const logRepair = asyncHandler(async (req, res) => {
    const machine = await Machine.findById(req.params.id)
    if (!machine) throw ApiError.notFound('Machine not found', 'MACHINE_NOT_FOUND')
    if (req.user.role !== 'admin') assertMachineAccess(req.user, machine)

    const { workPerformed, hoursSpent, parts, reportIds, downtime, returnToService = true } = req.body
    const partDocs = []

    for (const part of parts) {
        const updated = await InventoryPart.findOneAndUpdate(
        { _id: part.partId, qty: { $gte: part.qty } },
        { $inc: { qty: -part.qty } },
        { new: true },
        )
        if (!updated) {
        throw ApiError.validation({ parts: `Not enough stock for part ${part.partId}` })
        }
        partDocs.push(updated)
        if (updated.qty <= updated.reorder) {
        const staff = await User.find({ role: 'staff', buildingIds: machine.buildingId }).lean()
        await notifyMany(staff.map((s) => s._id), {
            title: `Low stock · ${updated.name}`,
            body: `${updated.name} is at ${updated.qty} (reorder at ${updated.reorder}).`,
            link: '/staff/inventory',
            kind: 'inventory',
        })
        }
    }

    const partsLabel = partDocs.length
        ? partDocs.map((p) => `${p.name} ×${parts.find((x) => x.partId === p._id)?.qty || 1}`).join(', ')
        : '—'

    await MachineHistory.create({
        machineId: machine._id,
        buildingId: machine.buildingId,
        date: new Date(),
        type: 'Repair',
        details: workPerformed,
        parts: partsLabel,
        by: req.user.name,
        downtime: downtime || `${hoursSpent} h`,
    })

    machine.lastServiced = new Date()
    if (returnToService !== false) {
        machine.status = 'available'
        machine.faultNote = null
        machine.outSince = null
        machine.startedAt = null
        machine.endsAt = null
        machine.reservedFor = null
        machine.reservedBookingId = null
        machine.endedAt = null
    }
    await machine.save()

    const reports = returnToService === false
        ? []
        : await FaultReport.find({
            machineId: machine._id,
            ...(reportIds?.length ? { _id: { $in: reportIds } } : { status: { $in: ['confirmed', 'in-repair'] } }),
            status: { $ne: 'resolved' },
        })
    for (const report of reports) {
        report.status = 'resolved'
        report.staffNote = workPerformed
        report.resolvedAt = new Date()
        report.resolvedBy = req.user._id
        await report.save()
        await notify(report.userId, {
        title: `Fault fixed · ${machine.label}`,
        body: 'The machine you reported has been repaired and is back in service.',
        link: '/app/history',
        kind: 'report',
        })
    }

    await logActivity({
        actor: req.user,
        buildingId: machine.buildingId,
        text: `Logged a repair on ${machine.label}: ${workPerformed.slice(0, 60)}.`,
        type: 'repair',
    })

    res.status(201).json({
        data: {
        machine,
        parts: partDocs,
        returnedToService: returnToService !== false,
        resolvedReports: reports.map((r) => r.reportNo),
        },
    })
})

export const flagMachine = asyncHandler(async (req, res) => {
    const machine = await Machine.findById(req.params.id)
    if (!machine) throw ApiError.notFound('Machine not found', 'MACHINE_NOT_FOUND')
    assertMachineAccess(req.user, machine)
    if (req.user.role !== 'student') throw ApiError.forbidden('Only students can flag laundry')
    if (machine.status !== 'finished') {
        throw new ApiError(409, 'You can only flag a machine whose cycle has finished', 'MACHINE_RUNNING')
    }

    const existing = await Booking.exists({ machineId: machine._id, status: 'completed' })
    if (!existing) throw new ApiError(409, 'No completed cycle was found for this machine', 'NO_CYCLE')

    if (await UnattendedFlag.exists({ machineId: machine._id, status: 'open' })) {
        throw new ApiError(409, 'This load has already been flagged', 'ALREADY_FLAGGED')
    }

    const lastBooking = await Booking.findOne({
        machineId: machine._id,
        status: { $in: ['completed', 'checked-in'] },
    }).sort({ start: -1 })

    const flag = await UnattendedFlag.create({
        _id: await flagId(),
        machineId: machine._id,
        buildingId: machine.buildingId,
        flaggedBy: req.user._id,
        ownerId: lastBooking?.userId || null,
        at: new Date(),
        escalatedAt: addMinutes(new Date(), 15),
        status: 'open',
        note: req.body.note || '',
    })

    if (lastBooking?.userId) {
        await notify(lastBooking.userId, {
        title: `Please collect your laundry · ${machine.label}`,
        body: `Your cycle ended and the load is still in ${machine.label}. Please collect it now.`,
        link: '/app/bookings',
        kind: 'flag',
        })
    }
    const building = await Building.findById(machine.buildingId).lean()
    await notifyMany(building?.staffIds || [], {
        title: `Unattended laundry flag · ${machine.label}`,
        body: `A student flagged an uncollected load in Building ${machine.buildingId}.`,
        link: '/staff/live',
        kind: 'flag',
    })

    res.status(201).json({ data: { flag } })
})
