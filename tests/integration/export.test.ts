import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { eq } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { workInputSchema } from '@shared/schemas'
import type { ExportRequest, PmDoc } from '@shared/types'
import * as schema from '../../src/main/db/schema'
import { createWork } from '../../src/main/services/works'
import { createVolume, renameVolume } from '../../src/main/services/volumes'
import { createChapter, saveDraft } from '../../src/main/services/chapters'
import {
  buildOneChapterFile,
  exportWorkInfo,
  preflightPerChapterExport,
  prepareExport,
  writeTextFileAtomically,
} from '../../src/main/services/export'
import { AppError } from '../../src/main/errors'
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

const input = workInputSchema.parse({
  title: '长夜/行',
  genre: null,
  synopsis: '',
  targetWords: null,
})

let testDb: TestDatabase
let outDir: string

beforeEach(() => {
  testDb = createTestDatabase()
  outDir = mkdtempSync(join(tmpdir(), 'stardraft-export-test-'))
})

afterEach(() => {
  testDb.close()
  rmSync(outDir, { recursive: true, force: true })
})

function seedExport() {
  const time = localTime(2026, 11, 18, 10)
  const tree = createWork(testDb.db, input, time)
  const workId = tree.work.id
  const firstVolumeId = tree.volumes[0]!.id
  const firstChapterId = tree.volumes[0]!.chapters[0]!.id

  saveDraft(testDb.db, { chapterId: firstChapterId, title: '雪落', content: doc('第一段', '第二段') }, time)
  const tree2 = createChapter(testDb.db, firstVolumeId, time + 1)
  const secondChapterId = tree2.activeChapterId!
  saveDraft(testDb.db, { chapterId: secondChapterId, title: '归人', content: doc('') }, time + 2)

  const tree3 = createVolume(testDb.db, workId, time + 3)
  const secondVolumeId = tree3.volumes[1]!.id
  renameVolume(testDb.db, secondVolumeId, '第二卷', time + 3)
  const tree4 = createChapter(testDb.db, secondVolumeId, time + 4)
  const thirdChapterId = tree4.activeChapterId!
  saveDraft(testDb.db, { chapterId: thirdChapterId, title: '夜路', content: doc('尾段') }, time + 5)

  return {
    workId,
    volumeIds: [firstVolumeId, secondVolumeId],
    chapterIds: [firstChapterId, secondChapterId, thirdChapterId],
  }
}

describe('prepareExport (TXT)', () => {
  it('orders by the work tree, not by the selection array order', async () => {
    const { workId, chapterIds } = seedExport()
    const request: ExportRequest = {
      workId,
      format: 'txt',
      selectedChapterIds: [chapterIds[2]!, chapterIds[0]!, chapterIds[1]!],
      includeVolumeTitles: true,
      titleFormat: 'numbered',
      includeWorkInfo: false,
    }

    const result = await prepareExport(testDb.db, request)
    expect(result.data).toBe(
      '第一卷\n\n第1章 雪落\n\n第一段\n\n第二段\n\n第2章 归人\n\n第二卷\n\n第3章 夜路\n\n尾段\n',
    )
    expect(result.defaultFileName).toBe('长夜_行.txt')
  })

  it('supports a subset without volume titles and the original title format', async () => {
    const { workId, chapterIds } = seedExport()
    const result = await prepareExport(testDb.db, {
      workId,
      format: 'txt',
      selectedChapterIds: [chapterIds[2]!],
      includeVolumeTitles: false,
      titleFormat: 'original',
      includeWorkInfo: false,
    })

    expect(result.data).toBe('夜路\n\n尾段\n')
    expect(result.defaultFileName).toBe('夜路.txt')
  })

  it('rejects empty selections, chapters from another work, missing works and corrupted content', async () => {
    const { workId, chapterIds } = seedExport()
    await expect(
      prepareExport(testDb.db, {
        workId,
        format: 'txt',
        selectedChapterIds: [],
        includeVolumeTitles: true,
        titleFormat: 'original',
        includeWorkInfo: false,
      }),
    ).rejects.toThrowError(/至少选择一章/)

    const other = createWork(testDb.db, input, localTime(2026, 11, 18, 11))
    await expect(
      prepareExport(testDb.db, {
        workId,
        format: 'txt',
        selectedChapterIds: [other.activeChapterId!],
        includeVolumeTitles: true,
        titleFormat: 'original',
        includeWorkInfo: false,
      }),
    ).rejects.toThrowError(/不属于当前作品/)

    await expect(
      prepareExport(testDb.db, {
        workId: '00000000-0000-4000-8000-000000000000',
        format: 'txt',
        selectedChapterIds: [chapterIds[0]!],
        includeVolumeTitles: false,
        titleFormat: 'original',
        includeWorkInfo: false,
      }),
    ).rejects.toThrowError(/不存在/)

    testDb.db
      .update(schema.chapters)
      .set({ contentJson: '{"type":"doc","content":[{"type":"heading"}]}' })
      .where(eq(schema.chapters.id, chapterIds[0]!))
      .run()
    await expect(
      prepareExport(testDb.db, {
        workId,
        format: 'txt',
        selectedChapterIds: [chapterIds[0]!],
        includeVolumeTitles: false,
        titleFormat: 'original',
        includeWorkInfo: false,
      }),
    ).rejects.toThrowError(/损坏/)
  })
})

