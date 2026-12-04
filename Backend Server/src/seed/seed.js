import mongoose from 'mongoose'
import bcrypt from 'bcryptjs'
import Building from '../models/Building.js'
import Machine from '../models/Machine.js'
import Booking from '../models/Booking.js'
import QueueEntry from '../models/QueueEntry.js'
import Claim from '../models/Claim.js'
import FaultReport from '../models/FaultReport.js'
import Maintenance from '../models/Maintenance.js'
import MachineHistory from '../models/MachineHistory.js'
import Announcement from '../models/Announcement.js'
import InventoryPart from '../models/InventoryPart.js'
import UnattendedFlag from '../models/UnattendedFlag.js'
import Notification from '../models/Notification.js'
import ActivityLog from '../models/ActivityLog.js'
import BuildingStats from '../models/BuildingStats.js'
import Setting from '../models/Setting.js'
import Counter from '../models/Counter.js'
import User from '../models/User.js'
import config from '../config/env.js'

const MIN = 60_000
const DAY = 86_400_000

const iso = (date) => new Date(date).toISOString()
const at = (base, minutes) => new Date(base.getTime() + minutes * MIN)
const dayAt = (base, offset, hour, minute = 0) => {
  const date = new Date(base)
  date.setDate(date.getDate() + offset)
  date.setHours(hour, minute, 0, 0)
  return date
}

const qr = (building, label) => {
  const suffix = {
    W1: '7Q4K', W2: '3M8P', W3: '9Z2R', W4: '5T6B',
    D1: '2H7N', D2: '8C4L', D3: '6V1S', D4: '4J9D', D5: '1B5F',
  }[label] || '0A0A'
  return `${building}-${label}-${suffix}`
}

const displayName = (fullName) => {
  const parts = fullName.trim().split(/\s+/)
  return `${parts[0]}${parts[1] ? ` ${parts[1][0]}.` : ''}`
}

export const DEMO_ACCOUNTS = [
  { role: 'student', email: 's202312345@kfupm.edu.sa', password: 'student123' },
  { role: 'staff', email: 'ahmed.k@kfupm.edu.sa', password: 'staff123' },
  { role: 'admin', email: 'admin@kfupm.edu.sa', password: 'admin123' },
]

const COLLECTIONS = [
  User, Building, Machine, Booking, QueueEntry, Claim, FaultReport, Maintenance,
  MachineHistory, Announcement, InventoryPart, UnattendedFlag, Notification,
  ActivityLog, BuildingStats, Setting, Counter,
]

