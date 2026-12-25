import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { PmDoc } from '@shared/types'
import { createTestDatabase, localTime, type TestDatabase } from './helpers'
import { createWork, deleteWork } from '../../src/main/services/works'
import { createChapter, deleteChapter, saveDraft } from '../../src/main/services/chapters'
import { getTodayStats } from '../../src/main/services/stats'
import { permanentlyDeleteTrashItem, restoreTrashItem } from '../../src/main/services/trash'
import { getWorkTree } from '../../src/main/db/repositories'
import {
  createCharacterRelationship,
  createSettingEntity,
  createTimelineEvent,
  deleteCharacterRelationship,
  deleteSettingEntity,
  deleteTimelineEvent,
  getSettingEntity,
  listCharacterRelationships,
  listSettingEntities,
  listSettingLibraryForChapter,
  listTimelineEvents,
  reorderTimelineEvents,
  updateCharacterRelationship,
  updateSettingEntity,
  updateTimelineEvent,
} from '../../src/main/services/settingLibrary'
import {
  buildWorkPackageForExport,
  cancelWorkPackageBatch,
  createWorkPackageBatchFromFile,
  commitWorkPackageImport,
} from '../../src/main/services/workPackages'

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
  const t0 = localTime(2026, 12, 19, 9)
  const tree = createWork(
    testDb.db,
    { title: '长夜行', genre: null, synopsis: '', targetWords: null },
    t0,
  )
  const workId = tree.work.id
  const volumeId = tree.volumes[0]!.id
  const firstChapterId = tree.volumes[0]!.chapters[0]!.id
  saveDraft(
    testDb.db,
    { chapterId: firstChapterId, title: '雪落', content: doc('雪落无声的正文。') },
    t0 + 1,
  )
  const secondChapterId = createChapter(testDb.db, volumeId, t0 + 2).activeChapterId!
  saveDraft(
    testDb.db,
    { chapterId: secondChapterId, title: '归人', content: doc('归人正文。') },
    t0 + 3,
  )
  return { workId, volumeId, firstChapterId, secondChapterId, t0 }
}

function entity(
  workId: string,
  type: 'character' | 'location' | 'faction' | 'item' | 'world_rule',
  name: string,
  chapterIds: string[] = [],
  nowMs = localTime(2026, 12, 19, 10),
) {
  return createSettingEntity(
    testDb.db,
    {
      workId,
      type,
      name,
      aliases: [],
      tags: [],
      summary: '',
      details: '',
      chapterIds,
    },
    nowMs,
  )
}

