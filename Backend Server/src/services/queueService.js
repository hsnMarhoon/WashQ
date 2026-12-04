import Building from '../models/Building.js'
import Machine from '../models/Machine.js'
import QueueEntry from '../models/QueueEntry.js'
import Claim from '../models/Claim.js'
import User from '../models/User.js'
import ApiError from '../utils/ApiError.js'
import { addMinutes } from './time.js'
import { notify } from './notificationService.js'
import { applyStrike } from './bookingService.js'
import * as bookingService from './bookingService.js'

const TYPES = ['washer', 'dryer']

function assertStudent(user) {
  if (user.role !== 'student') {
    throw ApiError.forbidden('Only students can join a queue', 'STUDENT_ONLY')
  }
  if (user.status === 'suspended' || user.status === 'disabled') {
    throw ApiError.forbidden('Your account cannot join a queue', 'SUSPENDED')
  }
}

async function buildingFor(user, buildingId) {
  const building = await Building.findById(buildingId || user.buildingId)
  if (!building) throw ApiError.notFound('Building not found', 'BUILDING_NOT_FOUND')
  return building
}

export async function joinQueue(user, type) {
  assertStudent(user)
  if (!TYPES.includes(type)) throw ApiError.badRequest('Unknown machine type', 'INVALID_TYPE')
  const building = await buildingFor(user)

  const activeClaim = await Claim.findOne({ userId: user._id, status: 'active' }).lean()
  if (activeClaim) {
    throw new ApiError(409, 'You already have a machine to claim', 'ALREADY_CLAIMING')
  }

  const existing = await QueueEntry.findOne({
    userId: user._id,
    buildingId: building._id,
    machineType: type,
    status: 'waiting',
  }).lean()
  if (existing) throw new ApiError(409, 'You are already in this queue', 'ALREADY_QUEUED')

  const entry = await QueueEntry.create({
    buildingId: building._id,
    machineType: type,
    userId: user._id,
    status: 'waiting',
    joinedAt: new Date(),
  })

  const position = await QueueEntry.countDocuments({
    buildingId: building._id,
    machineType: type,
    status: 'waiting',
    joinedAt: { $lte: entry.joinedAt },
  })

  return { entry, position }
}

export async function leaveQueue(user, type) {
  assertStudent(user)
  const building = await buildingFor(user)
  await QueueEntry.deleteMany({
    userId: user._id,
    buildingId: building._id,
    machineType: type,
    status: 'waiting',
  })
  return { left: true }
}

/** A student's live queue position across both machine types. */
export async function myQueue(user) {
  const building = await buildingFor(user)
  const entries = await QueueEntry.find({
    userId: user._id,
    buildingId: building._id,
    status: { $in: ['waiting', 'claimed'] },
  }).lean()

  const claim = await Claim.findOne({ userId: user._id, status: 'active' }).lean()
  const claimMachine = claim ? await Machine.findById(claim.machineId).lean() : null

  const result = {}
  for (const type of TYPES) {
    const entry = entries.find((e) => e.machineType === type)
    const waiting = await QueueEntry.find({
      buildingId: building._id,
      machineType: type,
      status: 'waiting',
    })
      .sort({ joinedAt: 1 })
      .lean()
    const position = entry
      ? waiting.findIndex((e) => String(e._id) === String(entry._id)) + 1 ||
        (entry.status === 'claimed' ? 1 : 0)
      : 0
    const waitingUsers = await User.find({ _id: { $in: waiting.map((e) => e.userId) } }).lean()
    const userById = new Map(waitingUsers.map((u) => [u._id, u]))
    result[type] = {
      joined: Boolean(entry),
      status: entry?.status || null,
      position,
      waiting: waiting.length,
      entries: waiting.map((e, index) => ({
        ...e,
        id: String(e._id),
        position: index + 1,
        user: userById.get(e.userId)
          ? {
              id: e.userId,
              name: userById.get(e.userId).name,
              fullName: userById.get(e.userId).fullName,
              room: userById.get(e.userId).room,
            }
          : null,
      })),
    }
  }

  return {
    building: building.toJSON(),
    queues: result,
    claim: claim
      ? {
          ...claim,
          id: String(claim._id),
          machine: claimMachine ? { id: claimMachine._id, label: claimMachine.label, qr: claimMachine.qr } : null,
        }
      : null,
  }
}

