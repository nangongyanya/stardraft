import { and, desc, eq } from 'drizzle-orm'
import * as schema from '../db/schema'
import type { Db } from '../db/repositories'
import { asPersistence, notFound, validation } from '../errors'
import type { StoryEntryInput } from '@shared/story'
import type {
  CreationMemoryEvidence, CreationMemoryProposalStatus, CreationMemoryProposalView,
} from '@shared/creation'
import { createStoryEntry, getStoryEntry, saveStoryCommitment, saveStorySummary, updateStoryEntry } from './story'
import { createTimelineEvent, updateTimelineEvent } from './settingLibrary'

function parse<T>(value: string, fallback: T): T {
  try { return JSON.parse(value) as T } catch { return fallback }
}

function liveConflict(db: Db, row: schema.CreationMemoryProposalRow): string | null {
  const chapter = db.select({ updatedAt: schema.chapters.updatedAt, deletedAt: schema.chapters.deletedAt }).from(schema.chapters).where(eq(schema.chapters.id, row.chapterId)).get()
  if (chapter === undefined || chapter.deletedAt !== null) return 'STALE_TARGET'
  if (chapter.updatedAt !== row.sourceChapterUpdatedAt) return 'STALE_SOURCE'
  if (row.kind === 'entry' && row.operation === 'update') {
    if (row.targetId === null) return 'STALE_TARGET'
    const target = db.select({ status: schema.storyEntries.status, version: schema.storyEntries.version }).from(schema.storyEntries).where(eq(schema.storyEntries.id, row.targetId)).get()
    if (target === undefined) return 'STALE_TARGET'
    if (target.status === 'locked') return 'LOCKED_TARGET'
    const payload = parse<Record<string, unknown>>(row.payloadJson, {})
    if (typeof payload.expectedVersion === 'number' && payload.expectedVersion !== target.version) return 'STALE_TARGET'
  }
  if (row.kind === 'timeline' && row.operation === 'update') {
    if (row.targetId === null) return 'STALE_TARGET'
    const event = db.select({ id: schema.timelineEvents.id }).from(schema.timelineEvents).where(eq(schema.timelineEvents.id, row.targetId)).get()
    if (event === undefined) return 'STALE_TARGET'
  }
  if (row.kind === 'commitment') {
    const threadId = row.targetId ?? (typeof (parse<Record<string, unknown>>(row.payloadJson, {}).threadId) === 'string' ? String((parse<Record<string, unknown>>(row.payloadJson, {}) as { threadId: string }).threadId) : null)
    if (threadId === null) return 'STALE_TARGET'
    const thread = db.select({ id: schema.plotThreads.id }).from(schema.plotThreads).where(and(eq(schema.plotThreads.id, threadId), eq(schema.plotThreads.workId, row.workId))).get()
    if (thread === undefined) return 'STALE_TARGET'
  }
  return null
}

export function memoryView(db: Db, row: schema.CreationMemoryProposalRow): CreationMemoryProposalView {
  const conflictCode = row.conflictCode ?? (row.status === 'pending' ? liveConflict(db, row) : null)
  return {
    id: row.id, workId: row.workId, chapterId: row.chapterId, runId: row.runId, kind: row.kind as CreationMemoryProposalView['kind'],
    operation: row.operation as CreationMemoryProposalView['operation'], targetId: row.targetId,
    payload: parse<unknown>(row.payloadJson, null), rationale: row.rationale,
    evidence: parse<CreationMemoryEvidence[]>(row.evidenceJson, []), sourceChapterUpdatedAt: row.sourceChapterUpdatedAt,
    status: row.status as CreationMemoryProposalStatus, acceptedTargetId: row.acceptedTargetId, conflictCode,
    stale: conflictCode === 'STALE_SOURCE', createdAt: row.createdAt, decidedAt: row.decidedAt,
  }
}

export function listMemoryProposals(db: Db, chapterId: string, status?: string): CreationMemoryProposalView[] {
  return db.select().from(schema.creationMemoryProposals).where(eq(schema.creationMemoryProposals.chapterId, chapterId)).orderBy(desc(schema.creationMemoryProposals.createdAt)).all()
    .filter((row) => status === undefined || status === 'all' || row.status === status).map((row) => memoryView(db, row))
}

function asString(value: unknown, field: string, required = false): string {
  if (value === undefined || value === null) {
    if (required) throw validation(`记忆提案缺少 ${field}。`)
    return ''
  }
  if (typeof value !== 'string') throw validation(`记忆提案字段 ${field} 类型无效。`)
  return value
}

function asNullableId(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null
}

function evidenceForStory(row: schema.CreationMemoryProposalRow): Array<{ chapterId: string; quoteText: string }> {
  return parse<CreationMemoryEvidence[]>(row.evidenceJson, []).map((item) => ({ chapterId: row.chapterId, quoteText: item.quote }))
}

