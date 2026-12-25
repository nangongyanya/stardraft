import { mkdir, readFile, readdir, stat, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { and, eq, inArray, isNull } from 'drizzle-orm'
import type {
  BatchReplaceApplyRequest,
  BatchReplaceApplyResult,
  BatchReplaceOptions,
  BatchReplacePreviewRequest,
  BatchReplacePreviewResult,
  BatchReplaceScope,
  BatchReplaceUndoResult,
  BatchTargetKind,
  BatchTextTarget,
  PmDoc,
} from '@shared/types'
import { countDoc } from '@core/word-count'
import { queryValidationError, replaceInDoc, replaceInText } from '@core/batch-replace'
import * as schema from '../db/schema'
import type { Db } from '../db/repositories'
import { notFound, validation } from '../errors'
import { markChapterSearchDirty } from './search'

const MAX_HIT_ROWS = 500
const SIDECAR_DIR = 'batch-undo'
const SIDECAR_KEEP = 5
const SNAPSHOT_NOTE_PREFIX = '批量替换前 · '

interface SidecarText {
  kind: BatchTargetKind
  id: string
  field: string
  before: string
}

interface Sidecar {
  batchId: string
  createdAt: number
  texts: SidecarText[]
}

interface TextSlot {
  kind: BatchTargetKind
  field: string
  rows: () => { id: string; label: string; value: string }[]
  write: (t: Db, id: string, value: string, nowMs: number) => void
}

function sidecarDir(dataDir: string): string {
  return join(dataDir, SIDECAR_DIR)
}

function sidecarPath(dataDir: string, batchId: string): string {
  return join(sidecarDir(dataDir), `batch-replace-${batchId}.json`)
}

async function writeSidecar(dataDir: string, sidecar: Sidecar): Promise<void> {
  await mkdir(sidecarDir(dataDir), { recursive: true })
  await writeFile(sidecarPath(dataDir, sidecar.batchId), JSON.stringify(sidecar, null, 2), 'utf8')
}

async function readSidecar(dataDir: string, batchId: string): Promise<Sidecar | null> {
  try {
    const raw = await readFile(sidecarPath(dataDir, batchId), 'utf8')
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null) return null
    return parsed as Sidecar
  } catch {
    return null
  }
}

async function pruneSidecars(dataDir: string): Promise<void> {
  const dir = sidecarDir(dataDir)
  let names: string[]
  try {
    names = await readdir(dir)
  } catch {
    return
  }
  const files = names.filter((name) => name.startsWith('batch-replace-') && name.endsWith('.json'))
  if (files.length <= SIDECAR_KEEP) return
  const stats = await Promise.all(
    files.map(async (name) => ({ name, mtime: (await stat(join(dir, name))).mtimeMs })),
  )
  stats.sort((a, b) => a.mtime - b.mtime)
  for (const entry of stats.slice(0, stats.length - SIDECAR_KEEP)) {
    try {
      await unlink(join(dir, entry.name))
    } catch {
      // Best effort: 保留文件不影响库内数据。
    }
  }
}

/** 逐字引用字段（故事引句、文风样段）里的命中数：替换后这些证据会变成「未验证」。 */
function countQuoteHits(
  db: Db,
  chapterIds: string[],
  query: string,
  options: BatchReplaceOptions,
): number {
  if (chapterIds.length === 0) return 0
  const quotes = db
    .select({ text: schema.storyEntryEvidence.quoteText })
    .from(schema.storyEntryEvidence)
    .where(inArray(schema.storyEntryEvidence.chapterId, chapterIds))
    .all()
  let hits = 0
  for (const quote of quotes) {
    hits += replaceInText(quote.text, query, '', options).hits
  }
  return hits
}

