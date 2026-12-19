import { randomUUID } from 'node:crypto'
import { and, eq, isNull, sql } from 'drizzle-orm'
import type { WorkInput, WorkSummary, WorkTree } from '@shared/types'
import {
  DEFAULT_CHAPTER_TITLE,
  DEFAULT_WORK_VOLUME_TITLE,
} from '@shared/defaults'
import { EMPTY_DOC_JSON } from '@core/document'
import * as schema from '../db/schema'
import {
  getWorkSummary,
  getWorkTree,
  listWorkSummaries,
  toWorkSummary,
  type Db,
} from '../db/repositories'
import { asPersistence, notFound } from '../errors'
import { addDailyWordsDelta } from './stats'
import { markWorkSearchDirty } from './search'

export { createWorkFromTemplate } from './workTemplates'

export function listWorks(db: Db): WorkSummary[] {
  return listWorkSummaries(db)
}

export function createWork(db: Db, input: WorkInput, nowMs: number): WorkTree {
  const workId = randomUUID()
  const volumeId = randomUUID()
  const chapterId = randomUUID()

  asPersistence(() => {
    db.transaction((tx) => {
      tx.insert(schema.works)
        .values({
          id: workId,
          title: input.title,
          genre: input.genre,
          synopsis: input.synopsis,
          targetWords: input.targetWords,
          createdAt: nowMs,
          updatedAt: nowMs,
        })
        .run()

      tx.insert(schema.volumes)
        .values({
          id: volumeId,
          workId,
          title: DEFAULT_WORK_VOLUME_TITLE,
          sortOrder: 0,
          createdAt: nowMs,
          updatedAt: nowMs,
        })
        .run()

      tx.insert(schema.chapters)
        .values({
          id: chapterId,
          volumeId,
          title: DEFAULT_CHAPTER_TITLE,
          contentJson: EMPTY_DOC_JSON,
          wordCount: 0,
          sortOrder: 0,
          createdAt: nowMs,
          updatedAt: nowMs,
        })
        .run()

      tx.insert(schema.workState)
        .values({ workId, lastChapterId: chapterId })
        .run()
      markWorkSearchDirty(tx, workId)
    })
  })

  const tree = getWorkTree(db, workId)
  if (tree === null) throw notFound('作品创建后无法读取。')
  return tree
}

export function updateWork(
  db: Db,
  workId: string,
  input: WorkInput,
  nowMs: number,
): WorkSummary {
  asPersistence(() => {
    db.transaction((tx) => {
      const existing = tx
        .select({ id: schema.works.id })
        .from(schema.works)
        .where(and(eq(schema.works.id, workId), isNull(schema.works.deletedAt)))
        .get()
      if (existing === undefined) throw notFound('作品不存在或已被删除。')

      tx.update(schema.works)
        .set({
          title: input.title,
          genre: input.genre,
          synopsis: input.synopsis,
          targetWords: input.targetWords,
          updatedAt: nowMs,
        })
        .where(eq(schema.works.id, workId))
        .run()
    })
  })

  const summary = getWorkSummary(db, workId)
  if (summary === null) throw notFound('作品不存在或已被删除。')
  return summary
}

export function deleteWork(db: Db, workId: string, nowMs: number): void {
  asPersistence(() => {
    db.transaction((tx) => {
      const work = tx
        .select({ id: schema.works.id })
        .from(schema.works)
        .where(and(eq(schema.works.id, workId), isNull(schema.works.deletedAt)))
        .get()
      if (work === undefined) throw notFound('作品不存在或已被删除。')

      const wordRow = tx
        .select({ total: sql<number>`coalesce(sum(${schema.chapters.wordCount}), 0)` })
        .from(schema.chapters)
        .innerJoin(schema.volumes, eq(schema.volumes.id, schema.chapters.volumeId))
        .where(
          and(
            eq(schema.volumes.workId, workId),
            isNull(schema.volumes.deletedAt),
            isNull(schema.chapters.deletedAt),
          ),
        )
        .get()

      tx.update(schema.works)
        .set({ deletedAt: nowMs, updatedAt: nowMs })
        .where(eq(schema.works.id, workId))
        .run()
      markWorkSearchDirty(tx, workId)
      addDailyWordsDelta(tx, -(wordRow?.total ?? 0), nowMs)
    })
  })
}

export { toWorkSummary }
