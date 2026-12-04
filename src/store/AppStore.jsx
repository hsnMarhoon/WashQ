import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import {
  api,
  ApiError,
  clearToken,
  getResetToken,
  getToken,
  setResetToken,
  setToken,
} from '../lib/api.js'

const AppContext = createContext(null)

let uidSeq = 0
const uid = (prefix) => `${prefix}-${Date.now().toString(36)}-${(uidSeq++).toString(36)}`

const initial = {
  user: null,
  authReady: false,
  users: [],
  buildings: [],
  machines: [],
  bookings: [],
  queues: {},
  claim: null,
  reports: [],
  maintenance: [],
  history: [],
  announcements: [],
  inventory: [],
  flags: [],
  notifications: [],
  stats: {},
  actions: [],
  demo: { forceSlotConflict: false },
  toasts: [],
}

const asArray = (value) => (Array.isArray(value) ? value : [])
const withId = (item) => ({ ...item, id: item?.id || (item?._id ? String(item._id) : undefined) })
const safe = (promise, fallback) => promise.catch(() => fallback)

function parseHours(value) {
  if (!value) return 0
  const text = String(value)
  const hours = /([\d.]+)\s*h/i.exec(text)
  const minutes = /([\d.]+)\s*m/i.exec(text)
  return (hours ? Number(hours[1]) : 0) + (minutes ? Number(minutes[1]) / 60 : 0)
}

function buildStats(usage, buildingId, flags, history) {
  if (!usage) return null
  const buildingFlags = flags.filter((flag) => flag.buildingId === buildingId)
  const buildingHistory = history.filter((entry) => entry.buildingId === buildingId)
  const derivedDowntime = buildingHistory.reduce((sum, entry) => sum + parseHours(entry.downtime), 0)
  const totals = usage.totals || {}
  const rawPeak = asArray(usage.peak)
  const peakMax = Math.max(1, ...rawPeak)

  return {
    bookings: totals.bookings || 0,
    utilization: totals.utilization || 0,
    downtime: Number((totals.downtime ?? derivedDowntime).toFixed(1)),
    noShowRate: totals.noShowRate || 0,
    claimMissRate: totals.claimMissRate || 0,
    flags: buildingFlags.filter((flag) => flag.status === 'open').length,
    peak: rawPeak.map((value) => Math.round((value / peakMax) * 100)),
    machineUtil: Object.fromEntries(
      asArray(usage.machines).map((machine) => [machine.label, machine.utilization || 0]),
    ),
    faults: asArray(usage.faults).map((fault) => ({
      machine: fault.label,
      faults: fault.faults || 0,
      downtime: Number(
        (
          fault.downtime ??
          buildingHistory
            .filter((entry) => entry.machineId === fault.machineId)
            .reduce((sum, entry) => sum + parseHours(entry.downtime), 0)
        ).toFixed(1),
      ),
    })),
    monthly: usage.monthly || {
      bookings: totals.bookings || 0,
      utilization: totals.utilization || 0,
      reports: totals.reports || 0,
      confirmed: totals.confirmedReports || 0,
      triageMedian: '—',
      repairMedian: '—',
      noShowRate: totals.noShowRate || 0,
    },
  }
}

async function loadStats(user, buildings, flags, history) {
  const ids = user.role === 'student'
    ? [user.buildingId].filter(Boolean)
    : user.role === 'staff'
      ? buildings
          .filter((building) => (user.buildingIds || []).includes(building.id))
          .map((building) => building.id)
      : buildings.map((building) => building.id)
  const rows = await Promise.all(
    ids.map(async (buildingId) => [
      buildingId,
      buildStats(await safe(api.usage({ buildingId }), null), buildingId, flags, history),
    ]),
  )
  return Object.fromEntries(rows.filter(([, value]) => value))
}

