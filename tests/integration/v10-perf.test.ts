import { randomUUID } from 'node:crypto'
import { performance } from 'node:perf_hooks'
import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import type { PmDoc } from '@shared/types'
import * as schema from '../../src/main/db/schema'
import { createWork } from '../../src/main/services/works'
import { getWorkTree } from '../../src/main/db/repositories'
import { saveDraft } from '../../src/main/services/chapters'
import { createTestDatabase } from './helpers'

function makeDoc(totalLength: number): PmDoc {
  const unit = '长夜尽头仍有灯火，归人沿着旧城的石板路慢慢走过。'
  const paragraphs: string[] = []
  let used = 0
  while (used < totalLength) {
    const take = Math.min(unit.length, totalLength - used)
    paragraphs.push(unit.slice(0, take))
    used += take
  }
  return { type: 'doc', content: paragraphs.map((text) => ({ type: 'paragraph', content: [{ type: 'text', text }] })) }
}
function round(value: number): number { return Math.round(value * 10) / 10 }

describe.skipIf(process.env.STARDRAFT_PERF !== '1')('v1.0 stability performance baseline (STARDRAFT_PERF=1)', () => {
  it('opens the workspace tree and saves a chapter in a 1M-character / 500-chapter work within budgets', () => {
    const testDb = createTestDatabase()
    try {
      const now = new Date(2026, 11, 20, 10).getTime()
      const tree = createWork(testDb.db, { title: '百万字稳定性书稿', genre: null, synopsis: '', targetWords: null }, now)
      const volumeId = tree.volumes[0]!.id
      const firstId = tree.volumes[0]!.chapters[0]!.id
      const chapterCount = 500
      const largeLength = 50_000
      const remaining = 1_000_000 - largeLength
      const normalLength = Math.floor(remaining / (chapterCount - 1))
      const ids = [firstId]
      let total = 0
      testDb.db.transaction((tx) => {
        for (let index = 0; index < chapterCount; index += 1) {
          const length = index === 0 ? largeLength : normalLength + (index === 1 ? remaining % (chapterCount - 1) : 0)
          total += length
          const contentJson = JSON.stringify(makeDoc(length))
          if (index === 0) {
            tx.update(schema.chapters).set({ title: '第一章 长夜', contentJson, wordCount: length }).where(eq(schema.chapters.id, firstId)).run()
          } else {
            const id = randomUUID()
            ids.push(id)
            tx.insert(schema.chapters).values({ id, volumeId, title: `第${index + 1}章 旧城`, contentJson, wordCount: length, sortOrder: index, createdAt: now, updatedAt: now }).run()
          }
        }
      })
      expect(total).toBe(1_000_000)
      expect(testDb.db.select({ id: schema.chapters.id }).from(schema.chapters).all()).toHaveLength(500)

      const openSamples: number[] = []
      for (let index = 0; index < 5; index += 1) {
        const start = performance.now()
        const workspace = getWorkTree(testDb.db, tree.work.id)
        openSamples.push(performance.now() - start)
        expect(workspace?.volumes[0]?.chapters).toHaveLength(500)
      }
      const lastId = ids[ids.length - 1]!
      const content = makeDoc(normalLength)
      const original = (content.content ?? []).map((p) => p.content?.map((n) => n.text).join('') ?? '').join('')
      // Warm up snapshot/today paths, then measure several ordinary debounce saves.
      saveDraft(testDb.db, { chapterId: lastId, title: '第500章 旧城', content }, now + 1)
      const saveSamples: number[] = []
      let words = original
      for (let index = 0; index < 5; index += 1) {
        words = `${words}。`
        const next: PmDoc = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: words }] }] }
        const start = performance.now()
        const saved = saveDraft(testDb.db, { chapterId: lastId, title: '第500章 旧城', content: next }, now + 2 + index)
        saveSamples.push(performance.now() - start)
        expect(saved.changed).toBe(true)
      }
      const openMax = Math.max(...openSamples)
      const saveMax = Math.max(...saveSamples)
      console.log(JSON.stringify({ benchmark: 'v1.0 1M chars / 500 chapters / 50k max chapter', openSamplesMs: openSamples.map(round), saveSamplesMs: saveSamples.map(round) }))
      expect(openMax).toBeLessThan(150)
      expect(saveMax).toBeLessThan(150)
    } finally {
      testDb.close()
    }
  }, 180_000)
})
