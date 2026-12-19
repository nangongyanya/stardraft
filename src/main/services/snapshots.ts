import { randomUUID } from 'node:crypto'
import { and, desc, eq, inArray } from 'drizzle-orm'
import type {
  PmDoc,
  SnapshotDetail,
  SnapshotMeta,
  SnapshotRestoreResult,
} from '@shared/types'
import { pmDocSchema } from '@shared/schemas'
import * as schema from '../db/schema'
import type { ChapterSnapshotRow } from '../db/schema'
import {
  getChapterContent,
  getChapterRow,
  getWorkTree,
  type Db,
} from '../db/repositories'
import { AppError, asPersistence, notFound, validation } from '../errors'
import { addDailyWordsDelta, getTodayStats } from './stats'
import { markChapterSearchDirty } from './search'

export const AUTO_SNAPSHOT_INTERVAL_MS = 10 * 60 * 1000
export const AUTO_SNAPSHOT_WORD_DELTA = 200
export const AUTO_SNAPSHOT_KEEP = 30
export const SNAPSHOT_NOTE_MAX = 100

function toSnapshotMeta(row: ChapterSnapshotRow): SnapshotMeta {
  return {
    id: row.id,
    chapterId: row.chapterId,
    kind: row.kind as SnapshotMeta['kind'],
    title: row.title,
    wordCount: row.wordCount,
    note: row.note,
    createdAt: row.createdAt,
  }
}

function parseSnapshotContent(row: ChapterSnapshotRow): PmDoc {
  let parsed: unknown
  try {
    parsed = JSON.parse(row.contentJson) as unknown
  } catch {
    throw new AppError('PERSISTENCE_FAILED', '快照内容损坏，无法读取。')
  }
  const result = pmDocSchema.safeParse(parsed)
  if (!result.success) throw new AppError('PERSISTENCE_FAILED', '快照内容损坏，无法读取。')
  return result.data
}

function readTreeOrThrow(db: Db, workId: string) {
  const tree = getWorkTree(db, workId)
  if (tree === null) throw notFound('作品不存在或已被删除。')
  return tree
}

export function listSnapshots(db: Db, chapterId: string): SnapshotMeta[] {
  if (getChapterRow(db, chapterId) === null) throw notFound('章节不存在或已被删除。')
  return db
    .select()
    .from(schema.chapterSnapshots)
    .where(eq(schema.chapterSnapshots.chapterId, chapterId))
    .orderBy(desc(schema.chapterSnapshots.createdAt), desc(schema.chapterSnapshots.id))
    .all()
    .map(toSnapshotMeta)
}

export function getSnapshot(db: Db, snapshotId: string): SnapshotDetail {
  const row = db
    .select()
    .from(schema.chapterSnapshots)
    .where(eq(schema.chapterSnapshots.id, snapshotId))
    .get()
  if (row === undefined) throw notFound('快照不存在或已被删除。')
  if (getChapterRow(db, row.chapterId) === null) throw notFound('快照所属章节已不存在。')
  return { ...toSnapshotMeta(row), content: parseSnapshotContent(row) }
}

export function createManualSnapshot(
  db: Db,
  chapterId: string,
  note: string | null | undefined,
  nowMs: number,
): SnapshotMeta {
  const normalizedNote = note?.trim() ? note.trim() : null
  if (normalizedNote !== null && [...normalizedNote].length > SNAPSHOT_NOTE_MAX) {
    throw validation('快照备注最多 100 个字符。', { note: '快照备注最多 100 个字符。' })
  }

  const id = randomUUID()
  asPersistence(() =>
    db.transaction((tx) => {
      const chapter = getChapterRow(tx, chapterId)
      if (chapter === null) throw notFound('章节不存在或已被删除。')
      tx.insert(schema.chapterSnapshots)
        .values({
          id,
          chapterId,
          kind: 'manual',
          title: chapter.title,
          contentJson: chapter.contentJson,
          wordCount: chapter.wordCount,
          note: normalizedNote,
          createdAt: nowMs,
        })
        .run()
    }),
  )
  return {
    id,
    chapterId,
    kind: 'manual',
    title: getChapterRow(db, chapterId)?.title ?? '',
    wordCount: getChapterRow(db, chapterId)?.wordCount ?? 0,
    note: normalizedNote,
    createdAt: nowMs,
  }
}

