import type Database from 'better-sqlite3'
import { and, asc, desc, eq, isNull, sql } from 'drizzle-orm'
import { docToText } from '@core/document'
import { findTextMatches, isFtsEligible, makeSearchSnippet } from '@core/search'
import { pmDocSchema } from '@shared/schemas'
import type {
  SearchField,
  SearchHit,
  SearchQueryRequest,
  SearchQueryResult,
  SearchRebuildResult,
} from '@shared/types'
import * as schema from '../db/schema'
import { getChapterRow, getChapterWorkId, type Db } from '../db/repositories'
import { AppError, notFound } from '../errors'

type SqliteDatabase = InstanceType<typeof Database>
type SearchEntityType = 'chapter' | 'work_outline'

export const SEARCH_INDEX_VERSION = 1

const MAX_QUEUE_VALUES = 400

interface SearchDocRow {
  doc_type: 'chapter' | 'work_outline'
  work_id: string | null
  volume_id: string | null
  chapter_id: string | null
  title: string | null
  body: string | null
  chapter_outline: string | null
  work_outline: string | null
}

interface QueueRow {
  entityType: SearchEntityType
  entityId: string
}

type Schedule = (callback: () => void) => void

function chapterBodyFromJson(contentJson: string): string {
  try {
    const parsed = JSON.parse(contentJson) as unknown
    const result = pmDocSchema.safeParse(parsed)
    return result.success ? docToText(result.data) : ''
  } catch {
    return ''
  }
}

function valuesForQueue(ids: string[]) {
  return Array.from(new Set(ids)).map((entityId) => ({ entityType: 'chapter' as const, entityId }))
}

/** Queue searchable chapter documents inside the caller's write transaction. */
export function markChapterSearchDirty(db: Db, ids: string[]): void {
  const values = valuesForQueue(ids)
  for (let index = 0; index < values.length; index += MAX_QUEUE_VALUES) {
    db.insert(schema.searchIndexQueue)
      .values(values.slice(index, index + MAX_QUEUE_VALUES))
      .onConflictDoNothing()
      .run()
  }
}

export function markWorkOutlineSearchDirty(db: Db, workId: string): void {
  db.insert(schema.searchIndexQueue)
    .values({ entityType: 'work_outline', entityId: workId })
    .onConflictDoNothing()
    .run()
}

export function markWorkSearchDirty(db: Db, workId: string): void {
  const chapterIds = db
    .select({ id: schema.chapters.id })
    .from(schema.chapters)
    .innerJoin(schema.volumes, eq(schema.volumes.id, schema.chapters.volumeId))
    .where(eq(schema.volumes.workId, workId))
    .all()
    .map((row) => row.id)
  markWorkOutlineSearchDirty(db, workId)
  markChapterSearchDirty(db, chapterIds)
}

export function markVolumeSearchDirty(db: Db, volumeId: string): void {
  const chapterIds = db
    .select({ id: schema.chapters.id })
    .from(schema.chapters)
    .where(eq(schema.chapters.volumeId, volumeId))
    .all()
    .map((row) => row.id)
  markChapterSearchDirty(db, chapterIds)
}

function deleteChapterDocument(tx: Db, chapterId: string): void {
  tx.run(sql`DELETE FROM search_fts WHERE doc_type = 'chapter' AND chapter_id = ${chapterId}`)
}

function deleteWorkDocument(tx: Db, workId: string): void {
  tx.run(sql`DELETE FROM search_fts WHERE doc_type = 'work_outline' AND work_id = ${workId}`)
}

/** A single document sync; callers provide the surrounding transaction. */
export function syncSearchDocument(
  tx: Db,
  entityType: SearchEntityType,
  entityId: string,
): void {
  if (entityType === 'chapter') {
    const row = getChapterRow(tx, entityId)
    const workId = row === null ? null : getChapterWorkId(tx, entityId)
    deleteChapterDocument(tx, entityId)
    if (row === null || workId === null) return
    const body = chapterBodyFromJson(row.contentJson)
    tx.run(sql`INSERT INTO search_fts (
        doc_type, work_id, volume_id, chapter_id, title, body, chapter_outline, work_outline
      ) VALUES (
        'chapter', ${workId}, ${row.volumeId}, ${row.id}, ${row.title}, ${body}, ${row.outline}, ''
      )`)
    return
  }

  const work = tx
    .select({ outline: schema.works.outline })
    .from(schema.works)
    .where(and(eq(schema.works.id, entityId), isNull(schema.works.deletedAt)))
    .get()
  deleteWorkDocument(tx, entityId)
  if (work === undefined) return
  tx.run(sql`INSERT INTO search_fts (
      doc_type, work_id, volume_id, chapter_id, title, body, chapter_outline, work_outline
    ) VALUES (
      'work_outline', ${entityId}, NULL, NULL, '', '', '', ${work.outline}
    )`)
}

