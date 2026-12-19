import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { eq } from 'drizzle-orm'
import { workInputSchema } from '@shared/schemas'
import type { PmDoc } from '@shared/types'
import * as schema from '../../src/main/db/schema'
import { createWork, createWorkFromTemplate } from '../../src/main/services/works'
import { createChapter, saveDraft, renameChapter } from '../../src/main/services/chapters'
import { addDailyWordsDelta } from '../../src/main/services/stats'
import {
  ensureDailyGoalHistoryInitialized,
  getDailyGoalHistoryStartDay,
  getSettings,
  setDailyGoal,
} from '../../src/main/services/settings'
import { getWritingStats } from '../../src/main/services/writingStats'
import {
  createMaterial,
  deleteMaterial,
  getMaterial,
  listMaterials,
  updateMaterial,
} from '../../src/main/services/materials'
import {
  addCustomTerm,
  cancelPreflightCheck,
  getPreflightCheck,
  importCustomTermsFromFile,
  listCustomTerms,
  removeCustomTerm,
  startPreflightCheck,
} from '../../src/main/services/preflight'
import { createTestDatabase, localTime, type TestDatabase } from './helpers'

const input = workInputSchema.parse({ title: '工具测试', genre: null, synopsis: '', targetWords: null })
let testDb: TestDatabase
beforeEach(() => { testDb = createTestDatabase() })
afterEach(() => { testDb.close() })

describe('v0.5 materials service', () => {
  it('creates, filters, updates and deletes global materials without touching stats', () => {
    const a = createMaterial(testDb.db, { title: '灵感一', body: '月下有人\n白衣渡河', tags: ['描写', '月'], source: '笔记' }, 100)
    expect(a.title).toBe('灵感一')
    expect(a.tags).toEqual(['描写', '月'])
    const b = createMaterial(testDb.db, { title: 'Modern Hook', body: 'A clever opening', tags: ['金句'], source: 'self' }, 200)
    expect(listMaterials(testDb.db, { query: 'modern' }).items.map((i) => i.id)).toEqual([b.id])
    expect(listMaterials(testDb.db, { tag: '月' }).items.map((i) => i.id)).toEqual([a.id])
    expect(listMaterials(testDb.db, { query: '渡河', tag: '描写' }).total).toBe(1)
    const updated = updateMaterial(testDb.db, a.id, { title: '灵感二', body: '新的正文', tags: ['新'], source: '' }, 300)
    expect(updated).toMatchObject({ title: '灵感二', createdAt: 100, updatedAt: 300, tags: ['新'] })
    expect(getMaterial(testDb.db, a.id).body).toBe('新的正文')
    deleteMaterial(testDb.db, a.id)
    expect(listMaterials(testDb.db).items.map((i) => i.id)).toEqual([b.id])
    expect(testDb.db.select().from(schema.dailyStats).all()).toHaveLength(0)
  })
})

