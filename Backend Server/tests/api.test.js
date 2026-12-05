import { after, before, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
import { MongoMemoryServer } from 'mongodb-memory-server'

process.env.NODE_ENV = 'test'
process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/washq-test-placeholder'
process.env.JWT_SECRET = 'test-only-secret-that-is-long-enough-0123456789'
process.env.JWT_EXPIRES_IN = '1h'
process.env.APP_TIMEZONE = 'Asia/Riyadh'
process.env.TZ = 'Asia/Riyadh'
process.env.BCRYPT_ROUNDS = '8'
process.env.ENABLE_DEMO = 'true'
process.env.SEED_ON_START = 'false'

let memory
let app
let api
let User
let Machine
let Booking
let InventoryPart
let seededModels
const tokens = {}
const ids = {}

const auth = (token) => ({ Authorization: `Bearer ${token}` })

async function login(email, password = 'student123') {
  const res = await api.post('/api/auth/login').send({ email, password })
  assert.equal(res.status, 200, JSON.stringify(res.body))
  return res.body.data.token
}

async function makeStudent({ id, email, studentId, buildingId, room = '101' }) {
  await User.create({
    _id: id,
    fullName: `Test ${id}`,
    name: `Test ${id}`,
    email,
    studentId,
    buildingId,
    room,
    passwordHash: await User.hashPassword('student123', 8),
    role: 'student',
    status: 'active',
  })
  return login(email)
}

async function freeSlot(token, machineId, after = Date.now()) {
  const res = await api.get(`/api/machines/${machineId}/slots`).set(auth(token))
  assert.equal(res.status, 200, JSON.stringify(res.body))
  const slot = res.body.data.slots.find(
    (item) => !item.taken && new Date(item.start).getTime() > after,
  )
  assert.ok(slot, `no free slot on ${machineId}`)
  return slot
}

before(async () => {
  memory = await MongoMemoryServer.create({ instance: { args: ['--nounixsocket'] } })
  const [{ connectDatabase }, { createApp }, { seedDatabase }] = await Promise.all([
    import('../src/config/database.js'),
    import('../src/app.js'),
    import('../src/seed/seed.js'),
  ])
  await connectDatabase(memory.getUri())
  const seedResult = await seedDatabase({ reset: true })
  seededModels = seedResult
  ;({ default: User } = await import('../src/models/User.js'))
  ;({ default: Machine } = await import('../src/models/Machine.js'))
  ;({ default: Booking } = await import('../src/models/Booking.js'))
  ;({ default: InventoryPart } = await import('../src/models/InventoryPart.js'))

  app = createApp()
  api = request(app)

  tokens.student = await login('s202312345@kfupm.edu.sa')
  tokens.staff = await login('ahmed.k@kfupm.edu.sa', 'staff123')
  tokens.admin = await login('admin@kfupm.edu.sa', 'admin123')

  tokens.a = await makeStudent({
    id: 'u-test-a',
    email: 's202390001@kfupm.edu.sa',
    studentId: '202390001',
    buildingId: '812',
  })
  tokens.b = await makeStudent({
    id: 'u-test-b',
    email: 's202390002@kfupm.edu.sa',
    studentId: '202390002',
    buildingId: '812',
    room: '202',
  })
  tokens.c = await makeStudent({
    id: 'u-test-c',
    email: 's202390003@kfupm.edu.sa',
    studentId: '202390003',
    buildingId: '815',
    room: '303',
  })
})

after(async () => {
  const { disconnectDatabase } = await import('../src/config/database.js')
  await disconnectDatabase()
  await memory?.stop()
})

describe('system', () => {
  it('reports health and seeded data', async () => {
    const health = await api.get('/api/health')
    assert.equal(health.status, 200)
    assert.equal(health.body.data.status, 'ok')
    assert.equal(health.body.data.database, 'connected')
    assert.equal(seededModels.counts.users, 9)
  })

  it('returns a 404 envelope for unknown routes', async () => {
    const res = await api.get('/api/does-not-exist')
    assert.equal(res.status, 404)
    assert.equal(res.body.error.code, 'ROUTE_NOT_FOUND')
  })

  it('rejects malformed input with field errors', async () => {
    const res = await api.post('/api/auth/register').send({ email: 'student@example.com' })
    assert.equal(res.status, 422)
    assert.equal(res.body.error.code, 'VALIDATION_ERROR')
    assert.ok(res.body.error.details.email)
  })
})

describe('authentication', () => {
  it('signs in the three demo accounts', async () => {
    assert.ok(tokens.student)
    assert.ok(tokens.staff)
    assert.ok(tokens.admin)
    const me = await api.get('/api/auth/me').set(auth(tokens.student))
    assert.equal(me.status, 200)
    assert.equal(me.body.data.user.role, 'student')
    assert.equal(me.body.data.user.email, 's202312345@kfupm.edu.sa')
  })

  it('rejects bad credentials without leaking whether the email exists', async () => {
    const res = await api.post('/api/auth/login').send({
      email: 's202312345@kfupm.edu.sa',
      password: 'wrong-password',
    })
    assert.equal(res.status, 401)
    assert.equal(res.body.error.code, 'INVALID_CREDENTIALS')
  })

  it('registers, requires activation, then activates the account', async () => {
    const email = 's202390099@kfupm.edu.sa'
    const register = await api.post('/api/auth/register').send({
      fullName: 'New Student',
      email,
      studentId: '202390099',
      buildingId: '812',
      room: '404',
      password: 'newstudent123',
      confirmPassword: 'newstudent123',
    })
    assert.equal(register.status, 201, JSON.stringify(register.body))
    assert.ok(register.body.data.activationToken)

    const early = await api.post('/api/auth/login').send({ email, password: 'newstudent123' })
    assert.equal(early.status, 403)
    assert.equal(early.body.error.code, 'ACCOUNT_PENDING')

    const activate = await api.post('/api/auth/activate').send({
      token: register.body.data.activationToken,
    })
    assert.equal(activate.status, 200)

    const later = await api.post('/api/auth/login').send({ email, password: 'newstudent123' })
    assert.equal(later.status, 200)
    assert.equal(later.body.data.user.status, 'active')
  })

  it('prevents duplicate email registration', async () => {
    const res = await api.post('/api/auth/register').send({
      fullName: 'Copy Cat',
      email: 's202312345@kfupm.edu.sa',
      studentId: '202390098',
      buildingId: '812',
      password: 'newstudent123',
      confirmPassword: 'newstudent123',
    })
    assert.equal(res.status, 409)
    assert.equal(res.body.error.code, 'EMAIL_TAKEN')
  })

  it('supports forgot/reset password', async () => {
    const forgot = await api.post('/api/auth/forgot-password').send({
      email: 's202312345@kfupm.edu.sa',
    })
    assert.equal(forgot.status, 200)
    assert.ok(forgot.body.data.resetToken)

    const reset = await api.post('/api/auth/reset-password').send({
      token: forgot.body.data.resetToken,
      password: 'brandnew123',
      confirmPassword: 'brandnew123',
    })
    assert.equal(reset.status, 200)
    assert.equal((await login('s202312345@kfupm.edu.sa', 'brandnew123')).length > 20, true)

    // Restore the documented demo password for the remaining tests.
    const second = await api.post('/api/auth/forgot-password').send({
      email: 's202312345@kfupm.edu.sa',
    })
    await api.post('/api/auth/reset-password').send({
      token: second.body.data.resetToken,
      password: 'student123',
      confirmPassword: 'student123',
    })
  })
})

describe('bookings', () => {
  it('lists machines for the student building only', async () => {
    const res = await api.get('/api/machines').set(auth(tokens.a))
    assert.equal(res.status, 200)
    assert.ok(res.body.data.length >= 9)
    assert.ok(res.body.data.every((machine) => machine.buildingId === '812'))
  })

  it('generates slots with taken reasons', async () => {
    const res = await api.get('/api/machines/812-W4/slots').set(auth(tokens.a))
    assert.equal(res.status, 200)
    assert.ok(res.body.data.slots.length > 0)
    assert.ok(res.body.data.slots.every((slot) => slot.taken))
    assert.equal(res.body.data.slots[0].reason, 'Out of order')
  })

  it('creates, conflicts, reschedules and cancels bookings', async () => {
    const slotA = await freeSlot(tokens.a, '812-W1')
    const first = await api
      .post('/api/bookings')
      .set(auth(tokens.a))
      .send({ machineId: '812-W1', start: slotA.start })
    assert.equal(first.status, 201, JSON.stringify(first.body))
    ids.bookingA = first.body.data.booking.id

    const conflict = await api
      .post('/api/bookings')
      .set(auth(tokens.a))
      .send({ machineId: '812-W1', start: slotA.start })
    assert.equal(conflict.status, 409)
    assert.equal(conflict.body.error.code, 'SLOT_TAKEN')

    const slotB = await freeSlot(tokens.a, '812-W1', new Date(slotA.start).getTime() + 60_000)
    const reschedule = await api
      .patch(`/api/bookings/${ids.bookingA}`)
      .set(auth(tokens.a))
      .send({ start: slotB.start })
    assert.equal(reschedule.status, 200)
    assert.equal(reschedule.body.data.booking.start, slotB.start)

    const cancel = await api
      .post(`/api/bookings/${ids.bookingA}/cancel`)
      .set(auth(tokens.a))
      .send({ reason: 'Changed plans' })
    assert.equal(cancel.status, 200)
    assert.equal(cancel.body.data.booking.status, 'cancelled')
  })

  it('enforces the per-building active booking cap', async () => {
    const created = []
    for (const machineId of ['812-W1', '812-W2', '812-D2']) {
      const slot = await freeSlot(tokens.a, machineId)
      const res = await api
        .post('/api/bookings')
        .set(auth(tokens.a))
        .send({ machineId, start: slot.start })
      assert.equal(res.status, 201, JSON.stringify(res.body))
      created.push(res.body.data.booking.id)
    }
    const slot = await freeSlot(tokens.a, '812-D4')
    const limit = await api
      .post('/api/bookings')
      .set(auth(tokens.a))
      .send({ machineId: '812-D4', start: slot.start })
    assert.equal(limit.status, 409)
    assert.equal(limit.body.error.code, 'BOOKING_LIMIT')
    for (const id of created) {
      await api.post(`/api/bookings/${id}/cancel`).set(auth(tokens.a)).send({ reason: 'test cleanup' })
    }
  })

  it('checks in with the machine QR, completes the cycle and notifies', async () => {
    const start = new Date()
    const end = new Date(start.getTime() + 45 * 60_000)
    await Booking.create({
      _id: 'b-test-checkin',
      userId: 'u-test-c',
      machineId: '815-W1',
      buildingId: '815',
      start,
      end,
      status: 'upcoming',
      source: 'booking',
    })
    const early = await api
      .post('/api/bookings/b-test-checkin/check-in')
      .set(auth(tokens.c))
      .send({ code: '815-W1-7Q4K' })
    assert.equal(early.status, 200, JSON.stringify(early.body))
    assert.equal(early.body.data.booking.status, 'checked-in')
    assert.equal(early.body.data.machine.status, 'in-use')

    const wrong = await api
      .post('/api/bookings/b-test-checkin/check-in')
      .set(auth(tokens.c))
      .send({ code: 'nope' })
    assert.equal(wrong.status, 409)

    await Machine.updateOne({ _id: '815-W1' }, { $set: { endsAt: new Date(Date.now() - 1000) } })
    const tick = await api.post('/api/demo/tick').set(auth(tokens.a))
    assert.equal(tick.status, 200)
    const machine = await Machine.findById('815-W1').lean()
    assert.equal(machine.status, 'finished')
    const booking = await Booking.findById('b-test-checkin').lean()
    assert.equal(booking.status, 'completed')
  })
})

describe('queues', () => {
  it('joins, claims and books a finished machine', async () => {
    const join = await api.post('/api/queues/join').set(auth(tokens.c)).send({ type: 'washer' })
    assert.equal(join.status, 201)
    assert.ok(join.body.data.position >= 1)

    await Machine.updateOne(
      { _id: '815-W2' },
      { $set: { status: 'finished', endedAt: new Date() } },
    )
    await api.post('/api/demo/tick').set(auth(tokens.c))

    const mine = await api.get('/api/queues/mine').set(auth(tokens.c))
    assert.equal(mine.status, 200)
    assert.equal(mine.body.data.queues.washer.joined, true)
    assert.ok(mine.body.data.claim, JSON.stringify(mine.body.data))

    const claim = await api.post('/api/queues/claim').set(auth(tokens.c))
    assert.equal(claim.status, 200, JSON.stringify(claim.body))
    assert.ok(claim.body.data.booking.id)
    assert.equal(claim.body.data.booking.source, 'queue')

    const leave = await api.post('/api/queues/leave').set(auth(tokens.c)).send({ type: 'dryer' })
    assert.equal(leave.status, 200)
  })

  it('rejects duplicate queue entries', async () => {
    await api.post('/api/queues/join').set(auth(tokens.c)).send({ type: 'dryer' })
    const duplicate = await api.post('/api/queues/join').set(auth(tokens.c)).send({ type: 'dryer' })
    assert.equal(duplicate.status, 409)
    assert.equal(duplicate.body.error.code, 'ALREADY_QUEUED')
    await api.post('/api/queues/leave').set(auth(tokens.c)).send({ type: 'dryer' })
  })
})

describe('faults and repairs', () => {
  it('lets a student report a fault, staff confirm and repair it', async () => {
    const report = await api
      .post('/api/reports')
      .set(auth(tokens.b))
      .send({
        machineId: '812-W1',
        category: 'Unusual noise',
        description: 'A loud banging noise starts during the spin cycle and does not stop.',
      })
    assert.equal(report.status, 201, JSON.stringify(report.body))
    const reportNo = report.body.data.report.id

    const open = await api.get('/api/reports?status=open').set(auth(tokens.staff))
    assert.equal(open.status, 200)
    assert.ok(open.body.data.some((item) => item.id === reportNo))

    const confirm = await api
      .patch(`/api/reports/${reportNo}/confirm`)
      .set(auth(tokens.staff))
      .send({ priority: 'High', staffNote: 'Visible damage to the drum.' })
    assert.equal(confirm.status, 200)
    assert.equal(confirm.body.data.report.status, 'confirmed')

    const before = await InventoryPart.findById('p-3').lean()
    const repair = await api
      .post('/api/machines/812-W1/repairs')
      .set(auth(tokens.staff))
      .send({
        workPerformed: 'Replaced the damaged door gasket and balanced the drum.',
        hoursSpent: 1.5,
        parts: [{ partId: 'p-3', qty: 1 }],
        reportIds: [reportNo],
        downtime: '2 h',
      })
    assert.equal(repair.status, 201, JSON.stringify(repair.body))
    assert.equal(repair.body.data.machine.status, 'available')

    const after = await InventoryPart.findById('p-3').lean()
    assert.equal(after.qty, before.qty - 1)
  })

  it('prevents staff at another building from triaging the report', async () => {
    const report = await api
      .post('/api/reports')
      .set(auth(tokens.b))
      .send({
        machineId: '812-D4',
        category: 'Leaking',
        description: 'Water pools under the machine after every rinse.',
      })
    assert.equal(report.status, 201)

    // Staff member assigned to 818 only.
    const omar = await api.post('/api/auth/login').send({
      email: 'omar.s@kfupm.edu.sa',
      password: 'staff123',
    })
    const denied = await api
      .patch(`/api/reports/${report.body.data.report.id}/confirm`)
      .set(auth(omar.body.data.token))
      .send({ priority: 'Low' })
    assert.equal(denied.status, 403)
  })
})

describe('maintenance and announcements', () => {
  it('cancels conflicting bookings when maintenance is scheduled', async () => {
    const slot = await freeSlot(tokens.a, '812-D2')
    const booking = await api
      .post('/api/bookings')
      .set(auth(tokens.a))
      .send({ machineId: '812-D2', start: slot.start })
    assert.equal(booking.status, 201, JSON.stringify(booking.body))

    const maintenance = await api
      .post('/api/maintenance')
      .set(auth(tokens.staff))
      .send({ machineId: '812-D2', start: slot.start, duration: 60, note: 'Deep clean' })
    assert.equal(maintenance.status, 201, JSON.stringify(maintenance.body))
    assert.equal(maintenance.body.data.cancelledBookings, 1)

    const cancelled = await Booking.findById(booking.body.data.booking.id).lean()
    assert.equal(cancelled.status, 'cancelled')
  })

  it('blocks bookings during a room-closure announcement', async () => {
    const slot = await freeSlot(tokens.b, '812-W2')
    const announcement = await api
      .post('/api/announcements')
      .set(auth(tokens.staff))
      .send({
        title: 'Room closed for inspection',
        message: 'The room is closed for a safety inspection during this window.',
        buildingIds: ['812'],
        start: new Date(new Date(slot.start).getTime() - 5 * 60_000).toISOString(),
        end: new Date(new Date(slot.end).getTime() + 5 * 60_000).toISOString(),
        blockBookings: true,
      })
    assert.equal(announcement.status, 201, JSON.stringify(announcement.body))

    const blocked = await api
      .post('/api/bookings')
      .set(auth(tokens.b))
      .send({ machineId: '812-W2', start: slot.start })
    assert.equal(blocked.status, 409)
    assert.equal(blocked.body.error.code, 'ROOM_CLOSED')
  })
})

describe('staff and admin', () => {
  it('serves the staff overview and queue board', async () => {
    const overview = await api.get('/api/stats/overview').set(auth(tokens.staff))
    assert.equal(overview.status, 200)
    assert.ok(overview.body.data.kpis.totalMachines >= 1)

    const queues = await api.get('/api/queues').set(auth(tokens.staff))
    assert.equal(queues.status, 200)
    assert.ok(Object.keys(queues.body.data).length >= 1)
  })

  it('exposes the admin report as JSON and CSV', async () => {
    const json = await api
      .get('/api/stats/report?type=monthly&buildingId=812')
      .set(auth(tokens.admin))
    assert.equal(json.status, 200, JSON.stringify(json.body))
    assert.ok(json.body.data.sections.length >= 1)

    const csv = await api
      .get('/api/stats/report?type=monthly&format=csv')
      .set(auth(tokens.admin))
    assert.equal(csv.status, 200)
    assert.match(csv.headers['content-type'], /text\/csv/)
    assert.match(csv.text, /Monthly performance/)
  })

  it('manages buildings, machines and staff accounts', async () => {
    const building = await api
      .post('/api/buildings')
      .set(auth(tokens.admin))
      .send({ id: '900', name: 'Building 900', location: 'Annex', opens: '06:00', closes: '24:00' })
    assert.equal(building.status, 201, JSON.stringify(building.body))

    const machine = await api
      .post('/api/machines')
      .set(auth(tokens.admin))
      .send({ buildingId: '900', label: 'W1', type: 'washer', cycle: 40 })
    assert.equal(machine.status, 201, JSON.stringify(machine.body))

    const rules = await api
      .patch('/api/buildings/900/rules')
      .set(auth(tokens.admin))
      .send({ maxActive: 2, horizon: 3, grace: 12, claim: 8 })
    assert.equal(rules.status, 200)
    assert.equal(rules.body.data.building.rules.maxActive, 2)

    const staff = await api
      .post('/api/users')
      .set(auth(tokens.admin))
      .send({
        fullName: 'Test Staff',
        email: 'test.staff@kfupm.edu.sa',
        role: 'staff',
        buildingIds: ['900'],
      })
    assert.equal(staff.status, 201, JSON.stringify(staff.body))
    assert.ok(staff.body.data.temporaryPassword)

    const cannotDelete = await api.delete('/api/buildings/900').set(auth(tokens.admin))
    assert.equal(cannotDelete.status, 409)
    assert.equal(cannotDelete.body.error.code, 'BUILDING_NOT_EMPTY')

    await api.delete('/api/machines/900-W1').set(auth(tokens.admin))
    const removed = await api.delete('/api/buildings/900').set(auth(tokens.admin))
    assert.equal(removed.status, 200)
    assert.equal(removed.body.data.removed, true)
  })

  it('enforces role boundaries', async () => {
    const studentUsers = await api.get('/api/users').set(auth(tokens.student))
    assert.equal(studentUsers.status, 403)
    const staffBuild = await api
      .post('/api/buildings')
      .set(auth(tokens.staff))
      .send({ id: '901', name: 'Nope' })
    assert.equal(staffBuild.status, 403)
    const staffUsers = await api.get('/api/reports?status=open').set(auth(tokens.student))
    assert.equal(staffUsers.status, 200)
    assert.ok(staffUsers.body.data.every((report) => report.userId === 'u-faisal'))
  })

  it('updates rules, penalties and user status', async () => {
    const penalties = await api
      .patch('/api/buildings/812/penalties')
      .set(auth(tokens.admin))
      .send({ strikes: 4, days: 10, reset: 'monthly' })
    assert.equal(penalties.status, 200)
    assert.equal(penalties.body.data.building.penalties.strikes, 4)

    const suspend = await api
      .patch('/api/users/u-test-b/status')
      .set(auth(tokens.admin))
      .send({ status: 'suspended', days: 3, reason: 'Integration test' })
    assert.equal(suspend.status, 200)
    assert.equal(suspend.body.data.user.status, 'suspended')

    const restore = await api
      .patch('/api/users/u-test-b/status')
      .set(auth(tokens.admin))
      .send({ status: 'active' })
    assert.equal(restore.status, 200)
    assert.equal(restore.body.data.user.strikes, 0)
  })
})

describe('notifications and demo helpers', () => {
  it('lists, reads and clears notifications', async () => {
    const list = await api.get('/api/notifications').set(auth(tokens.student))
    assert.equal(list.status, 200)
    assert.ok(list.body.unreadCount >= 1)
    const id = list.body.data[0].id
    const read = await api.patch(`/api/notifications/${id}/read`).set(auth(tokens.student))
    assert.equal(read.status, 200)
    const all = await api.patch('/api/notifications/read-all').set(auth(tokens.student))
    assert.equal(all.status, 200)
  })

  it('finishes a machine and expires a claim through demo controls', async () => {
    const finish = await api.post('/api/demo/finish-machine').set(auth(tokens.b))
    assert.equal(finish.status, 200)
    const claim = await api.post('/api/demo/expire-claim').set(auth(tokens.b))
    assert.equal(claim.status, 200)
    const conflict = await api.post('/api/demo/force-slot-conflict').set(auth(tokens.b))
    assert.equal(conflict.status, 200)
  })
})
