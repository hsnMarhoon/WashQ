import mongoose from 'mongoose'
import applyIdTransform from './plugins.js'

const schema = new mongoose.Schema({
  _id: String,
  name: { type: String, required: true },
  location: { type: String, default: '' },
  opens: { type: String, default: '06:00' },
  closes: { type: String, default: '24:00' },
  staffIds: [String],
  isActive: { type: Boolean, default: true },
  rules: {
    grace: { type: Number, default: 10 },
    claim: { type: Number, default: 10 },
    maxActive: { type: Number, default: 1 },
    horizon: { type: Number, default: 2 },
  },
  penalties: {
    strikes: { type: Number, default: 3 },
    days: { type: Number, default: 7 },
    reset: { type: String, default: 'semester' },
  },
}, { timestamps: true, versionKey: false })

applyIdTransform(schema)
export default mongoose.model('Building', schema)
