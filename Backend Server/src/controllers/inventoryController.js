import InventoryPart from '../models/InventoryPart.js'
import ApiError from '../utils/ApiError.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { randomId } from '../utils/ids.js'
import { paginate } from '../validators/common.js'
import { logActivity } from '../services/activityService.js'

export const listInventory = asyncHandler(async (req, res) => {
    const { page, limit, search, lowStock } = req.query
    const filter = { isActive: { $ne: false } }
    if (search) {
        filter.$or = [
        { name: { $regex: search, $options: 'i' } },
        { models: { $regex: search, $options: 'i' } },
        ]
    }
    if (lowStock === 'true') {
        filter.$expr = { $lte: ['$qty', '$reorder'] }
    }

    const [total, parts] = await Promise.all([
        InventoryPart.countDocuments(filter),
        InventoryPart.find(filter)
        .sort({ name: 1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
    ])

    res.json({
        data: parts.map((part) => ({ ...part, id: String(part._id), lowStock: part.qty <= part.reorder })),
        pagination: paginate(page, limit, total),
    })
})

export const getPart = asyncHandler(async (req, res) => {
    const part = await InventoryPart.findById(req.params.id).lean()
    if (!part) throw ApiError.notFound('Part not found', 'PART_NOT_FOUND')
    res.json({ data: { ...part, id: String(part._id) } })
})

export const createPart = asyncHandler(async (req, res) => {
    const part = await InventoryPart.create({ _id: randomId('p'), ...req.body })
    await logActivity({ actor: req.user, text: `Added inventory part ${part.name}.`, type: 'inventory' })
    res.status(201).json({ data: { part } })
})

export const updatePart = asyncHandler(async (req, res) => {
    const part = await InventoryPart.findById(req.params.id)
    if (!part) throw ApiError.notFound('Part not found', 'PART_NOT_FOUND')
    for (const key of ['name', 'models', 'qty', 'reorder']) {
        if (req.body[key] !== undefined) part[key] = req.body[key]
    }
    await part.save()
    await logActivity({ actor: req.user, text: `Updated inventory part ${part.name}.`, type: 'inventory' })
    res.json({ data: { part } })
})

export const recordStock = asyncHandler(async (req, res) => {
    const part = await InventoryPart.findById(req.params.id)
    if (!part) throw ApiError.notFound('Part not found', 'PART_NOT_FOUND')

    part.qty += req.body.quantity
    await part.save()
    await logActivity({
        actor: req.user,
        text: `Received ${req.body.quantity} × ${part.name}.`,
        type: 'inventory',
    })
    res.json({ data: { part } })
})

export const deletePart = asyncHandler(async (req, res) => {
    const part = await InventoryPart.findById(req.params.id)
    if (!part) throw ApiError.notFound('Part not found', 'PART_NOT_FOUND')
    part.isActive = false
    await part.save()
    await logActivity({ actor: req.user, text: `Removed inventory part ${part.name}.`, type: 'inventory' })
    res.json({ data: { deleted: true } })
})
