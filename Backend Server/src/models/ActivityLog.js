import mongoose from 'mongoose'
import applyIdTransform from './plugins.js'

const schema = new mongoose.Schema({
  by: { type: String, required: true, maxlength: 120 },
  byId: { type: String, ref: 'User', default: null },
  buildingId: { type: String, ref: 'Building', default: null },
  text: { type: String, required: true, maxlength: 1000 },
  type: { type: String, required: true, maxlength: 40 },
  at: { type: Date, default: Date.now },
}, { versionKey: false })

schema.index({ buildingId: 1, at: -1, _id: -1 })
schema.index({ at: -1, _id: -1 })
applyIdTransform(schema)
export default mongoose.model('ActivityLog', schema)
