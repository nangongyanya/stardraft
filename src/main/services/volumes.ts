import { randomUUID } from 'node:crypto'
import { eq, sql } from 'drizzle-orm'
import type { WorkTree } from '@shared/types'
import { DEFAULT_VOLUME_TITLE } from '@shared/defaults'
import * as schema from '../db/schema'
import { getWorkTree, type Db } from '../db/repositories'
import { asPersistence, conflict, notFound } from '../errors'
import { addDailyWordsDelta } from './stats'

function readTreeOrThrow(db: Db, workId: string): WorkTree {
  const tree = getWorkTree(db, workId)
  if (tree === null) throw notFound('作品不存在或已被删除。')
  return tree
}

export function createVolume(db: Db, workId: string, nowMs: number): WorkTree {
  const volumeId = randomUUID()

  asPersistence(() => {
    db.transaction((tx) => {
      const work = tx.select({ id: schema.works.id }).from(schema.works).where(eq(schema.works.id, workId)).get()
      if (work === undefined) throw notFound('作品不存在或已被删除。')

      const row = tx
        .select({ maxSortOrder: sql<number>`coalesce(max(${schema.volumes.sortOrder}), -1)` })
        .from(schema.volumes)
        .where(eq(schema.volumes.workId, workId))
        .get()

      tx.insert(schema.volumes)
        .values({
          id: volumeId,
          workId,
          title: DEFAULT_VOLUME_TITLE,
          sortOrder: (row?.maxSortOrder ?? -1) + 1,
          createdAt: nowMs,
          updatedAt: nowMs,
        })
        .run()

      tx.update(schema.works).set({ updatedAt: nowMs }).where(eq(schema.works.id, workId)).run()
    })
  })

  return readTreeOrThrow(db, workId)
}

export function renameVolume(db: Db, volumeId: string, title: string, nowMs: number): WorkTree {
  const workId = asPersistence(() =>
    db.transaction((tx) => {
      const volume = tx
        .select({ id: schema.volumes.id, workId: schema.volumes.workId })
        .from(schema.volumes)
        .where(eq(schema.volumes.id, volumeId))
        .get()
      if (volume === undefined) throw notFound('卷不存在或已被删除。')

      tx.update(schema.volumes)
        .set({ title, updatedAt: nowMs })
        .where(eq(schema.volumes.id, volumeId))
        .run()
      tx.update(schema.works).set({ updatedAt: nowMs }).where(eq(schema.works.id, volume.workId)).run()
      return volume.workId
    }),
  )

  return readTreeOrThrow(db, workId)
}

export function deleteVolume(db: Db, volumeId: string, nowMs: number): WorkTree {
  const workId = asPersistence(() =>
    db.transaction((tx) => {
      const volume = tx
        .select({ id: schema.volumes.id, workId: schema.volumes.workId })
        .from(schema.volumes)
        .where(eq(schema.volumes.id, volumeId))
        .get()
      if (volume === undefined) throw notFound('卷不存在或已被删除。')

      const countRow = tx
        .select({ count: sql<number>`count(*)` })
        .from(schema.volumes)
        .where(eq(schema.volumes.workId, volume.workId))
        .get()
      if ((countRow?.count ?? 0) <= 1) {
        throw conflict('作品至少需要一个卷，不能删除最后一个卷。')
      }

      const wordRow = tx
        .select({ total: sql<number>`coalesce(sum(${schema.chapters.wordCount}), 0)` })
        .from(schema.chapters)
        .where(eq(schema.chapters.volumeId, volumeId))
        .get()

      tx.delete(schema.volumes).where(eq(schema.volumes.id, volumeId)).run()
      addDailyWordsDelta(tx, -(wordRow?.total ?? 0), nowMs)
      tx.update(schema.works).set({ updatedAt: nowMs }).where(eq(schema.works.id, volume.workId)).run()
      return volume.workId
    }),
  )

  return readTreeOrThrow(db, workId)
}

export function reorderVolumes(
  db: Db,
  workId: string,
  orderedVolumeIds: string[],
  nowMs: number,
): WorkTree {
  asPersistence(() => {
    db.transaction((tx) => {
      const work = tx.select({ id: schema.works.id }).from(schema.works).where(eq(schema.works.id, workId)).get()
      if (work === undefined) throw notFound('作品不存在或已被删除。')

      const current = tx
        .select({ id: schema.volumes.id })
        .from(schema.volumes)
        .where(eq(schema.volumes.workId, workId))
        .all()
        .map((row) => row.id)

      const requested = new Set(orderedVolumeIds)
      if (
        orderedVolumeIds.length !== current.length ||
        requested.size !== orderedVolumeIds.length ||
        current.some((id) => !requested.has(id))
      ) {
        throw conflict('卷排序数据已过期，请刷新后重试。')
      }

      orderedVolumeIds.forEach((id, index) => {
        tx.update(schema.volumes)
          .set({ sortOrder: index, updatedAt: nowMs })
          .where(eq(schema.volumes.id, id))
          .run()
      })
      tx.update(schema.works).set({ updatedAt: nowMs }).where(eq(schema.works.id, workId)).run()
    })
  })

  return readTreeOrThrow(db, workId)
}
