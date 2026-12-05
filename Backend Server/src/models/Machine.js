import mongoose from 'mongoose'
import applyIdTransform from './plugins.js'

const schema = new mongoose.Schema({
  _id: String,
  buildingId: { type: String, required: true, ref: 'Building' },
  label: { type: String, required: true },
  type: { type: String, enum: ['washer', 'dryer'], required: true },
  model: { type: String, default: '' },
  cycle: { type: Number, required: true, min: 1 },
  qr: { type: String, required: true },
  status: {
    type: String,
    enum: ['available', 'reserved', 'in-use', 'finished', 'maintenance', 'out-of-order'],
    default: 'available',
  },
  lastServiced: Date,
  startedAt: Date,
  endsAt: Date,
  endedAt: Date,
  reservedFor: Date,
  reservedBookingId: String,
  faultNote: String,
  outSince: Date,
  isRetired: { type: Boolean, default: false },
}, { timestamps: true, versionKey: false })

schema.index({ buildingId: 1, status: 1 })
applyIdTransform(schema)
export default mongoose.model('Machine', schema)
