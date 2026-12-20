import { createHash, randomUUID } from 'node:crypto'
import { and, asc, desc, eq, inArray, isNull } from 'drizzle-orm'
import * as schema from '../db/schema'
import type { Db } from '../db/repositories'
import { conflict, notFound, validation } from '../errors'
import { plainTextFromPm, findStoryQuote, normalizeStoryText } from '@core/story-evidence'
import {
  evaluateStoryRules,
  isThreadRuleId,
  STORY_RULE_SET_VERSION,
  type RuleCommitmentSnapshot,
  type RuleEntrySnapshot,
  type RuleFindingDraft,
  type RuleTimelineEventSnapshot,
} from '@core/story-rules'
import type {
  StoryCommitmentView, StoryEntryInput, StoryEntryRevisionView, StoryEntryView, StoryEvidenceView,
  StoryFindingBasis, StoryFindingEvidence, StoryFindingView, StoryOverview, StoryProposalView,
  StoryReportView, StorySummaryView, StoryVoiceProfileView,
} from '@shared/story'
import { bumpStoryRevision, getStoryRevision } from './storyRevision'

export { bumpStoryRevision } from './storyRevision'

const digest = (value: string): string => createHash('sha256').update(value, 'utf8').digest('hex')

function ensureWork(db: Db, workId: string): void {
  const row = db.select({ id: schema.works.id }).from(schema.works).where(eq(schema.works.id, workId)).get()
  if (row === undefined) throw notFound('作品不存在。')
}

function chapterRows(db: Db, workId: string): schema.ChapterRow[] {
  const result: schema.ChapterRow[] = []
  const vols = db.select().from(schema.volumes).where(and(eq(schema.volumes.workId, workId), isNull(schema.volumes.deletedAt))).orderBy(asc(schema.volumes.sortOrder)).all()
  for (const volume of vols) {
    const rows = db.select().from(schema.chapters).where(and(eq(schema.chapters.volumeId, volume.id), isNull(schema.chapters.deletedAt))).orderBy(asc(schema.chapters.sortOrder)).all()
    result.push(...rows)
  }
  return result
}

function plainTextOfContent(contentJson: string): string {
  try { return normalizeStoryText(plainTextFromPm(JSON.parse(contentJson))) } catch { return '' }
}

function chapterPlainText(row: schema.ChapterRow | undefined): string {
  if (row === undefined || row.deletedAt !== null) return ''
  return plainTextOfContent(row.contentJson)
}

/** Single-call cache for normalized chapter text, used by list/report paths to avoid re-parsing. */
function makeChapterTextReader(db: Db): (chapterId: string | null) => string | null {
  const cache = new Map<string, string | null>()
  return (chapterId) => {
    if (chapterId === null || chapterId === '') return null
    const cached = cache.get(chapterId)
    if (cached !== undefined) return cached
    const row = db.select({ contentJson: schema.chapters.contentJson, deletedAt: schema.chapters.deletedAt }).from(schema.chapters).where(eq(schema.chapters.id, chapterId)).get()
    const text = row === undefined || row.deletedAt !== null ? null : plainTextOfContent(row.contentJson)
    cache.set(chapterId, text)
    return text
  }
}

function validateEvidence(db: Db, workId: string, chapterId: string, quoteText: string, _now: number): { start: number; end: number; title: string; quote: string } {
  const volume = db.select({ workId: schema.volumes.workId }).from(schema.volumes).innerJoin(schema.chapters, eq(schema.chapters.volumeId, schema.volumes.id)).where(eq(schema.chapters.id, chapterId)).get()
  if (volume?.workId !== workId) throw validation('证据来源章节不属于当前作品。')
  const chapter = db.select().from(schema.chapters).where(eq(schema.chapters.id, chapterId)).get()
  const quote = normalizeStoryText(quoteText).trim()
  const found = findStoryQuote(chapterPlainText(chapter), quote)
  if (chapter === undefined || found === null) throw validation('引用的原句在当前章节中找不到，请检查原文或重新抽取。')
  return { ...found, title: chapter.title, quote }
}

function validateSubjectEntity(db: Db, workId: string, entityId: string | null): void {
  if (entityId === null) return
  const entity = db.select({ workId: schema.settingEntities.workId }).from(schema.settingEntities).where(eq(schema.settingEntities.id, entityId)).get()
  if (entity?.workId !== workId) throw validation('关联设定实体不存在或不属于当前作品。')
}

function validateScope(db: Db, workId: string, from: string | null, to: string | null): void {
  const activeOrder = new Map(chapterRows(db, workId).map((row, index) => [row.id, index]))
  for (const chapterId of [from, to]) {
    if (chapterId === null) continue
    const row = db
      .select({ workId: schema.volumes.workId, deletedAt: schema.chapters.deletedAt, volumeDeletedAt: schema.volumes.deletedAt })
      .from(schema.chapters)
      .innerJoin(schema.volumes, eq(schema.volumes.id, schema.chapters.volumeId))
      .where(eq(schema.chapters.id, chapterId))
      .get()
    if (row?.workId !== workId || row.deletedAt !== null || row.volumeDeletedAt !== null) {
      throw validation('生效范围章节不存在或不属于当前作品。')
    }
  }
  if (from !== null && to !== null) {
    const start = activeOrder.get(from)
    const end = activeOrder.get(to)
    if (start === undefined || end === undefined || start >= end) throw validation('生效范围的起始章必须早于结束章（结束章不含）。')
  }
}

type EntryEvidenceRow = typeof schema.storyEntryEvidence.$inferSelect

function evidenceView(row: EntryEvidenceRow, text: string | null): StoryEvidenceView {
  const found = text === null ? null : findStoryQuote(text, row.quoteText)
  return {
    id: row.id,
    chapterId: row.chapterId ?? '',
    chapterTitle: row.chapterTitleSnapshot,
    quoteText: row.quoteText,
    quoteStart: found?.start ?? null,
    quoteEnd: found?.end ?? null,
    evidenceCurrent: found !== null,
  }
}

function parsePayload(payloadJson: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(payloadJson)
    if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) return parsed as Record<string, unknown>
  } catch { /* fall through */ }
  return {}
}

function entryViews(db: Db, rows: schema.StoryEntryRow[]): StoryEntryView[] {
  if (rows.length === 0) return []
  const entryIds = rows.map((row) => row.id)
  const evidenceRows = db.select().from(schema.storyEntryEvidence).where(inArray(schema.storyEntryEvidence.entryId, entryIds)).orderBy(asc(schema.storyEntryEvidence.createdAt)).all()
  const byEntry = new Map<string, EntryEvidenceRow[]>()
  for (const ev of evidenceRows) {
    const list = byEntry.get(ev.entryId) ?? []
    list.push(ev)
    byEntry.set(ev.entryId, list)
  }
  const entityIds = [...new Set(rows.map((row) => row.subjectEntityId).filter((id): id is string => id !== null))]
  const entityName = new Map<string, string>()
  if (entityIds.length > 0) {
    for (const row of db.select({ id: schema.settingEntities.id, name: schema.settingEntities.name }).from(schema.settingEntities).where(inArray(schema.settingEntities.id, entityIds)).all()) entityName.set(row.id, row.name)
  }
  const chapterIds = new Set<string>()
  for (const row of rows) {
    if (row.scopeFromChapterId !== null) chapterIds.add(row.scopeFromChapterId)
    if (row.scopeToChapterId !== null) chapterIds.add(row.scopeToChapterId)
  }
  for (const ev of evidenceRows) if (ev.chapterId !== null) chapterIds.add(ev.chapterId)
  const chapterTitles = new Map<string, string>()
  const texts = new Map<string, string | null>()
  if (chapterIds.size > 0) {
    const chapters = db.select({ id: schema.chapters.id, title: schema.chapters.title, contentJson: schema.chapters.contentJson, deletedAt: schema.chapters.deletedAt }).from(schema.chapters).where(inArray(schema.chapters.id, [...chapterIds])).all()
    for (const chapter of chapters) {
      chapterTitles.set(chapter.id, chapter.title)
      texts.set(chapter.id, chapter.deletedAt !== null ? null : plainTextOfContent(chapter.contentJson))
    }
  }
  const readerCache = makeChapterTextReader(db)
  const textFor = (chapterId: string): string | null => {
    if (texts.has(chapterId)) return texts.get(chapterId) ?? null
    const text = readerCache(chapterId)
    texts.set(chapterId, text)
    return text
  }
  return rows.map((row) => ({
    id: row.id,
    workId: row.workId,
    kind: row.kind as StoryEntryView['kind'],
    subjectEntityId: row.subjectEntityId,
    subjectName: row.subjectEntityId === null ? null : entityName.get(row.subjectEntityId) ?? null,
    predicateKey: row.predicateKey,
    valueText: row.valueText,
    payload: parsePayload(row.payloadJson),
    statement: row.statement,
    scopeFromChapterId: row.scopeFromChapterId,
    scopeToChapterId: row.scopeToChapterId,
    scopeFromTitle: row.scopeFromChapterId === null ? null : chapterTitles.get(row.scopeFromChapterId) ?? null,
    scopeToTitle: row.scopeToChapterId === null ? null : chapterTitles.get(row.scopeToChapterId) ?? null,
    storyTimeText: row.storyTimeText,
    status: row.status as StoryEntryView['status'],
    origin: row.origin as StoryEntryView['origin'],
    notes: row.notes,
    version: row.version,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    evidence: (byEntry.get(row.id) ?? []).map((ev) => evidenceView(ev, ev.chapterId === null ? null : textFor(ev.chapterId))),
  }))
}

