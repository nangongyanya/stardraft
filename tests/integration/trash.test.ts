import { eq } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { workInputSchema } from '@shared/schemas'
import type { PmDoc } from '@shared/types'
import { getChapter, createChapter, deleteChapter, saveDraft } from '../../src/main/services/chapters'
import { createVolume, deleteVolume } from '../../src/main/services/volumes'
import { getWorkTree, listVolumeRows } from '../../src/main/db/repositories'
import * as schema from '../../src/main/db/schema'
import { deleteWork } from '../../src/main/services/works'
import { createWork } from '../../src/main/services/works'
import { getTodayStats } from '../../src/main/services/stats'
import {
  emptyTrash,
  listTrash,
  permanentlyDeleteTrashItem,
  restoreTrashItem,
} from '../../src/main/services/trash'
import { createTestDatabase, localTime, type TestDatabase } from './helpers'

const input = workInputSchema.parse({
  title: '长夜行',
  genre: null,
  synopsis: '',
  targetWords: null,
})

function doc(text: string): PmDoc {
  return {
    type: 'doc',
    content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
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
  const tree = createWork(testDb.db, input, localTime(2026, 12, 18, 9))
  return {
    workId: tree.work.id,
    volumeId: tree.volumes[0]!.id,
    chapterId: tree.volumes[0]!.chapters[0]!.id,
  }
}

describe('recycle bin service', () => {
  it('moves a chapter to trash, removes it from active reads, and restores it with word-count reversal', () => {
    const { workId, volumeId, chapterId } = seed()
    const t0 = localTime(2026, 12, 18, 10)
    saveDraft(testDb.db, { chapterId, title: '第一章', content: doc('一二三四五') }, t0)
    const secondTree = createChapter(testDb.db, volumeId, t0 + 1)
    const secondId = secondTree.activeChapterId!
    saveDraft(testDb.db, { chapterId: secondId, title: '第二章', content: doc('六七八') }, t0 + 2)
    expect(getTodayStats(testDb.db, t0 + 2).words).toBe(8)

    const afterTrash = deleteChapter(testDb.db, secondId, t0 + 1000)
    expect(afterTrash.volumes[0]?.chapters.map((chapter) => chapter.id)).toEqual([chapterId])
    expect(afterTrash.activeChapterId).toBe(chapterId)
    expect(getTodayStats(testDb.db, t0 + 1000).words).toBe(5)
    expect(() => getChapter(testDb.db, secondId)).toThrowError(/不存在/)

    const trashItem = listTrash(testDb.db).find((item) => item.itemId === secondId)
    expect(trashItem).toMatchObject({
      itemType: 'chapter',
      displayName: '第二章',
      workId,
      wordCount: 3,
      chapterCount: 1,
      restoreBlockedBy: null,
    })

    const restored = restoreTrashItem(testDb.db, 'chapter', secondId, t0 + 2000)
    expect(restored.itemType).toBe('chapter')
    expect(restored.today.words).toBe(8)
    expect(getWorkTree(testDb.db, workId)?.volumes[0]?.chapters.map((chapter) => chapter.title)).toEqual([
      '第一章',
      '第二章',
    ])
    expect(getChapter(testDb.db, secondId).content).toEqual(doc('六七八'))
  })

  it('keeps individually trashed chapters separate when their volume is also trashed', () => {
    const { workId, volumeId, chapterId } = seed()
    const t0 = localTime(2026, 12, 18, 10)
    saveDraft(testDb.db, { chapterId, title: '第一章', content: doc('一二三四五') }, t0)
    const secondId = createChapter(testDb.db, volumeId, t0 + 1).activeChapterId!
    saveDraft(testDb.db, { chapterId: secondId, title: '第二章', content: doc('六七八九') }, t0 + 2)
    createVolume(testDb.db, workId, t0 + 3)

    deleteChapter(testDb.db, secondId, t0 + 1000)
    expect(getTodayStats(testDb.db, t0 + 1000).words).toBe(5)
    deleteVolume(testDb.db, volumeId, t0 + 2000)
    expect(getTodayStats(testDb.db, t0 + 2000).words).toBe(0)

    const chapterItem = listTrash(testDb.db).find((item) => item.itemId === secondId)!
    expect(chapterItem.restoreBlockedBy).toBe('volume')
    const volumeItem = listTrash(testDb.db).find((item) => item.itemId === volumeId)!
    expect(volumeItem).toMatchObject({ itemType: 'volume', chapterCount: 1, wordCount: 5 })
    expect(() => restoreTrashItem(testDb.db, 'chapter', secondId, t0 + 3000)).toThrowError(/先恢复所属卷/)

    const restoredVolume = restoreTrashItem(testDb.db, 'volume', volumeId, t0 + 3000)
    expect(restoredVolume.today.words).toBe(5)
    expect(getWorkTree(testDb.db, workId)?.volumes.find((volume) => volume.id === volumeId)?.chapters).toHaveLength(1)
    expect(listTrash(testDb.db).find((item) => item.itemId === secondId)?.restoreBlockedBy).toBeNull()

    const restoredChapter = restoreTrashItem(testDb.db, 'chapter', secondId, t0 + 4000)
    expect(restoredChapter.today.words).toBe(9)
    expect(getWorkTree(testDb.db, workId)?.volumes.find((volume) => volume.id === volumeId)?.chapters.map((chapter) => chapter.title)).toEqual([
      '第一章',
      '第二章',
    ])
  })

  it('hides only active descendants when a work is trashed and restores them as one group', () => {
    const { workId, volumeId, chapterId } = seed()
    const t0 = localTime(2026, 12, 18, 10)
    saveDraft(testDb.db, { chapterId, title: '第一章', content: doc('一二') }, t0)
    const secondId = createChapter(testDb.db, volumeId, t0 + 1).activeChapterId!
    saveDraft(testDb.db, { chapterId: secondId, title: '第二章', content: doc('三四五') }, t0 + 2)
    deleteChapter(testDb.db, secondId, t0 + 1000)
    expect(getTodayStats(testDb.db, t0 + 1000).words).toBe(2)

    deleteWork(testDb.db, workId, t0 + 2000)
    expect(getTodayStats(testDb.db, t0 + 2000).words).toBe(0)
    expect(getWorkTree(testDb.db, workId)).toBeNull()
    const workItem = listTrash(testDb.db).find((item) => item.itemId === workId)!
    expect(workItem).toMatchObject({ itemType: 'work', chapterCount: 1, wordCount: 2 })
    expect(listTrash(testDb.db).find((item) => item.itemId === secondId)?.restoreBlockedBy).toBe('work')
    expect(() => restoreTrashItem(testDb.db, 'chapter', secondId, t0 + 3000)).toThrowError(/先恢复所属作品/)

    restoreTrashItem(testDb.db, 'work', workId, t0 + 3000)
    expect(getTodayStats(testDb.db, t0 + 3000).words).toBe(2)
    expect(getWorkTree(testDb.db, workId)?.volumes[0]?.chapters.map((chapter) => chapter.id)).toEqual([chapterId])
    expect(() => getChapter(testDb.db, secondId)).toThrowError(/不存在/)

    const back = restoreTrashItem(testDb.db, 'chapter', secondId, t0 + 4000)
    expect(back.today.words).toBe(5)
    expect(getChapter(testDb.db, secondId).title).toBe('第二章')
  })

  it('permanently deletes only trashed content and its snapshots without changing today again', () => {
    const { chapterId } = seed()
    const t0 = localTime(2026, 12, 18, 10)
    saveDraft(testDb.db, { chapterId, title: '新章节', content: doc('正文一二三') }, t0)
    deleteChapter(testDb.db, chapterId, t0 + 1000)
    expect(getTodayStats(testDb.db, t0 + 1000).words).toBe(0)

    permanentlyDeleteTrashItem(testDb.db, 'chapter', chapterId)
    expect(getTodayStats(testDb.db, t0 + 1000).words).toBe(0)
    expect(
      testDb.db.select().from(schema.chapters).where(eq(schema.chapters.id, chapterId)).get(),
    ).toBeUndefined()
    expect(
      testDb.db.select().from(schema.chapterSnapshots).where(eq(schema.chapterSnapshots.chapterId, chapterId)).get(),
    ).toBeUndefined()
    expect(listTrash(testDb.db)).toEqual([])
    expect(() => permanentlyDeleteTrashItem(testDb.db, 'chapter', chapterId)).toThrowError(/回收站/)
  })

  it('empties all trash without touching active works or daily totals', () => {
    const { workId, volumeId, chapterId } = seed()
    const t0 = localTime(2026, 12, 18, 10)
    saveDraft(testDb.db, { chapterId, title: '第一章', content: doc('一') }, t0)
    const secondId = createChapter(testDb.db, volumeId, t0 + 1).activeChapterId!
    saveDraft(testDb.db, { chapterId: secondId, title: '第二章', content: doc('二三') }, t0 + 2)
    deleteChapter(testDb.db, secondId, t0 + 1000)
    expect(getTodayStats(testDb.db, t0 + 1000).words).toBe(1)

    emptyTrash(testDb.db)
    expect(listTrash(testDb.db)).toEqual([])
    expect(getTodayStats(testDb.db, t0 + 1000).words).toBe(1)
    expect(getWorkTree(testDb.db, workId)?.volumes[0]?.chapters.map((chapter) => chapter.id)).toEqual([chapterId])
    expect(listVolumeRows(testDb.db, workId)).toHaveLength(1)
  })
})
