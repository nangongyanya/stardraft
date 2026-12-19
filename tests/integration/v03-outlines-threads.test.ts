import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { PmDoc } from '@shared/types'
import { getChapter, saveDraft } from '../../src/main/services/chapters'
import { createWork, deleteWork } from '../../src/main/services/works'
import { createChapter, deleteChapter } from '../../src/main/services/chapters'
import { saveChapterOutline, saveWorkOutline, setChapterStatus } from '../../src/main/services/outlines'
import {
  createPlotThread,
  deletePlotThread,
  getPlotThread,
  listPlotThreads,
  listPlotThreadsForChapter,
  updatePlotThread,
} from '../../src/main/services/plotThreads'
import { createManualSnapshot, restoreSnapshot } from '../../src/main/services/snapshots'
import { getTodayStats } from '../../src/main/services/stats'
import { permanentlyDeleteTrashItem, restoreTrashItem } from '../../src/main/services/trash'
import { getWorkTree } from '../../src/main/db/repositories'
import * as schema from '../../src/main/db/schema'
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

beforeEach(() => {
  testDb = createTestDatabase()
})

afterEach(() => {
  testDb.close()
})

function seed() {
  const tree = createWork(
    testDb.db,
    { title: '长夜行', genre: null, synopsis: '', targetWords: null },
    localTime(2026, 12, 19, 9),
  )
  const workId = tree.work.id
  const volumeId = tree.volumes[0]!.id
  const chapterId = tree.volumes[0]!.chapters[0]!.id
  saveDraft(
    testDb.db,
    { chapterId, title: '雪落', content: doc('雪落无声的正文。') },
    localTime(2026, 12, 19, 9, 1),
  )
  return { workId, volumeId, chapterId }
}

describe('v0.3 outlines and chapter status', () => {
  it('persists work/chapter outlines and status without changing word counts or today words', () => {
    const { workId, chapterId } = seed()
    const before = getTodayStats(testDb.db, localTime(2026, 12, 19, 10))
    const treeBefore = getWorkTree(testDb.db, workId)!
    const originalUpdatedAt = treeBefore.work.updatedAt

    const savedWork = saveWorkOutline(testDb.db, workId, '第一行\n第二行', localTime(2026, 12, 19, 10, 1))
    expect(savedWork.workOutline).toBe('第一行\n第二行')
    expect(savedWork.work.wordCount).toBe(treeBefore.work.wordCount)
    const savedChapter = saveChapterOutline(testDb.db, chapterId, '章节大纲', localTime(2026, 12, 19, 10, 2))
    const meta = savedChapter.volumes[0]!.chapters[0]!
    expect(meta).toMatchObject({ outline: '章节大纲', status: 'draft', wordCount: treeBefore.volumes[0]!.chapters[0]!.wordCount })
    expect(savedChapter.work.updatedAt).toBeGreaterThan(originalUpdatedAt)

    const statusTree = setChapterStatus(testDb.db, chapterId, 'completed', localTime(2026, 12, 19, 10, 3))
    expect(statusTree.volumes[0]!.chapters[0]!.status).toBe('completed')
    expect(statusTree.volumes[0]!.chapters[0]!.outline).toBe('章节大纲')
    expect(getChapter(testDb.db, chapterId)).toMatchObject({
      status: 'completed',
      outline: '章节大纲',
      wordCount: meta.wordCount,
    })
    expect(getTodayStats(testDb.db, localTime(2026, 12, 19, 10))).toEqual(before)
    expect(getWorkTree(testDb.db, workId)!.workOutline).toBe('第一行\n第二行')
  })

  it('rejects outlines and status for missing chapters or works and keeps validation errors explicit', () => {
    const { chapterId } = seed()
    expect(() => saveWorkOutline(testDb.db, randomUUID(), 'x', 1)).toThrow(/作品不存在/)
    expect(() => saveChapterOutline(testDb.db, randomUUID(), 'x', 1)).toThrow(/章节不存在/)
    expect(() => setChapterStatus(testDb.db, randomUUID(), 'completed', 1)).toThrow(/章节不存在/)
    expect(() => setChapterStatus(testDb.db, chapterId, 'bad-status' as never, 1)).toThrow()
  })

  it('restores snapshots without touching outline or status, and keeps them when trashed and restored', () => {
    const { chapterId } = seed()
    const snapshot = createManualSnapshot(testDb.db, chapterId, null, localTime(2026, 12, 19, 10))
    saveDraft(testDb.db, { chapterId, title: '雪落二', content: doc('修改后的正文。') }, localTime(2026, 12, 19, 10, 1))
    saveChapterOutline(testDb.db, chapterId, '重要大纲', localTime(2026, 12, 19, 10, 2))
    setChapterStatus(testDb.db, chapterId, 'needs_revision', localTime(2026, 12, 19, 10, 3))
    const restored = restoreSnapshot(testDb.db, snapshot.id, localTime(2026, 12, 19, 10, 4))
    expect(restored.chapter.title).toBe('雪落')
    expect(restored.chapter.outline).toBe('重要大纲')
    expect(restored.chapter.status).toBe('needs_revision')

    deleteChapter(testDb.db, chapterId, localTime(2026, 12, 19, 10, 5))
    restoreTrashItem(testDb.db, 'chapter', chapterId, localTime(2026, 12, 19, 10, 6))
    expect(getChapter(testDb.db, chapterId)).toMatchObject({ outline: '重要大纲', status: 'needs_revision' })
  })
})

