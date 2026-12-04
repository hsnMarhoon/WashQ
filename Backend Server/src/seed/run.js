import { connectDatabase, disconnectDatabase } from '../config/database.js'
import { seedDatabase } from './seed.js'

const reset = process.argv.includes('--reset')

async function main() {
  await connectDatabase()
  const result = await seedDatabase({ reset, force: reset })
  if (result.skipped) {
    console.log(`Seed skipped: ${result.reason}. Re-run with --reset to replace all data.`)
  } else {
    console.table(result.counts)
    console.log('\nSeeded demo accounts:')
    for (const account of result.accounts) {
      console.log(`  ${account.role.padEnd(8)} ${account.email}  /  ${account.password}`)
    }
    console.log('\nChange these credentials before deploying to a real environment.')
  }
  await disconnectDatabase()
}

main().catch(async (error) => {
  console.error('Seed failed:', error.message)
  await disconnectDatabase().catch(() => {})
  process.exit(1)
})
