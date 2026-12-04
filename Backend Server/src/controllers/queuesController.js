import ApiError from '../utils/ApiError.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import {
  claimTurn,
  joinQueue,
  leaveQueue,
  myQueue,
  removeFromQueue,
  skipTurn,
  staffQueueOverview,
} from '../services/queueService.js'

export const getMyQueue = asyncHandler(async (req, res) => {
  const data = await myQueue(req.user)
  res.json({ data })
})

export const getQueues = asyncHandler(async (req, res) => {
  if (req.user.role === 'student') throw ApiError.forbidden('Staff only', 'STAFF_ONLY')
  if (req.query.buildingId && req.user.role === 'staff' && !(req.user.buildingIds || []).includes(req.query.buildingId)) {
    throw ApiError.forbidden('You do not have access to this building', 'BUILDING_FORBIDDEN')
  }
  const queues = await staffQueueOverview(req.user, req.query)
  res.json({ data: queues })
})

export const join = asyncHandler(async (req, res) => {
  const result = await joinQueue(req.user, req.body.type)
  res.status(201).json({ data: result })
})

export const leave = asyncHandler(async (req, res) => {
  const result = await leaveQueue(req.user, req.body.type)
  res.json({ data: result })
})

export const claim = asyncHandler(async (req, res) => {
  const result = await claimTurn(req.user)
  res.json({ data: result })
})

export const skip = asyncHandler(async (req, res) => {
  const result = await skipTurn(req.user)
  res.json({ data: result })
})

export const remove = asyncHandler(async (req, res) => {
  if (req.user.role === 'student') throw ApiError.forbidden('Staff only', 'STAFF_ONLY')
  const result = await removeFromQueue(req.user, req.params.id, req.body?.reason)
  res.json({ data: result })
})
