import { createHash, randomUUID } from 'node:crypto'
import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm'
import * as schema from '../db/schema'
import type { Db } from '../db/repositories'
import { AppError, asPersistence, conflict, notFound, validation } from '../errors'
import { countDoc } from '@core/word-count'
import { localDayKey } from '@core/local-day'
import { countCreationChars, normalizeCreationText, plainTextToPmDoc } from '@core/creation-text'
import { creationArcFieldsSchema, creationChapterFieldsSchema, creationSceneFieldsSchema, creationThreadListSchema } from '@shared/creationSchemas'
import type {
  CreationArcPlanFields, CreationArcPlanGetView, CreationArcPlanSaveRequest, CreationArcPlanView,
  CreationAssemblePick, CreationCandidateDetailView, CreationCandidateSourceView, CreationCandidateView,
  CreationCarryItem, CreationCarryView, CreationChapterPlanFields, CreationChapterPlanGetView,
  CreationChapterPlanSaveRequest, CreationChapterPlanView, CreationFinalizeCommitResult, CreationFinalizeLinkPreview, CreationFinalizePreview,
  CreationPlanProposalView, CreationPlanStatus, CreationReviewFindingView, CreationReviewStatus,
  CreationSceneFields, CreationSceneView, CreationThreadRef,
} from '@shared/creation'
import { markChapterSearchDirty } from './search'

export function hashCreationText(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex')
}

function parseJson<T>(value: string, fallback: T): T {
  try { return JSON.parse(value) as T } catch { return fallback }
}

function parseStringArray(value: string): string[] {
  const parsed = parseJson<unknown>(value, [])
  return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : []
}

function parseThreads(value: string): CreationThreadRef[] {
  const parsed = creationThreadListSchema.safeParse(parseJson<unknown>(value, []))
  return parsed.success ? parsed.data : []
}

export function arcPlanView(row: schema.CreationArcPlanRow): CreationArcPlanView {
  return {
    id: row.id, workId: row.workId, volumeId: row.volumeId, goal: row.goal, conflict: row.conflict,
    turns: parseStringArray(row.turnsJson), threads: parseThreads(row.threadsJson), taboos: parseStringArray(row.taboosJson),
    status: row.status as CreationPlanStatus, version: row.version, createdAt: row.createdAt, updatedAt: row.updatedAt, lockedAt: row.lockedAt,
  }
}

export function sceneView(row: schema.CreationSceneRow): CreationSceneView {
  return {
    id: row.id, chapterPlanId: row.chapterPlanId, workId: row.workId, chapterId: row.chapterId, title: row.title,
    goal: row.goal, obstacle: row.obstacle, turn: row.turn, result: row.result, targetWords: row.targetWords,
    entityIds: parseStringArray(row.entityIdsJson), threads: parseThreads(row.threadsJson), sortOrder: row.sortOrder,
    createdAt: row.createdAt, updatedAt: row.updatedAt, deletedAt: row.deletedAt,
  }
}

export function chapterPlanView(row: schema.CreationChapterPlanRow): CreationChapterPlanView {
  return {
    id: row.id, workId: row.workId, chapterId: row.chapterId, goal: row.goal, pov: row.pov, timeLabel: row.timeLabel,
    place: row.place, entryState: row.entryState, targetWords: row.targetWords, mustHappen: parseStringArray(row.mustHappenJson),
    mustNotHappen: parseStringArray(row.mustNotHappenJson), threads: parseThreads(row.threadsJson), endHook: row.endHook,
    status: row.status as CreationPlanStatus, version: row.version, createdAt: row.createdAt, updatedAt: row.updatedAt, lockedAt: row.lockedAt,
  }
}

export function candidateView(row: schema.CreationCandidateRow): CreationCandidateView {
  return {
    id: row.id, workId: row.workId, chapterId: row.chapterId, kind: row.kind as CreationCandidateView['kind'], sceneId: row.sceneId,
    sceneTitleSnapshot: row.sceneTitleSnapshot, version: row.version, contentText: row.contentText,
    originSkill: row.originSkill as CreationCandidateView['originSkill'], status: row.status as CreationCandidateView['status'],
    runId: row.runId, parentCandidateId: row.parentCandidateId, planVersion: row.planVersion, contextFingerprint: row.contextFingerprint,
    providerName: row.providerName, model: row.model, createdAt: row.createdAt, updatedAt: row.updatedAt, appliedAt: row.appliedAt,
  }
}

export function findingView(row: schema.CreationReviewFindingRow): CreationReviewFindingView {
  return {
    id: row.id, workId: row.workId, chapterId: row.chapterId, candidateId: row.candidateId, runId: row.runId,
    skill: row.skill as CreationReviewFindingView['skill'], category: row.category, title: row.title,
    explanation: row.explanation, suggestion: row.suggestion, quoteText: row.quoteText, quoteStart: row.quoteStart,
    quoteEnd: row.quoteEnd, status: row.status as CreationReviewStatus, note: row.note, createdAt: row.createdAt, updatedAt: row.updatedAt,
  }
}

export function ensureWork(db: Db, workId: string): schema.WorkRow {
  const work = db.select().from(schema.works).where(and(eq(schema.works.id, workId), isNull(schema.works.deletedAt))).get()
  if (work === undefined) throw notFound('作品不存在或已被删除。')
  return work
}

function ensureVolume(db: Db, workId: string, volumeId: string): schema.VolumeRow {
  const volume = db.select().from(schema.volumes).where(and(eq(schema.volumes.id, volumeId), eq(schema.volumes.workId, workId), isNull(schema.volumes.deletedAt))).get()
  if (volume === undefined) throw validation('卷不存在或不属于当前作品。')
  return volume
}

export function ensureChapter(db: Db, workId: string, chapterId: string): { chapter: schema.ChapterRow; volume: schema.VolumeRow } {
  const row = db.select({ chapter: schema.chapters, volume: schema.volumes })
    .from(schema.chapters).innerJoin(schema.volumes, eq(schema.volumes.id, schema.chapters.volumeId))
    .innerJoin(schema.works, eq(schema.works.id, schema.volumes.workId))
    .where(and(eq(schema.chapters.id, chapterId), eq(schema.volumes.workId, workId), isNull(schema.chapters.deletedAt), isNull(schema.volumes.deletedAt), isNull(schema.works.deletedAt))).get()
  if (row === undefined) throw validation('章节不存在、已删除或不属于当前作品。')
  return row
}