export function listStoryEntries(db: Db, workId: string, includeVoid = false): StoryEntryView[] {
  ensureWork(db, workId)
  const rows = db.select().from(schema.storyEntries).where(eq(schema.storyEntries.workId, workId)).orderBy(desc(schema.storyEntries.updatedAt)).all()
  return entryViews(db, rows.filter((row) => includeVoid || row.status !== 'void'))
}

export function getStoryEntry(db: Db, id: string): StoryEntryView {
  const row = db.select().from(schema.storyEntries).where(eq(schema.storyEntries.id, id)).get()
  if (row === undefined) throw notFound('故事记忆不存在。')
  return entryViews(db, [row])[0]!
}

function recordRevision(
  txDb: Db,
  entryId: string,
  version: number,
  actorKind: 'author_manual' | 'author_proposal_accept' | 'author_conflict_resolve',
  proposalId: string | null,
  changedFields: Record<string, unknown>,
  now: number,
): void {
  txDb.insert(schema.storyEntryRevisions).values({
    id: randomUUID(),
    entryId,
    version,
    changedAt: now,
    changedFieldsJson: JSON.stringify(changedFields),
    actorKind,
    proposalId,
  }).run()
}

function insertEvidenceRows(txDb: Db, entryId: string, checked: Array<{ chapterId: string; title: string; quote: string; start: number; end: number }>, now: number): void {
  for (const item of checked) {
    txDb.insert(schema.storyEntryEvidence).values({
      id: randomUUID(),
      entryId,
      chapterId: item.chapterId,
      chapterTitleSnapshot: item.title,
      quoteText: item.quote,
      quoteStart: item.start,
      quoteEnd: item.end,
      quoteDigest: digest(item.quote),
      createdAt: now,
    }).run()
  }
}

function checkedEvidence(txDb: Db, workId: string, evidence: StoryEntryInput['evidence'], now: number): Array<{ chapterId: string; title: string; quote: string; start: number; end: number }> {
  return evidence.map((item) => ({ chapterId: item.chapterId, ...validateEvidence(txDb, workId, item.chapterId, item.quoteText, now) }))
}

export function createStoryEntry(db: Db, input: StoryEntryInput, now: number): StoryEntryView {
  const id = randomUUID()
  db.transaction((tx) => {
    const txDb = tx as unknown as Db
    ensureWork(txDb, input.workId)
    validateSubjectEntity(txDb, input.workId, input.subjectEntityId)
    validateScope(txDb, input.workId, input.scopeFromChapterId, input.scopeToChapterId)
    const checked = checkedEvidence(txDb, input.workId, input.evidence, now)
    txDb.insert(schema.storyEntries).values({
      id, workId: input.workId, kind: input.kind, subjectEntityId: input.subjectEntityId, predicateKey: input.predicateKey,
      valueText: input.valueText, payloadJson: JSON.stringify(input.payload), statement: input.statement,
      scopeFromChapterId: input.scopeFromChapterId, scopeToChapterId: input.scopeToChapterId, storyTimeText: input.storyTimeText,
      status: 'confirmed', origin: 'manual', notes: input.notes, version: 1, createdAt: now, updatedAt: now, confirmedAt: now,
    }).run()
    insertEvidenceRows(txDb, id, checked, now)
    recordRevision(txDb, id, 1, 'author_manual', null, {
      kind: input.kind, subjectEntityId: input.subjectEntityId, predicateKey: input.predicateKey, valueText: input.valueText,
      payload: input.payload, statement: input.statement, scopeFromChapterId: input.scopeFromChapterId,
      scopeToChapterId: input.scopeToChapterId, storyTimeText: input.storyTimeText, status: 'confirmed', origin: 'manual',
      notes: input.notes, evidence: checked.map((item) => item.quote),
    }, now)
    bumpStoryRevision(txDb, input.workId, now)
  })
  return getStoryEntry(db, id)
}

export function updateStoryEntry(db: Db, id: string, expectedVersion: number, input: StoryEntryInput, now: number): StoryEntryView {
  db.transaction((tx) => {
    const txDb = tx as unknown as Db
    const row = txDb.select().from(schema.storyEntries).where(eq(schema.storyEntries.id, id)).get()
    if (row === undefined) throw notFound('故事记忆不存在。')
    if (row.status === 'locked') throw conflict('该条已锁定，请先解锁再编辑。')
    if (row.version !== expectedVersion) throw conflict('该条已被其他操作更新，请重新载入后再编辑。')
    if (row.workId !== input.workId) throw validation('不能修改所属作品。')
    validateSubjectEntity(txDb, row.workId, input.subjectEntityId)
    validateScope(txDb, row.workId, input.scopeFromChapterId, input.scopeToChapterId)
    const oldEvidence = txDb.select().from(schema.storyEntryEvidence).where(eq(schema.storyEntryEvidence.entryId, id)).orderBy(asc(schema.storyEntryEvidence.createdAt)).all()
    const checked = checkedEvidence(txDb, row.workId, input.evidence, now)
    const payloadJson = JSON.stringify(input.payload)
    const changed: Record<string, unknown> = {}
    const note = (field: string, from: unknown, to: unknown): void => { if (from !== to) changed[field] = { from, to } }
    note('kind', row.kind, input.kind)
    note('subjectEntityId', row.subjectEntityId, input.subjectEntityId)
    note('predicateKey', row.predicateKey, input.predicateKey)
    note('valueText', row.valueText, input.valueText)
    note('payload', parsePayload(row.payloadJson), input.payload)
    note('statement', row.statement, input.statement)
    note('scopeFromChapterId', row.scopeFromChapterId, input.scopeFromChapterId)
    note('scopeToChapterId', row.scopeToChapterId, input.scopeToChapterId)
    note('storyTimeText', row.storyTimeText, input.storyTimeText)
    note('notes', row.notes, input.notes)
    const oldQuotes = oldEvidence.map((ev) => ev.quoteText)
    const newQuotes = checked.map((ev) => ev.quote)
    if (oldQuotes.length !== newQuotes.length || oldQuotes.some((quote, index) => quote !== newQuotes[index])) changed.evidence = { from: oldQuotes, to: newQuotes }
    if (row.status !== 'confirmed') changed.status = { from: row.status, to: 'confirmed' }
    txDb.update(schema.storyEntries).set({
      kind: input.kind, subjectEntityId: input.subjectEntityId, predicateKey: input.predicateKey, valueText: input.valueText,
      payloadJson, statement: input.statement, scopeFromChapterId: input.scopeFromChapterId,
      scopeToChapterId: input.scopeToChapterId, storyTimeText: input.storyTimeText, notes: input.notes,
      version: row.version + 1, updatedAt: now, status: 'confirmed', voidedAt: null, lockedAt: null,
    }).where(eq(schema.storyEntries.id, id)).run()
    txDb.delete(schema.storyEntryEvidence).where(eq(schema.storyEntryEvidence.entryId, id)).run()
    insertEvidenceRows(txDb, id, checked, now)
    recordRevision(txDb, id, row.version + 1, 'author_manual', null, changed, now)
    bumpStoryRevision(txDb, row.workId, now)
  })
  return getStoryEntry(db, id)
}

