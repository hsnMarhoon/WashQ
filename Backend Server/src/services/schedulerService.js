import Building from '../models/Building.js'
import Machine from '../models/Machine.js'
import Announcement from '../models/Announcement.js'
import UnattendedFlag from '../models/UnattendedFlag.js'
import Setting from '../models/Setting.js'
import Booking from '../models/Booking.js'
import QueueEntry from '../models/QueueEntry.js'
import Claim from '../models/Claim.js'
import config from '../config/env.js'
import { notifyMany } from './notificationService.js'
import { completeFinishedCycles, releaseNoShows } from './bookingService.js'
import { promoteQueues, expireClaims } from './queueService.js'
import { addDays, addMinutes } from './time.js'

let timer = null
let running = false

/** Advance all time-based state by one tick. Safe to call manually in tests. */
export async function runTick(now = new Date()) {
  if (running) return { skipped: true }
  running = true
  try {
    const cycles = await completeFinishedCycles(now)
    const claimsPromoted = await promoteQueues(now)
    const claimsExpired = await expireClaims(now)
    const noShows = await releaseNoShows(now)

    // Escalate unattended-laundry flags after their 15-minute grace period.
    const flags = await UnattendedFlag.find({
      status: 'open',
      escalated: false,
      escalatedAt: { $lte: now },
    })
    for (const flag of flags) {
      flag.escalated = true
      await flag.save()
      const building = await Building.findById(flag.buildingId).lean()
      await notifyMany(building?.staffIds || [], {
        title: 'Unattended laundry escalated',
        body: 'A flagged load is still uncollected after 15 minutes. Please move it to the holding shelf.',
        link: '/staff/live',
        kind: 'flag',
      })
    }

    // Match persisted state so a room closure ended by staff cannot be reopened.
    const [ended, started] = await Promise.all([
      Announcement.updateMany(
        { status: { $in: ['scheduled', 'live'] }, end: { $lte: now } },
        { $set: { status: 'expired' } },
      ),
      Announcement.updateMany(
        { status: 'scheduled', start: { $lte: now }, end: { $gt: now } },
        { $set: { status: 'live' } },
      ),
    ])

    return {
      skipped: false,
      cycles,
      claimsPromoted,
      claimsExpired,
      noShows,
      flagsEscalated: flags.length,
      announcements: ended.modifiedCount + started.modifiedCount,
    }
  } finally {
    running = false
  }
}

export function startScheduler() {
  if (timer) return timer
  timer = setInterval(() => {
    runTick().catch((error) => console.error('[scheduler]', error.message))
  }, config.tickMs)
  timer.unref?.()
  console.log(`[scheduler] ticking every ${config.tickMs} ms`)
  return timer
}

export function stopScheduler() {
  if (timer) clearInterval(timer)
  timer = null
}

/* ------------------------------------------------------------------ demo */

export async function demoFinishMachine(user, machineId) {
  const scope = machineId
    ? { _id: machineId }
    : user.role === 'student'
      ? { buildingId: user.buildingId }
      : { buildingId: { $in: user.buildingIds || [] } }
  const machine = await Machine.findOne({
    ...scope,
    status: { $in: ['in-use', 'available', 'reserved'] },
  }).sort({ label: 1 })
  if (!machine) return { ok: false, reason: 'No machine available in your building' }
  machine.status = 'finished'
  machine.endedAt = new Date()
  machine.endsAt = new Date()
  if (!machine.startedAt) machine.startedAt = addMinutes(new Date(), -machine.cycle)
  await machine.save()
  await runTick(new Date())
  return { ok: true, machine }
}

export async function demoAdvanceQueue(user) {
  const entries = await QueueEntry.find({
    userId: user._id,
    status: 'waiting',
  }).sort({ joinedAt: 1 })

  if (!entries.length) return { ok: false, reason: 'Join a queue first' }

  const entry = entries[0]
  await QueueEntry.updateMany(
    {
      buildingId: entry.buildingId,
      machineType: entry.machineType,
      status: 'waiting',
      joinedAt: { $lt: entry.joinedAt },
    },
    { $set: { joinedAt: new Date(Date.now() + 1) } },
  )

  const machine = await Machine.findOne({
    buildingId: entry.buildingId,
    type: entry.machineType,
  }).sort({ label: 1 })
  if (machine && machine.status !== 'finished') {
    machine.status = 'finished'
    machine.endedAt = new Date()
    await machine.save()
  }
  await runTick(new Date())
  return { ok: true, queueKey: `${entry.buildingId}-${entry.machineType}` }
}

export async function demoExpireClaim(user) {
  const claim = await Claim.findOne({ userId: user._id, status: 'active' })
  if (!claim) return { ok: false, reason: 'You have no active claim' }
  claim.endsAt = addMinutes(new Date(), -1)
  await claim.save()
  await runTick(new Date())
  return { ok: true }
}

export async function demoExpireCheckIn(user) {
  const booking = await Booking.findOne({
    userId: user._id,
    status: 'upcoming',
    start: { $gt: new Date(Date.now() - 24 * 60 * 60_000) },
  }).sort({ start: 1 })
  if (!booking) return { ok: false, reason: 'You have no upcoming booking' }
  booking.start = addMinutes(new Date(), -60)
  booking.end = addMinutes(new Date(), 60)
  await booking.save()
  await runTick(new Date())
  return { ok: true, booking }
}

export async function demoSuspend(user, days = 7) {
  user.status = 'suspended'
  user.strikes = Math.max(user.strikes || 0, 3)
  user.suspendedUntil = addDays(new Date(), days)
  await user.save()
  return { ok: true, suspendedUntil: user.suspendedUntil }
}

export async function demoForceConflict() {
  await Setting.updateOne(
    { _id: 'app' },
    { $set: { 'demo.forceSlotConflict': true } },
    { upsert: true },
  )
  return { ok: true }
}

export async function clearDemoState() {
  await Setting.updateOne(
    { _id: 'app' },
    { $set: { 'demo.forceSlotConflict': false } },
    { upsert: true },
  )
}

export { addMinutes }