function workChapters(db: Db, workId: string): {
  id: string
  volumeId: string
  title: string
  outline: string
  contentJson: string
  wordCount: number
}[] {
  return db
    .select({
      id: schema.chapters.id,
      volumeId: schema.chapters.volumeId,
      title: schema.chapters.title,
      outline: schema.chapters.outline,
      contentJson: schema.chapters.contentJson,
      wordCount: schema.chapters.wordCount,
    })
    .from(schema.chapters)
    .innerJoin(schema.volumes, eq(schema.chapters.volumeId, schema.volumes.id))
    .where(and(eq(schema.volumes.workId, workId), isNull(schema.chapters.deletedAt)))
    .orderBy(schema.volumes.sortOrder, schema.chapters.sortOrder)
    .all()
}

function bodyChapterFilter(scope: BatchReplaceScope): (chapter: { id: string; volumeId: string }) => boolean {
  if (scope.chapterBody === 'all') return () => true
  if (scope.chapterBody === 'volume') {
    const volumeId = scope.volumeId ?? null
    return (chapter) => volumeId !== null && chapter.volumeId === volumeId
  }
  if (scope.chapterBody === 'selected') {
    const ids = new Set(scope.chapterIds ?? [])
    return (chapter) => ids.has(chapter.id)
  }
  return () => false
}

function excerptOf(text: string, query: string, options: BatchReplaceOptions): string {
  if (text.length === 0) return ''
  const index = options.regex
    ? (() => {
        try {
          const pattern = new RegExp(query, options.caseSensitive ? '' : 'i')
          const match = pattern.exec(text)
          return match === null ? 0 : match.index
        } catch {
          return 0
        }
      })()
    : (() => {
        const haystack = options.caseSensitive ? text : text.toLowerCase()
        const needle = options.caseSensitive ? query : query.toLowerCase()
        const found = haystack.indexOf(needle)
        return found === -1 ? 0 : found
      })()
  const start = Math.max(0, index - 20)
  const end = Math.min(text.length, index + query.length + 20)
  const prefix = start > 0 ? '…' : ''
  const suffix = end < text.length ? '…' : ''
  return `${prefix}${text.slice(start, end).replace(/\s+/g, ' ')}${suffix}`
}