function validateThreadRefs(db: Db, workId: string, refs: CreationThreadRef[]): void {
  if (refs.length === 0) return
  const ids = db.select({ id: schema.plotThreads.id }).from(schema.plotThreads).where(eq(schema.plotThreads.workId, workId)).all().map((row) => row.id)
  const known = new Set(ids)
  for (const ref of refs) if (!known.has(ref.threadId)) throw validation('引用的伏笔/承诺不存在或不属于当前作品。')
}

function validateEntityRefs(db: Db, workId: string, ids: string[]): void {
  if (ids.length === 0) return
  const known = new Set(db.select({ id: schema.settingEntities.id }).from(schema.settingEntities).where(eq(schema.settingEntities.workId, workId)).all().map((row) => row.id))
  for (const id of ids) if (!known.has(id)) throw validation('引用的设定实体不存在或不属于当前作品。')
}

export function getArcPlanView(db: Db, workId: string, volumeId: string): CreationArcPlanGetView {
  ensureWork(db, workId)
  const volume = ensureVolume(db, workId, volumeId)
  const row = db.select().from(schema.creationArcPlans).where(eq(schema.creationArcPlans.volumeId, volumeId)).get()
  const volumeChapters = db.select().from(schema.chapters).where(and(eq(schema.chapters.volumeId, volumeId), isNull(schema.chapters.deletedAt))).orderBy(asc(schema.chapters.sortOrder)).all()
  const plans = db.select({ chapterId: schema.creationChapterPlans.chapterId, status: schema.creationChapterPlans.status }).from(schema.creationChapterPlans).where(eq(schema.creationChapterPlans.workId, workId)).all()
  const planMap = new Map(plans.map((item) => [item.chapterId, item.status as CreationPlanStatus]))
  return {
    plan: row === undefined ? null : arcPlanView(row),
    volumeTitle: volume.title,
    chapters: volumeChapters.map((chapter) => ({ id: chapter.id, title: chapter.title, hasPlan: planMap.has(chapter.id), planStatus: planMap.get(chapter.id) ?? null })),
  }
}

export function saveArcPlan(db: Db, input: CreationArcPlanSaveRequest, now: number): CreationArcPlanView {
  ensureWork(db, input.workId)
  ensureVolume(db, input.workId, input.volumeId)
  const parsed = creationArcFieldsSchema.parse({ goal: input.goal, conflict: input.conflict, turns: input.turns, threads: input.threads, taboos: input.taboos })
  validateThreadRefs(db, input.workId, parsed.threads)
  return asPersistence(() => db.transaction((tx) => {
    const txDb = tx as unknown as Db
    const existing = txDb.select().from(schema.creationArcPlans).where(eq(schema.creationArcPlans.volumeId, input.volumeId)).get()
    if (existing !== undefined && existing.status === 'locked') throw conflict('弧线规划已锁定，请先解锁再修改。')
    if (existing === undefined) {
      if (input.expectedVersion !== null) throw conflict('弧线规划已变化，请刷新后重试。')
      const id = randomUUID()
      txDb.insert(schema.creationArcPlans).values({
        id, workId: input.workId, volumeId: input.volumeId, ...parsed, turnsJson: JSON.stringify(parsed.turns),
        threadsJson: JSON.stringify(parsed.threads), taboosJson: JSON.stringify(parsed.taboos),
        status: 'draft', version: 1, createdAt: now, updatedAt: now,
      } as typeof schema.creationArcPlans.$inferInsert).run()
      return arcPlanView(txDb.select().from(schema.creationArcPlans).where(eq(schema.creationArcPlans.id, id)).get()!)
    }
    if (existing.version !== input.expectedVersion) throw conflict('弧线规划已变化，请刷新后重试。')
    txDb.update(schema.creationArcPlans).set({
      goal: parsed.goal, conflict: parsed.conflict, turnsJson: JSON.stringify(parsed.turns),
      threadsJson: JSON.stringify(parsed.threads), taboosJson: JSON.stringify(parsed.taboos),
      version: existing.version + 1, updatedAt: now,
    }).where(eq(schema.creationArcPlans.id, existing.id)).run()
    return arcPlanView(txDb.select().from(schema.creationArcPlans).where(eq(schema.creationArcPlans.id, existing.id)).get()!)
  }))
}

export function setArcPlanLock(db: Db, workId: string, volumeId: string, locked: boolean, expectedVersion: number, now: number): CreationArcPlanView {
  ensureWork(db, workId)
  ensureVolume(db, workId, volumeId)
  return asPersistence(() => db.transaction((tx) => {
    const txDb = tx as unknown as Db
    const existing = txDb.select().from(schema.creationArcPlans).where(eq(schema.creationArcPlans.volumeId, volumeId)).get()
    if (existing === undefined) throw notFound('请先保存弧线规划草稿，再锁定。')
    if (existing.version !== expectedVersion) throw conflict('弧线规划已变化，请刷新后重试。')
    if (locked && existing.goal.trim() === '') throw validation('请先填写弧线目标，再锁定。')
    txDb.update(schema.creationArcPlans).set({ status: locked ? 'locked' : 'draft', lockedAt: locked ? now : null, version: existing.version + 1, updatedAt: now }).where(eq(schema.creationArcPlans.id, existing.id)).run()
    return arcPlanView(txDb.select().from(schema.creationArcPlans).where(eq(schema.creationArcPlans.id, existing.id)).get()!)
  }))
}

function sourceCarryForChapter(db: Db, workId: string, chapterId: string): CreationCarryView | null {
  const all = db.select().from(schema.creationCarryPacks).where(eq(schema.creationCarryPacks.workId, workId)).all()
  if (all.length === 0) return null
  const ordered = orderedChapters(db, workId)
  const index = ordered.findIndex((chapter) => chapter.id === chapterId)
  const prev = index > 0 ? ordered[index - 1] : undefined
  if (prev === undefined) return null
  const row = all.find((pack) => pack.sourceChapterId === prev.id)
  return row === undefined ? null : carryView(row, db)
}