describe('v0.4 setting library', () => {
  it('creates, edits, filters by list and validates entities without touching words', () => {
    const { workId, firstChapterId, secondChapterId, t0 } = seed()
    const before = getTodayStats(testDb.db, t0 + 20)
    const workUpdatedBefore = getWorkTree(testDb.db, workId)!.work.updatedAt
    const created = createSettingEntity(
      testDb.db,
      {
        workId,
        type: 'character',
        name: '  林昭  ',
        aliases: ['长夜行者', '长夜行者', '阿昭'],
        tags: ['主角', '主角', '北境'],
        summary: '摘要',
        details: '第一行\n第二行',
        chapterIds: [secondChapterId, firstChapterId, secondChapterId],
      },
      t0 + 10,
    )
    expect(created.name).toBe('林昭')
    expect(created.aliases).toEqual(['长夜行者', '阿昭'])
    expect(created.tags).toEqual(['主角', '北境'])
    expect(created.details).toBe('第一行\n第二行')
    expect(created.chapterIds).toEqual([firstChapterId, secondChapterId])
    expect(listSettingEntities(testDb.db, workId)).toHaveLength(1)

    const updated = updateSettingEntity(
      testDb.db,
      {
        entityId: created.id,
        type: 'character',
        name: '林昭',
        aliases: ['长夜行者'],
        tags: ['主角'],
        summary: '新摘要',
        details: '',
        chapterIds: [firstChapterId],
      },
      t0 + 11,
    )
    expect(updated.id).toBe(created.id)
    expect(updated.type).toBe('character')
    expect(updated.summary).toBe('新摘要')
    expect(updated.chapterIds).toEqual([firstChapterId])
    expect(getSettingEntity(testDb.db, created.id).name).toBe('林昭')

    const place = entity(workId, 'location', '雾港')
    expect(place.type).toBe('location')
    expect(getTodayStats(testDb.db, t0 + 20)).toEqual(before)
    expect(getWorkTree(testDb.db, workId)!.work.updatedAt).toBe(workUpdatedBefore)

    expect(() =>
      createSettingEntity(
        testDb.db,
        {
          workId,
          type: 'character',
          name: '',
          aliases: [],
          tags: [],
          summary: '',
          details: '',
          chapterIds: [],
        },
        t0 + 12,
      ),
    ).toThrow(/请输入名称/)
    expect(() =>
      createSettingEntity(
        testDb.db,
        {
          workId,
          type: 'character',
          name: '超限',
          aliases: [],
          tags: Array.from({ length: 21 }, (_, index) => `tag${index}`),
          summary: '',
          details: '',
          chapterIds: [],
        },
        t0 + 12,
      ),
    ).toThrow(/最多添加 20 个标签/)
    deleteSettingEntity(testDb.db, created.id)
    expect(listSettingEntities(testDb.db, workId).map((item) => item.id)).toEqual([place.id])
  })

  it('manages undirected relationships, rejects duplicates and cascades on entity deletion', () => {
    const { workId, t0 } = seed()
    const a = entity(workId, 'character', '林昭')
    const b = entity(workId, 'character', '沈砚')
    const place = entity(workId, 'location', '雾港')

    const created = createCharacterRelationship(
      testDb.db,
      { workId, characterAId: a.id, characterBId: b.id, name: ' 师徒 ', description: '说明' },
      t0 + 10,
    )
    expect(created.name).toBe('师徒')
    expect([created.characterAId, created.characterBId].sort()).toEqual([a.id, b.id].sort())

    expect(() =>
      createCharacterRelationship(
        testDb.db,
        { workId, characterAId: b.id, characterBId: a.id, name: '师徒', description: '' },
        t0 + 11,
      ),
    ).toThrow(/已有同名关系/)
    expect(() =>
      createCharacterRelationship(
        testDb.db,
        { workId, characterAId: a.id, characterBId: place.id, name: '错误', description: '' },
        t0 + 11,
      ),
    ).toThrow(/人物或生物/)
    const second = createCharacterRelationship(
      testDb.db,
      { workId, characterAId: b.id, characterBId: a.id, name: '同窗', description: '' },
      t0 + 12,
    )
    expect(listCharacterRelationships(testDb.db, workId)).toHaveLength(2)

    const edited = updateCharacterRelationship(
      testDb.db,
      { relationshipId: created.id, characterAId: a.id, characterBId: b.id, name: '师父', description: '新说明' },
      t0 + 13,
    )
    expect(edited.name).toBe('师父')
    deleteCharacterRelationship(testDb.db, second.id)
    expect(listCharacterRelationships(testDb.db, workId)).toHaveLength(1)

    deleteSettingEntity(testDb.db, b.id)
    expect(listCharacterRelationships(testDb.db, workId)).toHaveLength(0)
    expect(listSettingEntities(testDb.db, workId).map((item) => item.id).sort()).toEqual([a.id, place.id].sort())
  })

  it('reorders timeline manually and hides/restores/clears chapter links per lifecycle', () => {
    const { workId, firstChapterId, secondChapterId, t0 } = seed()
    const first = createTimelineEvent(
      testDb.db,
      { workId, title: '雪落之夜', timeLabel: '十年前', description: '第一件事', chapterIds: [firstChapterId] },
      t0 + 10,
    )
    const second = createTimelineEvent(
      testDb.db,
      { workId, title: '王冠真相', timeLabel: '', description: '第二件事', chapterIds: [secondChapterId] },
      t0 + 11,
    )
    expect(listTimelineEvents(testDb.db, workId).map((event) => event.title)).toEqual(['雪落之夜', '王冠真相'])
    expect(() =>
      reorderTimelineEvents(testDb.db, workId, [second.id], t0 + 12),
    ).toThrow(/已过期/)
    const reordered = reorderTimelineEvents(testDb.db, workId, [second.id, first.id], t0 + 12)
    expect(reordered.map((event) => event.id)).toEqual([second.id, first.id])
    expect(reordered.map((event) => event.sortOrder)).toEqual([0, 1])

    const entity = createSettingEntity(
      testDb.db,
      { workId, type: 'item', name: '王冠', aliases: [], tags: [], summary: '', details: '', chapterIds: [firstChapterId] },
      t0 + 13,
    )
    expect(listSettingLibraryForChapter(testDb.db, firstChapterId)).toMatchObject({
      entities: [{ id: entity.id, name: '王冠' }],
      timelineEvents: [{ id: first.id, title: '雪落之夜' }],
    })
    const updated = updateTimelineEvent(
      testDb.db,
      { eventId: first.id, title: '雪落之夜', timeLabel: '十年前', description: '改', chapterIds: [firstChapterId] },
      t0 + 14,
    )
    expect(updated.sortOrder).toBe(1)
    expect(updated.title).toBe('雪落之夜')

    deleteChapter(testDb.db, firstChapterId, t0 + 15)
    expect(getSettingEntity(testDb.db, entity.id).chapterIds).toEqual([])
    expect(listTimelineEvents(testDb.db, workId).find((event) => event.id === first.id)!.chapterIds).toEqual([])
    restoreTrashItem(testDb.db, 'chapter', firstChapterId, t0 + 16)
    expect(listSettingLibraryForChapter(testDb.db, firstChapterId).entities.map((item) => item.id)).toEqual([entity.id])
    expect(listTimelineEvents(testDb.db, workId).find((event) => event.id === first.id)!.chapterIds).toEqual([firstChapterId])

    deleteChapter(testDb.db, firstChapterId, t0 + 17)
    permanentlyDeleteTrashItem(testDb.db, 'chapter', firstChapterId)
    expect(getSettingEntity(testDb.db, entity.id).chapterIds).toEqual([])
    expect(getSettingEntity(testDb.db, entity.id).details).toBe('')
    deleteTimelineEvent(testDb.db, second.id)
    expect(listTimelineEvents(testDb.db, workId)).toHaveLength(1)

    deleteWork(testDb.db, workId, t0 + 18)
    expect(() => listSettingEntities(testDb.db, workId)).toThrow(/作品/)
    restoreTrashItem(testDb.db, 'work', workId, t0 + 19)
    expect(listSettingEntities(testDb.db, workId).map((item) => item.id)).toEqual([entity.id])
  })

  it('round-trips v3 settings through a work package', async () => {
    const { workId, firstChapterId, secondChapterId, t0 } = seed()
    const a = createSettingEntity(
      testDb.db,
      { workId, type: 'character', name: '林昭', aliases: ['长夜行者'], tags: ['主角'], summary: '摘要', details: '详情', chapterIds: [firstChapterId, secondChapterId] },
      t0 + 10,
    )
    const b = entity(workId, 'character', '沈砚')
    createCharacterRelationship(
      testDb.db,
      { workId, characterAId: a.id, characterBId: b.id, name: '师徒', description: '说明' },
      t0 + 11,
    )
    createTimelineEvent(
      testDb.db,
      { workId, title: '雪落之夜', timeLabel: '十年前', description: '', chapterIds: [firstChapterId] },
      t0 + 12,
    )
    const exported = buildWorkPackageForExport(testDb.db, workId, t0 + 13, '0.4.0')
    const packagePath = join(testDb.dir, '长夜行.stardraft')
    writeFileSync(packagePath, exported.data)
    const fresh = createTestDatabase()
    try {
      const batch = await createWorkPackageBatchFromFile(packagePath, t0 + 14)
      const imported = commitWorkPackageImport(fresh.db, batch.batchId, t0 + 15)
      const importedEntities = listSettingEntities(fresh.db, imported.id)
      expect(importedEntities.map((item) => item.name).sort()).toEqual(['林昭', '沈砚'].sort())
      const importedLin = importedEntities.find((item) => item.name === '林昭')!
      expect(importedLin.aliases).toEqual(['长夜行者'])
      expect(importedLin.tags).toEqual(['主角'])
      expect(getSettingEntity(fresh.db, importedLin.id).details).toBe('详情')
      expect(getSettingEntity(fresh.db, importedLin.id).chapterIds).toHaveLength(2)
      expect(listCharacterRelationships(fresh.db, imported.id)).toMatchObject([{ name: '师徒', description: '说明' }])
      expect(listTimelineEvents(fresh.db, imported.id)).toMatchObject([{ title: '雪落之夜', timeLabel: '十年前', sortOrder: 0 }])
      expect(listSettingLibraryForChapter(fresh.db, getWorkTree(fresh.db, imported.id)!.volumes[0]!.chapters[0]!.id).entities).toHaveLength(1)
      cancelWorkPackageBatch(batch.batchId)
    } finally {
      fresh.close()
    }
  })
})
