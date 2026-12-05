import { DateTime } from 'luxon'
import Booking from '../models/Booking.js'
import Machine from '../models/Machine.js'
import Building from '../models/Building.js'
import FaultReport from '../models/FaultReport.js'
import Claim from '../models/Claim.js'
import Maintenance from '../models/Maintenance.js'
import InventoryPart from '../models/InventoryPart.js'
import MachineHistory from '../models/MachineHistory.js'
import { scopedBuildingIds } from '../middleware/roles.js'
import ApiError from '../utils/ApiError.js'
import { buildingDayRange, nowInZone } from './time.js'
import config from '../config/env.js'

function scope(user, buildingId) {
  const ids = scopedBuildingIds(user, buildingId)
  return ids ? { buildingId: { $in: ids } } : {}
}

const percent = (n, total) => total ? Math.round(n / total * 1000) / 10 : 0
const hour = 3_600_000
const day = 24 * hour

function usageWindow({ from, to }) {
  const now = nowInZone()
  const end = to ? DateTime.fromISO(to, { zone: config.timezone }).plus({ days: 1 }).toJSDate() : now.toJSDate()
  const start = from ? DateTime.fromISO(from, { zone: config.timezone }).toJSDate() : now.minus({ days: 30 }).startOf('day').toJSDate()
  if (end <= start || end - start > 367 * day) {
    throw ApiError.validation({ to: 'Choose a date range of at most 366 days' })
  }
  return { start, end }
}

