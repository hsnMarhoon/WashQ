import UnattendedFlag from '../models/UnattendedFlag.js'
import { assertBuildingAccess, scopedBuildingIds } from '../middleware/roles.js'
import { notify } from '../services/notificationService.js'
import { logActivity } from '../services/activityService.js'
import ApiError from '../utils/ApiError.js'
import { asyncHandler } from '../utils/asyncHandler.js'

async function load(req) {
  const flag = await UnattendedFlag.findById(req.params.id)
  if (!flag) throw ApiError.notFound('Flag not found', 'FLAG_NOT_FOUND')
  assertBuildingAccess(req.user, flag.buildingId)
  return flag
}

export const listFlags = asyncHandler(async (req, res) => {
  const { buildingId, status, page, limit } = req.query
  const ids = scopedBuildingIds(req.user, buildingId)
  const filter = ids ? { buildingId: { $in: ids } } : {}
  if (status) filter.status = status
  const data = await UnattendedFlag.find(filter).sort({ at: -1, _id: -1 })
    .skip((page - 1) * limit).limit(limit)
  res.json({ data })
})

export const getFlag = asyncHandler(async (req, res) => {
  res.json({ data: { flag: await load(req) } })
})

export const resolveFlag = asyncHandler(async (req, res) => {
  const item = await load(req)
  const { reason, note } = req.body
  const flag = await UnattendedFlag.findOneAndUpdate(
    { _id: item._id, status: 'open' },
    { $set: {
      status: 'resolved', resolution: reason, resolutionNote: note,
      resolvedAt: new Date(), resolvedBy: req.user._id,
    } },
    { new: true, runValidators: true },
  )
  if (!flag) throw ApiError.conflict('Flag already resolved', 'FLAG_STATE')
  await logActivity({
    actor: req.user, buildingId: flag.buildingId, type: 'flag',
    text: `Resolved unattended laundry flag for ${flag.machineId}: ${reason}.`,
  })
  await notify(flag.ownerId, {
    title: 'Unattended laundry flag resolved',
    body: note ? `${reason}. ${note}` : reason,
    kind: 'flag',
    link: '/app/bookings',
  })
  res.json({ data: { flag } })
})
