import { randomUUID } from 'node:crypto'
import { readFile, stat } from 'node:fs/promises'
import type { PmDoc, WorkPackagePreview, WorkSummary } from '@shared/types'
import { pmDocSchema } from '@shared/schemas'
import { sanitizeWindowsFilename } from '@core/filename'
import { countDoc } from '@core/word-count'
import {
  WORK_PACKAGE_EXTENSION,
  WORK_PACKAGE_MAX_BYTES,
  WorkPackageError,
  buildWorkPackage,
  parseWorkPackage,
  type ParsedWorkPackage,
  type WorkPackagePayload,
  type WorkPackageV1Payload,
} from '@core/work-package'
import * as schema from '../db/schema'
import { getChapterRow, getWorkSummary, getWorkTree, type Db } from '../db/repositories'
import { AppError, asPersistence, notFound } from '../errors'
import { getPlotThread, listPlotThreads } from './plotThreads'
import { markWorkSearchDirty } from './search'

const workPackageBatches = new Map<string, { parsed: ParsedWorkPackage; createdAt: number }>()

function readStoredDoc(contentJson: string, title: string): PmDoc {
  let parsed: unknown
  try {
    parsed = JSON.parse(contentJson) as unknown
  } catch {
    throw new AppError('PERSISTENCE_FAILED', `章节《${title}》内容损坏，无法导出。`)
  }
  const result = pmDocSchema.safeParse(parsed)
  if (!result.success) throw new AppError('PERSISTENCE_FAILED', `章节《${title}》内容损坏，无法导出。`)
  return result.data
}

export function buildWorkPackageForExport(
  db: Db,
  workId: string,
  nowMs: number,
  appVersion: string,
): { data: Uint8Array; defaultFileName: string } {
  const tree = getWorkTree(db, workId)
  if (tree === null) throw notFound('作品不存在或已被删除。')
  const threads = listPlotThreads(db, { workId }).map((thread) => getPlotThread(db, thread.id))
  const payload: WorkPackagePayload = {
    title: tree.work.title,
    genre: tree.work.genre,
    synopsis: tree.work.synopsis,
    targetWords: tree.work.targetWords,
    workOutline: tree.workOutline,
    volumes: tree.volumes.map((volume) => ({
      title: volume.title,
      chapters: volume.chapters.map((chapter) => {
        const row = getChapterRow(db, chapter.id)
        if (row === null) throw new AppError('PERSISTENCE_FAILED', `章节《${chapter.title}》无法读取。`)
        return {
          key: row.id,
          title: row.title,
          content: readStoredDoc(row.contentJson, row.title),
          status: row.status as WorkPackagePayload['volumes'][number]['chapters'][number]['status'],
          outline: row.outline,
        }
      }),
    })),
    plotThreads: threads.map((thread) => ({
      name: thread.name,
      type: thread.type,
      status: thread.status,
      notes: thread.notes,
      chapterKeys: thread.chapterIds,
    })),
  }
  return {
    data: buildWorkPackage(payload, nowMs, appVersion),
    defaultFileName: `${sanitizeWindowsFilename(tree.work.title)}${WORK_PACKAGE_EXTENSION}`,
  }
}

function previewOf(payload: WorkPackageV1Payload | WorkPackagePayload): WorkPackagePreview {
  let chapterCount = 0
  let wordCount = 0
  for (const volume of payload.volumes) {
    for (const chapter of volume.chapters) {
      chapterCount += 1
      wordCount += countDoc(chapter.content)
    }
  }
  return {
    title: payload.title,
    genre: payload.genre,
    synopsis: payload.synopsis,
    targetWords: payload.targetWords,
    volumeCount: payload.volumes.length,
    chapterCount,
    wordCount,
  }
}

function parseOrThrow(bytes: Uint8Array): ParsedWorkPackage {
  try {
    return parseWorkPackage(bytes)
  } catch (error) {
    if (error instanceof WorkPackageError) throw new AppError('VALIDATION_FAILED', error.message)
    throw error
  }
}