function users(now, hashes) {
  const t = (minutes) => at(now, minutes)
  return [
    {
      _id: 'u-faisal', fullName: 'Faisal Alharbi', name: 'Faisal A.',
      email: 's202312345@kfupm.edu.sa', passwordHash: hashes.student,
      role: 'student', studentId: '202312345', buildingId: '812', room: '214',
      status: 'active', strikes: 1, suspendedUntil: null, createdAt: dayAt(now, -90, 10),
      channels: {
        queueTurn: { email: true, inapp: true },
        bookingReminder: { email: true, inapp: true },
        cycleFinished: { email: true, inapp: true },
        unattended: { email: true, inapp: true },
        reportUpdates: { email: true, inapp: false },
      },
      reminderLead: 15,
    },
    {
      _id: 'u-staff-ahmed', fullName: 'Ahmed Khalid', name: 'Ahmed K.',
      email: 'ahmed.k@kfupm.edu.sa', passwordHash: hashes.staff,
      role: 'staff', buildingIds: ['812', '815'], status: 'active', createdAt: dayAt(now, -240, 9),
    },
    {
      _id: 'u-staff-omar', fullName: 'Omar Saleh', name: 'Omar S.',
      email: 'omar.s@kfupm.edu.sa', passwordHash: hashes.staff,
      role: 'staff', buildingIds: ['818'], status: 'active', createdAt: dayAt(now, -200, 9),
    },
    {
      _id: 'u-admin', fullName: 'System Administrator', name: 'You',
      email: 'admin@kfupm.edu.sa', passwordHash: hashes.admin,
      role: 'admin', status: 'active', createdAt: dayAt(now, -300, 9),
    },
    {
      _id: 'u-3310', fullName: 'Yousef M.', name: 'Student #3310',
      email: 's202303310@kfupm.edu.sa', passwordHash: hashes.student,
      role: 'student', studentId: '202303310', buildingId: '812', room: '108',
      status: 'active', strikes: 1, createdAt: dayAt(now, -80, 10),
    },
    {
      _id: 'u-2981', fullName: 'Khalid R.', name: 'Student #2981',
      email: 's202302981@kfupm.edu.sa', passwordHash: hashes.student,
      role: 'student', studentId: '202302981', buildingId: '812', room: '301',
      status: 'active', strikes: 0, createdAt: dayAt(now, -70, 10),
    },
    {
      _id: 'u-3402', fullName: 'Saad J.', name: 'Student #3402',
      email: 's202303402@kfupm.edu.sa', passwordHash: hashes.student,
      role: 'student', studentId: '202303402', buildingId: '812', room: '422',
      status: 'active', strikes: 0, createdAt: dayAt(now, -60, 10),
    },
    {
      _id: 'u-4471', fullName: 'Nawaf A.', name: 'Student #4471',
      email: 's202304471@kfupm.edu.sa', passwordHash: hashes.student,
      role: 'student', studentId: '202304471', buildingId: '812', room: '233',
      status: 'suspended', strikes: 3, suspendedUntil: at(now, 7 * 24 * 60),
      createdAt: dayAt(now, -120, 10),
    },
    {
      _id: 'u-3902', fullName: 'Badr H.', name: 'Student #3902',
      email: 's202303902@kfupm.edu.sa', passwordHash: hashes.student,
      role: 'student', studentId: '202303902', buildingId: '815', room: '117',
      status: 'suspended', strikes: 3, suspendedUntil: at(now, 5 * 24 * 60),
      createdAt: dayAt(now, -110, 10),
    },
  ]
}

function buildings() {
  return [
    {
      _id: '812', name: 'Building 812', location: 'Ground floor, east wing',
      opens: '06:00', closes: '24:00', staffIds: ['u-staff-ahmed'],
      rules: { grace: 10, claim: 10, maxActive: 3, horizon: 2 },
      penalties: { strikes: 3, days: 7, reset: 'semester' },
    },
    {
      _id: '815', name: 'Building 815', location: 'Basement',
      opens: '00:00', closes: '24:00', staffIds: ['u-staff-ahmed'],
      rules: { grace: 10, claim: 10, maxActive: 1, horizon: 2 },
      penalties: { strikes: 3, days: 7, reset: 'semester' },
    },
    {
      _id: '818', name: 'Building 818', location: 'Ground floor',
      opens: '06:00', closes: '24:00', staffIds: ['u-staff-omar'],
      rules: { grace: 10, claim: 10, maxActive: 1, horizon: 2 },
      penalties: { strikes: 3, days: 7, reset: 'semester' },
    },
  ]
}

function machines(now) {
  const mk = (buildingId, label, type, cycle, status, extra = {}) => ({
    _id: `${buildingId}-${label}`, buildingId, label, type,
    model: type === 'washer' ? 'LG WM3400' : 'Samsung DV45',
    cycle, status, qr: qr(buildingId, label), lastServiced: dayAt(now, -30, 11),
    endsAt: null, startedAt: null, reservedFor: null, reservedBookingId: null,
    endedAt: null, faultNote: null, outSince: null, ...extra,
  })
  return [
    mk('812', 'W1', 'washer', 45, 'available'),
    mk('812', 'W2', 'washer', 45, 'in-use', { startedAt: at(now, -21), endsAt: at(now, 24) }),
    mk('812', 'W3', 'washer', 45, 'reserved', { reservedFor: at(now, 20), reservedBookingId: 'b-1' }),
    mk('812', 'W4', 'washer', 45, 'out-of-order', { faultNote: 'Reported: does not drain. Under repair.', outSince: at(now, -26 * 60) }),
    mk('812', 'D1', 'dryer', 50, 'in-use', { startedAt: at(now, -38), endsAt: at(now, 12) }),
    mk('812', 'D2', 'dryer', 50, 'in-use', { startedAt: at(now, -2), endsAt: at(now, 48) }),
    mk('812', 'D3', 'dryer', 50, 'finished', { endedAt: at(now, -18), startedAt: at(now, -68) }),
    mk('812', 'D4', 'dryer', 50, 'available'),
    mk('812', 'D5', 'dryer', 50, 'out-of-order', { faultNote: 'Reported: not heating. Under repair.', outSince: at(now, -5 * 60) }),
    mk('815', 'W1', 'washer', 45, 'available'),
    mk('815', 'W2', 'washer', 45, 'in-use', { startedAt: at(now, -30), endsAt: at(now, 15) }),
    mk('815', 'D1', 'dryer', 50, 'available'),
    mk('815', 'D2', 'dryer', 50, 'available'),
    mk('815', 'D3', 'dryer', 50, 'available'),
    mk('815', 'D4', 'dryer', 50, 'available'),
  ]
}

