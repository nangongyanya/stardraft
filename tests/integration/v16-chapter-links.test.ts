import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { eq } from 'drizzle-orm'
import { createTestDatabase, localTime, type TestDatabase } from './helpers'
import { createWork } from '../../src/main/services/works'
import { createChapter, deleteChapter, saveDraft } from '../../src/main/services/chapters'
import { settingEntityChapters } from '../../src/main/db/schema'
import {
  createSettingEntity,
  createTimelineEvent,
  getSettingEntity,
  listSettingLibraryForChapter,
  listTimelineEvents,
  setEntityChapterLink,
  setTimelineChapterLink,
  updateTimelineEvent,
} from '../../src/main/services/settingLibrary'

let testDb: TestDatabase

beforeEach(() => {
  testDb = createTestDatabase()
})

afterEach(() => {
  testDb.close()
})

function seed() {
  const t0 = localTime(2026, 12, 25, 9)
  const tree = createWork(testDb.db, { title: '关联之书', genre: null, synopsis: '', targetWords: null }, t0)
  const workId = tree.work.id
  const volumeId = tree.volumes[0]!.id
  const firstChapterId = tree.volumes[0]!.chapters[0]!.id
  saveDraft(
    testDb.db,
    {
      chapterId: firstChapterId,
      title: '第一章',
      content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: '正文。' }] }] },
    },
    t0 + 1,
  )
  const secondChapterId = createChapter(testDb.db, volumeId, t0 + 2).activeChapterId!
  return { workId, volumeId, firstChapterId, secondChapterId, t0 }
}

function makeEntity(workId: string, name: string, chapterIds: string[], nowMs: number) {
  return createSettingEntity(
    testDb.db,
    { workId, type: 'character', name, aliases: [], tags: [], summary: '', details: '', chapterIds },
    nowMs,
  )
}

function linkRowCount(entityId: string): number {
  return testDb.db
    .select({ chapterId: settingEntityChapters.chapterId })
    .from(settingEntityChapters)
    .where(eq(settingEntityChapters.entityId, entityId))
    .all().length
}

describe('v1.6 章节速查 · 单条关联', () => {
  it('设定实体：挂上本章、摘掉、重复挂不产生重复行，且不动实体其它字段', () => {
    const { workId, firstChapterId, secondChapterId, t0 } = seed()
    const entity = makeEntity(workId, '林昭', [], t0 + 10)

    expect(listSettingLibraryForChapter(testDb.db, firstChapterId).entities).toHaveLength(0)

    const linked = setEntityChapterLink(testDb.db, { entityId: entity.id, chapterId: firstChapterId, linked: true })
    expect(linked.chapterIds).toEqual([firstChapterId])
    expect(listSettingLibraryForChapter(testDb.db, firstChapterId).entities.map((item) => item.name)).toEqual(['林昭'])
    expect(listSettingLibraryForChapter(testDb.db, secondChapterId).entities).toHaveLength(0)

    // 幂等：重复勾选不应插出第二行（复选框重放 / 双击）。
    setEntityChapterLink(testDb.db, { entityId: entity.id, chapterId: firstChapterId, linked: true })
    expect(linkRowCount(entity.id)).toBe(1)

    // 关联变化不推 updatedAt，设定列表不会因为改关联而跳位。
    expect(getSettingEntity(testDb.db, entity.id).updatedAt).toBe(entity.updatedAt)
    expect(getSettingEntity(testDb.db, entity.id).name).toBe('林昭')

    const unlinked = setEntityChapterLink(testDb.db, { entityId: entity.id, chapterId: firstChapterId, linked: false })
    expect(unlinked.chapterIds).toEqual([])
    expect(listSettingLibraryForChapter(testDb.db, firstChapterId).entities).toHaveLength(0)
    // 取消不存在的关联不报错（重复点 × 的场景）。
    expect(() =>
      setEntityChapterLink(testDb.db, { entityId: entity.id, chapterId: firstChapterId, linked: false }),
    ).not.toThrow()
  })

  it('设定实体：别的作品的章节、已进回收站的章节都被拒', () => {
    const { workId, firstChapterId, t0 } = seed()
    const entity = makeEntity(workId, '沈砚', [], t0 + 10)
    const otherTree = createWork(
      testDb.db,
      { title: '另一本', genre: null, synopsis: '', targetWords: null },
      t0 + 20,
    )
    const otherChapterId = otherTree.volumes[0]!.chapters[0]!.id

    expect(() =>
      setEntityChapterLink(testDb.db, { entityId: entity.id, chapterId: otherChapterId, linked: true }),
    ).toThrow(/关联章节/)

    deleteChapter(testDb.db, firstChapterId, t0 + 30)
    expect(() =>
      setEntityChapterLink(testDb.db, { entityId: entity.id, chapterId: firstChapterId, linked: true }),
    ).toThrow(/关联章节/)
  })

  it('时间线事件：挂上本章默认「现在」，摘掉即从本章消失，重挂回到默认角色', () => {
    const { workId, firstChapterId, secondChapterId, t0 } = seed()
    const created = createTimelineEvent(
      testDb.db,
      { workId, title: '雪夜突围', timeLabel: '第三日', description: '', chapterIds: [] },
      t0 + 10,
    )

    const linked = setTimelineChapterLink(testDb.db, { eventId: created.id, chapterId: firstChapterId, linked: true }, t0 + 11)
    expect(linked.chapterIds).toEqual([firstChapterId])
    expect(linked.chapterRoles).toEqual([{ chapterId: firstChapterId, narrativeRole: 'present' }])
    expect(listSettingLibraryForChapter(testDb.db, firstChapterId).timelineEvents.map((item) => item.id)).toEqual([
      created.id,
    ])

    // 手动改成「回忆」，摘掉后从本章消失；重挂是重新建立关联，角色回默认「现在」。
    updateTimelineEvent(
      testDb.db,
      {
        eventId: created.id,
        title: '雪夜突围',
        timeLabel: '第三日',
        description: '',
        chapterIds: [firstChapterId, secondChapterId],
        chapterRoles: [
          { chapterId: firstChapterId, narrativeRole: 'flashback' },
          { chapterId: secondChapterId, narrativeRole: 'mentioned' },
        ],
      },
      t0 + 12,
    )
    setTimelineChapterLink(testDb.db, { eventId: created.id, chapterId: firstChapterId, linked: false }, t0 + 13)
    expect(listSettingLibraryForChapter(testDb.db, firstChapterId).timelineEvents).toHaveLength(0)
    const relinked = setTimelineChapterLink(
      testDb.db,
      { eventId: created.id, chapterId: firstChapterId, linked: true },
      t0 + 14,
    )
    expect(relinked.chapterRoles).toHaveLength(2)
    expect(relinked.chapterRoles).toContainEqual({ chapterId: firstChapterId, narrativeRole: 'present' })
    // 另一章原有的「提及」角色没有被这次勾选动过。
    expect(relinked.chapterRoles).toContainEqual({ chapterId: secondChapterId, narrativeRole: 'mentioned' })
    // 事件本身的时间类型不被单条关联改动；另一章的关联也不受影响。
    expect(relinked.timeKind).toBe(created.timeKind)
    expect(relinked.chapterIds.slice().sort()).toEqual([firstChapterId, secondChapterId].sort())
    expect(listTimelineEvents(testDb.db, workId)).toHaveLength(1)
  })
})
