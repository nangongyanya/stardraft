import Database from 'better-sqlite3'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { readMigrationFiles } from 'drizzle-orm/migrator'
import { afterEach, describe, expect, it } from 'vitest'
import * as schema from '../../src/main/db/schema'
import { openDatabase } from '../../src/main/db/client'
import { createTestDatabase } from './helpers'

const tempDirs: string[] = []
afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true, maxRetries: 3 })
})

const migrationsFolder = resolve(process.cwd(), 'drizzle')
const NOW = new Date(2026, 11, 26, 10).getTime()

/**
 * 造一个停在 0013 的旧库：writing_sessions 还没有 ai_chars 列，且已有若干行会话数据。
 * 0014 会重建 writing_sessions，必须验证数据不丢、新列为 0。
 */
function createV160Database(dir: string): string {
  const file = join(dir, 'library.db')
  const journal = JSON.parse(readFileSync(join(migrationsFolder, 'meta', '_journal.json'), 'utf8')) as {
    entries: Array<{ tag: string }>
  }
  const migrations = readMigrationFiles({ migrationsFolder })
  const sqlite = new Database(file)
  sqlite.pragma('journal_mode = WAL')
  // 0..13 共 14 个迁移 = 到 0013 为止。
  for (let index = 0; index <= 13; index += 1) {
    const sql = readFileSync(resolve(migrationsFolder, `${journal.entries[index]!.tag}.sql`), 'utf8').replaceAll(
      '--> statement-breakpoint',
      '',
    )
    sqlite.exec(sql)
  }
  sqlite.exec(
    'CREATE TABLE IF NOT EXISTS __drizzle_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, hash text NOT NULL, created_at numeric)',
  )
  for (const migration of migrations.slice(0, 14)) {
    sqlite
      .prepare('INSERT INTO __drizzle_migrations (hash, created_at) VALUES (?, ?)')
      .run(migration.hash, migration.folderMillis)
  }

  sqlite
    .prepare('INSERT INTO works (id,title,genre,synopsis,target_words,created_at,updated_at) VALUES (?,?,?,?,?,?,?)')
    .run('old-work', '旧版作品', null, '', null, NOW, NOW)
  sqlite
    .prepare('INSERT INTO volumes (id,work_id,title,sort_order,created_at,updated_at) VALUES (?,?,?,?,?,?)')
    .run('old-volume', 'old-work', '第一卷', 0, NOW, NOW)
  const content = JSON.stringify({
    type: 'doc',
    content: [{ type: 'paragraph', content: [{ type: 'text', text: '旧版正文' }] }],
  })
  sqlite
    .prepare(
      'INSERT INTO chapters (id,volume_id,title,content_json,word_count,sort_order,created_at,updated_at,outline,status) VALUES (?,?,?,?,?,?,?,?,?,?)',
    )
    .run('old-chapter', 'old-volume', '第一章', content, 4, 0, NOW, NOW, '', 'draft')
  sqlite
    .prepare(
      'INSERT INTO writing_sessions (id,hud_session_id,work_id,chapter_id,day,started_at,ended_at,effective_seconds,net_chars,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
    )
    .run('old-session', 'old-hud', 'old-work', 'old-chapter', '2026-12-25', NOW - 600_000, NOW, 600, 320, NOW)
  sqlite.close()
  return file
}

function columnsOf(sqlite: Database.Database, table: string): string[] {
  return (sqlite.pragma(`table_info(${table})`) as Array<{ name: string }>).map((row) => row.name)
}