function textSlots(db: Db, workId: string, scope: BatchReplaceScope): TextSlot[] {
  const slots: TextSlot[] = []

  if (scope.workOutline) {
    slots.push({
      kind: 'work_outline',
      field: 'outline',
      rows: () => {
        const row = db
          .select({ id: schema.works.id, title: schema.works.title, outline: schema.works.outline })
          .from(schema.works)
          .where(and(eq(schema.works.id, workId), isNull(schema.works.deletedAt)))
          .get()
        return row === undefined ? [] : [{ id: row.id, label: `${row.title} · 作品大纲`, value: row.outline }]
      },
      write: (t, id, value, nowMs) => {
        t.update(schema.works)
          .set({ outline: value, updatedAt: nowMs })
          .where(eq(schema.works.id, id))
          .run()
      },
    })
  }

  if (scope.chapterOutlines) {
    // 位置限定到某卷 / 某一章时，章节大纲跟着一起收窄，避免只替换了正文却改到全书大纲。
    const outlineFilter =
      scope.chapterBody === 'volume' || scope.chapterBody === 'selected' ? bodyChapterFilter(scope) : null
    slots.push({
      kind: 'chapter_outline',
      field: 'outline',
      rows: () =>
        workChapters(db, workId)
          .filter((chapter) => outlineFilter === null || outlineFilter(chapter))
          .map((chapter) => ({
            id: chapter.id,
            label: `${chapter.title} · 章节大纲`,
            value: chapter.outline,
          })),
      write: (t, id, value, nowMs) => {
        t.update(schema.chapters)
          .set({ outline: value, updatedAt: nowMs })
          .where(eq(schema.chapters.id, id))
          .run()
      },
    })
  }

  const settings = scope.settingLibrary
  if (settings !== null && (settings.summary || settings.detail)) {
    if (settings.summary) {
      slots.push({
        kind: 'setting_summary',
        field: 'summary',
        rows: () =>
          db
            .select({ id: schema.settingEntities.id, name: schema.settingEntities.name, summary: schema.settingEntities.summary })
            .from(schema.settingEntities)
            .where(eq(schema.settingEntities.workId, workId))
            .all()
            .map((row) => ({ id: row.id, label: `${row.name} · 摘要`, value: row.summary })),
        write: (t, id, value, nowMs) => {
          t.update(schema.settingEntities)
            .set({ summary: value, updatedAt: nowMs })
            .where(eq(schema.settingEntities.id, id))
            .run()
        },
      })
    }
    if (settings.detail) {
      slots.push({
        kind: 'setting_detail',
        field: 'details',
        rows: () =>
          db
            .select({ id: schema.settingEntities.id, name: schema.settingEntities.name, details: schema.settingEntities.details })
            .from(schema.settingEntities)
            .where(eq(schema.settingEntities.workId, workId))
            .all()
            .map((row) => ({ id: row.id, label: `${row.name} · 详细描述`, value: row.details })),
        write: (t, id, value, nowMs) => {
          t.update(schema.settingEntities)
            .set({ details: value, updatedAt: nowMs })
            .where(eq(schema.settingEntities.id, id))
            .run()
        },
      })
    }
  }

  if (settings !== null && settings.relationship) {
    slots.push({
      kind: 'setting_relationship',
      field: 'description',
      rows: () =>
        db
          .select({
            id: schema.characterRelationships.id,
            name: schema.characterRelationships.name,
            description: schema.characterRelationships.description,
          })
          .from(schema.characterRelationships)
          .where(eq(schema.characterRelationships.workId, workId))
          .all()
          .map((row) => ({ id: row.id, label: `${row.name} · 关系说明`, value: row.description })),
      write: (t, id, value, nowMs) => {
        t.update(schema.characterRelationships)
          .set({ description: value, updatedAt: nowMs })
          .where(eq(schema.characterRelationships.id, id))
          .run()
      },
    })
  }

  if (settings !== null && settings.timeline) {
    slots.push({
      kind: 'setting_timeline',
      field: 'description',
      rows: () =>
        db
          .select({
            id: schema.timelineEvents.id,
            title: schema.timelineEvents.title,
            description: schema.timelineEvents.description,
          })
          .from(schema.timelineEvents)
          .where(eq(schema.timelineEvents.workId, workId))
          .all()
          .map((row) => ({ id: row.id, label: `${row.title} · 事件描述`, value: row.description })),
      write: (t, id, value, nowMs) => {
        t.update(schema.timelineEvents)
          .set({ description: value, updatedAt: nowMs })
          .where(eq(schema.timelineEvents.id, id))
          .run()
      },
    })
  }

  const story = scope.storyBible
  if (story !== null && story.readable) {
    slots.push({
      kind: 'story_readable',
      field: 'statement',
      rows: () =>
        db
          .select({ id: schema.storyEntries.id, statement: schema.storyEntries.statement })
          .from(schema.storyEntries)
          .where(eq(schema.storyEntries.workId, workId))
          .all()
          .map((row) => ({ id: row.id, label: `${row.statement.slice(0, 24)} · 可读陈述`, value: row.statement })),
      write: (t, id, value, nowMs) => {
        t.update(schema.storyEntries)
          .set({ statement: value, updatedAt: nowMs })
          .where(eq(schema.storyEntries.id, id))
          .run()
      },
    })
  }

  if (story !== null && story.summaryDraft) {
    slots.push({
      kind: 'story_summary',
      field: 'content',
      rows: () =>
        db
          .select({ id: schema.storySummaries.id, content: schema.storySummaries.content })
          .from(schema.storySummaries)
          .where(eq(schema.storySummaries.workId, workId))
          .all()
          .map((row) => ({ id: row.id, label: `${row.content.slice(0, 24)} · 摘要`, value: row.content })),
      write: (t, id, value, nowMs) => {
        t.update(schema.storySummaries)
          .set({ content: value, updatedAt: nowMs })
          .where(eq(schema.storySummaries.id, id))
          .run()
      },
    })
  }

  if (story !== null && story.voiceNote) {
    slots.push({
      kind: 'story_voice',
      field: 'styleNotes',
      rows: () =>
        db
          .select({ id: schema.storyVoiceProfiles.id, name: schema.storyVoiceProfiles.name, styleNotes: schema.storyVoiceProfiles.styleNotes })
          .from(schema.storyVoiceProfiles)
          .where(eq(schema.storyVoiceProfiles.workId, workId))
          .all()
          .map((row) => ({ id: row.id, label: `${row.name} · 文风说明`, value: row.styleNotes })),
      write: (t, id, value, nowMs) => {
        t.update(schema.storyVoiceProfiles)
          .set({ styleNotes: value, updatedAt: nowMs })
          .where(eq(schema.storyVoiceProfiles.id, id))
          .run()
      },
    })
  }

  if (scope.materials) {
    slots.push({
      kind: 'material_body',
      field: 'body',
      rows: () =>
        db
          .select({ id: schema.materials.id, title: schema.materials.title, body: schema.materials.body })
          .from(schema.materials)
          .all()
          .map((row) => ({ id: row.id, label: `${row.title} · 素材正文`, value: row.body })),
      write: (t, id, value, nowMs) => {
        t.update(schema.materials)
          .set({ body: value, updatedAt: nowMs })
          .where(eq(schema.materials.id, id))
          .run()
      },
    })
  }

  return slots
}

