import { Router } from 'express'
import { protect } from '../middleware/auth.js'
import { authorize } from '../middleware/roles.js'
import { validate } from '../middleware/validate.js'
import { idParams } from '../validators/common.js'
import * as schemas from '../validators/staff.js'
import * as maintenance from '../controllers/maintenanceController.js'
import * as announcements from '../controllers/announcementsController.js'
import * as flags from '../controllers/flagsController.js'
import * as stats from '../controllers/statsController.js'

const staff = authorize('staff', 'admin')
const admin = authorize('admin')
const params = validate({ params: idParams })
const body = (schema) => validate({ body: schema })
const query = (schema) => validate({ query: schema })

export const maintenanceRouter = Router()
maintenanceRouter.use(protect, staff)
maintenanceRouter.get('/', query(schemas.maintenanceQuery), maintenance.listMaintenance)
maintenanceRouter.post('/', body(schemas.maintenanceSchema), maintenance.createMaintenance)
maintenanceRouter.get('/:id', params, maintenance.getMaintenance)
maintenanceRouter.patch('/:id', params, body(schemas.maintenancePatch), maintenance.updateMaintenance)
maintenanceRouter.delete('/:id', params, maintenance.cancelMaintenance)

export const announcementsRouter = Router()
announcementsRouter.use(protect)
announcementsRouter.get('/', query(schemas.announcementQuery), announcements.listAnnouncements)
announcementsRouter.post('/', staff, body(schemas.announcementSchema), announcements.createAnnouncement)
announcementsRouter.get('/:id', params, announcements.getAnnouncement)
announcementsRouter.patch('/:id/end', staff, params, announcements.endAnnouncement)
announcementsRouter.delete('/:id', admin, params, announcements.deleteAnnouncement)

export const flagsRouter = Router()
flagsRouter.use(protect, staff)
flagsRouter.get('/', query(schemas.flagQuery), flags.listFlags)
flagsRouter.get('/:id', params, flags.getFlag)
flagsRouter.patch('/:id/resolve', params, body(schemas.flagResolution), flags.resolveFlag)

export const statsRouter = Router()
statsRouter.use(protect, staff)
statsRouter.get('/overview', query(schemas.overviewQuery), stats.getOverview)
statsRouter.get('/usage', query(schemas.usageQuery), stats.getUsage)
statsRouter.get('/activity', query(schemas.activityQuery), stats.getActivity)
statsRouter.get('/report', admin, query(schemas.reportQuery), stats.getReport)