describe('v0.5 daily goals and writing stats', () => {
  it('keeps per-day goal history and computes overview, streak, averages and attainment', () => {
    const d19 = localTime(2026, 11, 19, 10)
    const d20 = localTime(2026, 11, 20, 10)
    const d21 = localTime(2026, 11, 21, 10)
    setDailyGoal(testDb.db, 500, d19)
    expect(getDailyGoalHistoryStartDay(testDb.db)).toBe('2026-12-19')
    expect(testDb.db.select().from(schema.dailyGoalHistory).all()).toHaveLength(1)
    addDailyWordsDelta(testDb.db, 600, d19)
    addDailyWordsDelta(testDb.db, 300, d20)
    addDailyWordsDelta(testDb.db, -100, d20)
    setDailyGoal(testDb.db, 1000, d20)
    addDailyWordsDelta(testDb.db, 250, d21)
    expect(getSettings(testDb.db).dailyGoal).toBe(1000)
    const history = testDb.db.select().from(schema.dailyGoalHistory).orderBy(schema.dailyGoalHistory.day).all()
    expect(history.map((r) => [r.day, r.goal])).toEqual([['2026-12-19', 500], ['2026-12-20', 1000]])
    const view = getWritingStats(testDb.db, '2026-12-19', d21)
    expect(view.today).toBe('2026-12-21')
    expect(view.overview).toMatchObject({ todayDelta: 250, currentWeekNet: 250, currentMonthNet: 1050, streakDays: 3 })
    expect(view.calendar.days.find((d) => d.day === '2026-12-19')).toMatchObject({ delta: 600, goalStatus: 'set', goal: 500, achieved: true })
    expect(view.selected.week.goalDays).toBe(2)
    expect(view.selected.week.achievedDays).toBe(1)
    expect(view.selected.day.goal).toBe(500)
    setDailyGoal(testDb.db, null, localTime(2026, 11, 22, 10))
    expect(testDb.db.select().from(schema.dailyGoalHistory).orderBy(schema.dailyGoalHistory.day).all()[0]?.goal).toBe(500)
    expect(getWritingStats(testDb.db, null, localTime(2026, 11, 22, 10)).selected.day.goalStatus).toBe('unset')
  })

  it('leaves dates before migration unrecorded and ensure is idempotent', () => {
    const d19 = localTime(2026, 11, 19, 8)
    const day = ensureDailyGoalHistoryInitialized(testDb.db, d19)
    expect(day).toBe('2026-12-19')
    expect(ensureDailyGoalHistoryInitialized(testDb.db, d19 + 86_400_000)).toBe('2026-12-19')
    expect(testDb.db.select().from(schema.dailyGoalHistory).all()).toHaveLength(1)
    const view = getWritingStats(testDb.db, '2026-12-18', d19)
    expect(view.selected.day.goalStatus).toBe('unrecorded')
  })
})

