import { randomUUID } from 'node:crypto'
import { readFile, stat } from 'node:fs/promises'
import { basename } from 'node:path'
import { and, eq, isNull, sql } from 'drizzle-orm'
import type {
  ImportCommitRequest,
  ImportCommitResult,
  ImportFilePreview,
  PmDoc,
  WorkTree,
} from '@shared/types'
import { chapterTitleSchema } from '@shared/schemas'
import {
  IMPORT_MAX_FILES,
  IMPORT_MAX_FILE_BYTES,
  decodeImportText,
  titleFromImportFileName,
} from '@core/import-text'
import { countDoc } from '@core/word-count'
import * as schema from '../db/schema'
import { getWorkTree, type Db } from '../db/repositories'
import { asPersistence, conflict, notFound, validation } from '../errors'
import { addDailyWordsDelta, getTodayStats } from './stats'
import { markChapterSearchDirty } from './search'

interface PendingTextFile {
  preview: ImportFilePreview
  doc: PmDoc | null
}

interface TextBatch {
  files: PendingTextFile[]
  createdAt: number
}

const textBatches = new Map<string, TextBatch>()

function errorPreview(
  clientId: string,
  fileName: string,
  path: string,
  error: NonNullable<ImportFilePreview['error']>,
): ImportFilePreview {
  return {
    clientId,
    fileName,
    path,
    title: titleFromImportFileName(fileName),
    wordCount: 0,
    error,
  }
}

/** Reads and decodes the selected files into an in-memory preview batch. */
export async function createTextImportBatch(
  paths: string[],
  nowMs: number,
): Promise<{ batchId: string; files: ImportFilePreview[] }> {
  if (paths.length > IMPORT_MAX_FILES) {
    throw validation(`一次最多导入 ${IMPORT_MAX_FILES} 个文件。`)
  }
  const files: PendingTextFile[] = []
  for (const path of paths) {
    const clientId = randomUUID()
    const fileName = basename(path)
    const title = titleFromImportFileName(fileName)
    try {
      const fileStat = await stat(path)
      if (fileStat.size > IMPORT_MAX_FILE_BYTES) {
        files.push({
          doc: null,
          preview: errorPreview(clientId, fileName, path, {
            code: 'too_large',
            message: '无法导入：文件超过 5 MB。',
          }),
        })
        continue
      }
      const bytes = await readFile(path)
      const decoded = decodeImportText(bytes, fileName)
      if (!decoded.ok) {
        files.push({
          doc: null,
          preview: errorPreview(clientId, fileName, path, {
            code: decoded.code,
            message: decoded.message,
          }),
        })
        continue
      }
      files.push({
        doc: decoded.doc,
        preview: { clientId, fileName, path, title, wordCount: decoded.wordCount },
      })
    } catch {
      files.push({
        doc: null,
        preview: errorPreview(clientId, fileName, path, {
          code: 'read_failed',
          message: '无法读取文件，请检查文件是否存在。',
        }),
      })
    }
  }
  const batchId = randomUUID()
  textBatches.set(batchId, { files, createdAt: nowMs })
  return { batchId, files: files.map((file) => file.preview) }
}

export function cancelTextImportBatch(batchId: string): void {
  textBatches.delete(batchId)
}

export function clearTextImportBatches(): void {
  textBatches.clear()
}

export function commitTextImport(
  db: Db,
  request: ImportCommitRequest,
  nowMs: number,
): ImportCommitResult {
  const batch = textBatches.get(request.batchId)
  if (batch === undefined) throw notFound('导入预览已失效，请重新选择文件。')
  const orderedIds = request.orderedClientIds
  if (orderedIds.length === 0 || new Set(orderedIds).size !== orderedIds.length) {
    throw validation('请选择至少一个待导入文件。')
  }
  const byId = new Map(batch.files.map((file) => [file.preview.clientId, file]))
  const ordered: PendingTextFile[] = []
  for (const id of orderedIds) {
    const file = byId.get(id)
    if (file === undefined) throw validation('导入预览已变化，请重新选择文件。')
    if (file.preview.error !== undefined || file.doc === null) {
      throw validation('存在无法读取的文件，请移除后再导入。')
    }
    ordered.push(file)
  }

  const result = asPersistence(() =>
    db.transaction((tx) => {
      const volume = tx
        .select({ id: schema.volumes.id, workId: schema.volumes.workId })
        .from(schema.volumes)
        .innerJoin(schema.works, eq(schema.works.id, schema.volumes.workId))
        .where(
          and(
            eq(schema.volumes.id, request.volumeId),
            isNull(schema.volumes.deletedAt),
            isNull(schema.works.deletedAt),
          ),
        )
        .get()
      if (volume === undefined) throw notFound('目标卷不存在或已被删除。')

      const maxRow = tx
        .select({ maxSortOrder: sql<number>`coalesce(max(${schema.chapters.sortOrder}), -1)` })
        .from(schema.chapters)
        .where(and(eq(schema.chapters.volumeId, volume.id), isNull(schema.chapters.deletedAt)))
        .get()
      let nextSortOrder = (maxRow?.maxSortOrder ?? -1) + 1
      const importedChapterIds: string[] = []
      let totalWords = 0
      for (const file of ordered) {
        const doc = file.doc
        if (doc === null) continue
        const titleResult = chapterTitleSchema.safeParse(file.preview.title)
        const title = titleResult.success ? titleResult.data : '新章节'
        const wordCount = countDoc(doc)
        const chapterId = randomUUID()
        tx.insert(schema.chapters)
          .values({
            id: chapterId,
            volumeId: volume.id,
            title,
            contentJson: JSON.stringify(doc),
            wordCount,
            sortOrder: nextSortOrder,
            createdAt: nowMs,
            updatedAt: nowMs,
          })
          .run()
        nextSortOrder += 1
        importedChapterIds.push(chapterId)
        totalWords += wordCount
      }
      if (importedChapterIds.length === 0) throw validation('没有可导入的章节。')
      tx.update(schema.works)
        .set({ updatedAt: nowMs })
        .where(eq(schema.works.id, volume.workId))
        .run()
      if (totalWords !== 0) addDailyWordsDelta(tx, totalWords, nowMs)
      markChapterSearchDirty(tx, importedChapterIds)
      return { workId: volume.workId, importedChapterIds }
    }),
  )

  textBatches.delete(request.batchId)
  const tree: WorkTree | null = getWorkTree(db, result.workId)
  if (tree === null) throw conflict('导入后无法读取作品，请刷新后重试。')
  return {
    tree,
    today: getTodayStats(db, nowMs),
    importedChapterIds: result.importedChapterIds,
  }
}
