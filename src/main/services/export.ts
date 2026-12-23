import { randomUUID } from 'node:crypto'
import { rename, rm, writeFile } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import type { ExportFormat, ExportRequest, PmDoc, TitleFormat, WorkTree } from '@shared/types'
import { pmDocSchema } from '@shared/schemas'
import { buildDocxExport } from '@core/docx-export'
import { buildEpubExport } from '@core/epub-export'
import { buildMarkdownExport } from '@core/markdown-export'
import { sanitizeWindowsFilename } from '@core/filename'
import { buildTxtExportWithInfo } from '@core/txt-export'
import type { ExportChapter, ExportWorkInfo } from '@core/export-common'
import { getChapterRow, getWorkTree, type Db } from '../db/repositories'
import { AppError, notFound, validation } from '../errors'

export interface PreparedExport {
  data: string | Uint8Array
  defaultFileName: string
  format: ExportFormat
}

const EXPORT_EXTENSIONS: Record<ExportFormat, string> = {
  txt: 'txt',
  markdown: 'md',
  docx: 'docx',
  epub: 'epub',
}

function readStoredDoc(contentJson: string, chapterTitle: string): PmDoc {
  let parsed: unknown
  try {
    parsed = JSON.parse(contentJson) as unknown
  } catch {
    throw new AppError('PERSISTENCE_FAILED', `章节《${chapterTitle}》内容损坏，无法导出。`)
  }

  const result = pmDocSchema.safeParse(parsed)
  if (!result.success) {
    throw new AppError('PERSISTENCE_FAILED', `章节《${chapterTitle}》内容损坏，无法导出。`)
  }
  return result.data
}

function collectExportChapters(db: Db, request: ExportRequest): { tree: WorkTree; chapters: ExportChapter[] } {
  const tree = getWorkTree(db, request.workId)
  if (tree === null) throw notFound('作品不存在或已被删除。')

  const selected = new Set(request.selectedChapterIds)
  const known = new Set<string>()
  for (const volume of tree.volumes) {
    for (const chapter of volume.chapters) known.add(chapter.id)
  }
  for (const id of selected) {
    if (!known.has(id)) {
      throw validation('所选章节不属于当前作品，请刷新后重试。')
    }
  }

  const ordered: ExportChapter[] = []
  for (const volume of tree.volumes) {
    for (const chapterMeta of volume.chapters) {
      if (!selected.has(chapterMeta.id)) continue
      const row = getChapterRow(db, chapterMeta.id)
      if (row === null) {
        throw new AppError('PERSISTENCE_FAILED', `章节《${chapterMeta.title}》无法读取。`)
      }
      ordered.push({
        id: row.id,
        title: row.title,
        volumeId: volume.id,
        volumeTitle: volume.title,
        content: readStoredDoc(row.contentJson, row.title),
      })
    }
  }

  if (ordered.length === 0) throw validation('至少选择一章。')
  return { tree, chapters: ordered }
}

/**
 * Preflight for per-chapter export: reads every selected chapter and validates
 * its stored document, so a bad chapter never leaves half a folder written.
 */
export function preflightPerChapterExport(db: Db, request: ExportRequest): ExportChapter[] {
  return collectExportChapters(db, request).chapters
}

/** Builds one chapter file payload; each format renders a single-chapter document. */
export async function buildOneChapterFile(
  chapter: ExportChapter,
  format: ExportFormat,
  options: {
    includeVolumeTitles: boolean
    titleFormat: TitleFormat
    includeWorkInfo: boolean
  },
  workInfo: ExportWorkInfo,
  nowMs: number,
): Promise<string | Uint8Array> {
  switch (format) {
    case 'txt':
      return buildTxtExportWithInfo([chapter], options, workInfo, options.includeWorkInfo)
    case 'markdown':
      return buildMarkdownExport([chapter], options, workInfo)
    case 'docx':
      return buildDocxExport([chapter], options, workInfo)
    case 'epub':
      return buildEpubExport([chapter], options, workInfo, nowMs)
  }
}

export function exportWorkInfo(db: Db, request: ExportRequest): ExportWorkInfo {
  const tree = getWorkTree(db, request.workId)
  if (tree === null) throw notFound('作品不存在或已被删除。')
  return {
    title: tree.work.title,
    genre: tree.work.genre,
    synopsis: tree.work.synopsis,
  }
}

export async function prepareExport(
  db: Db,
  request: ExportRequest,
  nowMs = Date.now(),
): Promise<PreparedExport> {
  const { tree, chapters: ordered } = collectExportChapters(db, request)

  const workInfo: ExportWorkInfo = {
    title: tree.work.title,
    genre: tree.work.genre,
    synopsis: tree.work.synopsis,
  }
  const options = {
    includeVolumeTitles: request.includeVolumeTitles,
    titleFormat: request.titleFormat,
    includeWorkInfo: request.includeWorkInfo,
  }

  let data: string | Uint8Array
  switch (request.format) {
    case 'txt':
      data = buildTxtExportWithInfo(ordered, options, workInfo, request.includeWorkInfo)
      break
    case 'markdown':
      data = buildMarkdownExport(ordered, options, workInfo)
      break
    case 'docx':
      data = await buildDocxExport(ordered, options, workInfo)
      break
    case 'epub':
      data = buildEpubExport(ordered, options, workInfo, nowMs)
      break
  }

  const baseName = ordered.length === 1 ? (ordered[0]?.title ?? tree.work.title) : tree.work.title
  return {
    data,
    defaultFileName: `${sanitizeWindowsFilename(baseName)}.${EXPORT_EXTENSIONS[request.format]}`,
    format: request.format,
  }
}

export async function writeFileAtomically(
  targetPath: string,
  data: string | Uint8Array,
): Promise<void> {
  const tempPath = join(dirname(targetPath), `.${basename(targetPath)}.${randomUUID()}.tmp`)

  try {
    await writeFile(tempPath, data)
    await rename(tempPath, targetPath)
  } catch (error) {
    await rm(tempPath, { force: true }).catch(() => undefined)
    throw new AppError(
      'EXPORT_FAILED',
      '导出失败：无法写入目标文件，请检查权限、磁盘空间或文件是否被占用。',
      { cause: error },
    )
  }
}

export async function writeTextFileAtomically(targetPath: string, text: string): Promise<void> {
  await writeFileAtomically(targetPath, text)
}

export type { ExportChapter, ExportWorkInfo } from '@core/export-common'
