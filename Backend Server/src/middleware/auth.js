import jwt from 'jsonwebtoken'
import config from '../config/env.js'
import User from '../models/User.js'
import ApiError from '../utils/ApiError.js'
import { asyncHandler } from '../utils/asyncHandler.js'

export function signToken(user) {
    return jwt.sign({ sub: user._id, role: user.role }, config.jwtSecret, {
        expiresIn: config.jwtExpiresIn,
    })
}

function bearerToken(req) {
    const header = req.headers.authorization || ''
    if (!header.startsWith('Bearer ')) return null
    return header.slice(7).trim()
}

/** Require a valid JWT and an enabled account. */
export const protect = asyncHandler(async (req, _res, next) => {
    const token = bearerToken(req)
    if (!token) throw ApiError.unauthorized('Missing bearer token')

    let payload
    try {
        payload = jwt.verify(token, config.jwtSecret)
    } catch (error) {
        const code = error.name === 'TokenExpiredError' ? 'TOKEN_EXPIRED' : 'INVALID_TOKEN'
        throw ApiError.unauthorized('Your session is invalid or has expired', code)
    }

    const user = await User.findById(payload.sub)
    if (!user) throw ApiError.unauthorized('Account no longer exists')
    if (user.status === 'disabled') throw ApiError.forbidden('This account has been disabled', 'ACCOUNT_DISABLED')
    if (user.status === 'pending' || user.status === 'invited') {
        throw ApiError.forbidden('This account has not been activated yet', 'ACCOUNT_PENDING')
    }

    req.user = user
    req.token = token
    next()
})

/** Attach req.user when a token is present, but never fail. */
export const optionalAuth = asyncHandler(async (req, _res, next) => {
    const token = bearerToken(req)
    if (!token) return next()
    try {
        const payload = jwt.verify(token, config.jwtSecret)
        req.user = await User.findById(payload.sub)
    } catch {
        // Ignore invalid tokens for optional endpoints.
    }
    return next()
})

export default protect
