import { asyncHandler } from '../utils/asyncHandler.js'
import { generateReport, staffOverview, usageStats } from '../services/statsService.js'
import { activityFeed } from '../services/activityService.js'

export const getOverview = asyncHandler(async (req, res) => {
  const data = await staffOverview(req.user, req.query.buildingId)
  res.json({ data })
})

export const getUsage = asyncHandler(async (req, res) => {
  const data = await usageStats(req.user, req.query)
  res.json({ data })
})

export const getReport = asyncHandler(async (req, res) => {
  const report = await generateReport(req.user, req.query)

  if (req.query.format === 'csv') {
    const filename = `washq-${report.type}-${report.meta.Period.replace(/[^\w]+/g, '-')}.csv`
    res.setHeader('Content-Type', 'text/csv; charset=utf-8')
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`)
    return res.send(report.csv())
  }

  const { csv, ...json } = report
  res.json({ data: json })
})

export const getActivity = asyncHandler(async (req, res) => {
  const result = await activityFeed(req.user, req.query)
  res.json(result)
})
