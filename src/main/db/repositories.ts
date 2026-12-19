import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm'
import type { BetterSQLite3Database } from 'drizzle-orm/better-sqlite3'
import type {
  ChapterMeta,
  ChapterContent,
  ChapterStatus,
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
    and "volumes"."deleted_at" is null
    and "chapters"."deleted_at" is null
), 0)`

function toWorkSummary(
  row: Pick<
    WorkRow,
    'id' | 'title' | 'genre' | 'synopsis' | 'targetWords' | 'createdAt' | 'updatedAt'
  > & { wordCount: number },
): WorkSummary {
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
    status: row.status as ChapterStatus,
    outline: row.outline,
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
    .where(isNull(schema.works.deletedAt))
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
    .where(and(eq(schema.works.id, workId), isNull(schema.works.deletedAt)))
    .get()

  return row === undefined ? null : toWorkSummary(row)
}

export function listVolumeRows(db: Db, workId: string): VolumeRow[] {
  return db
    .select()
    .from(schema.volumes)
    .where(and(eq(schema.volumes.workId, workId), isNull(schema.volumes.deletedAt)))
    .orderBy(asc(schema.volumes.sortOrder), asc(schema.volumes.id))
    .all()
}

export function listChapterRowsForWork(db: Db, volumeIds: string[]): ChapterRow[] {
  if (volumeIds.length === 0) return []
  return db
    .select()
    .from(schema.chapters)
    .where(and(inArray(schema.chapters.volumeId, volumeIds), isNull(schema.chapters.deletedAt)))
    .orderBy(asc(schema.chapters.sortOrder), asc(schema.chapters.id))
    .all()
}

export function getWorkTree(db: Db, workId: string): WorkTree | null {
  const work = getWorkSummary(db, workId)
  if (work === null) return null
  const outlineRow = db
    .select({ outline: schema.works.outline })
    .from(schema.works)
    .where(and(eq(schema.works.id, workId), isNull(schema.works.deletedAt)))
    .get()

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

  return { work, volumes, activeChapterId, workOutline: outlineRow?.outline ?? '' }
}

export function getChapterRow(db: Db, chapterId: string): ChapterRow | null {
  const row = db
    .select()
    .from(schema.chapters)
    .where(and(eq(schema.chapters.id, chapterId), isNull(schema.chapters.deletedAt)))
    .get()
  if (row === undefined) return null
  const parent = db
    .select({ id: schema.volumes.id })
    .from(schema.volumes)
    .innerJoin(schema.works, eq(schema.works.id, schema.volumes.workId))
    .where(
      and(
        eq(schema.volumes.id, row.volumeId),
        isNull(schema.volumes.deletedAt),
        isNull(schema.works.deletedAt),
      ),
    )
    .get()
  return parent === undefined ? null : row
}

export function getChapterWorkId(db: Db, chapterId: string): string | null {
  const row = db
    .select({ workId: schema.volumes.workId })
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
    .where(
      and(
        eq(schema.chapters.volumeId, volumeId),
        isNull(schema.chapters.deletedAt),
      ),
    )
    .get()
  return row?.total ?? 0
}

export function getWorkWordCount(db: Db, workId: string): number {
  const row = db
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
  return row?.total ?? 0
}

export { toChapterMeta, toWorkSummary }