function assertQuery(query: string, options: BatchReplaceOptions): void {
  const error = queryValidationError(query, options)
  if (error !== null) throw validation(error)
}

function parseDoc(contentJson: string): PmDoc {
  try {
    return JSON.parse(contentJson) as PmDoc
  } catch {
    return { type: 'doc', content: [] }
  }
}

export function previewBatchReplace(db: Db, request: BatchReplacePreviewRequest): BatchReplacePreviewResult {
  assertQuery(request.query, request.options)
  const { workId, query, replacement, options, scope } = request

  const groups = new Map<BatchTargetKind, { hits: number; items: number }>()
  const hits: BatchReplacePreviewResult['hits'] = []
  const textTargets: BatchTextTarget[] = []
  let totalHits = 0
  let estimatedChars = 0

  for (const slot of textSlots(db, workId, scope)) {
    for (const row of slot.rows()) {
      if (row.value === '') continue
      const result = replaceInText(row.value, query, replacement, options)
      if (result.hits === 0) continue
      totalHits += result.hits
      estimatedChars += row.value.length
      textTargets.push({ kind: slot.kind, id: row.id, field: slot.field, hits: result.hits })
      const group = groups.get(slot.kind) ?? { hits: 0, items: 0 }
      groups.set(slot.kind, { hits: group.hits + result.hits, items: group.items + 1 })
      if (hits.length < MAX_HIT_ROWS) {
        hits.push({
          kind: slot.kind,
          targetId: row.id,
          title: row.label,
          excerpt: excerptOf(row.value, query, options),
          hits: result.hits,
        })
      }
    }
  }

  const bodyFilter = bodyChapterFilter(scope)
  const matchedChapterIds: string[] = []
  let skippedCrossParagraph = 0
  for (const chapter of workChapters(db, workId)) {
    if (!bodyFilter(chapter)) continue
    const doc = parseDoc(chapter.contentJson)
    const result = replaceInDoc(doc, query, replacement, options)
    skippedCrossParagraph += result.skippedCrossParagraph
    if (result.hits === 0) continue
    totalHits += result.hits
    estimatedChars += countDoc(doc)
    matchedChapterIds.push(chapter.id)
    const group = groups.get('chapter_body') ?? { hits: 0, items: 0 }
    groups.set('chapter_body', { hits: group.hits + result.hits, items: group.items + 1 })
    if (hits.length < MAX_HIT_ROWS) {
      hits.push({
        kind: 'chapter_body',
        targetId: chapter.id,
        title: chapter.title,
        excerpt: excerptOf(readableText(doc), query, options),
        hits: result.hits,
      })
    }
  }

  const quoteHits = countQuoteHits(db, matchedChapterIds, query, options)
  const warnings: string[] = []
  if (skippedCrossParagraph > 0) {
    warnings.push(`跨段落命中（词被换行拆开）不会被替换，请手动处理这 ${skippedCrossParagraph} 处。`)
  }
  if (quoteHits > 0) {
    warnings.push(`其中 ${quoteHits} 处落在故事圣经引用的原句里，替换后这些证据会变成「未验证」。`)
  }

  const orderedGroups = [...groups.entries()].map(([kind, value]) => ({ kind, ...value }))
  return {
    totalHits,
    chapterCount: matchedChapterIds.length,
    estimatedChars,
    skippedCrossParagraph,
    quoteHits,
    groups: orderedGroups,
    hits,
    more: Math.max(0, totalHits - hits.length),
    chapterIds: matchedChapterIds,
    textTargets,
    warnings,
  }
}