export function setStoryEntryStatus(db: Db, id: string, expectedVersion: number, action: 'lock' | 'unlock' | 'void' | 'restore', now: number): StoryEntryView {
  db.transaction((tx) => {
    const txDb = tx as unknown as Db
    const row = txDb.select().from(schema.storyEntries).where(eq(schema.storyEntries.id, id)).get()
    if (row === undefined) throw notFound('故事记忆不存在。')
    if (row.version !== expectedVersion) throw conflict('该条已被其他操作更新，请重新载入。')
    if ((action === 'unlock' || action === 'void') && row.status !== 'locked' && !(action === 'void' && row.status === 'confirmed')) throw conflict('当前状态不允许该操作。')
    if (action === 'lock' && row.status !== 'confirmed') throw conflict('只有已确认的条目可以锁定。')
    if (action === 'restore' && row.status !== 'void') throw conflict('只有已作废的条目可以恢复。')
    const status = action === 'lock' ? 'locked' : action === 'unlock' || action === 'restore' ? 'confirmed' : 'void'
    txDb.update(schema.storyEntries).set({
      status, version: row.version + 1, updatedAt: now,
      lockedAt: action === 'lock' ? now : null,
      voidedAt: action === 'void' ? now : null,
    }).where(eq(schema.storyEntries.id, id)).run()
    recordRevision(txDb, id, row.version + 1, 'author_manual', null, { status: { from: row.status, to: status } }, now)
    bumpStoryRevision(txDb, row.workId, now)
  })
  return getStoryEntry(db, id)
}

export function listStoryEntryRevisions(db: Db, entryId: string): StoryEntryRevisionView[] {
  const entry = db.select({ id: schema.storyEntries.id }).from(schema.storyEntries).where(eq(schema.storyEntries.id, entryId)).get()
  if (entry === undefined) throw notFound('故事记忆不存在。')
  return db.select().from(schema.storyEntryRevisions).where(eq(schema.storyEntryRevisions.entryId, entryId)).orderBy(desc(schema.storyEntryRevisions.version)).all().map((row) => {
    let changedFields: Record<string, unknown> = {}
    try { const parsed: unknown = JSON.parse(row.changedFieldsJson); if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) changedFields = parsed as Record<string, unknown> } catch { changedFields = {} }
    return {
      id: row.id, entryId: row.entryId, version: row.version, changedAt: row.changedAt, changedFields,
      actorKind: row.actorKind as StoryEntryRevisionView['actorKind'], proposalId: row.proposalId,
    }
  })
}

function proposalView(row: schema.StoryProposalRow): StoryProposalView {
  const parse = (value: string): unknown => { try { return JSON.parse(value) } catch { return null } }
  return {
    id: row.id, workId: row.workId, runId: row.runId, kind: row.kind as StoryProposalView['kind'], operation: row.operation as StoryProposalView['operation'],
    targetId: row.targetId, targetVersion: row.targetVersion, payload: (parse(row.payloadJson) ?? {}) as Record<string, unknown>,
    evidence: (parse(row.evidenceJson) ?? []) as StoryProposalView['evidence'], rationale: row.rationale,
    status: row.status as StoryProposalView['status'], conflict: row.conflictJson, createdAt: row.createdAt,
  }
}

export function listStoryProposals(db: Db, workId: string, status?: string): StoryProposalView[] {
  ensureWork(db, workId)
  return db.select().from(schema.storyProposals).where(eq(schema.storyProposals.workId, workId)).orderBy(desc(schema.storyProposals.createdAt)).all()
    .filter((row) => status === undefined || status === 'all' || row.status === status).map(proposalView)
}

function acceptOne(txDb: Db, proposal: schema.StoryProposalRow, now: number): void {
  if (proposal.status !== 'pending') throw conflict('候选状态已改变，请刷新收件箱。')
  if (proposal.conflictJson !== null) throw conflict('该候选与已确认/锁定事实冲突，请单独裁决。')
  if (!['fact', 'state', 'rule', 'knowledge', 'observation'].includes(proposal.kind)) throw validation('该候选类型暂不支持直接入账。')
  const payload = JSON.parse(proposal.payloadJson) as Partial<StoryEntryInput>
  const evidence = JSON.parse(proposal.evidenceJson) as StoryEntryInput['evidence']
  if (proposal.targetId !== null) throw validation('更新既有条目的候选需走冲突裁决流程。')
  if (typeof payload.statement !== 'string' || payload.statement.trim() === '') throw validation('候选缺少可读陈述。')
  validateSubjectEntity(txDb, proposal.workId, payload.subjectEntityId ?? null)
  validateScope(txDb, proposal.workId, payload.scopeFromChapterId ?? null, payload.scopeToChapterId ?? null)
  const checked = checkedEvidence(txDb, proposal.workId, evidence, now)
  const id = randomUUID()
  txDb.insert(schema.storyEntries).values({
    id, workId: proposal.workId, kind: proposal.kind, subjectEntityId: payload.subjectEntityId ?? null, predicateKey: payload.predicateKey ?? 'custom', valueText: payload.valueText ?? '',
    payloadJson: JSON.stringify(payload.payload ?? {}), statement: payload.statement, scopeFromChapterId: payload.scopeFromChapterId ?? null,
    scopeToChapterId: payload.scopeToChapterId ?? null, storyTimeText: payload.storyTimeText ?? '', status: 'confirmed', origin: 'ai_confirmed',
    notes: payload.notes ?? '', version: 1, createdAt: now, updatedAt: now, confirmedAt: now,
  }).run()
  insertEvidenceRows(txDb, id, checked, now)
  recordRevision(txDb, id, 1, 'author_proposal_accept', proposal.id, {
    kind: proposal.kind, statement: payload.statement, origin: 'ai_confirmed', status: 'confirmed',
    evidence: checked.map((item) => item.quote),
  }, now)
  txDb.update(schema.storyProposals).set({ status: 'accepted', decidedAt: now, updatedAt: now }).where(eq(schema.storyProposals.id, proposal.id)).run()
  bumpStoryRevision(txDb, proposal.workId, now)
}

export function resolveStoryProposals(db: Db, ids: string[], decision: 'accept' | 'reject', now: number): number {
  if (ids.length === 0) throw validation('请先选择候选。')
  if (new Set(ids).size !== ids.length) throw validation('候选列表包含重复项。')
  db.transaction((tx) => {
    const txDb = tx as unknown as Db
    for (const id of ids) {
      const proposal = txDb.select().from(schema.storyProposals).where(eq(schema.storyProposals.id, id)).get()
      if (proposal === undefined) throw notFound('候选不存在。')
      if (decision === 'accept') acceptOne(txDb, proposal, now)
      else {
        if (proposal.status !== 'pending') throw conflict('候选状态已改变，请刷新收件箱。')
        txDb.update(schema.storyProposals).set({ status: 'rejected', decidedAt: now, updatedAt: now }).where(eq(schema.storyProposals.id, id)).run()
      }
    }
  })
  return ids.length
}

