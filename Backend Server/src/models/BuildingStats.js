import mongoose from 'mongoose'

const schema = new mongoose.Schema({
  _id: String,
  bookings: Number,
  utilization: Number,
  downtime: Number,
  noShowRate: Number,
  claimMissRate: Number,
  flags: Number,
  peak: [Number],
  machineUtil: { type: Map, of: Number },
  faults: [{ _id: false, machine: String, faults: Number, downtime: Number }],
  monthly: mongoose.Schema.Types.Mixed,
}, { versionKey: false })

export default mongoose.model('BuildingStats', schema)
