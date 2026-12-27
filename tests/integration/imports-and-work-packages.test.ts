import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { strFromU8, unzipSync } from 'fflate'
import { workInputSchema } from '@shared/schemas'
import { getWorkTree, listWorkSummaries } from '../../src/main/db/repositories'
import { createWork, listWorks } from '../../src/main/services/works'
import { createChapter, saveDraft } from '../../src/main/services/chapters'
import {
  cancelTextImportBatch,
  commitTextImport,
  createSplitPreviewBatch,
} from '../../src/main/services/imports'
import type { ImportSplitRules } from '@shared/types'
import {
  buildReadablePackageForExport,
  buildWorkPackageForExport,
  cancelWorkPackageBatch,
  commitWorkPackageImport,
  createWorkPackageBatchFromFile,
} from '../../src/main/services/workPackages'
import { parseWorkPackage } from '../../src/core/work-package'
import { getTodayStats } from '../../src/main/services/stats'
import { saveChapterOutline, saveWorkOutline, setChapterStatus } from '../../src/main/services/outlines'
import { createPlotThread, getPlotThread, listPlotThreads } from '../../src/main/services/plotThreads'
import { createTestDatabase, localTime, type TestDatabase } from './helpers'

const input = workInputSchema.parse({
  title: '长夜行',
  genre: '玄幻',
  synopsis: '一句简介',
  targetWords: 100000,
})

let testDb: TestDatabase
let filesDir: string

beforeEach(() => {
  testDb = createTestDatabase()
  filesDir = mkdtempSync(join(tmpdir(), 'stardraft-import-test-'))
})

afterEach(() => {
  testDb.close()
  rmSync(filesDir, { recursive: true, force: true, maxRetries: 3 })
})

function writeText(name: string, text: string): string {
  const path = join(filesDir, name)
  writeFileSync(path, text, 'utf8')
  return path
}

const NO_RULES: ImportSplitRules = {
  heading: null,
  separator: null,
}

describe('TXT/Markdown import service', () => {
  it('previews files, imports one chapter per file in chosen order, and adds today words', async () => {
    const t0 = localTime(2026, 12, 18, 10)
    const tree = createWork(testDb.db, input, t0)
    const volumeId = tree.volumes[0]!.id
    const originalId = tree.activeChapterId!
    saveDraft(testDb.db, { chapterId: originalId, title: '原章节', content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: '原文五字' }] }] } }, t0)
    const firstPath = writeText('01-开篇.txt', '一二三四五\n六七八\n')
    const secondPath = writeText('02-后记.md', '九十一二')

    const picked = await createSplitPreviewBatch(
      testDb.db,
      [firstPath, secondPath],
      NO_RULES,
      volumeId,
      t0 + 1000,
    )
    expect(picked.files.map((file) => [file.fileName, file.candidates.length])).toEqual([
      ['01-开篇.txt', 1],
      ['02-后记.md', 1],
    ])
    expect(picked.files.map((file) => file.candidates[0]?.wordCount)).toEqual([8, 4])
    expect(picked.files.every((file) => file.error === undefined)).toBe(true)

    const orderedItems = [
      { candidateId: picked.files[1]!.candidates[0]!.candidateId, title: '' },
      { candidateId: picked.files[0]!.candidates[0]!.candidateId, title: '' },
    ]
    const result = commitTextImport(
      testDb.db,
      {
        batchId: picked.batchId,
        volumeId,
        items: orderedItems,
        conflict: 'append',
      },
      t0 + 2000,
    )
    expect(result.importedChapterIds).toHaveLength(2)
    expect(result.tree.volumes[0]?.chapters.map((chapter) => chapter.title)).toEqual([
      '原章节',
      '02-后记',
      '01-开篇',
    ])
    expect(result.tree.volumes[0]?.chapters.map((chapter) => chapter.wordCount)).toEqual([4, 4, 8])
    expect(result.today.words).toBe(16)
    expect(result.importedChapterIds[0]).not.toBe(result.importedChapterIds[1])
    expect(getTodayStats(testDb.db, t0 + 2000).words).toBe(16)
  })

  it('reports invalid files per row and requires a live batch to commit', async () => {
    const t0 = localTime(2026, 12, 18, 10)
    const tree = createWork(testDb.db, input, t0)
    const volumeId = tree.volumes[0]!.id
    const badEncoding = join(filesDir, 'bad.txt')
    writeFileSync(badEncoding, new Uint8Array([0xff, 0xfe, 0xfd]))
    const empty = writeText('empty.md', '  \n\t')
    const good = writeText('good.txt', '正文')
    const batch = await createSplitPreviewBatch(
      testDb.db,
      [badEncoding, empty, good],
      NO_RULES,
      volumeId,
      t0,
    )
    expect(batch.files.map((file) => file.error?.code)).toEqual(['encoding', 'empty', undefined])
    const goodItem = {
      candidateId: batch.files[2]!.candidates[0]!.candidateId,
      title: '',
    }

    cancelTextImportBatch(batch.batchId)
    expect(() =>
      commitTextImport(
        testDb.db,
        { batchId: batch.batchId, volumeId, items: [goodItem], conflict: 'append' },
        t0 + 1000,
      ),
    ).toThrowError(/失效/)
    expect(getWorkTree(testDb.db, tree.work.id)?.volumes[0]?.chapters).toHaveLength(1)
  })

  it('rolls back the whole batch if any chapter insert fails', async () => {
    const t0 = localTime(2026, 12, 18, 10)
    const tree = createWork(testDb.db, input, t0)
    const volumeId = tree.volumes[0]!.id
    saveDraft(testDb.db, { chapterId: tree.activeChapterId!, title: '原章节', content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: '一' }] }] } }, t0)
    const first = writeText('a.txt', '甲')
    const second = writeText('b.txt', '乙')
    const batch = await createSplitPreviewBatch(
      testDb.db,
      [first, second],
      NO_RULES,
      volumeId,
      t0,
    )
    const items = batch.files.map((file) => ({
      candidateId: file.candidates[0]!.candidateId,
      title: '',
    }))
    // Existing chapter is sort order 0; fail the second imported chapter (sort order 2).
    testDb.handle.sqlite.exec(
      "CREATE TRIGGER fail_second_import BEFORE INSERT ON chapters WHEN NEW.sort_order = 2 BEGIN SELECT RAISE(ABORT, 'boom'); END;",
    )
    expect(() =>
      commitTextImport(
        testDb.db,
        { batchId: batch.batchId, volumeId, items, conflict: 'append' },
        t0 + 1000,
      ),
    ).toThrow()
    expect(getWorkTree(testDb.db, tree.work.id)?.volumes[0]?.chapters).toHaveLength(1)
    expect(getTodayStats(testDb.db, t0 + 1000).words).toBe(1)
    testDb.handle.sqlite.exec('DROP TRIGGER fail_second_import')
  })
})

