import mongoose from 'mongoose'
import applyIdTransform from './plugins.js'

const schema = new mongoose.Schema({
  _id: String,
  reportNo: { type: String, required: true, unique: true },
  machineId: { type: String, ref: 'Machine', required: true },
  buildingId: { type: String, ref: 'Building', required: true },
  userId: { type: String, ref: 'User', required: true },
  category: { type: String, required: true, maxlength: 80 },
  description: { type: String, required: true, maxlength: 2000 },
  photoName: { type: String, default: '', maxlength: 250 },
  status: { type: String, enum: ['open', 'confirmed', 'in-repair', 'resolved', 'dismissed'], default: 'open' },
  priority: { type: String, enum: ['Low', 'Medium', 'High', null], default: null },
  staffNote: { type: String, default: '', maxlength: 1000 },
  dismissReason: { type: String, default: '', maxlength: 300 },
  resolvedAt: Date,
  resolvedBy: { type: String, ref: 'User' },
  confirmedAt: Date,
}, { timestamps: true, versionKey: false })

schema.index({ buildingId: 1, status: 1, createdAt: -1 })
schema.index({ machineId: 1, status: 1 })
schema.index({ userId: 1, createdAt: -1 })
applyIdTransform(schema)
export default mongoose.model('FaultReport', schema)
