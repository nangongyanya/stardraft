import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { openDatabase, type DatabaseHandle } from '../../src/main/db/client'
import type { Db } from '../../src/main/db/repositories'

export interface TestDatabase {
  handle: DatabaseHandle
  db: Db
  dir: string
  close(): void
}

export function createTestDatabase(): TestDatabase {
  const dir = mkdtempSync(join(tmpdir(), 'stardraft-test-'))
  const handle = openDatabase({
    filePath: join(dir, 'library.db'),
    migrationsFolder: resolve(process.cwd(), 'drizzle'),
  })

  return {
    handle,
    db: handle.db,
    dir,
    close() {
      try {
        handle.close()
      } finally {
        rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 })
      }
    },
  }
}

export function localTime(
  year: number,
  monthIndex: number,
  day: number,
  hour = 12,
  minute = 0,
): number {
  return new Date(year, monthIndex, day, hour, minute, 0, 0).getTime()
}
