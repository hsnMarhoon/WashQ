import { Router } from 'express'
import { protect } from '../middleware/auth.js'
import { authorize } from '../middleware/roles.js'
import { validate } from '../middleware/validate.js'
import {
  createMachine,
  flagMachine,
  getMachine,
  getMachineHistory,
  getMachineSlots,
  listMachineHistory,
  listMachines,
  logRepair,
  retireMachine,
  setMachineStatus,
  updateMachine,
} from '../controllers/machinesController.js'
import { createMaintenance } from '../controllers/maintenanceController.js'
import {
    createMachineSchema,
    flagSchema,
    machineListQuery,
    machineStatusSchema,
    maintenanceSchema,
    repairSchema,
    slotsQuery,
    updateMachineSchema,
} from '../validators/machines.js'

const router = Router()
router.use(protect)

router.get('/', validate({ query: machineListQuery }), listMachines)
router.get('/history', authorize('staff', 'admin'), listMachineHistory)
router.get('/:id', getMachine)
router.get('/:id/slots', validate({ query: slotsQuery }), getMachineSlots)
router.post('/:id/flag', authorize('student'), validate({ body: flagSchema }), flagMachine)

router.get('/:id/history', authorize('staff', 'admin'), getMachineHistory)
router.post('/:id/repairs', authorize('staff', 'admin'), validate({ body: repairSchema }), logRepair)
router.post(
    '/:id/maintenance',
    authorize('staff', 'admin'),
    (req, _res, next) => {
        req.body = { ...req.body, machineId: req.params.id }
        next()
    },
    validate({ body: maintenanceSchema }),
    createMaintenance,
)
router.patch('/:id/status', authorize('staff', 'admin'), validate({ body: machineStatusSchema }), setMachineStatus)

router.post('/', authorize('admin'), validate({ body: createMachineSchema }), createMachine)
router.patch('/:id', authorize('staff', 'admin'), validate({ body: updateMachineSchema }), updateMachine)
router.delete('/:id', authorize('admin'), retireMachine)

export default router
