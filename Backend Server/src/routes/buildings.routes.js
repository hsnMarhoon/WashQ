import { Router } from 'express'
import { protect } from '../middleware/auth.js'
import { authorize } from '../middleware/roles.js'
import { validate } from '../middleware/validate.js'
import {
    createBuilding,
    getBuilding,
    listBuildingStaff,
    listBuildings,
    removeBuilding,
    updateBuilding,
    updatePenalties,
    updateRules,
} from '../controllers/buildingsController.js'
import {
    buildingListQuery,
    createBuildingSchema,
    penaltiesSchema,
    rulesSchema,
    updateBuildingSchema,
} from '../validators/buildings.js'

const router = Router()

// Public: the sign-up screen needs the list of buildings before authentication.
router.get('/', validate({ query: buildingListQuery }), listBuildings)
router.get('/:id', getBuilding)
router.get('/:id/staff', listBuildingStaff)

router.use(protect, authorize('admin'))
router.post('/', validate({ body: createBuildingSchema }), createBuilding)
router.patch('/:id', validate({ body: updateBuildingSchema }), updateBuilding)
router.delete('/:id', removeBuilding)
router.patch('/:id/rules', validate({ body: rulesSchema }), updateRules)
router.patch('/:id/penalties', validate({ body: penaltiesSchema }), updatePenalties)

export default router
