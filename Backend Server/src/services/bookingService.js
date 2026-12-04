import Building from '../models/Building.js'
import Machine from '../models/Machine.js'
import Booking from '../models/Booking.js'
import Maintenance from '../models/Maintenance.js'
import Announcement from '../models/Announcement.js'
import Setting from '../models/Setting.js'
import User from '../models/User.js'
import config from '../config/env.js'
import ApiError from '../utils/ApiError.js'
import { bookingId } from '../utils/ids.js'
import {
  addDays,
  addMinutes,
  buildingDayRange,
  horizonLimit,
  iso,
  minutesBetween,
  nowInZone,
  startOfDay,
  withinOpeningHours,
} from './time.js'
import { notify } from './notificationService.js'

const ACTIVE = ['upcoming', 'checked-in']
const MAX_RESERVE_WINDOW_MS = 2 * 60 * 60 * 1000

const overlaps = (aStart, aEnd, bStart, bEnd) =>
  new Date(aStart) < new Date(bEnd) && new Date(bStart) < new Date(aEnd)

export function isSuspendedNow(user, now = new Date()) {
  if (!user || user.status === 'suspended') {
    return Boolean(user && (!user.suspendedUntil || user.suspendedUntil > now))
  }
  return Boolean(user.suspendedUntil && user.suspendedUntil > now)
}

export async function getMachineAndBuilding(machineId) {
  const machine = await Machine.findById(machineId)
  if (!machine || machine.isRetired) throw ApiError.notFound('Machine not found', 'MACHINE_NOT_FOUND')
  const building = await Building.findById(machine.buildingId)
  if (!building) throw ApiError.notFound('Building not found', 'BUILDING_NOT_FOUND')
  return { machine, building }
}

/**
 * Bookable slots for a machine on a given day, with taken flags and reasons.
 * Mirrors the student slot picker in the front-end.
 */
export async function getSlots(machineId, dateStr) {
  const { machine, building } = await getMachineAndBuilding(machineId)
  const day = startOfDay(dateStr || nowInZone().toISODate())
  const { start, end } = buildingDayRange(building, day)
  const cycleMs = machine.cycle * 60_000
  const now = Date.now()

  const [bookings, maintenance, announcements, settings] = await Promise.all([
    Booking.find({
      machineId,
      status: { $in: ACTIVE },
      start: { $lt: end },
      end: { $gt: start },
    }).lean(),
    Maintenance.find({
      machineId,
      status: { $in: ['scheduled', 'in-progress'] },
      start: { $lt: end },
    }).lean(),
    Announcement.find({
      status: { $ne: 'expired' },
      blockBookings: true,
      buildingIds: building._id,
      start: { $lt: end },
      end: { $gt: start },
    }).lean(),
    Setting.findById('app').lean(),
  ])

  const slots = []
  let cursor = start.getTime()
  const lastStart = end.getTime() - cycleMs

  while (cursor <= lastStart) {
    const slotStart = new Date(cursor)
    const slotEnd = new Date(cursor + cycleMs)
    let taken = false
    let reason = ''

    if (machine.status === 'out-of-order') {
      taken = true
      reason = 'Out of order'
    } else if (machine.status === 'maintenance') {
      taken = true
      reason = 'Under maintenance'
    } else if (machine.status === 'finished') {
      taken = true
      reason = 'Awaiting collection'
    } else if (slotEnd.getTime() <= now) {
      taken = true
      reason = 'Past'
    } else if (
      bookings.some((b) =>
        overlaps(slotStart, slotEnd, b.start, b.end),
      )
    ) {
      taken = true
      reason = machine.status === 'in-use' ? 'In use' : 'Booked'
    } else if (
      maintenance.some((m) =>
        overlaps(slotStart, slotEnd, m.start, addMinutes(m.start, m.duration)),
      )
    ) {
      taken = true
      reason = 'Maintenance'
    } else if (
      announcements.some((a) => overlaps(slotStart, slotEnd, a.start, a.end))
    ) {
      taken = true
      reason = 'Room closed'
    } else if (!withinOpeningHours(building, slotStart, slotEnd)) {
      taken = true
      reason = 'Outside hours'
    }

    slots.push({
      start: iso(slotStart),
      end: iso(slotEnd),
      taken,
      reason: taken ? reason : 'Free',
    })
    cursor += cycleMs
  }

  return {
    machine: machine.toJSON(),
    building: building.toJSON(),
    date: nowInZone(day).toISODate(),
    slots,
    freeCount: slots.filter((s) => !s.taken).length,
    demoConflictArmed: Boolean(settings?.demo?.forceSlotConflict),
    checkedAt: iso(new Date()),
  }
}