export function orderedChapters(db: Db, workId: string): Array<schema.ChapterRow & { volumeSort: number }> {
  const volumes = db.select().from(schema.volumes).where(and(eq(schema.volumes.workId, workId), isNull(schema.volumes.deletedAt))).orderBy(asc(schema.volumes.sortOrder)).all()
  const rows: Array<schema.ChapterRow & { volumeSort: number }> = []
  for (const volume of volumes) {
    const chapters = db.select().from(schema.chapters).where(and(eq(schema.chapters.volumeId, volume.id), isNull(schema.chapters.deletedAt))).orderBy(asc(schema.chapters.sortOrder)).all()
    for (const chapter of chapters) rows.push({ ...chapter, volumeSort: volume.sortOrder })
  }
  return rows
}

export function getChapterPlanView(db: Db, workId: string, chapterId: string): CreationChapterPlanGetView {
  ensureWork(db, workId)
  const { chapter, volume } = ensureChapter(db, workId, chapterId)
  const row = db.select().from(schema.creationChapterPlans).where(eq(schema.creationChapterPlans.chapterId, chapterId)).get()
  const scenes = row === undefined ? [] : db.select().from(schema.creationScenes).where(and(eq(schema.creationScenes.chapterPlanId, row.id), isNull(schema.creationScenes.deletedAt))).orderBy(asc(schema.creationScenes.sortOrder)).all().map(sceneView)
  return {
    plan: row === undefined ? null : chapterPlanView(row), scenes,
    referenceOutline: chapter.outline, volumeTitle: volume.title, chapterTitle: chapter.title,
    sourceCarry: sourceCarryForChapter(db, workId, chapterId),
  }
}

function validateScenes(db: Db, workId: string, scenes: Array<CreationSceneFields & { id?: string }>): Array<CreationSceneFields & { id?: string }> {
  return scenes.map((scene) => {
    const { id, ...fields } = scene
    const parsed = creationSceneFieldsSchema.parse(fields)
    validateEntityRefs(db, workId, parsed.entityIds)
    validateThreadRefs(db, workId, parsed.threads)
    return { ...parsed, ...(id === undefined ? {} : { id }) }
  })
}

function writeScenes(txDb: Db, plan: schema.CreationChapterPlanRow, workId: string, chapterId: string, scenes: Array<CreationSceneFields & { id?: string }>, now: number): void {
  const existing = txDb.select().from(schema.creationScenes).where(eq(schema.creationScenes.chapterPlanId, plan.id)).all()
  const existingById = new Map(existing.map((row) => [row.id, row]))
  const keep = new Set<string>()
  scenes.forEach((scene, index) => {
    const id = scene.id !== undefined && existingById.has(scene.id) ? scene.id : randomUUID()
    keep.add(id)
    const values = {
      workId, chapterId, title: scene.title, goal: scene.goal, obstacle: scene.obstacle, turn: scene.turn, result: scene.result,
      targetWords: scene.targetWords, entityIdsJson: JSON.stringify(scene.entityIds), threadsJson: JSON.stringify(scene.threads),
      sortOrder: index, updatedAt: now, deletedAt: null,
    }
    if (existingById.has(id)) txDb.update(schema.creationScenes).set(values).where(eq(schema.creationScenes.id, id)).run()
    else txDb.insert(schema.creationScenes).values({ id, chapterPlanId: plan.id, ...values, createdAt: now }).run()
  })
  for (const row of existing) if (!keep.has(row.id) && row.deletedAt === null) txDb.update(schema.creationScenes).set({ deletedAt: now, updatedAt: now }).where(eq(schema.creationScenes.id, row.id)).run()
}

export function saveChapterPlan(db: Db, input: CreationChapterPlanSaveRequest, now: number): CreationChapterPlanGetView {
  ensureWork(db, input.workId)
  ensureChapter(db, input.workId, input.chapterId)
  const fields = creationChapterFieldsSchema.parse({
    goal: input.goal, pov: input.pov, timeLabel: input.timeLabel, place: input.place, entryState: input.entryState,
    targetWords: input.targetWords, mustHappen: input.mustHappen, mustNotHappen: input.mustNotHappen, threads: input.threads, endHook: input.endHook,
  })
  validateThreadRefs(db, input.workId, fields.threads)
  const scenes = validateScenes(db, input.workId, input.scenes)
  asPersistence(() => db.transaction((tx) => {
    const txDb = tx as unknown as Db
    const existing = txDb.select().from(schema.creationChapterPlans).where(eq(schema.creationChapterPlans.chapterId, input.chapterId)).get()
    if (existing !== undefined && existing.status === 'locked') throw conflict('章节蓝图已锁定，请先解锁再修改。')
    if (existing === undefined) {
      if (input.expectedVersion !== null) throw conflict('章节蓝图已变化，请刷新后重试。')
      const id = randomUUID()
      txDb.insert(schema.creationChapterPlans).values({
        id, workId: input.workId, chapterId: input.chapterId, ...fields,
        mustHappenJson: JSON.stringify(fields.mustHappen), mustNotHappenJson: JSON.stringify(fields.mustNotHappen), threadsJson: JSON.stringify(fields.threads),
        status: 'draft', version: 1, createdAt: now, updatedAt: now,
      } as typeof schema.creationChapterPlans.$inferInsert).run()
      const plan = txDb.select().from(schema.creationChapterPlans).where(eq(schema.creationChapterPlans.id, id)).get()!
      writeScenes(txDb, plan, input.workId, input.chapterId, scenes, now)
    } else {
      if (existing.version !== input.expectedVersion) throw conflict('章节蓝图已变化，请刷新后重试。')
      txDb.update(schema.creationChapterPlans).set({
        ...fields, mustHappenJson: JSON.stringify(fields.mustHappen), mustNotHappenJson: JSON.stringify(fields.mustNotHappen), threadsJson: JSON.stringify(fields.threads),
        version: existing.version + 1, updatedAt: now,
      }).where(eq(schema.creationChapterPlans.id, existing.id)).run()
      const plan = txDb.select().from(schema.creationChapterPlans).where(eq(schema.creationChapterPlans.id, existing.id)).get()!
      writeScenes(txDb, plan, input.workId, input.chapterId, scenes, now)
    }
  }))
  return getChapterPlanView(db, input.workId, input.chapterId)
}

