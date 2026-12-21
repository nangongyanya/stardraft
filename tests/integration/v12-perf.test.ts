import { randomUUID } from 'node:crypto'
import { performance } from 'node:perf_hooks'
import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import * as schema from '../../src/main/db/schema'
import { createWork } from '../../src/main/services/works'
import { buildCreationContext } from '../../src/main/services/creationContext'
import { createTestDatabase } from './helpers'

const CHAPTER_COUNT = 500
const ENTRY_COUNT = 2000
const TEXT_LENGTH = 2000

describe.skipIf(process.env.STARDRAFT_PERF !== '1')('v1.2 creation performance baseline (STARDRAFT_PERF=1)', () => {
  it('compiles required context at 1M chars/500 chapters/2000 story entries within the tech threshold', () => {
    const testDb = createTestDatabase()
    try {
      const t = Date.now()
      const tree = createWork(testDb.db, { title: '章节共创性能基准', genre: null, synopsis: '', targetWords: null }, t)
      const workId = tree.work.id
      const volumeId = tree.volumes[0]!.id
      const chapterIds: string[] = [tree.activeChapterId!]
      const fill = (index: number): string => `第${index}章雨夜钟楼，灯影在门后摇晃。`.padEnd(TEXT_LENGTH, '字')
      testDb.db.update(schema.chapters).set({
        contentJson: JSON.stringify({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: fill(0) }] }] }), wordCount: TEXT_LENGTH,
      }).where(eq(schema.chapters.id, chapterIds[0]!)).run()
      testDb.db.transaction((tx) => {
        for (let index = 1; index < CHAPTER_COUNT; index += 1) {
          const id = randomUUID()
          chapterIds.push(id)
          tx.insert(schema.chapters).values({
            id, volumeId, title: `第${index + 1}章`, contentJson: JSON.stringify({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: fill(index) }] }] }),
            wordCount: TEXT_LENGTH, sortOrder: index, createdAt: t + index, updatedAt: t + index,
          }).run()
        }
      })
      const chapterId = chapterIds[chapterIds.length - 1]!
      const planId = randomUUID()
      testDb.db.insert(schema.creationChapterPlans).values({
        id: planId, workId, chapterId, goal: '性能基准章节目标', pov: '第三人称', timeLabel: '雨夜', place: '钟楼', entryState: '进入',
        targetWords: 2000, mustHappenJson: '[]', mustNotHappenJson: '[]', threadsJson: '[]', endHook: '灯灭之后？',
        status: 'locked', version: 1, createdAt: t, updatedAt: t, lockedAt: t,
      }).run()
      testDb.db.insert(schema.creationScenes).values({
        id: randomUUID(), chapterPlanId: planId, workId, chapterId, title: '推门', goal: '进入钟楼', obstacle: '', turn: '', result: '', targetWords: 2000,
        entityIdsJson: '[]', threadsJson: '[]', sortOrder: 0, createdAt: t, updatedAt: t,
      }).run()
      testDb.db.transaction((tx) => {
        for (let index = 0; index < ENTRY_COUNT; index += 1) {
          tx.insert(schema.storyEntries).values({
            id: randomUUID(), workId, kind: 'fact', subjectEntityId: null, predicateKey: 'custom:perf', valueText: `值${index % 97}`,
            payloadJson: '{}', statement: `性能基准事实${index}：已确认且带原文依据。`, scopeFromChapterId: chapterId, scopeToChapterId: null,
            storyTimeText: '', status: 'confirmed', origin: 'manual', notes: '', version: 1, createdAt: t + index, updatedAt: t + index, confirmedAt: t + index,
          }).run()
        }
      })
      // Warm query/statement caches before the recorded measurement.
      const warm = buildCreationContext(testDb.db, { workId, chapterId, budgetChars: 50000 })
      expect(warm.blockers).toEqual([])
      expect(warm.overBudget).toEqual([])
      const start = performance.now()
      const result = buildCreationContext(testDb.db, { workId, chapterId, budgetChars: 50000 })
      const ms = Math.round((performance.now() - start) * 10) / 10
      console.log(`[v12-perf] creation.context.build (2000 required sources, 1M chars/500 chapters): ${ms}ms`)
      expect(result.sources.filter((source) => source.group === 'canon')).toHaveLength(ENTRY_COUNT)
      expect(result.fingerprint).toBe(warm.fingerprint)
      expect(ms).toBeLessThanOrEqual(300)
    } finally { testDb.close() }
  })
})