export async function staffOverview(user, buildingId) {
  const filter = scope(user, buildingId)
  const today = nowInZone().startOf('day')
  const [machines, openReports, lowStock, maintenance, bookingsToday] = await Promise.all([
    Machine.aggregate([
      { $match: { ...filter, isRetired: { $ne: true } } },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
    FaultReport.find({ ...filter, status: { $in: ['open', 'confirmed', 'in-repair'] } })
      .sort({ createdAt: -1 }).limit(20),
    InventoryPart.find({ $expr: { $lte: ['$qty', '$reorder'] } }).sort({ qty: 1 }).limit(20),
    Maintenance.find({ ...filter, status: { $in: ['scheduled', 'in-progress'] },
      start: { $gte: today.toJSDate(), $lt: today.plus({ days: 1 }).toJSDate() } }).sort({ start: 1 }),
    Booking.countDocuments({ ...filter, status: { $ne: 'cancelled' },
      start: { $gte: today.toJSDate(), $lt: today.plus({ days: 1 }).toJSDate() } }),
  ])
  const status = Object.fromEntries(machines.map((entry) => [entry._id, entry.count]))
  return {
    kpis: { totalMachines: machines.reduce((sum, item) => sum + item.count, 0),
      available: status.available || 0, inUse: status['in-use'] || 0,
      outOfOrder: status['out-of-order'] || 0, bookingsToday, openReports: openReports.length },
    openReports, lowStock, maintenance,
  }
}

function hoursFromText(value = '') {
  const hours = /([\d.]+)\s*h/i.exec(value)
  const minutes = /([\d.]+)\s*m/i.exec(value)
  return Number(hours?.[1] || 0) + Number(minutes?.[1] || 0) / 60
}

function availableHours(building, start, end) {
  let date = nowInZone(start).startOf('day').minus({ days: 1 })
  let hours = 0
  while (date.toJSDate() < end) {
    const window = buildingDayRange(building, date.toJSDate())
    hours += Math.max(0, Math.min(end, window.end) - Math.max(start, window.start)) / hour
    date = date.plus({ days: 1 })
  }
  return hours
}

function reportMedian(reports, from, to) {
  const durations = reports.filter((report) => report[from] && report[to] && report[to] >= report[from])
    .map((report) => (report[to] - report[from]) / 60_000).sort((a, b) => a - b)
  if (!durations.length) return '—'
  const middle = Math.floor(durations.length / 2)
  const minutes = Math.round(durations.length % 2 ? durations[middle] : (durations[middle - 1] + durations[middle]) / 2)
  return Math.floor(minutes / 60) + ' h ' + minutes % 60 + ' min'
}

async function summarize(user, buildingId, { start, end }) {
  const filter = scope(user, buildingId)
  const span = { $gte: start, $lt: end }
  const [bookings, machines, buildings, reports, claims, history] = await Promise.all([
    Booking.find({ ...filter, status: { $ne: 'cancelled' }, start: span })
      .select('machineId start end checkedInAt status').lean(),
    Machine.find({ ...filter, isRetired: { $ne: true } }).select('label buildingId').lean(),
    Building.find(filter.buildingId ? { _id: filter.buildingId } : {}).select('opens closes').lean(),
    FaultReport.find({ ...filter, createdAt: span })
      .select('machineId status createdAt confirmedAt resolvedAt').lean(),
    Claim.aggregate([{ $match: { ...filter, resolvedAt: span, status: { $in: ['claimed', 'expired'] } } },
      { $group: { _id: '$status', count: { $sum: 1 } } }]),
    MachineHistory.find({ ...filter, date: span, type: 'Repair' }).select('machineId downtime').lean(),
  ])
  const peak = Array(18).fill(0)
  const usedHours = new Map()
  for (const booking of bookings) {
    const clockHour = nowInZone(booking.start).hour
    if (clockHour >= 6) peak[clockHour - 6] += 1
    if (booking.status === 'completed' || booking.status === 'checked-in') {
      const occupied = Math.max(0, Math.min(end, booking.end) - Math.max(start, booking.checkedInAt || booking.start)) / hour
      usedHours.set(booking.machineId, (usedHours.get(booking.machineId) || 0) + occupied)
    }
  }
  const capacity = new Map(buildings.map((building) => [building._id, availableHours(building, start, end)]))
  const machineStats = machines.map((machine) => ({
    machineId: machine._id, label: machine.label, buildingId: machine.buildingId,
    utilization: Math.min(100, percent(usedHours.get(machine._id) || 0, capacity.get(machine.buildingId))),
  }))
  const missed = claims.find((row) => row._id === 'expired')?.count || 0
  const confirmed = reports.filter((report) => ['confirmed', 'in-repair', 'resolved'].includes(report.status))
  const totals = {
    bookings: bookings.length,
    utilization: Math.min(100, percent(
      machines.reduce((sum, machine) => sum + (usedHours.get(machine._id) || 0), 0),
      machines.reduce((sum, machine) => sum + (capacity.get(machine.buildingId) || 0), 0),
    )),
    downtime: history.reduce((sum, entry) => sum + hoursFromText(entry.downtime), 0),
    noShowRate: percent(bookings.filter((booking) => booking.status === 'no-show').length, bookings.length),
    claimMissRate: percent(missed, claims.reduce((sum, row) => sum + row.count, 0)),
    reports: reports.length,
    confirmedReports: confirmed.length,
  }
  const faults = new Map()
  for (const report of confirmed) {
    const row = faults.get(report.machineId) || { machineId: report.machineId, faults: 0, downtime: 0 }
    row.faults += 1
    faults.set(report.machineId, row)
  }
  for (const entry of history) {
    const row = faults.get(entry.machineId) || { machineId: entry.machineId, faults: 0, downtime: 0 }
    row.downtime += hoursFromText(entry.downtime)
    faults.set(entry.machineId, row)
  }

  const labels = new Map(machines.map((machine) => [machine._id, machine.label]))
  return {
    totals, peak, machines: machineStats,
    faults: [...faults.values()].map((row) => ({ ...row, label: labels.get(row.machineId) || row.machineId })),
    monthly: { bookings: totals.bookings, utilization: totals.utilization, noShowRate: totals.noShowRate,
      reports: totals.reports, confirmed: totals.confirmedReports,
      triageMedian: reportMedian(confirmed, 'createdAt', 'confirmedAt'),
      repairMedian: reportMedian(confirmed, 'confirmedAt', 'resolvedAt') },
  }
}

export const usageStats = (user, query) => summarize(user, query.buildingId, usageWindow(query))

const titles = {
  daily: 'Daily operations', weekly: 'Weekly usage', monthly: 'Monthly performance',
  faults: 'Faults and downtime', penalties: 'Penalties and missed turns',
}

function csvCell(input) {
  const value = String(input ?? '')
  const safe = typeof input === 'string' && /^[\s]*[=+@-]|^[\t\r\n]/.test(value) ? "'" + value : value
  return '"' + safe.replaceAll('"', '""') + '"'
}

export async function generateReport(user, { buildingId, month, type }) {
  const now = nowInZone()
  const selected = month ? DateTime.fromFormat(month, 'yyyy-MM', { zone: config.timezone }) : now
  const period = type === 'daily' ? 'day' : type === 'weekly' ? 'week' : 'month'
  const anchor = month && period !== 'month' && selected.hasSame(now, 'month') ? now : selected
  const start = anchor.startOf(period)
  const end = start.plus({ [period]: 1 })
  const data = await summarize(user, buildingId, { start: start.toJSDate(), end: end.toJSDate() })
  const meta = { Period: period === 'month' ? start.toFormat('MMMM yyyy') : start.toISODate(),
    Building: buildingId || 'Assigned buildings', Generated: now.toISO() }
  const summary = { title: 'Summary', columns: ['Metric', 'Value'],
    rows: Object.entries(type === 'monthly' ? data.monthly : data.totals) }
  const faults = { title: 'Faults', columns: ['Machine', 'Faults', 'Downtime (hours)'],
    rows: data.faults.map((row) => [row.label, row.faults, row.downtime]) }
  const peaks = { title: 'Hourly demand', columns: ['Hour', 'Bookings'],
    rows: data.peak.map((count, i) => [i + 6, count]) }
  const penalties = { title: 'Penalties', columns: ['Metric', 'Percentage'],
    rows: [['No-show rate', data.totals.noShowRate], ['Claim miss rate', data.totals.claimMissRate]] }
  const sections = { daily: [summary, peaks], weekly: [summary, peaks], monthly: [summary, faults, peaks],
    faults: [faults], penalties: [penalties] }[type]
  const title = titles[type]
  return { type, title, meta, sections,
    csv: () => [[title], ...Object.entries(meta),
      ...sections.flatMap((section) => [[], [section.title], section.columns, ...section.rows])]
      .map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n' }
}
