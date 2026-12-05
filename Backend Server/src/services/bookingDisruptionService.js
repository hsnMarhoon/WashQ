import Booking from '../models/Booking.js'
import Machine from '../models/Machine.js'
import { notify } from './notificationService.js'

export async function cancelOverlappingBookings(scope, start, end, reason) {
  const candidates = await Booking.find({
    ...scope, status: 'upcoming', start: { $lt: end }, end: { $gt: start },
  }).select('_id').lean()

  let count = 0
  for (const { _id } of candidates) {
    const booking = await Booking.findOneAndUpdate(
      { _id, ...scope, status: 'upcoming', start: { $lt: end }, end: { $gt: start } },
      { $set: { status: 'cancelled', cancelledAt: new Date(), cancelReason: reason } },
      { new: true },
    )
    if (!booking) continue
    count += 1
    await Machine.updateOne(
      { _id: booking.machineId, status: 'reserved', reservedBookingId: booking._id },
      { $set: { status: 'available', reservedFor: null, reservedBookingId: null } },
    )
    await notify(booking.userId, {
      kind: 'booking',
      title: 'Laundry booking cancelled',
      body: reason + '. Please choose another slot.',
      link: '/app/bookings',
    })
  }
  return count
}
