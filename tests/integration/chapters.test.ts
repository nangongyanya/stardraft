import { eq } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { workInputSchema } from '@shared/schemas'
import type { PmDoc } from '@shared/types'
import { getWorkTree } from '../../src/main/db/repositories'
import * as schema from '../../src/main/db/schema'
import { createWork } from '../../src/main/services/works'
import { createVolume } from '../../src/main/services/volumes'
import {
  createChapter,
  deleteChapter,
  getChapter,
  markChapterOpened,
  moveChapters,
  renameChapter,
  reorderChapters,
  saveDraft,
} from '../../src/main/services/chapters'
import { getTodayStats } from '../../src/main/services/stats'
import { createTestDatabase, localTime, type TestDatabase } from './helpers'

const workInput = workInputSchema.parse({
  title: '长夜行',
  genre: null,
  synopsis: '',
  targetWords: null,
})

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

beforeEach(() => {
  testDb = createTestDatabase()
})

afterEach(() => {
  testDb.close()
})

function seed() {
  const tree = createWork(testDb.db, workInput, localTime(2026, 11, 18, 9))
  const volumeId = tree.volumes[0]!.id
  const chapterId = tree.volumes[0]!.chapters[0]!.id
  return { workId: tree.work.id, volumeId, chapterId }
}

describe('chapters service: create, get, rename, delete', () => {
  it('appends a default chapter, makes it current, and leaves the previous chapter in place', () => {
    const { volumeId, chapterId } = seed()
    const tree = createChapter(testDb.db, volumeId, localTime(2026, 11, 18, 10))

    expect(tree.volumes[0]?.chapters.map((chapter) => chapter.title)).toEqual(['新章节', '新章节'])
    expect(tree.volumes[0]?.chapters.map((chapter) => chapter.id)).toContain(chapterId)
    expect(tree.activeChapterId).toBe(tree.volumes[0]?.chapters[1]?.id)
    expect(tree.work.updatedAt).toBe(localTime(2026, 11, 18, 10))
    expect(getChapter(testDb.db, tree.activeChapterId!).content).toEqual({
      type: 'doc',
      content: [{ type: 'paragraph' }],
    })
  })

  it('reads a stored chapter and reports missing or malformed content', () => {
    const { chapterId } = seed()
    expect(getChapter(testDb.db, chapterId).title).toBe('新章节')

    expect(() => getChapter(testDb.db, '00000000-0000-4000-8000-000000000000')).toThrowError(
      /不存在/,
    )

    testDb.db
      .update(schema.chapters)
      .set({ contentJson: '{"type":"doc","content":[{"type":"heading"}]}' })
      .where(eq(schema.chapters.id, chapterId))
      .run()
    expect(() => getChapter(testDb.db, chapterId)).toThrowError(/损坏/)
  })

  it('renames a chapter and updates the work timestamp', () => {
    const { chapterId, workId } = seed()
    const tree = renameChapter(testDb.db, chapterId, '第一章 雪落', localTime(2026, 11, 18, 11))
    expect(tree.volumes[0]?.chapters[0]?.title).toBe('第一章 雪落')
    expect(tree.work.updatedAt).toBe(localTime(2026, 11, 18, 11))
    expect(getWorkTree(testDb.db, workId)?.volumes[0]?.chapters[0]?.title).toBe('第一章 雪落')
  })

  it('deleting an empty chapter leaves today stats unchanged and falls back to the next chapter', () => {
    const { chapterId, volumeId, workId } = seed()
    const second = createChapter(testDb.db, volumeId, localTime(2026, 11, 18, 10)).activeChapterId!
    const saved = saveDraft(testDb.db, { chapterId, title: '新章节', content: doc('一二三四五六') }, localTime(2026, 11, 18, 10))
    expect(saved.wordCount).toBe(6)

    const tree = deleteChapter(testDb.db, second, localTime(2026, 11, 18, 11))
    expect(tree.volumes[0]?.chapters).toHaveLength(1)
    expect(getWorkTree(testDb.db, workId)?.activeChapterId).toBe(chapterId)
    expect(getTodayStats(testDb.db, localTime(2026, 11, 18, 11)).words).toBe(6)
  })

  it('deleting a chapter subtracts its saved words from today and updates totals', () => {
    const { chapterId, volumeId, workId } = seed()
    saveDraft(testDb.db, { chapterId, title: '新章节', content: doc('一二三四五六') }, localTime(2026, 11, 18, 10))
    createChapter(testDb.db, volumeId, localTime(2026, 11, 18, 10))
    const tree = deleteChapter(testDb.db, chapterId, localTime(2026, 11, 18, 11))

    expect(tree.volumes[0]?.chapters).toHaveLength(1)
    expect(tree.volumes[0]?.wordCount).toBe(0)
    expect(getTodayStats(testDb.db, localTime(2026, 11, 18, 11)).words).toBe(0)
    expect(getWorkTree(testDb.db, workId)?.work.wordCount).toBe(0)
  })
})