/** Staff view of every queue in their rooms. */
export async function staffQueueOverview(user, { buildingId, type } = {}) {
  const buildings = user.role === 'admin'
    ? await Building.find().lean()
    : await Building.find({ _id: { $in: user.buildingIds || [] } }).lean()

  const ids = buildingId ? [buildingId] : buildings.map((b) => b._id)
  const filter = { buildingId: { $in: ids } }
  if (type) filter.machineType = type

  const [waiting, claims] = await Promise.all([
    QueueEntry.find({ ...filter, status: 'waiting' }).sort({ joinedAt: 1 }).lean(),
    Claim.find({ buildingId: { $in: ids }, status: 'active' }).lean(),
  ])

  const userIds = [...new Set([...waiting.map((e) => e.userId), ...claims.map((c) => c.userId)])]
  const users = await User.find({ _id: { $in: userIds } }).lean()
  const userById = new Map(users.map((u) => [u._id, u]))

  const queues = {}
  for (const building of buildings) {
    if (buildingId && building._id !== buildingId) continue
    for (const machineType of TYPES) {
      if (type && type !== machineType) continue
      const key = `${building._id}-${machineType}`
      queues[key] = {
        buildingId: building._id,
        machineType,
        waiting: waiting
          .filter((e) => e.buildingId === building._id && e.machineType === machineType)
          .map((e, index) => ({
            ...e,
            id: String(e._id),
            position: index + 1,
            user: userById.get(e.userId)
              ? {
                  id: e.userId,
                  name: userById.get(e.userId).name,
                  fullName: userById.get(e.userId).fullName,
                  room: userById.get(e.userId).room,
                }
              : null,
          })),
        claim: claims.find((c) => c.queueKey === key) || null,
      }
    }
  }

  return queues
}

async function nextClaim(queueKey, building, machine, now = new Date()) {
  const [machineType] = [queueKey.split('-')[1]]
  const head = await QueueEntry.findOne({
    buildingId: building._id,
    machineType,
    status: 'waiting',
  }).sort({ joinedAt: 1 })

  if (!head) return null

  const existing = await Claim.findOne({ queueKey, status: 'active' }).lean()
  if (existing) return existing

  head.status = 'claimed'
  await head.save()

  const claim = await Claim.create({
    queueKey,
    buildingId: building._id,
    machineType,
    machineId: machine._id,
    userId: head.userId,
    endsAt: addMinutes(now, building.rules?.claim ?? 10),
    status: 'active',
  })

  await notify(head.userId, {
    title: "It's your turn",
    body: `${machine.label} is free. Claim it within ${building.rules?.claim ?? 10} minutes.`,
    link: '/app/queue',
    kind: 'queue',
  })

  return claim
}

/** Create claims for finished machines that have students waiting. */
export async function promoteQueues(now = new Date()) {
  const finished = await Machine.find({ status: 'finished' }).lean()
  let created = 0

  for (const machine of finished) {
    const queueKey = `${machine.buildingId}-${machine.type}`
    const active = await Claim.findOne({ queueKey, status: 'active' }).lean()
    if (active) continue

    const waiting = await QueueEntry.exists({
      buildingId: machine.buildingId,
      machineType: machine.type,
      status: 'waiting',
    })
    if (!waiting) continue

    const building = await Building.findById(machine.buildingId)
    if (!building) continue
    const claim = await nextClaim(queueKey, building, machine, now)
    if (claim) created += 1
  }
  return created
}