describe('prepareExport (new formats)', () => {
  it('dispatches Markdown, DOCX and EPUB with the expected default extension and content', async () => {
    const { workId, chapterIds } = seedExport()
    const base = {
      workId,
      selectedChapterIds: [chapterIds[0]!, chapterIds[2]!],
      includeVolumeTitles: true,
      titleFormat: 'numbered' as const,
      includeWorkInfo: true,
    }

    const markdown = await prepareExport(testDb.db, { ...base, format: 'markdown' })
    expect(markdown.format).toBe('markdown')
    expect(markdown.defaultFileName).toBe('长夜_行.md')
    expect(typeof markdown.data).toBe('string')
    expect(markdown.data as string).toContain('### 第1章 雪落')
    expect(markdown.data as string).toContain('## 第二卷')
    expect(markdown.data as string).toContain('### 第2章 夜路')

    const docx = await prepareExport(testDb.db, { ...base, format: 'docx' })
    expect(docx.format).toBe('docx')
    expect(docx.defaultFileName).toBe('长夜_行.docx')
    expect(docx.data).toBeInstanceOf(Uint8Array)
    expect((docx.data as Uint8Array).byteLength).toBeGreaterThan(1000)

    const epub = await prepareExport(testDb.db, { ...base, format: 'epub' })
    expect(epub.format).toBe('epub')
    expect(epub.defaultFileName).toBe('长夜_行.epub')
    expect(epub.data).toBeInstanceOf(Uint8Array)
    expect(Array.from((epub.data as Uint8Array).slice(0, 2))).toEqual([0x50, 0x4b])
  })
})

describe('writeTextFileAtomically', () => {
  it('writes UTF-8 text and replaces an existing target without leaving temp files', async () => {
    const target = join(outDir, '导出.txt')
    writeFileSync(target, '旧内容', 'utf8')

    await writeTextFileAtomically(target, '新内容\n')

    expect(readFileSync(target, 'utf8')).toBe('新内容\n')
    expect(readdirSync(outDir)).toEqual(['导出.txt'])
  })

  it('wraps write failures as EXPORT_FAILED and cleans temporary files', async () => {
    const target = join(outDir, 'missing-dir', '导出.txt')
    await expect(writeTextFileAtomically(target, '内容')).rejects.toMatchObject({
      code: 'EXPORT_FAILED',
    })

    const directoryTarget = join(outDir, 'a-directory')
    mkdirSync(directoryTarget)
    await expect(writeTextFileAtomically(directoryTarget, '内容')).rejects.toMatchObject({
      code: 'EXPORT_FAILED',
    })
    expect(readdirSync(outDir).filter((name) => name.endsWith('.tmp'))).toEqual([])

    let caught: unknown
    try {
      await writeTextFileAtomically(directoryTarget, '内容')
    } catch (error) {
      caught = error
    }
    expect(caught).toBeInstanceOf(AppError)
  })
})

describe('per-chapter export', () => {
  const base = (workId: string, chapterIds: string[]): ExportRequest => ({
    workId,
    format: 'txt',
    selectedChapterIds: chapterIds,
    includeVolumeTitles: false,
    titleFormat: 'original',
    includeWorkInfo: false,
  })

  it('preflights every selected chapter and builds one single-chapter file each', async () => {
    const { workId, chapterIds } = seedExport()
    const chapters = preflightPerChapterExport(testDb.db, base(workId, chapterIds))
    expect(chapters.map((chapter) => chapter.title)).toEqual(['雪落', '归人', '夜路'])

    const workInfo = exportWorkInfo(testDb.db, base(workId, chapterIds))
    const first = await buildOneChapterFile(
      chapters[0]!,
      'txt',
      { includeVolumeTitles: false, titleFormat: 'original', includeWorkInfo: false },
      workInfo,
      localTime(2026, 11, 18, 12),
    )
    expect(typeof first).toBe('string')
    expect(first as string).toContain('雪落')
    expect(first as string).toContain('第一段')
    expect(first as string).not.toContain('夜路')
  })

  it('rejects selections that contain a chapter of another work', () => {
    const { workId } = seedExport()
    expect(() =>
      preflightPerChapterExport(testDb.db, base(workId, ['missing-chapter'])),
    ).toThrowError(/所选章节不属于当前作品/)
  })

  it('builds an EPUB per chapter', async () => {
    const { workId, chapterIds } = seedExport()
    const chapters = preflightPerChapterExport(testDb.db, base(workId, chapterIds))
    const epub = await buildOneChapterFile(
      chapters[2]!,
      'epub',
      { includeVolumeTitles: false, titleFormat: 'numbered', includeWorkInfo: false },
      exportWorkInfo(testDb.db, base(workId, chapterIds)),
      localTime(2026, 11, 18, 12),
    )
    expect(epub).toBeInstanceOf(Uint8Array)
  })
})