async function assertBookable({ user, machine, building, start, excludeBookingId = null }) {
  if (user.role !== 'student') {
    throw ApiError.forbidden('Only students can book machines', 'STUDENT_ONLY')
  }
  if (user.status === 'suspended' && isSuspendedNow(user)) {
    throw ApiError.forbidden('Your booking privileges are suspended', 'SUSPENDED')
  }
  if (user.status === 'disabled' || user.status === 'pending') {
    throw ApiError.forbidden('This account is not active', 'ACCOUNT_INACTIVE')
  }

  const now = new Date()
  if (start.getTime() < now.getTime() - 60_000) {
    throw new ApiError(400, 'Choose a time in the future', 'SLOT_IN_PAST')
  }

  const end = addMinutes(start, machine.cycle)
  if (!withinOpeningHours(building, start, end)) {
    throw new ApiError(400, `The room is open ${building.opens}–${building.closes}`, 'OUTSIDE_HOURS')
  }

  const horizon = horizonLimit(now, building.rules?.horizon ?? 2)
  if (start > horizon) {
    throw new ApiError(
      400,
      `Bookings open ${building.rules?.horizon ?? 2} day(s) ahead`,
      'HORIZON_EXCEEDED',
    )
  }

  if (machine.status === 'out-of-order' || machine.status === 'maintenance') {
    throw new ApiError(409, 'This machine is not available', 'MACHINE_UNAVAILABLE')
  }

  const clash = await Booking.findOne({
    machineId: machine._id,
    status: { $in: ACTIVE },
    ...(excludeBookingId ? { _id: { $ne: excludeBookingId } } : {}),
    start: { $lt: end },
    end: { $gt: start },
  }).lean()
  if (clash) throw new ApiError(409, 'That slot was just taken', 'SLOT_TAKEN')

  const maintenanceClash = await Maintenance.findOne({
    machineId: machine._id,
    status: { $in: ['scheduled', 'in-progress'] },
    start: { $lt: end },
    $expr: {
      $gt: [{ $add: ['$start', { $multiply: ['$duration', 60_000] }] }, start],
    },
  }).lean()
  if (maintenanceClash) {
    throw new ApiError(409, 'The machine is under maintenance at that time', 'MAINTENANCE_CONFLICT')
  }

  const announcementClash = await Announcement.findOne({
    status: { $ne: 'expired' },
    blockBookings: true,
    buildingIds: building._id,
    start: { $lt: end },
    end: { $gt: start },
  }).lean()
  if (announcementClash) {
    throw new ApiError(409, 'The laundry room is closed at that time', 'ROOM_CLOSED')
  }

  const maxActive = building.rules?.maxActive ?? 1
  const activeCount = await Booking.countDocuments({
    userId: user._id,
    status: 'upcoming',
    end: { $gt: now },
    ...(excludeBookingId ? { _id: { $ne: excludeBookingId } } : {}),
  })
  if (activeCount >= maxActive) {
    throw new ApiError(
      409,
      `You can hold at most ${maxActive} active booking(s)`,
      'BOOKING_LIMIT',
      { max: maxActive },
    )
  }

  return end
}

async function reserveMachineIfNear(machine, start, id) {
  const near = new Date(start).getTime() - Date.now() <= MAX_RESERVE_WINDOW_MS
  if (near && machine.status === 'available') {
    machine.status = 'reserved'
    machine.reservedFor = start
    machine.reservedBookingId = id
    await machine.save()
  }
}

