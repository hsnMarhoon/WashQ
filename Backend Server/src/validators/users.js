import { z } from 'zod'
import { emailSchema, paginationQuery, passwordSchema, studentIdSchema, trimmed } from './common.js'

export const createUserSchema = z
    .object({
        fullName: trimmed(2, 80),
        email: emailSchema,
        role: z.enum(['staff', 'admin', 'student']),
        password: passwordSchema.optional(),
        studentId: studentIdSchema.optional(),
        buildingId: z.string().trim().max(12).optional(),
        buildingIds: z.array(z.string().trim().min(1).max(12)).max(20).optional(),
        room: z.string().trim().max(20).optional(),
    })
    .strict()
    .refine((data) => data.role !== 'student' || Boolean(data.studentId), {
        path: ['studentId'],
        message: 'Students need a student ID',
    })
    .refine((data) => data.role !== 'student' || Boolean(data.buildingId), {
        path: ['buildingId'],
        message: 'Students need a building',
    })

export const updateUserSchema = z
    .object({
        fullName: trimmed(2, 80).optional(),
        role: z.enum(['staff', 'admin', 'student']).optional(),
        buildingId: z.string().trim().max(12).nullable().optional(),
        buildingIds: z.array(z.string().trim().min(1).max(12)).max(20).optional(),
        room: z.string().trim().max(20).optional(),
        status: z.enum(['active', 'disabled', 'suspended', 'pending']).optional(),
        suspendedUntil: z.coerce.date().nullable().optional(),
    })
    .strict()

export const userListQuery = paginationQuery
    .extend({
        role: z.enum(['student', 'staff', 'admin']).optional(),
        status: z.enum(['active', 'pending', 'invited', 'disabled', 'suspended']).optional(),
        buildingId: z.string().trim().max(12).optional(),
        search: z.string().trim().max(80).optional(),
    })
    .strict()

export const assignBuildingsSchema = z
    .object({
        buildingIds: z.array(z.string().trim().min(1).max(12)).max(20),
    })
    .strict()

export const userStatusSchema = z
    .object({
        status: z.enum(['active', 'disabled', 'suspended']),
        days: z.coerce.number().int().min(1).max(30).optional(),
        reason: z.string().trim().min(3).max(300).optional(),
    })
    .strict()
    .refine((data) => data.status !== 'suspended' || Boolean(data.days), {
        path: ['days'],
        message: 'Suspension length is required',
    })

export const resetUserPasswordSchema = z
    .object({ password: passwordSchema.optional() })
    .strict()
    .optional()

export const removeStrikeSchema = z
    .object({ reason: z.string().trim().min(3).max(300).optional().default('Goodwill adjustment') })
    .strict()
