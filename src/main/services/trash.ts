import { and, eq, isNotNull, isNull } from 'drizzle-orm'
import type {
  TodayStats,
  TrashItem,
  TrashItemType,
  TrashRestoreResult,
} from '@shared/types'
import * as schema from '../db/schema'
import type { Db } from '../db/repositories'
import { asPersistence, conflict, notFound } from '../errors'
import { addDailyWordsDelta, getTodayStats } from './stats'
import { markChapterSearchDirty, markVolumeSearchDirty, markWorkSearchDirty } from './search'

type ItemRow = {
  id: string
  workId: string
  deletedAt: number | null
}

function findTrashWork(db: Db, workId: string): ItemRow | null {
  const row = db
    .select({
      id: schema.works.id,
      workId: schema.works.id,
      deletedAt: schema.works.deletedAt,
    })
    .from(schema.works)
    .where(and(eq(schema.works.id, workId), isNotNull(schema.works.deletedAt)))
    .get()
  return row ?? null
}

function findTrashVolume(db: Db, volumeId: string): ItemRow | null {
  const row = db
    .select({
      id: schema.volumes.id,
      workId: schema.volumes.workId,
      deletedAt: schema.volumes.deletedAt,
    })
    .from(schema.volumes)
    .where(and(eq(schema.volumes.id, volumeId), isNotNull(schema.volumes.deletedAt)))
    .get()
  return row ?? null
}

function findTrashChapter(db: Db, chapterId: string): ItemRow | null {
  const row = db
    .select({
      id: schema.chapters.id,
      workId: schema.volumes.workId,
      deletedAt: schema.chapters.deletedAt,
    })
    .from(schema.chapters)
    .innerJoin(schema.volumes, eq(schema.volumes.id, schema.chapters.volumeId))
    .where(and(eq(schema.chapters.id, chapterId), isNotNull(schema.chapters.deletedAt)))
    .get()
  return row ?? null
}

/** Lists every row that was itself moved to trash, including descendants whose parent is also in trash. */
export function listTrash(db: Db): TrashItem[] {
  const works = db
    .select({
      id: schema.works.id,
      title: schema.works.title,
      deletedAt: schema.works.deletedAt,
    })
    .from(schema.works)
    .all()
  const volumes = db
    .select({
      id: schema.volumes.id,
      workId: schema.volumes.workId,
      title: schema.volumes.title,
      deletedAt: schema.volumes.deletedAt,
    })
    .from(schema.volumes)
    .all()
  const chapters = db
    .select({
      id: schema.chapters.id,
      volumeId: schema.chapters.volumeId,
      title: schema.chapters.title,
      wordCount: schema.chapters.wordCount,
      deletedAt: schema.chapters.deletedAt,
    })
    .from(schema.chapters)
    .all()

  const workById = new Map(works.map((row) => [row.id, row]))
  const volumeById = new Map(volumes.map((row) => [row.id, row]))
  const items: TrashItem[] = []

  for (const work of works) {
    if (work.deletedAt === null) continue
    const volumeIds = new Set(
      volumes
        .filter((volume) => volume.workId === work.id && volume.deletedAt === null)
        .map((volume) => volume.id),
    )
    const includedChapters = chapters.filter(
      (chapter) => volumeIds.has(chapter.volumeId) && chapter.deletedAt === null,
    )
    items.push({
      itemType: 'work',
      itemId: work.id,
      displayName: work.title,
      workId: work.id,
      workTitle: work.title,
      deletedAt: work.deletedAt,
      wordCount: includedChapters.reduce((sum, chapter) => sum + chapter.wordCount, 0),
      chapterCount: includedChapters.length,
      restoreBlockedBy: null,
    })
  }

  for (const volume of volumes) {
    if (volume.deletedAt === null) continue
    const work = workById.get(volume.workId)
    const includedChapters = chapters.filter(
      (chapter) => chapter.volumeId === volume.id && chapter.deletedAt === null,
    )
    items.push({
      itemType: 'volume',
      itemId: volume.id,
      displayName: volume.title,
      workId: volume.workId,
      workTitle: work?.title ?? '',
      deletedAt: volume.deletedAt,
      wordCount: includedChapters.reduce((sum, chapter) => sum + chapter.wordCount, 0),
      chapterCount: includedChapters.length,
      restoreBlockedBy: work?.deletedAt !== null && work !== undefined ? 'work' : null,
    })
  }

  for (const chapter of chapters) {
    if (chapter.deletedAt === null) continue
    const volume = volumeById.get(chapter.volumeId)
    const work = volume === undefined ? undefined : workById.get(volume.workId)
    let blockedBy: TrashItem['restoreBlockedBy'] = null
    if (work?.deletedAt != null) blockedBy = 'work'
    else if (volume?.deletedAt != null) blockedBy = 'volume'
    items.push({
      itemType: 'chapter',
      itemId: chapter.id,
      displayName: chapter.title,
      workId: volume?.workId ?? '',
      workTitle: work?.title ?? '',
      deletedAt: chapter.deletedAt,
      wordCount: chapter.wordCount,
      chapterCount: 1,
      restoreBlockedBy: blockedBy,
    })
  }

  return items.sort(
    (left, right) => right.deletedAt - left.deletedAt || right.itemId.localeCompare(left.itemId),
  )
}