export async function createBooking(user, { machineId, start }) {
  const { machine, building } = await getMachineAndBuilding(machineId)
  const startDate = new Date(start)
  const endDate = await assertBookable({ user, machine, building, start: startDate })

  const settings = await Setting.findById('app').lean()
  if (config.enableDemo && settings?.demo?.forceSlotConflict) {
    await Setting.updateOne({ _id: 'app' }, { $set: { 'demo.forceSlotConflict': false } })
    throw new ApiError(409, 'That slot was just taken', 'SLOT_TAKEN')
  }

  const id = await bookingId()
  let booking
  try {
    booking = await Booking.create({
      _id: id,
      userId: user._id,
      machineId: machine._id,
      buildingId: machine.buildingId,
      start: startDate,
      end: endDate,
      status: 'upcoming',
      source: 'booking',
    })
  } catch (error) {
    if (error.code === 11000) {
      throw new ApiError(409, 'That slot was just taken', 'SLOT_TAKEN')
    }
    throw error
  }

  await reserveMachineIfNear(machine, startDate, id)
  await notify(user._id, {
    title: `Booking confirmed · ${machine.label}`,
    body: `Your ${machine.type} slot starts at ${nowInZone(startDate).toFormat('h:mm a')}. Check in with the machine QR within ${building.rules?.grace ?? 10} minutes.`,
    link: '/app/bookings',
    kind: 'booking',
  })

  return booking
}

export async function rescheduleBooking(user, bookingIdValue, start) {
  const booking = await Booking.findById(bookingIdValue)
  if (!booking) throw ApiError.notFound('Booking not found', 'BOOKING_NOT_FOUND')
  if (booking.userId !== user._id && user.role !== 'admin') {
    throw ApiError.forbidden('This booking belongs to another student')
  }
  if (booking.status !== 'upcoming') {
    throw new ApiError(409, 'Only upcoming bookings can be rescheduled', 'BOOKING_STATE')
  }
  const { machine, building } = await getMachineAndBuilding(booking.machineId)
  const startDate = new Date(start)
  const endDate = await assertBookable({
    user,
    machine,
    building,
    start: startDate,
    excludeBookingId: booking._id,
  })

  const previousStart = booking.start
  booking.start = startDate
  booking.end = endDate
  booking.rescheduledFrom = previousStart
  await booking.save()

  const near = startDate.getTime() - Date.now() <= MAX_RESERVE_WINDOW_MS
  if (near && machine.status === 'available') {
    machine.status = 'reserved'
    machine.reservedFor = startDate
    machine.reservedBookingId = booking._id
    await machine.save()
  } else if (machine.reservedBookingId === booking._id && !near) {
    machine.status = 'available'
    machine.reservedFor = null
    machine.reservedBookingId = null
    await machine.save()
  }

  await notify(user._id, {
    title: `Booking moved · ${machine.label}`,
    body: `Your slot is now ${nowInZone(startDate).toFormat('ccc h:mm a')}.`,
    link: '/app/bookings',
    kind: 'booking',
  })
  return booking
}

export async function cancelBooking(actor, bookingIdValue, reason = '') {
  const booking = await Booking.findById(bookingIdValue)
  if (!booking) throw ApiError.notFound('Booking not found', 'BOOKING_NOT_FOUND')
  if (actor.role === 'student' && booking.userId !== actor._id) {
    throw ApiError.forbidden('This booking belongs to another student')
  }
  if (booking.status !== 'upcoming') {
    throw new ApiError(409, 'Only upcoming bookings can be cancelled', 'BOOKING_STATE')
  }

  booking.status = 'cancelled'
  booking.cancelledAt = new Date()
  booking.cancelReason = reason || 'Cancelled by student'
  await booking.save()

  const machine = await Machine.findById(booking.machineId)
  if (machine && machine.reservedBookingId === booking._id) {
    machine.status = 'available'
    machine.reservedFor = null
    machine.reservedBookingId = null
    await machine.save()
  }

  await notify(booking.userId, {
    title: 'Booking cancelled',
    body: `Your booking on ${machine?.label || 'the machine'} has been cancelled.`,
    link: '/app/bookings',
    kind: 'booking',
  })
  return booking
}