function adaptQueues(user, payload) {
  const queues = {}
  let claim = null

  if (user.role === 'student') {
    const buildingId = payload?.building?.id || payload?.building?._id || user.buildingId
    for (const type of ['washer', 'dryer']) {
      const info = payload?.queues?.[type]
      queues[`${buildingId}-${type}`] = asArray(info?.entries).map((entry) => withId(entry))
    }
    claim = payload?.claim ? withId(payload.claim) : null
  } else {
    for (const [key, info] of Object.entries(payload || {})) {
      queues[key] = asArray(info?.waiting).map((entry) => withId(entry))
      if (info?.claim && !claim) {
        claim = {
          ...info.claim,
          id: info.claim.id || String(info.claim._id || ''),
          queueKey: info.claim.queueKey || key,
        }
      }
    }
  }

  return { queues, claim }
}

async function loadWorkspace(user) {
  const student = user.role === 'student'
  const [buildings, machines, bookings, reports, maintenance, announcements, notifications, users, queuePayload, inventory, flags, history, activity] =
    await Promise.all([
      safe(api.buildings(), []),
      safe(api.machines(), []),
      safe(api.bookings({ limit: 100 }), []),
      safe(api.reports({ limit: 100 }), []),
      safe(api.maintenance(), []),
      safe(api.announcements({ limit: 100 }), []),
      safe(api.notifications({ limit: 100 }), []),
      user.role === 'admin' ? safe(api.users({ limit: 100 }), []) : safe(api.directory(), []),
      student ? safe(api.myQueue(), null) : safe(api.queues(), {}),
      student ? Promise.resolve([]) : safe(api.inventory({ limit: 100 }), []),
      student ? Promise.resolve([]) : safe(api.flags({ limit: 100 }), []),
      student ? Promise.resolve([]) : safe(api.history(), []),
      student ? Promise.resolve({ data: [] }) : safe(api.activity({ limit: 100 }), { data: [] }),
    ])

  const normalizedBuildings = asArray(buildings).map(withId)
  const normalizedMachines = asArray(machines).map(withId)
  const normalizedFlags = asArray(flags).map(withId)
  const normalizedHistory = asArray(history).map(withId)
  const normalizedReports = asArray(reports).map(withId)
  const normalizedUsers = asArray(users).map(withId)
  const normalizedNotifications = asArray(notifications).map((notification) => ({
    ...withId(notification),
    at: notification.at || notification.createdAt,
    read: Boolean(notification.read),
  }))

  return {
    users: normalizedUsers,
    buildings: normalizedBuildings,
    machines: normalizedMachines,
    bookings: asArray(bookings).map(withId),
    reports: normalizedReports,
    maintenance: asArray(maintenance).map(withId),
    history: normalizedHistory,
    announcements: asArray(announcements).map(withId),
    inventory: asArray(inventory).map(withId),
    flags: normalizedFlags,
    notifications: normalizedNotifications,
    ...adaptQueues(user, queuePayload),
    actions: asArray(activity?.data).map(withId),
    stats: await loadStats(user, normalizedBuildings, normalizedFlags, normalizedHistory),
  }
}

/* ------------------------------------------------------------------ errors */

function isApi(error) {
  return error instanceof ApiError || Boolean(error?.status)
}

function validationErrors(error) {
  if (!isApi(error)) return { form: error?.message || 'Something went wrong. Please try again.' }
  if (error.code === 'EMAIL_TAKEN') return { email: 'This email is already registered.' }
  if (error.code === 'STUDENT_ID_TAKEN') return { studentId: 'This student ID is already registered.' }
  if (error.code === 'VALIDATION_ERROR' && error.details && typeof error.details === 'object') {
    return error.details
  }
  if (error.details && typeof error.details === 'object' && !Array.isArray(error.details)) {
    return { ...error.details, form: error.details.form || error.message }
  }
  return { form: error.message || 'Something went wrong. Please try again.' }
}