function reportFindings(db: Db, reportId: string): StoryFindingView[] {
  return db.select().from(schema.storyFindings).where(eq(schema.storyFindings.reportId, reportId)).orderBy(asc(schema.storyFindings.createdAt)).all().map((row) => {
    const parse = (value: string): unknown => { try { return JSON.parse(value) } catch { return [] } }
    return {
      id: row.id, reportId: row.reportId, kind: row.kind as StoryFindingView['kind'], severity: row.severity as StoryFindingView['severity'],
      ruleId: row.ruleId, category: row.category, title: row.title, explanation: row.explanation, suggestion: row.suggestion,
      status: row.status as StoryFindingView['status'], note: row.note, evidence: parse(row.evidenceJson) as StoryFindingView['evidence'],
      basis: parse(row.basisJson) as StoryFindingView['basis'], createdAt: row.createdAt, updatedAt: row.updatedAt,
    }
  })
}

interface StoredEvidenceLike { chapterId?: string | null; quoteText?: string }
interface StoredBasisLike { evidence?: StoredEvidenceLike[] }

function storedEvidenceInvalid(textReader: (id: string | null) => string | null, findings: schema.StoryFindingRow[]): boolean {
  const quoteOk = (chapterId: string | null | undefined, quoteText: string | undefined): boolean => {
    if (typeof chapterId !== 'string' || chapterId === '' || typeof quoteText !== 'string' || quoteText.trim() === '') return true
    const text = textReader(chapterId)
    if (text === null) return false
    return findStoryQuote(text, quoteText) !== null
  }
  const parse = (value: string): unknown[] => { try { const parsed: unknown = JSON.parse(value); return Array.isArray(parsed) ? parsed : [] } catch { return [] } }
  for (const finding of findings) {
    for (const item of parse(finding.evidenceJson)) {
      const ev = item as StoredEvidenceLike
      if (!quoteOk(ev.chapterId, ev.quoteText)) return true
    }
    for (const item of parse(finding.basisJson)) {
      const basis = item as StoredBasisLike
      if (!Array.isArray(basis.evidence)) continue
      for (const ev of basis.evidence) if (!quoteOk(ev.chapterId, ev.quoteText)) return true
    }
  }
  return false
}

export function listStoryReports(db: Db, workId: string): StoryReportView[] {
  ensureWork(db, workId)
  const revision = getStoryRevision(db, workId)
  const reader = makeChapterTextReader(db)
  return db.select().from(schema.storyReports).where(eq(schema.storyReports.workId, workId)).orderBy(desc(schema.storyReports.createdAt)).all().map((row) => {
    let snapshot: Array<{ id: string; updatedAt: number; deletedAt: number | null }> = []
    try { const parsed = JSON.parse(row.scopeSnapshotJson) as { chapters?: typeof snapshot }; snapshot = parsed.chapters ?? [] } catch { snapshot = [] }
    const staleChapters = snapshot.some((item) => {
      const now = db.select({ updatedAt: schema.chapters.updatedAt, deletedAt: schema.chapters.deletedAt }).from(schema.chapters).where(eq(schema.chapters.id, item.id)).get()
      return now === undefined || now.updatedAt !== item.updatedAt || (now.deletedAt !== null) !== (item.deletedAt !== null)
    })
    const rawFindings = db.select().from(schema.storyFindings).where(eq(schema.storyFindings.reportId, row.id)).all()
    const staleEvidence = !staleChapters && row.storyRevision === revision && storedEvidenceInvalid(reader, rawFindings)
    const stale = row.storyRevision !== revision || staleChapters || staleEvidence
    return {
      id: row.id, workId: row.workId, parentReportId: row.parentReportId, skill: row.skill as StoryReportView['skill'], mode: row.mode as StoryReportView['mode'],
      ruleSetVersion: row.ruleSetVersion, storyRevision: row.storyRevision, providerName: row.providerName, model: row.model,
      createdAt: row.createdAt, completedAt: row.completedAt, stale,
      staleReason: row.storyRevision !== revision ? '检查后故事圣经有修改，报告可能过期。'
        : staleChapters ? '检查后章节有修改，报告可能过期。'
          : staleEvidence ? '审查依据的原文已变更或来源不可用，报告可能过期。' : null,
      findings: reportFindings(db, row.id),
    }
  })
}

const KIND_LABEL: Record<string, string> = { fact: '事实', state: '状态', rule: '规则', knowledge: '知识', observation: '观察' }

function draftEvidenceEntries(entries: StoryEntryView[], ids: string[]): Array<{ chapterId: string | null; chapterTitle: string; quoteText: string; available: boolean }> {
  const result: Array<{ chapterId: string | null; chapterTitle: string; quoteText: string; available: boolean }> = []
  for (const entry of entries) {
    if (!ids.includes(entry.id)) continue
    for (const ev of entry.evidence) result.push({ chapterId: ev.chapterId === '' ? null : ev.chapterId, chapterTitle: ev.chapterTitle, quoteText: ev.quoteText, available: ev.evidenceCurrent })
  }
  return result
}

function buildRuleSnapshots(db: Db, workId: string, chapters: schema.ChapterRow[]): { timelines: RuleTimelineEventSnapshot[]; commitments: RuleCommitmentSnapshot[] } {
  const activeIds = new Set(chapters.map((chapter) => chapter.id))
  const timelineRows = db.select().from(schema.timelineEvents).where(eq(schema.timelineEvents.workId, workId)).orderBy(asc(schema.timelineEvents.sortOrder), asc(schema.timelineEvents.id)).all()
  const linkRows = db
    .select({ eventId: schema.timelineEventChapters.eventId, chapterId: schema.timelineEventChapters.chapterId, narrativeRole: schema.timelineEventChapters.narrativeRole })
    .from(schema.timelineEventChapters)
    .innerJoin(schema.timelineEvents, eq(schema.timelineEvents.id, schema.timelineEventChapters.eventId))
    .where(eq(schema.timelineEvents.workId, workId))
    .all()
  const linksByEvent = new Map<string, RuleTimelineEventSnapshot['links']>()
  for (const link of linkRows) {
    if (!activeIds.has(link.chapterId)) continue
    const list = linksByEvent.get(link.eventId) ?? []
    list.push({ chapterId: link.chapterId, narrativeRole: link.narrativeRole as RuleTimelineEventSnapshot['links'][number]['narrativeRole'] })
    linksByEvent.set(link.eventId, list)
  }
  const timelines: RuleTimelineEventSnapshot[] = timelineRows.map((row) => ({
    id: row.id, title: row.title, timeKind: row.timeKind as RuleTimelineEventSnapshot['timeKind'], sortOrder: row.sortOrder, links: linksByEvent.get(row.id) ?? [],
  }))
  const commitments: RuleCommitmentSnapshot[] = listStoryCommitments(db, workId).map((view) => ({
    threadId: view.threadId,
    name: view.name,
    trackingState: view.trackingState,
    expectedFromChapterId: view.expectedFromChapterId,
    expectedToChapterId: view.expectedToChapterId,
    lastProgressChapterId: view.lastProgressChapterId,
    resolvedChapterId: view.resolvedChapterId,
    reason: view.reason,
    evidence: view.evidence.map((item) => ({ id: item.id, chapterId: item.chapterId, quoteText: item.quoteText, kind: item.kind, evidenceCurrent: item.evidenceCurrent })),
  }))
  return { timelines, commitments }
}

