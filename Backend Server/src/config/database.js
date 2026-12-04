import mongoose from 'mongoose'
import config from './env.js'

mongoose.set('strictQuery', true)

/**
 * Connect to MongoDB. Safe to call once per process.
 */
export async function connectDatabase(uri = config.mongoUri) {
  if (mongoose.connection.readyState === 1) return mongoose.connection

  mongoose.connection.on('connected', () => {
    console.log(`[db] connected to ${mongoose.connection.name}`)
  })
  mongoose.connection.on('error', (error) => {
    console.error('[db] connection error:', error.message)
  })
  mongoose.connection.on('disconnected', () => {
    console.warn('[db] disconnected')
  })

  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 15000,
    autoIndex: config.env !== 'production',
  })

  return mongoose.connection
}

export async function disconnectDatabase() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect()
  }
}

export default connectDatabase