function bookings(now) {
  const t = (minutes) => at(now, minutes)
  return [
    { _id: 'b-1', userId: 'u-faisal', machineId: '812-W3', buildingId: '812', start: t(20), end: t(65), status: 'upcoming', createdAt: t(-120), source: 'booking' },
    { _id: 'b-2', userId: 'u-faisal', machineId: '812-D2', buildingId: '812', start: t(-2), end: t(48), status: 'checked-in', checkedInAt: t(-2), createdAt: t(-180), source: 'booking' },
    { _id: 'b-3', userId: 'u-faisal', machineId: '812-W1', buildingId: '812', start: dayAt(now, 1, 8), end: dayAt(now, 1, 8, 45), status: 'upcoming', createdAt: t(-60), source: 'booking' },
    { _id: 'b-4', userId: 'u-faisal', machineId: '812-W3', buildingId: '812', start: dayAt(now, -7, 22), end: dayAt(now, -7, 22, 45), status: 'no-show', createdAt: dayAt(now, -8, 12), source: 'booking' },
    { _id: 'b-5', userId: 'u-faisal', machineId: '812-D2', buildingId: '812', start: dayAt(now, -9, 21, 12), end: dayAt(now, -9, 22, 2), status: 'completed', createdAt: dayAt(now, -9, 20), source: 'queue' },
    { _id: 'b-6', userId: 'u-faisal', machineId: '812-W1', buildingId: '812', start: dayAt(now, -9, 20, 15), end: dayAt(now, -9, 21), status: 'completed', createdAt: dayAt(now, -9, 19), source: 'booking' },
    { _id: 'b-7', userId: 'u-faisal', machineId: '812-W2', buildingId: '812', start: dayAt(now, -12, 7), end: dayAt(now, -12, 7, 45), status: 'cancelled', createdAt: dayAt(now, -12, 6), source: 'booking' },
    { _id: 'b-8', userId: 'u-3310', machineId: '812-W3', buildingId: '812', start: t(90), end: t(135), status: 'upcoming', createdAt: t(-240), source: 'booking' },
    { _id: 'b-9', userId: 'u-2981', machineId: '812-W3', buildingId: '812', start: t(150), end: t(195), status: 'upcoming', createdAt: t(-200), source: 'booking' },
    { _id: 'b-10', userId: 'u-3402', machineId: '812-D1', buildingId: '812', start: t(100), end: t(150), status: 'upcoming', createdAt: t(-300), source: 'booking' },
    { _id: 'b-11', userId: 'u-2981', machineId: '812-D1', buildingId: '812', start: t(160), end: t(210), status: 'upcoming', createdAt: t(-280), source: 'booking' },
    { _id: 'b-12', userId: 'u-3310', machineId: '812-D1', buildingId: '812', start: t(220), end: t(270), status: 'upcoming', createdAt: t(-260), source: 'booking' },
    { _id: 'b-13', userId: 'u-3310', machineId: '812-W2', buildingId: '812', start: t(-21), end: t(24), status: 'checked-in', checkedInAt: t(-18), createdAt: t(-90), source: 'booking' },
    { _id: 'b-14', userId: 'u-2981', machineId: '812-D1', buildingId: '812', start: t(-38), end: t(12), status: 'checked-in', checkedInAt: t(-36), createdAt: t(-120), source: 'booking' },
  ]
}

