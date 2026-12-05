import { z } from 'zod'
import { paginationQuery } from './common.js'

const partBody = z
    .object({
        name: z.string().trim().min(2).max(80),
        models: z.array(z.string().trim().min(1).max(60)).max(20).optional().default([]),
        qty: z.coerce.number().int().min(0).max(10000),
        reorder: z.coerce.number().int().min(0).max(10000),
    })
    .strict()

export const createPartSchema = partBody
export const updatePartSchema = partBody.partial().strict()

export const stockSchema = z
    .object({ quantity: z.coerce.number().int().min(1, 'Enter a positive whole number').max(10000) })
    .strict()

export const inventoryListQuery = paginationQuery
    .extend({
        search: z.string().trim().max(80).optional(),
        lowStock: z.enum(['true', 'false']).optional(),
    })
    .strict()