function readableText(doc: PmDoc): string {
  return (doc.content ?? [])
    .map((paragraph) => (paragraph.content ?? []).map((node) => node.text).join(''))
    .join('\n')
}

export async function prepareBatchReplace(
  dataDir: string,
  nowMs: number,
): Promise<{ batchId: string; createdAt: number }> {
  const batchId = randomUUID()
  await writeSidecar(dataDir, { batchId, createdAt: nowMs, texts: [] })
  await pruneSidecars(dataDir)
  return { batchId, createdAt: nowMs }
}

export async function applyBatchReplaceChunk(
  db: Db,
  dataDir: string,
  request: BatchReplaceApplyRequest,
  nowMs: number,
): Promise<BatchReplaceApplyResult> {
  assertQuery(request.query, request.options)
  const { batchId, query, replacement, options } = request

  const sidecar = (await readSidecar(dataDir, batchId)) ?? { batchId, createdAt: nowMs, texts: [] }

  const textWrites: { slotWrite: TextSlot['write']; kind: BatchTargetKind; id: string; field: string; before: string; after: string }[] = []
  if (request.textTargets !== undefined && request.textTargets.length > 0) {
    const slots = textSlots(db, request.workId, {
      workOutline: true,
      chapterOutlines: true,
      settingLibrary: { summary: true, detail: true, relationship: true, timeline: true },
      storyBible: { readable: true, summaryDraft: true, voiceNote: true },
      materials: true,
      chapterBody: 'none',
    })
    for (const target of request.textTargets) {
      const slot = slots.find((item) => item.kind === target.kind && item.field === target.field)
      if (slot === undefined) continue
      const row = slot.rows().find((item) => item.id === target.id)
      if (row === undefined) continue
      const result = replaceInText(row.value, query, replacement, options)
      if (result.hits === 0) continue
      textWrites.push({ slotWrite: slot.write, kind: target.kind, id: target.id, field: target.field, before: row.value, after: result.text })
    }
  }

  if (textWrites.length > 0) {
    sidecar.texts.push(
      ...textWrites.map((item) => ({ kind: item.kind, id: item.id, field: item.field, before: item.before })),
    )
    await writeSidecar(dataDir, sidecar)
  }

  let chaptersDone = 0
  let hits = 0
  let skippedCrossParagraph = 0

  db.transaction((tx) => {
    for (const chapterId of request.chapterIds) {
      const row = tx
        .select({
          id: schema.chapters.id,
          title: schema.chapters.title,
          contentJson: schema.chapters.contentJson,
          wordCount: schema.chapters.wordCount,
        })
        .from(schema.chapters)
        .where(and(eq(schema.chapters.id, chapterId), isNull(schema.chapters.deletedAt)))
        .get()
      if (row === undefined) continue
      const original = parseDoc(row.contentJson)
      const result = replaceInDoc(original, query, replacement, options)
      skippedCrossParagraph += result.skippedCrossParagraph
      if (result.hits === 0) continue

      tx.insert(schema.chapterSnapshots)
        .values({
          id: randomUUID(),
          chapterId,
          kind: 'manual',
          title: row.title,
          contentJson: row.contentJson,
          wordCount: row.wordCount,
          note: `${SNAPSHOT_NOTE_PREFIX}${batchId}`,
          createdAt: nowMs,
        })
        .run()

      tx.update(schema.chapters)
        .set({
          contentJson: JSON.stringify(result.doc),
          wordCount: countDoc(result.doc),
          updatedAt: nowMs,
        })
        .where(eq(schema.chapters.id, chapterId))
        .run()

      markChapterSearchDirty(tx, [chapterId])
      chaptersDone += 1
      hits += result.hits
    }

    for (const write of textWrites) {
      write.slotWrite(tx, write.id, write.after, nowMs)
    }
  })

  return {
    batchId,
    chaptersDone,
    hits,
    skippedCrossParagraph,
    currentChapterStale: chaptersDone > 0,
  }
}

