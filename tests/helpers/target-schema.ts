import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

/** Build an in-memory D1 copy from the Drizzle SQL migrations. The caller owns (and closes) the returned database. */
export function openTargetDatabase(drizzleDir: string): DatabaseSync {
  const db = new DatabaseSync(':memory:')
  const files = readdirSync(drizzleDir)
    .filter(name => /^\d+.*\.sql$/.test(name))
    .sort()
  for (const file of files) db.exec(readFileSync(join(drizzleDir, file), 'utf8'))
  return db
}
