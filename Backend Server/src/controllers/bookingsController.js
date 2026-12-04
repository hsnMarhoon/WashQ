import Booking from '../models/Booking.js'
import Machine from '../models/Machine.js'
import User from '../models/User.js'
import ApiError from '../utils/ApiError.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { paginate } from '../validators/common.js'
import { startOfDay } from '../services/time.js'
import {
  cancelBooking,
  checkIn,
  createBooking,
  getBookingForUser,
  rescheduleBooking,
  staffExtend,
  staffRelease,
} from '../services/bookingService.js'

export const listBookings = asyncHandler(async (req, res) => {
  const { page, limit, status, buildingId, machineId, userId, from, to } = req.query
  const filter = {}

  if (req.user.role === 'student') {
    filter.userId = req.user._id
  } else {
    const scope = req.query.scope || 'all'
    if (scope === 'mine') filter.userId = req.user._id
    if (userId) filter.userId = userId
    if (req.user.role === 'staff') {
      const allowed = [buildingId, ...(req.user.buildingIds || [])].filter(Boolean)
      filter.buildingId = buildingId && (req.user.buildingIds || []).includes(buildingId)
        ? buildingId
        : { $in: req.user.buildingIds || [] }
      if (!allowed.length) filter.buildingId = { $in: [] }
    } else if (buildingId) {
      filter.buildingId = buildingId
    }
  }

  if (status) filter.status = status
  if (machineId) filter.machineId = machineId
  if (from || to) {
    filter.start = {}
    if (from) filter.start.$gte = from
    if (to) filter.start.$lt = to
  }

  const [total, bookings] = await Promise.all([
    Booking.countDocuments(filter),
    Booking.find(filter)
      .sort({ start: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
  ])

  const [machines, users] = await Promise.all([
    Machine.find({ _id: { $in: [...new Set(bookings.map((b) => b.machineId))] } }).lean(),
    User.find({ _id: { $in: [...new Set(bookings.map((b) => b.userId))] } }).lean(),
  ])
  const machineById = new Map(machines.map((m) => [m._id, m]))
  const userById = new Map(users.map((u) => [u._id, u]))

  res.json({
    data: bookings.map((booking) => ({
      ...booking,
      id: String(booking._id),
      machine: machineById.get(booking.machineId)
        ? {
            id: booking.machineId,
            label: machineById.get(booking.machineId).label,
            type: machineById.get(booking.machineId).type,
            qr: machineById.get(booking.machineId).qr,
          }
        : null,
      student: userById.get(booking.userId)
        ? {
            id: booking.userId,
            name: userById.get(booking.userId).name,
            fullName: userById.get(booking.userId).fullName,
            room: userById.get(booking.userId).room,
          }
        : null,
    })),
    pagination: paginate(page, limit, total),
  })
})

export const getBooking = asyncHandler(async (req, res) => {
  const booking = await getBookingForUser(req.user, req.params.id)
  res.json({ data: { ...booking, id: String(booking._id) } })
})

export const create = asyncHandler(async (req, res) => {
  const booking = await createBooking(req.user, req.body)
  res.status(201).json({ data: { booking } })
})

export const reschedule = asyncHandler(async (req, res) => {
  const booking = await rescheduleBooking(req.user, req.params.id, req.body.start)
  res.json({ data: { booking } })
})

export const cancel = asyncHandler(async (req, res) => {
  const booking = await cancelBooking(req.user, req.params.id, req.body.reason)
  res.json({ data: { booking } })
})

export const checkInBooking = asyncHandler(async (req, res) => {
  const result = await checkIn(req.user, req.params.id, req.body.code)
  res.json({ data: result })
})

export const release = asyncHandler(async (req, res) => {
  if (req.user.role === 'student') throw ApiError.forbidden('Staff only', 'STAFF_ONLY')
  const booking = await staffRelease(req.user, req.params.id, req.body.reason)
  res.json({ data: { booking } })
})

export const extend = asyncHandler(async (req, res) => {
  if (req.user.role === 'student') throw ApiError.forbidden('Staff only', 'STAFF_ONLY')
  const booking = await staffExtend(req.user, req.params.id, req.body.minutes, req.body.reason)
  res.json({ data: { booking } })
})

export const today = asyncHandler(async (req, res) => {
  const start = startOfDay()
  const end = new Date(start.getTime() + 86_400_000)
  const filter = {
    start: { $gte: start, $lt: end },
    ...(req.user.role === 'student'
      ? { userId: req.user._id }
      : req.user.role === 'staff'
        ? { buildingId: { $in: req.user.buildingIds || [] } }
        : {}),
  }
  const bookings = await Booking.find(filter).sort({ start: 1 }).lean()
  res.json({ data: bookings.map((b) => ({ ...b, id: String(b._id) })) })
})
