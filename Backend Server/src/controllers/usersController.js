import crypto from 'node:crypto'
import User from '../models/User.js'
import Building from '../models/Building.js'
import config from '../config/env.js'
import ApiError from '../utils/ApiError.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { randomId } from '../utils/ids.js'
import { paginate } from '../validators/common.js'
import { displayName } from './authController.js'
import { logActivity } from '../services/activityService.js'

const tempPassword = () => `Wq${crypto.randomInt(100000, 999999)}a`

async function syncStaffBuildings(staffId, buildingIds) {
    await Building.updateMany({ staffIds: staffId }, { $pull: { staffIds: staffId } })
    if (buildingIds?.length) {
        await Building.updateMany({ _id: { $in: buildingIds } }, { $addToSet: { staffIds: staffId } })
    }
}

export const directory = asyncHandler(async (req, res) => {
    let filter
    if (req.user.role === 'admin') {
        filter = {}
    } else if (req.user.role === 'staff') {
        const ids = req.user.buildingIds || []
        filter = {
        $or: [
            { role: 'student', buildingId: { $in: ids } },
            { role: 'staff', buildingIds: { $in: ids } },
            { role: 'admin' },
        ],
        }
    } else {
        filter = {
        $or: [
            { role: 'student', buildingId: req.user.buildingId },
            { role: 'staff', buildingIds: req.user.buildingId },
        ],
        }
    }

    const users = await User.find(filter)
        .select('fullName name email role studentId buildingId buildingIds room status strikes suspendedUntil')
        .sort({ role: 1, fullName: 1 })
        .limit(500)
        .lean()

    res.json({ data: users.map((u) => ({ ...u, id: String(u._id) })) })
})

