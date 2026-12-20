import { randomUUID } from 'node:crypto'
import { and, asc, desc, eq, inArray, isNull } from 'drizzle-orm'
import type {
  PlotThreadCreateRequest,
  PlotThreadDetail,
  PlotThreadListRequest,
  PlotThreadSummary,
  PlotThreadType,
  PlotThreadUpdateRequest,
} from '@shared/types'
import {
  codePointLength,
  isPlotThreadStatusForType,
  plotThreadTypeSchema,
  plotThreadStatusSchema,
} from '@shared/schemas'
import * as schema from '../db/schema'
import type { PlotThreadRow } from '../db/schema'
import { getChapterWorkId, type Db } from '../db/repositories'
import { asPersistence, notFound, validation } from '../errors'
import { bumpStoryRevision } from './storyRevision'

function normalizeName(name: string): string {
  const trimmed = name.trim()
  const length = codePointLength(trimmed)
  if (length === 0) throw validation('请输入名称', { name: '请输入名称' })
  if (length > 100) {
    throw validation('名称不能超过 100 个字符', { name: '名称不能超过 100 个字符' })
  }
  return trimmed
}

function ensureValidTypeStatus(type: PlotThreadType, status: PlotThreadSummary['status']): void {
  if (!plotThreadTypeSchema.safeParse(type).success) throw validation('条目类型无效。')
  if (!plotThreadStatusSchema.safeParse(status).success) throw validation('条目状态无效。')
  if (!isPlotThreadStatusForType(type, status)) {
    throw validation('状态与类型不匹配', { status: '状态与类型不匹配' })
  }
}

function ensureActiveWork(db: Db, workId: string): void {
  const work = db
    .select({ id: schema.works.id })
    .from(schema.works)
    .where(and(eq(schema.works.id, workId), isNull(schema.works.deletedAt)))
    .get()
  if (work === undefined) throw notFound('作品不存在或已被删除。')
}

function activeChapterIds(db: Db, threadId: string): string[] {
  return db
    .select({ id: schema.plotThreadChapters.chapterId })
    .from(schema.plotThreadChapters)
    .innerJoin(schema.chapters, eq(schema.chapters.id, schema.plotThreadChapters.chapterId))
    .innerJoin(schema.volumes, eq(schema.volumes.id, schema.chapters.volumeId))
    .innerJoin(schema.works, eq(schema.works.id, schema.volumes.workId))
    .where(
      and(
        eq(schema.plotThreadChapters.threadId, threadId),
        isNull(schema.chapters.deletedAt),
        isNull(schema.volumes.deletedAt),
        isNull(schema.works.deletedAt),
      ),
    )
    .orderBy(
      asc(schema.volumes.sortOrder),
      asc(schema.volumes.id),
      asc(schema.chapters.sortOrder),
      asc(schema.chapters.id),
    )
    .all()
    .map((row) => row.id)
}

function validateChapterIds(db: Db, workId: string, chapterIds: string[]): string[] {
  const unique = Array.from(new Set(chapterIds))
  if (unique.length === 0) return []
  const rows = db
    .select({ id: schema.chapters.id })
    .from(schema.chapters)
    .innerJoin(schema.volumes, eq(schema.volumes.id, schema.chapters.volumeId))
    .innerJoin(schema.works, eq(schema.works.id, schema.volumes.workId))
    .where(
      and(
        inArray(schema.chapters.id, unique),
        eq(schema.volumes.workId, workId),
        isNull(schema.chapters.deletedAt),
        isNull(schema.volumes.deletedAt),
        isNull(schema.works.deletedAt),
      ),
    )
    .all()
  if (rows.length !== unique.length) {
    throw validation('部分关联章节不存在、不属于当前作品或已在回收站。')
  }
  return unique
}

