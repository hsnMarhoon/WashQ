import { randomUUID } from 'node:crypto'
import Counter from '../models/Counter.js'

export const randomId = (prefix) => prefix + '-' + randomUUID()

async function sequence(name, prefix) {
  const counter = await Counter.findOneAndUpdate(
    { _id: name },
    { $inc: { value: 1 } },
    { upsert: true, new: true },
  )
  return prefix + '-' + counter.value
}

export const bookingId = () => sequence('booking', 'b')
export async function reportId() {
  const reportNo = await sequence('report', 'R')
  return { id: reportNo, reportNo }
}
export const flagId = () => sequence('flag', 'f')