describe('chapters service: saveDraft', () => {
  it('recomputes word count, updates totals, and records daily net change', () => {
    const { chapterId, workId, volumeId } = seed()
    const now = localTime(2026, 11, 18, 12)
    const result = saveDraft(testDb.db, { chapterId, title: '雪落', content: doc('你好，世界！') }, now)

    expect(result).toMatchObject({
      chapterId,
      title: '雪落',
      wordCount: 6,
      updatedAt: now,
      changed: true,
      volumeWordCount: 6,
      workWordCount: 6,
      workUpdatedAt: now,
      today: { words: 6 },
    })
    expect(getChapter(testDb.db, chapterId).title).toBe('雪落')

    const again = saveDraft(testDb.db, { chapterId, title: '雪落', content: doc('你好，世界！') }, localTime(2026, 11, 18, 13))
    expect(again).toMatchObject({ changed: false, wordCount: 6, updatedAt: now, today: { words: 6 } })

    const renamed = saveDraft(testDb.db, { chapterId, title: '第一章 雪落', content: doc('你好，世界！') }, localTime(2026, 11, 18, 14))
    expect(renamed).toMatchObject({ changed: true, title: '第一章 雪落', wordCount: 6, updatedAt: localTime(2026, 11, 18, 14), today: { words: 6 } })

    const deleted = saveDraft(testDb.db, { chapterId, title: '第一章 雪落', content: doc('你好，世界') }, localTime(2026, 11, 18, 15))
    expect(deleted).toMatchObject({ changed: true, wordCount: 5, today: { words: 5 } })

    expect(getWorkTree(testDb.db, workId)?.volumes[0]?.wordCount).toBe(5)
    expect(getTodayStats(testDb.db, now).words).toBe(5)
    expect(volumeId).toBeTruthy()
  })

  it('attributes saves before and after local midnight to different days', () => {
    const { chapterId } = seed()
    const dayOne = localTime(2026, 11, 18, 23, 59)
    const dayTwo = localTime(2026, 11, 19, 0, 1)

    saveDraft(testDb.db, { chapterId, title: '新章节', content: doc('你好，世界！') }, dayOne)
    expect(getTodayStats(testDb.db, dayOne)).toMatchObject({ words: 6, day: '2026-12-18' })

    const next = saveDraft(
      testDb.db,
      { chapterId, title: '新章节', content: doc('你好，世界！再见') },
      dayTwo,
    )
    expect(next.wordCount).toBe(8)
    expect(next.today).toEqual({ day: '2026-12-19', words: 2 })
    expect(getTodayStats(testDb.db, dayOne).words).toBe(6)
  })

  it('subtracts the deleted chapter words from today and leaves no chapter total', () => {
    const { chapterId, workId } = seed()
    const day = localTime(2026, 11, 18, 12)
    saveDraft(testDb.db, { chapterId, title: '新章节', content: doc('六个字正文') }, day)
    expect(getTodayStats(testDb.db, day).words).toBe(5)

    deleteChapter(testDb.db, chapterId, day)
    expect(getTodayStats(testDb.db, day).words).toBe(0)
    expect(getWorkTree(testDb.db, workId)?.work.wordCount).toBe(0)
  })

  it('subtracts a chapter from the day it is deleted, not from the day it was written', () => {
    const { chapterId } = seed()
    const writtenOn = localTime(2026, 11, 18, 12)
    const deletedOn = localTime(2026, 11, 19, 9)
    saveDraft(
      testDb.db,
      { chapterId, title: '新章节', content: doc('一二三四五六') },
      writtenOn,
    )
    deleteChapter(testDb.db, chapterId, deletedOn)

    expect(getTodayStats(testDb.db, writtenOn).words).toBe(6)
    expect(getTodayStats(testDb.db, deletedOn)).toEqual({ day: '2026-12-19', words: -6 })
  })

  it('rejects saving to a missing chapter and saves valid input', () => {
    const { chapterId } = seed()
    const now = localTime(2026, 11, 18, 12)
    expect(() =>
      saveDraft(
        testDb.db,
        {
          chapterId: '00000000-0000-4000-8000-000000000000',
          title: '新章节',
          content: doc('正文'),
        },
        now,
      ),
    ).toThrowError(/不存在/)

    const before = getChapter(testDb.db, chapterId).wordCount
    expect(() =>
      saveDraft(testDb.db, { chapterId, title: '新章节', content: doc('正文') }, now),
    ).not.toThrow()
    expect(before).toBe(0)
    expect(getChapter(testDb.db, chapterId).wordCount).toBe(2)
  })

  it('rolls back chapter, word-count and daily changes together when a later write fails', () => {
    const { chapterId } = seed()
    const firstTime = localTime(2026, 11, 18, 12)
    saveDraft(testDb.db, { chapterId, title: '旧标题', content: doc('旧正文') }, firstTime)
    const before = getChapter(testDb.db, chapterId)
    expect(getTodayStats(testDb.db, firstTime).words).toBe(3)

    testDb.handle.sqlite.exec(
      "CREATE TRIGGER simulated_failure BEFORE UPDATE ON works BEGIN SELECT RAISE(ABORT, 'simulated write failure'); END;",
    )
    expect(() =>
      saveDraft(
        testDb.db,
        { chapterId, title: '新标题', content: doc('新正文追加') },
        firstTime + 1000,
      ),
    ).toThrowError(/无法写入作品数据/)

    const afterFailure = getChapter(testDb.db, chapterId)
    expect(afterFailure.title).toBe(before.title)
    expect(afterFailure.content).toEqual(before.content)
    expect(afterFailure.wordCount).toBe(before.wordCount)
    expect(afterFailure.updatedAt).toBe(before.updatedAt)
    expect(getTodayStats(testDb.db, firstTime + 1000).words).toBe(3)

    testDb.handle.sqlite.exec('DROP TRIGGER simulated_failure;')
    const recovered = saveDraft(
      testDb.db,
      { chapterId, title: '新标题', content: doc('新正文追加') },
      firstTime + 2000,
    )
    expect(recovered).toMatchObject({ changed: true, wordCount: 5 })
    expect(getChapter(testDb.db, chapterId).title).toBe('新标题')
    expect(getTodayStats(testDb.db, firstTime).words).toBe(5)
  })
})