export async function undoBatchReplace(
  db: Db,
  dataDir: string,
  batchId: string,
  nowMs: number,
): Promise<BatchReplaceUndoResult> {
  const note = `${SNAPSHOT_NOTE_PREFIX}${batchId}`
  const snapshots = db
    .select()
    .from(schema.chapterSnapshots)
    .where(eq(schema.chapterSnapshots.note, note))
    .orderBy(schema.chapterSnapshots.createdAt)
    .all()

  const latest = new Map<string, (typeof snapshots)[number]>()
  for (const snapshot of snapshots) {
    latest.set(snapshot.chapterId, snapshot)
  }
  const sidecar = await readSidecar(dataDir, batchId)
  if (latest.size === 0 && (sidecar === null || sidecar.texts.length === 0)) {
    throw notFound('找不到该批次的替换记录，可能已被清理。')
  }

  let chaptersRestored = 0
  let textFieldsRestored = 0

  db.transaction((tx) => {
    for (const snapshot of latest.values()) {
      const current = tx
        .select({ contentJson: schema.chapters.contentJson, title: schema.chapters.title, wordCount: schema.chapters.wordCount })
        .from(schema.chapters)
        .where(eq(schema.chapters.id, snapshot.chapterId))
        .get()
      if (current === undefined) continue
      tx.insert(schema.chapterSnapshots)
        .values({
          id: randomUUID(),
          chapterId: snapshot.chapterId,
          kind: 'pre_restore',
          title: current.title,
          contentJson: current.contentJson,
          wordCount: current.wordCount,
          note: `撤销批量替换前 · ${batchId}`,
          createdAt: nowMs,
        })
        .run()
      tx.update(schema.chapters)
        .set({ contentJson: snapshot.contentJson, wordCount: snapshot.wordCount, updatedAt: nowMs })
        .where(eq(schema.chapters.id, snapshot.chapterId))
        .run()
      markChapterSearchDirty(tx, [snapshot.chapterId])
      chaptersRestored += 1
    }
  })

  if (sidecar !== null && sidecar.texts.length > 0) {
    const slots = textSlots(db, '', {
      workOutline: true,
      chapterOutlines: true,
      settingLibrary: { summary: true, detail: true, relationship: true, timeline: true },
      storyBible: { readable: true, summaryDraft: true, voiceNote: true },
      materials: true,
      chapterBody: 'none',
    })
    for (const text of sidecar.texts) {
      const slot = slots.find((item) => item.kind === text.kind && item.field === text.field)
      if (slot === undefined) continue
      slot.write(db, text.id, text.before, nowMs)
      textFieldsRestored += 1
    }
  }

  await pruneSidecars(dataDir)
  try {
    await unlink(sidecarPath(dataDir, batchId))
  } catch {
    // 侧车文件已不存在：库内已恢复，忽略。
  }

  return { chaptersRestored, textFieldsRestored }
}
