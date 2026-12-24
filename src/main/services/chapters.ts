import { randomUUID } from 'node:crypto'
import { and, eq, inArray, isNull, sql } from 'drizzle-orm'
import type {
  ChapterContent,
  SaveDraftRequest,
  SaveDraftResult,
  WorkTree,
} from '@shared/types'
import { countDoc } from '@core/word-count'
import { EMPTY_DOC_JSON } from '@core/document'
import { localDayKey } from '@core/local-day'
import { DEFAULT_CHAPTER_TITLE } from '@shared/defaults'
import * as schema from '../db/schema'
import {
  getChapterContent,
  getChapterRow,
  getVolumeWordCount,
  getWorkTree,
  getWorkWordCount,
  type Db,
} from '../db/repositories'
import { AppError, asPersistence, conflict, notFound, validation } from '../errors'
import { maybeCreateAutoSnapshot } from './snapshots'
import { addDailyWordsDelta, getTodayStats } from './stats'
import { markChapterSearchDirty } from './search'

function readTreeOrThrow(db: Db, workId: string): WorkTree {
  const tree = getWorkTree(db, workId)
  if (tree === null) throw notFound('作品不存在或已被删除。')
  return tree
}

export function getChapter(db: Db, chapterId: string): ChapterContent {
  const content = getChapterContent(db, chapterId)
  if (content !== null) return content

  const row = getChapterRow(db, chapterId)
  if (row !== null) {
    throw new AppError('PERSISTENCE_FAILED', '章节内容损坏，无法打开。')
  }
  throw notFound('章节不存在或已被删除。')
}

export function createChapter(db: Db, volumeId: string, nowMs: number): WorkTree {
  const chapterId = randomUUID()

  const workId = asPersistence(() =>
    db.transaction((tx) => {
      const volume = tx
        .select({ workId: schema.volumes.workId })
        .from(schema.volumes)
        .innerJoin(schema.works, eq(schema.works.id, schema.volumes.workId))
        .where(
          and(
            eq(schema.volumes.id, volumeId),
            isNull(schema.volumes.deletedAt),
            isNull(schema.works.deletedAt),
          ),
        )
        .get()
      if (volume === undefined) throw notFound('卷不存在或已被删除。')

      const maxRow = tx
        .select({ maxSortOrder: sql<number>`coalesce(max(${schema.chapters.sortOrder}), -1)` })
        .from(schema.chapters)
        .where(and(eq(schema.chapters.volumeId, volumeId), isNull(schema.chapters.deletedAt)))
        .get()

      tx.insert(schema.chapters)
        .values({
          id: chapterId,
          volumeId,
          title: DEFAULT_CHAPTER_TITLE,
          contentJson: EMPTY_DOC_JSON,
          wordCount: 0,
          sortOrder: (maxRow?.maxSortOrder ?? -1) + 1,
          createdAt: nowMs,
          updatedAt: nowMs,
        })
        .run()

      tx.update(schema.works)
        .set({ updatedAt: nowMs })
        .where(eq(schema.works.id, volume.workId))
        .run()

      tx.insert(schema.workState)
        .values({ workId: volume.workId, lastChapterId: chapterId })
        .onConflictDoUpdate({
          target: schema.workState.workId,
          set: { lastChapterId: chapterId },
        })
        .run()

      markChapterSearchDirty(tx, [chapterId])
      return volume.workId
    }),
  )

  return readTreeOrThrow(db, workId)
}

export function deleteChapter(db: Db, chapterId: string, nowMs: number): WorkTree {
  const workId = asPersistence(() =>
    db.transaction((tx) => {
      const chapter = tx
        .select({
          id: schema.chapters.id,
          wordCount: schema.chapters.wordCount,
          workId: schema.volumes.workId,
        })
        .from(schema.chapters)
        .innerJoin(schema.volumes, eq(schema.volumes.id, schema.chapters.volumeId))
        .innerJoin(schema.works, eq(schema.works.id, schema.volumes.workId))
        .where(
          and(
            eq(schema.chapters.id, chapterId),
            isNull(schema.chapters.deletedAt),
            isNull(schema.volumes.deletedAt),
            isNull(schema.works.deletedAt),
          ),
        )
        .get()
      if (chapter === undefined) throw notFound('章节不存在或已被删除。')

      tx.update(schema.chapters).set({ deletedAt: nowMs }).where(eq(schema.chapters.id, chapterId)).run()
      markChapterSearchDirty(tx, [chapterId])
      tx.update(schema.workState)
        .set({ lastChapterId: null })
        .where(
          and(
            eq(schema.workState.workId, chapter.workId),
            eq(schema.workState.lastChapterId, chapterId),
          ),
        )
        .run()
      addDailyWordsDelta(tx, -chapter.wordCount, nowMs)
      tx.update(schema.works)
        .set({ updatedAt: nowMs })
        .where(eq(schema.works.id, chapter.workId))
        .run()
      markChapterSearchDirty(tx, [chapterId])
      return chapter.workId
    }),
  )

  return readTreeOrThrow(db, workId)
}