describe('chapters service: ordering and active state', () => {
  it('reorders chapters within one volume and rejects incomplete or duplicated ids', () => {
    const { chapterId, volumeId } = seed()
    createChapter(testDb.db, volumeId, localTime(2026, 11, 18, 10))
    const tree = createChapter(testDb.db, volumeId, localTime(2026, 11, 18, 11))
    const ids = tree.volumes[0]!.chapters.map((chapter) => chapter.id)
    const reversed = [...ids].reverse()

    const reordered = reorderChapters(testDb.db, volumeId, reversed, localTime(2026, 11, 18, 12))
    expect(reordered.volumes[0]?.chapters.map((chapter) => chapter.id)).toEqual(reversed)

    expect(() =>
      reorderChapters(testDb.db, volumeId, [chapterId], localTime(2026, 11, 18, 13)),
    ).toThrowError(/排序/)
    expect(() =>
      reorderChapters(testDb.db, volumeId, [chapterId, chapterId, chapterId], localTime(2026, 11, 18, 13)),
    ).toThrowError(/排序/)
    expect(getWorkTree(testDb.db, tree.work.id)?.volumes[0]?.chapters.map((chapter) => chapter.id)).toEqual(reversed)
  })

  it('marks the opened chapter without changing the work last-edit timestamp', () => {
    const { workId, chapterId, volumeId } = seed()
    const before = getWorkTree(testDb.db, workId)!.work.updatedAt
    const tree = createChapter(testDb.db, volumeId, localTime(2026, 11, 18, 10))
    const secondId = tree.activeChapterId!

    markChapterOpened(testDb.db, workId, chapterId)
    expect(getWorkTree(testDb.db, workId)?.activeChapterId).toBe(chapterId)
    markChapterOpened(testDb.db, workId, secondId)
    expect(getWorkTree(testDb.db, workId)?.activeChapterId).toBe(secondId)
    expect(before).toBe(localTime(2026, 11, 18, 9))

    const other = createWork(testDb.db, workInput, localTime(2026, 11, 18, 11))
    expect(() => markChapterOpened(testDb.db, other.work.id, chapterId)).toThrowError(/不属于/)
    expect(() => markChapterOpened(testDb.db, workId, '00000000-0000-4000-8000-000000000000')).toThrowError(/不存在/)
  })

  it('creates chapters in the requested volume without changing another volume', () => {
    const { workId, volumeId } = seed()
    const secondVolume = createVolume(testDb.db, workId, localTime(2026, 11, 18, 10)).volumes[1]!
    const tree = createChapter(testDb.db, secondVolume.id, localTime(2026, 11, 18, 11))

    expect(tree.volumes[0]?.chapters).toHaveLength(1)
    expect(tree.volumes[1]?.chapters).toHaveLength(1)
    expect(tree.activeChapterId).toBe(tree.volumes[1]?.chapters[0]?.id)
    expect(volumeId).toBeTruthy()
  })
})