export async function createWorkPackageBatchFromFile(
  path: string,
  nowMs: number,
): Promise<{ batchId: string; preview: WorkPackagePreview }> {
  let bytes: Uint8Array
  try {
    const info = await stat(path)
    if (info.size > WORK_PACKAGE_MAX_BYTES) {
      throw new AppError('VALIDATION_FAILED', '无法读取作品包：文件过大。')
    }
    bytes = await readFile(path)
  } catch (error) {
    if (error instanceof AppError) throw error
    throw new AppError('IO_FAILED', '无法读取作品包文件，请检查文件是否存在。', { cause: error })
  }
  const parsed = parseOrThrow(bytes)
  const batchId = randomUUID()
  workPackageBatches.set(batchId, { parsed, createdAt: nowMs })
  return { batchId, preview: previewOf(parsed.payload) }
}

export function clearWorkPackageBatches(): void {
  workPackageBatches.clear()
}

export function cancelWorkPackageBatch(batchId: string): void {
  workPackageBatches.delete(batchId)
}

export function commitWorkPackageImport(
  db: Db,
  batchId: string,
  nowMs: number,
): WorkSummary {
  const batch = workPackageBatches.get(batchId)
  if (batch === undefined) throw notFound('导入预览已失效，请重新选择作品包。')
  const { parsed } = batch
  const { payload } = parsed
  const isV2 = parsed.version === 2
  const v2Payload = isV2 ? (payload as WorkPackagePayload) : null
  const workId = randomUUID()
  const chapterIdByKey = new Map<string, string>()

  asPersistence(() =>
    db.transaction((tx) => {
      tx.insert(schema.works)
        .values({
          id: workId,
          title: payload.title,
          genre: payload.genre,
          synopsis: payload.synopsis,
          targetWords: payload.targetWords,
          outline: v2Payload?.workOutline ?? '',
          createdAt: nowMs,
          updatedAt: nowMs,
        })
        .run()
      let firstChapterId: string | null = null
      for (let volumeIndex = 0; volumeIndex < payload.volumes.length; volumeIndex += 1) {
        const volume = payload.volumes[volumeIndex]!
        const volumeId = randomUUID()
        tx.insert(schema.volumes)
          .values({
            id: volumeId,
            workId,
            title: volume.title,
            sortOrder: volumeIndex,
            createdAt: nowMs,
            updatedAt: nowMs,
          })
          .run()
        for (let chapterIndex = 0; chapterIndex < volume.chapters.length; chapterIndex += 1) {
          const chapter = volume.chapters[chapterIndex]!
          const v2Chapter = isV2
            ? (chapter as WorkPackagePayload['volumes'][number]['chapters'][number])
            : null
          const chapterId = randomUUID()
          if (firstChapterId === null) firstChapterId = chapterId
          if (v2Chapter !== null) chapterIdByKey.set(v2Chapter.key, chapterId)
          tx.insert(schema.chapters)
            .values({
              id: chapterId,
              volumeId,
              title: chapter.title,
              contentJson: JSON.stringify(chapter.content),
              wordCount: countDoc(chapter.content),
              sortOrder: chapterIndex,
              createdAt: nowMs,
              updatedAt: nowMs,
              status: v2Chapter?.status ?? 'draft',
              outline: v2Chapter?.outline ?? '',
            })
            .run()
        }
      }
      if (v2Payload !== null) {
        for (const thread of v2Payload.plotThreads) {
          const threadId = randomUUID()
          tx.insert(schema.plotThreads)
            .values({
              id: threadId,
              workId,
              name: thread.name,
              type: thread.type,
              status: thread.status,
              notes: thread.notes,
              createdAt: nowMs,
              updatedAt: nowMs,
            })
            .run()
          for (const chapterKey of thread.chapterKeys) {
            const chapterId = chapterIdByKey.get(chapterKey)
            if (chapterId === undefined) throw new AppError('VALIDATION_FAILED', '作品包中的章节关联无效。')
            tx.insert(schema.plotThreadChapters).values({ threadId, chapterId }).run()
          }
        }
      }
      tx.insert(schema.workState).values({ workId, lastChapterId: firstChapterId }).run()
      markWorkSearchDirty(tx, workId)
    }),
  )

  workPackageBatches.delete(batchId)
  const summary = getWorkSummary(db, workId)
  if (summary === null) throw new AppError('PERSISTENCE_FAILED', '导入后无法读取作品。')
  return summary
}
