import mongoose from 'mongoose'

const schema = new mongoose.Schema({
  _id: String,
  demo: { forceSlotConflict: { type: Boolean, default: false } },
}, { versionKey: false })

export default mongoose.model('Setting', schema)
