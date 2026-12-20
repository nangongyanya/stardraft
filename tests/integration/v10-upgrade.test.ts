import Database from 'better-sqlite3'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { readMigrationFiles } from 'drizzle-orm/migrator'
import { afterEach, describe, expect, it } from 'vitest'
import * as schema from '../../src/main/db/schema'
import { getWorkTree } from '../../src/main/db/repositories'
import { getBackupsDir, openStartupDatabase } from '../../src/main/services/startup'
import { listBackups } from '../../src/main/services/backups'
import { listAiProviders } from '../../src/main/services/ai/providers'
import type { SecretCipher } from '../../src/main/services/ai/cipher'

const dirs: string[] = []
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true, maxRetries: 3 }) })

const cipher: SecretCipher = {
  isAvailable: () => true,
  encryptString: (plain) => Buffer.from(Array.from(Buffer.from(plain, 'utf8'), (byte) => byte ^ 0x31)),
  decryptString: (blob) => Buffer.from(Array.from(blob, (byte) => byte ^ 0x31)).toString('utf8'),
}

function createHistoricalDatabase(dir: string, lastIndex: number): string {
  const file = join(dir, 'library.db')
  const migrationsFolder = resolve(process.cwd(), 'drizzle')
  const entries = (JSON.parse(readFileSync(join(migrationsFolder, 'meta', '_journal.json'), 'utf8')) as { entries: Array<{ tag: string }> }).entries
  const migrations = readMigrationFiles({ migrationsFolder })
  const sqlite = new Database(file)
  sqlite.pragma('journal_mode = WAL')
  for (let index = 0; index <= lastIndex; index += 1) {
    const sql = readFileSync(resolve(migrationsFolder, `${entries[index]!.tag}.sql`), 'utf8').replaceAll('--> statement-breakpoint', '')
    sqlite.exec(sql)
  }
  sqlite.exec('CREATE TABLE IF NOT EXISTS __drizzle_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, hash text NOT NULL, created_at numeric)')
  for (const migration of migrations.slice(0, lastIndex + 1)) sqlite.prepare('INSERT INTO __drizzle_migrations (hash, created_at) VALUES (?, ?)').run(migration.hash, migration.folderMillis)
  const now = new Date(2026, 11, 20, 9).getTime()
  const content = JSON.stringify({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: '旧版正文' }] }] })
  sqlite.prepare('INSERT INTO works (id,title,genre,synopsis,target_words,created_at,updated_at) VALUES (?,?,?,?,?,?,?)').run('old-work', '旧版作品', null, '', null, now, now)
  sqlite.prepare('INSERT INTO volumes (id,work_id,title,sort_order,created_at,updated_at) VALUES (?,?,?,?,?,?)').run('old-volume', 'old-work', '第一卷', 0, now, now)
  sqlite.prepare('INSERT INTO chapters (id,volume_id,title,content_json,word_count,sort_order,created_at,updated_at,outline,status) VALUES (?,?,?,?,?,?,?,?,?,?)').run('old-chapter', 'old-volume', '第一章', content, 4, 0, now, now, '旧大纲', 'completed')
  sqlite.prepare('INSERT INTO work_state (work_id,last_chapter_id) VALUES (?,?)').run('old-work', 'old-chapter')
  if (lastIndex >= 4) {
    sqlite.prepare('INSERT INTO setting_entities (id,work_id,type,name,summary,details,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)').run('old-setting', 'old-work', 'character', '旧设定人物', '摘要', '详情', now, now)
  }
  if (lastIndex >= 5) {
    sqlite.prepare('INSERT INTO materials (id,title,body,source,created_at,updated_at) VALUES (?,?,?,?,?,?)').run('old-material', '旧素材', '旧素材正文', '', now, now)
  }
  if (lastIndex >= 6) {
    const encrypted = cipher.encryptString('old-secret-key')
    sqlite.prepare('INSERT INTO ai_providers (id,name,base_url,model,api_key_ciphertext,created_at,updated_at) VALUES (?,?,?,?,?,?,?)').run('old-provider', '旧 AI 配置', 'https://api.example.com/v1', 'old-model', encrypted, now, now)
  }
  sqlite.close()
  return file
}

describe('v1.0 upgrade coverage for v0.4, v0.5 and v0.6 databases', () => {
  it.each([4, 5, 6])('opens a schema snapshot through migration %i, preserves old records and makes no new v1.0 migration', async (lastIndex) => {
    const dir = mkdtempSync(join(tmpdir(), `stardraft-v10-upgrade-${lastIndex}-`))
    dirs.push(dir)
    createHistoricalDatabase(dir, lastIndex)
    const opened = await openStartupDatabase({ userDataDir: dir, migrationsFolder: resolve(process.cwd(), 'drizzle'), appVersion: '1.0.0', nowMs: Date.now() })
    expect(opened.ok).toBe(true)
    if (!opened.ok) return
    try {
      const backups = await listBackups(getBackupsDir(dir))
      const pre = backups.find((backup) => backup.kind === 'pre_migration')
      if (lastIndex < 6) {
        expect(pre?.available).toBe(true)
        expect(pre?.manifest?.schemaVersion).toBe(lastIndex + 1)
      } else {
        // A v0.6 database is already at the v1.0 schema; opening it must not create a fake migration backup.
        expect(pre).toBeUndefined()
      }
      const tree = getWorkTree(opened.handle.db, 'old-work')!
      expect(tree.work.title).toBe('旧版作品')
      expect(tree.workOutline).toBe('')
      expect(tree.volumes[0]!.chapters[0]).toMatchObject({ title: '第一章', wordCount: 4, outline: '旧大纲', status: 'completed' })
      if (lastIndex >= 4) expect(opened.handle.db.select().from(schema.settingEntities).all().map((row) => row.name)).toEqual(['旧设定人物'])
      if (lastIndex >= 5) expect(opened.handle.db.select().from(schema.materials).all().map((row) => row.title)).toEqual(['旧素材'])
      if (lastIndex >= 6) {
        const providers = listAiProviders(opened.handle.db, cipher)
        expect(providers).toHaveLength(1)
        expect(providers[0]).toMatchObject({ name: '旧 AI 配置', hasKey: true })
        expect(JSON.stringify(providers)).not.toContain('old-secret-key')
        const raw = opened.handle.db.select().from(schema.aiProviders).get()!
        expect(cipher.decryptString(raw.apiKeyCiphertext!)).toBe('old-secret-key')
      }
      expect(opened.handle.db.select().from(schema.settings).all().filter((row) => row.key.includes('onboarding'))).toHaveLength(0)
    } finally {
      opened.handle.close()
    }
    // Reopening a fully upgraded v1.0 database is idempotent and creates no second pre-migration backup.
    const again = await openStartupDatabase({ userDataDir: dir, migrationsFolder: resolve(process.cwd(), 'drizzle'), appVersion: '1.0.0', nowMs: Date.now() + 100 })
    expect(again.ok).toBe(true)
    if (again.ok) again.handle.close()
    expect((await listBackups(getBackupsDir(dir))).filter((backup) => backup.kind === 'pre_migration')).toHaveLength(lastIndex < 6 ? 1 : 0)
  })
})