function restoreChapter(db: Db, chapterId: string, nowMs: number): { workId: string; total: number } {
  return asPersistence(() =>
    db.transaction((tx) => {
      const chapter = tx
        .select()
        .from(schema.chapters)
        .where(and(eq(schema.chapters.id, chapterId), isNotNull(schema.chapters.deletedAt)))
        .get()
      if (chapter === undefined) throw notFound('章节不在回收站中。')
      const volume = tx.select().from(schema.volumes).where(eq(schema.volumes.id, chapter.volumeId)).get()
      if (volume === undefined) throw notFound('章节所属的卷不存在。')
      if (volume.deletedAt !== null) throw conflict('请先恢复所属卷。')
      const work = tx.select().from(schema.works).where(eq(schema.works.id, volume.workId)).get()
      if (work === undefined) throw notFound('章节所属的作品不存在。')
      if (work.deletedAt !== null) throw conflict('请先恢复所属作品。')

      tx.update(schema.chapters)
        .set({ deletedAt: null, updatedAt: nowMs })
        .where(eq(schema.chapters.id, chapterId))
        .run()
      const siblings = tx
        .select({ id: schema.chapters.id })
        .from(schema.chapters)
        .where(and(eq(schema.chapters.volumeId, chapter.volumeId), isNull(schema.chapters.deletedAt)))
        .orderBy(schema.chapters.sortOrder, schema.chapters.id)
        .all()
      siblings.forEach((row, index) => {
        tx.update(schema.chapters)
          .set({ sortOrder: index })
          .where(eq(schema.chapters.id, row.id))
          .run()
      })
      const amount = chapter.wordCount
      if (amount !== 0) addDailyWordsDelta(tx, amount, nowMs)
      tx.update(schema.works).set({ updatedAt: nowMs }).where(eq(schema.works.id, volume.workId)).run()
      markChapterSearchDirty(tx, [chapterId])
      return { workId: volume.workId, total: amount }
    }),
  )
}

