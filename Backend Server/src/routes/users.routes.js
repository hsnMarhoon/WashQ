import { Router } from 'express'
import { protect } from '../middleware/auth.js'
import { authorize } from '../middleware/roles.js'
import { validate } from '../middleware/validate.js'
import {
    assignBuildings,
    createUser,
    directory,
    disableUser,
    getUser,
    listUsers,
    removeStrike,
    resetUserPassword,
    setUserStatus,
    updateUser,
} from '../controllers/usersController.js'
import {
    assignBuildingsSchema,
    createUserSchema,
    removeStrikeSchema,
    resetUserPasswordSchema,
    updateUserSchema,
    userListQuery,
    userStatusSchema,
} from '../validators/users.js'

const router = Router()

// Any signed-in user can read the minimal directory used to label queue rows.
router.get('/directory', protect, directory)

// Staff can remove a strike for a student in one of their buildings.
router.patch(
    '/:id/strikes',
    protect,
    authorize('staff', 'admin'),
    validate({ body: removeStrikeSchema }),
    removeStrike,
)

router.use(protect, authorize('admin'))

router.get('/', validate({ query: userListQuery }), listUsers)
router.post('/', validate({ body: createUserSchema }), createUser)
router.get('/:id', getUser)
router.patch('/:id', validate({ body: updateUserSchema }), updateUser)
router.delete('/:id', disableUser)
router.post('/:id/reset-password', validate({ body: resetUserPasswordSchema }), resetUserPassword)
router.patch('/:id/status', validate({ body: userStatusSchema }), setUserStatus)
router.put('/:id/buildings', validate({ body: assignBuildingsSchema }), assignBuildings)

export default router
