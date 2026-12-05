import mongoose from 'mongoose'
import applyIdTransform from './plugins.js'

const schema = new mongoose.Schema({
  userId: { type: String, ref: 'User', required: true },
  title: { type: String, required: true, maxlength: 240 },
  body: { type: String, required: true, maxlength: 2500 },
  link: { type: String, default: null },
  kind: { type: String, default: 'info', maxlength: 40 },
  read: { type: Boolean, default: false },
}, { timestamps: true, versionKey: false })

schema.index({ userId: 1, createdAt: -1 })
schema.index({ userId: 1, read: 1 })
applyIdTransform(schema)
export default mongoose.model('Notification', schema)
