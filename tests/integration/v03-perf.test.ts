import { randomUUID } from 'node:crypto'
import { performance } from 'node:perf_hooks'
import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import type { PmDoc } from '@shared/types'
import * as schema from '../../src/main/db/schema'
import { saveWorkOutline } from '../../src/main/services/outlines'
import { SearchIndexService } from '../../src/main/services/search'
import { createWork } from '../../src/main/services/works'
import { createTestDatabase } from './helpers'

function makeDoc(totalLength: number, withTerms: boolean): PmDoc {
  const unit = withTerms
    ? '星尘之光落在长夜尽头，星尘洒满旧城的屋檐。'
    : '长夜尽头仍有灯火，归人沿着旧城的石板路慢慢走过。'
  const paragraphs: string[] = []
  let used = 0
  while (used < totalLength) {
    const take = Math.min(unit.length, totalLength - used)
    paragraphs.push(unit.slice(0, take))
    used += take
  }
  return {
    type: 'doc',
    content: paragraphs.map((text) => ({ type: 'paragraph', content: [{ type: 'text', text }] })),
  }
}

describe.skipIf(process.env.STARDRAFT_PERF !== '1')('v0.3 performance baseline (STARDRAFT_PERF=1)', () => {
  it('queries a 1M-character / 500-chapter work with a first screen under one second', async () => {
    const testDb = createTestDatabase()
    try {
      const t = Date.now()
      const tree = createWork(testDb.db, { title: '百万人之书', genre: null, synopsis: '', targetWords: null }, t)
      const volumeId = tree.volumes[0]!.id
      const firstId = tree.volumes[0]!.chapters[0]!.id
      const chapterCount = 500
      const largeLength = 50_000
      const remainingLength = 1_000_000 - largeLength
      const normalLength = Math.floor(remainingLength / (chapterCount - 1))
      let totalChars = 0
      testDb.db.transaction((tx) => {
        for (let index = 0; index < chapterCount; index += 1) {
          const length = index === 0 ? largeLength : normalLength + (index === 1 ? remainingLength % (chapterCount - 1) : 0)
          totalChars += length
          const chapterId = index === 0 ? firstId : randomUUID()
          const content = makeDoc(length, true)
          const contentJson = JSON.stringify(content)
          if (index === 0) {
            tx.update(schema.chapters)
              .set({ title: '第一章 星尘', contentJson, wordCount: length })
              .where(eq(schema.chapters.id, chapterId))
              .run()
          } else {
            tx.insert(schema.chapters)
              .values({ id: chapterId, volumeId, title: `第${index + 1}章 长夜`, contentJson, wordCount: length, sortOrder: index, createdAt: t, updatedAt: t })
              .run()
          }
        }
      })
      saveWorkOutline(testDb.db, tree.work.id, '百万人之书：星尘之光的去向', t)
      expect(totalChars).toBeGreaterThanOrEqual(1_000_000)
      expect(testDb.db.select().from(schema.chapters).all()).toHaveLength(500)

      const index = new SearchIndexService(testDb.db, testDb.handle.sqlite)
      const buildStart = performance.now()
      index.start()
      await index.whenIdle()
      const buildMs = performance.now() - buildStart
      expect(index.getPhase().phase).toBe('ready')

      const measure = async (query: string) => {
        const start = performance.now()
        const result = await index.query({ query, workId: tree.work.id, limit: 50 })
        const elapsed = performance.now() - start
        expect(result.phase).toBe('ready')
        if (result.phase === 'ready') expect(result.hits.length).toBeGreaterThan(0)
        return elapsed
      }
      // Warm up once with the query path under test, then record representative measurements.
      await measure('星尘之光')
      const ftsSamples: number[] = []
      const fallbackSamples: number[] = []
      for (let i = 0; i < 5; i += 1) {
        ftsSamples.push(await measure('星尘之光'))
        fallbackSamples.push(await measure('星尘'))
      }
      const ftsMax = Math.max(...ftsSamples)
      const fallbackMax = Math.max(...fallbackSamples)
      console.log(
        JSON.stringify({
          benchmark: 'v0.3 1M chars / 500 chapters / 50k max chapter',
          chars: totalChars,
          buildMs: Math.round(buildMs),
          ftsSamplesMs: ftsSamples.map((value) => Math.round(value)),
          fallbackSamplesMs: fallbackSamples.map((value) => Math.round(value)),
        }),
      )
      expect(ftsMax).toBeLessThan(1000)
      expect(fallbackMax).toBeLessThan(1000)
      index.dispose()
    } finally {
      testDb.close()
    }
  }, 180_000)
})