function queueEntries(now) {
  const t = (minutes) => at(now, minutes)
  return [
    { buildingId: '812', machineType: 'washer', userId: 'u-3310', joinedAt: t(-45), status: 'waiting' },
    { buildingId: '812', machineType: 'dryer', userId: 'u-2981', joinedAt: t(-25), status: 'waiting' },
    { buildingId: '812', machineType: 'dryer', userId: 'u-3402', joinedAt: t(-12), status: 'waiting' },
  ]
}

function reports(now) {
  const t = (minutes) => at(now, minutes)
  return [
    { _id: 'R-1042', reportNo: 'R-1042', machineId: '812-W4', buildingId: '812', userId: 'u-3310', category: 'Not draining', description: 'Water stays in the drum after the cycle ends. Tried twice.', photoName: 'drum.jpg', status: 'open', priority: null, createdAt: t(-26 * 60) },
    { _id: 'R-1043', reportNo: 'R-1043', machineId: '812-D5', buildingId: '812', userId: 'u-2981', category: 'Not heating', description: 'Clothes come out cold after a full cycle. The drum turns but there is no heat.', photoName: '', status: 'open', priority: null, createdAt: t(-5 * 60) },
    { _id: 'R-1044', reportNo: 'R-1044', machineId: '812-W2', buildingId: '812', userId: 'u-3402', category: 'Leaking', description: 'A small puddle forms under the front-left corner during the rinse cycle.', photoName: 'leak.jpg', status: 'open', priority: null, createdAt: t(-40) },
    { _id: 'R-1045', reportNo: 'R-1045', machineId: '815-W1', buildingId: '815', userId: 'u-3902', category: 'Door stuck', description: 'The door will not open after the cycle finishes. Clothes are stuck inside.', photoName: '', status: 'open', priority: null, createdAt: t(-2 * 60) },
    { _id: 'R-1030', reportNo: 'R-1030', machineId: '812-D2', buildingId: '812', userId: 'u-faisal', category: 'Does not start', description: 'Pressing start did nothing; no light, no sound.', photoName: 'dryer.jpg', status: 'resolved', priority: 'High', createdAt: dayAt(now, -4, 19), staffNote: 'Door interlock replaced. Tested three cycles.' },
    { _id: 'R-1031', reportNo: 'R-1031', machineId: '812-W1', buildingId: '812', userId: 'u-faisal', category: 'Door stuck', description: 'The door latch feels loose and sometimes will not click shut.', photoName: '', status: 'in-repair', priority: 'Medium', createdAt: dayAt(now, -2, 18), staffNote: 'Latch ordered; temporary fix applied.' },
    { _id: 'R-1032', reportNo: 'R-1032', machineId: '812-D3', buildingId: '812', userId: 'u-faisal', category: 'Not heating', description: 'Clothes still damp after a 50 minute cycle.', photoName: '', status: 'dismissed', priority: 'Low', createdAt: dayAt(now, -5, 17), dismissReason: 'Cannot reproduce — machine reached 62°C in test.' },
  ]
}

function maintenance(now) {
  return [
    { _id: 'm-1', machineId: '812-D1', buildingId: '812', start: at(now, 50), duration: 40, note: 'Filter cleaning', createdAt: at(now, -300) },
    { _id: 'm-2', machineId: '815-W2', buildingId: '815', start: at(now, 30), duration: 30, note: 'Inspection', createdAt: at(now, -240) },
  ]
}

function announcements(now) {
  const t = (minutes) => at(now, minutes)
  return [
    { _id: 'a-1', title: 'Water cut, use Building 815', message: 'The water supply to Building 812 is off until 11 PM. Please use the Building 815 laundry room.', buildingIds: ['812'], start: t(-30), end: t(120), blockBookings: false, status: 'live', authorId: 'u-staff-ahmed', createdAt: t(-60) },
    { _id: 'a-2', title: 'New dryers installed', message: 'Four new dryers are now available on the basement floor.', buildingIds: ['815'], start: dayAt(now, -6, 8), end: dayAt(now, -4, 20), blockBookings: false, status: 'expired', authorId: 'u-staff-ahmed', createdAt: dayAt(now, -7, 8) },
    { _id: 'a-3', title: 'Room closed for cleaning', message: 'The laundry room will be closed 10:00–12:00 for deep cleaning.', buildingIds: ['812'], start: t(600), end: t(720), blockBookings: true, status: 'scheduled', authorId: 'u-staff-ahmed', createdAt: t(-30) },
  ]
}