describe('v0.3 plot threads and foreshadowing', () => {
  it('creates, edits, filters, reverse-looks-up and deletes many-to-many linked items', () => {
    const { workId, chapterId, volumeId } = seed()
    const secondId = createChapter(testDb.db, volumeId, localTime(2026, 12, 19, 10))!.activeChapterId!
    const detail = createPlotThread(
      testDb.db,
      { workId, name: '失落王冠', type: 'plot_thread', status: 'in_progress', notes: '第一条备注', chapterIds: [chapterId, secondId, chapterId] },
      localTime(2026, 12, 19, 10, 1),
    )
    expect(detail).toMatchObject({ name: '失落王冠', type: 'plot_thread', status: 'in_progress', chapterCount: 2, notes: '第一条备注' })
    expect(new Set(detail.chapterIds)).toEqual(new Set([chapterId, secondId]))
    expect(listPlotThreads(testDb.db, { workId })).toHaveLength(1)
    expect(listPlotThreads(testDb.db, { workId, type: 'plot_thread', status: 'in_progress' })).toHaveLength(1)
    expect(listPlotThreads(testDb.db, { workId, status: 'planted' })).toHaveLength(0)
    expect(listPlotThreadsForChapter(testDb.db, chapterId)).toHaveLength(1)

    const updated = updatePlotThread(
      testDb.db,
      { threadId: detail.id, name: '失落王冠真相', status: 'resolved', notes: '', chapterIds: [secondId] },
      localTime(2026, 12, 19, 10, 2),
    )
    expect(updated).toMatchObject({ name: '失落王冠真相', status: 'resolved', chapterCount: 1, chapterIds: [secondId] })
    expect(listPlotThreadsForChapter(testDb.db, chapterId)).toHaveLength(0)
    expect(listPlotThreadsForChapter(testDb.db, secondId)).toHaveLength(1)

    expect(() =>
      updatePlotThread(
        testDb.db,
        { threadId: detail.id, name: '错误状态', status: 'planted', notes: '', chapterIds: [] },
        3,
      ),
    ).toThrow(/状态与类型不匹配/)
    expect(() =>
      createPlotThread(
        testDb.db,
        { workId, name: '   ', type: 'foreshadowing', status: 'not_planted', notes: '', chapterIds: [] },
        3,
      ),
    ).toThrow(/请输入名称/)

    deletePlotThread(testDb.db, detail.id)
    expect(listPlotThreads(testDb.db, { workId })).toHaveLength(0)
    expect(() => getPlotThread(testDb.db, detail.id)).toThrow(/不存在/)
  })

  it('rejects links from another work or missing chapters', () => {
    const { workId, chapterId } = seed()
    const other = createWork(testDb.db, { title: '他作', genre: null, synopsis: '', targetWords: null }, 10)
    expect(() =>
      createPlotThread(
        testDb.db,
        { workId, name: '越界', type: 'foreshadowing', status: 'not_planted', notes: '', chapterIds: [other.volumes[0]!.chapters[0]!.id] },
        11,
      ),
    ).toThrow(/不属于当前作品/)
    expect(() =>
      createPlotThread(
        testDb.db,
        { workId, name: '无章', type: 'plot_thread', status: 'not_started', notes: '', chapterIds: [chapterId, randomUUID()] },
        12,
      ),
    ).toThrow(/不存在/)
    expect(listPlotThreads(testDb.db, { workId })).toHaveLength(0)
  })

  it('hides links when a chapter is trashed and restores them; permanent chapter deletion keeps the thread', () => {
    const { workId, chapterId } = seed()
    const detail = createPlotThread(
      testDb.db,
      { workId, name: '回收测试', type: 'foreshadowing', status: 'planted', notes: '', chapterIds: [chapterId] },
      localTime(2026, 12, 19, 10, 1),
    )
    deleteChapter(testDb.db, chapterId, localTime(2026, 12, 19, 10, 2))
    expect(getPlotThread(testDb.db, detail.id)).toMatchObject({ chapterCount: 0, chapterIds: [] })
    restoreTrashItem(testDb.db, 'chapter', chapterId, localTime(2026, 12, 19, 10, 3))
    expect(getPlotThread(testDb.db, detail.id)).toMatchObject({ chapterCount: 1, chapterIds: [chapterId] })
    deleteChapter(testDb.db, chapterId, localTime(2026, 12, 19, 10, 4))
    permanentlyDeleteTrashItem(testDb.db, 'chapter', chapterId)
    expect(getPlotThread(testDb.db, detail.id)).toMatchObject({ chapterCount: 0, chapterIds: [] })
    expect(listPlotThreads(testDb.db, { workId })).toHaveLength(1)
    expect(() => listPlotThreadsForChapter(testDb.db, chapterId)).toThrow(/章节不存在/)
  })

  it('cascades a work permanent delete to its plot threads', () => {
    const { workId, chapterId } = seed()
    createPlotThread(testDb.db, { workId, name: '随作品删除', type: 'plot_thread', status: 'not_started', notes: '', chapterIds: [chapterId] }, 20)
    deleteWork(testDb.db, workId, 30)
    permanentlyDeleteTrashItem(testDb.db, 'work', workId)
    expect(testDb.db.select().from(schema.plotThreads).all()).toHaveLength(0)
    expect(testDb.db.select().from(schema.plotThreadChapters).all()).toHaveLength(0)
  })
})
