import { Router } from 'express'
import { z } from 'zod'
import config from '../config/env.js'
import { protect } from '../middleware/auth.js'
import { authorize, assertBuildingAccess } from '../middleware/roles.js'
import { validate } from '../middleware/validate.js'
import { id, idParams, paginationQuery, timestamp, trimmed } from '../validators/common.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import Machine from '../models/Machine.js'
import * as bookings from '../controllers/bookingsController.js'
import * as queues from '../controllers/queuesController.js'
import * as reports from '../controllers/reportsController.js'
import * as demo from '../controllers/demoController.js'

const staff = authorize('staff', 'admin')
const student = authorize('student')
const admin = authorize('admin')
const params = validate({ params: idParams })
const body = (shape) => validate({ body: z.object(shape).strict() })
const query = (schema) => validate({ query: schema.strict() })
const reason = trimmed(3, 300)
const staffNote = z.string().trim().max(1000).optional()
const type = z.enum(['washer', 'dryer'])
const reportStatus = z.enum(['open', 'confirmed', 'in-repair', 'resolved', 'dismissed'])

export const bookingsRouter = Router()
bookingsRouter.use(protect)
bookingsRouter.get('/', query(paginationQuery.extend({
  scope: z.enum(['mine', 'all']).optional(),
  status: z.enum(['upcoming', 'checked-in', 'completed', 'cancelled', 'no-show']).optional(),
  buildingId: id.optional(), machineId: id.optional(), userId: id.optional(),
  from: timestamp.optional(), to: timestamp.optional(),
})), bookings.listBookings)
bookingsRouter.get('/today', bookings.today)
bookingsRouter.post('/', student, body({ machineId: id, start: timestamp }), bookings.create)
bookingsRouter.get('/:id', params, bookings.getBooking)
bookingsRouter.patch('/:id', student, params, body({ start: timestamp }), bookings.reschedule)
bookingsRouter.post('/:id/cancel', params, body({ reason: reason.optional() }), bookings.cancel)
bookingsRouter.post('/:id/check-in', student, params, body({ code: trimmed(1, 100) }), bookings.checkInBooking)
bookingsRouter.post('/:id/release', staff, params, body({ reason }), bookings.release)
bookingsRouter.post('/:id/extend', staff, params,
  body({ reason, minutes: z.number().int().min(1).max(60) }), bookings.extend)

export const queuesRouter = Router()
queuesRouter.use(protect)
queuesRouter.get('/', staff, query(z.object({ buildingId: id.optional(), type: type.optional() })), queues.getQueues)
queuesRouter.get('/mine', student, queues.getMyQueue)
queuesRouter.post('/join', student, body({ type }), queues.join)
queuesRouter.post('/leave', student, body({ type }), queues.leave)
queuesRouter.post('/claim', student, queues.claim)
queuesRouter.post('/skip', student, queues.skip)
queuesRouter.delete('/:id', staff, params, body({ reason: reason.optional() }), queues.remove)

export const reportsRouter = Router()
reportsRouter.use(protect)
reportsRouter.get('/', query(paginationQuery.extend({
  buildingId: id.optional(), status: reportStatus.optional(), machineId: id.optional(),
  category: trimmed(1, 80).optional(), search: trimmed(1, 80).optional(),
  mine: z.enum(['true', 'false']).optional(),
})), reports.listReports)
reportsRouter.post('/', body({ machineId: id, category: trimmed(1, 80), description: trimmed(5, 2000),
  photoName: z.string().trim().max(250).optional() }), reports.createReport)
reportsRouter.get('/:id', params, reports.getReport)
reportsRouter.patch('/:id/confirm', staff, params, body({ priority: z.enum(['Low', 'Medium', 'High']), staffNote }), reports.confirmReport)
reportsRouter.patch('/:id/dismiss', staff, params, body({ reason, staffNote }), reports.dismissReport)
reportsRouter.patch('/:id/status', staff, params, body({ status: z.enum(['in-repair', 'resolved']), staffNote }), reports.setReportStatus)

export const demoRouter = Router()
demoRouter.use(protect)
const demoBuilding = asyncHandler(async (req, _res, next) => {
  if (config.enableDemo && req.body.machineId) {
    const machine = await Machine.findById(req.body.machineId).select('buildingId').lean()
    if (machine) assertBuildingAccess(req.user, machine.buildingId)
  }
  next()
})
demoRouter.post('/finish-machine', body({ machineId: id.optional() }), demoBuilding, demo.finishMachine)
demoRouter.post('/advance-queue', student, demo.advanceQueue)
demoRouter.post('/expire-claim', student, demo.expireClaim)
demoRouter.post('/expire-checkin', student, demo.expireCheckIn)
demoRouter.post('/expire-check-in', student, demo.expireCheckIn)
demoRouter.post('/suspend-me', student, demo.suspendMe)
demoRouter.post('/force-slot-conflict', demo.forceSlotConflict)
demoRouter.post('/tick', staff, demo.tick)
demoRouter.post('/reset', admin, demo.reset)
