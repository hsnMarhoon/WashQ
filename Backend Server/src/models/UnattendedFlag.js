import mongoose from 'mongoose'
import applyIdTransform from './plugins.js'

const schema = new mongoose.Schema({
  _id: String,
  machineId: { type: String, ref: 'Machine', required: true },
  buildingId: { type: String, ref: 'Building', required: true },
  flaggedBy: { type: String, ref: 'User', required: true },
  ownerId: { type: String, ref: 'User', default: null },
  at: { type: Date, default: Date.now },
  escalatedAt: { type: Date, required: true },
  escalated: { type: Boolean, default: false },
  status: { type: String, enum: ['open', 'resolved'], default: 'open' },
  note: { type: String, maxlength: 300, default: '' },
  resolution: { type: String, maxlength: 300 },
  resolutionNote: { type: String, maxlength: 300 },
  resolvedAt: Date,
  resolvedBy: { type: String, ref: 'User' },
}, { timestamps: true, versionKey: false })

schema.index({ buildingId: 1, status: 1, at: -1 })
schema.index({ status: 1, escalated: 1, escalatedAt: 1 })
schema.index({ machineId: 1 }, { unique: true, partialFilterExpression: { status: 'open' } })
applyIdTransform(schema)
export default mongoose.model('UnattendedFlag', schema)
