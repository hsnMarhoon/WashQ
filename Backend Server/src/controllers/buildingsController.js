import Building from '../models/Building.js'
import Machine from '../models/Machine.js'
import User from '../models/User.js'
import ApiError from '../utils/ApiError.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { logActivity } from '../services/activityService.js'

async function syncStaff(buildingId, staffIds) {
    await User.updateMany(
        { role: 'staff', buildingIds: buildingId },
        { $pull: { buildingIds: buildingId } },
    )
    if (staffIds?.length) {
        await User.updateMany(
        { _id: { $in: staffIds }, role: 'staff' },
        { $addToSet: { buildingIds: buildingId } },
        )
    }
}

export const listBuildings = asyncHandler(async (req, res) => {
    const filter = {}
    const includeInactive = req.query.includeInactive === 'true' && req.user?.role === 'admin'
    if (!includeInactive) filter.isActive = true
    const buildings = await Building.find(filter).sort({ _id: 1 }).lean()
    res.json({ data: buildings.map((b) => ({ ...b, id: String(b._id) })) })
    })

    export const getBuilding = asyncHandler(async (req, res) => {
    const building = await Building.findById(req.params.id).lean()
    if (!building) throw ApiError.notFound('Building not found', 'BUILDING_NOT_FOUND')
    const [machines, staff] = await Promise.all([
        Machine.find({ buildingId: building._id, isRetired: { $ne: true } }).lean(),
        User.find({ _id: { $in: building.staffIds || [] } }).lean(),
    ])
    res.json({
        data: {
        ...building,
        id: String(building._id),
        machines: machines.map((m) => ({ ...m, id: String(m._id) })),
        staff: staff.map((u) => ({ id: u._id, name: u.name, fullName: u.fullName, email: u.email })),
        },
    })
})

export const createBuilding = asyncHandler(async (req, res) => {
    const { id, name, location, opens, closes, staffIds = [] } = req.body
    if (await Building.exists({ _id: id })) {
        throw ApiError.conflict('A building with that code already exists', 'BUILDING_EXISTS', { id: 'Already exists' })
    }
    if (opens >= closes && closes !== '24:00') {
        throw ApiError.validation({ closes: 'Closing time must be after opening time' })
    }

    const building = await Building.create({
        _id: id,
        name,
        location,
        opens,
        closes,
        staffIds,
        createdBy: req.user._id,
    })
    if (staffIds.length) {
        const found = await User.countDocuments({ _id: { $in: staffIds }, role: 'staff' })
        if (found !== staffIds.length) {
        await Building.deleteOne({ _id: id })
        throw ApiError.validation({ staffIds: 'One or more staff accounts do not exist' })
        }
    }
    await syncStaff(id, staffIds)
    await logActivity({ actor: req.user, buildingId: id, text: `Created ${name} (${id}).`, type: 'building' })
    res.status(201).json({ data: { building } })
})

export const updateBuilding = asyncHandler(async (req, res) => {
    const building = await Building.findById(req.params.id)
    if (!building) throw ApiError.notFound('Building not found', 'BUILDING_NOT_FOUND')

    const { name, location, opens, closes, staffIds, isActive } = req.body
    const nextOpens = opens ?? building.opens
    const nextCloses = closes ?? building.closes
    if (nextOpens >= nextCloses && nextCloses !== '24:00') {
        throw ApiError.validation({ closes: 'Closing time must be after opening time' })
    }

    if (name !== undefined) building.name = name
    if (location !== undefined) building.location = location
    if (opens !== undefined) building.opens = opens
    if (closes !== undefined) building.closes = closes
    if (staffIds !== undefined) building.staffIds = staffIds
    if (isActive !== undefined) building.isActive = isActive

    await building.save()
    if (staffIds !== undefined) await syncStaff(building._id, staffIds)
    await logActivity({ actor: req.user, buildingId: building._id, text: `Updated ${building.name}.`, type: 'building' })
    res.json({ data: { building } })
})

export const removeBuilding = asyncHandler(async (req, res) => {
    const building = await Building.findById(req.params.id)
    if (!building) throw ApiError.notFound('Building not found', 'BUILDING_NOT_FOUND')

    const machineCount = await Machine.countDocuments({ buildingId: building._id, isRetired: { $ne: true } })
    if (machineCount > 0) {
        throw ApiError.conflict(
        `Remove or retire the ${machineCount} machine(s) in this building first`,
        'BUILDING_NOT_EMPTY',
        { machines: machineCount },
        )
    }

    building.isActive = false
    await building.save()
    await logActivity({ actor: req.user, buildingId: building._id, text: `Removed ${building.name}.`, type: 'building' })
    res.json({ data: { removed: true, building } })
})

export const updateRules = asyncHandler(async (req, res) => {
    const building = await Building.findById(req.params.id)
    if (!building) throw ApiError.notFound('Building not found', 'BUILDING_NOT_FOUND')

    const { opens, closes, ...rules } = req.body
    const nextOpens = opens ?? building.opens
    const nextCloses = closes ?? building.closes
    if (nextOpens >= nextCloses && nextCloses !== '24:00') {
        throw ApiError.validation({ closes: 'Closing time must be after opening time' })
    }

    building.opens = nextOpens
    building.closes = nextCloses
    building.rules = { ...building.rules.toObject(), ...rules }
    await building.save()
    await logActivity({ actor: req.user, buildingId: building._id, text: `Updated booking rules for ${building.name}.`, type: 'building' })
    res.json({ data: { building } })
})

export const updatePenalties = asyncHandler(async (req, res) => {
    const building = await Building.findById(req.params.id)
    if (!building) throw ApiError.notFound('Building not found', 'BUILDING_NOT_FOUND')

    building.penalties = { ...building.penalties.toObject(), ...req.body }
    await building.save()
    await logActivity({ actor: req.user, buildingId: building._id, text: `Updated penalties for ${building.name}.`, type: 'building' })
    res.json({ data: { building } })
})

export const listBuildingStaff = asyncHandler(async (req, res) => {
    const building = await Building.findById(req.params.id).lean()
    if (!building) throw ApiError.notFound('Building not found', 'BUILDING_NOT_FOUND')
    const staff = await User.find({ _id: { $in: building.staffIds || [] } }).lean()
    res.json({ data: staff.map((u) => ({ id: u._id, name: u.name, fullName: u.fullName, email: u.email })) })
})
