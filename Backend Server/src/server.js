import { access } from 'node:fs/promises'
import http from 'node:http'
import { fileURLToPath } from 'node:url'
import config from './config/env.js'
import { connectDatabase, disconnectDatabase } from './config/database.js'
import { createApp } from './app.js'
import { startScheduler, stopScheduler } from './services/schedulerService.js'
import { seedDatabase } from './seed/seed.js'
import User from './models/User.js'

async function main() {
  const frontendDirectory = config.serveFrontend
    ? fileURLToPath(new URL('../../dist/', import.meta.url))
    : undefined
  if (frontendDirectory) {
    await access(new URL('../../dist/index.html', import.meta.url)).catch(() => {
      throw new Error('Frontend build missing. Run npm run build from the repository root.')
    })
  }

  const database = await connectDatabase()
  if (config.isProduction) {
    // Keep declared indexes in place on a fresh Atlas database without dropping existing ones.
    await Promise.all(Object.values(database.models).map((model) => model.createIndexes()))
  }

  if (config.seedOnStart && (await User.estimatedDocumentCount()) === 0) {
    console.log('[seed] empty database detected, seeding demo data')
    await seedDatabase({ now: new Date() })
  }

  const app = createApp({ frontendDirectory })
  const server = http.createServer(app)

  server.listen(config.port, () => {
    console.log(`[api] WashQ listening on http://localhost:${config.port} (${config.env})`)
    console.log(`[api] health: http://localhost:${config.port}/api/health`)
  })

  startScheduler()

  const shutdown = async (signal) => {
    console.log(`\n[api] ${signal} received, shutting down`)
    stopScheduler()
    server.close(async () => {
      await disconnectDatabase()
      process.exit(0)
    })
    setTimeout(() => process.exit(1), 10_000).unref()
  }

  process.on('SIGINT', () => shutdown('SIGINT'))
  process.on('SIGTERM', () => shutdown('SIGTERM'))
  process.on('unhandledRejection', (error) => {
    console.error('[api] unhandled rejection:', error?.message || error)
  })
  process.on('uncaughtException', (error) => {
    console.error('[api] uncaught exception:', error)
    process.exit(1)
  })
}

main().catch((error) => {
  console.error('[api] failed to start:', error.message)
  process.exit(1)
})