function pruneAutoSnapshots(db: Db, chapterId: string): void {
  const rows = db
    .select({ id: schema.chapterSnapshots.id })
    .from(schema.chapterSnapshots)
    .where(
      and(
        eq(schema.chapterSnapshots.chapterId, chapterId),
        eq(schema.chapterSnapshots.kind, 'auto'),
      ),
    )
    .orderBy(desc(schema.chapterSnapshots.createdAt), desc(schema.chapterSnapshots.id))
    .all()
  const stale = rows.slice(AUTO_SNAPSHOT_KEEP).map((row) => row.id)
  if (stale.length > 0) {
    db.delete(schema.chapterSnapshots).where(inArray(schema.chapterSnapshots.id, stale)).run()
  }
}

/**
 * Creates at most one automatic snapshot after a successful save. Callers must
 * isolate failures so that snapshot trouble never rolls back the save itself.
 */
export function maybeCreateAutoSnapshot(
  db: Db,
  chapterId: string,
  nowMs: number,
): { created: boolean } {
  return asPersistence(() =>
    db.transaction((tx) => {
      const chapter = getChapterRow(tx, chapterId)
      if (chapter === null) return { created: false }

      const latest = tx
        .select()
        .from(schema.chapterSnapshots)
        .where(eq(schema.chapterSnapshots.chapterId, chapterId))
        .orderBy(desc(schema.chapterSnapshots.createdAt), desc(schema.chapterSnapshots.id))
        .get()

      if (latest === undefined) {
        if (chapter.wordCount <= 0) return { created: false }
      } else {
        if (latest.title === chapter.title && latest.contentJson === chapter.contentJson) {
          return { created: false }
        }
        const dueByTime = nowMs - latest.createdAt >= AUTO_SNAPSHOT_INTERVAL_MS
        const dueByWords = Math.abs(chapter.wordCount - latest.wordCount) >= AUTO_SNAPSHOT_WORD_DELTA
        if (!dueByTime && !dueByWords) return { created: false }
      }

      tx.insert(schema.chapterSnapshots)
        .values({
          id: randomUUID(),
          chapterId,
          kind: 'auto',
          title: chapter.title,
          contentJson: chapter.contentJson,
          wordCount: chapter.wordCount,
          note: null,
          createdAt: nowMs,
        })
        .run()
      pruneAutoSnapshots(tx, chapterId)
      return { created: true }
    }),
  )
}

export function restoreSnapshot(
  db: Db,
  snapshotId: string,
  nowMs: number,
): SnapshotRestoreResult {
  const preRestoreSnapshotId = randomUUID()
  const ids = asPersistence(() =>
    db.transaction((tx) => {
      const snapshot = tx
        .select()
        .from(schema.chapterSnapshots)
        .where(eq(schema.chapterSnapshots.id, snapshotId))
        .get()
      if (snapshot === undefined) throw notFound('快照不存在或已被删除。')

      // Validate the stored snapshot before replacing any current content.
      parseSnapshotContent(snapshot)
      const current = getChapterRow(tx, snapshot.chapterId)
      if (current === null) throw notFound('快照所属章节已不存在。')
      const volume = tx
        .select({ workId: schema.volumes.workId })
        .from(schema.volumes)
        .where(eq(schema.volumes.id, current.volumeId))
        .get()
      if (volume === undefined) throw notFound('章节所属的卷不存在。')

      tx.insert(schema.chapterSnapshots)
        .values({
          id: preRestoreSnapshotId,
          chapterId: current.id,
          kind: 'pre_restore',
          title: current.title,
          contentJson: current.contentJson,
          wordCount: current.wordCount,
          note: '恢复前自动保存',
          createdAt: nowMs,
        })
        .run()

      tx.update(schema.chapters)
        .set({
          title: snapshot.title,
          contentJson: snapshot.contentJson,
          wordCount: snapshot.wordCount,
          updatedAt: nowMs,
        })
        .where(eq(schema.chapters.id, current.id))
        .run()
      tx.update(schema.works)
        .set({ updatedAt: nowMs })
        .where(eq(schema.works.id, volume.workId))
        .run()
      markChapterSearchDirty(tx, [current.id])
      addDailyWordsDelta(tx, snapshot.wordCount - current.wordCount, nowMs)
      return { chapterId: current.id, workId: volume.workId }
    }),
  )

  const content = getChapterContent(db, ids.chapterId)
  if (content === null) throw new AppError('PERSISTENCE_FAILED', '章节内容损坏，无法打开。')
  return {
    tree: readTreeOrThrow(db, ids.workId),
    chapter: content,
    today: getTodayStats(db, nowMs),
    snapshotId,
    preRestoreSnapshotId,
  }
}
