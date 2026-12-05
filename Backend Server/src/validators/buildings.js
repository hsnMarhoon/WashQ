import { z } from 'zod'
import { timeSchema, trimmed } from './common.js'

export const createBuildingSchema = z
    .object({
        id: z.string().trim().min(1).max(12),
        name: trimmed(2, 80),
        location: z.string().trim().max(120).optional().default(''),
        opens: timeSchema.optional().default('06:00'),
        closes: timeSchema.optional().default('24:00'),
        staffIds: z.array(z.string().trim().min(1)).max(20).optional().default([]),
    })
    .strict()

export const updateBuildingSchema = z
    .object({
        name: trimmed(2, 80).optional(),
        location: z.string().trim().max(120).optional(),
        opens: timeSchema.optional(),
        closes: timeSchema.optional(),
        staffIds: z.array(z.string().trim().min(1)).max(20).optional(),
        isActive: z.boolean().optional(),
    })
    .strict()

export const rulesSchema = z
    .object({
        grace: z.coerce.number().int().min(5).max(30).optional(),
        claim: z.coerce.number().int().min(5).max(30).optional(),
        maxActive: z.coerce.number().int().min(1).max(3).optional(),
        horizon: z.coerce.number().int().min(1).max(7).optional(),
        opens: timeSchema.optional(),
        closes: timeSchema.optional(),
    })
    .strict()

export const penaltiesSchema = z
    .object({
        strikes: z.coerce.number().int().min(2).max(10).optional(),
        days: z.coerce.number().int().min(1).max(30).optional(),
        reset: z.enum(['semester', 'year', 'monthly', 'never']).optional(),
    })
    .strict()

export const buildingListQuery = z
    .object({ includeInactive: z.enum(['true', 'false']).optional() })
    .strict()
