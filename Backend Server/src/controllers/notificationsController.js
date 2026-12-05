import Notification from '../models/Notification.js'
import ApiError from '../utils/ApiError.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { paginate } from '../validators/common.js'

export const listNotifications = asyncHandler(async (req, res) => {
    const { page, limit, unread, kind } = req.query
    const filter = { userId: req.user._id }
    if (unread === 'true') filter.read = false
    if (kind) filter.kind = kind

    const [total, items, unreadCount] = await Promise.all([
        Notification.countDocuments(filter),
        Notification.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
        Notification.countDocuments({ userId: req.user._id, read: false }),
    ])

    res.json({
        data: items.map((n) => ({ ...n, id: String(n._id) })),
        unreadCount,
        pagination: paginate(page, limit, total),
    })
})

export const markRead = asyncHandler(async (req, res) => {
    const item = await Notification.findOneAndUpdate(
        { _id: req.params.id, userId: req.user._id },
        { $set: { read: true } },
        { new: true },
    )
    if (!item) throw ApiError.notFound('Notification not found', 'NOTIFICATION_NOT_FOUND')
    res.json({ data: { notification: item } })
})

export const markAllRead = asyncHandler(async (req, res) => {
    await Notification.updateMany({ userId: req.user._id, read: false }, { $set: { read: true } })
    res.json({ data: { read: true } })
})

export const deleteNotification = asyncHandler(async (req, res) => {
    const item = await Notification.findOneAndDelete({ _id: req.params.id, userId: req.user._id })
    if (!item) throw ApiError.notFound('Notification not found', 'NOTIFICATION_NOT_FOUND')
    res.json({ data: { deleted: true } })
})
