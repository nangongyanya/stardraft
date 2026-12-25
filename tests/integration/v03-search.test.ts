import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { PmDoc } from '@shared/types'
import { createChapter, deleteChapter, saveDraft } from '../../src/main/services/chapters'
import { saveChapterOutline, saveWorkOutline } from '../../src/main/services/outlines'
import { SearchIndexService } from '../../src/main/services/search'
import { restoreTrashItem } from '../../src/main/services/trash'
import { createWork } from '../../src/main/services/works'
import { createTestDatabase, localTime, type TestDatabase } from './helpers'

function doc(...paragraphs: string[]): PmDoc {
  return {
    type: 'doc',
    content: paragraphs.map((text) => ({
      type: 'paragraph',
      content: text.length === 0 ? undefined : [{ type: 'text', text }],
    })),
  }
}

let testDb: TestDatabase
let index: SearchIndexService

beforeEach(() => {
  testDb = createTestDatabase()
})

afterEach(() => {
  index?.dispose()
  testDb.close()
})

function createSearchableWork() {
  const tree = createWork(
    testDb.db,
    { title: '长夜行', genre: null, synopsis: '', targetWords: null },
    localTime(2026, 12, 19, 10),
  )
  const volumeId = tree.volumes[0]!.id
  const firstId = tree.volumes[0]!.chapters[0]!.id
  saveDraft(
    testDb.db,
    {
      chapterId: firstId,
      title: '雪落无声',
      content: doc('雪落，无声。夜色里有人轻声 abc。'),
    },
    localTime(2026, 12, 19, 10, 1),
  )
  saveChapterOutline(testDb.db, firstId, '雪落留下脚印的伏笔', localTime(2026, 12, 19, 10, 2))
  saveWorkOutline(testDb.db, tree.work.id, '雪落之夜，王冠的秘密', localTime(2026, 12, 19, 10, 3))
  const secondId = createChapter(testDb.db, volumeId, localTime(2026, 12, 19, 10, 4)).activeChapterId!
  saveDraft(
    testDb.db,
    {
      chapterId: secondId,
      title: '归人',
      content: doc('归人抵达，雪落无声的故事继续。'),
    },
    localTime(2026, 12, 19, 10, 5),
  )
  const other = createWork(
    testDb.db,
    { title: '另一部', genre: null, synopsis: '', targetWords: null },
    localTime(2026, 12, 19, 10, 6),
  )
  saveDraft(
    testDb.db,
    {
      chapterId: other.volumes[0]!.chapters[0]!.id,
      title: '别处',
      content: doc('此处也有雪落无声。'),
    },
    localTime(2026, 12, 19, 10, 7),
  )
  return { workId: tree.work.id, volumeId, firstId, secondId, otherWorkId: other.work.id, otherChapterId: other.volumes[0]!.chapters[0]!.id }
}

