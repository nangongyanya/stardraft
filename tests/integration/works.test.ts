import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { workInputSchema } from '@shared/schemas'
import { createWork, deleteWork, listWorks, updateWork } from '../../src/main/services/works'
import { saveDraft } from '../../src/main/services/chapters'
import { createTestDatabase, localTime, type TestDatabase } from './helpers'
import { getWorkTree } from '../../src/main/db/repositories'
import { getTodayStats } from '../../src/main/services/stats'

const input = workInputSchema.parse({
  title: '长夜行',
  genre: '玄幻',
  synopsis: '一段简介',
  targetWords: 100_000,
})

let testDb: TestDatabase

beforeEach(() => {
  testDb = createTestDatabase()
})

afterEach(() => {
  testDb.close()
})

describe('works service', () => {
  it('creates a work with default volume, default chapter and active state', () => {
    const now = localTime(2026, 11, 18, 9)
    const tree = createWork(testDb.db, input, now)

    expect(tree.work).toMatchObject({
      title: '长夜行',
      genre: '玄幻',
      synopsis: '一段简介',
      targetWords: 100_000,
      wordCount: 0,
      createdAt: now,
      updatedAt: now,
    })
    expect(tree.volumes).toHaveLength(1)
    expect(tree.volumes[0]).toMatchObject({ title: '第一卷', wordCount: 0 })
    expect(tree.volumes[0]?.chapters).toHaveLength(1)
    expect(tree.volumes[0]?.chapters[0]).toMatchObject({ title: '新章节', wordCount: 0 })
    expect(tree.activeChapterId).toBe(tree.volumes[0]?.chapters[0]?.id)
  })

  it('creates a real persisted work and lists newest edits first', () => {
    const first = createWork(testDb.db, input, localTime(2026, 11, 18, 9))
    const second = createWork(
      testDb.db,
      { ...input, title: '山海旧闻', genre: null, targetWords: null },
      localTime(2026, 11, 18, 10),
    )

    const listed = listWorks(testDb.db)
    expect(listed.map((work) => work.id)).toEqual([second.work.id, first.work.id])
    expect(listed[0]).toMatchObject({ title: '山海旧闻', genre: null, targetWords: null })
  })

  it('updates metadata and refreshes updatedAt without touching word counts', () => {
    const work = createWork(testDb.db, input, localTime(2026, 11, 18, 9))
    const chapterId = work.activeChapterId!
    saveDraft(
      testDb.db,
      { chapterId, title: '新章节', content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: '正文' }] }] } },
      localTime(2026, 11, 18, 10),
    )

    const updated = updateWork(
      testDb.db,
      work.work.id,
      { ...input, title: '改名之后', genre: null, targetWords: 500 },
      localTime(2026, 11, 18, 11),
    )
    expect(updated).toMatchObject({ title: '改名之后', genre: null, targetWords: 500, wordCount: 2, updatedAt: localTime(2026, 11, 18, 11) })
    expect(listWorks(testDb.db)[0]?.title).toBe('改名之后')
  })

  it('permanently deletes a work, cascades its tree, and subtracts its words from today', () => {
    const savedAt = localTime(2026, 11, 18, 10)
    const deletedAt = localTime(2026, 11, 18, 11)
    const work = createWork(testDb.db, input, localTime(2026, 11, 18, 9))
    saveDraft(
      testDb.db,
      {
        chapterId: work.activeChapterId!,
        title: '新章节',
        content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: '正文' }] }] },
      },
      savedAt,
    )
    expect(getTodayStats(testDb.db, deletedAt).words).toBe(2)

    deleteWork(testDb.db, work.work.id, deletedAt)

    expect(listWorks(testDb.db)).toEqual([])
    expect(getWorkTree(testDb.db, work.work.id)).toBeNull()
    expect(getTodayStats(testDb.db, deletedAt).words).toBe(0)
  })

  it('creates fresh ids for two works with the same title', () => {
    const first = createWork(testDb.db, input, localTime(2026, 11, 18, 9))
    const second = createWork(testDb.db, input, localTime(2026, 11, 18, 9))

    expect(first.work.id).not.toBe(second.work.id)
    expect(first.volumes[0]?.chapters[0]?.id).not.toBe(second.volumes[0]?.chapters[0]?.id)
  })

  it('rejects updating or deleting an unknown work', () => {
    const missing = '00000000-0000-4000-8000-000000000000'
    expect(() => updateWork(testDb.db, missing, input, Date.now())).toThrowError(/不存在/)
    expect(() => deleteWork(testDb.db, missing, Date.now())).toThrowError(/不存在/)
  })
})