function readQueue(db: Db): QueueRow[] {
  return db
    .select({
      entityType: schema.searchIndexQueue.entityType,
      entityId: schema.searchIndexQueue.entityId,
    })
    .from(schema.searchIndexQueue)
    .all() as QueueRow[]
}

function flushQueue(db: Db): void {
  const queue = readQueue(db)
  if (queue.length === 0) return
  db.transaction((tx) => {
    for (const row of queue) syncSearchDocument(tx, row.entityType, row.entityId)
    tx.delete(schema.searchIndexQueue).run()
  })
}

/**
 * Search index is derived data stored in the same SQLite database. Content
 * writes only enqueue work through mark* functions; query-time flushing and
 * the background initial/rebuild loop apply documents, so an FTS problem can
 * never roll back a saved chapter.
 */
export class SearchIndexService {
  private phase: 'building' | 'ready' | 'failed' = 'ready'
  private processed = 0
  private total = 0
  private errorMessage: string | null = null
  private building: Promise<void> | null = null
  private disposed = false
  private readonly batchSize: number
  private readonly schedule: Schedule
  private readonly now: () => number

  constructor(
    private readonly db: Db,
    private readonly sqlite: SqliteDatabase,
    options: { batchSize?: number; schedule?: Schedule; now?: () => number } = {},
  ) {
    this.batchSize = options.batchSize ?? 20
    this.schedule = options.schedule ?? ((callback) => setImmediate(callback))
    this.now = options.now ?? (() => Date.now())
  }

  start(): void {
    if (this.disposed) return
    try {
      const row = this.sqlite
        .prepare('SELECT version FROM search_index_meta WHERE id = 1')
        .get() as { version: number } | undefined
      if (row?.version === SEARCH_INDEX_VERSION) {
        this.phase = 'ready'
        return
      }
    } catch {
      // Fall through to rebuild; the app can still be used without an index.
    }
    this.beginRebuild()
  }

  whenIdle(): Promise<void> {
    return this.building ?? Promise.resolve()
  }

  getPhase(): { phase: 'building' | 'ready' | 'failed'; processed: number; total: number; error: string | null } {
    return {
      phase: this.phase,
      processed: this.processed,
      total: this.total,
      error: this.errorMessage,
    }
  }

  async rebuild(): Promise<SearchRebuildResult> {
    if (this.phase === 'building') return { started: false }
    this.beginRebuild()
    return { started: true }
  }

  private beginRebuild(): void {
    if (this.building !== null) return
    this.phase = 'building'
    this.processed = 0
    this.total = 0
    this.errorMessage = null
    const promise = this.runRebuild().finally(() => {
      if (this.building === promise) this.building = null
    })
    this.building = promise
  }

  private collectDocuments(): Array<{ type: SearchEntityType; id: string }> {
    const documents: Array<{ type: SearchEntityType; id: string }> = []
    const works = this.db
      .select({ id: schema.works.id })
      .from(schema.works)
      .where(isNull(schema.works.deletedAt))
      .orderBy(asc(schema.works.id))
      .all()
    for (const work of works) documents.push({ type: 'work_outline', id: work.id })

    const chapters = this.db
      .select({ id: schema.chapters.id })
      .from(schema.chapters)
      .innerJoin(schema.volumes, eq(schema.volumes.id, schema.chapters.volumeId))
      .innerJoin(schema.works, eq(schema.works.id, schema.volumes.workId))
      .where(
        and(
          isNull(schema.chapters.deletedAt),
          isNull(schema.volumes.deletedAt),
          isNull(schema.works.deletedAt),
        ),
      )
      .orderBy(asc(schema.chapters.id))
      .all()
    for (const chapter of chapters) documents.push({ type: 'chapter', id: chapter.id })
    return documents
  }