export function setChapterPlanLock(db: Db, workId: string, chapterId: string, locked: boolean, expectedVersion: number, now: number): CreationChapterPlanGetView {
  ensureWork(db, workId)
  ensureChapter(db, workId, chapterId)
  asPersistence(() => db.transaction((tx) => {
    const txDb = tx as unknown as Db
    const existing = txDb.select().from(schema.creationChapterPlans).where(eq(schema.creationChapterPlans.chapterId, chapterId)).get()
    if (existing === undefined) throw notFound('请先保存章节蓝图草稿，再锁定。')
    if (existing.version !== expectedVersion) throw conflict('章节蓝图已变化，请刷新后重试。')
    if (locked) {
      if (existing.goal.trim() === '') throw validation('请先填写章节目标，再锁定蓝图。')
      const scenes = txDb.select().from(schema.creationScenes).where(and(eq(schema.creationScenes.chapterPlanId, existing.id), isNull(schema.creationScenes.deletedAt))).all()
      if (scenes.length === 0 || scenes.some((scene) => scene.goal.trim() === '')) throw validation('请至少填写一个场景计划及场景目标，再锁定蓝图。')
    }
    txDb.update(schema.creationChapterPlans).set({ status: locked ? 'locked' : 'draft', lockedAt: locked ? now : null, version: existing.version + 1, updatedAt: now }).where(eq(schema.creationChapterPlans.id, existing.id)).run()
  }))
  return getChapterPlanView(db, workId, chapterId)
}

export function listPlanProposals(db: Db, workId: string, status?: string): CreationPlanProposalView[] {
  ensureWork(db, workId)
  const rows = db.select().from(schema.creationPlanProposals).where(eq(schema.creationPlanProposals.workId, workId)).orderBy(desc(schema.creationPlanProposals.createdAt)).all()
  return rows.filter((row) => status === undefined || status === 'all' || row.status === status).map((row) => ({
    id: row.id, workId: row.workId, runId: row.runId, targetKind: row.targetKind as CreationPlanProposalView['targetKind'], targetId: row.targetId,
    field: row.field, value: parseJson<unknown>(row.valueJson, null), rationale: row.rationale, status: row.status as CreationPlanProposalView['status'],
    createdAt: row.createdAt, decidedAt: row.decidedAt,
  }))
}

const ARC_FIELD_SCHEMA = creationArcFieldsSchema.shape
const CHAPTER_FIELD_SCHEMA = creationChapterFieldsSchema.shape

function setPlanField(db: Db, proposal: schema.CreationPlanProposalRow, now: number): void {
  if (proposal.targetKind === 'arc') {
    let row = db.select().from(schema.creationArcPlans).where(eq(schema.creationArcPlans.volumeId, proposal.targetId)).get()
    if (row === undefined) {
      ensureVolume(db, proposal.workId, proposal.targetId)
      const id = randomUUID()
      db.insert(schema.creationArcPlans).values({
        id, workId: proposal.workId, volumeId: proposal.targetId, goal: '', conflict: '', turnsJson: '[]', threadsJson: '[]', taboosJson: '[]',
        status: 'draft', version: 1, createdAt: now, updatedAt: now,
      }).run()
      row = db.select().from(schema.creationArcPlans).where(eq(schema.creationArcPlans.id, id)).get()!
    }
    if (row.status === 'locked') throw new AppError('CONFLICT', '弧线规划已锁定，请先解锁再采用 AI 建议。')
    const field = proposal.field as keyof CreationArcPlanFields
    const schemaField = ARC_FIELD_SCHEMA[field as keyof typeof ARC_FIELD_SCHEMA]
    if (schemaField === undefined) throw validation('不支持的弧线规划建议字段。')
    const value = schemaField.parse(parseJson<unknown>(proposal.valueJson, null))
    const next: CreationArcPlanFields = { goal: row.goal, conflict: row.conflict, turns: parseStringArray(row.turnsJson), threads: parseThreads(row.threadsJson), taboos: parseStringArray(row.taboosJson), [field]: value } as CreationArcPlanFields
    validateThreadRefs(db, row.workId, next.threads)
    db.update(schema.creationArcPlans).set({
      goal: next.goal, conflict: next.conflict, turnsJson: JSON.stringify(next.turns), threadsJson: JSON.stringify(next.threads),
      taboosJson: JSON.stringify(next.taboos), version: row.version + 1, updatedAt: now,
    }).where(eq(schema.creationArcPlans.id, row.id)).run()
    return
  }
  let row = db.select().from(schema.creationChapterPlans).where(eq(schema.creationChapterPlans.chapterId, proposal.targetId)).get()
  if (row === undefined) {
    ensureChapter(db, proposal.workId, proposal.targetId)
    const id = randomUUID()
    db.insert(schema.creationChapterPlans).values({
      id, workId: proposal.workId, chapterId: proposal.targetId, goal: '', pov: '', timeLabel: '', place: '', entryState: '', targetWords: null,
      mustHappenJson: '[]', mustNotHappenJson: '[]', threadsJson: '[]', endHook: '', status: 'draft', version: 1, createdAt: now, updatedAt: now,
    }).run()
    row = db.select().from(schema.creationChapterPlans).where(eq(schema.creationChapterPlans.id, id)).get()!
  }
  if (row.status === 'locked') throw new AppError('CONFLICT', '章节蓝图已锁定，请先解锁再采用 AI 建议。')
  if (proposal.field === 'scenes') {
    const raw = parseJson<unknown>(proposal.valueJson, null)
    const parsed = Array.isArray(raw) ? raw : []
    const scenes = validateScenes(db, row.workId, parsed.map((item) => creationSceneFieldsSchema.parse(item)))
    writeScenes(db, row, row.workId, row.chapterId, scenes, now)
    db.update(schema.creationChapterPlans).set({ version: row.version + 1, updatedAt: now }).where(eq(schema.creationChapterPlans.id, row.id)).run()
    return
  }
  const field = proposal.field as keyof CreationChapterPlanFields
  const schemaField = CHAPTER_FIELD_SCHEMA[field as keyof typeof CHAPTER_FIELD_SCHEMA]
  if (schemaField === undefined) throw validation('不支持的章节蓝图建议字段。')
  const value = schemaField.parse(parseJson<unknown>(proposal.valueJson, null))
  const next: CreationChapterPlanFields = {
    goal: row.goal, pov: row.pov, timeLabel: row.timeLabel, place: row.place, entryState: row.entryState, targetWords: row.targetWords,
    mustHappen: parseStringArray(row.mustHappenJson), mustNotHappen: parseStringArray(row.mustNotHappenJson), threads: parseThreads(row.threadsJson), endHook: row.endHook,
    [field]: value,
  } as CreationChapterPlanFields
  validateThreadRefs(db, row.workId, next.threads)
  db.update(schema.creationChapterPlans).set({
    goal: next.goal, pov: next.pov, timeLabel: next.timeLabel, place: next.place, entryState: next.entryState,
    targetWords: next.targetWords, endHook: next.endHook,
    mustHappenJson: JSON.stringify(next.mustHappen), mustNotHappenJson: JSON.stringify(next.mustNotHappen),
    threadsJson: JSON.stringify(next.threads), version: row.version + 1, updatedAt: now,
  }).where(eq(schema.creationChapterPlans.id, row.id)).run()
}

