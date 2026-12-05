import { Router } from 'express'
import { protect } from '../middleware/auth.js'
import { validate } from '../middleware/validate.js'
import {
    deleteNotification,
    listNotifications,
    markAllRead,
    markRead,
} from '../controllers/notificationsController.js'
import { notificationListQuery } from '../validators/misc.js'

const router = Router()
router.use(protect)

router.get('/', validate({ query: notificationListQuery }), listNotifications)
router.patch('/read-all', markAllRead)
router.patch('/:id/read', markRead)
router.delete('/:id', deleteNotification)

export default router
