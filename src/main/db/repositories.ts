import { asc, desc, eq, inArray, sql } from 'drizzle-orm'
import type { BetterSQLite3Database } from 'drizzle-orm/better-sqlite3'
import type {
  ChapterMeta,
  ChapterContent,
  PmDoc,
  VolumeNode,
  WorkSummary,
  WorkTree,
} from '@shared/types'
import { pmDocSchema } from '@shared/schemas'
import * as schema from './schema'
import type { ChapterRow, VolumeRow, WorkRow } from './schema'

export type Db = BetterSQLite3Database<typeof schema>

const workWordCountSql = sql<number>`coalesce((
  select sum("chapters"."word_count")
  from "chapters"
  inner join "volumes" on "volumes"."id" = "chapters"."volume_id"
  where "volumes"."work_id" = "works"."id"
), 0)`

function toWorkSummary(row: WorkRow & { wordCount: number }): WorkSummary {
  return {
    id: row.id,
    title: row.title,
    genre: row.genre,
    synopsis: row.synopsis,
    targetWords: row.targetWords,
    wordCount: row.wordCount,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

function toChapterMeta(row: ChapterRow): ChapterMeta {
  return {
    id: row.id,
    title: row.title,
    wordCount: row.wordCount,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

export function listWorkSummaries(db: Db): WorkSummary[] {
  const rows = db
    .select({
      id: schema.works.id,
      title: schema.works.title,
      genre: schema.works.genre,
      synopsis: schema.works.synopsis,
      targetWords: schema.works.targetWords,
      createdAt: schema.works.createdAt,
      updatedAt: schema.works.updatedAt,
      wordCount: workWordCountSql,
    })
    .from(schema.works)
    .orderBy(desc(schema.works.updatedAt), desc(schema.works.createdAt))
    .all()

  return rows.map(toWorkSummary)
}

export function getWorkSummary(db: Db, workId: string): WorkSummary | null {
  const row = db
    .select({
      id: schema.works.id,
      title: schema.works.title,
      genre: schema.works.genre,
      synopsis: schema.works.synopsis,
      targetWords: schema.works.targetWords,
      createdAt: schema.works.createdAt,
      updatedAt: schema.works.updatedAt,
      wordCount: workWordCountSql,
    })
    .from(schema.works)
    .where(eq(schema.works.id, workId))
    .get()

  return row === undefined ? null : toWorkSummary(row)
}

export function listVolumeRows(db: Db, workId: string): VolumeRow[] {
  return db
    .select()
    .from(schema.volumes)
    .where(eq(schema.volumes.workId, workId))
    .orderBy(asc(schema.volumes.sortOrder), asc(schema.volumes.id))
    .all()
}

export function listChapterRowsForWork(db: Db, volumeIds: string[]): ChapterRow[] {
  if (volumeIds.length === 0) return []
  return db
    .select()
    .from(schema.chapters)
    .where(inArray(schema.chapters.volumeId, volumeIds))
    .orderBy(asc(schema.chapters.sortOrder), asc(schema.chapters.id))
    .all()
}

export function getWorkTree(db: Db, workId: string): WorkTree | null {
  const work = getWorkSummary(db, workId)
  if (work === null) return null

  const volumeRows = listVolumeRows(db, workId)
  const chapterRows = listChapterRowsForWork(
    db,
    volumeRows.map((volume) => volume.id),
  )

  const volumes: VolumeNode[] = volumeRows.map((volume) => ({
    id: volume.id,
    title: volume.title,
    wordCount: 0,
    chapters: [],
  }))
  const byId = new Map(volumes.map((volume) => [volume.id, volume]))
  const allChapterIds = new Set<string>()

  for (const row of chapterRows) {
    const volume = byId.get(row.volumeId)
    if (volume === undefined) continue
    volume.chapters.push(toChapterMeta(row))
    volume.wordCount += row.wordCount
    allChapterIds.add(row.id)
  }

  const state = db
    .select({ lastChapterId: schema.workState.lastChapterId })
    .from(schema.workState)
    .where(eq(schema.workState.workId, workId))
    .get()

  const savedChapterId = state?.lastChapterId ?? null
  const activeChapterId =
    savedChapterId !== null && allChapterIds.has(savedChapterId)
      ? savedChapterId
      : (volumes.find((volume) => volume.chapters.length > 0)?.chapters[0]?.id ?? null)

  return { work, volumes, activeChapterId }
}

export function getChapterRow(db: Db, chapterId: string): ChapterRow | null {
  const row = db
    .select()
    .from(schema.chapters)
    .where(eq(schema.chapters.id, chapterId))
    .get()
  return row ?? null
}

export function getChapterWorkId(db: Db, chapterId: string): string | null {
  const row = db
    .select({ workId: schema.volumes.workId })
    .from(schema.chapters)
    .innerJoin(schema.volumes, eq(schema.volumes.id, schema.chapters.volumeId))
    .where(eq(schema.chapters.id, chapterId))
    .get()
  return row?.workId ?? null
}

export function getChapterContent(db: Db, chapterId: string): ChapterContent | null {
  const row = getChapterRow(db, chapterId)
  if (row === null) return null

  let parsed: unknown
  try {
    parsed = JSON.parse(row.contentJson) as unknown
  } catch {
    return null
  }

  const contentResult = pmDocSchema.safeParse(parsed)
  if (!contentResult.success) return null

  return {
    ...toChapterMeta(row),
    content: contentResult.data as PmDoc,
  }
}

export function getVolumeWordCount(db: Db, volumeId: string): number {
  const row = db
    .select({ total: sql<number>`coalesce(sum(${schema.chapters.wordCount}), 0)` })
    .from(schema.chapters)
    .where(eq(schema.chapters.volumeId, volumeId))
    .get()
  return row?.total ?? 0
}

export function getWorkWordCount(db: Db, workId: string): number {
  const row = db
    .select({ total: sql<number>`coalesce(sum(${schema.chapters.wordCount}), 0)` })
    .from(schema.chapters)
    .innerJoin(schema.volumes, eq(schema.volumes.id, schema.chapters.volumeId))
    .where(eq(schema.volumes.workId, workId))
    .get()
  return row?.total ?? 0
}

export { toChapterMeta, toWorkSummary }