describe('v2.0 数据层：0014 迁移', () => {
  it('从 0013 升级后既有写作会话保留，ai_chars 为 0，四张新表与候选稿新列就位', () => {
    const dir = mkdtempSync(join(tmpdir(), 'stardraft-v20-schema-'))
    tempDirs.push(dir)
    const file = createV160Database(dir)

    const handle = openDatabase({ filePath: file, migrationsFolder })
    try {
      const sessions = handle.db.select().from(schema.writingSessions).all()
      expect(sessions).toHaveLength(1)
      expect(sessions[0]!.id).toBe('old-session')
      expect(sessions[0]!.netChars).toBe(320)
      expect(sessions[0]!.effectiveSeconds).toBe(600)
      expect(sessions[0]!.aiChars).toBe(0)

      for (const table of ['agent_sessions', 'agent_messages', 'agent_runs', 'agent_steps']) {
        expect(columnsOf(handle.sqlite, table).length).toBeGreaterThan(0)
      }
      expect(columnsOf(handle.sqlite, 'creation_candidates')).toContain('agent_run_id')
      // 重建 writing_sessions 之后索引与外键都要在。
      const indexes = (handle.sqlite.pragma('index_list(writing_sessions)') as Array<{ name: string }>).map(
        (row) => row.name,
      )
      expect(indexes).toEqual(
        expect.arrayContaining(['idx_writing_sessions_day', 'idx_writing_sessions_work_day', 'idx_writing_sessions_hud']),
      )
      expect(handle.sqlite.pragma('foreign_keys', { simple: true })).toBe(1)

      // 外键仍生效：删作品级联清会话。
      handle.db.delete(schema.works).run()
      expect(handle.db.select().from(schema.writingSessions).all()).toHaveLength(0)
    } finally {
      handle.close()
    }
  })

  it('新表可写入，状态与会话约束按 CHECK 拒绝非法值', () => {
    const db = createTestDatabase()
    try {
      db.db
        .insert(schema.works)
        .values({
          id: 'w1',
          title: '书',
          genre: null,
          synopsis: '',
          targetWords: null,
          createdAt: NOW,
          updatedAt: NOW,
        })
        .run()
      db.db
        .insert(schema.agentSessions)
        .values({
          id: 's1',
          workId: 'w1',
          title: '建一部书',
          status: 'active',
          messageCount: 0,
          createdAt: NOW,
          updatedAt: NOW,
          lastMessageAt: NOW,
        })
        .run()
      db.db
        .insert(schema.agentMessages)
        .values({ id: 'm1', sessionId: 's1', seq: 0, role: 'user', content: '帮我建一部书', runId: null, degraded: 0, createdAt: NOW })
        .run()
      db.db
        .insert(schema.agentRuns)
        .values({
          id: 'r1',
          sessionId: 's1',
          workId: 'w1',
          intent: 'build_work',
          planJson: '{"reply":"好的","steps":[]}',
          status: 'pending',
          risk: 'mid',
          totalSteps: 2,
          doneSteps: 0,
          tokensIn: 0,
          tokensOut: 0,
          tokensEstimated: 0,
          errorCode: null,
          createdAt: NOW,
          startedAt: null,
          endedAt: null,
        })
        .run()
      db.db
        .insert(schema.agentSteps)
        .values({
          id: 'st1',
          runId: 'r1',
          seq: 0,
          tool: 'work.create',
          argsJson: '{"title":"书"}',
          level: 'write',
          status: 'pending',
          impactJson: null,
          beforeJson: null,
          resultJson: null,
          errorCode: null,
          errorMessage: null,
          tokens: 0,
          attempt: 1,
          startedAt: null,
          endedAt: null,
        })
        .run()

      expect(db.db.select().from(schema.agentSteps).all()).toHaveLength(1)
      // 非法状态、非法风险、非法 intent 都必须被 CHECK 拒掉。
      expect(() =>
        db.db.insert(schema.agentRuns).values({
          id: 'r2',
          sessionId: 's1',
          workId: 'w1',
          intent: 'build_work',
          planJson: '{}',
          status: 'bogus',
          risk: 'mid',
          totalSteps: 0,
          doneSteps: 0,
          tokensIn: 0,
          tokensOut: 0,
          tokensEstimated: 0,
          errorCode: null,
          createdAt: NOW,
          startedAt: null,
          endedAt: null,
        }).run(),
      ).toThrow()
      expect(() =>
        db.db.insert(schema.agentSteps).values({
          id: 'st2',
          runId: 'r1',
          seq: 1,
          tool: 'work.create',
          argsJson: 'not json',
          level: 'write',
          status: 'pending',
          impactJson: null,
          beforeJson: null,
          resultJson: null,
          errorCode: null,
          errorMessage: null,
          tokens: 0,
          attempt: 1,
          startedAt: null,
          endedAt: null,
        }).run(),
      ).toThrow()
    } finally {
      db.close()
    }
  })

  it('ai_chars 不能为负，也不能超过 net_chars', () => {
    const db = createTestDatabase()
    try {
      db.db
        .insert(schema.works)
        .values({
          id: 'w1',
          title: '书',
          genre: null,
          synopsis: '',
          targetWords: null,
          createdAt: NOW,
          updatedAt: NOW,
        })
        .run()
      const base = {
        hudSessionId: 'hud',
        workId: 'w1',
        chapterId: null,
        day: '2026-12-26',
        startedAt: NOW,
        endedAt: null,
        effectiveSeconds: 60,
        updatedAt: NOW,
      }
      expect(() =>
        db.db.insert(schema.writingSessions).values({ ...base, id: 'a', netChars: 10, aiChars: 11 }).run(),
      ).toThrow()
      expect(() =>
        db.db.insert(schema.writingSessions).values({ ...base, id: 'b', netChars: 10, aiChars: -1 }).run(),
      ).toThrow()
      db.db.insert(schema.writingSessions).values({ ...base, id: 'c', netChars: 10, aiChars: 10 }).run()
      expect(db.db.select().from(schema.writingSessions).all()[0]!.aiChars).toBe(10)
    } finally {
      db.close()
    }
  })
})
