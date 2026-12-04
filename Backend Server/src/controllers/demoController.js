import config from '../config/env.js'
import ApiError from '../utils/ApiError.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import {
  demoAdvanceQueue,
  demoExpireCheckIn,
  demoExpireClaim,
  demoFinishMachine,
  demoForceConflict,
  demoSuspend,
  runTick,
} from '../services/schedulerService.js'
import { seedDatabase } from '../seed/seed.js'

function ensureEnabled() {
  if (!config.enableDemo) {
    throw ApiError.notFound('Demo controls are disabled', 'DEMO_DISABLED')
  }
}

export const finishMachine = asyncHandler(async (req, res) => {
  ensureEnabled()
  res.json({ data: await demoFinishMachine(req.user, req.body?.machineId) })
})

export const advanceQueue = asyncHandler(async (req, res) => {
  ensureEnabled()
  res.json({ data: await demoAdvanceQueue(req.user) })
})

export const expireClaim = asyncHandler(async (req, res) => {
  ensureEnabled()
  res.json({ data: await demoExpireClaim(req.user) })
})

export const expireCheckIn = asyncHandler(async (req, res) => {
  ensureEnabled()
  res.json({ data: await demoExpireCheckIn(req.user) })
})

export const suspendMe = asyncHandler(async (req, res) => {
  ensureEnabled()
  res.json({ data: await demoSuspend(req.user) })
})

export const forceSlotConflict = asyncHandler(async (_req, res) => {
  ensureEnabled()
  res.json({ data: await demoForceConflict() })
})

export const tick = asyncHandler(async (_req, res) => {
  ensureEnabled()
  res.json({ data: await runTick(new Date()) })
})

export const reset = asyncHandler(async (req, res) => {
  ensureEnabled()
  if (req.user.role !== 'admin') throw ApiError.forbidden('Admins only', 'ADMIN_ONLY')
  await seedDatabase({ reset: true, now: new Date() })
  res.json({ data: { message: 'Demo data reset. Sign in with a seeded account.' } })
})
