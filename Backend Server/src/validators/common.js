import { z } from 'zod'

export const trimmed = (min, max) => z.string().trim().min(min).max(max)
export const emailSchema = z.string().trim().email().max(254).toLowerCase()
export const passwordSchema = z.string().min(8).refine(
  (value) => Buffer.byteLength(value) <= 72,
  'Password must be at most 72 bytes',
)
export const studentIdSchema = z.string().trim().regex(/^\d{9}$/, 'Enter a 9-digit student ID')
export const timeSchema = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$|^24:00$/)
export const id = trimmed(1, 100).regex(/^[\w-]+$/)
export const idParams = z.object({ id }).strict()
export const timestamp = z.string().datetime({ offset: true }).transform((value) => new Date(value))
export const calendarDate = z.string().date()
export const paginationQuery = z.object({
  page: z.coerce.number().int().min(1).max(10000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
})
export const paginate = (page, limit, total) => ({ page, limit, total, pages: Math.ceil(total / limit) })
