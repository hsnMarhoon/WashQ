import Maintenance from '../models/Maintenance.js'
import Machine from '../models/Machine.js'
import { assertBuildingAccess, scopedBuildingIds } from '../middleware/roles.js'
import ApiError from '../utils/ApiError.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { randomId } from '../utils/ids.js'
import { addMinutes } from '../services/time.js'
import { logActivity } from '../services/activityService.js'
import { cancelOverlappingBookings } from '../services/bookingDisruptionService.js'

const active = ['scheduled', 'in-progress']

async function load(req) {
  const maintenance = await Maintenance.findById(req.params.id)
  if (!maintenance) throw ApiError.notFound('Maintenance not found', 'MAINTENANCE_NOT_FOUND')
  assertBuildingAccess(req.user, maintenance.buildingId)
  return maintenance
}

async function assertWindow(machineId, start, duration, excludedId) {
  if (start <= new Date()) throw ApiError.validation({ start: 'Choose a future start time' })
  const end = addMinutes(start, duration)
  const conflict = await Maintenance.exists({
    machineId,
    ...(excludedId ? { _id: { $ne: excludedId } } : {}),
    status: { $in: active },
    start: { $lt: end },
    $expr: { $gt: [{ $add: ['$start', { $multiply: ['$duration', 60_000] }] }, start] },
  })
  if (conflict) throw ApiError.conflict('This window overlaps another maintenance block', 'MAINTENANCE_OVERLAP')
  return end
}

async function applyBlock(req, maintenance, end, verb) {
  const cancelledBookings = await cancelOverlappingBookings(
    { machineId: maintenance.machineId }, maintenance.start, end, 'Machine scheduled for maintenance',
  )
  await logActivity({
    actor: req.user, buildingId: maintenance.buildingId, type: 'maintenance',
    text: `${verb} maintenance for ${maintenance.machineId}.`,
  })
  return { maintenance, cancelledBookings, movedBookings: 0 }
}

export const listMaintenance = asyncHandler(async (req, res) => {
  const { buildingId, machineId, from, to, status } = req.query
  const ids = scopedBuildingIds(req.user, buildingId)
  const filter = ids ? { buildingId: { $in: ids } } : {}
  if (machineId) filter.machineId = machineId
  if (status) filter.status = status
  if (to) filter.start = { $lt: to }
  if (from) filter.$expr = { $gt: [{ $add: ['$start', { $multiply: ['$duration', 60_000] }] }, from] }
  const data = await Maintenance.find(filter).sort({ start: 1, _id: 1 })
  res.json({ data })
})

export const getMaintenance = asyncHandler(async (req, res) => {
  res.json({ data: { maintenance: await load(req) } })
})

export const createMaintenance = asyncHandler(async (req, res) => {
  const { machineId, start, duration, note } = req.body
  const machine = await Machine.findById(machineId).lean()
  if (!machine || machine.isRetired) throw ApiError.notFound('Machine not found', 'MACHINE_NOT_FOUND')
  assertBuildingAccess(req.user, machine.buildingId)
  const end = await assertWindow(machineId, start, duration)
  const maintenance = await Maintenance.create({
    _id: randomId('m'), machineId, buildingId: machine.buildingId, start, duration, note,
    createdBy: req.user._id,
  })
  res.status(201).json({ data: await applyBlock(req, maintenance, end, 'Scheduled') })
})

export const updateMaintenance = asyncHandler(async (req, res) => {
  const previous = await load(req)
  if (!active.includes(previous.status)) throw ApiError.conflict('This block is closed', 'MAINTENANCE_STATE')
  const { start = previous.start, duration = previous.duration, status = previous.status } = req.body
  const rescheduled = req.body.start !== undefined || req.body.duration !== undefined
  if (rescheduled && status !== 'scheduled') {
    throw ApiError.validation({ status: 'Only scheduled blocks can change time' })
  }
  const end = rescheduled ? await assertWindow(previous.machineId, start, duration, previous._id) : null
  const maintenance = await Maintenance.findOneAndUpdate(
    { _id: previous._id, updatedAt: previous.updatedAt, status: previous.status },
    { $set: req.body },
    { new: true, runValidators: true },
  )
  if (!maintenance) throw ApiError.conflict('Maintenance changed. Reload and try again', 'MAINTENANCE_STATE')
  if (end) return res.json({ data: await applyBlock(req, maintenance, end, 'Updated') })
  await logActivity({
    actor: req.user, buildingId: maintenance.buildingId, type: 'maintenance',
    text: `Updated maintenance for ${maintenance.machineId}.`,
  })
  res.json({ data: { maintenance, cancelledBookings: 0, movedBookings: 0 } })
})

export const cancelMaintenance = asyncHandler(async (req, res) => {
  const previous = await load(req)
  const maintenance = await Maintenance.findOneAndUpdate(
    { _id: previous._id, status: { $in: active } },
    { $set: { status: 'cancelled' } },
    { new: true },
  )
  if (!maintenance) throw ApiError.conflict('This block is closed', 'MAINTENANCE_STATE')
  await logActivity({
    actor: req.user, buildingId: maintenance.buildingId, type: 'maintenance',
    text: `Cancelled maintenance for ${maintenance.machineId}.`,
  })
  res.json({ data: { maintenance } })
})
