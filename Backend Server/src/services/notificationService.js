import Notification from '../models/Notification.js'
import User from '../models/User.js'

const CHANNEL_FOR_KIND = {
  queue: 'queueTurn',
  booking: 'bookingReminder',
  cycle: 'cycleFinished',
  flag: 'unattended',
  report: 'reportUpdates',
}

/**
 * Persist an in-app notification when the recipient allows that channel.
 * Email delivery is intentionally out of scope for the prototype; the call
 * site is kept in one place so a provider can be added later.
 */
export async function notify(userId, { title, body, link = null, kind = 'info' }) {
  if (!userId) return null
  const user = await User.findById(userId).select('channels status').lean()
  if (!user) return null

  const channelKey = CHANNEL_FOR_KIND[kind]
  const inapp = channelKey ? user.channels?.[channelKey]?.inapp !== false : true
  if (!inapp) return null

  return Notification.create({ userId, title, body, link, kind })
}

export async function notifyMany(userIds, payload) {
  const unique = [...new Set((userIds || []).filter(Boolean))]
  return Promise.all(unique.map((id) => notify(id, payload)))
}

export default notify
