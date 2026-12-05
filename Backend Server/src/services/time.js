import { DateTime } from 'luxon'
import config from '../config/env.js'

export const nowInZone = (date = new Date()) => DateTime.fromJSDate(new Date(date), { zone: config.timezone })
export const iso = (date) => new Date(date).toISOString()
export const addMinutes = (date, minutes) => new Date(new Date(date).getTime() + minutes * 60_000)
export const addDays = (date, days) => nowInZone(date).plus({ days }).toJSDate()
export const minutesBetween = (start, end) => (new Date(end) - new Date(start)) / 60_000
export const startOfDay = (date) => (
  typeof date === 'string'
    ? DateTime.fromISO(date, { zone: config.timezone })
    : nowInZone(date)
).startOf('day').toJSDate()

function clockMinutes(time) {
  const [hours, minutes] = time.split(':').map(Number)
  return hours * 60 + minutes
}

export function buildingDayRange(building, date) {
  const day = startOfDay(date)
  const opens = clockMinutes(building.opens || '06:00')
  const closes = clockMinutes(building.closes || '24:00')
  return { start: addMinutes(day, opens), end: addMinutes(day, closes <= opens ? closes + 1440 : closes) }
}

export function withinOpeningHours(building, start, end) {
  return [start, addDays(start, -1)].some((date) => {
    const range = buildingDayRange(building, date)
    return start >= range.start && end <= range.end
  })
}

export const horizonLimit = (now, days) => addDays(startOfDay(now), days + 1)