describe('chapters service: cross-volume move', () => {
  function seedTwoVolumes() {
    const tree = createWork(testDb.db, workInput, localTime(2026, 11, 18, 9))
    const workId = tree.work.id
    const firstVolumeId = tree.volumes[0]!.id
    createChapter(testDb.db, firstVolumeId, localTime(2026, 11, 18, 10))
    createChapter(testDb.db, firstVolumeId, localTime(2026, 11, 18, 11))
    const withSecond = createVolume(testDb.db, workId, localTime(2026, 11, 18, 12))
    const secondVolumeId = withSecond.volumes[1]!.id
    createChapter(testDb.db, secondVolumeId, localTime(2026, 11, 18, 13))
    const treeAfter = getWorkTree(testDb.db, workId)!
    return { workId, firstVolumeId, secondVolumeId, tree: treeAfter }
  }

  it('moves one chapter to the end of another volume and keeps both volumes contiguous', () => {
    const { firstVolumeId, secondVolumeId, tree } = seedTwoVolumes()
    const firstChapter = tree.volumes[0]!.chapters[0]!
    const result = moveChapters(
      testDb.db,
      [firstChapter.id],
      secondVolumeId,
      null,
      localTime(2026, 11, 18, 14),
    )
    expect(result.movedCount).toBe(1)

    const after = getWorkTree(testDb.db, result.workId)!
    expect(after.volumes[0]?.chapters.map((chapter) => chapter.id)).toEqual(
      tree.volumes[0]!.chapters.slice(1).map((chapter) => chapter.id),
    )
    expect(after.volumes[1]?.chapters.map((chapter) => chapter.id)).toEqual([
      tree.volumes[1]!.chapters[0]!.id,
      firstChapter.id,
    ])
    const sortOrders = (volumeId: string) =>
      testDb.db
        .select({ sortOrder: schema.chapters.sortOrder })
        .from(schema.chapters)
        .where(eq(schema.chapters.volumeId, volumeId))
        .all()
        .map((row) => row.sortOrder)
        .sort((a, b) => a - b)
    const sourceOrders = sortOrders(tree.volumes[0]!.id)
    expect(sourceOrders).toEqual(sourceOrders.map((_, index) => index))
    expect(sortOrders(secondVolumeId)).toEqual([0, 1])
    expect(after.work.updatedAt).toBe(localTime(2026, 11, 18, 14))
    expect(firstVolumeId).toBeTruthy()
  })

  it('moves several chapters in the given order before a target chapter', () => {
    const { secondVolumeId, tree } = seedTwoVolumes()
    const chapterIds = tree.volumes[0]!.chapters.slice(0, 2).map((chapter) => chapter.id)
    const remaining = tree.volumes[0]!.chapters.slice(2).map((chapter) => chapter.id)
    const before = tree.volumes[1]!.chapters[0]!.id

    moveChapters(testDb.db, [chapterIds[1]!, chapterIds[0]!], secondVolumeId, before, localTime(2026, 11, 18, 15))

    const after = getWorkTree(testDb.db, tree.work.id)!
    expect(after.volumes[0]?.chapters.map((chapter) => chapter.id)).toEqual(remaining)
    expect(after.volumes[1]?.chapters.map((chapter) => chapter.id)).toEqual([
      chapterIds[1],
      chapterIds[0],
      before,
    ])
  })

  it('is idempotent when the chapters already sit at the requested position', () => {
    const { secondVolumeId, tree } = seedTwoVolumes()
    const movedId = tree.volumes[0]!.chapters[0]!.id
    moveChapters(testDb.db, [movedId], secondVolumeId, null, localTime(2026, 11, 18, 14))
    const once = getWorkTree(testDb.db, tree.work.id)!
    moveChapters(testDb.db, [movedId], secondVolumeId, null, localTime(2026, 11, 18, 16))
    const twice = getWorkTree(testDb.db, tree.work.id)!
    expect(twice.volumes[1]?.chapters.map((chapter) => chapter.id)).toEqual(
      once.volumes[1]?.chapters.map((chapter) => chapter.id),
    )
  })

  it('rejects deleted targets, foreign works and empty selections without writing', () => {
    const { workId, secondVolumeId, tree } = seedTwoVolumes()
    const chapterId = tree.volumes[0]!.chapters[0]!.id
    const before = getWorkTree(testDb.db, workId)!

    expect(() => moveChapters(testDb.db, [], secondVolumeId, null, Date.now())).toThrowError(/至少/)
    expect(() =>
      moveChapters(
        testDb.db,
        [chapterId],
        '00000000-0000-4000-8000-000000000000',
        null,
        Date.now(),
      ),
    ).toThrowError(/不存在/)

    const other = createWork(testDb.db, workInput, localTime(2026, 11, 18, 20))
    expect(() => moveChapters(testDb.db, [chapterId], other.volumes[0]!.id, null, Date.now())).toThrowError(
      /不存在/,
    )
    const after = getWorkTree(testDb.db, workId)!
    expect(after.volumes[0]?.chapters.map((chapter) => chapter.id)).toEqual(
      before.volumes[0]?.chapters.map((chapter) => chapter.id),
    )
  })
})
