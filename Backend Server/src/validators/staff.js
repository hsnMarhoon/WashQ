import { z } from 'zod'
import { calendarDate, id, paginationQuery, timestamp, trimmed } from './common.js'

const building = { buildingId: id.optional() }
const optionalNote = z.string().trim().max(300).optional()
const flagStatus = z.enum(['open', 'resolved'])
const maintenanceStatus = z.enum(['scheduled', 'in-progress', 'completed', 'cancelled'])
const duration = z.number().int().min(15).max(480)
const timeFilters = { from: timestamp.optional(), to: timestamp.optional() }
const ordered = (query) => !query.from || !query.to || query.from < query.to

export const maintenanceSchema = z.object({
  machineId: id, start: timestamp, duration, note: optionalNote,
}).strict()
export const maintenancePatch = z.object({
  start: timestamp.optional(), duration: duration.optional(), note: optionalNote,
  status: maintenanceStatus.optional(),
}).strict().refine((value) => Object.keys(value).length > 0, 'Provide a change')
export const maintenanceQuery = z.object({
  ...building, ...timeFilters, machineId: id.optional(), status: maintenanceStatus.optional(),
}).strict().refine(ordered, { path: ['to'], message: 'End must be after start' })

export const announcementSchema = z.object({
  title: trimmed(2, 120), message: trimmed(3, 2000), buildingIds: z.array(id).min(1).max(20),
  start: timestamp, end: timestamp, blockBookings: z.boolean().default(false),
}).strict().refine((value) => value.end > value.start, { path: ['end'], message: 'End must be after start' })
export const announcementQuery = paginationQuery.extend({
  ...building, status: z.enum(['scheduled', 'live', 'expired']).optional(),
  active: z.enum(['true', 'false']).optional(),
}).strict()

export const flagQuery = paginationQuery.extend({ ...building, status: flagStatus.optional() }).strict()
export const flagResolution = z.object({ reason: trimmed(3, 300), note: optionalNote }).strict()
export const overviewQuery = z.object(building).strict()
export const activityQuery = paginationQuery.extend(building).strict()
export const usageQuery = z.object({ ...building, from: calendarDate.optional(), to: calendarDate.optional() })
  .strict().refine((value) => !value.from || !value.to || value.to >= value.from, {
    path: ['to'], message: 'End date must be on or after start date',
  })
export const reportQuery = z.object({
  ...building,
  type: z.enum(['daily', 'weekly', 'monthly', 'faults', 'penalties']).default('monthly'),
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional(),
  format: z.enum(['json', 'csv']).default('json'),
}).strict()