function loginError(error) {
  if (!isApi(error)) return { ok: false, error: 'unknown', message: error?.message }
  if (error.status === 429) return { ok: false, error: 'locked', minutes: 15 }
  if (error.code === 'ACCOUNT_PENDING') return { ok: false, error: 'pending' }
  if (error.code === 'ACCOUNT_DISABLED') return { ok: false, error: 'disabled' }
  if (error.code === 'INVALID_CREDENTIALS') return { ok: false, error: 'bad' }
  return { ok: false, error: 'bad', message: error.message }
}

function bookingError(error) {
  if (!isApi(error)) return { ok: false, error: 'unknown', message: error?.message }
  const code = error.code
  if (code === 'SLOT_TAKEN') return { ok: false, error: 'taken' }
  if (code === 'BOOKING_LIMIT') return { ok: false, error: 'limit', max: error.details?.max }
  if (code === 'SUSPENDED') return { ok: false, error: 'suspended' }
  if (code === 'MAINTENANCE_CONFLICT' || code === 'ROOM_CLOSED') {
    return { ok: false, error: 'maintenance' }
  }
  if (code === 'TOO_EARLY') return { ok: false, error: 'early', opensAt: error.details?.opensAt }
  if (code === 'TOO_LATE') return { ok: false, error: 'late' }
  if (['OUTSIDE_HOURS', 'HORIZON_EXCEEDED', 'SLOT_IN_PAST', 'MACHINE_UNAVAILABLE'].includes(code)) {
    return { ok: false, error: 'unavailable' }
  }
  return { ok: false, error: 'unknown', message: error.message }
}

function checkInError(error, code) {
  if (!isApi(error)) return { ok: false, error: 'unknown', message: error?.message }
  if (error.code === 'WRONG_CODE') return { ok: false, error: 'wrong', scanned: code }
  if (error.code === 'CODE_REQUIRED') return { ok: false, error: 'empty' }
  if (error.code === 'TOO_EARLY') return { ok: false, error: 'early', opensAt: error.details?.opensAt }
  if (error.code === 'TOO_LATE') return { ok: false, error: 'late' }
  if (error.code === 'MACHINE_UNAVAILABLE') return { ok: false, error: 'unavailable' }
  if (error.code === 'SUSPENDED') return { ok: false, error: 'suspended' }
  return { ok: false, error: 'unknown', message: error.message }
}

function queueError(error) {
  if (!isApi(error)) return { ok: false, error: 'unknown', message: error?.message }
  if (error.code === 'SUSPENDED') return { ok: false, error: 'suspended' }
  if (error.code === 'ALREADY_QUEUED') return { ok: false, error: 'already' }
  if (error.code === 'ALREADY_CLAIMING') return { ok: false, error: 'claiming' }
  if (error.code === 'BOOKING_LIMIT') return { ok: false, error: 'limit', max: error.details?.max }
  if (error.code === 'NO_CLAIM' || error.code === 'CLAIM_EXPIRED') return { ok: false, error: 'no-claim' }
  return { ok: false, error: 'unknown', message: error.message }
}

function genericError(error) {
  return { ok: false, error: 'unknown', message: error?.message || 'Something went wrong.' }
}

/* ------------------------------------------------------------------ provider */