export function runLocalStoryAudit(db: Db, workId: string, selectedChapterIds: string[] | null, now: number, skill: 'continuity-auditor' | 'thread-auditor' = 'continuity-auditor'): StoryReportView {
  ensureWork(db, workId)
  const chapters = chapterRows(db, workId)
  if (chapters.length === 0) throw validation('还没有已保存的章节可供检查。')
  const selectedSet = selectedChapterIds === null ? new Set(chapters.map((chapter) => chapter.id)) : new Set(selectedChapterIds)
  const selected = chapters.filter((chapter) => selectedSet.has(chapter.id)).map((chapter) => chapter.id)
  if (selected.length === 0) throw validation('请选择至少一章进行检查。')
  const entries = listStoryEntries(db, workId).filter((entry) => entry.evidence.some((ev) => ev.evidenceCurrent))
  const snapshots: RuleEntrySnapshot[] = entries.map((entry) => ({
    id: entry.id, kind: entry.kind, subjectEntityId: entry.subjectEntityId, predicateKey: entry.predicateKey,
    valueText: entry.valueText, payload: entry.payload, statement: entry.statement, scopeFromChapterId: entry.scopeFromChapterId,
    scopeToChapterId: entry.scopeToChapterId, status: entry.status === 'locked' ? 'locked' : 'confirmed', evidenceCurrent: true,
  }))
  const { timelines, commitments } = buildRuleSnapshots(db, workId, chapters)
  const drafts = evaluateStoryRules({ chapterOrder: chapters.map((chapter) => chapter.id), focusChapterIds: selected, entries: snapshots, timelineEvents: timelines, commitments })
    .filter((draft) => (skill === 'thread-auditor' ? isThreadRuleId(draft.ruleId) : !isThreadRuleId(draft.ruleId)))
  const commitmentsById = new Map(listStoryCommitments(db, workId).map((commitment) => [commitment.threadId, commitment]))
  const chapterById = new Map(chapters.map((chapter) => [chapter.id, chapter]))
  const titleCache = new Map<string, string | null>()
  const titleOf = (id: string | null): string | null => {
    if (id === null) return null
    if (titleCache.has(id)) return titleCache.get(id) ?? null
    const row = db.select({ title: schema.chapters.title }).from(schema.chapters).where(eq(schema.chapters.id, id)).get()
    const title = row?.title ?? null
    titleCache.set(id, title)
    return title
  }
  const runId = randomUUID()
  const reportId = randomUUID()
  const revision = getStoryRevision(db, workId)
  const scope = { chapterIds: selected }
  const scopeSnapshot = { chapters: chapters.filter((chapter) => selectedSet.has(chapter.id)).map((chapter) => ({ id: chapter.id, updatedAt: chapter.updatedAt, deletedAt: chapter.deletedAt })) }
  const insertFinding = (txDb: Db, draft: RuleFindingDraft): void => {
    const basisEntries = entries.filter((entry) => draft.basisEntryIds.includes(entry.id))
    const evidence: StoryFindingEvidence[] = draftEvidenceEntries(entries, draft.evidenceEntryIds)
    for (const chapterId of draft.evidenceChapterIds ?? []) {
      const chapter = chapterById.get(chapterId)
      if (evidence.some((item) => item.chapterId === chapterId && item.quoteText === '')) continue
      evidence.push({ chapterId, chapterTitle: chapter?.title ?? titleOf(chapterId) ?? '章节', quoteText: '', available: chapter !== undefined })
    }
    const basis: StoryFindingBasis[] = basisEntries.map((entry) => ({
      entryId: entry.id,
      label: `${KIND_LABEL[entry.kind] ?? '事实'} · ${entry.subjectName ?? '作品'}`,
      statement: entry.statement,
      evidence: draftEvidenceEntries([entry], [entry.id]),
    }))
    for (const threadId of draft.basisThreadIds ?? []) {
      const thread = commitmentsById.get(threadId)
      if (thread === undefined) continue
      const stateLabel = thread.trackingState === 'resolved' ? '已回收' : thread.trackingState === 'abandoned' ? '已放弃' : '推进中'
      const window = thread.expectedFromChapterId !== null || thread.expectedToChapterId !== null
        ? `预期回收窗口：${titleOf(thread.expectedFromChapterId) ?? '未设起始'} → ${titleOf(thread.expectedToChapterId) ?? '未设截止'}`
        : '未设预期回收窗口'
      basis.push({
        threadId,
        label: `${thread.type === 'foreshadowing' ? '伏笔' : '情节线'} · ${thread.name}`,
        statement: `作者确认的承诺状态：${stateLabel}；${window}${thread.reason.trim() === '' ? '' : `；说明：${thread.reason}`}`,
        evidence: thread.evidence.filter((item) => item.evidenceCurrent).map((item) => ({ chapterId: item.chapterId, chapterTitle: item.chapterTitle, quoteText: item.quoteText, available: true })),
      })
    }
    for (const eventId of draft.basisTimelineEventIds ?? []) {
      const event = timelines.find((item) => item.id === eventId)
      if (event === undefined) continue
      const roles = event.links.map((link) => `${titleOf(link.chapterId) ?? link.chapterId}（${link.narrativeRole === 'present' ? '当前发生' : link.narrativeRole === 'flashback' ? '回忆' : '提及'}）`).join('、')
      basis.push({
        timelineEventId: event.id,
        label: `时间线 · ${event.title}`,
        statement: `作者设定的故事时间顺序第 ${event.sortOrder + 1} 条，类型：${event.timeKind === 'ordered' ? '明确有序' : event.timeKind === 'relative' ? '相对' : '未知'}；${roles === '' ? '无当前有效章节关联' : `章节角色：${roles}`}`,
      })
    }
    txDb.insert(schema.storyFindings).values({
      id: randomUUID(), reportId, workId, kind: 'deterministic', severity: draft.severity, ruleId: draft.ruleId,
      category: draft.category, title: draft.title, explanation: draft.explanation, suggestion: draft.suggestion,
      status: 'open', note: '', evidenceJson: JSON.stringify(evidence), basisJson: JSON.stringify(basis),
      dedupeKey: draft.dedupeKey, createdAt: now, updatedAt: now,
    }).run()
  }
  db.transaction((tx) => {
    const txDb = tx as unknown as Db
    txDb.insert(schema.storyRuns).values({ id: runId, workId, skill, mode: 'local', scopeJson: JSON.stringify(scope), status: 'completed', stage: 'completed', processed: selected.length, total: selected.length, createdAt: now, updatedAt: now, finishedAt: now }).run()
    txDb.insert(schema.storyReports).values({ id: reportId, workId, runId, parentReportId: null, skill, mode: 'local', scopeJson: JSON.stringify(scope), ruleSetVersion: STORY_RULE_SET_VERSION, storyRevision: revision, scopeSnapshotJson: JSON.stringify(scopeSnapshot), createdAt: now, completedAt: now }).run()
    for (const draft of drafts) insertFinding(txDb, draft)
  })
  return listStoryReports(db, workId).find((report) => report.id === reportId)!
}

export function updateStoryFindingStatus(db: Db, id: string, status: 'open' | 'handled' | 'ignored' | 'false_positive', note: string, now: number): StoryFindingView {
  const row = db.select().from(schema.storyFindings).where(eq(schema.storyFindings.id, id)).get()
  if (row === undefined) throw notFound('审查发现不存在。')
  if (row.kind === 'ai_tip' && ['handled', 'false_positive'].includes(status)) throw validation('AI 线索只能保留待核对或忽略；不能当作已确认矛盾。')
  db.update(schema.storyFindings).set({ status, note: note.slice(0, 500), updatedAt: now }).where(eq(schema.storyFindings.id, id)).run()
  return reportFindings(db, row.reportId).find((finding) => finding.id === id)!
}

/**
 * Pure source fingerprint shared by the summary service and the AI runtime. It depends only on
 * stable source fields (never on random ids or wall-clock time), so the two paths always agree.
 */
export function storySummaryFingerprint(
  targetKind: 'chapter' | 'volume',
  targetTitle: string,
  chapters: Array<{ id: string; title: string; updatedAt: number; contentJson: string }>,
): string {
  if (targetKind === 'chapter') {
    const row = chapters[0]!
    return digest(`${row.id}\n${row.title}\n${row.updatedAt}\n${row.contentJson}`)
  }
  return digest([`volume:${targetTitle}`, ...chapters.map((chapter) => `${chapter.id}:${chapter.title}:${chapter.updatedAt}:${digest(chapter.contentJson)}`)].join('\n'))
}

