import { z } from 'zod'
import { calendarDate, id, trimmed } from './common.js'
export { maintenanceSchema } from './staff.js'

const type = z.enum(['washer', 'dryer'])
const status = z.enum(['available', 'reserved', 'in-use', 'finished', 'maintenance', 'out-of-order'])
const cycle = z.coerce.number().int().min(1).max(480)
const model = z.string().trim().max(80)
const fields = { label: id, buildingId: id, model, cycle, qr: trimmed(1, 100) }

export const machineListQuery = z.object({
  buildingId: id.optional(), type: type.optional(), status: status.optional(),
  includeRetired: z.enum(['true', 'false']).optional(),
}).strict()
export const createMachineSchema = z.object({
  ...fields, id: id.optional(), type, model: model.optional(), qr: fields.qr.optional(), status: status.optional(),
}).strict()
export const updateMachineSchema = z.object({ ...fields, isRetired: z.boolean() }).partial().strict()
export const machineStatusSchema = z.object({
  status: z.enum(['available', 'maintenance', 'out-of-order']), note: z.string().trim().max(300).optional(),
}).strict()
export const slotsQuery = z.object({ date: calendarDate.optional() }).strict()
export const flagSchema = z.object({ note: z.string().trim().max(300).optional() }).strict()
export const repairSchema = z.object({
  workPerformed: trimmed(1, 500),
  hoursSpent: z.coerce.number().min(0).max(480).optional().default(0),
  parts: z.array(z.object({ partId: id, qty: z.coerce.number().int().min(1).max(10000) }).strict()).max(30).default([]),
  reportIds: z.array(id).max(100).optional(),
  downtime: z.string().trim().max(40).optional(),
  returnToService: z.boolean().optional(),
}).strict()
