import ActivityLog from '../models/ActivityLog.js'
import { scopedBuildingIds } from '../middleware/roles.js'
import { paginate } from '../validators/common.js'

export function logActivity({ actor, buildingId = null, text, type }) {
  return ActivityLog.create({
    by: actor?.name || actor?.fullName || 'System',
    byId: actor?._id || null,
    buildingId,
    text,
    type,
  })
}

export async function activityFeed(user, { buildingId, page, limit }) {
  const ids = scopedBuildingIds(user, buildingId)
  const filter = ids ? { buildingId: { $in: ids } } : {}
  const [rows, total] = await Promise.all([
    ActivityLog.find(filter).sort({ at: -1, _id: -1 }).skip((page - 1) * limit).limit(limit),
    ActivityLog.countDocuments(filter),
  ])
  return { data: rows, pagination: paginate(page, limit, total) }
}