export function resolveMemoryProposals(db: Db, ids: string[], decision: 'accept' | 'reject', now: number): { accepted: number; rejected: number; skipped: Array<{ id: string; conflictCode: string }> } {
  let accepted = 0; let rejected = 0
  const skipped: Array<{ id: string; conflictCode: string }> = []
  asPersistence(() => db.transaction((tx) => {
    const txDb = tx as unknown as Db
    for (const id of ids) {
      const row = txDb.select().from(schema.creationMemoryProposals).where(eq(schema.creationMemoryProposals.id, id)).get()
      if (row === undefined) throw notFound('记忆提案不存在。')
      if (row.status !== 'pending') continue
      if (decision === 'reject') {
        txDb.update(schema.creationMemoryProposals).set({ status: 'rejected', decidedAt: now, updatedAt: now }).where(eq(schema.creationMemoryProposals.id, id)).run()
        rejected += 1
        continue
      }
      const conflictCode = liveConflict(txDb, row)
      if (conflictCode !== null) {
        txDb.update(schema.creationMemoryProposals).set({ conflictCode, updatedAt: now }).where(eq(schema.creationMemoryProposals.id, id)).run()
        skipped.push({ id, conflictCode })
        continue
      }
      const payload = parse<Record<string, unknown>>(row.payloadJson, {})
      let targetId: string | null = null
      if (row.kind === 'summary') {
        const content = asString(payload.content, 'content', true).trim()
        if (content.length === 0 || content.length > 4000) throw validation('摘要提案内容为空或超过 4000 字。')
        const saved = saveStorySummary(txDb, { workId: row.workId, targetKind: 'chapter', targetId: row.chapterId, content }, now)
        targetId = saved.id
      } else if (row.kind === 'entry') {
        const kind = asString(payload.entryKind, 'entryKind', true) as StoryEntryInput['kind']
        if (row.operation === 'create') {
          const input: StoryEntryInput = {
            workId: row.workId, kind, subjectEntityId: asNullableId(payload.subjectEntityId), predicateKey: asString(payload.predicateKey, 'predicateKey', true),
            valueText: asString(payload.valueText, 'valueText'), payload: (payload.payload !== null && typeof payload.payload === 'object' && !Array.isArray(payload.payload) ? payload.payload as Record<string, unknown> : {}),
            statement: asString(payload.statement, 'statement', true), scopeFromChapterId: asNullableId(payload.scopeFromChapterId),
            scopeToChapterId: asNullableId(payload.scopeToChapterId), storyTimeText: asString(payload.storyTimeText, 'storyTimeText'),
            notes: asString(payload.notes, 'notes'), evidence: evidenceForStory(row),
          }
          targetId = createStoryEntry(txDb, input, now).id
        } else if (row.targetId !== null) {
          const existing = getStoryEntry(txDb, row.targetId)
          const expectedVersion = typeof payload.expectedVersion === 'number' ? payload.expectedVersion : existing.version
          const input: StoryEntryInput = {
            workId: row.workId, kind, subjectEntityId: asNullableId(payload.subjectEntityId), predicateKey: asString(payload.predicateKey, 'predicateKey', true),
            valueText: asString(payload.valueText, 'valueText'), payload: (payload.payload !== null && typeof payload.payload === 'object' && !Array.isArray(payload.payload) ? payload.payload as Record<string, unknown> : {}),
            statement: asString(payload.statement, 'statement', true), scopeFromChapterId: asNullableId(payload.scopeFromChapterId),
            scopeToChapterId: asNullableId(payload.scopeToChapterId), storyTimeText: asString(payload.storyTimeText, 'storyTimeText'),
            notes: asString(payload.notes, 'notes'), evidence: evidenceForStory(row),
          }
          targetId = updateStoryEntry(txDb, row.targetId, expectedVersion, input, now).id
        }
      } else if (row.kind === 'timeline') {
        const chapterIds = Array.isArray(payload.chapterIds) ? payload.chapterIds.filter((item): item is string => typeof item === 'string') : [row.chapterId]
        const request = { title: asString(payload.title, 'title', true), timeLabel: asString(payload.timeLabel, 'timeLabel'), description: asString(payload.description, 'description'), chapterIds }
        if (row.operation === 'update') {
          if (row.targetId === null) throw validation('时间线提案缺少目标事件。')
          targetId = updateTimelineEvent(txDb, { eventId: row.targetId, ...request }, now).id
        } else {
          targetId = createTimelineEvent(txDb, { workId: row.workId, ...request }, now).id
        }
      } else if (row.kind === 'commitment') {
        const threadId = row.targetId ?? asString(payload.threadId, 'threadId', true)
        const trackingState = asString(payload.trackingState, 'trackingState', true)
        if (trackingState !== 'tracking' && trackingState !== 'resolved' && trackingState !== 'abandoned') throw validation('承诺提案状态无效。')
        targetId = threadId
        saveStoryCommitment(txDb, {
          threadId, trackingState,
          expectedFromChapterId: asNullableId(payload.expectedFromChapterId), expectedToChapterId: asNullableId(payload.expectedToChapterId),
          lastProgressChapterId: asNullableId(payload.lastProgressChapterId), resolvedChapterId: asNullableId(payload.resolvedChapterId),
          reason: asString(payload.reason, 'reason'),
        }, now)
      }
      txDb.update(schema.creationMemoryProposals).set({ status: 'accepted', acceptedTargetId: targetId, conflictCode: null, decidedAt: now, updatedAt: now }).where(eq(schema.creationMemoryProposals.id, id)).run()
      accepted += 1
    }
  }))
  return { accepted, rejected, skipped }
}
