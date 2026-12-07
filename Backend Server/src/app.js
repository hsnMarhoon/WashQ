import { extname, join } from 'node:path'
import express from 'express'
import mongoose from 'mongoose'
import cors from 'cors'
import helmet from 'helmet'
import compression from 'compression'
import morgan from 'morgan'
import config from './config/env.js'
import ApiError from './utils/ApiError.js'
import auth from './routes/auth.routes.js'
import buildings from './routes/buildings.routes.js'
import machines from './routes/machines.routes.js'
import inventory from './routes/inventory.routes.js'
import notifications from './routes/notifications.routes.js'
import users from './routes/users.routes.js'
import { announcementsRouter, flagsRouter, maintenanceRouter, statsRouter } from './routes/staff.routes.js'
import { bookingsRouter, demoRouter, queuesRouter, reportsRouter } from './routes/workflows.routes.js'

export function createApp({ frontendDirectory } = {}) {
  const app = express()
  app.disable('x-powered-by')
  app.use(helmet(), compression())
  app.use(cors({ origin: config.corsOrigins }))
  app.use(express.json({ limit: '64kb' }))
  if (!config.isTest) app.use(morgan('tiny'))

  const api = express.Router()
  api.get('/health', (_req, res) => {
    const connected = mongoose.connection.readyState === 1
    res.status(connected ? 200 : 503).json({
      data: { status: connected ? 'ok' : 'unavailable', database: connected ? 'connected' : 'disconnected' },
    })
  })
  const routes = {
    auth, buildings, machines, inventory, notifications, users,
    bookings: bookingsRouter, queues: queuesRouter, reports: reportsRouter,
    maintenance: maintenanceRouter, announcements: announcementsRouter,
    flags: flagsRouter, stats: statsRouter, demo: demoRouter,
  }
  for (const [path, router] of Object.entries(routes)) api.use('/' + path, router)
  const notFound = (_req, _res, next) => next(ApiError.notFound('Route not found', 'ROUTE_NOT_FOUND'))
  app.use(config.apiPrefix, api, notFound)
  if (frontendDirectory) {
    const assetsDirectory = join(frontendDirectory, 'assets')
    app.use('/assets', express.static(assetsDirectory, { immutable: true, maxAge: '1y' }))
    app.use('/assets', notFound)
    app.use(express.static(frontendDirectory, { index: false }))
    app.get('*', (req, res, next) => {
      if (extname(req.path) || !req.accepts('html')) return next()
      res.sendFile(join(frontendDirectory, 'index.html'))
    })
  }
  app.use(notFound)
  app.use(errorResponse)
  return app
}

function errorResponse(error, _req, res, next) {
  if (res.headersSent) return next(error)
  if (error instanceof ApiError) {
    return res.status(error.status).json({ error: { code: error.code, message: error.message, details: error.details } })
  }
  if (error.type === 'entity.parse.failed') {
    return res.status(400).json({ error: { code: 'INVALID_JSON', message: 'Send valid JSON' } })
  }
  if (error.type === 'entity.too.large') {
    return res.status(413).json({ error: { code: 'BODY_TOO_LARGE', message: 'Request body is too large' } })
  }
  if (error.code === 11000) {
    return res.status(409).json({ error: { code: 'DUPLICATE_RECORD', message: 'The record already exists' } })
  }
  if (error.name === 'ValidationError' || error.name === 'CastError') {
    return res.status(422).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid input' } })
  }
  if (!config.isTest) console.error('[api]', error.name)
  return res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'The request could not be completed' } })
}
