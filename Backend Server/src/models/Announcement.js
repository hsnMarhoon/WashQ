import mongoose from 'mongoose'
import applyIdTransform from './plugins.js'

const schema = new mongoose.Schema({
  _id: String,
  title: { type: String, trim: true, maxlength: 120, required: true },
  message: { type: String, trim: true, maxlength: 2000, required: true },
  buildingIds: { type: [{ type: String, ref: 'Building' }], validate: (ids) => ids.length > 0 },
  start: { type: Date, required: true },
  end: { type: Date, required: true },
  blockBookings: { type: Boolean, default: false },
  status: { type: String, enum: ['scheduled', 'live', 'expired'], default: 'scheduled' },
  authorId: { type: String, ref: 'User', required: true },
}, { timestamps: true, versionKey: false })

schema.path('end').validate(function (end) {
  return end > this.start
}, 'End must be after start')
schema.index({ buildingIds: 1, status: 1, start: 1 })
applyIdTransform(schema)
export default mongoose.model('Announcement', schema)