/** Stable source fingerprint for a chapter/volume summary. Returns null when the target is missing/deleted. */
export function storySummarySourceHash(db: Db, workId: string, targetKind: 'chapter' | 'volume', targetId: string): string | null {
  if (targetKind === 'chapter') {
    const row = db.select().from(schema.chapters).where(eq(schema.chapters.id, targetId)).get()
    if (row === undefined || row.deletedAt !== null) return null
    const volume = db.select({ workId: schema.volumes.workId, deletedAt: schema.volumes.deletedAt }).from(schema.volumes).where(eq(schema.volumes.id, row.volumeId)).get()
    if (volume?.workId !== workId || volume.deletedAt !== null) return null
    return storySummaryFingerprint('chapter', row.title, [row])
  }
  const volume = db.select().from(schema.volumes).where(eq(schema.volumes.id, targetId)).get()
  if (volume === undefined || volume.workId !== workId || volume.deletedAt !== null) return null
  const rows = chapterRows(db, workId).filter((chapter) => chapter.volumeId === targetId)
  return storySummaryFingerprint('volume', volume.title, rows)
}

export function listStorySummaries(db: Db, workId: string): StorySummaryView[] {
  ensureWork(db, workId)
  return db.select().from(schema.storySummaries).where(eq(schema.storySummaries.workId, workId)).orderBy(desc(schema.storySummaries.updatedAt)).all().map((row) => {
    const current = storySummarySourceHash(db, workId, row.targetKind as 'chapter' | 'volume', row.targetId)
    const title = row.targetKind === 'chapter'
      ? db.select({ t: schema.chapters.title }).from(schema.chapters).where(eq(schema.chapters.id, row.targetId)).get()?.t
      : db.select({ t: schema.volumes.title }).from(schema.volumes).where(eq(schema.volumes.id, row.targetId)).get()?.t
    return { id: row.id, workId: row.workId, targetKind: row.targetKind as StorySummaryView['targetKind'], targetId: row.targetId, targetTitle: title ?? row.targetTitleSnapshot, content: row.content, status: row.status as StorySummaryView['status'], origin: row.origin as StorySummaryView['origin'], providerName: row.providerName, model: row.model, sourceHash: row.sourceHash, stale: current !== row.sourceHash, updatedAt: row.updatedAt, version: row.version }
  })
}

export function saveStorySummary(db: Db, input: { id?: string; workId: string; targetKind: 'chapter' | 'volume'; targetId: string; content: string }, now: number): StorySummaryView {
  const content = input.content.trim()
  if (content.length === 0 || content.length > 4000) throw validation('摘要需为 1–4000 字。')
  ensureWork(db, input.workId)
  const hash = storySummarySourceHash(db, input.workId, input.targetKind, input.targetId)
  if (hash === null) throw validation('摘要目标章节/卷不存在或已删除。')
  const title = input.targetKind === 'chapter'
    ? db.select({ t: schema.chapters.title }).from(schema.chapters).where(eq(schema.chapters.id, input.targetId)).get()?.t ?? ''
    : db.select({ t: schema.volumes.title }).from(schema.volumes).where(eq(schema.volumes.id, input.targetId)).get()?.t ?? ''
  if (input.id !== undefined) {
    const existing = db.select().from(schema.storySummaries).where(eq(schema.storySummaries.id, input.id)).get()
    if (existing === undefined) throw notFound('摘要不存在。')
    if (existing.workId !== input.workId || existing.targetKind !== input.targetKind || existing.targetId !== input.targetId) throw validation('不能修改已有摘要的目标作品或范围。')
    if (existing.status !== 'confirmed') throw conflict('只能编辑已确认摘要；草稿请先采用或丢弃。')
    db.transaction((tx) => {
      const txDb = tx as unknown as Db
      txDb.update(schema.storySummaries).set({ content, sourceHash: hash, targetTitleSnapshot: title, updatedAt: now, version: existing.version + 1 }).where(eq(schema.storySummaries.id, existing.id)).run()
      bumpStoryRevision(txDb, input.workId, now)
    })
    return listStorySummaries(db, input.workId).find((summary) => summary.id === existing.id)!
  }
  const newId = randomUUID()
  db.transaction((tx) => {
    const txDb = tx as unknown as Db
    const existing = txDb.select().from(schema.storySummaries).where(eq(schema.storySummaries.workId, input.workId)).all().filter((summary) => summary.targetKind === input.targetKind && summary.targetId === input.targetId && summary.status === 'confirmed')
    for (const old of existing) txDb.update(schema.storySummaries).set({ status: 'superseded', updatedAt: now, version: old.version + 1 }).where(eq(schema.storySummaries.id, old.id)).run()
    txDb.insert(schema.storySummaries).values({ id: newId, workId: input.workId, targetKind: input.targetKind, targetId: input.targetId, targetTitleSnapshot: title, rangeFromChapterId: input.targetKind === 'chapter' ? input.targetId : null, rangeToChapterId: input.targetKind === 'chapter' ? input.targetId : null, content, status: 'confirmed', origin: 'manual', sourceHash: hash, confirmedAt: now, createdAt: now, updatedAt: now, version: 1 }).run()
    bumpStoryRevision(txDb, input.workId, now)
  })
  return listStorySummaries(db, input.workId).find((summary) => summary.id === newId)!
}

export function deleteStorySummaryDraft(db: Db, id: string): null {
  const row = db.select().from(schema.storySummaries).where(eq(schema.storySummaries.id, id)).get()
  if (row === undefined) throw notFound('摘要不存在。')
  if (row.status !== 'draft') throw conflict('只能丢弃 AI 草稿。')
  db.delete(schema.storySummaries).where(eq(schema.storySummaries.id, id)).run()
  return null
}

export function adoptStorySummaryDraft(db: Db, id: string, now: number): StorySummaryView {
  const row = db.select().from(schema.storySummaries).where(eq(schema.storySummaries.id, id)).get()
  if (row === undefined) throw notFound('摘要草稿不存在。')
  if (row.status !== 'draft') throw conflict('只能采用 AI 草稿。')
  if (storySummarySourceHash(db, row.workId, row.targetKind as 'chapter' | 'volume', row.targetId) === null) throw conflict('摘要目标章节/卷已删除，无法采用该草稿。')
  db.transaction((tx) => {
    const txDb = tx as unknown as Db
    for (const old of txDb.select().from(schema.storySummaries).where(eq(schema.storySummaries.workId, row.workId)).all().filter((summary) => summary.targetKind === row.targetKind && summary.targetId === row.targetId && summary.status === 'confirmed')) {
      txDb.update(schema.storySummaries).set({ status: 'superseded', updatedAt: now, version: old.version + 1 }).where(eq(schema.storySummaries.id, old.id)).run()
    }
    txDb.update(schema.storySummaries).set({ status: 'confirmed', confirmedAt: now, updatedAt: now, version: row.version + 1 }).where(eq(schema.storySummaries.id, id)).run()
    bumpStoryRevision(txDb, row.workId, now)
  })
  return listStorySummaries(db, row.workId).find((summary) => summary.id === id)!
}

export function getStoryOverview(db: Db, workId: string): StoryOverview {
  ensureWork(db, workId)
  const entries = listStoryEntries(db, workId).filter((entry) => entry.status !== 'void')
  const reports = listStoryReports(db, workId).filter((report) => report.mode === 'local')
  const latest = reports[0]
  const summaries = listStorySummaries(db, workId)
  const activeProviderId = (() => {
    try {
      const raw = db.select({ v: schema.settings.valueJson }).from(schema.settings).where(eq(schema.settings.key, 'aiActiveProviderId')).get()?.v
      const parsed: unknown = raw === undefined ? null : JSON.parse(raw)
      return typeof parsed === 'string' ? parsed : ''
    } catch { return '' }
  })()
  const activeProvider = activeProviderId === '' ? undefined : db.select({ id: schema.aiProviders.id, name: schema.aiProviders.name, model: schema.aiProviders.model }).from(schema.aiProviders).where(eq(schema.aiProviders.id, activeProviderId)).get()
  return {
    workId, confirmed: entries.filter((entry) => entry.status === 'confirmed').length, locked: entries.filter((entry) => entry.status === 'locked').length,
    pending: listStoryProposals(db, workId, 'pending').length,
    hardOpen: latest?.findings.filter((finding) => finding.severity === 'hard' && finding.status === 'open').length ?? 0,
    riskOpen: latest?.findings.filter((finding) => finding.severity === 'risk' && finding.status === 'open').length ?? 0,
    summaryConfirmed: summaries.filter((summary) => summary.status === 'confirmed').length, summaryDraft: summaries.filter((summary) => summary.status === 'draft').length,
    summaryStale: summaries.filter((summary) => summary.status === 'confirmed' && summary.stale).length, totalChapters: chapterRows(db, workId).length,
    revision: getStoryRevision(db, workId), provider: activeProvider ? { name: activeProvider.name, model: activeProvider.model } : null, latestReportId: latest?.id ?? null,
  }
}

