import mongoose from 'mongoose'
import applyIdTransform from './plugins.js'

const schema = new mongoose.Schema({
  _id: String,
  name: { type: String, required: true, trim: true },
  models: [String],
  qty: { type: Number, min: 0, default: 0 },
  reorder: { type: Number, min: 0, default: 0 },
}, { timestamps: true, versionKey: false })

applyIdTransform(schema)
export default mongoose.model('InventoryPart', schema)
