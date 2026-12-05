/**
 * Front-end client for the WashQ Express/MongoDB API.
 *
 * The Vite dev server proxies `/api` to the backend on port 5000. In a split
 * deployment set `VITE_API_URL` to the backend origin (for example
 * `https://washq-api.example.com/api`).
 */

const BASE = import.meta.env?.VITE_API_URL || '/api'
const TOKEN_KEY = 'washq-token'
const RESET_TOKEN_KEY = 'washq-reset-token'

let token = localStorage.getItem(TOKEN_KEY) || ''

export class ApiError extends Error {
  constructor(message, { status, code, details } = {}) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.details = details
  }
}

export function setToken(next) {
  token = next || ''
  if (token) localStorage.setItem(TOKEN_KEY, token)
  else localStorage.removeItem(TOKEN_KEY)
}

export function getToken() {
  return token
}

export function clearToken() {
  setToken('')
}

export function setResetToken(next) {
  if (next) sessionStorage.setItem(RESET_TOKEN_KEY, next)
  else sessionStorage.removeItem(RESET_TOKEN_KEY)
}

export function getResetToken() {
  return sessionStorage.getItem(RESET_TOKEN_KEY) || ''
}

async function request(path, { method = 'GET', body, signal } = {}) {
  let response
  try {
    response = await fetch(`${BASE}${path}`, {
      method,
      signal,
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    })
  } catch (error) {
    throw new ApiError('Cannot reach the WashQ API. Is the backend running?', {
      status: 0,
      code: 'NETWORK',
      details: { cause: error.message },
    })
  }

  const text = await response.text()
  let payload
  try {
    payload = text ? JSON.parse(text) : {}
  } catch {
    payload = { raw: text }
  }

  if (!response.ok) {
    throw new ApiError(payload.error?.message || `Request failed (${response.status})`, {
      status: response.status,
      code: payload.error?.code,
      details: payload.error?.details,
    })
  }

  return payload
}

const qs = (params = {}) => {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') search.set(key, value)
  }
  const query = search.toString()
  return query ? `?${query}` : ''
}

const data = (promise) => promise.then((payload) => payload.data)