describe('v0.5 preflight and custom lexicon', () => {
  async function waitFor(jobId: string) {
    for (let i = 0; i < 100; i += 1) {
      const state = getPreflightCheck(jobId)
      if (state.status !== 'running') return state
      await new Promise((resolve) => setTimeout(resolve, 5))
    }
    throw new Error('check timeout')
  }
  it('finds literal hits and format issues, and keeps check read-only', async () => {
    const tree = createWork(testDb.db, input, localTime(2026, 11, 19, 9))
    const volumeId = tree.volumes[0]!.id
    const first = tree.volumes[0]!.chapters[0]!.id
    renameChapter(testDb.db, first, '同名章节', 10)
    const doc: PmDoc = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: '这里有诈骗引流和你好,世界。。' }] }] }
    saveDraft(testDb.db, { chapterId: first, title: '同名章节', content: doc }, localTime(2026, 11, 19, 10))
    const created = createChapter(testDb.db, volumeId, 11)
    const second = created.activeChapterId!
    renameChapter(testDb.db, second, '同名章节', 12)
    const before = testDb.db.select().from(schema.chapters).orderBy(schema.chapters.id).all()
    const started = startPreflightCheck(testDb.db, tree.work.id, 500)
    const result = await waitFor(started.jobId)
    expect(result.status).toBe('completed')
    if (result.status !== 'completed') return
    expect(result.report.counts).toEqual({ sensitive: 1, emptyChapter: 1, duplicateTitle: 2, punctuation: 2 })
    const sensitive = result.report.issues.find((i) => i.type === 'sensitive')
    expect(sensitive && sensitive.type === 'sensitive' ? sensitive.term : '').toBe('诈骗引流')
    expect(sensitive && 'from' in sensitive ? sensitive.from : null).not.toBeNull()
    expect(testDb.db.select().from(schema.chapters).orderBy(schema.chapters.id).all()).toEqual(before)
  })

  it('adds, imports and removes lexicon terms with duplicate handling', async () => {
    expect(addCustomTerm(testDb.db, '测试词', 1)).toMatchObject({ outcome: 'added' })
    expect(addCustomTerm(testDb.db, '  测试词 ', 2)).toMatchObject({ outcome: 'duplicate' })
    expect(addCustomTerm(testDb.db, 'ABC', 3)).toMatchObject({ outcome: 'added' })
    expect(addCustomTerm(testDb.db, 'abc', 4)).toMatchObject({ outcome: 'duplicate' })
    expect(listCustomTerms(testDb.db)).toHaveLength(2)
    const dir = mkdtempSync(join(tmpdir(), 'stardraft-lex-'))
    try {
      const file = join(dir, 'lex.txt')
      writeFileSync(file, '\uFEFF测试词\r\n新词\n新词\n' + '长'.repeat(33) + '\n\n', 'utf8')
      const imported = await importCustomTermsFromFile(testDb.db, file, 5)
      expect(imported).toMatchObject({ canceled: false, added: 1, duplicates: 2, skippedTooLong: 1 })
      expect(listCustomTerms(testDb.db).map((t) => t.term)).toContain('新词')
      const bad = join(dir, 'bad.txt')
      writeFileSync(bad, Buffer.from([0xff, 0xfe, 0xff]))
      await expect(importCustomTermsFromFile(testDb.db, bad, 6)).rejects.toThrow(/UTF-8/)
      expect(listCustomTerms(testDb.db)).toHaveLength(3)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
    expect(removeCustomTerm(testDb.db, '测试词')).toEqual({ removed: true })
    expect(listCustomTerms(testDb.db)).toHaveLength(2)
  })

  it('yields between chapters so progress is observable and cancel stops further scanning', async () => {
    const tree = createWork(testDb.db, input, localTime(2026, 11, 19, 9))
    const volumeId = tree.volumes[0]!.id
    for (let index = 0; index < 20; index += 1) createChapter(testDb.db, volumeId, 20 + index)
    const started = startPreflightCheck(testDb.db, tree.work.id, 1000)
    expect(started.totalChapters).toBe(21)
    expect(getPreflightCheck(started.jobId)).toMatchObject({ status: 'running', scanned: 0 })
    await new Promise<void>((resolve) => setImmediate(resolve))
    const progressed = getPreflightCheck(started.jobId)
    expect(progressed.status).toBe('running')
    expect(progressed.scanned).toBeGreaterThan(0)
    expect(progressed.scanned).toBeLessThan(started.totalChapters)
    expect(cancelPreflightCheck(started.jobId)).toEqual({ cancelled: true })
    expect(getPreflightCheck(started.jobId).status).toBe('cancelled')
    await new Promise((resolve) => setTimeout(resolve, 30))
    expect(getPreflightCheck(started.jobId).status).toBe('cancelled')
    expect(cancelPreflightCheck(started.jobId)).toEqual({ cancelled: false })
  })
})

describe('v0.5 work templates', () => {
  it('creates an editable skeleton atomically without word stats or relationships', () => {
    const tree = createWorkFromTemplate(testDb.db, input, 'western-fantasy', localTime(2026, 11, 19, 9))
    expect(tree.volumes).toHaveLength(2)
    expect(tree.volumes.every((v) => v.chapters.length === 3 && v.chapters.every((c) => c.wordCount === 0))).toBe(true)
    expect(tree.workOutline.length).toBeGreaterThan(20)
    expect(tree.activeChapterId).toBe(tree.volumes[0]!.chapters[0]!.id)
    const entities = testDb.db.select().from(schema.settingEntities).where(eq(schema.settingEntities.workId, tree.work.id)).all()
    expect(entities).toHaveLength(5)
    expect(new Set(entities.map((e) => e.type))).toEqual(new Set(['character', 'location', 'faction', 'item', 'world_rule']))
    expect(testDb.db.select().from(schema.dailyStats).all()).toHaveLength(0)
    expect(testDb.db.select().from(schema.characterRelationships).all()).toHaveLength(0)
    const plain = createWork(testDb.db, input, 100)
    expect(plain.volumes).toHaveLength(1)
    expect(plain.volumes[0]!.title).toBe('第一卷')
  })
})
