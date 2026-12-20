import { createHash, randomUUID } from 'node:crypto'
import { performance } from 'node:perf_hooks'
import { describe, expect, it } from 'vitest'
import { eq } from 'drizzle-orm'
import * as schema from '../../src/main/db/schema'
import { createWork } from '../../src/main/services/works'
import { getStoryOverview, listStoryEntries, listStoryReports, runLocalStoryAudit } from '../../src/main/services/story'
import { createTestDatabase } from './helpers'

const CHAPTER_COUNT = 500
const ENTITY_COUNT = 500
const ENTRY_COUNT = 2000
const THREAD_COUNT = 100
const TEXT_LENGTH = 2000
const digest = (value: string): string => createHash('sha256').update(value, 'utf8').digest('hex')

describe.skipIf(process.env.STARDRAFT_PERF !== '1')('v1.1 Story Bible performance baseline (STARDRAFT_PERF=1)', () => {
  it('overview/list/local rules/report staleness stay inside the recorded thresholds at 1M chars, 500 chapters, 500 entities and 2000 entries', () => {
    const testDb = createTestDatabase()
    try {
      const t = Date.now()
      const tree = createWork(testDb.db, { title: '故事圣经性能基准', genre: null, synopsis: '', targetWords: null }, t)
      const workId = tree.work.id
      const volumeId = tree.volumes[0]!.id
      const chapterIds: string[] = [tree.activeChapterId!]
      const chapterTexts: string[] = []
      const fill = (index: number): string => `第${index}章雪落无声，钟楼在夜里沉默。`.padEnd(TEXT_LENGTH, '字')
      chapterTexts.push(fill(0))
      testDb.db.update(schema.chapters).set({ contentJson: JSON.stringify({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: chapterTexts[0]! }] }] }), wordCount: TEXT_LENGTH }).where(eq(schema.chapters.id, chapterIds[0]!)).run()
      const entryIds: string[] = []
      testDb.db.transaction((tx) => {
        for (let index = 1; index < CHAPTER_COUNT; index += 1) {
          const id = randomUUID()
          chapterIds.push(id)
          const text = fill(index)
          chapterTexts.push(text)
          tx.insert(schema.chapters)
            .values({
              id, volumeId, title: `第${index + 1}章`, contentJson: JSON.stringify({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] }),
              wordCount: TEXT_LENGTH, sortOrder: index, createdAt: t + index, updatedAt: t + index,
            })
            .run()
        }
        for (let index = 0; index < ENTITY_COUNT; index += 1) {
          tx.insert(schema.settingEntities)
            .values({ id: randomUUID(), workId, type: index < 250 ? 'character' : 'location', name: `实体${index}`, summary: '摘要', details: '详细描述', createdAt: t + index, updatedAt: t + index })
            .run()
        }
        for (let index = 0; index < ENTRY_COUNT; index += 1) {
          const chapterIndex = index % CHAPTER_COUNT
          const chapterId = chapterIds[chapterIndex]!
          const quote = chapterTexts[chapterIndex]!.slice(0, 24)
          const entryId = randomUUID()
          entryIds.push(entryId)
          tx.insert(schema.storyEntries)
            .values({
              id: entryId, workId, kind: 'fact', subjectEntityId: null, predicateKey: 'custom:fact', valueText: `值${index % 97}`,
              payloadJson: '{}', statement: `性能基准事实${index}：已确认且带原文依据。`, scopeFromChapterId: chapterId, scopeToChapterId: null,
              storyTimeText: '', status: index % 10 === 0 ? 'locked' : 'confirmed', origin: 'manual', notes: '',
              version: 1, createdAt: t + index, updatedAt: t + index, confirmedAt: t + index,
            })
            .run()
          tx.insert(schema.storyEntryEvidence)
            .values({
              id: randomUUID(), entryId, chapterId, chapterTitleSnapshot: `第${chapterIndex + 1}章`, quoteText: quote,
              quoteStart: 0, quoteEnd: quote.length, quoteDigest: digest(quote), createdAt: t + index,
            })
            .run()
        }
        for (let index = 0; index < THREAD_COUNT; index += 1) {
          const threadId = randomUUID()
          tx.insert(schema.plotThreads)
            .values({ id: threadId, workId, name: `性能基准伏笔${index}`, type: 'foreshadowing', status: 'planted', notes: '', createdAt: t + index, updatedAt: t + index })
            .run()
          tx.insert(schema.storyCommitments)
            .values({ threadId, workId, trackingState: 'tracking', expectedToChapterId: chapterIds[CHAPTER_COUNT - 2]!, updatedAt: t + index })
            .run()
        }
      })

      const measure = <T>(name: string, fn: () => T): { result: T; ms: number } => {
        const start = performance.now()
        const result = fn()
        const ms = Math.round((performance.now() - start) * 10) / 10
        console.log(`[v11-perf] ${name}: ${ms}ms`)
        return { result, ms }
      }
      // Warm the connection/caches once before the recorded run (same data, same process).
      listStoryEntries(testDb.db, workId)
      getStoryOverview(testDb.db, workId)

      const overview = measure('overview', () => getStoryOverview(testDb.db, workId))
      expect(overview.result).toMatchObject({ totalChapters: CHAPTER_COUNT, confirmed: 1800, locked: 200, pending: 0 })
      expect(overview.ms).toBeLessThanOrEqual(250)

      const list = measure('entries.list (2000 rows + evidence)', () => listStoryEntries(testDb.db, workId))
      expect(list.result).toHaveLength(ENTRY_COUNT)
      expect(list.ms).toBeLessThanOrEqual(250)

      const audit = measure('local rules audit (continuity, all chapters)', () => runLocalStoryAudit(testDb.db, workId, null, t + 10_000, 'continuity-auditor'))
      expect(audit.result.findings).toHaveLength(0)
      expect(audit.ms).toBeLessThanOrEqual(1000)

      const threadAudit = measure('local rules audit (thread-auditor, all chapters)', () => runLocalStoryAudit(testDb.db, workId, null, t + 10_100, 'thread-auditor'))
      expect(threadAudit.result.findings.filter((finding) => finding.ruleId === 'thread-overdue/v1')).toHaveLength(THREAD_COUNT)
      expect(threadAudit.ms).toBeLessThanOrEqual(1000)

      const reports = measure('reports.list + stale/finding read', () => listStoryReports(testDb.db, workId))
      expect(reports.result).toHaveLength(2)
      expect(reports.ms).toBeLessThanOrEqual(200)
      expect(entryIds.length).toBe(ENTRY_COUNT)
    } finally {
      testDb.close()
    }
  })
})
