import mongoose from 'mongoose'
import applyIdTransform from './plugins.js'

const bookingSchema = new mongoose.Schema(
  {
    _id: { type: String, required: true },
    userId: { type: String, required: true, ref: 'User', index: true },
    machineId: { type: String, required: true, ref: 'Machine', index: true },
    buildingId: { type: String, required: true, ref: 'Building', index: true },
    start: { type: Date, required: true },
    end: { type: Date, required: true },
    status: {
      type: String,
      enum: ['upcoming', 'checked-in', 'completed', 'cancelled', 'no-show'],
      default: 'upcoming',
      index: true,
    },
    source: { type: String, enum: ['booking', 'queue', 'staff'], default: 'booking' },
    checkedInAt: { type: Date, default: null },
    graceUntil: { type: Date, default: null },
    cancelledAt: { type: Date, default: null },
    cancelReason: { type: String, default: '', maxlength: 300 },
    rescheduledFrom: { type: Date, default: null },
    createdBy: { type: String, default: null },
  },
  { timestamps: true, versionKey: false },
)

bookingSchema.index({ machineId: 1, start: 1, end: 1 })
bookingSchema.index({ userId: 1, start: -1 })
bookingSchema.index({ buildingId: 1, status: 1, start: 1 })
bookingSchema.index({ status: 1, end: 1 })
// Prevent two active bookings from occupying the same machine start time.
bookingSchema.index(
  { machineId: 1, start: 1 },
  { unique: true, partialFilterExpression: { status: 'upcoming' } },
)

bookingSchema.path('end').validate(function endAfterStart(value) {
  return !this.start || value > this.start
}, 'Booking end must be after start')

applyIdTransform(bookingSchema)

export const Booking = mongoose.model('Booking', bookingSchema)
export default Booking
