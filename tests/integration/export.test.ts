import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { eq } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { workInputSchema } from '@shared/schemas'
import type { ExportTxtRequest, PmDoc } from '@shared/types'
import * as schema from '../../src/main/db/schema'
import { createWork } from '../../src/main/services/works'
import { createVolume, renameVolume } from '../../src/main/services/volumes'
import { createChapter, saveDraft } from '../../src/main/services/chapters'
import { prepareTxtExport, writeTextFileAtomically } from '../../src/main/services/export'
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

describe('prepareTxtExport', () => {
  it('orders by the work tree, not by the selection array order', () => {
    const { workId, chapterIds } = seedExport()
    const request: ExportTxtRequest = {
      workId,
      selectedChapterIds: [chapterIds[2]!, chapterIds[0]!, chapterIds[1]!],
      includeVolumeTitles: true,
      titleFormat: 'numbered',
    }

    const result = prepareTxtExport(testDb.db, request)
    expect(result.text).toBe(
      '第一卷\n\n第1章 雪落\n\n第一段\n\n第二段\n\n第2章 归人\n\n第二卷\n\n第3章 夜路\n\n尾段\n',
    )
    expect(result.defaultFileName).toBe('长夜_行.txt')
  })

  it('supports a subset without volume titles and the original title format', () => {
    const { workId, chapterIds } = seedExport()
    const result = prepareTxtExport(testDb.db, {
      workId,
      selectedChapterIds: [chapterIds[2]!],
      includeVolumeTitles: false,
      titleFormat: 'original',
    })

    expect(result.text).toBe('夜路\n\n尾段\n')
    expect(result.defaultFileName).toBe('夜路.txt')
  })

  it('rejects empty selections, chapters from another work, missing works and corrupted content', () => {
    const { workId, chapterIds } = seedExport()
    expect(() =>
      prepareTxtExport(testDb.db, {
        workId,
        selectedChapterIds: [],
        includeVolumeTitles: true,
        titleFormat: 'original',
      }),
    ).toThrowError(/至少选择一章/)

    const other = createWork(testDb.db, input, localTime(2026, 11, 18, 11))
    expect(() =>
      prepareTxtExport(testDb.db, {
        workId,
        selectedChapterIds: [other.activeChapterId!],
        includeVolumeTitles: true,
        titleFormat: 'original',
      }),
    ).toThrowError(/不属于当前作品/)

    expect(() =>
      prepareTxtExport(testDb.db, {
        workId: '00000000-0000-4000-8000-000000000000',
        selectedChapterIds: [chapterIds[0]!],
        includeVolumeTitles: false,
        titleFormat: 'original',
      }),
    ).toThrowError(/不存在/)

    testDb.db
      .update(schema.chapters)
      .set({ contentJson: '{"type":"doc","content":[{"type":"heading"}]}' })
      .where(eq(schema.chapters.id, chapterIds[0]!))
      .run()
    expect(() =>
      prepareTxtExport(testDb.db, {
        workId,
        selectedChapterIds: [chapterIds[0]!],
        includeVolumeTitles: false,
        titleFormat: 'original',
      }),
    ).toThrowError(/损坏/)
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