export function AppProvider({ children }) {
  const [state, setState] = useState(initial)
  const stateRef = useRef(initial)
  const refreshing = useRef(false)

  const commit = useCallback((next) => {
    const value = typeof next === 'function' ? next(stateRef.current) : next
    stateRef.current = value
    setState(value)
  }, [])

  const toast = useCallback((message, tone = 'success') => {
    commit((prev) => ({
      ...prev,
      toasts: [...prev.toasts, { id: uid('toast'), message, tone }],
    }))
  }, [commit])

  const dismissToast = useCallback((id) => {
    commit((prev) => ({ ...prev, toasts: prev.toasts.filter((item) => item.id !== id) }))
  }, [commit])

  const refresh = useCallback(async ({ silent = true } = {}) => {
    if (!stateRef.current.user || refreshing.current) return
    refreshing.current = true
    try {
      const me = await api.me()
      const snapshot = await loadWorkspace(me)
      commit((prev) => ({ ...prev, ...snapshot, user: me, authReady: true }))
    } catch (error) {
      if (isApi(error) && error.status === 401) {
        clearToken()
        commit((prev) => ({ ...prev, user: null, authReady: true }))
      } else if (!silent) {
        toast(error?.message || 'Could not refresh data from the server.', 'error')
      }
    } finally {
      refreshing.current = false
    }
  }, [commit, toast])

  /* Initial load: public buildings for sign-up, then restore a saved session. */
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const publicBuildings = await safe(api.buildings(), [])
      if (cancelled) return
      const buildings = asArray(publicBuildings).map(withId)
      commit((prev) => ({ ...prev, buildings }))

      if (!getToken()) {
        if (!cancelled) commit((prev) => ({ ...prev, authReady: true }))
        return
      }

      try {
        const me = await api.me()
        const snapshot = await loadWorkspace(me)
        if (cancelled) return
        commit({ ...initial, ...snapshot, user: me, authReady: true })
      } catch (error) {
        clearToken()
        if (!cancelled) commit((prev) => ({ ...prev, authReady: true }))
      }
    })()
    return () => {
      cancelled = true
    }
  }, [commit])

  /* Keep the screen in sync with the backend scheduler. */
  useEffect(() => {
    if (!state.user) return undefined
    const timer = setInterval(() => {
      refresh({ silent: true })
    }, 10_000)
    return () => clearInterval(timer)
  }, [state.user?.id, refresh])

  const signIn = useCallback(async (email, password) => {
    try {
      const data = await api.login(email.trim(), password)
      setToken(data.token)
      const snapshot = await loadWorkspace(data.user)
      commit({ ...initial, ...snapshot, user: data.user, authReady: true })
      return { ok: true, role: data.user.role, user: data.user, suspended: data.suspended }
    } catch (error) {
      return loginError(error)
    }
  }, [commit])

  const signOut = useCallback(async () => {
    try {
      await api.logout()
    } catch {
      clearToken()
    }
    commit((prev) => ({ ...initial, buildings: prev.buildings, authReady: true }))
  }, [commit])

  const register = useCallback(async (form) => {
    try {
      const data = await api.register({
        fullName: form.fullName,
        studentId: form.studentId,
        email: form.email.trim(),
        buildingId: form.buildingId,
        room: form.room,
        password: form.password,
        confirmPassword: form.confirmPassword,
      })
      return {
        ok: true,
        userId: data.user?.id,
        activationToken: data.activationToken,
      }
    } catch (error) {
      return { ok: false, errors: validationErrors(error) }
    }
  }, [])

  const activateAccount = useCallback(async (token) => {
    try {
      await api.activate(token)
      return { ok: true }
    } catch (error) {
      return { ok: false, ...validationErrors(error) }
    }
  }, [])

  const requestPasswordReset = useCallback(async (email) => {
    try {
      const data = await api.forgotPassword(email.trim())
      if (data?.resetToken) setResetToken(data.resetToken)
      return { ok: true }
    } catch (error) {
      return { ok: false, errors: validationErrors(error) }
    }
  }, [])

  const setNewPassword = useCallback(async (email, password, confirmPassword) => {
    const resetToken = getResetToken()
    if (!resetToken) {
      return { ok: false, errors: { form: 'Request a reset link before choosing a new password.' } }
    }
    try {
      await api.resetPassword({ token: resetToken, password, confirmPassword })
      setResetToken('')
      return { ok: true }
    } catch (error) {
      return { ok: false, errors: validationErrors(error) }
    }
  }, [])

  const saveSettings = useCallback(async (patch) => {
    try {
      const user = await api.updateMe(patch)
      commit((prev) => ({
        ...prev,
        user,
        users: prev.users.map((item) => (item.id === user.id ? { ...item, ...user } : item)),
      }))
      await refresh({ silent: true })
      return { ok: true }
    } catch (error) {
      return validationErrorResult(error)
    }
  }, [commit, refresh])

  const loadStatsRange = useCallback(async (buildingId, from, to) => {
    try {
      const usage = await api.usage({ buildingId, from, to })
      return {
        ok: true,
        stats: buildStats(usage, buildingId, stateRef.current.flags, stateRef.current.history),
      }
    } catch (error) {
      return genericError(error)
    }
  }, [])

  const bookSlot = useCallback(async (machineId, start) => {
    try {
      const data = await api.book(machineId, start)
      await refresh({ silent: true })
      return { ok: true, booking: withId(data.booking) }
    } catch (error) {
      return bookingError(error)
    }
  }, [refresh])

  const rescheduleBooking = useCallback(async (id, start) => {
    try {
      const data = await api.reschedule(id, start)
      await refresh({ silent: true })
      return { ok: true, booking: withId(data.booking) }
    } catch (error) {
      return bookingError(error)
    }
  }, [refresh])

  const cancelBooking = useCallback(async (id, reason) => {
    try {
      const data = await api.cancelBooking(id, reason)
      await refresh({ silent: true })
      return { ok: true, ...data }
    } catch (error) {
      return genericError(error)
    }
  }, [refresh])

  const checkIn = useCallback(async (id, code) => {
    try {
      const data = await api.checkIn(id, code)
      await refresh({ silent: true })
      return {
        ok: true,
        ...data,
        booking: data.booking ? withId(data.booking) : null,
        machine: data.machine ? withId(data.machine) : null,
      }
    } catch (error) {
      return checkInError(error, code)
    }
  }, [refresh])

  const joinQueue = useCallback(async (type) => {
    try {
      const data = await api.joinQueue(type)
      await refresh({ silent: true })
      return { ok: true, ...data }
    } catch (error) {
      return queueError(error)
    }
  }, [refresh])

  const leaveQueue = useCallback(async (type) => {
    try {
      await api.leaveQueue(type)
      await refresh({ silent: true })
      return { ok: true }
    } catch (error) {
      return queueError(error)
    }
  }, [refresh])

  const claimTurn = useCallback(async () => {
    try {
      const data = await api.claimQueue()
      await refresh({ silent: true })
      return {
        ok: true,
        ...data,
        booking: data.booking ? withId(data.booking) : null,
        machine: data.machine ? withId(data.machine) : null,
      }
    } catch (error) {
      return queueError(error)
    }
  }, [refresh])

  const skipTurn = useCallback(async () => {
    try {
      await api.skipQueue()
      await refresh({ silent: true })
      return { ok: true }
    } catch (error) {
      return queueError(error)
    }
  }, [refresh])

  const reportFault = useCallback(async (payload) => {
    try {
      const data = await api.createReport(payload)
      await refresh({ silent: true })
      return { ok: true, report: withId(data.report) }
    } catch (error) {
      return { ok: false, errors: validationErrors(error) }
    }
  }, [refresh])

  const flagUnattended = useCallback(async (machineId, note) => {
    try {
      const data = await api.flagMachine(machineId, note)
      await refresh({ silent: true })
      return { ok: true, flag: withId(data.flag) }
    } catch (error) {
      if (!isApi(error)) return { ok: false, error: 'unknown' }
      if (error.code === 'ALREADY_FLAGGED') return { ok: false, error: 'already' }
      if (error.code === 'MACHINE_RUNNING') return { ok: false, error: 'running' }
      if (error.code === 'NO_CYCLE') return { ok: false, error: 'no-cycle' }
      return { ok: false, error: 'unknown', message: error.message }
    }
  }, [refresh])

  const confirmReport = useCallback(async (id, priority, staffNote) => {
    try {
      const data = await api.confirmReport(id, { priority, staffNote })
      await refresh({ silent: true })
      return { ok: true, report: withId(data.report), cancelled: data.cancelledBookings || 0 }
    } catch (error) {
      return genericError(error)
    }
  }, [refresh])

  const dismissReport = useCallback(async (id, reason, staffNote) => {
    try {
      const data = await api.dismissReport(id, { reason, staffNote })
      await refresh({ silent: true })
      return { ok: true, report: withId(data.report) }
    } catch (error) {
      return genericError(error)
    }
  }, [refresh])

  const logRepair = useCallback(async (id, payload) => {
    try {
      const data = await api.logRepair(id, {
        workPerformed: payload.work,
        hoursSpent: payload.hours,
        parts: (payload.parts || []).map((part) => ({
          partId: part.partId || part.id,
          qty: part.qty,
        })),
        reportIds: payload.reportIds,
        returnToService: payload.returnToService !== false,
      })
      await refresh({ silent: true })
      return { ok: true, ...data }
    } catch (error) {
      return { ok: false, errors: validationErrors(error) }
    }
  }, [refresh])

  const scheduleMaintenance = useCallback(async (payload) => {
    try {
      const data = await api.scheduleMaintenance(payload)
      await refresh({ silent: true })
      return {
        ok: true,
        cancelled: data.cancelledBookings || 0,
        moved: data.movedBookings || 0,
        maintenance: withId(data.maintenance),
      }
    } catch (error) {
      return validationErrorResult(error)
    }
  }, [refresh])

  const releaseBooking = useCallback(async (id, reason) => {
    try {
      await api.releaseBooking(id, reason)
      await refresh({ silent: true })
      return { ok: true }
    } catch (error) {
      return genericError(error)
    }
  }, [refresh])

  const extendCheckIn = useCallback(async (id, reason) => {
    try {
      await api.extendBooking(id, 10, reason)
      await refresh({ silent: true })
      return { ok: true }
    } catch (error) {
      return genericError(error)
    }
  }, [refresh])

  const resolveFlag = useCallback(async (id, reason) => {
    try {
      await api.resolveFlag(id, { reason })
      await refresh({ silent: true })
      return { ok: true }
    } catch (error) {
      return genericError(error)
    }
  }, [refresh])

  const removeStrike = useCallback(async (userId, reason) => {
    try {
      await api.removeStrike(userId, reason)
      await refresh({ silent: true })
      return { ok: true }
    } catch (error) {
      return genericError(error)
    }
  }, [refresh])

  const publishAnnouncement = useCallback(async (payload) => {
    try {
      const data = await api.createAnnouncement(payload)
      await refresh({ silent: true })
      return {
        ok: true,
        announcement: withId(data.announcement),
        cancelled: data.cancelledBookings || 0,
      }
    } catch (error) {
      return validationErrorResult(error)
    }
  }, [refresh])

  const endAnnouncement = useCallback(async (id) => {
    try {
      const data = await api.endAnnouncement(id)
      await refresh({ silent: true })
      return { ok: true, announcement: withId(data.announcement) }
    } catch (error) {
      return genericError(error)
    }
  }, [refresh])

  const addPart = useCallback(async (payload) => {
    try {
      const data = await api.createPart(payload)
      await refresh({ silent: true })
      return { ok: true, part: withId(data.part) }
    } catch (error) {
      return validationErrorResult(error)
    }
  }, [refresh])

  const recordStock = useCallback(async (id, quantity) => {
    try {
      const data = await api.addStock(id, quantity)
      await refresh({ silent: true })
      return { ok: true, part: withId(data.part) }
    } catch (error) {
      return validationErrorResult(error)
    }
  }, [refresh])

  const updatePart = useCallback(async (id, patch) => {
    try {
      const data = await api.updatePart(id, patch)
      await refresh({ silent: true })
      return { ok: true, part: withId(data.part) }
    } catch (error) {
      return validationErrorResult(error)
    }
  }, [refresh])

  const addBuilding = useCallback(async (payload) => {
    try {
      const data = await api.createBuilding(payload)
      await refresh({ silent: true })
      return { ok: true, building: withId(data.building) }
    } catch (error) {
      return validationErrorResult(error)
    }
  }, [refresh])

  const updateBuilding = useCallback(async (id, patch) => {
    try {
      const data = await api.updateBuilding(id, patch)
      await refresh({ silent: true })
      return { ok: true, building: withId(data.building) }
    } catch (error) {
      return validationErrorResult(error)
    }
  }, [refresh])

  const removeBuilding = useCallback(async (id) => {
    try {
      await api.deleteBuilding(id)
      await refresh({ silent: true })
      return { ok: true }
    } catch (error) {
      if (isApi(error) && error.code === 'BUILDING_NOT_EMPTY') {
        return {
          ok: false,
          error: 'blocked',
          machines: error.details?.machines || 0,
          bookings: stateRef.current.bookings.filter((booking) => booking.buildingId === id).length,
        }
      }
      return genericError(error)
    }
  }, [refresh])

  const addMachine = useCallback(async (payload) => {
    try {
      const data = await api.createMachine(payload)
      await refresh({ silent: true })
      return { ok: true, machine: withId(data.machine) }
    } catch (error) {
      return validationErrorResult(error)
    }
  }, [refresh])

  const updateMachine = useCallback(async (id, patch) => {
    try {
      const { status, faultNote, note, outSince, ...details } = patch
      if (Object.keys(details).length) await api.updateMachine(id, details)
      if (status) await api.setMachineStatus(id, status, faultNote || note)
      await refresh({ silent: true })
      return { ok: true }
    } catch (error) {
      return validationErrorResult(error)
    }
  }, [refresh])

  const retireMachine = useCallback(async (id) => {
    try {
      const data = await api.retireMachine(id)
      await refresh({ silent: true })
      return { ok: true, cancelled: data.cancelled || 0 }
    } catch (error) {
      return genericError(error)
    }
  }, [refresh])

  const createUser = useCallback(async (payload) => {
    try {
      const data = await api.createUser({
        fullName: payload.name,
        email: payload.email,
        role: payload.role,
        buildingId: payload.buildingId,
        buildingIds: payload.buildingIds,
      })
      await refresh({ silent: true })
      return {
        ok: true,
        user: withId(data.user),
        temporaryPassword: data.temporaryPassword,
      }
    } catch (error) {
      return validationErrorResult(error)
    }
  }, [refresh])

  const assignBuildings = useCallback(async (id, buildingIds) => {
    try {
      await api.assignBuildings(id, buildingIds)
      await refresh({ silent: true })
      return { ok: true }
    } catch (error) {
      return genericError(error)
    }
  }, [refresh])

  const disableUser = useCallback(async (id) => {
    try {
      await api.disableUser(id)
      await refresh({ silent: true })
      return { ok: true }
    } catch (error) {
      if (isApi(error) && error.code === 'SELF_DISABLE') return { ok: false, error: 'self' }
      return genericError(error)
    }
  }, [refresh])

  const resetUserPassword = useCallback(async (id) => {
    try {
      const data = await api.resetUserPassword(id)
      await refresh({ silent: true })
      return { ok: true, temporaryPassword: data.temporaryPassword }
    } catch (error) {
      return genericError(error)
    }
  }, [refresh])

  const saveRules = useCallback(async (id, payload) => {
    try {
      await api.saveRules(id, payload)
      await refresh({ silent: true })
      return { ok: true }
    } catch (error) {
      return validationErrorResult(error)
    }
  }, [refresh])

  const savePenalties = useCallback(async (id, payload) => {
    try {
      await api.savePenalties(id, payload)
      await refresh({ silent: true })
      return { ok: true }
    } catch (error) {
      return validationErrorResult(error)
    }
  }, [refresh])

  const liftSuspension = useCallback(async (id, reason) => {
    try {
      await api.setUserStatus(id, { status: 'active', reason })
      await refresh({ silent: true })
      return { ok: true }
    } catch (error) {
      return genericError(error)
    }
  }, [refresh])

  const markRead = useCallback(async (id) => {
    commit((prev) => ({
      ...prev,
      notifications: prev.notifications.map((item) => (item.id === id ? { ...item, read: true } : item)),
    }))
    try {
      await api.markRead(id)
    } catch {
      await refresh({ silent: true })
    }
  }, [commit, refresh])

  const markAllRead = useCallback(async () => {
    commit((prev) => ({
      ...prev,
      notifications: prev.notifications.map((item) => ({ ...item, read: true })),
    }))
    try {
      await api.markAllRead()
    } catch {
      await refresh({ silent: true })
    }
  }, [commit, refresh])

  const demoFinishMachine = useCallback(async (machineId) => {
    try {
      const data = await api.demoFinishMachine(machineId)
      await refresh({ silent: true })
      return { ok: data?.ok !== false, reason: data?.reason }
    } catch (error) {
      return { ok: false, reason: error.message }
    }
  }, [refresh])

  const demoAdvanceQueue = useCallback(async () => {
    try {
      const data = await api.demoAdvanceQueue()
      await refresh({ silent: true })
      return { ok: data?.ok !== false, reason: data?.reason }
    } catch (error) {
      return { ok: false, reason: error.message }
    }
  }, [refresh])

  const demoExpireClaim = useCallback(async () => {
    try {
      await api.demoExpireClaim()
      await refresh({ silent: true })
      return { ok: true }
    } catch (error) {
      return { ok: false, reason: error.message }
    }
  }, [refresh])

  const demoExpireCheckIn = useCallback(async () => {
    try {
      await api.demoExpireCheckIn()
      await refresh({ silent: true })
      return { ok: true }
    } catch (error) {
      return { ok: false, reason: error.message }
    }
  }, [refresh])

  const demoSuspendMe = useCallback(async () => {
    try {
      await api.demoSuspendMe()
      await refresh({ silent: true })
      return { ok: true }
    } catch (error) {
      return { ok: false, reason: error.message }
    }
  }, [refresh])

  const demoForceSlotConflict = useCallback(async () => {
    try {
      await api.demoForceSlotConflict()
      await refresh({ silent: true })
      return { ok: true }
    } catch (error) {
      return { ok: false, reason: error.message }
    }
  }, [refresh])

  const demoReset = useCallback(async () => {
    try {
      await api.demoReset()
    } catch (error) {
      return { ok: false, reason: error.message }
    }
    clearToken()
    commit((prev) => ({ ...initial, buildings: prev.buildings, authReady: true }))
    return { ok: true }
  }, [commit])

  const value = {
    state,
    user: state.user,
    authReady: state.authReady,
    toasts: state.toasts,
    toast,
    dismissToast,
    refresh,
    loadStatsRange,
    signIn,
    signOut,
    register,
    activateAccount,
    requestPasswordReset,
    setNewPassword,
    bookSlot,
    rescheduleBooking,
    cancelBooking,
    checkIn,
    joinQueue,
    leaveQueue,
    claimTurn,
    skipTurn,
    reportFault,
    flagUnattended,
    saveSettings,
    confirmReport,
    dismissReport,
    logRepair,
    scheduleMaintenance,
    releaseBooking,
    extendCheckIn,
    resolveFlag,
    removeStrike,
    publishAnnouncement,
    endAnnouncement,
    addPart,
    recordStock,
    updatePart,
    addBuilding,
    updateBuilding,
    removeBuilding,
    addMachine,
    updateMachine,
    retireMachine,
    createUser,
    assignBuildings,
    disableUser,
    resetUserPassword,
    saveRules,
    savePenalties,
    liftSuspension,
    markAllRead,
    markRead,
    demoFinishMachine,
    demoAdvanceQueue,
    demoExpireClaim,
    demoExpireCheckIn,
    demoSuspendMe,
    demoForceSlotConflict,
    demoReset,
  }

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}

function validationErrorResult(error) {
  return { ok: false, errors: validationErrors(error), message: error?.message }
}

export function useApp() {
  const value = useContext(AppContext)
  if (!value) throw new Error('useApp must be used inside AppProvider')
  return value
}