describe('work package import/export', () => {
  function seedForPackage() {
    const t0 = localTime(2026, 12, 18, 10)
    const tree = createWork(testDb.db, input, t0)
    const workId = tree.work.id
    const firstVolumeId = tree.volumes[0]!.id
    const firstChapterId = tree.activeChapterId!
    saveDraft(testDb.db, { chapterId: firstChapterId, title: '雪落', content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: '第一段' }] }] } }, t0 + 1)
    const secondChapterId = createChapter(testDb.db, firstVolumeId, t0 + 2).activeChapterId!
    saveDraft(testDb.db, { chapterId: secondChapterId, title: '归人', content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: '第二段' }] }] } }, t0 + 3)
    return { workId, firstChapterId, secondChapterId }
  }

  it('exports only current active content and round-trips it into a fresh data directory', async () => {
    const { workId, secondChapterId } = seedForPackage()
    // Move one chapter to trash before export: it must not be in the package.
    const { deleteChapter } = await import('../../src/main/services/chapters')
    deleteChapter(testDb.db, secondChapterId, localTime(2026, 12, 18, 11))
    const exported = buildWorkPackageForExport(testDb.db, workId, 5000, '0.2.0')
    expect(exported.defaultFileName).toBe('长夜行.stardraft')
    const parsed = parseWorkPackage(exported.data)
    expect(parsed.version).toBe(6)
    if (parsed.version !== 6) throw new Error('expected v6 package')
    const payload = parsed.payload
    expect(payload.volumes[0]?.chapters.map((chapter) => chapter.title)).toEqual(['雪落'])

    const packagePath = join(filesDir, '长夜行.stardraft')
    writeFileSync(packagePath, exported.data)
    const freshDb = createTestDatabase()
    try {
      const batch = await createWorkPackageBatchFromFile(packagePath, 6000)
      expect(batch.preview).toMatchObject({
        title: '长夜行',
        volumeCount: 1,
        chapterCount: 1,
        wordCount: 3,
      })
      const imported = commitWorkPackageImport(freshDb.db, batch.batchId, 7000)
      expect(imported.title).toBe('长夜行')
      expect(listWorkSummaries(freshDb.db)).toHaveLength(1)
      const tree = getWorkTree(freshDb.db, imported.id)!
      expect(tree.work).toMatchObject({
        title: '长夜行',
        genre: '玄幻',
        synopsis: '一句简介',
        targetWords: 100000,
        wordCount: 3,
      })
      expect(tree.volumes[0]?.chapters.map((chapter) => chapter.title)).toEqual(['雪落'])
      expect(getTodayStats(freshDb.db, 7000).words).toBe(0)
      const duplicateBatch = await createWorkPackageBatchFromFile(packagePath, 8000)
      const duplicate = commitWorkPackageImport(freshDb.db, duplicateBatch.batchId, 8000)
      expect(duplicate.id).not.toBe(imported.id)
      expect(listWorkSummaries(freshDb.db)).toHaveLength(2)
    } finally {
      freshDb.close()
    }
  })

  it('exports the same data as a readable zip of plain Markdown files', () => {
    const { workId } = seedForPackage()
    const exported = buildReadablePackageForExport(testDb.db, workId, 5000, '2.0.1')
    expect(exported.defaultFileName).toBe('长夜行 可读包.zip')
    const entries = unzipSync(exported.data)
    expect(Object.keys(entries)).toEqual(
      expect.arrayContaining([
        '长夜行/说明.txt',
        '长夜行/作品信息.md',
        '长夜行/正文/01 第一卷/0001 雪落.md',
      ]),
    )
    const chapter = strFromU8(entries['长夜行/正文/01 第一卷/0001 雪落.md']!)
    expect(chapter).toContain('# 雪落')
    expect(chapter).toContain('> 草稿')
  })

  it('rejects a corrupt package without creating any work and lets a preview be cancelled', async () => {
    seedForPackage()
    const badPath = join(filesDir, 'bad.stardraft')
    writeFileSync(badPath, new Uint8Array([1, 2, 3]))
    await expect(createWorkPackageBatchFromFile(badPath, 1)).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    expect(listWorks(testDb.db)).toHaveLength(1)

    const exported = buildWorkPackageForExport(testDb.db, listWorks(testDb.db)[0]!.id, 5000, '0.2.0')
    const path = join(filesDir, 'ok.stardraft')
    writeFileSync(path, exported.data)
    const batch = await createWorkPackageBatchFromFile(path, 6000)
    cancelWorkPackageBatch(batch.batchId)
    expect(() => commitWorkPackageImport(testDb.db, batch.batchId, 7000)).toThrowError(/失效/)
    expect(listWorks(testDb.db)).toHaveLength(1)
  })

  it('carries v0.3 outlines, chapter statuses and linked plot threads in a v4 package', async () => {
    const { workId, firstChapterId, secondChapterId } = seedForPackage()
    const t = localTime(2026, 12, 19, 10)
    saveWorkOutline(testDb.db, workId, '全书主线', t)
    saveChapterOutline(testDb.db, firstChapterId, '第一章大纲', t + 1)
    setChapterStatus(testDb.db, secondChapterId, 'needs_revision', t + 2)
    const thread = createPlotThread(
      testDb.db,
      {
        workId,
        name: '失落王冠',
        type: 'plot_thread',
        status: 'in_progress',
        notes: '备注保留',
        chapterIds: [firstChapterId, secondChapterId],
      },
      t + 3,
    )
    const exported = buildWorkPackageForExport(testDb.db, workId, t + 4, '0.3.0')
    const parsed = parseWorkPackage(exported.data)
    if (parsed.version !== 6) throw new Error('expected v6 package')
    expect(parsed.payload.workOutline).toBe('全书主线')
    expect(parsed.payload.plotThreads).toHaveLength(1)
    const path = join(filesDir, 'v2.stardraft')
    writeFileSync(path, exported.data)
    const freshDb = createTestDatabase()
    try {
      const batch = await createWorkPackageBatchFromFile(path, t + 5)
      const imported = commitWorkPackageImport(freshDb.db, batch.batchId, t + 6)
      const tree = getWorkTree(freshDb.db, imported.id)!
      expect(tree.workOutline).toBe('全书主线')
      const importedChapters = tree.volumes.flatMap((volume) => volume.chapters)
      expect(importedChapters.map((chapter) => chapter.title)).toEqual(['雪落', '归人'])
      expect(importedChapters[0]).toMatchObject({ outline: '第一章大纲', status: 'draft' })
      expect(importedChapters[1]).toMatchObject({ outline: '', status: 'needs_revision' })
      const importedThreads = listPlotThreads(freshDb.db, { workId: imported.id })
      expect(importedThreads).toHaveLength(1)
      const importedThread = getPlotThread(freshDb.db, importedThreads[0]!.id)
      expect(importedThread).toMatchObject({
        name: '失落王冠',
        type: 'plot_thread',
        status: 'in_progress',
        notes: '备注保留',
      })
      expect(new Set(importedThread.chapterIds)).toEqual(new Set(importedChapters.map((chapter) => chapter.id)))
      expect(importedThread.id).not.toBe(thread.id)
      expect(getTodayStats(freshDb.db, t + 6).words).toBe(0)
    } finally {
      freshDb.close()
    }
  })
})
