import Announcement from '../models/Announcement.js'
import Building from '../models/Building.js'
import { assertBuildingAccess, scopedBuildingIds } from '../middleware/roles.js'
import ApiError from '../utils/ApiError.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { randomId } from '../utils/ids.js'
import { cancelOverlappingBookings } from '../services/bookingDisruptionService.js'
import { logActivity } from '../services/activityService.js'

function serialize(item, ids) {
  const data = item.toJSON()
  if (ids) data.buildingIds = data.buildingIds.filter((id) => ids.includes(id))
  return data
}

async function load(id) {
  const item = await Announcement.findById(id)
  if (!item) throw ApiError.notFound('Announcement not found', 'ANNOUNCEMENT_NOT_FOUND')
  return item
}

async function audit(req, item, verb) {
  await Promise.all(item.buildingIds.map((buildingId) => logActivity({
    actor: req.user, buildingId, type: 'announcement',
    text: `${verb} announcement “${item.title}”.`,
  })))
}

export const listAnnouncements = asyncHandler(async (req, res) => {
  const { buildingId, active, status, page, limit } = req.query
  const ids = scopedBuildingIds(req.user, buildingId)
  const filter = ids ? { buildingIds: { $in: ids } } : {}
  const now = new Date()
  const visible = { status: { $ne: 'expired' }, start: { $lte: now }, end: { $gt: now } }
  if (req.user.role === 'student' || active === 'true') {
    filter.$and = [visible]
  } else if (active === 'false') {
    filter.$nor = [visible]
  }
  if (status) filter.status = status
  const rows = await Announcement.find(filter).sort({ start: -1, _id: -1 })
    .skip((page - 1) * limit).limit(limit)
  res.json({ data: rows.map((item) => serialize(item, ids)) })
})

export const getAnnouncement = asyncHandler(async (req, res) => {
  const item = await load(req.params.id)
  const ids = scopedBuildingIds(req.user)
  if (ids && !item.buildingIds.some((id) => ids.includes(id))) {
    throw ApiError.forbidden('No assigned building is listed', 'BUILDING_FORBIDDEN')
  }
  const now = new Date()
  if (req.user.role === 'student' && (item.status === 'expired' || item.start > now || item.end <= now)) {
    throw ApiError.notFound('Announcement not found', 'ANNOUNCEMENT_NOT_FOUND')
  }
  res.json({ data: { announcement: serialize(item, ids) } })
})

export const createAnnouncement = asyncHandler(async (req, res) => {
  const { start, end, blockBookings } = req.body
  const buildingIds = [...new Set(req.body.buildingIds)]
  for (const id of buildingIds) assertBuildingAccess(req.user, id)
  const buildings = await Building.countDocuments({ _id: { $in: buildingIds }, isActive: true })
  if (buildings !== buildingIds.length) throw ApiError.validation({ buildingIds: 'Choose active buildings' })
  const now = new Date()
  if (end <= now) throw ApiError.validation({ end: 'Choose a future end time' })
  const announcement = await Announcement.create({
    _id: randomId('a'), ...req.body, buildingIds,
    status: start > now ? 'scheduled' : 'live',
    authorId: req.user._id,
  })
  const cancelledBookings = blockBookings ? await cancelOverlappingBookings(
    { buildingId: { $in: buildingIds } }, start, end, 'Laundry room closed',
  ) : 0
  await audit(req, announcement, 'Published')
  res.status(201).json({ data: { announcement, cancelledBookings } })
})

export const endAnnouncement = asyncHandler(async (req, res) => {
  const item = await load(req.params.id)
  for (const id of item.buildingIds) assertBuildingAccess(req.user, id)
  // Keep the original window for audit. Expired status immediately clears booking restrictions.
  const announcement = await Announcement.findOneAndUpdate(
    { _id: item._id, status: { $ne: 'expired' } }, { $set: { status: 'expired' } }, { new: true },
  )
  if (!announcement) throw ApiError.conflict('Announcement already ended', 'ANNOUNCEMENT_STATE')
  await audit(req, announcement, 'Ended')
  res.json({ data: { announcement } })
})

export const deleteAnnouncement = asyncHandler(async (req, res) => {
  const item = await Announcement.findByIdAndDelete(req.params.id)
  if (!item) throw ApiError.notFound('Announcement not found', 'ANNOUNCEMENT_NOT_FOUND')
  await audit(req, item, 'Deleted')
  res.json({ data: { removed: true } })
})