export function renameChapter(
  db: Db,
  chapterId: string,
  title: string,
  nowMs: number,
): WorkTree {
  const workId = asPersistence(() =>
    db.transaction((tx) => {
      const chapter = tx
        .select({ id: schema.chapters.id, workId: schema.volumes.workId })
        .from(schema.chapters)
        .innerJoin(schema.volumes, eq(schema.volumes.id, schema.chapters.volumeId))
        .innerJoin(schema.works, eq(schema.works.id, schema.volumes.workId))
        .where(
          and(
            eq(schema.chapters.id, chapterId),
            isNull(schema.chapters.deletedAt),
            isNull(schema.volumes.deletedAt),
            isNull(schema.works.deletedAt),
          ),
        )
        .get()
      if (chapter === undefined) throw notFound('章节不存在或已被删除。')

      tx.update(schema.chapters)
        .set({ title, updatedAt: nowMs })
        .where(eq(schema.chapters.id, chapterId))
        .run()
      tx.update(schema.works)
        .set({ updatedAt: nowMs })
        .where(eq(schema.works.id, chapter.workId))
        .run()
      return chapter.workId
    }),
  )

  return readTreeOrThrow(db, workId)
}

export function reorderChapters(
  db: Db,
  volumeId: string,
  orderedChapterIds: string[],
  nowMs: number,
): WorkTree {
  const workId = asPersistence(() =>
    db.transaction((tx) => {
      const volume = tx
        .select({ workId: schema.volumes.workId })
        .from(schema.volumes)
        .innerJoin(schema.works, eq(schema.works.id, schema.volumes.workId))
        .where(
          and(
            eq(schema.volumes.id, volumeId),
            isNull(schema.volumes.deletedAt),
            isNull(schema.works.deletedAt),
          ),
        )
        .get()
      if (volume === undefined) throw notFound('卷不存在或已被删除。')

      const current = tx
        .select({ id: schema.chapters.id })
        .from(schema.chapters)
        .where(and(eq(schema.chapters.volumeId, volumeId), isNull(schema.chapters.deletedAt)))
        .all()
        .map((row) => row.id)

      const requested = new Set(orderedChapterIds)
      if (
        orderedChapterIds.length !== current.length ||
        requested.size !== orderedChapterIds.length ||
        current.some((id) => !requested.has(id))
      ) {
        throw conflict('章节排序数据已过期，请刷新后重试。')
      }

      orderedChapterIds.forEach((id, index) => {
        tx.update(schema.chapters)
          .set({ sortOrder: index, updatedAt: nowMs })
          .where(eq(schema.chapters.id, id))
          .run()
      })
      tx.update(schema.works)
        .set({ updatedAt: nowMs })
        .where(eq(schema.works.id, volume.workId))
        .run()
      return volume.workId
    }),
  )

  return readTreeOrThrow(db, workId)
}

export interface MoveChaptersResult {
  workId: string
  movedCount: number
}

/**
 * Moves one or more chapters into another volume (or another position of the
 * same volume). Only `volumeId` and `sortOrder` are written; content, word
 * counts, status, outline and today's stats stay untouched (tech §5.2).
 */
