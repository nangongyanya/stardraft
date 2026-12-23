import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import Database from 'better-sqlite3'
import { readMigrationFiles } from 'drizzle-orm/migrator'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { workInputSchema } from '@shared/schemas'
import { openDatabase } from '../../src/main/db/client'
import { listWorkSummaries } from '../../src/main/db/repositories'
import { createWork } from '../../src/main/services/works'
import {
  createBackup,
  copyBackupToStaging,
  listBackups,
  removeWalAndShm,
  pruneAutoBackups,
  swapDatabaseFile,
  verifyBackupFile,
} from '../../src/main/services/backups'
import {
  getBackupsDir,
  markCleanExitSync,
  openStartupDatabase,
  schemaVersionOf,
} from '../../src/main/services/startup'
import { createTestDatabase, localTime, type TestDatabase } from './helpers'

const input = workInputSchema.parse({
  title: '长夜行',
  genre: null,
  synopsis: '',
  targetWords: null,
})

let testDb: TestDatabase
let backupsDir: string

beforeEach(() => {
  testDb = createTestDatabase()
  backupsDir = getBackupsDir(testDb.dir)
})

afterEach(() => {
  try {
    testDb.close()
  } catch {
    // A restore test may already have replaced and reopened this handle.
  }
})

describe('backup files', () => {
  it('creates a verifiable backup with a manifest, then lists it', async () => {
    createWork(testDb.db, input, localTime(2026, 12, 18, 9))
    const summary = await createBackup(
      testDb.handle,
      backupsDir,
      'manual',
      1000,
      '0.2.0',
      schemaVersionOf(testDb.handle),
    )
    expect(summary).toMatchObject({ kind: 'manual', createdAt: 1000, available: true })
    const list = await listBackups(backupsDir)
    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({ id: summary.id, kind: 'manual', available: true, size: summary.size })
    const verified = await verifyBackupFile(backupsDir, summary.id)
    expect(verified.manifest.sha256).toHaveLength(64)
    expect(readFileSync(join(backupsDir, `${summary.id}.json`), 'utf8')).toContain('"sha256"')
  })

  it('rejects a tampered backup and keeps only the latest 10 automatic backups', async () => {
    createWork(testDb.db, input, localTime(2026, 12, 18, 9))
    const manual = await createBackup(testDb.handle, backupsDir, 'manual', 100, '0.2.0', 0)
    for (let index = 0; index < 11; index += 1) {
      await createBackup(testDb.handle, backupsDir, 'auto', 1000 + index, '0.2.0', 0)
    }
    await pruneAutoBackups(backupsDir)
    const afterPrune = await listBackups(backupsDir)
    expect(afterPrune.filter((backup) => backup.kind === 'auto')).toHaveLength(10)
    expect(afterPrune.some((backup) => backup.id === manual.id)).toBe(true)

    const newest = afterPrune.find((backup) => backup.kind === 'auto')!
    writeFileSync(newest.filePath, Buffer.concat([readFileSync(newest.filePath), Buffer.from('x')]))
    await expect(verifyBackupFile(backupsDir, newest.id)).rejects.toThrow(/大小|校验/)
    expect((await listBackups(backupsDir)).find((backup) => backup.id === newest.id)?.available).toBe(false)
  })

  it('restores a backup copy after closing the database, without touching unrelated files', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'stardraft-restore-test-'))
    const dbPath = join(dir, 'library.db')
    const directoryBackups = join(dir, 'backups')
    const migrationsFolder = resolve(process.cwd(), 'drizzle')
    let handle = openDatabase({ filePath: dbPath, migrationsFolder })
    try {
      const first = createWork(handle.db, input, localTime(2026, 12, 18, 9))
      const backup = await createBackup(
        handle,
        directoryBackups,
        'manual',
        1000,
        '0.2.0',
        schemaVersionOf(handle),
      )
      createWork(handle.db, workInputSchema.parse({ ...input, title: '备份之后' }), 2000)
      expect(listWorkSummaries(handle.db)).toHaveLength(2)

      const verified = await verifyBackupFile(directoryBackups, backup.id)
      const staging = await copyBackupToStaging(verified, dbPath)
      handle.sqlite.pragma('wal_checkpoint(TRUNCATE)')
      handle.close()
      await removeWalAndShm(dbPath)
      await swapDatabaseFile(dbPath, staging)
      handle = openDatabase({ filePath: dbPath, migrationsFolder })
      const restored = listWorkSummaries(handle.db)
      expect(restored.map((work) => work.id)).toEqual([first.work.id])
      expect(existsSync(`${dbPath}.restoring.tmp`)).toBe(false)
    } finally {
      try {
        handle.close()
      } catch {
        // Already closed.
      }
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('fails cleanly when backing up a closed database', async () => {
    createWork(testDb.db, input, localTime(2026, 12, 18, 9))
    const closed = testDb.handle
    // Make the test database unusable for the backup operation without touching other cases.
    closed.sqlite.close()
    await expect(
      createBackup(testDb.handle, backupsDir, 'manual', 1, '0.2.0', 0),
    ).rejects.toThrow()
    expect((await listBackups(backupsDir)).filter((backup) => backup.manifest !== null)).toHaveLength(0)
  })
})

