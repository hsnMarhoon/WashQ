import crypto from 'node:crypto'
import User from '../models/User.js'
import Building from '../models/Building.js'
import config from '../config/env.js'
import ApiError from '../utils/ApiError.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { signToken } from '../middleware/auth.js'
import { randomId } from '../utils/ids.js'

const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex')
const newToken = () => crypto.randomBytes(32).toString('hex')

const displayName = (fullName) => {
    const parts = String(fullName).trim().split(/\s+/)
    return `${parts[0]}${parts[1] ? ` ${parts[1][0]}.` : ''}`
}

export const register = asyncHandler(async (req, res) => {
    const { fullName, email, studentId, buildingId, room, password } = req.body

    const building = await Building.findOne({ _id: buildingId, isActive: true }).lean()
    if (!building) throw ApiError.validation({ buildingId: 'Choose a valid building' })

    if (await User.exists({ email })) {
        throw ApiError.conflict('This email is already registered', 'EMAIL_TAKEN', {
        email: 'Already registered',
        })
    }
    if (await User.exists({ studentId })) {
        throw ApiError.conflict('This student ID is already registered', 'STUDENT_ID_TAKEN', {
        studentId: 'Already registered',
        })
    }

    const activationToken = newToken()
    const user = await User.create({
        _id: randomId('u'),
        fullName,
        name: displayName(fullName),
        email,
        studentId,
        buildingId,
        room,
        passwordHash: await User.hashPassword(password, config.bcryptRounds),
        role: 'student',
        status: 'pending',
        activationTokenHash: hashToken(activationToken),
        activationExpires: new Date(Date.now() + 24 * 60 * 60 * 1000),
    })

    const data = { user }
    // In a real deployment the token is emailed; expose it only outside production
    // so the prototype can complete the flow from the UI.
    if (!config.isProduction) data.activationToken = activationToken

    res.status(201).json({ data })
})

export const login = asyncHandler(async (req, res) => {
    const { email, password } = req.body

    const user = await User.findOne({ email }).select('+passwordHash')
    if (!user || !(await user.comparePassword(password))) {
        throw ApiError.unauthorized('Incorrect email or password', 'INVALID_CREDENTIALS')
    }
    if (user.status === 'pending' || user.status === 'invited') {
        throw new ApiError(403, 'Activate your account before signing in', 'ACCOUNT_PENDING')
    }
    if (user.status === 'disabled') {
        throw new ApiError(403, 'This account has been disabled', 'ACCOUNT_DISABLED')
    }

    user.lastLoginAt = new Date()
    await user.save()

    const suspended =
        user.status === 'suspended' &&
        (!user.suspendedUntil || user.suspendedUntil.getTime() > Date.now())

    res.json({
        data: {
        token: signToken(user),
        user,
        suspended,
        suspendedUntil: suspended ? user.suspendedUntil : null,
        },
    })
})

export const me = asyncHandler(async (req, res) => {
    res.json({ data: { user: req.user } })
})

export const updateMe = asyncHandler(async (req, res) => {
    const allowed = ['fullName', 'room', 'buildingId', 'reminderLead', 'channels']
    for (const key of allowed) {
        if (req.body[key] !== undefined) req.user[key] = req.body[key]
    }
    if (req.body.fullName) req.user.name = displayName(req.body.fullName)
    if (req.body.buildingId) {
        const building = await Building.findOne({ _id: req.body.buildingId, isActive: true }).lean()
        if (!building) throw ApiError.validation({ buildingId: 'Choose a valid building' })
    }
    await req.user.save()
    res.json({ data: { user: req.user } })
})

export const changePassword = asyncHandler(async (req, res) => {
    const user = await User.findById(req.user._id).select('+passwordHash')
    if (!(await user.comparePassword(req.body.currentPassword))) {
        throw ApiError.validation({ currentPassword: 'Current password is incorrect' })
    }
    user.passwordHash = await User.hashPassword(req.body.newPassword, config.bcryptRounds)
    await user.save()
    res.json({ data: { message: 'Password updated' } })
})

export const forgotPassword = asyncHandler(async (req, res) => {
    const user = await User.findOne({ email: req.body.email })
    const data = { message: 'If that email exists, a reset link has been sent.' }

    if (user && user.status !== 'disabled') {
        const token = newToken()
        user.resetTokenHash = hashToken(token)
        user.resetExpires = new Date(Date.now() + 60 * 60 * 1000)
        await user.save()
        if (!config.isProduction) data.resetToken = token
    }

    res.json({ data })
})

export const resetPassword = asyncHandler(async (req, res) => {
    const { token, password } = req.body
    const user = await User.findOne({
        resetTokenHash: hashToken(token),
        resetExpires: { $gt: new Date() },
    }).select('+passwordHash +resetTokenHash +resetExpires')

    if (!user) throw ApiError.badRequest('This reset link is invalid or has expired', 'RESET_EXPIRED')

    user.passwordHash = await User.hashPassword(password, config.bcryptRounds)
    user.resetTokenHash = undefined
    user.resetExpires = undefined
    await user.save()

    res.json({ data: { message: 'Password updated. You can sign in now.' } })
})

export const activate = asyncHandler(async (req, res) => {
    const user = await User.findOne({
        activationTokenHash: hashToken(req.body.token),
        activationExpires: { $gt: new Date() },
    }).select('+activationTokenHash +activationExpires')

    if (!user) throw ApiError.badRequest('This activation link is invalid or has expired', 'ACTIVATION_EXPIRED')

    user.status = 'active'
    user.activationTokenHash = undefined
    user.activationExpires = undefined
    await user.save()

    res.json({ data: { message: 'Account activated. You can sign in now.', user } })
})

export const logout = asyncHandler(async (_req, res) => {
    res.status(204).end()
})

export { hashToken, displayName }
