import mongoose from 'mongoose'
import applyIdTransform from './plugins.js'

const queueEntrySchema = new mongoose.Schema(
  {
    buildingId: { type: String, required: true, ref: 'Building', index: true },
    machineType: { type: String, enum: ['washer', 'dryer'], required: true },
    userId: { type: String, required: true, ref: 'User', index: true },
    joinedAt: { type: Date, default: Date.now },
    status: {
      type: String,
      enum: ['waiting', 'claimed', 'skipped', 'expired'],
      default: 'waiting',
      index: true,
    },
  },
  { timestamps: true, versionKey: false },
)

queueEntrySchema.index({ buildingId: 1, machineType: 1, status: 1, joinedAt: 1 })
// One active place per student, per room and machine type.
queueEntrySchema.index(
  { buildingId: 1, machineType: 1, userId: 1 },
  { unique: true, partialFilterExpression: { status: 'waiting' } },
)

applyIdTransform(queueEntrySchema)

export const QueueEntry = mongoose.model('QueueEntry', queueEntrySchema)
export default QueueEntry