/** Expire overdue claims, record a strike and pass the turn on. */
export async function expireClaims(now = new Date()) {
  const expired = await Claim.find({ status: 'active', endsAt: { $lte: now } })
  let count = 0

  for (const claim of expired) {
    const building = await Building.findById(claim.buildingId)
    const machine = await Machine.findById(claim.machineId)

    claim.status = 'expired'
    claim.resolvedAt = now
    await claim.save()

    await QueueEntry.updateMany(
      { userId: claim.userId, buildingId: claim.buildingId, machineType: claim.machineType, status: 'claimed' },
      { $set: { status: 'expired' } },
    )

    if (machine && machine.status === 'finished' && machine._id === claim.machineId) {
      machine.status = 'available'
      machine.endedAt = null
      await machine.save()
    }

    const user = await applyStrike(
      claim.userId,
      building,
      'Claim window expired',
      `Your claim window expired and one no-show strike was recorded.`,
    )
    await notify(claim.userId, {
      title: 'Claim window expired',
      body: `You missed your turn for ${machine?.label || 'the machine'}. Strike ${user?.strikes ?? 1}.`,
      link: '/app/queue',
      kind: 'strike',
    })

    if (machine && building) {
      await nextClaim(claim.queueKey, building, machine, now)
    }
    count += 1
  }
  return count
}

/** Claim the machine currently offered to this student. */
export async function claimTurn(user, claimId = null) {
  assertStudent(user)
  const claim = claimId
    ? await Claim.findOne({ _id: claimId, userId: user._id, status: 'active' })
    : await Claim.findOne({ userId: user._id, status: 'active' })

  if (!claim) throw new ApiError(404, 'You have no active claim', 'NO_CLAIM')
  if (claim.endsAt.getTime() <= Date.now()) {
    throw new ApiError(409, 'Your claim window has expired', 'CLAIM_EXPIRED')
  }

  const machine = await Machine.findById(claim.machineId)
  if (!machine) throw ApiError.notFound('Machine not found', 'MACHINE_NOT_FOUND')

  const now = new Date()
  const booking = await bookingService.createBooking(user, {
    machineId: machine._id,
    start: now,
  })

  booking.source = 'queue'
  await booking.save()

  claim.status = 'claimed'
  claim.resolvedAt = now
  await claim.save()

  await QueueEntry.deleteMany({
    userId: user._id,
    buildingId: claim.buildingId,
    machineType: claim.machineType,
    status: 'claimed',
  })

  machine.status = 'reserved'
  machine.reservedFor = booking.start
  machine.reservedBookingId = booking._id
  machine.endedAt = null
  await machine.save()

  return { booking, machine, claim }
}

/** Pass the current turn to the next student without a strike. */
export async function skipTurn(user) {
  assertStudent(user)
  const claim = await Claim.findOne({ userId: user._id, status: 'active' })
  if (!claim) throw new ApiError(404, 'You have no active claim', 'NO_CLAIM')

  claim.status = 'skipped'
  claim.resolvedAt = new Date()
  await claim.save()

  await QueueEntry.updateMany(
    { userId: user._id, buildingId: claim.buildingId, machineType: claim.machineType, status: 'claimed' },
    { $set: { status: 'skipped' } },
  )

  const [building, machine] = await Promise.all([
    Building.findById(claim.buildingId),
    Machine.findById(claim.machineId),
  ])
  if (building && machine) await nextClaim(claim.queueKey, building, machine)

  return { skipped: true }
}

/** Admin/staff: remove a student from a queue and expire their claim. */
export async function removeFromQueue(actor, queueEntryId, reason = 'Removed by staff') {
  const entry = await QueueEntry.findById(queueEntryId)
  if (!entry) throw ApiError.notFound('Queue entry not found', 'ENTRY_NOT_FOUND')
  if (actor.role !== 'admin' && !(actor.buildingIds || []).includes(entry.buildingId)) {
    throw ApiError.forbidden('You do not have access to this building', 'BUILDING_FORBIDDEN')
  }
  await QueueEntry.deleteOne({ _id: entry._id })
  await Claim.updateMany(
    { userId: entry.userId, buildingId: entry.buildingId, machineType: entry.machineType, status: 'active' },
    { $set: { status: 'expired', resolvedAt: new Date() } },
  )
  await notify(entry.userId, {
    title: 'Removed from queue',
    body: reason,
    link: '/app/queue',
    kind: 'queue',
  })
  return { removed: true }
}

export { addMinutes }
