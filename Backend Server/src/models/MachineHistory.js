import mongoose from 'mongoose'
import applyIdTransform from './plugins.js'

const machineHistorySchema = new mongoose.Schema(
  {
    _id: { type: String, default: () => new mongoose.Types.ObjectId().toString() },
    machineId: { type: String, required: true, ref: 'Machine', index: true },
    buildingId: { type: String, required: true, index: true },
    date: { type: Date, default: Date.now, index: true },
    type: { type: String, enum: ['Repair', 'Report', 'Maintenance'], required: true },
    details: { type: String, required: true, trim: true, maxlength: 500 },
    parts: { type: String, default: '—', maxlength: 200 },
    by: { type: String, default: 'System', maxlength: 80 },
    downtime: { type: String, default: '', maxlength: 40 },
    reportId: { type: String, default: null },
  },
  { timestamps: true, versionKey: false },
)

machineHistorySchema.index({ machineId: 1, date: -1 })

applyIdTransform(machineHistorySchema)

export const MachineHistory = mongoose.model('MachineHistory', machineHistorySchema)
export default MachineHistory
