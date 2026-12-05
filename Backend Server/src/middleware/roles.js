import ApiError from '../utils/ApiError.js'

/** Require one of the given roles. Must run after `protect`. */
export function authorize(...roles) {
    return (req, _res, next) => {
        if (!req.user) return next(ApiError.unauthorized())
        if (!roles.includes(req.user.role)) {
        return next(ApiError.forbidden(`This action requires one of: ${roles.join(', ')}`))
        }
        return next()
    }
}

/** True when the user may act on the given building. */
export function canAccessBuilding(user, buildingId) {
    if (!user) return false
    if (user.role === 'admin') return true
    if (user.role === 'staff') return (user.buildingIds || []).includes(buildingId)
    return user.buildingId === buildingId
}

/** Throw 403 unless the user may act on the given building. */
export function assertBuildingAccess(user, buildingId) {
    if (!canAccessBuilding(user, buildingId)) {
        throw ApiError.forbidden('You do not have access to this building', 'BUILDING_FORBIDDEN')
    }
}

/** Staff buildings, or every building for admins. */
export function scopedBuildingIds(user, requested) {
    if (requested) {
        assertBuildingAccess(user, requested)
        return [requested]
    }
    if (user.role === 'admin') return null // null = all
    if (user.role === 'staff') return user.buildingIds || []
    return user.buildingId ? [user.buildingId] : []
}

export default authorize