function createV01Database(dir: string): string {
  const file = join(dir, 'library.db')
  const migrationsFolder = resolve(process.cwd(), 'drizzle')
  const files = readMigrationFiles({ migrationsFolder })
  const first = files[0]!
  const sqlite = new Database(file)
  sqlite.pragma('journal_mode = WAL')
  sqlite.exec(
    readFileSync(resolve(process.cwd(), 'drizzle/0000_mighty_saracen.sql'), 'utf8').replaceAll(
      '--> statement-breakpoint',
      '',
    ),
  )
  sqlite.exec(
    'CREATE TABLE __drizzle_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, hash text NOT NULL, created_at numeric)',
  )
  sqlite
    .prepare('INSERT INTO __drizzle_migrations (hash, created_at) VALUES (?, ?)')
    .run(first.hash, first.folderMillis)
  const now = localTime(2026, 12, 18, 9)
  sqlite
    .prepare(
      'INSERT INTO works (id,title,genre,synopsis,target_words,created_at,updated_at) VALUES (?,?,?,?,?,?,?)',
    )
    .run('wi', '旧作品', null, '', null, now, now)
  sqlite
    .prepare('INSERT INTO volumes (id,work_id,title,sort_order,created_at,updated_at) VALUES (?,?,?,?,?,?)')
    .run('vi', 'wi', '第一卷', 0, now, now)
  sqlite
    .prepare(
      'INSERT INTO chapters (id,volume_id,title,content_json,word_count,sort_order,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)',
    )
    .run(
      'ci',
      'vi',
      '第一章',
      JSON.stringify({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: '三字文' }] }] }),
      3,
      0,
      now,
      now,
    )
  sqlite
    .prepare('INSERT INTO work_state (work_id,last_chapter_id) VALUES (?,?)')
    .run('wi', 'ci')
  sqlite.close()
  return file
}