  private async runRebuild(): Promise<void> {
    try {
      this.db.transaction((tx) => {
        tx.run(sql`DELETE FROM search_fts`)
        tx.delete(schema.searchIndexMeta).run()
      })
      const documents = this.collectDocuments()
      this.total = documents.length

      for (let offset = 0; offset < documents.length; offset += this.batchSize) {
        await new Promise<void>((resolve) => this.schedule(resolve))
        if (this.disposed) return
        const chunk = documents.slice(offset, offset + this.batchSize)
        this.db.transaction((tx) => {
          for (const doc of chunk) syncSearchDocument(tx, doc.type, doc.id)
        })
        this.processed = Math.min(this.total, offset + chunk.length)
      }

      // Changes written while rebuilding are still in the durable queue.
      flushQueue(this.db)
      if (this.disposed) return
      this.sqlite
        .prepare(
          `INSERT INTO search_index_meta (id, version, rebuilt_at) VALUES (1, ?, ?)
           ON CONFLICT(id) DO UPDATE SET version = excluded.version, rebuilt_at = excluded.rebuilt_at`,
        )
        .run(SEARCH_INDEX_VERSION, this.now())
      this.phase = 'ready'
      this.processed = this.total
    } catch (error) {
      this.phase = 'failed'
      this.errorMessage = error instanceof Error ? error.message : 'search index rebuild failed'
    }
  }

  private failIndex(error: unknown): never {
    this.phase = 'failed'
    this.errorMessage = error instanceof Error ? error.message : 'search index failed'
    if (error instanceof AppError) throw error
    throw new AppError('SEARCH_FAILED', '搜索索引暂时不可用，请重试重建。', { cause: error })
  }

  private readCandidates(query: string, workId?: string, volumeId?: string, chapterId?: string): SearchDocRow[] {
    const conditions: string[] = []
    const params: unknown[] = []
    if (isFtsEligible(query)) {
      conditions.push('search_fts MATCH ?')
      params.push(`"${query.replaceAll('"', '""')}"`)
    }
    if (workId !== undefined) {
      conditions.push('work_id = ?')
      params.push(workId)
    }
    if (volumeId !== undefined) {
      conditions.push('volume_id = ?')
      params.push(volumeId)
    }
    if (chapterId !== undefined) {
      conditions.push('chapter_id = ?')
      params.push(chapterId)
    }
    const where = conditions.length > 0 ? ` WHERE ${conditions.join(' AND ')}` : ''
    return this.sqlite
      .prepare(
        `SELECT doc_type, work_id, volume_id, chapter_id, title, body, chapter_outline, work_outline
         FROM search_fts${where}`,
      )
      .all(...params) as SearchDocRow[]
  }

  async query(request: SearchQueryRequest): Promise<SearchQueryResult> {
    const query = request.query.trim()
    const length = Array.from(query).length
    if (length < 2 || length > 100) {
      throw new AppError('VALIDATION_FAILED', '搜索内容长度需为 2–100 个字符。')
    }
    if (request.volumeId !== undefined && request.workId === undefined) {
      throw new AppError('VALIDATION_FAILED', '按卷筛选前请先选择作品。')
    }
    if (request.chapterId !== undefined && request.workId === undefined) {
      throw new AppError('VALIDATION_FAILED', '按章筛选前请先选择作品。')
    }
    const offset = request.offset ?? 0
    const limit = request.limit ?? 50
    if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(limit) || limit < 1 || limit > 50) {
      throw new AppError('VALIDATION_FAILED', '搜索分页参数不合法。')
    }

    if (this.phase === 'building') {
      return { phase: 'building', processed: this.processed, total: this.total }
    }
    if (this.phase === 'failed') {
      throw new AppError('SEARCH_FAILED', '搜索索引暂时不可用，请重试重建。')
    }