export function moveChapters(
  db: Db,
  chapterIds: string[],
  targetVolumeId: string,
  beforeChapterId: string | null,
  nowMs: number,
): MoveChaptersResult {
  if (chapterIds.length === 0) throw validation('请选择至少一章。')
  if (new Set(chapterIds).size !== chapterIds.length) {
    throw validation('所选章节有重复，请刷新后重试。')
  }

  return asPersistence(() =>
    db.transaction((tx) => {
      const movedRows = tx
        .select({
          id: schema.chapters.id,
          volumeId: schema.chapters.volumeId,
          sortOrder: schema.chapters.sortOrder,
          workId: schema.volumes.workId,
        })
        .from(schema.chapters)
        .innerJoin(schema.volumes, eq(schema.volumes.id, schema.chapters.volumeId))
        .innerJoin(schema.works, eq(schema.works.id, schema.volumes.workId))
        .where(
          and(
            inArray(schema.chapters.id, chapterIds),
            isNull(schema.chapters.deletedAt),
            isNull(schema.volumes.deletedAt),
            isNull(schema.works.deletedAt),
          ),
        )
        .all()
      if (movedRows.length !== chapterIds.length) {
        throw notFound('部分章节不存在或已被删除，请刷新后重试。')
      }
      const workId = movedRows[0]?.workId
      if (workId === undefined) throw notFound('章节不存在或已被删除。')
      if (movedRows.some((row) => row.workId !== workId)) {
        throw validation('所选章节不属于同一作品。')
      }

      const targetVolume = tx
        .select({ id: schema.volumes.id })
        .from(schema.volumes)
        .where(
          and(
            eq(schema.volumes.id, targetVolumeId),
            eq(schema.volumes.workId, workId),
            isNull(schema.volumes.deletedAt),
          ),
        )
        .get()
      if (targetVolume === undefined) throw notFound('目标卷不存在或已被删除。')

      const movedSet = new Set(chapterIds)
      if (beforeChapterId !== null && movedSet.has(beforeChapterId)) {
        throw validation('目标位置已失效，请刷新后重试。')
      }

      const orderedInVolume = (volumeId: string): string[] => {
        const rows = tx
          .select({ id: schema.chapters.id, sortOrder: schema.chapters.sortOrder })
          .from(schema.chapters)
          .where(and(eq(schema.chapters.volumeId, volumeId), isNull(schema.chapters.deletedAt)))
          .all()
        return rows
          .sort((a, b) =>
            a.sortOrder === b.sortOrder ? a.id.localeCompare(b.id) : a.sortOrder - b.sortOrder,
          )
          .map((row) => row.id)
      }

      const targetRest = orderedInVolume(targetVolume.id).filter((id) => !movedSet.has(id))
      if (beforeChapterId !== null && !targetRest.includes(beforeChapterId)) {
        throw validation('目标位置已失效，请刷新后重试。')
      }
      const insertAt =
        beforeChapterId === null ? targetRest.length : targetRest.indexOf(beforeChapterId)
      const targetOrder = [
        ...targetRest.slice(0, insertAt),
        ...chapterIds,
        ...targetRest.slice(insertAt),
      ]

      const sourceVolumeIds = Array.from(new Set(movedRows.map((row) => row.volumeId)))

      for (const volumeId of sourceVolumeIds) {
        if (volumeId === targetVolume.id) continue
        const rest = orderedInVolume(volumeId).filter((id) => !movedSet.has(id))
        rest.forEach((id, index) => {
          tx.update(schema.chapters)
            .set({ sortOrder: index })
            .where(eq(schema.chapters.id, id))
            .run()
        })
      }

      targetOrder.forEach((id, index) => {
        if (movedSet.has(id)) {
          tx.update(schema.chapters)
            .set({ volumeId: targetVolume.id, sortOrder: index, updatedAt: nowMs })
            .where(eq(schema.chapters.id, id))
            .run()
          return
        }
        const current = tx
          .select({ sortOrder: schema.chapters.sortOrder, volumeId: schema.chapters.volumeId })
          .from(schema.chapters)
          .where(eq(schema.chapters.id, id))
          .get()
        if (current === undefined) return
        if (current.sortOrder === index && current.volumeId === targetVolume.id) return
        tx.update(schema.chapters)
          .set({ sortOrder: index })
          .where(eq(schema.chapters.id, id))
          .run()
      })

      tx.update(schema.works).set({ updatedAt: nowMs }).where(eq(schema.works.id, workId)).run()
      return { workId, movedCount: chapterIds.length }
    }),
  )
}

export function markChapterOpened(db: Db, workId: string, chapterId: string): void {  asPersistence(() => {
    db.transaction((tx) => {
      const row = tx
        .select({ workId: schema.volumes.workId })
        .from(schema.chapters)
        .innerJoin(schema.volumes, eq(schema.volumes.id, schema.chapters.volumeId))
        .innerJoin(schema.works, eq(schema.works.id, schema.volumes.workId))
        .where(
          and(
            eq(schema.chapters.id, chapterId),
            eq(schema.volumes.workId, workId),
            isNull(schema.chapters.deletedAt),
            isNull(schema.volumes.deletedAt),
            isNull(schema.works.deletedAt),
          ),
        )
        .get()
      if (row === undefined) throw notFound('章节不存在或不属于当前作品。')

      tx.insert(schema.workState)
        .values({ workId, lastChapterId: chapterId })
        .onConflictDoUpdate({
          target: schema.workState.workId,
          set: { lastChapterId: chapterId },
        })
        .run()
    })
  })
}

