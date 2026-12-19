import { randomUUID } from 'node:crypto'
import { asc, desc, eq } from 'drizzle-orm'
import type {
  Material,
  MaterialInput,
  MaterialListRequest,
  MaterialListResult,
  MaterialSummary,
} from '@shared/types'
import * as schema from '../db/schema'
import type { Db } from '../db/repositories'
import { asPersistence, notFound } from '../errors'

function normalizeInput(input: MaterialInput): MaterialInput {
  return {
    title: input.title.trim(),
    body: input.body.trim(),
    tags: Array.from(new Set(input.tags.map((tag) => tag.trim()))),
    source: input.source.trim(),
  }
}

function makeExcerpt(body: string): string {
  return Array.from(body.replace(/\s+/gu, ' ').trim()).slice(0, 120).join('')
}

function tagsByMaterial(db: Db): Map<string, string[]> {
  const result = new Map<string, string[]>()
  const rows = db
    .select({ materialId: schema.materialTags.materialId, tag: schema.materialTags.tag })
    .from(schema.materialTags)
    .orderBy(asc(schema.materialTags.materialId), asc(schema.materialTags.sortOrder))
    .all()
  for (const row of rows) {
    const tags = result.get(row.materialId) ?? []
    tags.push(row.tag)
    result.set(row.materialId, tags)
  }
  return result
}

function getMaterialOrThrow(db: Db, id: string): Material {
  const row = db.select().from(schema.materials).where(eq(schema.materials.id, id)).get()
  if (row === undefined) throw notFound('素材不存在或已被删除。')
  const tags = db
    .select({ tag: schema.materialTags.tag })
    .from(schema.materialTags)
    .where(eq(schema.materialTags.materialId, id))
    .orderBy(asc(schema.materialTags.sortOrder))
    .all()
    .map((item) => item.tag)
  return {
    id: row.id,
    title: row.title,
    body: row.body,
    excerpt: makeExcerpt(row.body),
    tags,
    source: row.source,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

export function getMaterial(db: Db, id: string): Material {
  return asPersistence(() => getMaterialOrThrow(db, id))
}

export function listMaterials(db: Db, request: MaterialListRequest = {}): MaterialListResult {
  return asPersistence(() => {
    const rows = db
      .select()
      .from(schema.materials)
      .orderBy(desc(schema.materials.updatedAt), desc(schema.materials.id))
      .all()
    const tagsByRow = tagsByMaterial(db)
    const query = (request.query ?? '').trim().toLowerCase()
    const tag = (request.tag ?? '').trim()
    const summaries: MaterialSummary[] = []
    for (const row of rows) {
      const tags = tagsByRow.get(row.id) ?? []
      if (tag.length > 0 && !tags.includes(tag)) continue
      if (
        query.length > 0 &&
        ![
          row.title.toLowerCase(),
          row.body.toLowerCase(),
          row.source.toLowerCase(),
          ...tags.map((item) => item.toLowerCase()),
        ].some((value) => value.includes(query))
      ) {
        continue
      }
      summaries.push({
        id: row.id,
        title: row.title,
        excerpt: makeExcerpt(row.body),
        tags,
        source: row.source,
        updatedAt: row.updatedAt,
      })
    }
    const allTags = Array.from(new Set(Array.from(tagsByRow.values()).flat())).sort((a, b) =>
      a.localeCompare(b, 'zh-Hans-CN'),
    )
    return { items: summaries, total: summaries.length, tags: allTags }
  })
}

export function createMaterial(db: Db, input: MaterialInput, nowMs: number): Material {
  const normalized = normalizeInput(input)
  const id = randomUUID()
  asPersistence(() => {
      db.transaction((tx) => {
        tx.insert(schema.materials)
          .values({
            id,
            title: normalized.title,
            body: normalized.body,
            source: normalized.source,
            createdAt: nowMs,
            updatedAt: nowMs,
          })
          .run()
        normalized.tags.forEach((tag, index) => {
          tx.insert(schema.materialTags)
            .values({ materialId: id, tag, sortOrder: index })
            .run()
        })
      })
    })
  return asPersistence(() => getMaterialOrThrow(db, id))
}

export function updateMaterial(
  db: Db,
  id: string,
  input: MaterialInput,
  nowMs: number,
): Material {
  const normalized = normalizeInput(input)
  asPersistence(() => {
      db.transaction((tx) => {
        const existing = tx
          .select({ id: schema.materials.id })
          .from(schema.materials)
          .where(eq(schema.materials.id, id))
          .get()
        if (existing === undefined) throw notFound('素材不存在或已被删除。')
        tx.update(schema.materials)
          .set({
            title: normalized.title,
            body: normalized.body,
            source: normalized.source,
            updatedAt: nowMs,
          })
          .where(eq(schema.materials.id, id))
          .run()
        tx.delete(schema.materialTags).where(eq(schema.materialTags.materialId, id)).run()
        normalized.tags.forEach((tag, index) => {
          tx.insert(schema.materialTags)
            .values({ materialId: id, tag, sortOrder: index })
            .run()
        })
      })
    })
  return asPersistence(() => getMaterialOrThrow(db, id))
}

export function deleteMaterial(db: Db, id: string): null {
  asPersistence(() => {
    let deleted = false
    db.transaction((tx) => {
      const result = tx.delete(schema.materials).where(eq(schema.materials.id, id)).run()
      deleted = result.changes > 0
      if (!deleted) throw notFound('素材不存在或已被删除。')
    })
    if (!deleted) throw notFound('素材不存在或已被删除。')
  })
  return null
}