export function resolvePlanProposals(db: Db, ids: string[], decision: 'accept' | 'reject', now: number): { accepted: number; rejected: number } {
  let accepted = 0; let rejected = 0
  asPersistence(() => db.transaction((tx) => {
    const txDb = tx as unknown as Db
    const rows = ids.map((id) => {
      const row = txDb.select().from(schema.creationPlanProposals).where(eq(schema.creationPlanProposals.id, id)).get()
      if (row === undefined) throw notFound('规划建议不存在。')
      if (row.status !== 'pending') throw conflict('规划建议已处理，请刷新。')
      return row
    })
    if (decision === 'reject') {
      for (const row of rows) { txDb.update(schema.creationPlanProposals).set({ status: 'rejected', decidedAt: now }).where(eq(schema.creationPlanProposals.id, row.id)).run(); rejected += 1 }
      return
    }
    for (const row of rows) { setPlanField(txDb, row, now); txDb.update(schema.creationPlanProposals).set({ status: 'accepted', decidedAt: now }).where(eq(schema.creationPlanProposals.id, row.id)).run(); accepted += 1 }
  }))
  return { accepted, rejected }
}

export function nextCandidateVersion(db: Db, chapterId: string, kind: string, sceneId: string | null): number {
  const rows = db.select({ version: schema.creationCandidates.version, sceneId: schema.creationCandidates.sceneId }).from(schema.creationCandidates).where(and(eq(schema.creationCandidates.chapterId, chapterId), eq(schema.creationCandidates.kind, kind))).all()
  const scoped = rows.filter((row) => (sceneId === null ? row.sceneId === null : row.sceneId === sceneId))
  return (scoped.reduce((max, row) => Math.max(max, row.version), 0)) + 1
}

export function listCandidates(db: Db, chapterId: string): CreationCandidateView[] {
  return db.select().from(schema.creationCandidates).where(and(eq(schema.creationCandidates.chapterId, chapterId), eq(schema.creationCandidates.status, 'active'))).orderBy(desc(schema.creationCandidates.createdAt)).all().map(candidateView)
}

export function getCandidateDetail(db: Db, id: string): CreationCandidateDetailView {
  const candidate = db.select().from(schema.creationCandidates).where(eq(schema.creationCandidates.id, id)).get()
  if (candidate === undefined) throw notFound('候选稿不存在。')
  const rows = db.select({ link: schema.creationCandidateScenes, source: schema.creationCandidates }).from(schema.creationCandidateScenes)
    .leftJoin(schema.creationCandidates, eq(schema.creationCandidates.id, schema.creationCandidateScenes.sceneCandidateId))
    .where(eq(schema.creationCandidateScenes.chapterCandidateId, id)).orderBy(asc(schema.creationCandidateScenes.sortOrder)).all()
  const sources: CreationCandidateSourceView[] = rows.map(({ link, source }) => ({
    sceneId: link.sceneId, sceneTitleSnapshot: link.sceneTitleSnapshot, sceneCandidateId: link.sceneCandidateId,
    version: source?.version ?? null, status: source?.status ?? 'deleted', sortOrder: link.sortOrder,
  }))
  return { candidate: candidateView(candidate), sources }
}

export function editCandidate(db: Db, candidateId: string, expectedUpdatedAt: number, text: string, now: number): CreationCandidateView {
  const normalized = normalizeCreationText(text)
  if (normalized.length === 0) throw validation('候选稿不能为空。')
  if (countCreationChars(normalized) > 50000 || normalized.length > 200000) throw validation('候选稿超过 50,000 字上限。')
  return asPersistence(() => db.transaction((tx) => {
    const txDb = tx as unknown as Db
    const old = txDb.select().from(schema.creationCandidates).where(eq(schema.creationCandidates.id, candidateId)).get()
    if (old === undefined) throw notFound('候选稿不存在。')
    if (old.status !== 'active') throw conflict('已定稿或已删除的候选稿不能编辑。')
    if (old.updatedAt !== expectedUpdatedAt) throw conflict('候选稿已变化，请刷新后重试。')
    const id = randomUUID()
    const version = nextCandidateVersion(txDb, old.chapterId, old.kind, old.sceneId)
    txDb.insert(schema.creationCandidates).values({
      id, workId: old.workId, chapterId: old.chapterId, kind: old.kind, sceneId: old.sceneId, sceneTitleSnapshot: old.sceneTitleSnapshot,
      version, contentText: normalized, originSkill: 'manual', status: 'active', parentCandidateId: old.id,
      planVersion: old.planVersion, contextFingerprint: old.contextFingerprint, providerName: null, model: null, createdAt: now, updatedAt: now,
    }).run()
    return candidateView(txDb.select().from(schema.creationCandidates).where(eq(schema.creationCandidates.id, id)).get()!)
  }))
}

/**
 * A5: paste-back path. The author can write a chapter in any web chat and paste it here, then
 * finalize it and generate memory proposals — the same closed loop as an AI-drafted candidate.
 */
