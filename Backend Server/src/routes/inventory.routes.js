import { Router } from 'express'
import { protect } from '../middleware/auth.js'
import { authorize } from '../middleware/roles.js'
import { validate } from '../middleware/validate.js'
import {
    createPart,
    deletePart,
    getPart,
    listInventory,
    recordStock,
    updatePart,
} from '../controllers/inventoryController.js'
import {
    createPartSchema,
    inventoryListQuery,
    stockSchema,
    updatePartSchema,
} from '../validators/inventory.js'

const router = Router()
router.use(protect, authorize('staff', 'admin'))

router.get('/', validate({ query: inventoryListQuery }), listInventory)
router.post('/', validate({ body: createPartSchema }), createPart)
router.get('/:id', getPart)
router.patch('/:id', validate({ body: updatePartSchema }), updatePart)
router.post('/:id/stock', validate({ body: stockSchema }), recordStock)
router.delete('/:id', deletePart)

export default router