    try {
      flushQueue(this.db)

      if (request.workId !== undefined) {
        const work = this.db
          .select({ id: schema.works.id })
          .from(schema.works)
          .where(and(eq(schema.works.id, request.workId), isNull(schema.works.deletedAt)))
          .get()
        if (work === undefined) throw notFound('筛选的作品不存在或已被删除。')
      }
      if (request.volumeId !== undefined && request.workId !== undefined) {
        const volume = this.db
          .select({ id: schema.volumes.id })
          .from(schema.volumes)
          .innerJoin(schema.works, eq(schema.works.id, schema.volumes.workId))
          .where(
            and(
              eq(schema.volumes.id, request.volumeId),
              eq(schema.volumes.workId, request.workId),
              isNull(schema.volumes.deletedAt),
              isNull(schema.works.deletedAt),
            ),
          )
          .get()
        if (volume === undefined) throw notFound('筛选的卷不存在或不属于该作品。')
      }
      if (request.chapterId !== undefined && request.workId !== undefined) {
        const chapter = this.db
          .select({ id: schema.chapters.id })
          .from(schema.chapters)
          .innerJoin(schema.volumes, eq(schema.volumes.id, schema.chapters.volumeId))
          .where(
            and(
              eq(schema.chapters.id, request.chapterId),
              eq(schema.volumes.workId, request.workId),
              isNull(schema.chapters.deletedAt),
              isNull(schema.volumes.deletedAt),
            ),
          )
          .get()
        if (chapter === undefined) throw notFound('筛选的章节不存在或不属于该作品。')
      }

      const rows = this.readCandidates(query, request.workId, request.volumeId, request.chapterId)
      const candidates = new Map<string, SearchDocRow>()
      for (const row of rows) {
        if (row.doc_type === 'work_outline' && row.work_id !== null) {
          candidates.set(`wo:${row.work_id}`, row)
        } else if (row.doc_type === 'chapter' && row.chapter_id !== null) {
          candidates.set(`c:${row.chapter_id}`, row)
        }
      }

      const workWhere = request.workId === undefined
        ? isNull(schema.works.deletedAt)
        : and(isNull(schema.works.deletedAt), eq(schema.works.id, request.workId))
      const workRows = this.db
        .select({ id: schema.works.id, title: schema.works.title })
        .from(schema.works)
        .where(workWhere)
        .orderBy(desc(schema.works.updatedAt), desc(schema.works.createdAt), asc(schema.works.id))
        .all()

      let total = 0
      const hits: SearchHit[] = []

      const addMatches = (
        text: string,
        field: SearchField,
        context: {
          workId: string
          workTitle: string
          volumeId: string | null
          volumeTitle: string | null
          chapterId: string | null
          chapterTitle: string | null
        },
      ): void => {
        if (text.length === 0) return
        for (const match of findTextMatches(text, query)) {
          if (total >= offset && hits.length < limit) {
            hits.push({
              id: `${field}:${context.chapterId ?? context.workId}:${match.offset}`,
              workId: context.workId,
              workTitle: context.workTitle,
              volumeId: context.volumeId,
              volumeTitle: context.volumeTitle,
              chapterId: context.chapterId,
              chapterTitle: context.chapterTitle,
              field,
              fieldOffset: match.offset,
              matchLength: match.length,
              snippet: makeSearchSnippet(text, match.offset, match.length),
            })
          }
          total += 1
        }
      }

      for (const work of workRows) {
        if (request.volumeId === undefined && request.chapterId === undefined) {
          const workDoc = candidates.get(`wo:${work.id}`)
          if (workDoc !== undefined) {
            addMatches(workDoc.work_outline ?? '', 'work_outline', {
              workId: work.id,
              workTitle: work.title,
              volumeId: null,
              volumeTitle: null,
              chapterId: null,
              chapterTitle: null,
            })
          }
        }

        const volumeWhere = request.volumeId === undefined
          ? and(eq(schema.volumes.workId, work.id), isNull(schema.volumes.deletedAt))
          : and(
              eq(schema.volumes.workId, work.id),
              eq(schema.volumes.id, request.volumeId),
              isNull(schema.volumes.deletedAt),
            )
        const volumes = this.db
          .select({ id: schema.volumes.id, title: schema.volumes.title })
          .from(schema.volumes)
          .where(volumeWhere)
          .orderBy(asc(schema.volumes.sortOrder), asc(schema.volumes.id))
          .all()

        for (const volume of volumes) {
          const chapters = this.db
            .select({ id: schema.chapters.id, title: schema.chapters.title })
            .from(schema.chapters)
            .where(
              and(
                eq(schema.chapters.volumeId, volume.id),
                isNull(schema.chapters.deletedAt),
              ),
            )
            .orderBy(asc(schema.chapters.sortOrder), asc(schema.chapters.id))
            .all()
          for (const chapter of chapters) {
            const doc = candidates.get(`c:${chapter.id}`)
            if (doc === undefined) continue
            const context = {
              workId: work.id,
              workTitle: work.title,
              volumeId: volume.id,
              volumeTitle: volume.title,
              chapterId: chapter.id,
              chapterTitle: chapter.title,
            }
            addMatches(doc.title ?? '', 'chapter_title', context)
            addMatches(doc.body ?? '', 'chapter_body', context)
            addMatches(doc.chapter_outline ?? '', 'chapter_outline', context)
          }
        }
      }

      return {
        phase: 'ready',
        total,
        hasMore: offset + hits.length < total,
        hits,
      }
    } catch (error) {
      if (error instanceof AppError && error.code !== 'PERSISTENCE_FAILED') throw error
      this.failIndex(error)
    }
  }

  dispose(): void {
    this.disposed = true
  }
}