export const listUsers = asyncHandler(async (req, res) => {
    const { page, limit, role, status, buildingId, search } = req.query
    const filter = {}
    if (role) filter.role = role
    if (status) filter.status = status
    if (buildingId) {
        filter.$or = [{ buildingId }, { buildingIds: buildingId }]
    }
    if (search) {
        filter.$and = [
        {
            $or: [
            { fullName: { $regex: search, $options: 'i' } },
            { email: { $regex: search, $options: 'i' } },
            { studentId: { $regex: search, $options: 'i' } },
            ],
        },
        ]
    }

    const [total, users] = await Promise.all([
        User.countDocuments(filter),
        User.find(filter)
        .sort({ role: 1, fullName: 1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
    ])

    res.json({
        data: users.map((u) => ({ ...u, id: String(u._id) })),
        pagination: paginate(page, limit, total),
    })
})

export const getUser = asyncHandler(async (req, res) => {
    const user = await User.findById(req.params.id).lean()
    if (!user) throw ApiError.notFound('User not found', 'USER_NOT_FOUND')
    res.json({ data: { ...user, id: String(user._id) } })
})

export const createUser = asyncHandler(async (req, res) => {
    const { fullName, email, role, studentId, buildingId, buildingIds = [], room } = req.body
    if (await User.exists({ email })) {
        throw ApiError.conflict('Email already registered', 'EMAIL_TAKEN', { email: 'Already registered' })
    }
    if (studentId && (await User.exists({ studentId }))) {
        throw ApiError.conflict('Student ID already registered', 'STUDENT_ID_TAKEN', {
        studentId: 'Already registered',
        })
    }
    if (role === 'student' && buildingId && !(await Building.exists({ _id: buildingId }))) {
        throw ApiError.validation({ buildingId: 'Unknown building' })
    }

    const plain = req.body.password || tempPassword()
    const user = await User.create({
        _id: randomId('u'),
        fullName,
        name: displayName(fullName),
        email,
        passwordHash: await User.hashPassword(plain, config.bcryptRounds),
        role,
        studentId: role === 'student' ? studentId : undefined,
        buildingId: role === 'student' ? buildingId : null,
        buildingIds: role === 'staff' ? buildingIds : [],
        room: room || '',
        status: 'active',
    })

    if (role === 'staff') await syncStaffBuildings(user._id, buildingIds)
    await logActivity({
        actor: req.user,
        buildingId: role === 'student' ? buildingId : null,
        text: `Created ${role} account for ${fullName}.`,
        type: 'user',
    })

    const data = { user }
    if (!config.isProduction && !req.body.password) data.temporaryPassword = plain
    res.status(201).json({ data })
})

export const updateUser = asyncHandler(async (req, res) => {
    const user = await User.findById(req.params.id)
    if (!user) throw ApiError.notFound('User not found', 'USER_NOT_FOUND')

    const { fullName, role, buildingId, buildingIds, room, status, suspendedUntil } = req.body
    if (fullName) {
        user.fullName = fullName
        user.name = displayName(fullName)
    }
    if (role) user.role = role
    if (buildingId !== undefined) user.buildingId = buildingId
    if (buildingIds !== undefined) {
        user.buildingIds = buildingIds
        await syncStaffBuildings(user._id, buildingIds)
    }
    if (room !== undefined) user.room = room
    if (status) user.status = status
    if (suspendedUntil !== undefined) user.suspendedUntil = suspendedUntil

    await user.save()
    await logActivity({ actor: req.user, text: `Updated account ${user.fullName}.`, type: 'user' })
    res.json({ data: { user } })
})

export const disableUser = asyncHandler(async (req, res) => {
    const user = await User.findById(req.params.id)
    if (!user) throw ApiError.notFound('User not found', 'USER_NOT_FOUND')
    if (user._id === req.user._id) throw ApiError.badRequest('You cannot disable your own account', 'SELF_DISABLE')

    user.status = 'disabled'
    await user.save()
    await logActivity({ actor: req.user, text: `Disabled account ${user.fullName}.`, type: 'user' })
    res.json({ data: { user, disabled: true } })
})

export const resetUserPassword = asyncHandler(async (req, res) => {
    const user = await User.findById(req.params.id)
    if (!user) throw ApiError.notFound('User not found', 'USER_NOT_FOUND')

    const plain = req.body?.password || tempPassword()
    user.passwordHash = await User.hashPassword(plain, config.bcryptRounds)
    await user.save()
    await logActivity({ actor: req.user, text: `Reset password for ${user.fullName}.`, type: 'user' })

    const data = { message: 'Password reset' }
    if (!config.isProduction) data.temporaryPassword = plain
    res.json({ data })
})

export const setUserStatus = asyncHandler(async (req, res) => {
    const { status, days, reason } = req.body
    const user = await User.findById(req.params.id)
    if (!user) throw ApiError.notFound('User not found', 'USER_NOT_FOUND')
    if (user._id === req.user._id && status !== 'active') {
        throw ApiError.badRequest('You cannot change your own status', 'SELF_STATUS')
    }

    if (status === 'suspended') {
        user.status = 'suspended'
        user.suspendedUntil = new Date(Date.now() + days * 86_400_000)
    } else if (status === 'active') {
        user.status = 'active'
        user.suspendedUntil = null
        user.strikes = 0
    } else {
        user.status = 'disabled'
    }
    await user.save()

    await logActivity({
        actor: req.user,
        text: `${status === 'suspended' ? 'Suspended' : status === 'active' ? 'Reactivated' : 'Disabled'} ${user.fullName}${reason ? ` (${reason})` : ''}.`,
        type: 'user',
    })
    res.json({ data: { user } })
})

export const removeStrike = asyncHandler(async (req, res) => {
    const user = await User.findById(req.params.id)
    if (!user) throw ApiError.notFound('User not found', 'USER_NOT_FOUND')

    if (req.user.role !== 'admin') {
        const canManage = user.role === 'student' && (req.user.buildingIds || []).includes(user.buildingId)
        if (!canManage) throw ApiError.forbidden('You do not have access to this student', 'BUILDING_FORBIDDEN')
    }

    const building = user.buildingId ? await Building.findById(user.buildingId).lean() : null
    const threshold = building?.penalties?.strikes || 3

    user.strikes = Math.max(0, (user.strikes || 0) - 1)
    if (user.status === 'suspended' && user.strikes < threshold) {
        user.status = 'active'
        user.suspendedUntil = null
    }
    await user.save()

    await logActivity({
        actor: req.user,
        buildingId: user.buildingId,
        text: `Removed a strike from ${user.fullName}${req.body.reason ? ` (${req.body.reason})` : ''}.`,
        type: 'user',
    })
    res.json({ data: { user } })
})

export const assignBuildings = asyncHandler(async (req, res) => {
    const user = await User.findById(req.params.id)
    if (!user) throw ApiError.notFound('User not found', 'USER_NOT_FOUND')
    if (user.role !== 'staff' && user.role !== 'admin') {
        throw ApiError.badRequest('Only staff or admin accounts can be assigned buildings', 'NOT_STAFF')
    }
    const { buildingIds } = req.body
    const found = await Building.countDocuments({ _id: { $in: buildingIds } })
    if (found !== buildingIds.length) {
        throw ApiError.validation({ buildingIds: 'One or more buildings do not exist' })
    }

    user.buildingIds = buildingIds
    await user.save()
    await syncStaffBuildings(user._id, buildingIds)
    await logActivity({ actor: req.user, text: `Assigned ${buildingIds.length} building(s) to ${user.fullName}.`, type: 'user' })
    res.json({ data: { user } })
    })
