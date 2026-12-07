import 'dotenv/config'
import { z } from 'zod'

const booleanish = z
  .enum(['true', 'false', '1', '0'])
  .transform((v) => v === 'true' || v === '1')

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  MONGODB_URI: z.string().min(1, 'MONGODB_URI is required'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  JWT_EXPIRES_IN: z.string().default('7d'),
  CORS_ORIGINS: z.string().default('http://localhost:5173,http://localhost:4173'),
  APP_TIMEZONE: z.string().default('Asia/Riyadh'),
  TICK_MS: z.coerce.number().int().min(1000).default(15000),
  ENABLE_DEMO: booleanish.default('false'),
  SEED_ON_START: booleanish.default('false'),
  SERVE_FRONTEND: booleanish.default('false'),
  BCRYPT_ROUNDS: z.coerce.number().int().min(8).max(15).default(10),
})

const parsed = schema.safeParse(process.env)

if (!parsed.success) {
  const problems = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`)
  // Never print values, only the variable names and reasons.
  console.error('Invalid environment configuration:\n' + problems.join('\n'))
  process.exit(1)
}

const raw = parsed.data

export const config = Object.freeze({
  env: raw.NODE_ENV,
  isProduction: raw.NODE_ENV === 'production',
  isTest: raw.NODE_ENV === 'test',
  port: raw.PORT,
  mongoUri: raw.MONGODB_URI,
  jwtSecret: raw.JWT_SECRET,
  jwtExpiresIn: raw.JWT_EXPIRES_IN,
  corsOrigins: raw.CORS_ORIGINS.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  timezone: raw.APP_TIMEZONE,
  tickMs: raw.TICK_MS,
  enableDemo: raw.ENABLE_DEMO,
  seedOnStart: raw.SEED_ON_START,
  serveFrontend: raw.SERVE_FRONTEND,
  bcryptRounds: raw.BCRYPT_ROUNDS,
  apiPrefix: '/api',
})

export default config
