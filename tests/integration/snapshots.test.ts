import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { workInputSchema } from '@shared/schemas'
import type { PmDoc } from '@shared/types'
import { getChapterRow, getWorkTree } from '../../src/main/db/repositories'
import { createChapter, deleteChapter, saveDraft } from '../../src/main/services/chapters'
import {
  createManualSnapshot,
  getSnapshot,
  listSnapshots,
  restoreSnapshot,
} from '../../src/main/services/snapshots'
import { getTodayStats } from '../../src/main/services/stats'
import { createWork } from '../../src/main/services/works'
import { createTestDatabase, localTime, type TestDatabase } from './helpers'

function doc(...paragraphs: string[]): PmDoc {
  return {
    type: 'doc',
    content: paragraphs.map((text) => ({
      type: 'paragraph',
      content: lengthCheck(text) ? undefined : [{ type: 'text', text }],
    })),
  }
}

function lengthCheck(text: string): boolean {
  return text.length === 0
}

let testDb: TestDatabase

beforeEach(() => {
  testDb = createTestDatabase()
})

afterEach(() => {
  testDb.close()
})

function seed() {
  const time = localTime(2026, 12, 18, 9)
  const tree = createWork(
    testDb.db,
    workInputSchema.parse({ title: '长夜行', genre: null, synopsis: '', targetWords: null }),
    time,
  )
  return {
    workId: tree.work.id,
    volumeId: tree.volumes[0]!.id,
    chapterId: tree.volumes[0]!.chapters[0]!.id,
  }
}