export function createManualCandidate(db: Db, chapterId: string, title: string, text: string, now: number): CreationCandidateView {
  const normalized = normalizeCreationText(text)
  if (normalized.length === 0) throw validation('粘贴的正文不能为空。')
  if (countCreationChars(normalized) > 50000 || normalized.length > 200000) throw validation('粘贴的正文超过 50,000 字上限。')
  const chapter = db.select({ chapter: schema.chapters, volume: schema.volumes }).from(schema.chapters).innerJoin(schema.volumes, eq(schema.volumes.id, schema.chapters.volumeId)).innerJoin(schema.works, eq(schema.works.id, schema.volumes.workId)).where(and(eq(schema.chapters.id, chapterId), isNull(schema.chapters.deletedAt), isNull(schema.volumes.deletedAt), isNull(schema.works.deletedAt))).get()
  if (chapter === undefined) throw notFound('章节不存在或已被删除。')
  const workId = chapter.volume.workId
  const plan = db.select().from(schema.creationChapterPlans).where(eq(schema.creationChapterPlans.chapterId, chapterId)).get()
  const trimmedTitle = title.trim()
  return asPersistence(() => db.transaction((tx) => {
    const txDb = tx as unknown as Db
    const id = randomUUID()
    const version = nextCandidateVersion(txDb, chapterId, 'chapter', null)
    txDb.insert(schema.creationCandidates).values({
      id, workId, chapterId, kind: 'chapter', sceneId: null,
      sceneTitleSnapshot: trimmedTitle === '' ? '外部粘贴 · 整章' : `外部粘贴 · ${trimmedTitle.slice(0, 100)}`,
      version, contentText: normalized, originSkill: 'manual', status: 'active',
      planVersion: plan === undefined ? null : plan.version, contextFingerprint: null, providerName: null, model: null,
      createdAt: now, updatedAt: now,
    }).run()
    return candidateView(txDb.select().from(schema.creationCandidates).where(eq(schema.creationCandidates.id, id)).get()!)
  }))
}

export function deleteCandidate(db: Db, candidateId: string, now: number): null {
  asPersistence(() => db.transaction((tx) => {
    const txDb = tx as unknown as Db
    const old = txDb.select().from(schema.creationCandidates).where(eq(schema.creationCandidates.id, candidateId)).get()
    if (old === undefined) throw notFound('候选稿不存在。')
    if (old.status !== 'active') throw conflict('只能删除尚未定稿的候选稿。')
    txDb.update(schema.creationCandidates).set({ status: 'deleted', updatedAt: now }).where(eq(schema.creationCandidates.id, candidateId)).run()
  }))
  return null
}

export function assembleCandidate(db: Db, chapterId: string, picks: CreationAssemblePick[], now: number): CreationCandidateView {
  const chapter = db.select({ chapter: schema.chapters, volume: schema.volumes }).from(schema.chapters).innerJoin(schema.volumes, eq(schema.volumes.id, schema.chapters.volumeId)).innerJoin(schema.works, eq(schema.works.id, schema.volumes.workId)).where(and(eq(schema.chapters.id, chapterId), isNull(schema.chapters.deletedAt), isNull(schema.volumes.deletedAt), isNull(schema.works.deletedAt))).get()
  if (chapter === undefined) throw notFound('章节不存在或已被删除。')
  const workId = chapter.volume.workId
  const plan = db.select().from(schema.creationChapterPlans).where(eq(schema.creationChapterPlans.chapterId, chapterId)).get()
  if (plan === undefined) throw validation('请先建立章节蓝图与场景计划。')
  if (plan.status !== 'locked') throw validation('请先在规划页锁定本章蓝图，再组装章节候选。')
  const scenes = db.select().from(schema.creationScenes).where(and(eq(schema.creationScenes.chapterPlanId, plan.id), isNull(schema.creationScenes.deletedAt))).orderBy(asc(schema.creationScenes.sortOrder)).all()
  if (scenes.length === 0) throw validation('本章还没有场景计划。')
  const pickMap = new Map(picks.map((pick) => [pick.sceneId, pick.sceneCandidateId]))
  const missing = scenes.filter((scene) => !pickMap.has(scene.id))
  if (missing.length > 0) throw validation(`还有 ${missing.length} 个场景未选择候选稿，请先为每个场景选定版本。`)
  const chosen = scenes.map((scene) => {
    const candidateId = pickMap.get(scene.id)!
    const candidate = db.select().from(schema.creationCandidates).where(eq(schema.creationCandidates.id, candidateId)).get()
    if (candidate === undefined || candidate.kind !== 'scene' || candidate.sceneId !== scene.id || candidate.chapterId !== chapterId || candidate.status !== 'active') throw validation('所选场景候选不存在或不属于该场景。')
    return { scene, candidate }
  })
  const content = normalizeCreationText(chosen.map(({ candidate }) => candidate.contentText).join('\n\n'))
  if (content.length === 0) throw validation('所选场景候选没有正文。')
  if (countCreationChars(content) > 50000) throw validation('组装的章节候选超过 50,000 字上限，请缩减场景范围。')
  return asPersistence(() => db.transaction((tx) => {
    const txDb = tx as unknown as Db
    const id = randomUUID()
    const version = nextCandidateVersion(txDb, chapterId, 'chapter', null)
    txDb.insert(schema.creationCandidates).values({
      id, workId, chapterId, kind: 'chapter', sceneId: null, sceneTitleSnapshot: '', version, contentText: content,
      originSkill: 'assemble', status: 'active', planVersion: plan.version, contextFingerprint: null, createdAt: now, updatedAt: now,
    }).run()
    chosen.forEach(({ scene, candidate }, index) => {
      txDb.insert(schema.creationCandidateScenes).values({ chapterCandidateId: id, sceneId: scene.id, sceneCandidateId: candidate.id, sortOrder: index, sceneTitleSnapshot: scene.title }).run()
    })
    return candidateView(txDb.select().from(schema.creationCandidates).where(eq(schema.creationCandidates.id, id)).get()!)
  }))
}

export function listFindings(db: Db, candidateId: string, status?: string): CreationReviewFindingView[] {
  const candidate = db.select({ id: schema.creationCandidates.id }).from(schema.creationCandidates).where(eq(schema.creationCandidates.id, candidateId)).get()
  if (candidate === undefined) throw notFound('候选稿不存在。')
  return db.select().from(schema.creationReviewFindings).where(eq(schema.creationReviewFindings.candidateId, candidateId)).orderBy(desc(schema.creationReviewFindings.createdAt)).all()
    .filter((row) => status === undefined || status === 'all' || row.status === status).map(findingView)
}