/**
 * 保存正文。hooks.recordSessionChars 在**同一事务**内累加当前写作段的净增字数
 * （v1.6 tech §4.4 / T-5）：不新起写路径，也不靠「章末总字数相减」，切章不会假增。
 */
export function saveDraft(
  db: Db,
  request: SaveDraftRequest,
  nowMs: number,
  hooks?: { recordSessionChars: (tx: Db, workId: string, delta: number) => void },
): SaveDraftResult {
  const title = request.title.trim()
  const serialized = JSON.stringify(request.content)

  const outcome = asPersistence(() =>
    db.transaction((tx) => {
      const existing = tx
        .select({
          id: schema.chapters.id,
          volumeId: schema.chapters.volumeId,
          title: schema.chapters.title,
          contentJson: schema.chapters.contentJson,
          wordCount: schema.chapters.wordCount,
          updatedAt: schema.chapters.updatedAt,
          workId: schema.volumes.workId,
        })
        .from(schema.chapters)
        .innerJoin(schema.volumes, eq(schema.volumes.id, schema.chapters.volumeId))
        .innerJoin(schema.works, eq(schema.works.id, schema.volumes.workId))
        .where(
          and(
            eq(schema.chapters.id, request.chapterId),
            isNull(schema.chapters.deletedAt),
            isNull(schema.volumes.deletedAt),
            isNull(schema.works.deletedAt),
          ),
        )
        .get()

      if (existing === undefined) throw notFound('章节不存在或已被删除。')

      const changed = existing.title !== title || existing.contentJson !== serialized
      let wordCount = existing.wordCount

      if (changed) {
        wordCount = countDoc(request.content)
        const delta = wordCount - existing.wordCount

        tx.update(schema.chapters)
          .set({
            title,
            contentJson: serialized,
            wordCount,
            updatedAt: nowMs,
          })
          .where(eq(schema.chapters.id, request.chapterId))
          .run()

        tx.update(schema.works)
          .set({ updatedAt: nowMs })
          .where(eq(schema.works.id, existing.workId))
          .run()

        if (delta !== 0) {
          const day = localDayKey(nowMs)
          tx.insert(schema.dailyStats)
            .values({ day, wordsDelta: delta, updatedAt: nowMs })
            .onConflictDoUpdate({
              target: schema.dailyStats.day,
              set: {
                wordsDelta: sql`${schema.dailyStats.wordsDelta} + ${delta}`,
                updatedAt: nowMs,
              },
            })
            .run()
          hooks?.recordSessionChars(tx, existing.workId, delta)
        }
        markChapterSearchDirty(tx, [request.chapterId])
      }

      return {
        volumeId: existing.volumeId,
        workId: existing.workId,
        title: changed ? title : existing.title,
        wordCount,
        updatedAt: changed ? nowMs : existing.updatedAt,
        changed,
      }
    }),
  )

  const today = getTodayStats(db, nowMs)
  const volumeWordCount = getVolumeWordCount(db, outcome.volumeId)
  const workWordCount = getWorkWordCount(db, outcome.workId)
  const workRow = db
    .select({ updatedAt: schema.works.updatedAt })
    .from(schema.works)
    .where(eq(schema.works.id, outcome.workId))
    .get()

  let autoSnapshot: SaveDraftResult['autoSnapshot']
  try {
    autoSnapshot = { ...maybeCreateAutoSnapshot(db, request.chapterId, nowMs), warning: null }
  } catch {
    autoSnapshot = {
      created: false,
      warning: '自动快照创建失败，正文已保存；下次保存时会重试。',
    }
  }

  return {
    chapterId: request.chapterId,
    title: outcome.title,
    wordCount: outcome.wordCount,
    updatedAt: outcome.updatedAt,
    changed: outcome.changed,
    volumeWordCount,
    workWordCount,
    workUpdatedAt: workRow?.updatedAt ?? nowMs,
    today,
    autoSnapshot,
  }
}
