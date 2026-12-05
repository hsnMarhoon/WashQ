import mongoose from 'mongoose'
import bcrypt from 'bcryptjs'
import applyIdTransform from './plugins.js'

const privateFields = ['passwordHash', 'activationTokenHash', 'activationExpires', 'resetTokenHash', 'resetExpires']
const preferences = Object.fromEntries(
  ['queueTurn', 'bookingReminder', 'cycleFinished', 'unattended', 'reportUpdates']
    .map((key) => [key, { email: { type: Boolean, default: true }, inapp: { type: Boolean, default: true } }]),
)

const schema = new mongoose.Schema({
  _id: String,
  fullName: { type: String, required: true },
  name: { type: String, required: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String, required: true, select: false },
  role: { type: String, enum: ['student', 'staff', 'admin'], required: true },
  status: { type: String, enum: ['active', 'pending', 'invited', 'disabled', 'suspended'], default: 'active' },
  studentId: { type: String },
  buildingId: { type: String, default: null },
  buildingIds: { type: [String], default: [] },
  room: { type: String, default: '' },
  strikes: { type: Number, default: 0, min: 0 },
  suspendedUntil: { type: Date, default: null },
  reminderLead: { type: Number, default: 15 },
  channels: preferences,
  activationTokenHash: { type: String, select: false },
  activationExpires: { type: Date, select: false },
  resetTokenHash: { type: String, select: false },
  resetExpires: { type: Date, select: false },
}, { timestamps: true, versionKey: false })

schema.index({ studentId: 1 }, { unique: true, partialFilterExpression: { studentId: { $type: 'string' } } })
schema.index({ buildingId: 1, role: 1 })
schema.statics.hashPassword = (password, rounds) => bcrypt.hash(password, rounds)
schema.methods.comparePassword = function (password) {
  return bcrypt.compare(password, this.passwordHash)
}
applyIdTransform(schema, privateFields)

export default mongoose.model('User', schema)