function inventory() {
  return [
    { _id: 'p-1', name: 'Drain pump', models: ['LG WM3400', 'Samsung DV45'], qty: 1, reorder: 2 },
    { _id: 'p-2', name: 'Drain hose', models: ['LG WM3400'], qty: 6, reorder: 2 },
    { _id: 'p-3', name: 'Door gasket', models: ['LG WM3400', 'Samsung DV45'], qty: 4, reorder: 2 },
    { _id: 'p-4', name: 'Heating element', models: ['Samsung DV45'], qty: 3, reorder: 1 },
    { _id: 'p-5', name: 'Lint filter', models: ['Samsung DV45'], qty: 12, reorder: 4 },
  ]
}

function flags(now) {
  return [
    { _id: 'f-1', machineId: '812-D3', buildingId: '812', flaggedBy: 'u-3310', at: at(now, -12), escalatedAt: at(now, 3), status: 'open', ownerId: 'u-2981', note: 'D3 cycle ended 18 minutes ago and the load has not been collected.', escalated: false },
  ]
}

function notifications(now) {
  const t = (minutes) => at(now, minutes)
  return [
    { userId: 'u-faisal', title: 'Booking reminder · W3', body: 'Your washer slot starts soon. Check in with the machine QR within 10 minutes.', createdAt: t(-5), read: false, link: '/app/bookings', kind: 'booking' },
    { userId: 'u-faisal', title: 'Queue update · Washers', body: 'A washer may free up soon. Keep an eye on your queue position.', createdAt: t(-15), read: false, link: '/app/queue', kind: 'queue' },
    { userId: 'u-faisal', title: 'Cycle finished · D1', body: 'Your dryer cycle finished 12 minutes ago.', createdAt: t(-12), read: true, link: '/app/bookings', kind: 'cycle' },
    { userId: 'u-staff-ahmed', title: 'New fault report · W2', body: 'A student reported leaking in Building 812.', createdAt: t(-40), read: false, link: '/staff/reports', kind: 'report' },
    { userId: 'u-staff-ahmed', title: 'Low stock · Drain pump', body: 'Drain pump is at 1 (reorder at 2).', createdAt: t(-120), read: false, link: '/staff/inventory', kind: 'inventory' },
    { userId: 'u-admin', title: 'Low stock alert', body: 'Building 812 reports Drain pump below its reorder level.', createdAt: t(-120), read: false, link: '/admin/stats', kind: 'inventory' },
  ]
}

function history(now) {
  return [
    { _id: 'h-1', machineId: '812-W4', buildingId: '812', date: dayAt(now, -1, 16), type: 'Repair', details: 'Drain blocked, cleared hose', parts: '—', by: 'Ahmed K.', downtime: '26 h' },
    { _id: 'h-2', machineId: '812-W4', buildingId: '812', date: dayAt(now, -2, 19), type: 'Report', details: 'Not draining (confirmed, High)', parts: '—', by: 'Student', downtime: '' },
    { _id: 'h-3', machineId: '812-W4', buildingId: '812', date: dayAt(now, -17, 13), type: 'Repair', details: 'Drain pump replaced', parts: 'Drain pump ×1', by: 'Ahmed K.', downtime: '9 h' },
    { _id: 'h-4', machineId: '812-W4', buildingId: '812', date: dayAt(now, -25, 10), type: 'Maintenance', details: 'Filter cleaning', parts: '—', by: 'Ahmed K.', downtime: '1 h' },
    { _id: 'h-5', machineId: '812-D2', buildingId: '812', date: dayAt(now, -4, 20), type: 'Repair', details: 'Door interlock replaced, tested 3 cycles', parts: 'Door gasket ×1', by: 'Ahmed K.', downtime: '4 h' },
  ]
}

