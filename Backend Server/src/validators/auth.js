import { z } from 'zod'
import { emailSchema, passwordSchema, studentIdSchema, trimmed } from './common.js'

const channelsSchema = z
    .object({
        queueTurn: z.object({ email: z.boolean(), inapp: z.boolean() }).partial().optional(),
        bookingReminder: z.object({ email: z.boolean(), inapp: z.boolean() }).partial().optional(),
        cycleFinished: z.object({ email: z.boolean(), inapp: z.boolean() }).partial().optional(),
        unattended: z.object({ email: z.boolean(), inapp: z.boolean() }).partial().optional(),
        reportUpdates: z.object({ email: z.boolean(), inapp: z.boolean() }).partial().optional(),
    })
    .strict()

export const registerSchema = z
    .object({
        fullName: trimmed(2, 80),
        email: emailSchema.refine((email) => email.endsWith('@kfupm.edu.sa'), 'Use your KFUPM email address'),
        studentId: studentIdSchema,
        buildingId: z.string().trim().min(1, 'Choose your building').max(12),
        room: z.string().trim().max(20).optional().default(''),
        password: passwordSchema,
        confirmPassword: z.string(),
    })
    .strict()
    .refine((data) => data.password === data.confirmPassword, {
        path: ['confirmPassword'],
        message: 'Passwords do not match',
    })

export const loginSchema = z
    .object({
        email: emailSchema,
        password: z.string().min(1, 'Enter your password').max(72),
    })
    .strict()

export const updateMeSchema = z
    .object({
        fullName: trimmed(2, 80).optional(),
        room: z.string().trim().max(20).optional(),
        buildingId: z.string().trim().max(12).nullable().optional(),
        reminderLead: z.coerce.number().int().min(5).max(60).optional(),
        channels: channelsSchema.optional(),
    })
    .strict()

export const changePasswordSchema = z
    .object({
        currentPassword: z.string().min(1, 'Enter your current password'),
        newPassword: passwordSchema,
        confirmPassword: z.string(),
    })
    .strict()
    .refine((data) => data.newPassword === data.confirmPassword, {
        path: ['confirmPassword'],
        message: 'Passwords do not match',
    })

export const forgotPasswordSchema = z.object({ email: emailSchema }).strict()

export const resetPasswordSchema = z
    .object({
        token: z.string().min(10, 'Reset token is required'),
        password: passwordSchema,
        confirmPassword: z.string(),
    })
    .strict()
    .refine((data) => data.password === data.confirmPassword, {
        path: ['confirmPassword'],
        message: 'Passwords do not match',
    })

export const activateSchema = z.object({ token: z.string().min(10, 'Activation token is required') }).strict()
