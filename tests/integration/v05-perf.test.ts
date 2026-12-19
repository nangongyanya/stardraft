import { randomUUID } from 'node:crypto'
import { performance } from 'node:perf_hooks'
import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { addDays } from '@core/writing-stats'
import { WORK_TEMPLATES, getWorkTemplate } from '@core/work-templates'
import { generateNames } from '@core/name-generator'
import * as schema from '../../src/main/db/schema'
import { createWork, createWorkFromTemplate } from '../../src/main/services/works'
import { listMaterials } from '../../src/main/services/materials'
import { getWritingStats } from '../../src/main/services/writingStats'
import { ensureDailyGoalHistoryInitialized } from '../../src/main/services/settings'
import { getPreflightCheck, startPreflightCheck } from '../../src/main/services/preflight'
import { createTestDatabase } from './helpers'

const input = { title: 'v0.5 性能基准', genre: null, synopsis: '', targetWords: null }

function round(value: number): number {
  return Math.round(value * 10) / 10
}

describe.skipIf(process.env.STARDRAFT_PERF !== '1')('v0.5 performance baseline (STARDRAFT_PERF=1)', () => {
  it('filters 1,000 materials with 5,000-character bodies within 300ms', () => {
    const testDb = createTestDatabase()
    try {
      const now = Date.now()
      testDb.db.transaction((tx) => {
        for (let index = 0; index < 1000; index += 1) {
          const id = randomUUID()
          tx.insert(schema.materials).values({
            id,
            title: `素材${index}`,
            body: `关键字${index} ` + '风从山间吹过。'.repeat(550).slice(0, 5000),
            source: index % 2 === 0 ? '基准' : '',
            createdAt: now + index,
            updatedAt: now + index,
          }).run()
          tx.insert(schema.materialTags).values({ materialId: id, tag: index % 3 === 0 ? '描写' : '灵感', sortOrder: 0 }).run()
        }
      })
      const start = performance.now()
      const keyword = listMaterials(testDb.db, { query: '关键字999', tag: null })
      const keywordMs = performance.now() - start
      const tagStart = performance.now()
      const tagged = listMaterials(testDb.db, { query: '', tag: '描写' })
      const tagMs = performance.now() - tagStart
      console.log(JSON.stringify({ benchmark: 'v0.5 materials 1000x5000', keywordMs: round(keywordMs), tagMs: round(tagMs), counts: { keyword: keyword.total, tag: tagged.total } }))
      expect(keyword.items.map((item) => item.title)).toEqual(['素材999'])
      expect(tagged.total).toBe(334)
      expect(keywordMs).toBeLessThan(300)
      expect(tagMs).toBeLessThan(300)
    } finally {
      testDb.close()
    }
  })

  it('generates all name option combinations in batches and reads all templates within targets', () => {
    const start = performance.now()
    let maxBatchMs = 0
    for (const gender of ['any', 'male', 'female'] as const) {
      for (const style of ['any', 'ancient', 'modern'] as const) {
        for (let batch = 0; batch < 20; batch += 1) {
          const batchStart = performance.now()
          expect(generateNames({ gender, style, count: 10 })).toHaveLength(10)
          maxBatchMs = Math.max(maxBatchMs, performance.now() - batchStart)
        }
      }
    }
    const generationMs = performance.now() - start
    const previewStart = performance.now()
    for (let index = 0; index < 100; index += 1) {
      for (const template of WORK_TEMPLATES) expect(getWorkTemplate(template.id)).toBe(template)
    }
    const previewMs = (performance.now() - previewStart) / 100
    const testDb = createTestDatabase()
    try {
      const creationMs: Record<string, number> = {}
      for (const template of WORK_TEMPLATES) {
        const createStart = performance.now()
        const tree = createWorkFromTemplate(testDb.db, input, template.id, Date.now())
        creationMs[template.id] = round(performance.now() - createStart)
        expect(tree.volumes.flatMap((volume) => volume.chapters)).toHaveLength(6)
      }
      console.log(JSON.stringify({ benchmark: 'v0.5 names+templates', generation180BatchesMs: round(generationMs), maxNameBatchMs: round(maxBatchMs), templatePreviewAvgMs: round(previewMs), creationMs }))
      expect(maxBatchMs).toBeLessThan(200)
      expect(previewMs).toBeLessThan(300)
      for (const value of Object.values(creationMs)) expect(value).toBeLessThan(1000)
    } finally {
      testDb.close()
    }
  })

  it('loads three years of statistics within 300ms', () => {
    const testDb = createTestDatabase()
    try {
      const firstDay = '2024-01-01'
      const today = '2026-12-19'
      const nowMs = new Date(2026, 11, 19, 12).getTime()
      ensureDailyGoalHistoryInitialized(testDb.db, new Date(2024, 0, 1, 12).getTime())
      testDb.db.transaction((tx) => {
        let day = firstDay
        let index = 0
        while (day <= today) {
          tx.insert(schema.dailyStats).values({ day, wordsDelta: 500 + (index % 11) * 30 - (index % 17 === 0 ? 1200 : 0), updatedAt: nowMs }).run()
          if (index > 0 && index % 30 === 0) {
            tx.insert(schema.dailyGoalHistory).values({ day, goal: index % 60 === 0 ? 1000 : 800, updatedAt: nowMs }).run()
          }
          day = addDays(day, 1)
          index += 1
        }
      })
      const measure = (anchorDay: string | null): number => {
        const start = performance.now()
        const view = getWritingStats(testDb.db, anchorDay, nowMs)
        const elapsed = performance.now() - start
        expect(view.calendar.days.length).toBeGreaterThanOrEqual(28)
        return elapsed
      }
      const todayMs = measure(null)
      const pastMs = measure('2025-06-15')
      const monthMs = measure('2024-02-29')
      console.log(JSON.stringify({ benchmark: 'v0.5 stats three years', todayMs: round(todayMs), pastMs: round(pastMs), leapMonthMs: round(monthMs) }))
      expect(todayMs).toBeLessThan(300)
      expect(pastMs).toBeLessThan(300)
      expect(monthMs).toBeLessThan(300)
    } finally {
      testDb.close()
    }
  })

  it('checks 1,000,000 characters / 500 chapters with a 10,000-term custom lexicon, yielding to timers', async () => {
    const testDb = createTestDatabase()
    try {
      const now = Date.now()
      const tree = createWork(testDb.db, input, now)
      const volumeId = tree.volumes[0]!.id
      const firstChapterId = tree.activeChapterId!
      const phrase = '山间的风吹过树梢，远方的灯火静静亮着。'
      const text = phrase.repeat(Math.ceil(2000 / phrase.length)).slice(0, 2000)
      const contentJson = JSON.stringify({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })
      testDb.db.transaction((tx) => {
        tx.update(schema.chapters).set({ contentJson, wordCount: 2000, title: '基准章节0' }).where(eq(schema.chapters.id, firstChapterId)).run()
        for (let index = 1; index < 500; index += 1) {
          tx.insert(schema.chapters).values({ id: randomUUID(), volumeId, title: `基准章节${index}`, contentJson, wordCount: 2000, sortOrder: index, createdAt: now, updatedAt: now }).run()
        }
        for (let index = 0; index < 10000; index += 1) {
          const term = `性能自定语${String(index).padStart(5, '0')}甲`
          tx.insert(schema.customSensitiveTerms).values({ termKey: term.toLowerCase(), term, createdAt: now + index }).run()
        }
      })
      let lastTick = performance.now()
      let maxLagMs = 0
      const heartbeat = setInterval(() => {
        const tick = performance.now()
        maxLagMs = Math.max(maxLagMs, tick - lastTick - 5)
        lastTick = tick
      }, 5)
      const start = performance.now()
      const started = startPreflightCheck(testDb.db, tree.work.id, now)
      let scannedSnapshots = 0
      let latest = getPreflightCheck(started.jobId)
      while (latest.status === 'running') {
        scannedSnapshots = Math.max(scannedSnapshots, latest.scanned)
        await new Promise<void>((resolve) => setImmediate(resolve))
        latest = getPreflightCheck(started.jobId)
      }
      const elapsedMs = performance.now() - start
      clearInterval(heartbeat)
      console.log(JSON.stringify({ benchmark: 'v0.5 preflight 1M chars / 500 chapters / 10000 terms', elapsedMs: round(elapsedMs), maxEventLoopLagMs: round(maxLagMs), scannedSnapshots, state: latest.status }))
      expect(latest.status).toBe('completed')
      if (latest.status === 'completed') {
        expect(latest.report.totalChapters).toBe(500)
        expect(latest.report.issues).toHaveLength(0)
      }
      expect(scannedSnapshots).toBeGreaterThan(0)
      expect(elapsedMs).toBeLessThan(3000)
      expect(maxLagMs).toBeLessThan(150)
    } finally {
      testDb.close()
    }
  }, 30_000)
})