export const api = {
  // Auth -------------------------------------------------------------------
  async login(email, password) {
    return data(request('/auth/login', { method: 'POST', body: { email, password } }))
  },
  async register(input) {
    return data(request('/auth/register', { method: 'POST', body: input }))
  },
  async activate(activationToken) {
    return data(request('/auth/activate', { method: 'POST', body: { token: activationToken } }))
  },
  async me() {
    return data(request('/auth/me')).then((payload) => payload.user)
  },
  async logout() {
    try {
      await request('/auth/logout', { method: 'POST' })
    } finally {
      setToken('')
    }
  },
  async updateMe(patch) {
    return data(request('/auth/me', { method: 'PATCH', body: patch })).then((payload) => payload.user)
  },
  forgotPassword(email) {
    return data(request('/auth/forgot-password', { method: 'POST', body: { email } }))
  },
  resetPassword(input) {
    return data(request('/auth/reset-password', { method: 'POST', body: input }))
  },
  changePassword(input) {
    return data(request('/auth/change-password', { method: 'POST', body: input }))
  },

  // Public / buildings -----------------------------------------------------
  async buildings(params) {
    return data(request(`/buildings${qs(params)}`))
  },
  async building(id) {
    return data(request(`/buildings/${id}`))
  },
  async createBuilding(input) {
    return data(request('/buildings', { method: 'POST', body: input }))
  },
  async updateBuilding(id, patch) {
    return data(request(`/buildings/${id}`, { method: 'PATCH', body: patch }))
  },
  async deleteBuilding(id) {
    return data(request(`/buildings/${id}`, { method: 'DELETE' }))
  },
  async saveRules(id, input) {
    return data(request(`/buildings/${id}/rules`, { method: 'PATCH', body: input }))
  },
  async savePenalties(id, input) {
    return data(request(`/buildings/${id}/penalties`, { method: 'PATCH', body: input }))
  },

  // Machines ---------------------------------------------------------------
  async machines(params) {
    return data(request(`/machines${qs(params)}`))
  },
  async machine(id) {
    return data(request(`/machines/${id}`))
  },
  async slots(machineId, date) {
    return data(request(`/machines/${machineId}/slots${qs({ date })}`))
  },
  async history(params) {
    return data(request(`/machines/history${qs(params)}`))
  },
  async createMachine(input) {
    return data(request('/machines', { method: 'POST', body: input }))
  },
  async updateMachine(id, patch) {
    return data(request(`/machines/${id}`, { method: 'PATCH', body: patch }))
  },
  async setMachineStatus(id, status, note) {
    return data(request(`/machines/${id}/status`, { method: 'PATCH', body: { status, note } }))
  },
  async retireMachine(id) {
    return data(request(`/machines/${id}`, { method: 'DELETE' }))
  },
  async logRepair(id, input) {
    return data(request(`/machines/${id}/repairs`, { method: 'POST', body: input }))
  },
  async flagMachine(id, note = '') {
    return data(request(`/machines/${id}/flag`, { method: 'POST', body: { note } }))
  },

  // Bookings ---------------------------------------------------------------
  async bookings(params) {
    return data(request(`/bookings${qs(params)}`))
  },
  async booking(id) {
    return data(request(`/bookings/${id}`))
  },
  async book(machineId, start) {
    return data(request('/bookings', { method: 'POST', body: { machineId, start } }))
  },
  async reschedule(id, start) {
    return data(request(`/bookings/${id}`, { method: 'PATCH', body: { start } }))
  },
  async cancelBooking(id, reason) {
    return data(request(`/bookings/${id}/cancel`, { method: 'POST', body: { reason } }))
  },
  async checkIn(id, code) {
    return data(request(`/bookings/${id}/check-in`, { method: 'POST', body: { code } }))
  },
  async releaseBooking(id, reason) {
    return data(request(`/bookings/${id}/release`, { method: 'POST', body: { reason } }))
  },
  async extendBooking(id, minutes, reason) {
    return data(request(`/bookings/${id}/extend`, { method: 'POST', body: { minutes, reason } }))
  },

  // Queues -----------------------------------------------------------------
  async myQueue() {
    return data(request('/queues/mine'))
  },
  async queues(params) {
    return data(request(`/queues${qs(params)}`))
  },
  async joinQueue(type) {
    return data(request('/queues/join', { method: 'POST', body: { type } }))
  },
  async leaveQueue(type) {
    return data(request('/queues/leave', { method: 'POST', body: { type } }))
  },
  async claimQueue() {
    return data(request('/queues/claim', { method: 'POST' }))
  },
  async skipQueue() {
    return data(request('/queues/skip', { method: 'POST' }))
  },

  // Reports ----------------------------------------------------------------
  async reports(params) {
    return data(request(`/reports${qs(params)}`))
  },
  async report(id) {
    return data(request(`/reports/${id}`))
  },
  async createReport(input) {
    return data(request('/reports', { method: 'POST', body: input }))
  },
  async confirmReport(id, input) {
    return data(request(`/reports/${id}/confirm`, { method: 'PATCH', body: input }))
  },
  async dismissReport(id, input) {
    return data(request(`/reports/${id}/dismiss`, { method: 'PATCH', body: input }))
  },
  async setReportStatus(id, input) {
    return data(request(`/reports/${id}/status`, { method: 'PATCH', body: input }))
  },

  // Maintenance ------------------------------------------------------------
  async maintenance(params) {
    return data(request(`/maintenance${qs(params)}`))
  },
  async scheduleMaintenance(input) {
    return data(request('/maintenance', { method: 'POST', body: input }))
  },
  async updateMaintenance(id, input) {
    return data(request(`/maintenance/${id}`, { method: 'PATCH', body: input }))
  },
  async cancelMaintenance(id) {
    return data(request(`/maintenance/${id}`, { method: 'DELETE' }))
  },

  // Inventory --------------------------------------------------------------
  async inventory(params) {
    return data(request(`/inventory${qs(params)}`))
  },
  async createPart(input) {
    return data(request('/inventory', { method: 'POST', body: input }))
  },
  async updatePart(id, patch) {
    return data(request(`/inventory/${id}`, { method: 'PATCH', body: patch }))
  },
  async addStock(id, quantity) {
    return data(request(`/inventory/${id}/stock`, { method: 'POST', body: { quantity } }))
  },

  // Announcements ----------------------------------------------------------
  async announcements(params) {
    return data(request(`/announcements${qs(params)}`))
  },
  async createAnnouncement(input) {
    return data(request('/announcements', { method: 'POST', body: input }))
  },
  async endAnnouncement(id) {
    return data(request(`/announcements/${id}/end`, { method: 'PATCH' }))
  },
  async deleteAnnouncement(id) {
    return data(request(`/announcements/${id}`, { method: 'DELETE' }))
  },

  // Flags ------------------------------------------------------------------
  async flags(params) {
    return data(request(`/flags${qs(params)}`))
  },
  async resolveFlag(id, input) {
    return data(request(`/flags/${id}/resolve`, { method: 'PATCH', body: input }))
  },

  // Notifications ----------------------------------------------------------
  async notifications(params) {
    return data(request(`/notifications${qs(params)}`))
  },
  async markRead(id) {
    return data(request(`/notifications/${id}/read`, { method: 'PATCH' }))
  },
  async markAllRead() {
    return data(request('/notifications/read-all', { method: 'PATCH' }))
  },

  // Users ------------------------------------------------------------------
  async directory() {
    return data(request('/users/directory'))
  },
  async users(params) {
    return data(request(`/users${qs(params)}`))
  },
  async createUser(input) {
    return data(request('/users', { method: 'POST', body: input }))
  },
  async updateUser(id, patch) {
    return data(request(`/users/${id}`, { method: 'PATCH', body: patch }))
  },
  async disableUser(id) {
    return data(request(`/users/${id}`, { method: 'DELETE' }))
  },
  async resetUserPassword(id, password) {
    return data(request(`/users/${id}/reset-password`, { method: 'POST', body: { password } }))
  },
  async setUserStatus(id, input) {
    return data(request(`/users/${id}/status`, { method: 'PATCH', body: input }))
  },
  async assignBuildings(id, buildingIds) {
    return data(request(`/users/${id}/buildings`, { method: 'PUT', body: { buildingIds } }))
  },
  async removeStrike(id, reason) {
    return data(request(`/users/${id}/strikes`, { method: 'PATCH', body: { reason } }))
  },

  // Statistics -------------------------------------------------------------
  async usage(params) {
    return data(request(`/stats/usage${qs(params)}`))
  },
  async overview(params) {
    return data(request(`/stats/overview${qs(params)}`))
  },
  async reportStats(params) {
    return data(request(`/stats/report${qs(params)}`))
  },
  async activity(params) {
    return data(request(`/stats/activity${qs(params)}`))
  },

  // Demo controls ----------------------------------------------------------
  async demoFinishMachine(machineId) {
    return data(request('/demo/finish-machine', { method: 'POST', body: { machineId } }))
  },
  async demoAdvanceQueue() {
    return data(request('/demo/advance-queue', { method: 'POST' }))
  },
  async demoExpireClaim() {
    return data(request('/demo/expire-claim', { method: 'POST' }))
  },
  async demoExpireCheckIn() {
    return data(request('/demo/expire-checkin', { method: 'POST' }))
  },
  async demoSuspendMe() {
    return data(request('/demo/suspend-me', { method: 'POST' }))
  },
  async demoForceSlotConflict() {
    return data(request('/demo/force-slot-conflict', { method: 'POST' }))
  },
  async demoReset() {
    return data(request('/demo/reset', { method: 'POST' }))
  },
}

export default api
