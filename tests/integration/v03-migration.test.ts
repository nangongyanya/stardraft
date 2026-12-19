import Database from 'better-sqlite3'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { readMigrationFiles } from 'drizzle-orm/migrator'
import { afterEach, describe, expect, it } from 'vitest'
import { getWorkTree } from '../../src/main/db/repositories'
import { listSnapshots } from '../../src/main/services/snapshots'
import { SearchIndexService } from '../../src/main/services/search'
import { getBackupsDir, openStartupDatabase, schemaVersionOf } from '../../src/main/services/startup'
import { createBackup, listBackups } from '../../src/main/services/backups'
import { saveChapterOutline, saveWorkOutline, setChapterStatus } from '../../src/main/services/outlines'
import { createPlotThread } from '../../src/main/services/plotThreads'
import { createWork } from '../../src/main/services/works'
import { createTestDatabase, localTime } from './helpers'

const dirs: string[] = []

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true, maxRetries: 3 })
})

function createV02Database(dir: string): void {
  const file = join(dir, 'library.db')
  const migrationsFolder = resolve(process.cwd(), 'drizzle')
  const files = readMigrationFiles({ migrationsFolder })
  const sqlite = new Database(file)
  sqlite.pragma('journal_mode = WAL')
  for (const name of ['0000_mighty_saracen.sql', '0001_mushy_the_hand.sql']) {
    sqlite.exec(
      readFileSync(resolve(process.cwd(), 'drizzle', name), 'utf8').replaceAll('--> statement-breakpoint', ''),
    )
  }
  sqlite.exec(
    'CREATE TABLE __drizzle_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, hash text NOT NULL, created_at numeric)',
  )
  for (const migration of files.slice(0, 2)) {
    sqlite
      .prepare('INSERT INTO __drizzle_migrations (hash, created_at) VALUES (?, ?)')
      .run(migration.hash, migration.folderMillis)
  }
  const now = localTime(2026, 12, 19, 9)
  const content = JSON.stringify({
    type: 'doc',
    content: [{ type: 'paragraph', content: [{ type: 'text', text: '三字文' }] }],
  })
  sqlite
    .prepare(
      'INSERT INTO works (id,title,genre,synopsis,target_words,created_at,updated_at,deleted_at) VALUES (?,?,?,?,?,?,?,?)',
    )
    .run('wi', '旧作品', null, '', null, now, now, null)
  sqlite
    .prepare(
      'INSERT INTO volumes (id,work_id,title,sort_order,created_at,updated_at,deleted_at) VALUES (?,?,?,?,?,?,?)',
    )
    .run('vi', 'wi', '第一卷', 0, now, now, null)
  sqlite
    .prepare(
      'INSERT INTO chapters (id,volume_id,title,content_json,word_count,sort_order,created_at,updated_at,deleted_at) VALUES (?,?,?,?,?,?,?,?,?)',
    )
    .run('ci', 'vi', '第一章', content, 3, 0, now, now, null)
  sqlite.prepare('INSERT INTO work_state (work_id,last_chapter_id) VALUES (?,?)').run('wi', 'ci')
  sqlite
    .prepare(
      'INSERT INTO chapter_snapshots (id,chapter_id,kind,title,content_json,word_count,note,created_at) VALUES (?,?,?,?,?,?,?,?)',
    )
    .run('si', 'ci', 'manual', '更早的标题', content, 3, '旧快照', now)
  sqlite.close()
}

describe('v0.2 → v0.3 migration and index rebuild', () => {
  it('backs up before migrating, defaults new fields, preserves v0.2 data and makes it searchable', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'stardraft-v03-migration-'))
    dirs.push(dir)
    createV02Database(dir)
    const opened = await openStartupDatabase({
      userDataDir: dir,
      migrationsFolder: resolve(process.cwd(), 'drizzle'),
      appVersion: '0.3.0',
      nowMs: 5000,
    })
    expect(opened.ok).toBe(true)
    if (!opened.ok) return
    try {
      const backups = await listBackups(getBackupsDir(dir))
      const pre = backups.find((backup) => backup.kind === 'pre_migration')
      expect(pre?.available).toBe(true)
      expect(pre?.manifest?.schemaVersion).toBe(2)

      const tree = getWorkTree(opened.handle.db, 'wi')!
      expect(tree.work).toMatchObject({ title: '旧作品', wordCount: 3 })
      expect(tree.workOutline).toBe('')
      expect(tree.volumes[0]!.chapters[0]).toMatchObject({
        title: '第一章',
        wordCount: 3,
        outline: '',
        status: 'draft',
      })
      expect(listSnapshots(opened.handle.db, 'ci')).toHaveLength(1)

      const index = new SearchIndexService(opened.handle.db, opened.handle.sqlite)
      index.start()
      await index.whenIdle()
      const found = await index.query({ query: '三字文' })
      expect(found.phase).toBe('ready')
      if (found.phase === 'ready') {
        expect(found.total).toBeGreaterThanOrEqual(1)
        expect(found.hits[0]?.chapterId).toBe('ci')
      }
      index.dispose()
    } finally {
      opened.handle.close()
    }
  })

  it('includes outlines, statuses and plot thread links in a v0.3 manual backup', async () => {
    const testDb = createTestDatabase()
    try {
      const t = localTime(2026, 12, 20, 9)
      const tree = createWork(testDb.db, { title: '备份之书', genre: null, synopsis: '', targetWords: null }, t)
      const workId = tree.work.id
      const chapterId = tree.activeChapterId!
      saveWorkOutline(testDb.db, workId, '备份内的作品大纲', t + 1)
      saveChapterOutline(testDb.db, chapterId, '备份内的章节大纲', t + 2)
      setChapterStatus(testDb.db, chapterId, 'completed', t + 3)
      createPlotThread(
        testDb.db,
        { workId, name: '备份内的伏笔', type: 'foreshadowing', status: 'planted', notes: '备份备注', chapterIds: [chapterId] },
        t + 4,
      )
      const backupsDir = join(testDb.dir, 'backups')
      const backup = await createBackup(testDb.handle, backupsDir, 'manual', t + 5, '0.3.0', schemaVersionOf(testDb.handle))
      const raw = new Database(join(backupsDir, `${backup.id}.sqlite`), { readonly: true })
      try {
        expect(raw.prepare('SELECT outline FROM works WHERE id = ?').get(workId)).toEqual({ outline: '备份内的作品大纲' })
        expect(raw.prepare('SELECT status, outline FROM chapters WHERE id = ?').get(chapterId)).toEqual({
          status: 'completed',
          outline: '备份内的章节大纲',
        })
        expect(raw.prepare('SELECT name, status, notes FROM plot_threads WHERE work_id = ?').get(workId)).toEqual({
          name: '备份内的伏笔',
          status: 'planted',
          notes: '备份备注',
        })
        expect(raw.prepare('SELECT count(*) AS count FROM plot_thread_chapters').get()).toEqual({ count: 1 })
        expect(raw.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'search_fts'").get()).toEqual({
          name: 'search_fts',
        })
      } finally {
        raw.close()
      }
    } finally {
      testDb.close()
    }
  })
})
