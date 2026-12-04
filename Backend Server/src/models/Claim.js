import mongoose from 'mongoose'
import applyIdTransform from './plugins.js'

const claimSchema = new mongoose.Schema(
  {
    queueKey: { type: String, required: true },
    buildingId: { type: String, required: true },
    machineType: { type: String, enum: ['washer', 'dryer'], required: true },
    machineId: { type: String, required: true, ref: 'Machine' },
    userId: { type: String, required: true, ref: 'User', index: true },
    endsAt: { type: Date, required: true, index: true },
    status: {
      type: String,
      enum: ['active', 'claimed', 'expired', 'skipped'],
      default: 'active',
      index: true,
    },
    resolvedAt: { type: Date, default: null },
  },
  { timestamps: true, versionKey: false },
)

// At most one active claim per queue at a time.
claimSchema.index(
  { queueKey: 1 },
  { unique: true, partialFilterExpression: { status: 'active' } },
)

applyIdTransform(claimSchema)

export const Claim = mongoose.model('Claim', claimSchema)
export default Claim
