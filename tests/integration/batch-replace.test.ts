import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { PmDoc } from '@shared/types'
import { saveDraft, createChapter } from '../../src/main/services/chapters'
import { saveChapterOutline, saveWorkOutline } from '../../src/main/services/outlines'
import { createWork } from '../../src/main/services/works'
import { getTodayStats } from '../../src/main/services/stats'
import {
  applyBatchReplaceChunk,
  prepareBatchReplace,
  previewBatchReplace,
  undoBatchReplace,
} from '../../src/main/services/batchReplace'
import { getChapterContent } from '../../src/main/db/repositories'
import * as schema from '../../src/main/db/schema'
import { createTestDatabase, localTime, type TestDatabase } from './helpers'

let testDb: TestDatabase

beforeEach(() => {
  testDb = createTestDatabase()
})

afterEach(() => {
  testDb.close()
})

function doc(...paragraphs: string[]): PmDoc {
  return {
    type: 'doc',
    content: paragraphs.map((text) => ({ type: 'paragraph', content: [{ type: 'text', text }] })),
  }
}

const options = { caseSensitive: false, regex: false }

function seed(): { workId: string; chapterId: string } {
  const tree = createWork(
    testDb.db,
    { title: '长夜行', genre: null, synopsis: '', targetWords: null },
    localTime(2026, 12, 23, 9),
  )
  const workId = tree.work.id
  const chapterId = tree.volumes[0]!.chapters[0]!.id
  saveDraft(
    testDb.db,
    { chapterId, title: '雪落', content: doc('石牙站在雪里。', '石牙没有回头。') },
    localTime(2026, 12, 23, 9, 1),
  )
  saveWorkOutline(testDb.db, workId, '石牙的来历', localTime(2026, 12, 23, 9, 2))
  return { workId, chapterId }
}

function scopeAll(): Parameters<typeof previewBatchReplace>[1]['scope'] {
  return {
    workOutline: true,
    chapterOutlines: true,
    settingLibrary: null,
    storyBible: null,
    materials: false,
    chapterBody: 'all',
  }
}