describe('startup protection', () => {
  it('backs up a v0.1 database before migrating it and preserves its data', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'stardraft-startup-test-'))
    try {
      createV01Database(dir)
      const first = await openStartupDatabase({
        userDataDir: dir,
        migrationsFolder: resolve(process.cwd(), 'drizzle'),
        appVersion: '0.2.0',
        nowMs: 5000,
      })
      expect(first.ok).toBe(true)
      if (!first.ok) return
      expect(first.recoveryNotice).toBeNull()
      expect(first.schemaVersion).toBeGreaterThan(1)
      const backups = await listBackups(getBackupsDir(dir))
      const pre = backups.find((backup) => backup.kind === 'pre_migration')
      expect(pre?.available).toBe(true)
      expect(pre?.manifest?.schemaVersion).toBe(1)
      const tree = listWorkSummaries(first.handle.db)
      expect(tree.map((work) => work.title)).toEqual(['旧作品'])
      expect(tree[0]?.wordCount).toBe(3)
      first.handle.close()

      markCleanExitSync(dir)
      const clean = await openStartupDatabase({
        userDataDir: dir,
        migrationsFolder: resolve(process.cwd(), 'drizzle'),
        appVersion: '0.2.0',
        nowMs: 6000,
      })
      expect(clean.ok).toBe(true)
      if (clean.ok) {
        expect(clean.recoveryNotice).toBeNull()
        clean.handle.close()
      }
      expect((await listBackups(getBackupsDir(dir))).filter((backup) => backup.kind === 'pre_migration')).toHaveLength(1)
      // Simulate an unclean exit: the active marker is still present.
      const unclean = await openStartupDatabase({
        userDataDir: dir,
        migrationsFolder: resolve(process.cwd(), 'drizzle'),
        appVersion: '0.2.0',
        nowMs: 7000,
      })
      expect(unclean.ok).toBe(true)
      if (unclean.ok) {
        expect(unclean.recoveryNotice).toBe('unclean-exit')
        unclean.handle.close()
      }
    } finally {
      rmSync(dir, { recursive: true, force: true, maxRetries: 3 })
    }
  })

  /**
   * Regression: a table-rebuild migration (0010) needs SQLite temp storage. On machines where the
   * OS temp directory is unusable from the Electron main process, that surfaced as
   * `SQLITE_CANTOPEN` mid-migration and the app refused to start. The connection now keeps temp
   * storage in memory, so opening and migrating never depends on `%TEMP%`.
   */
  it('migrates a fresh database with temp storage in memory even when the OS temp dir is missing', () => {
    const dir = mkdtempSync(join(tmpdir(), 'stardraft-temp-store-test-'))
    const previousTemp = process.env.TEMP
    const previousTmp = process.env.TMP
    process.env.TEMP = join(dir, 'missing-temp')
    process.env.TMP = join(dir, 'missing-temp')
    try {
      const handle = openDatabase({
        filePath: join(dir, 'library.db'),
        migrationsFolder: resolve(process.cwd(), 'drizzle'),
      })
      try {
        expect(handle.sqlite.pragma('temp_store', { simple: true })).toBe(2)
        expect(schemaVersionOf(handle)).toBe(readMigrationFiles({ migrationsFolder: resolve(process.cwd(), 'drizzle') }).length)
      } finally {
        handle.close()
      }
    } finally {
      if (previousTemp === undefined) delete process.env.TEMP
      else process.env.TEMP = previousTemp
      if (previousTmp === undefined) delete process.env.TMP
      else process.env.TMP = previousTmp
      rmSync(dir, { recursive: true, force: true, maxRetries: 3 })
    }
  })

  it('blocks startup on a corrupt database without overwriting it or creating a backup', async () => {    const dir = mkdtempSync(join(tmpdir(), 'stardraft-corrupt-test-'))
    try {
      const file = join(dir, 'library.db')
      writeFileSync(file, 'this is not a sqlite database')
      const result = await openStartupDatabase({
        userDataDir: dir,
        migrationsFolder: resolve(process.cwd(), 'drizzle'),
        appVersion: '0.2.0',
        nowMs: 1000,
      })
      expect(result.ok).toBe(false)
      if (!result.ok) expect(result.failure.code).toBe('INTEGRITY_FAILED')
      expect(readFileSync(file, 'utf8')).toBe('this is not a sqlite database')
      expect(await listBackups(getBackupsDir(dir))).toEqual([])
    } finally {
      rmSync(dir, { recursive: true, force: true, maxRetries: 3 })
    }
  })
})
