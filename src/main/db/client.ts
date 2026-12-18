import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import type { BetterSQLite3Database } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import * as schema from './schema'

export type AppDatabase = BetterSQLite3Database<typeof schema>
type SqliteDatabase = InstanceType<typeof Database>

export interface DatabaseHandle {
  db: AppDatabase
  sqlite: SqliteDatabase
  close(): void
}

export interface OpenDatabaseOptions {
  filePath: string
  migrationsFolder: string
}

export function openDatabase(options: OpenDatabaseOptions): DatabaseHandle {
  if (options.filePath !== ':memory:') {
    mkdirSync(dirname(options.filePath), { recursive: true })
  }

  const sqlite = new Database(options.filePath)
  try {
    sqlite.pragma('journal_mode = WAL')
    sqlite.pragma('synchronous = FULL')
    sqlite.pragma('foreign_keys = ON')
    sqlite.pragma('busy_timeout = 5000')

    const db = drizzle(sqlite, { schema })
    migrate(db, { migrationsFolder: options.migrationsFolder })

    return {
      db,
      sqlite,
      close() {
        sqlite.close()
      },
    }
  } catch (error) {
    try {
      sqlite.close()
    } catch {
      // Preserve the original open/migration error.
    }
    throw error
  }
}