export async function checkIn(user, bookingIdValue, code) {
  const booking = await Booking.findById(bookingIdValue)
  if (!booking) throw ApiError.notFound('Booking not found', 'BOOKING_NOT_FOUND')
  if (booking.userId !== user._id) throw ApiError.forbidden('This booking belongs to another student')
  if (booking.status !== 'upcoming') {
    throw new ApiError(409, 'This booking is no longer open for check-in', 'BOOKING_STATE')
  }
  const { machine, building } = await getMachineAndBuilding(booking.machineId)
  const cleaned = String(code || '').trim().toUpperCase()
  if (!cleaned) throw ApiError.badRequest('Enter or scan the machine code', 'CODE_REQUIRED')
  if (cleaned !== machine.qr.toUpperCase()) {
    throw new ApiError(400, 'That QR code does not match this machine', 'WRONG_CODE')
  }
  if (machine.status === 'out-of-order' || machine.status === 'maintenance') {
    throw new ApiError(409, 'This machine is out of service', 'MACHINE_UNAVAILABLE')
  }

  const now = new Date()
  const graceMins = building.rules?.grace ?? 10
  const startMs = booking.start.getTime()
  if (now.getTime() < startMs) {
    throw new ApiError(400, 'Check-in opens when your slot starts', 'TOO_EARLY', {
      opensAt: iso(booking.start),
    })
  }
  if (now.getTime() > startMs + graceMins * 60_000) {
    throw new ApiError(400, `Check-in closed after ${graceMins} minutes`, 'TOO_LATE')
  }

  booking.status = 'checked-in'
  booking.checkedInAt = now
  booking.graceUntil = null
  await booking.save()

  machine.status = 'in-use'
  machine.startedAt = now
  machine.endsAt = booking.end
  machine.reservedFor = null
  machine.reservedBookingId = null
  await machine.save()

  await notify(user._id, {
    title: `Checked in · ${machine.label}`,
    body: `Your cycle ends at about ${nowInZone(booking.end).toFormat('h:mm a')}. We will notify you when it is done.`,
    link: '/app/bookings',
    kind: 'booking',
  })

  return { booking, machine }
}

function releaseMachineReservation(machine, bookingIdValue) {
  if (!machine) return null
  if (machine.reservedBookingId === bookingIdValue) {
    machine.status = 'available'
    machine.reservedFor = null
    machine.reservedBookingId = null
    return machine.save()
  }
  return null
}

export async function staffRelease(actor, bookingIdValue, reason) {
  const booking = await Booking.findById(bookingIdValue)
  if (!booking) throw ApiError.notFound('Booking not found', 'BOOKING_NOT_FOUND')
  if (actor.role !== 'admin' && !(actor.buildingIds || []).includes(booking.buildingId)) {
    throw ApiError.forbidden('You do not have access to this building', 'BUILDING_FORBIDDEN')
  }
  if (!['upcoming', 'checked-in'].includes(booking.status)) {
    throw new ApiError(409, 'This booking cannot be released', 'BOOKING_STATE')
  }

  booking.status = 'cancelled'
  booking.cancelledAt = new Date()
  booking.cancelReason = reason
  await booking.save()

  const machine = await Machine.findById(booking.machineId)
  if (machine) {
    if (machine.reservedBookingId === booking._id || machine.status === 'in-use') {
      machine.status = 'available'
      machine.startedAt = null
      machine.endsAt = null
      machine.reservedFor = null
      machine.reservedBookingId = null
      await machine.save()
    }
  }

  await notify(booking.userId, {
    title: 'Booking released by staff',
    body: `A staff member released your booking on ${machine?.label || 'the machine'}: ${reason}`,
    link: '/app/bookings',
    kind: 'booking',
  })
  return booking
}