export function listStoryVoiceProfiles(db: Db, workId: string): StoryVoiceProfileView[] {
  ensureWork(db, workId)
  return db.select().from(schema.storyVoiceProfiles).where(eq(schema.storyVoiceProfiles.workId, workId)).orderBy(asc(schema.storyVoiceProfiles.createdAt)).all().map((row) => {
    let forbidden: string[] = []
    try { const parsed: unknown = JSON.parse(row.forbiddenPhrasesJson); if (Array.isArray(parsed)) forbidden = parsed.filter((value): value is string => typeof value === 'string') } catch { forbidden = [] }
    const samples = db.select().from(schema.storyVoiceSamples).where(eq(schema.storyVoiceSamples.profileId, row.id)).all().map((sample) => ({ id: sample.id, chapterId: sample.chapterId, chapterTitle: sample.chapterTitleSnapshot, quoteText: sample.quoteText, note: sample.note }))
    return { id: row.id, workId: row.workId, scope: row.scope as StoryVoiceProfileView['scope'], entityId: row.entityId, name: row.name, pov: row.pov, tense: row.tense, styleNotes: row.styleNotes, forbiddenPhrases: forbidden, samples, updatedAt: row.updatedAt, version: row.version }
  })
}

function validateVoiceInput(db: Db, input: Omit<StoryVoiceProfileView, 'id' | 'updatedAt' | 'version' | 'samples'> & { id: string | null }): void {
  if (input.scope === 'narrative' && input.entityId !== null) throw validation('叙述文风档案不能关联具体人物。')
  if (input.scope === 'character' && input.entityId === null) throw validation('人物文风档案必须关联一个设定实体。')
  if (input.forbiddenPhrases.length > 100) throw validation('禁用表达最多 100 条。')
  for (const phrase of input.forbiddenPhrases) if (phrase.length > 50) throw validation('每条禁用表达最多 50 字。')
  if (input.entityId !== null) validateSubjectEntity(db, input.workId, input.entityId)
  const existing = db.select({ id: schema.storyVoiceProfiles.id, scope: schema.storyVoiceProfiles.scope, entityId: schema.storyVoiceProfiles.entityId }).from(schema.storyVoiceProfiles).where(eq(schema.storyVoiceProfiles.workId, input.workId)).all()
  if (input.scope === 'narrative') {
    if (existing.some((row) => row.scope === 'narrative' && row.id !== input.id)) throw validation('每个作品只能有一份叙述文风档案，请编辑现有档案。')
  } else if (existing.some((row) => row.scope === 'character' && row.entityId === input.entityId && row.id !== input.id)) {
    throw validation('该人物已有文风档案，请编辑现有档案。')
  }
}

export function saveStoryVoiceProfile(db: Db, input: Omit<StoryVoiceProfileView, 'id' | 'updatedAt' | 'version' | 'samples'> & { id: string | null }, now: number): StoryVoiceProfileView {
  ensureWork(db, input.workId)
  validateVoiceInput(db, input)
  let id = input.id
  db.transaction((tx) => {
    const txDb = tx as unknown as Db
    if (id === null) {
      id = randomUUID()
      txDb.insert(schema.storyVoiceProfiles).values({ id, workId: input.workId, scope: input.scope, entityId: input.entityId, name: input.name.trim() || '未命名文风档案', pov: input.pov, tense: input.tense, styleNotes: input.styleNotes, forbiddenPhrasesJson: JSON.stringify(input.forbiddenPhrases), createdAt: now, updatedAt: now, version: 1 }).run()
    } else {
      const old = txDb.select().from(schema.storyVoiceProfiles).where(eq(schema.storyVoiceProfiles.id, id)).get()
      if (old === undefined) throw notFound('文风档案不存在。')
      if (old.workId !== input.workId) throw validation('不能移动文风档案到其他作品。')
      txDb.update(schema.storyVoiceProfiles).set({ scope: input.scope, entityId: input.entityId, name: input.name.trim() || '未命名文风档案', pov: input.pov, tense: input.tense, styleNotes: input.styleNotes, forbiddenPhrasesJson: JSON.stringify(input.forbiddenPhrases), updatedAt: now, version: old.version + 1 }).where(eq(schema.storyVoiceProfiles.id, id)).run()
    }
    bumpStoryRevision(txDb, input.workId, now)
  })
  return listStoryVoiceProfiles(db, input.workId).find((profile) => profile.id === id)!
}

export function addStoryVoiceSample(db: Db, input: { profileId: string; chapterId: string; quoteText: string; note: string }, now: number): StoryVoiceProfileView {
  const profile = db.select().from(schema.storyVoiceProfiles).where(eq(schema.storyVoiceProfiles.id, input.profileId)).get()
  if (profile === undefined) throw notFound('文风档案不存在。')
  const checked = validateEvidence(db, profile.workId, input.chapterId, input.quoteText, now)
  db.transaction((tx) => {
    const txDb = tx as unknown as Db
    txDb.insert(schema.storyVoiceSamples).values({ id: randomUUID(), profileId: profile.id, chapterId: input.chapterId, chapterTitleSnapshot: checked.title, quoteText: checked.quote, quoteStart: checked.start, quoteEnd: checked.end, quoteDigest: digest(checked.quote), note: input.note.slice(0, 500), createdAt: now }).run()
    bumpStoryRevision(txDb, profile.workId, now)
  })
  return listStoryVoiceProfiles(db, profile.workId).find((item) => item.id === profile.id)!
}

export function removeStoryVoiceSample(db: Db, id: string): null {
  const sample = db.select().from(schema.storyVoiceSamples).where(eq(schema.storyVoiceSamples.id, id)).get()
  if (sample === undefined) throw notFound('文风样段不存在。')
  const profile = db.select().from(schema.storyVoiceProfiles).where(eq(schema.storyVoiceProfiles.id, sample.profileId)).get()
  db.delete(schema.storyVoiceSamples).where(eq(schema.storyVoiceSamples.id, id)).run()
  if (profile !== undefined) bumpStoryRevision(db, profile.workId, Date.now())
  return null
}

function commitmentEvidenceCurrent(textReader: (id: string | null) => string | null, row: schema.StoryCommitmentEvidenceRow): boolean {
  if (row.chapterId === null) return false
  const text = textReader(row.chapterId)
  return text !== null && findStoryQuote(text, row.quoteText) !== null
}