describe('v0.3 search index and query', () => {
  it('builds asynchronously in chunks and searches Chinese 2-char and 3+ char queries with sources', async () => {
    const ids = createSearchableWork()
    index = new SearchIndexService(testDb.db, testDb.handle.sqlite, { batchSize: 1 })
    index.start()
    expect(index.getPhase().phase).toBe('building')
    expect(index.getPhase().total).toBeGreaterThanOrEqual(4)
    const early = await index.query({ query: '雪落' })
    expect(early).toEqual({ phase: 'building', processed: expect.any(Number), total: expect.any(Number) })
    await index.whenIdle()
    expect(index.getPhase()).toMatchObject({ phase: 'ready', processed: index.getPhase().total })

    const twoChars = await index.query({ query: '雪落', limit: 50 })
    expect(twoChars.phase).toBe('ready')
    if (twoChars.phase !== 'ready') return
    expect(twoChars.total).toBeGreaterThanOrEqual(4)
    expect(twoChars.hits.some((hit) => hit.field === 'chapter_title' && hit.chapterId === ids.firstId)).toBe(true)
    expect(twoChars.hits.some((hit) => hit.field === 'chapter_body')).toBe(true)
    expect(twoChars.hits.some((hit) => hit.field === 'chapter_outline')).toBe(true)
    expect(twoChars.hits.some((hit) => hit.field === 'work_outline')).toBe(true)
    expect(twoChars.hits.some((hit) => hit.workId === ids.otherWorkId)).toBe(true)
    expect(twoChars.hits[0]?.snippet.match).toBe('雪落')

    const longer = await index.query({ query: '雪落无声' })
    expect(longer.phase).toBe('ready')
    if (longer.phase !== 'ready') return
    expect(longer.total).toBeGreaterThanOrEqual(2)
    expect(longer.hits.some((hit) => hit.chapterId === ids.secondId && hit.field === 'chapter_body')).toBe(true)
  })

  it('treats punctuation and Latin case literally, and filters by work and volume', async () => {
    const ids = createSearchableWork()
    index = new SearchIndexService(testDb.db, testDb.handle.sqlite)
    index.start()
    await index.whenIdle()

    const punctuation = await index.query({ query: '雪落，无声' })
    expect(punctuation.phase).toBe('ready')
    if (punctuation.phase === 'ready') {
      expect(punctuation.total).toBeGreaterThanOrEqual(1)
      expect(punctuation.hits[0]?.field).toBe('chapter_body')
    }

    const latin = await index.query({ query: 'ABC' })
    expect(latin.phase).toBe('ready')
    if (latin.phase === 'ready') {
      expect(latin.hits.some((hit) => hit.field === 'chapter_body')).toBe(true)
    }

    const workFiltered = await index.query({ query: '雪落', workId: ids.workId, volumeId: ids.volumeId })
    expect(workFiltered.phase).toBe('ready')
    if (workFiltered.phase === 'ready') {
      expect(workFiltered.hits.every((hit) => hit.workId === ids.workId)).toBe(true)
      expect(workFiltered.hits.every((hit) => hit.chapterId !== null)).toBe(true)
      expect(workFiltered.hits.some((hit) => hit.field === 'work_outline')).toBe(false)
    }

    const ownWork = await index.query({ query: '雪落', workId: ids.otherWorkId })
    expect(ownWork.phase).toBe('ready')
    if (ownWork.phase === 'ready') {
      expect(ownWork.hits.every((hit) => hit.workId === ids.otherWorkId)).toBe(true)
    }

    await expect(index.query({ query: '雪落', volumeId: ids.volumeId })).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
    })
  })

  it('paginates hits without duplicates and reports total/hasMore', async () => {
    createSearchableWork()
    index = new SearchIndexService(testDb.db, testDb.handle.sqlite)
    index.start()
    await index.whenIdle()
    const all = await index.query({ query: '雪落', limit: 50 })
    if (all.phase !== 'ready') throw new Error('index not ready')
    const pages: string[] = []
    for (let offset = 0; offset < all.total; offset += 2) {
      const page = await index.query({ query: '雪落', offset, limit: 2 })
      if (page.phase !== 'ready') throw new Error('index not ready')
      pages.push(...page.hits.map((hit) => hit.id))
      expect(page.total).toBe(all.total)
      expect(page.hasMore).toBe(offset + page.hits.length < all.total)
    }
    expect(pages).toHaveLength(all.total)
    expect(new Set(pages).size).toBe(all.total)
  })

  it('drains the durable queue after saves, outlines, deletes and restores', async () => {
    const ids = createSearchableWork()
    index = new SearchIndexService(testDb.db, testDb.handle.sqlite)
    index.start()
    await index.whenIdle()

    saveDraft(
      testDb.db,
      { chapterId: ids.firstId, title: '新标题长河', content: doc('只有新词星河出现。') },
      localTime(2026, 12, 20, 10),
    )
    const newTitle = await index.query({ query: '新标题长河' })
    expect(newTitle.phase === 'ready' && newTitle.total).toBeGreaterThanOrEqual(1)
    const oldTitle = await index.query({ query: '雪落无声', workId: ids.workId, volumeId: ids.volumeId })
    expect(oldTitle.phase).toBe('ready')
    if (oldTitle.phase === 'ready') {
      expect(oldTitle.hits.some((hit) => hit.chapterId === ids.firstId && hit.field === 'chapter_title')).toBe(false)
    }

    saveChapterOutline(testDb.db, ids.firstId, '新的章节大纲有星河', localTime(2026, 12, 20, 10, 1))
    const outline = await index.query({ query: '新的章节大纲' })
    expect(outline.phase === 'ready' && outline.hits.some((hit) => hit.field === 'chapter_outline')).toBe(true)
    saveWorkOutline(testDb.db, ids.workId, '作品大纲有星河', localTime(2026, 12, 20, 10, 2))
    const workOutline = await index.query({ query: '作品大纲有星河' })
    expect(workOutline.phase === 'ready' && workOutline.hits.some((hit) => hit.field === 'work_outline')).toBe(true)

    deleteChapter(testDb.db, ids.firstId, localTime(2026, 12, 20, 10, 3))
    const deleted = await index.query({ query: '新标题长河' })
    expect(deleted.phase === 'ready' && deleted.total).toBe(0)
    restoreTrashItem(testDb.db, 'chapter', ids.firstId, localTime(2026, 12, 20, 10, 4))
    const restored = await index.query({ query: '新标题长河' })
    expect(restored.phase === 'ready' && restored.total).toBeGreaterThanOrEqual(1)
  })

  it('filters by chapter, drops the work outline, and rejects chapters from another work', async () => {
    const ids = createSearchableWork()
    index = new SearchIndexService(testDb.db, testDb.handle.sqlite)
    index.start()
    await index.whenIdle()

    const onlySecond = await index.query({ query: '雪落', workId: ids.workId, chapterId: ids.secondId })
    if (onlySecond.phase !== 'ready') throw new Error('index not ready')
    expect(onlySecond.total).toBeGreaterThanOrEqual(1)
    expect(onlySecond.hits.every((hit) => hit.chapterId === ids.secondId)).toBe(true)
    // 按章筛选时作品大纲不属于任何一章，不应出现。
    expect(onlySecond.hits.some((hit) => hit.field === 'work_outline')).toBe(false)

    const onlyFirst = await index.query({ query: '雪落', workId: ids.workId, chapterId: ids.firstId })
    if (onlyFirst.phase !== 'ready') throw new Error('index not ready')
    expect(onlyFirst.hits.every((hit) => hit.chapterId === ids.firstId)).toBe(true)
    expect(onlyFirst.hits.some((hit) => hit.field === 'chapter_title')).toBe(true)

    // 章节和卷同时给：两者一致时仍只出这一章。
    const withVolume = await index.query({
      query: '雪落',
      workId: ids.workId,
      volumeId: ids.volumeId,
      chapterId: ids.secondId,
    })
    if (withVolume.phase !== 'ready') throw new Error('index not ready')
    expect(withVolume.hits.every((hit) => hit.chapterId === ids.secondId)).toBe(true)

    await expect(
      index.query({ query: '雪落', workId: ids.workId, chapterId: ids.otherChapterId }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await expect(index.query({ query: '雪落', chapterId: ids.firstId })).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
    })
  })

  it('rebuilds the derived index and still serves queries', async () => {
    createSearchableWork()
    index = new SearchIndexService(testDb.db, testDb.handle.sqlite, { batchSize: 1 })
    index.start()
    await index.whenIdle()
    const rebuilt = await index.rebuild()
    expect(rebuilt).toEqual({ started: true })
    await index.whenIdle()
    expect(index.getPhase().phase).toBe('ready')
    const result = await index.query({ query: '雪落无声' })
    expect(result.phase).toBe('ready')
    if (result.phase === 'ready') expect(result.total).toBeGreaterThanOrEqual(2)
    expect(await index.rebuild()).toEqual({ started: true })
    await index.whenIdle()
  })
})