export function updateFindingStatus(db: Db, id: string, status: CreationReviewStatus, note: string | undefined, now: number): CreationReviewFindingView {
  return asPersistence(() => db.transaction((tx) => {
    const txDb = tx as unknown as Db
    const row = txDb.select().from(schema.creationReviewFindings).where(eq(schema.creationReviewFindings.id, id)).get()
    if (row === undefined) throw notFound('审校线索不存在。')
    txDb.update(schema.creationReviewFindings).set({ status, ...(note === undefined ? {} : { note: note.slice(0, 500) }), updatedAt: now }).where(eq(schema.creationReviewFindings.id, id)).run()
    return findingView(txDb.select().from(schema.creationReviewFindings).where(eq(schema.creationReviewFindings.id, id)).get()!)
  }))
}

function carryView(row: schema.CreationCarryPackRow, db: Db): CreationCarryView {
  const parsed = parseJson<CreationCarryItem[]>(row.itemsJson, [])
  const chapter = db.select({ updatedAt: schema.chapters.updatedAt, deletedAt: schema.chapters.deletedAt }).from(schema.chapters).where(eq(schema.chapters.id, row.sourceChapterId)).get()
  return {
    id: row.id, workId: row.workId, sourceChapterId: row.sourceChapterId, runId: row.runId, items: parsed,
    version: row.version, sourceChapterUpdatedAt: row.sourceChapterUpdatedAt,
    stale: chapter === undefined || chapter.deletedAt !== null || chapter.updatedAt !== row.sourceChapterUpdatedAt,
    createdAt: row.createdAt, updatedAt: row.updatedAt,
  }
}

export function getCarry(db: Db, chapterId: string): CreationCarryView | null {
  const row = db.select().from(schema.creationCarryPacks).where(eq(schema.creationCarryPacks.sourceChapterId, chapterId)).get()
  return row === undefined ? null : carryView(row, db)
}

export function saveCarry(db: Db, chapterId: string, items: CreationCarryItem[], expectedVersion: number | null, now: number): CreationCarryView {
  return asPersistence(() => db.transaction((tx) => {
    const txDb = tx as unknown as Db
    const chapter = txDb.select({ chapter: schema.chapters, workId: schema.volumes.workId, volumeDeletedAt: schema.volumes.deletedAt, workDeletedAt: schema.works.deletedAt }).from(schema.chapters).innerJoin(schema.volumes, eq(schema.volumes.id, schema.chapters.volumeId)).innerJoin(schema.works, eq(schema.works.id, schema.volumes.workId)).where(eq(schema.chapters.id, chapterId)).get()
    if (chapter === undefined || chapter.chapter.deletedAt !== null || chapter.volumeDeletedAt !== null || chapter.workDeletedAt !== null) throw notFound('章节不存在或已被删除。')
    const existing = txDb.select().from(schema.creationCarryPacks).where(eq(schema.creationCarryPacks.sourceChapterId, chapterId)).get()
    if (existing === undefined) {
      if (expectedVersion !== null) throw conflict('承接包已变化，请刷新后重试。')
      const id = randomUUID()
      txDb.insert(schema.creationCarryPacks).values({ id, workId: chapter.workId, sourceChapterId: chapterId, itemsJson: JSON.stringify(items), version: 1, sourceChapterUpdatedAt: chapter.chapter.updatedAt, createdAt: now, updatedAt: now }).run()
    } else {
      if (expectedVersion !== null && existing.version !== expectedVersion) throw conflict('承接包已变化，请刷新后重试。')
      if (expectedVersion === null) throw conflict('承接包已存在，请刷新后重试。')
      txDb.update(schema.creationCarryPacks).set({ itemsJson: JSON.stringify(items), version: existing.version + 1, sourceChapterUpdatedAt: chapter.chapter.updatedAt, updatedAt: now }).where(eq(schema.creationCarryPacks.id, existing.id)).run()
    }
    return carryView(txDb.select().from(schema.creationCarryPacks).where(eq(schema.creationCarryPacks.sourceChapterId, chapterId)).get()!, txDb)
  }))
}

function collectFinalizeLinkInfo(db: Db, workId: string, volumeId: string, chapterId: string): CreationFinalizeLinkPreview {
  const arc = db.select().from(schema.creationArcPlans).where(and(eq(schema.creationArcPlans.workId, workId), eq(schema.creationArcPlans.volumeId, volumeId))).get()
  const chapterPlan = db.select().from(schema.creationChapterPlans).where(eq(schema.creationChapterPlans.chapterId, chapterId)).get()
  const scenes = chapterPlan === undefined ? [] : db.select().from(schema.creationScenes).where(and(eq(schema.creationScenes.chapterPlanId, chapterPlan.id), isNull(schema.creationScenes.deletedAt))).all()
  const threadOrder: string[] = []
  const addThreads = (rows: CreationThreadRef[]): void => { for (const row of rows) if (!threadOrder.includes(row.threadId)) threadOrder.push(row.threadId) }
  if (arc !== undefined) addThreads(parseThreads(arc.threadsJson))
  if (chapterPlan !== undefined) addThreads(parseThreads(chapterPlan.threadsJson))
  const entityOrder: string[] = []
  for (const scene of scenes) {
    addThreads(parseThreads(scene.threadsJson))
    for (const entityId of parseStringArray(scene.entityIdsJson)) if (!entityOrder.includes(entityId)) entityOrder.push(entityId)
  }
  const entities = entityOrder.length === 0 ? new Map<string, string>() : new Map(db.select({ id: schema.settingEntities.id, name: schema.settingEntities.name }).from(schema.settingEntities).where(and(eq(schema.settingEntities.workId, workId), inArray(schema.settingEntities.id, entityOrder))).all().map((row) => [row.id, row.name]))
  const threads = threadOrder.length === 0 ? new Map<string, string>() : new Map(db.select({ id: schema.plotThreads.id, name: schema.plotThreads.name }).from(schema.plotThreads).where(and(eq(schema.plotThreads.workId, workId), inArray(schema.plotThreads.id, threadOrder))).all().map((row) => [row.id, row.name]))
  const entityIds = entityOrder.filter((id) => entities.has(id))
  const threadIds = threadOrder.filter((id) => threads.has(id))
  return { entityIds, entityNames: entityIds.map((id) => entities.get(id)!), threadIds, threadNames: threadIds.map((id) => threads.get(id)!) }
}

