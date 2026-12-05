import { Router } from 'express'
import rateLimit from 'express-rate-limit'
import { validate } from '../middleware/validate.js'
import { protect } from '../middleware/auth.js'
import { authLimiter } from '../middleware/rateLimiters.js'
import {
    activate,
    changePassword,
    forgotPassword,
    login,
    logout,
    me,
    register,
    resetPassword,
    updateMe,
} from '../controllers/authController.js'
import {
    activateSchema,
    changePasswordSchema,
    forgotPasswordSchema,
    loginSchema,
    registerSchema,
    resetPasswordSchema,
    updateMeSchema,
} from '../validators/auth.js'

const router = Router()

const authWriteLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: 60,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skip: () => process.env.NODE_ENV === 'test',
    message: { error: { code: 'RATE_LIMITED', message: 'Too many requests, try again later' } },
})

router.post('/register', authLimiter, validate({ body: registerSchema }), register)
router.post('/login', authLimiter, validate({ body: loginSchema }), login)
router.post('/logout', protect, logout)
router.get('/me', protect, me)
router.patch('/me', protect, validate({ body: updateMeSchema }), updateMe)
router.patch('/me/password', protect, validate({ body: changePasswordSchema }), changePassword)
router.post('/forgot-password', authWriteLimiter, validate({ body: forgotPasswordSchema }), forgotPassword)
router.post('/reset-password', authLimiter, validate({ body: resetPasswordSchema }), resetPassword)
router.post('/activate', authLimiter, validate({ body: activateSchema }), activate)

export default router
