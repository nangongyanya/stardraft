import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { workInputSchema } from '@shared/schemas'
import { getChapterRow, getWorkTree } from '../../src/main/db/repositories'
import { createWork } from '../../src/main/services/works'
import { createChapter, saveDraft } from '../../src/main/services/chapters'
import { getTodayStats } from '../../src/main/services/stats'
import {
  createVolume,
  deleteVolume,
  renameVolume,
  reorderVolumes,
} from '../../src/main/services/volumes'
import { createTestDatabase, localTime, type TestDatabase } from './helpers'

const input = workInputSchema.parse({
  title: '长夜行',
  genre: null,
  synopsis: '',
  targetWords: null,
})

let testDb: TestDatabase

beforeEach(() => {
  testDb = createTestDatabase()
})

afterEach(() => {
  testDb.close()
})

function seed(): { workId: string; firstVolumeId: string; firstChapterId: string } {
  const tree = createWork(testDb.db, input, localTime(2026, 11, 18, 9))
  return {
    workId: tree.work.id,
    firstVolumeId: tree.volumes[0]!.id,
    firstChapterId: tree.volumes[0]!.chapters[0]!.id,
  }
}

describe('volumes service', () => {
  it('appends a default new volume and refreshes the work order timestamp', () => {
    const { workId } = seed()
    const tree = createVolume(testDb.db, workId, localTime(2026, 11, 18, 10))

    expect(tree.volumes.map((volume) => volume.title)).toEqual(['第一卷', '新卷'])
    expect(tree.work.updatedAt).toBe(localTime(2026, 11, 18, 10))
    expect(tree.activeChapterId).not.toBeNull()
  })

  it('renames a volume and updates both tree title and work timestamp', () => {
    const { firstVolumeId } = seed()
    const tree = renameVolume(testDb.db, firstVolumeId, '上卷', localTime(2026, 11, 18, 11))

    expect(tree.volumes[0]).toMatchObject({ id: firstVolumeId, title: '上卷' })
    expect(tree.work.updatedAt).toBe(localTime(2026, 11, 18, 11))
  })

  it('deletes a non-last volume, cascading its chapters and clearing missing active state', () => {
    const { workId, firstVolumeId, firstChapterId } = seed()
    createVolume(testDb.db, workId, localTime(2026, 11, 18, 10))

    const tree = deleteVolume(testDb.db, firstVolumeId, localTime(2026, 11, 18, 11))
    expect(tree.volumes.map((volume) => volume.title)).toEqual(['新卷'])
    expect(tree.activeChapterId).toBeNull()
    expect(tree.work.wordCount).toBe(0)
    expect(getWorkTree(testDb.db, workId)?.volumes[0]?.chapters).toEqual([])
    expect(getChapterRow(testDb.db, firstChapterId)).toBeNull()
  })

  it('subtracts all chapter words in the deleted volume from today', () => {
    const { workId, firstVolumeId, firstChapterId } = seed()
    const secondChapterId = createChapter(
      testDb.db,
      firstVolumeId,
      localTime(2026, 11, 18, 10),
    ).activeChapterId!
    const savedAt = localTime(2026, 11, 18, 10)
    saveDraft(
      testDb.db,
      { chapterId: firstChapterId, title: '新章节', content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: '一二三四五六' }] }] } },
      savedAt,
    )
    saveDraft(
      testDb.db,
      { chapterId: secondChapterId, title: '新章节', content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: '七八九十' }] }] } },
      savedAt,
    )
    expect(getTodayStats(testDb.db, savedAt).words).toBe(10)

    createVolume(testDb.db, workId, localTime(2026, 11, 18, 10))
    const tree = deleteVolume(testDb.db, firstVolumeId, localTime(2026, 11, 18, 11))

    expect(tree.work.wordCount).toBe(0)
    expect(getTodayStats(testDb.db, localTime(2026, 11, 18, 11)).words).toBe(0)
  })

  it('refuses to delete the last remaining volume', () => {
    const { workId, firstVolumeId } = seed()
    expect(() => deleteVolume(testDb.db, firstVolumeId, localTime(2026, 11, 18, 11))).toThrowError(
      /至少需要一个卷/,
    )
    expect(getWorkTree(testDb.db, workId)?.volumes).toHaveLength(1)
  })

  it('reorders volumes by a complete permutation and rejects stale or partial lists', () => {
    const { workId, firstVolumeId } = seed()
    const second = createVolume(testDb.db, workId, localTime(2026, 11, 18, 10))
    const secondVolumeId = second.volumes[1]!.id

    const reordered = reorderVolumes(
      testDb.db,
      workId,
      [secondVolumeId, firstVolumeId],
      localTime(2026, 11, 18, 11),
    )
    expect(reordered.volumes.map((volume) => volume.id)).toEqual([secondVolumeId, firstVolumeId])

    expect(() =>
      reorderVolumes(testDb.db, workId, [secondVolumeId], localTime(2026, 11, 18, 12)),
    ).toThrowError(/排序/)
    expect(() =>
      reorderVolumes(
        testDb.db,
        workId,
        [secondVolumeId, secondVolumeId],
        localTime(2026, 11, 18, 12),
      ),
    ).toThrowError(/排序/)
    expect(getWorkTree(testDb.db, workId)?.volumes.map((volume) => volume.id)).toEqual([
      secondVolumeId,
      firstVolumeId,
    ])
  })

  it('reports missing works, volumes and invalid inputs', () => {
    const missing = '00000000-0000-4000-8000-000000000000'
    expect(() => createVolume(testDb.db, missing, Date.now())).toThrowError(/不存在/)
    expect(() => renameVolume(testDb.db, missing, '卷', Date.now())).toThrowError(/不存在/)
    expect(() => deleteVolume(testDb.db, missing, Date.now())).toThrowError(/不存在/)
    expect(() => reorderVolumes(testDb.db, missing, [], Date.now())).toThrowError(/不存在/)
  })
})
