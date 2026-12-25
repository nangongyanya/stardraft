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
    // SQLite spills temporary btrees (table-rebuild migrations, CREATE TABLE ... AS SELECT,
    // multi-row DELETE) into the OS temp directory. On some Windows machines that directory is
    // unusable from the Electron main process even though ordinary file writes succeed, and SQLite
    // then fails mid-migration with SQLITE_CANTOPEN. Keeping temp storage in memory removes that
    // dependency; the library data is small enough for this to stay cheap.
    sqlite.pragma('temp_store = MEMORY')

    const db = drizzle(sqlite, { schema })
    // Drizzle 把每个迁移包在一个 BEGIN/COMMIT 事务里，而事务内执行 `PRAGMA foreign_keys`
    // 是空操作（SQLite 语义）。重建表的迁移（如 0013 重建 setting_entities 以放宽 type
    // 的 CHECK）必须 DROP TABLE 再改名，外键处于开启状态时会级联清空 aliases / tags /
    // 章节关联 / 角色关系等子表数据，因此迁移期间关闭外键，迁移结束立刻恢复；
    // 运行期始终是 ON。
    sqlite.pragma('foreign_keys = OFF')
    try {
      migrate(db, { migrationsFolder: options.migrationsFolder })
    } finally {
      sqlite.pragma('foreign_keys = ON')
    }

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