function toSummary(row: PlotThreadRow, chapterCount: number): PlotThreadSummary {
  return {
    id: row.id,
    workId: row.workId,
    name: row.name,
    type: row.type as PlotThreadType,
    status: row.status as PlotThreadSummary['status'],
    chapterCount,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

function findActiveThread(db: Db, threadId: string): PlotThreadRow {
  const row = db
    .select({
      id: schema.plotThreads.id,
      workId: schema.plotThreads.workId,
      name: schema.plotThreads.name,
      type: schema.plotThreads.type,
      status: schema.plotThreads.status,
      notes: schema.plotThreads.notes,
      createdAt: schema.plotThreads.createdAt,
      updatedAt: schema.plotThreads.updatedAt,
    })
    .from(schema.plotThreads)
    .innerJoin(schema.works, eq(schema.works.id, schema.plotThreads.workId))
    .where(and(eq(schema.plotThreads.id, threadId), isNull(schema.works.deletedAt)))
    .get()
  if (row === undefined) throw notFound('情节线或伏笔不存在，或所属作品已被删除。')
  return row
}

export function listPlotThreads(db: Db, request: PlotThreadListRequest): PlotThreadSummary[] {
  ensureActiveWork(db, request.workId)
  const conditions = [eq(schema.plotThreads.workId, request.workId)]
  if (request.type !== undefined) conditions.push(eq(schema.plotThreads.type, request.type))
  if (request.status !== undefined) conditions.push(eq(schema.plotThreads.status, request.status))
  const rows = db
    .select()
    .from(schema.plotThreads)
    .where(and(...conditions))
    .orderBy(desc(schema.plotThreads.updatedAt), desc(schema.plotThreads.id))
    .all()

  const result: PlotThreadSummary[] = []
  for (const row of rows) {
    const chapterIds = activeChapterIds(db, row.id)
    if (request.chapterId !== undefined && !chapterIds.includes(request.chapterId)) continue
    result.push(toSummary(row, chapterIds.length))
  }
  return result
}

export function getPlotThread(db: Db, threadId: string): PlotThreadDetail {
  const row = findActiveThread(db, threadId)
  const chapterIds = activeChapterIds(db, threadId)
  return {
    ...toSummary(row, chapterIds.length),
    notes: row.notes,
    chapterIds,
  }
}

export function listPlotThreadsForChapter(db: Db, chapterId: string): PlotThreadSummary[] {
  const workId = getChapterWorkId(db, chapterId)
  if (workId === null) throw notFound('章节不存在或已被删除。')
  return listPlotThreads(db, { workId, chapterId })
}

export function createPlotThread(
  db: Db,
  request: PlotThreadCreateRequest,
  nowMs: number,
): PlotThreadDetail {
  ensureActiveWork(db, request.workId)
  const name = normalizeName(request.name)
  ensureValidTypeStatus(request.type, request.status)
  const chapterIds = validateChapterIds(db, request.workId, request.chapterIds)
  const threadId = randomUUID()
  asPersistence(() => {
    db.transaction((tx) => {
      tx.insert(schema.plotThreads)
        .values({
          id: threadId,
          workId: request.workId,
          name,
          type: request.type,
          status: request.status,
          notes: request.notes,
          createdAt: nowMs,
          updatedAt: nowMs,
        })
        .run()
      for (const chapterId of chapterIds) {
        tx.insert(schema.plotThreadChapters).values({ threadId, chapterId }).run()
      }
      bumpStoryRevision(tx as unknown as Db, request.workId, nowMs)
    })
  })
  return getPlotThread(db, threadId)
}

export function updatePlotThread(
  db: Db,
  request: PlotThreadUpdateRequest,
  nowMs: number,
): PlotThreadDetail {
  const existing = findActiveThread(db, request.threadId)
  ensureActiveWork(db, existing.workId)
  const name = normalizeName(request.name)
  ensureValidTypeStatus(existing.type as PlotThreadType, request.status)
  const chapterIds = validateChapterIds(db, existing.workId, request.chapterIds)
  asPersistence(() => {
    db.transaction((tx) => {
      tx.update(schema.plotThreads)
        .set({ name, status: request.status, notes: request.notes, updatedAt: nowMs })
        .where(eq(schema.plotThreads.id, request.threadId))
        .run()
      tx.delete(schema.plotThreadChapters)
        .where(eq(schema.plotThreadChapters.threadId, request.threadId))
        .run()
      for (const chapterId of chapterIds) {
        tx.insert(schema.plotThreadChapters).values({ threadId: request.threadId, chapterId }).run()
      }
      const extension = tx.select().from(schema.storyCommitments).where(eq(schema.storyCommitments.threadId, request.threadId)).get()
      if (extension !== undefined) {
        if (request.status === 'resolved' || request.status === 'paid_off') {
          if (extension.trackingState !== 'resolved' || extension.resolvedChapterId !== null) {
            tx.update(schema.storyCommitments).set({ trackingState: 'resolved', resolvedChapterId: null, updatedAt: nowMs }).where(eq(schema.storyCommitments.threadId, request.threadId)).run()
          }
        } else if (extension.trackingState === 'resolved') {
          tx.update(schema.storyCommitments).set({ trackingState: 'tracking', resolvedChapterId: null, updatedAt: nowMs }).where(eq(schema.storyCommitments.threadId, request.threadId)).run()
        }
      }
      bumpStoryRevision(tx as unknown as Db, existing.workId, nowMs)
    })
  })
  return getPlotThread(db, request.threadId)
}

export function deletePlotThread(db: Db, threadId: string): void {
  const existing = findActiveThread(db, threadId)
  asPersistence(() => {
    db.transaction((tx) => {
      tx.delete(schema.plotThreads).where(eq(schema.plotThreads.id, threadId)).run()
      bumpStoryRevision(tx as unknown as Db, existing.workId, Date.now())
    })
  })
}