function stats() {
  return [
    {
      _id: '812', bookings: 1284, utilization: 61, downtime: 58, noShowRate: 7.4, claimMissRate: 11.2, flags: 23,
      peak: [8, 5, 6, 9, 14, 12, 10, 16, 22, 28, 35, 42, 48, 40, 32, 24, 16, 10],
      machineUtil: { W1: 72, W2: 68, W3: 64, W4: 21, D1: 75, D2: 61, D5: 38 },
      faults: [{ machine: 'W4', faults: 5, downtime: 41 }, { machine: 'D5', faults: 2, downtime: 12 }, { machine: 'W2', faults: 1, downtime: 5 }],
      monthly: { bookings: 1012, utilization: 59, reports: 9, confirmed: 7, triageMedian: '3 h 10 min', repairMedian: '19 h', noShowRate: 6.9 },
    },
    {
      _id: '815', bookings: 642, utilization: 43, downtime: 19, noShowRate: 5.1, claimMissRate: 8.4, flags: 9,
      peak: [4, 3, 5, 7, 9, 8, 6, 10, 13, 16, 21, 26, 28, 24, 20, 15, 11, 7],
      machineUtil: { W1: 61, W2: 54, D1: 48, D2: 44, D3: 39, D4: 33 },
      faults: [{ machine: 'W1', faults: 2, downtime: 16 }],
      monthly: { bookings: 508, utilization: 41, reports: 4, confirmed: 3, triageMedian: '4 h 05 min', repairMedian: '22 h', noShowRate: 4.8 },
    },
  ]
}

export async function seedDatabase({ reset = false, now = new Date(), force = false } = {}) {
  if (reset) {
    await Promise.all(COLLECTIONS.map((model) => model.deleteMany({})))
  } else if (!force && (await User.estimatedDocumentCount()) > 0) {
    return { skipped: true, reason: 'Database already contains users' }
  }

  const rounds = config.bcryptRounds
  const [studentHash, staffHash, adminHash] = await Promise.all([
    bcrypt.hash('student123', rounds),
    bcrypt.hash('staff123', rounds),
    bcrypt.hash('admin123', rounds),
  ])
  const hashes = { student: studentHash, staff: staffHash, admin: adminHash }

  await User.insertMany(users(now, hashes))
  await Building.insertMany(buildings())
  await Machine.insertMany(machines(now))
  await Booking.insertMany(bookings(now))
  await QueueEntry.insertMany(queueEntries(now))
  await FaultReport.insertMany(reports(now))
  await Maintenance.insertMany(maintenance(now))
  await Announcement.insertMany(announcements(now))
  await InventoryPart.insertMany(inventory())
  await UnattendedFlag.insertMany(flags(now))
  await Notification.insertMany(notifications(now))
  await MachineHistory.insertMany(history(now))
  await BuildingStats.insertMany(stats())
  await ResourceCounters()
  await ActivityLog.insertMany([
    { by: 'Ahmed K.', byId: 'u-staff-ahmed', buildingId: '812', text: 'Marked W4 out of order (report R-1042).', type: 'machine' },
    { by: 'Ahmed K.', byId: 'u-staff-ahmed', buildingId: '812', text: 'Marked D5 out of order (report R-1043).', type: 'machine' },
  ])
  await Setting.updateOne(
    { _id: 'app' },
    { $set: { demo: { forceSlotConflict: false } } },
    { upsert: true },
  )
  await Promise.all(COLLECTIONS.map((model) => model.syncIndexes()))

  return {
    skipped: false,
    seededAt: iso(now),
    accounts: DEMO_ACCOUNTS,
    counts: {
      users: 9,
      buildings: 3,
      machines: 15,
      bookings: 14,
      reports: 7,
    },
  }
}

async function ResourceCounters() {
  await Counter.insertMany([
    { _id: 'booking', value: 2500, startAt: 2500 },
    { _id: 'report', value: 1045, startAt: 1045 },
    { _id: 'flag', value: 1, startAt: 1 },
    { _id: 'inventory', value: 5, startAt: 5 },
  ])
}

export default seedDatabase
