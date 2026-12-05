import mongoose from 'mongoose'
import applyIdTransform from './plugins.js'

const schema = new mongoose.Schema({
  _id: String,
  machineId: { type: String, ref: 'Machine', required: true },
  buildingId: { type: String, ref: 'Building', required: true },
  start: { type: Date, required: true },
  duration: { type: Number, required: true, min: 15, max: 480 },
  note: { type: String, trim: true, maxlength: 300, default: '' },
  status: { type: String, enum: ['scheduled', 'in-progress', 'completed', 'cancelled'], default: 'scheduled' },
  createdBy: { type: String, ref: 'User' },
}, { timestamps: true, versionKey: false })

schema.index({ machineId: 1, status: 1, start: 1 })
schema.index({ buildingId: 1, start: 1 })
applyIdTransform(schema)
export default mongoose.model('Maintenance', schema)