describe('chapter snapshots', () => {
  it('creates the first auto snapshot on first non-empty save, avoids duplicates, and honors thresholds', () => {
    const { chapterId } = seed()
    const t0 = localTime(2026, 12, 18, 10)
    const first = saveDraft(testDb.db, { chapterId, title: '新章节', content: doc('一二三四五') }, t0)
    expect(first.autoSnapshot).toEqual({ created: true, warning: null })
    expect(listSnapshots(testDb.db, chapterId)).toHaveLength(1)
    expect(listSnapshots(testDb.db, chapterId)[0]).toMatchObject({ kind: 'auto', wordCount: 5 })

    const duplicate = saveDraft(testDb.db, { chapterId, title: '新章节', content: doc('一二三四五') }, t0 + 60_000)
    expect(duplicate.changed).toBe(false)
    expect(duplicate.autoSnapshot.created).toBe(false)
    expect(listSnapshots(testDb.db, chapterId)).toHaveLength(1)

    const small = saveDraft(testDb.db, { chapterId, title: '新章节', content: doc('一二三四五六七') }, t0 + 2 * 60_000)
    expect(small.autoSnapshot.created).toBe(false)

    const big = saveDraft(
      testDb.db,
      { chapterId, title: '新章节', content: doc('字'.repeat(205)) },
      t0 + 3 * 60_000,
    )
    expect(big.autoSnapshot.created).toBe(true)
    expect(listSnapshots(testDb.db, chapterId)).toHaveLength(2)
  })

  it('creates a time-triggered snapshot from a title-only change after ten minutes', () => {
    const { chapterId } = seed()
    const t0 = localTime(2026, 12, 18, 10)
    saveDraft(testDb.db, { chapterId, title: '旧题', content: doc('正文') }, t0)
    const retitled = saveDraft(
      testDb.db,
      { chapterId, title: '新题', content: doc('正文') },
      t0 + 10 * 60_000,
    )
    expect(retitled.autoSnapshot.created).toBe(true)
    expect(listSnapshots(testDb.db, chapterId)[0]?.title).toBe('新题')
  })

  it('keeps only 30 automatic snapshots per chapter and never auto-deletes manual or pre-restore snapshots', () => {
    const { chapterId } = seed()
    const t0 = localTime(2026, 12, 18, 10)
    saveDraft(testDb.db, { chapterId, title: '新章节', content: doc('起') }, t0)
    const manual = createManualSnapshot(testDb.db, chapterId, ' 重要版本 ', t0 + 1)
    expect(manual.note).toBe('重要版本')
    for (let index = 2; index <= 36; index += 1) {
      const result = saveDraft(
        testDb.db,
        { chapterId, title: '新章节', content: doc('字'.repeat(index * 10)) },
        t0 + index * 10 * 60_000,
      )
      expect(result.autoSnapshot.created).toBe(true)
    }
    const snapshots = listSnapshots(testDb.db, chapterId)
    expect(snapshots.filter((snapshot) => snapshot.kind === 'auto')).toHaveLength(30)
    expect(snapshots.some((snapshot) => snapshot.id === manual.id)).toBe(true)
  })

  it('creates manual snapshots from the saved chapter and validates notes', () => {
    const { chapterId } = seed()
    const t0 = localTime(2026, 12, 18, 10)
    saveDraft(testDb.db, { chapterId, title: '雪落', content: doc('正文') }, t0)
    const manual = createManualSnapshot(testDb.db, chapterId, null, t0 + 5000)
    expect(manual).toMatchObject({ kind: 'manual', title: '雪落', wordCount: 2, note: null })
    expect(getSnapshot(testDb.db, manual.id).content).toEqual(doc('正文'))
    expect(() => createManualSnapshot(testDb.db, chapterId, '字'.repeat(101), t0 + 6000)).toThrowError(/100/)
  })

  it('restores snapshot content atomically, records a pre-restore snapshot, and updates today delta', () => {
    const { chapterId, workId } = seed()
    const t0 = localTime(2026, 12, 18, 10)
    saveDraft(testDb.db, { chapterId, title: '旧题', content: doc('一二三四五') }, t0)
    const manual = createManualSnapshot(testDb.db, chapterId, '好版本', t0 + 1000)
    saveDraft(testDb.db, { chapterId, title: '当前题', content: doc('一二') }, t0 + 2000)
    expect(getTodayStats(testDb.db, t0 + 2000).words).toBe(2)

    const restored = restoreSnapshot(testDb.db, manual.id, t0 + 3000)
    expect(restored.chapter).toMatchObject({ title: '旧题', wordCount: 5 })
    expect(restored.chapter.content).toEqual(doc('一二三四五'))
    expect(restored.today.words).toBe(5)
    expect(restored.tree.work.wordCount).toBe(5)
    expect(getTodayStats(testDb.db, t0 + 3000).words).toBe(5)
    expect(listSnapshots(testDb.db, chapterId).some((snapshot) => snapshot.id === restored.preRestoreSnapshotId)).toBe(true)
    expect(getSnapshot(testDb.db, restored.preRestoreSnapshotId)).toMatchObject({ kind: 'pre_restore', title: '当前题', wordCount: 2 })

    const back = restoreSnapshot(testDb.db, restored.preRestoreSnapshotId, t0 + 4000)
    expect(back.chapter).toMatchObject({ title: '当前题', wordCount: 2 })
    expect(back.today.words).toBe(2)
    expect(getWorkTree(testDb.db, workId)?.work.wordCount).toBe(2)
  })

  it('does not let a snapshot failure roll back the saved chapter', () => {
    const { chapterId } = seed()
    const t0 = localTime(2026, 12, 18, 10)
    testDb.handle.sqlite.exec(
      "CREATE TRIGGER fail_snapshot BEFORE INSERT ON chapter_snapshots BEGIN SELECT RAISE(ABORT, 'snapshot failed'); END;",
    )
    const result = saveDraft(testDb.db, { chapterId, title: '已保存', content: doc('保存成功') }, t0)
    expect(result.changed).toBe(true)
    expect(result.autoSnapshot.created).toBe(false)
    expect(result.autoSnapshot.warning).not.toBeNull()
    expect(getChapterRow(testDb.db, chapterId)?.contentJson).toContain('保存成功')
    testDb.handle.sqlite.exec('DROP TRIGGER fail_snapshot')
  })

  it('marks snapshots of a soft-deleted chapter as not found until it is restored', () => {
    const { chapterId, volumeId } = seed()
    const t0 = localTime(2026, 12, 18, 10)
    saveDraft(testDb.db, { chapterId, title: '新章节', content: doc('正文') }, t0)
    const manual = createManualSnapshot(testDb.db, chapterId, null, t0 + 1000)
    createChapter(testDb.db, volumeId, t0 + 2000)
    deleteChapter(testDb.db, chapterId, t0 + 3000)
    expect(() => listSnapshots(testDb.db, chapterId)).toThrowError(/不存在/)
    expect(() => getSnapshot(testDb.db, manual.id)).toThrowError(/不存在/)
  })
})