function restoreVolume(db: Db, volumeId: string, nowMs: number): { workId: string; total: number } {
  return asPersistence(() =>
    db.transaction((tx) => {
      const volume = tx
        .select()
        .from(schema.volumes)
        .where(and(eq(schema.volumes.id, volumeId), isNotNull(schema.volumes.deletedAt)))
        .get()
      if (volume === undefined) throw notFound('卷不在回收站中。')
      const work = tx.select().from(schema.works).where(eq(schema.works.id, volume.workId)).get()
      if (work === undefined) throw notFound('卷所属的作品不存在。')
      if (work.deletedAt !== null) throw conflict('请先恢复所属作品。')
      const includedChapters = tx
        .select({ wordCount: schema.chapters.wordCount })
        .from(schema.chapters)
        .where(and(eq(schema.chapters.volumeId, volumeId), isNull(schema.chapters.deletedAt)))
        .all()
      tx.update(schema.volumes)
        .set({ deletedAt: null, updatedAt: nowMs })
        .where(eq(schema.volumes.id, volumeId))
        .run()
      const siblings = tx
        .select({ id: schema.volumes.id })
        .from(schema.volumes)
        .where(and(eq(schema.volumes.workId, volume.workId), isNull(schema.volumes.deletedAt)))
        .orderBy(schema.volumes.sortOrder, schema.volumes.id)
        .all()
      siblings.forEach((row, index) => {
        tx.update(schema.volumes)
          .set({ sortOrder: index })
          .where(eq(schema.volumes.id, row.id))
          .run()
      })
      const amount = includedChapters.reduce((sum, row) => sum + row.wordCount, 0)
      if (amount !== 0) addDailyWordsDelta(tx, amount, nowMs)
      tx.update(schema.works).set({ updatedAt: nowMs }).where(eq(schema.works.id, volume.workId)).run()
      markVolumeSearchDirty(tx, volumeId)
      return { workId: volume.workId, total: amount }
    }),
  )
}

function restoreWork(db: Db, workId: string, nowMs: number): { workId: string; total: number } {
  return asPersistence(() =>
    db.transaction((tx) => {
      const work = tx
        .select()
        .from(schema.works)
        .where(and(eq(schema.works.id, workId), isNotNull(schema.works.deletedAt)))
        .get()
      if (work === undefined) throw notFound('作品不在回收站中。')
      const rows = tx
        .select({ wordCount: schema.chapters.wordCount })
        .from(schema.chapters)
        .innerJoin(schema.volumes, eq(schema.volumes.id, schema.chapters.volumeId))
        .where(
          and(
            eq(schema.volumes.workId, workId),
            isNull(schema.volumes.deletedAt),
            isNull(schema.chapters.deletedAt),
          ),
        )
        .all()
      tx.update(schema.works)
        .set({ deletedAt: null, updatedAt: nowMs })
        .where(eq(schema.works.id, workId))
        .run()
      const amount = rows.reduce((sum, row) => sum + row.wordCount, 0)
      if (amount !== 0) addDailyWordsDelta(tx, amount, nowMs)
      markWorkSearchDirty(tx, workId)
      return { workId, total: amount }
    }),
  )
}

export function restoreTrashItem(
  db: Db,
  itemType: TrashItemType,
  itemId: string,
  nowMs: number,
): TrashRestoreResult {
  const outcome =
    itemType === 'work'
      ? restoreWork(db, itemId, nowMs)
      : itemType === 'volume'
        ? restoreVolume(db, itemId, nowMs)
        : restoreChapter(db, itemId, nowMs)
  const today: TodayStats = getTodayStats(db, nowMs)
  return { workId: outcome.workId, itemType, today }
}

export function permanentlyDeleteTrashItem(
  db: Db,
  itemType: TrashItemType,
  itemId: string,
): void {
  asPersistence(() => {
    db.transaction((tx) => {
      let changes: number
      if (itemType === 'work') {
        changes = tx
          .delete(schema.works)
          .where(and(eq(schema.works.id, itemId), isNotNull(schema.works.deletedAt)))
          .run().changes
      } else if (itemType === 'volume') {
        changes = tx
          .delete(schema.volumes)
          .where(and(eq(schema.volumes.id, itemId), isNotNull(schema.volumes.deletedAt)))
          .run().changes
      } else {
        changes = tx
          .delete(schema.chapters)
          .where(and(eq(schema.chapters.id, itemId), isNotNull(schema.chapters.deletedAt)))
          .run().changes
      }
      if (changes === 0) throw notFound('回收站中不存在这个条目。')
    })
  })
}

export function emptyTrash(db: Db): void {
  asPersistence(() => {
    db.transaction((tx) => {
      tx.delete(schema.works).where(isNotNull(schema.works.deletedAt)).run()
      tx.delete(schema.volumes).where(isNotNull(schema.volumes.deletedAt)).run()
      tx.delete(schema.chapters).where(isNotNull(schema.chapters.deletedAt)).run()
    })
  })
}

// Referenced by tests to make missing-row errors explicit.
export { findTrashChapter, findTrashVolume, findTrashWork }
