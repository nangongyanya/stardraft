import { randomUUID } from 'node:crypto'
import { and, eq, isNull, sql } from 'drizzle-orm'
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
import { AppError, asPersistence, conflict, notFound } from '../errors'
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

export function markChapterOpened(db: Db, workId: string, chapterId: string): void {
  asPersistence(() => {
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

export function saveDraft(
  db: Db,
  request: SaveDraftRequest,
  nowMs: number,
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
