import { randomUUID } from 'node:crypto'
import { rename, rm, writeFile } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import type { ExportTxtRequest, PmDoc } from '@shared/types'
import { pmDocSchema } from '@shared/schemas'
import { buildTxtExport, type TxtExportChapter } from '@core/txt-export'
import { sanitizeWindowsFilename } from '@core/filename'
import { getChapterRow, getWorkTree, type Db } from '../db/repositories'
import { AppError, notFound, validation } from '../errors'

export interface PreparedExport {
  text: string
  defaultFileName: string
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

export function prepareTxtExport(db: Db, request: ExportTxtRequest): PreparedExport {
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

  const ordered: TxtExportChapter[] = []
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

  const baseName =
    ordered.length === 1 ? (ordered[0]?.title ?? tree.work.title) : tree.work.title
  const text = buildTxtExport(ordered, {
    includeVolumeTitles: request.includeVolumeTitles,
    titleFormat: request.titleFormat,
  })

  return {
    text,
    defaultFileName: `${sanitizeWindowsFilename(baseName)}.txt`,
  }
}

export async function writeTextFileAtomically(targetPath: string, text: string): Promise<void> {
  const tempPath = join(dirname(targetPath), `.${basename(targetPath)}.${randomUUID()}.tmp`)

  try {
    await writeFile(tempPath, text, 'utf8')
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