export function previewFinalize(db: Db, candidateId: string): CreationFinalizePreview {
  const candidate = db.select().from(schema.creationCandidates).where(eq(schema.creationCandidates.id, candidateId)).get()
  if (candidate === undefined) throw notFound('候选稿不存在。')
  if (candidate.kind !== 'chapter' || candidate.status !== 'active') throw validation('只能对尚未定稿的章节候选执行定稿。')
  const join = db.select({ chapter: schema.chapters, volume: schema.volumes }).from(schema.chapters).innerJoin(schema.volumes, eq(schema.volumes.id, schema.chapters.volumeId)).innerJoin(schema.works, eq(schema.works.id, schema.volumes.workId)).where(and(eq(schema.chapters.id, candidate.chapterId), isNull(schema.chapters.deletedAt), isNull(schema.volumes.deletedAt), isNull(schema.works.deletedAt))).get()
  if (join === undefined) throw notFound('章节不存在或已被删除。')
  const beforeText = docToPlainText(join.chapter.contentJson)
  const afterText = candidate.contentText
  const afterDoc = plainTextToPmDoc(afterText)
  const afterWordCount = countDoc(afterDoc)
  return {
    candidateId: candidate.id, candidateVersion: candidate.version, chapterId: join.chapter.id, chapterTitle: join.chapter.title,
    baseChapterHash: hashCreationText(join.chapter.contentJson), baseChapterUpdatedAt: join.chapter.updatedAt,
    candidateHash: hashCreationText(candidate.contentText), beforeText, afterText,
    beforeWordCount: join.chapter.wordCount, afterWordCount, wordDelta: afterWordCount - join.chapter.wordCount, blockers: [],
    links: collectFinalizeLinkInfo(db, join.volume.workId, join.volume.id, join.chapter.id),
  }
}

function docToPlainText(contentJson: string): string {
  try {
    const doc = JSON.parse(contentJson) as { content?: Array<{ type?: string; content?: Array<{ type?: string; text?: string }> }> }
    return (doc.content ?? []).map((node) => (node.content ?? []).map((child) => child.text ?? '').join('')).join('\n')
  } catch { return '' }
}

export function commitFinalize(db: Db, candidateId: string, expectedChapterHash: string, expectedChapterUpdatedAt: number, expectedCandidateHash: string, now: number): CreationFinalizeCommitResult {
  return asPersistence(() => db.transaction((tx) => {
    const txDb = tx as unknown as Db
    const candidate = txDb.select().from(schema.creationCandidates).where(eq(schema.creationCandidates.id, candidateId)).get()
    if (candidate === undefined) throw notFound('候选稿不存在。')
    if (candidate.kind !== 'chapter' || candidate.status !== 'active') throw conflict('候选稿已变化，不能定稿。')
    if (hashCreationText(candidate.contentText) !== expectedCandidateHash) throw conflict('候选稿已变化，请重新打开定稿预览。')
    const join = txDb.select({ chapter: schema.chapters, volume: schema.volumes }).from(schema.chapters).innerJoin(schema.volumes, eq(schema.volumes.id, schema.chapters.volumeId)).innerJoin(schema.works, eq(schema.works.id, schema.volumes.workId)).where(and(eq(schema.chapters.id, candidate.chapterId), isNull(schema.chapters.deletedAt), isNull(schema.volumes.deletedAt), isNull(schema.works.deletedAt))).get()
    if (join === undefined) throw notFound('章节不存在或已被删除。')
    const chapter = join.chapter
    if (chapter.updatedAt !== expectedChapterUpdatedAt || hashCreationText(chapter.contentJson) !== expectedChapterHash) throw conflict('正文已变化，请重新核对定稿差异。')
    const afterText = normalizeCreationText(candidate.contentText)
    const afterDoc = plainTextToPmDoc(afterText)
    const serialized = JSON.stringify(afterDoc)
    const newWordCount = countDoc(afterDoc)
    const delta = newWordCount - chapter.wordCount
    const snapshotId = randomUUID()
    txDb.insert(schema.chapterSnapshots).values({
      id: snapshotId, chapterId: chapter.id, kind: 'manual', title: chapter.title, contentJson: chapter.contentJson,
      wordCount: chapter.wordCount, note: `定稿前自动快照 · 章节共创候选 V${candidate.version}`, createdAt: now,
    }).run()
    txDb.update(schema.chapters).set({ contentJson: serialized, wordCount: newWordCount, updatedAt: now }).where(eq(schema.chapters.id, chapter.id)).run()
    txDb.update(schema.works).set({ updatedAt: now }).where(eq(schema.works.id, join.volume.workId)).run()
    if (delta !== 0) {
      const day = localDayKey(now)
      txDb.insert(schema.dailyStats).values({ day, wordsDelta: delta, updatedAt: now }).onConflictDoUpdate({
        target: schema.dailyStats.day,
        set: { wordsDelta: sql`${schema.dailyStats.wordsDelta} + ${delta}`, updatedAt: now },
      }).run()
    }
    txDb.update(schema.creationCandidates).set({ status: 'applied', appliedAt: now, updatedAt: now }).where(eq(schema.creationCandidates.id, candidateId)).run()
    markChapterSearchDirty(txDb, [chapter.id])
    const links = collectFinalizeLinkInfo(txDb, join.volume.workId, join.volume.id, chapter.id)
    for (const entityId of links.entityIds) txDb.insert(schema.settingEntityChapters).values({ entityId, chapterId: chapter.id }).onConflictDoNothing().run()
    for (const threadId of links.threadIds) txDb.insert(schema.plotThreadChapters).values({ threadId, chapterId: chapter.id }).onConflictDoNothing().run()
    return { candidateId, chapterId: chapter.id, updatedAt: now, wordCount: newWordCount, snapshotId, linkedEntityIds: links.entityIds, linkedThreadIds: links.threadIds }
  }))
}