export async function staffExtend(actor, bookingIdValue, minutes, reason) {
  const booking = await Booking.findById(bookingIdValue)
  if (!booking) throw ApiError.notFound('Booking not found', 'BOOKING_NOT_FOUND')
  if (actor.role !== 'admin' && !(actor.buildingIds || []).includes(booking.buildingId)) {
    throw ApiError.forbidden('You do not have access to this building', 'BUILDING_FORBIDDEN')
  }
  if (!['upcoming', 'checked-in'].includes(booking.status)) {
    throw new ApiError(409, 'This booking cannot be extended', 'BOOKING_STATE')
  }

  booking.end = addMinutes(booking.end, minutes)
  await booking.save()

  const machine = await Machine.findById(booking.machineId)
  if (machine) {
    if (machine.status === 'in-use') machine.endsAt = booking.end
    await machine.save()
  }

  await notify(booking.userId, {
    title: 'Booking extended',
    body: `Your booking on ${machine?.label || 'the machine'} was extended by ${minutes} minutes.`,
    link: '/app/bookings',
    kind: 'booking',
  })
  return booking
}

/** Complete cycles whose end time has passed and notify the owner. */
export async function completeFinishedCycles(now = new Date()) {
  const finished = await Machine.find({ status: 'in-use', endsAt: { $lte: now } })
  let count = 0

  for (const machine of finished) {
    machine.status = 'finished'
    machine.endedAt = machine.endsAt || now
    await machine.save()
    count += 1

    const booking = await Booking.findOne({
      machineId: machine._id,
      status: 'checked-in',
    }).sort({ start: -1 })

    if (booking) {
      booking.status = 'completed'
      await booking.save()
      await notify(booking.userId, {
        title: `Cycle finished · ${machine.label}`,
        body: `Your ${machine.type} cycle has finished. Collect your laundry.`,
        link: '/app/bookings',
        kind: 'cycle',
      })
    }
  }
  return count
}

export async function applyStrike(userId, building, title, body) {
  const user = await User.findById(userId)
  if (!user) return null
  user.strikes = (user.strikes || 0) + 1
  const limit = building?.penalties?.strikes ?? 3
  if (user.strikes >= limit) {
    user.status = 'suspended'
    user.suspendedUntil = addDays(new Date(), building?.penalties?.days ?? 7)
  }
  await user.save()
  await notify(userId, { title, body, link: '/app/bookings', kind: 'strike' })
  return user
}

/** Release bookings whose grace window passed and record a strike. */
export async function releaseNoShows(now = new Date()) {
  const candidates = await Booking.find({ status: 'upcoming', start: { $lte: now } }).lean()
  if (!candidates.length) return 0

  const buildings = await Building.find({
    _id: { $in: [...new Set(candidates.map((b) => b.buildingId))] },
  }).lean()
  const buildingById = new Map(buildings.map((b) => [b._id, b]))

  let count = 0
  for (const booking of candidates) {
    const building = buildingById.get(booking.buildingId)
    const grace = building?.rules?.grace ?? 10
    if (now.getTime() <= new Date(booking.start).getTime() + grace * 60_000) continue

    const updated = await Booking.findOneAndUpdate(
      { _id: booking._id, status: 'upcoming' },
      { $set: { status: 'no-show' } },
      { new: true },
    )
    if (!updated) continue
    count += 1

    const machine = await Machine.findById(booking.machineId)
    if (machine) await releaseMachineReservation(machine, booking._id)

    const user = await applyStrike(
      booking.userId,
      building,
      'Booking released · no check-in',
      `You did not check in within ${grace} minutes, so your booking was released and a strike was recorded.`,
    )
    await notify(booking.userId, {
      title: 'No-show recorded',
      body: `Strike ${user?.strikes ?? 1}${user?.status === 'suspended' ? ' — your account is now suspended.' : '.'}`,
      link: '/app/history',
      kind: 'strike',
    })
  }
  return count
}

export async function getBookingForUser(user, bookingIdValue) {
  const booking = await Booking.findById(bookingIdValue).lean()
  if (!booking) throw ApiError.notFound('Booking not found', 'BOOKING_NOT_FOUND')
  if (user.role === 'student' && booking.userId !== user._id) {
    throw ApiError.forbidden('This booking belongs to another student')
  }
  if (
    user.role === 'staff' &&
    !(user.buildingIds || []).includes(booking.buildingId)
  ) {
    throw ApiError.forbidden('You do not have access to this building', 'BUILDING_FORBIDDEN')
  }
  return booking
}

export { ACTIVE, overlaps }