describe('batch replace service', () => {
  it('previews without writing anything', () => {
    const { workId, chapterId } = seed()
    const before = getChapterContent(testDb.db, chapterId)
    const counts = {
      chapters: testDb.db.select().from(schema.chapters).all().length,
      snapshots: testDb.db.select().from(schema.chapterSnapshots).all().length,
    }

    const preview = previewBatchReplace(testDb.db, {
      workId,
      query: '石牙',
      replacement: '石牙子',
      options,
      scope: scopeAll(),
    })

    expect(preview.totalHits).toBe(3)
    expect(preview.chapterCount).toBe(1)
    expect(preview.chapterIds).toEqual([chapterId])
    expect(preview.textTargets.map((target) => target.kind)).toContain('work_outline')
    expect(getChapterContent(testDb.db, chapterId)).toEqual(before)
    expect(testDb.db.select().from(schema.chapterSnapshots).all().length).toBe(counts.snapshots)
  })

  it('applies one chunk, keeps daily stats untouched and records a batch snapshot', async () => {
    const { workId, chapterId } = seed()
    const statsBefore = getTodayStats(testDb.db, localTime(2026, 12, 23, 10))
    const preview = previewBatchReplace(testDb.db, {
      workId,
      query: '石牙',
      replacement: '石牙子',
      options,
      scope: scopeAll(),
    })
    const { batchId } = await prepareBatchReplace(testDb.dir, localTime(2026, 12, 23, 10, 1))

    const applied = await applyBatchReplaceChunk(
      testDb.db,
      testDb.dir,
      {
        workId,
        batchId,
        query: '石牙',
        replacement: '石牙子',
        options,
        chapterIds: preview.chapterIds,
        textTargets: preview.textTargets,
      },
      localTime(2026, 12, 23, 10, 2),
    )

    expect(applied.chaptersDone).toBe(1)
    expect(applied.hits).toBe(2)
    const chapter = getChapterContent(testDb.db, chapterId)
    expect(chapter?.content.content?.[0]?.content?.[0]?.text).toBe('石牙子站在雪里。')
    expect(getTodayStats(testDb.db, localTime(2026, 12, 23, 10)).words).toBe(statsBefore.words)

    const snapshots = testDb.db.select().from(schema.chapterSnapshots).all()
    expect(snapshots.some((snapshot) => snapshot.note === `批量替换前 · ${batchId}`)).toBe(true)

    const workRow = testDb.db.select().from(schema.works).all()[0]!
    expect(workRow.outline).toBe('石牙子的来历')
  })

  it('limits the scope to one chapter: only its body and chapter outline change', async () => {
    const tree = createWork(
      testDb.db,
      { title: '长夜行', genre: null, synopsis: '', targetWords: null },
      localTime(2026, 12, 23, 9),
    )
    const workId = tree.work.id
    const volumeId = tree.volumes[0]!.id
    const firstId = tree.volumes[0]!.chapters[0]!.id
    saveDraft(
      testDb.db,
      { chapterId: firstId, title: '雪落', content: doc('石牙站在雪里。') },
      localTime(2026, 12, 23, 9, 1),
    )
    saveChapterOutline(testDb.db, firstId, '石牙登场', localTime(2026, 12, 23, 9, 2))
    const second = createChapter(testDb.db, volumeId, localTime(2026, 12, 23, 9, 3))
    const secondId = second.activeChapterId!
    saveDraft(
      testDb.db,
      { chapterId: secondId, title: '归人', content: doc('石牙没有回头。') },
      localTime(2026, 12, 23, 9, 4),
    )
    saveChapterOutline(testDb.db, secondId, '石牙离开', localTime(2026, 12, 23, 9, 5))
    saveWorkOutline(testDb.db, workId, '石牙的来历', localTime(2026, 12, 23, 9, 6))

    const preview = previewBatchReplace(testDb.db, {
      workId,
      query: '石牙',
      replacement: '石牙子',
      options,
      scope: {
        workOutline: false,
        chapterOutlines: true,
        settingLibrary: null,
        storyBible: null,
        materials: false,
        chapterBody: 'selected',
        chapterIds: [secondId],
      },
    })

    // 只有当前章：正文 1 处 + 章节大纲 1 处；作品大纲和另一章都不在命中里。
    expect(preview.totalHits).toBe(2)
    expect(preview.chapterIds).toEqual([secondId])
    expect(preview.textTargets.map((target) => target.id)).toEqual([secondId])

    const { batchId } = await prepareBatchReplace(testDb.dir, localTime(2026, 12, 23, 10, 1))
    await applyBatchReplaceChunk(
      testDb.db,
      testDb.dir,
      {
        workId,
        batchId,
        query: '石牙',
        replacement: '石牙子',
        options,
        chapterIds: preview.chapterIds,
        textTargets: preview.textTargets,
      },
      localTime(2026, 12, 23, 10, 2),
    )

    const rows = testDb.db.select().from(schema.chapters).all()
    const firstRow = rows.find((row) => row.id === firstId)!
    const secondRow = rows.find((row) => row.id === secondId)!
    expect(firstRow.outline).toBe('石牙登场')
    expect(firstRow.contentJson).toContain('石牙站在雪里。')
    expect(secondRow.outline).toBe('石牙子离开')
    expect(secondRow.contentJson).toContain('石牙子没有回头。')
    expect(testDb.db.select().from(schema.works).all()[0]!.outline).toBe('石牙的来历')
  })

  it('undoes the batch: chapters and text fields come back byte-for-byte', async () => {
    const { workId, chapterId } = seed()
    const originalChapter = getChapterContent(testDb.db, chapterId)
    const preview = previewBatchReplace(testDb.db, {
      workId,
      query: '石牙',
      replacement: '石牙子',
      options,
      scope: scopeAll(),
    })
    const { batchId } = await prepareBatchReplace(testDb.dir, localTime(2026, 12, 23, 10, 1))
    await applyBatchReplaceChunk(
      testDb.db,
      testDb.dir,
      {
        workId,
        batchId,
        query: '石牙',
        replacement: '石牙子',
        options,
        chapterIds: preview.chapterIds,
        textTargets: preview.textTargets,
      },
      localTime(2026, 12, 23, 10, 2),
    )

    const undone = await undoBatchReplace(testDb.db, testDb.dir, batchId, localTime(2026, 12, 23, 10, 3))

    expect(undone.chaptersRestored).toBe(1)
    expect(undone.textFieldsRestored).toBeGreaterThan(0)
    expect(getChapterContent(testDb.db, chapterId)?.content).toEqual(originalChapter?.content)
    expect(testDb.db.select().from(schema.works).all()[0]!.outline).toBe('石牙的来历')
    expect(testDb.db.select().from(schema.chapterSnapshots).all().some((snapshot) => snapshot.kind === 'pre_restore')).toBe(true)
    const sidecarDir = join(testDb.dir, 'batch-undo')
    if (existsSync(sidecarDir)) {
      expect(readdirSync(sidecarDir).filter((name) => name.includes(batchId))).toHaveLength(0)
    }
  })
})