export function listStoryCommitments(db: Db, workId: string): StoryCommitmentView[] {
  ensureWork(db, workId)
  const reader = makeChapterTextReader(db)
  const threads = db.select().from(schema.plotThreads).where(eq(schema.plotThreads.workId, workId)).orderBy(asc(schema.plotThreads.createdAt), asc(schema.plotThreads.id)).all()
  const extensions = db.select().from(schema.storyCommitments).where(eq(schema.storyCommitments.workId, workId)).all()
  const extensionByThread = new Map(extensions.map((row) => [row.threadId, row]))
  const evidenceRows = db
    .select({ evidence: schema.storyCommitmentEvidence })
    .from(schema.storyCommitmentEvidence)
    .innerJoin(schema.plotThreads, eq(schema.plotThreads.id, schema.storyCommitmentEvidence.threadId))
    .where(eq(schema.plotThreads.workId, workId))
    .orderBy(asc(schema.storyCommitmentEvidence.createdAt))
    .all()
    .map((row) => row.evidence)
  const byThread = new Map<string, schema.StoryCommitmentEvidenceRow[]>()
  for (const row of evidenceRows) {
    const list = byThread.get(row.threadId) ?? []
    list.push(row)
    byThread.set(row.threadId, list)
  }
  const linkCounts = new Map<string, number>()
  if (threads.length > 0) {
    const linkRows = db.select({ threadId: schema.plotThreadChapters.threadId }).from(schema.plotThreadChapters)
      .where(inArray(schema.plotThreadChapters.threadId, threads.map((thread) => thread.id))).all()
    for (const row of linkRows) linkCounts.set(row.threadId, (linkCounts.get(row.threadId) ?? 0) + 1)
  }
  return threads.map((thread) => {
    const extension = extensionByThread.get(thread.id)
    const legacyResolved = thread.status === 'resolved' || thread.status === 'paid_off'
    return {
      threadId: thread.id,
      workId,
      name: thread.name,
      type: thread.type as StoryCommitmentView['type'],
      legacyStatus: thread.status,
      chapterCount: linkCounts.get(thread.id) ?? 0,
      trackingState: extension === undefined ? (legacyResolved ? 'resolved' : 'tracking') : extension.trackingState as StoryCommitmentView['trackingState'],
      expectedFromChapterId: extension?.expectedFromChapterId ?? null,
      expectedToChapterId: extension?.expectedToChapterId ?? null,
      lastProgressChapterId: extension?.lastProgressChapterId ?? null,
      resolvedChapterId: extension?.resolvedChapterId ?? null,
      reason: extension?.reason ?? '',
      updatedAt: extension?.updatedAt ?? thread.updatedAt,
      hasExtension: extension !== undefined,
      evidence: (byThread.get(thread.id) ?? []).map((row) => ({
        id: row.id,
        chapterId: row.chapterId,
        chapterTitle: row.chapterTitleSnapshot,
        quoteText: row.quoteText,
        kind: row.kind as 'progress' | 'resolved',
        createdAt: row.createdAt,
        evidenceCurrent: commitmentEvidenceCurrent(reader, row),
      })),
    }
  })
}

function getCommitment(db: Db, workId: string, threadId: string): StoryCommitmentView {
  const view = listStoryCommitments(db, workId).find((item) => item.threadId === threadId)
  if (view === undefined) throw notFound('伏笔/承诺不存在。')
  return view
}

function syncLegacyThreadStatus(txDb: Db, thread: { id: string; type: string; status: string }, trackingState: 'tracking' | 'resolved' | 'abandoned', now: number): void {
  let nextStatus: string | null = null
  if (trackingState === 'resolved') nextStatus = thread.type === 'foreshadowing' ? 'paid_off' : 'resolved'
  else if (trackingState === 'tracking' && (thread.status === 'resolved' || thread.status === 'paid_off')) nextStatus = thread.type === 'foreshadowing' ? 'planted' : 'in_progress'
  if (nextStatus !== null && nextStatus !== thread.status) {
    txDb.update(schema.plotThreads).set({ status: nextStatus, updatedAt: now }).where(eq(schema.plotThreads.id, thread.id)).run()
  }
}

export function saveStoryCommitment(db: Db, input: {
  threadId: string
  trackingState: 'tracking' | 'resolved' | 'abandoned'
  expectedFromChapterId: string | null
  expectedToChapterId: string | null
  lastProgressChapterId: string | null
  resolvedChapterId: string | null
  reason: string
}, now: number): StoryCommitmentView {
  const thread = db.select().from(schema.plotThreads).where(eq(schema.plotThreads.id, input.threadId)).get()
  if (thread === undefined) throw notFound('伏笔/承诺不存在。')
  ensureWork(db, thread.workId)
  validateScope(db, thread.workId, input.expectedFromChapterId, input.expectedToChapterId)
  for (const chapterId of [input.lastProgressChapterId, input.resolvedChapterId]) {
    if (chapterId === null) continue
    const row = db.select({ workId: schema.volumes.workId, deletedAt: schema.chapters.deletedAt }).from(schema.chapters).innerJoin(schema.volumes, eq(schema.volumes.id, schema.chapters.volumeId)).where(eq(schema.chapters.id, chapterId)).get()
    if (row?.workId !== thread.workId || row.deletedAt !== null) throw validation('承诺关联章节不存在或不属于当前作品。')
  }
  db.transaction((tx) => {
    const txDb = tx as unknown as Db
    const existing = txDb.select().from(schema.storyCommitments).where(eq(schema.storyCommitments.threadId, thread.id)).get()
    const values = {
      expectedFromChapterId: input.expectedFromChapterId,
      expectedToChapterId: input.expectedToChapterId,
      trackingState: input.trackingState,
      lastProgressChapterId: input.lastProgressChapterId,
      resolvedChapterId: input.resolvedChapterId,
      reason: input.reason.slice(0, 1000),
      updatedAt: now,
    }
    if (existing === undefined) txDb.insert(schema.storyCommitments).values({ threadId: thread.id, workId: thread.workId, ...values }).run()
    else txDb.update(schema.storyCommitments).set(values).where(eq(schema.storyCommitments.threadId, thread.id)).run()
    syncLegacyThreadStatus(txDb, thread, input.trackingState, now)
    bumpStoryRevision(txDb, thread.workId, now)
  })
  return getCommitment(db, thread.workId, thread.id)
}

export function addStoryCommitmentEvidence(db: Db, input: { threadId: string; chapterId: string; quoteText: string; kind: 'progress' | 'resolved' }, now: number): StoryCommitmentView {
  const thread = db.select().from(schema.plotThreads).where(eq(schema.plotThreads.id, input.threadId)).get()
  if (thread === undefined) throw notFound('伏笔/承诺不存在。')
  ensureWork(db, thread.workId)
  const checked = validateEvidence(db, thread.workId, input.chapterId, input.quoteText, now)
  db.transaction((tx) => {
    const txDb = tx as unknown as Db
    txDb.insert(schema.storyCommitmentEvidence).values({
      id: randomUUID(), threadId: thread.id, chapterId: input.chapterId, chapterTitleSnapshot: checked.title,
      quoteText: checked.quote, quoteDigest: digest(checked.quote), quoteStart: checked.start, quoteEnd: checked.end,
      kind: input.kind, createdAt: now,
    }).run()
    const existing = txDb.select().from(schema.storyCommitments).where(eq(schema.storyCommitments.threadId, thread.id)).get()
    if (existing === undefined) {
      txDb.insert(schema.storyCommitments).values({
        threadId: thread.id, workId: thread.workId,
        trackingState: input.kind === 'resolved' ? 'resolved' : 'tracking',
        lastProgressChapterId: input.kind === 'progress' ? input.chapterId : null,
        resolvedChapterId: input.kind === 'resolved' ? input.chapterId : null,
        updatedAt: now,
      }).run()
    } else if (input.kind === 'resolved') {
      txDb.update(schema.storyCommitments).set({ trackingState: 'resolved', resolvedChapterId: input.chapterId, updatedAt: now }).where(eq(schema.storyCommitments.threadId, thread.id)).run()
    } else {
      txDb.update(schema.storyCommitments).set({ lastProgressChapterId: input.chapterId, updatedAt: now }).where(eq(schema.storyCommitments.threadId, thread.id)).run()
    }
    if (input.kind === 'resolved') syncLegacyThreadStatus(txDb, thread, 'resolved', now)
    bumpStoryRevision(txDb, thread.workId, now)
  })
  return getCommitment(db, thread.workId, thread.id)
}

export function removeStoryCommitmentEvidence(db: Db, id: string): null {
  const row = db.select().from(schema.storyCommitmentEvidence).where(eq(schema.storyCommitmentEvidence.id, id)).get()
  if (row === undefined) throw notFound('承诺证据不存在。')
  const thread = db.select({ workId: schema.plotThreads.workId }).from(schema.plotThreads).where(eq(schema.plotThreads.id, row.threadId)).get()
  db.delete(schema.storyCommitmentEvidence).where(eq(schema.storyCommitmentEvidence.id, id)).run()
  if (thread !== undefined) bumpStoryRevision(db, thread.workId, Date.now())
  return null
}
