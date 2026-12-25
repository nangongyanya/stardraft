import { randomUUID } from 'node:crypto'
import { and, asc, desc, eq, inArray, isNull, or } from 'drizzle-orm'
import { codePointLength } from '@shared/schemas'
import type {
  CharacterRelationship,
  CreateCharacterRelationshipRequest,
  CreateSettingEntityRequest,
  CreateTimelineEventRequest,
  SettingEntityDetail,
  SettingEntitySummary,
  SettingEntityType,
  SettingLibraryChapterLookup,
  TimelineEvent,
  UpdateCharacterRelationshipRequest,
  UpdateSettingEntityRequest,
  UpdateTimelineEventRequest,
} from '@shared/types'
import * as schema from '../db/schema'
import type { CharacterRelationshipRow, SettingEntityRow, TimelineEventRow } from '../db/schema'
import type { TimelineChapterRole, TimelineNarrativeRole, TimelineTimeKind } from '@shared/types'
import { getChapterWorkId, type Db } from '../db/repositories'
import { canJoinRelationship } from '@core/setting-types'
import { asPersistence, conflict, notFound, validation } from '../errors'
import { bumpStoryRevision } from './storyRevision'

const ENTITY_TYPES: SettingEntityType[] = ['character', 'creature', 'location', 'faction', 'item', 'world_rule']
const ENTITY_TYPE_ORDER = new Map(ENTITY_TYPES.map((type, index) => [type, index]))

function ensureActiveWork(db: Db, workId: string): void {
  const work = db
    .select({ id: schema.works.id })
    .from(schema.works)
    .where(and(eq(schema.works.id, workId), isNull(schema.works.deletedAt)))
    .get()
  if (work === undefined) throw notFound('作品不存在或已被删除。')
}

function requiredTrimmed(value: string, max: number, label: string, field: string): string {
  const trimmed = value.trim()
  const length = codePointLength(trimmed)
  if (length === 0) throw validation(`请输入${label}`, { [field]: `请输入${label}` })
  if (length > max) {
    throw validation(`${label}不能超过 ${max} 个字符`, { [field]: `${label}不能超过 ${max} 个字符` })
  }
  return trimmed
}

function normalizeStringList(
  values: string[],
  options: { maxLength: number; maxCount: number; label: string; field: string },
): string[] {
  const result: string[] = []
  const seen = new Set<string>()
  for (const raw of values) {
    const trimmed = raw.trim()
    if (trimmed.length === 0) continue
    if (codePointLength(trimmed) > options.maxLength) {
      throw validation(`${options.label}不能超过 ${options.maxLength} 个字符`, {
        [options.field]: `${options.label}不能超过 ${options.maxLength} 个字符`,
      })
    }
    if (!seen.has(trimmed)) {
      seen.add(trimmed)
      result.push(trimmed)
    }
  }
  if (result.length > options.maxCount) {
    throw validation(`最多添加 ${options.maxCount} 个${options.label}`, {
      [options.field]: `最多添加 ${options.maxCount} 个${options.label}`,
    })
  }
  return result
}

function normalizeAliases(values: string[]): string[] {
  return normalizeStringList(values, { maxLength: 100, maxCount: 20, label: '别名', field: 'aliases' })
}

function normalizeTags(values: string[]): string[] {
  return normalizeStringList(values, { maxLength: 20, maxCount: 20, label: '标签', field: 'tags' })
}

function validateSummary(summary: string): void {
  if (codePointLength(summary) > 500) {
    throw validation('摘要不能超过 500 个字符', { summary: '摘要不能超过 500 个字符' })
  }
}

function validateEntityType(type: string): asserts type is SettingEntityType {
  if (!ENTITY_TYPES.includes(type as SettingEntityType)) {
    throw validation('实体类型无效。', { type: '实体类型无效。' })
  }
}

/**
 * 分类在编辑表单里可以改，但角色关系只允许挂在「人物 / 生物」上：把一个已参与关系的
 * 实体改成地点、势力等分类会留下非法关系，所以要求先删掉这些关系再改。
 */
function assertTypeChangeAllowed(
  db: Db,
  existing: SettingEntityRow,
  nextType: SettingEntityType,
): void {
  if (existing.type === nextType || canJoinRelationship(nextType)) return
  const linked = db
    .select({ id: schema.characterRelationships.id })
    .from(schema.characterRelationships)
    .where(
      or(
        eq(schema.characterRelationships.characterLowId, existing.id),
        eq(schema.characterRelationships.characterHighId, existing.id),
      ),
    )
    .all()
  if (linked.length === 0) return
  const message = `这个实体已参与 ${linked.length} 条角色关系，请先在角色关系里删除这些关系再改分类。`
  throw validation(message, { type: message })
}

function toEntitySummary(
  row: SettingEntityRow,
  aliases: string[],
  tags: string[],
): SettingEntitySummary {
  return {
    id: row.id,
    workId: row.workId,
    type: row.type as SettingEntityType,
    name: row.name,
    aliases,
    tags,
    summary: row.summary,
    avatarFile: row.avatarFile ?? null,
    updatedAt: row.updatedAt,
  }
}

function loadAliases(db: Db, ids: string[]): Map<string, string[]> {
  const result = new Map<string, string[]>()
  if (ids.length === 0) return result
  const rows = db
    .select({ entityId: schema.settingEntityAliases.entityId, alias: schema.settingEntityAliases.alias })
    .from(schema.settingEntityAliases)
    .where(inArray(schema.settingEntityAliases.entityId, ids))
    .orderBy(asc(schema.settingEntityAliases.entityId), asc(schema.settingEntityAliases.sortOrder))
    .all()
  for (const row of rows) {
    const list = result.get(row.entityId) ?? []
    list.push(row.alias)
    result.set(row.entityId, list)
  }
  return result
}

function loadTags(db: Db, ids: string[]): Map<string, string[]> {
  const result = new Map<string, string[]>()
  if (ids.length === 0) return result
  const rows = db
    .select({ entityId: schema.settingEntityTags.entityId, tag: schema.settingEntityTags.tag })
    .from(schema.settingEntityTags)
    .where(inArray(schema.settingEntityTags.entityId, ids))
    .orderBy(asc(schema.settingEntityTags.entityId), asc(schema.settingEntityTags.sortOrder))
    .all()
  for (const row of rows) {
    const list = result.get(row.entityId) ?? []
    list.push(row.tag)
    result.set(row.entityId, list)
  }
  return result
}

function activeChapterRows(db: Db) {
  return db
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
    .orderBy(
      asc(schema.volumes.sortOrder),
      asc(schema.volumes.id),
      asc(schema.chapters.sortOrder),
      asc(schema.chapters.id),
    )
    .all()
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
    throw validation('部分关联章节不存在、不属于当前作品或已在回收站。', {
      chapterIds: '部分关联章节不存在、不属于当前作品或已在回收站。',
    })
  }
  return unique
}

function linkedChapterIdsForEntity(db: Db, entityId: string): string[] {
  const rows = db
    .select({ id: schema.chapters.id })
    .from(schema.settingEntityChapters)
    .innerJoin(schema.chapters, eq(schema.chapters.id, schema.settingEntityChapters.chapterId))
    .innerJoin(schema.volumes, eq(schema.volumes.id, schema.chapters.volumeId))
    .innerJoin(schema.works, eq(schema.works.id, schema.volumes.workId))
    .where(
      and(
        eq(schema.settingEntityChapters.entityId, entityId),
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
  return rows.map((row) => row.id)
}

function findEntityRow(db: Db, entityId: string): SettingEntityRow {
  const row = db.select().from(schema.settingEntities).where(eq(schema.settingEntities.id, entityId)).get()
  if (row === undefined) throw notFound('设定实体不存在或已被删除。')
  return row
}

export function listSettingEntities(db: Db, workId: string): SettingEntitySummary[] {
  ensureActiveWork(db, workId)
  const rows = db
    .select()
    .from(schema.settingEntities)
    .where(eq(schema.settingEntities.workId, workId))
    .orderBy(desc(schema.settingEntities.updatedAt), desc(schema.settingEntities.id))
    .all()
  const ids = rows.map((row) => row.id)
  const aliases = loadAliases(db, ids)
  const tags = loadTags(db, ids)
  return rows.map((row) => toEntitySummary(row, aliases.get(row.id) ?? [], tags.get(row.id) ?? []))
}

export function getSettingEntity(db: Db, entityId: string): SettingEntityDetail {
  const row = findEntityRow(db, entityId)
  ensureActiveWork(db, row.workId)
  const aliases = loadAliases(db, [entityId]).get(entityId) ?? []
  const tags = loadTags(db, [entityId]).get(entityId) ?? []
  return {
    ...toEntitySummary(row, aliases, tags),
    details: row.details,
    chapterIds: linkedChapterIdsForEntity(db, entityId),
    createdAt: row.createdAt,
  }
}

function insertEntityChildren(
  tx: Db,
  entityId: string,
  aliases: string[],
  tags: string[],
  chapterIds: string[],
): void {
  aliases.forEach((alias, index) => {
    tx.insert(schema.settingEntityAliases).values({ entityId, alias, sortOrder: index }).run()
  })
  tags.forEach((tag, index) => {
    tx.insert(schema.settingEntityTags).values({ entityId, tag, sortOrder: index }).run()
  })
  for (const chapterId of chapterIds) {
    tx.insert(schema.settingEntityChapters).values({ entityId, chapterId }).run()
  }
}

export function createSettingEntity(
  db: Db,
  request: CreateSettingEntityRequest,
  nowMs: number,
): SettingEntityDetail {
  ensureActiveWork(db, request.workId)
  validateEntityType(request.type)
  const name = requiredTrimmed(request.name, 100, '名称', 'name')
  validateSummary(request.summary)
  const aliases = normalizeAliases(request.aliases)
  const tags = normalizeTags(request.tags)
  const chapterIds = validateChapterIds(db, request.workId, request.chapterIds)
  const id = randomUUID()
  asPersistence(() => {
    db.transaction((tx) => {
      tx.insert(schema.settingEntities)
        .values({
          id,
          workId: request.workId,
          type: request.type,
          name,
          summary: request.summary,
          details: request.details,
          createdAt: nowMs,
          updatedAt: nowMs,
        })
        .run()
      insertEntityChildren(tx, id, aliases, tags, chapterIds)
    })
  })
  return getSettingEntity(db, id)
}

export function updateSettingEntity(
  db: Db,
  request: UpdateSettingEntityRequest,
  nowMs: number,
): SettingEntityDetail {
  const existing = findEntityRow(db, request.entityId)
  ensureActiveWork(db, existing.workId)
  validateEntityType(request.type)
  assertTypeChangeAllowed(db, existing, request.type)
  const name = requiredTrimmed(request.name, 100, '名称', 'name')
  validateSummary(request.summary)
  const aliases = normalizeAliases(request.aliases)
  const tags = normalizeTags(request.tags)
  const chapterIds = validateChapterIds(db, existing.workId, request.chapterIds)
  asPersistence(() => {
    db.transaction((tx) => {
      tx.update(schema.settingEntities)
        .set({ type: request.type, name, summary: request.summary, details: request.details, updatedAt: nowMs })
        .where(eq(schema.settingEntities.id, request.entityId))
        .run()
      tx.delete(schema.settingEntityAliases)
        .where(eq(schema.settingEntityAliases.entityId, request.entityId))
        .run()
      tx.delete(schema.settingEntityTags)
        .where(eq(schema.settingEntityTags.entityId, request.entityId))
        .run()
      tx.delete(schema.settingEntityChapters)
        .where(eq(schema.settingEntityChapters.entityId, request.entityId))
        .run()
      insertEntityChildren(tx, request.entityId, aliases, tags, chapterIds)
    })
  })
  return getSettingEntity(db, request.entityId)
}

export function deleteSettingEntity(db: Db, entityId: string): void {
  const existing = findEntityRow(db, entityId)
  ensureActiveWork(db, existing.workId)
  asPersistence(() => {
    db.transaction((tx) => {
      tx.delete(schema.settingEntities).where(eq(schema.settingEntities.id, entityId)).run()
      bumpStoryRevision(tx as unknown as Db, existing.workId, Date.now())
    })
  })
}

interface RelationshipWithNamesRow {
  id: string
  workId: string
  characterLowId: string
  characterHighId: string
  name: string
  description: string
  createdAt: number
  updatedAt: number
}

function hydrateRelationships(db: Db, rows: RelationshipWithNamesRow[]): CharacterRelationship[] {
  if (rows.length === 0) return []
  const ids = Array.from(new Set(rows.flatMap((row) => [row.characterLowId, row.characterHighId])))
  const entities = db
    .select({ id: schema.settingEntities.id, name: schema.settingEntities.name })
    .from(schema.settingEntities)
    .where(inArray(schema.settingEntities.id, ids))
    .all()
  const names = new Map(entities.map((entity) => [entity.id, entity.name]))
  return rows.map((row) => ({
    id: row.id,
    workId: row.workId,
    characterAId: row.characterLowId,
    characterBId: row.characterHighId,
    characterAName: names.get(row.characterLowId) ?? '',
    characterBName: names.get(row.characterHighId) ?? '',
    name: row.name,
    description: row.description,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }))
}

function findRelationshipRow(db: Db, relationshipId: string): CharacterRelationshipRow {
  const row = db
    .select()
    .from(schema.characterRelationships)
    .where(eq(schema.characterRelationships.id, relationshipId))
    .get()
  if (row === undefined) throw notFound('角色关系不存在或已被删除。')
  return row
}

function getRelationshipById(db: Db, relationshipId: string): CharacterRelationship {
  const row = findRelationshipRow(db, relationshipId)
  ensureActiveWork(db, row.workId)
  const hydrated = hydrateRelationships(db, [row])
  const result = hydrated[0]
  if (result === undefined) throw notFound('角色关系不存在或已被删除。')
  return result
}

function validateCharacterPair(
  db: Db,
  workId: string,
  characterAId: string,
  characterBId: string,
): [string, string] {
  if (characterAId === characterBId) {
    throw validation('请选择两个不同的角色实体。', { characterBId: '请选择两个不同的角色实体。' })
  }
  const rows = db
    .select({ id: schema.settingEntities.id, workId: schema.settingEntities.workId, type: schema.settingEntities.type })
    .from(schema.settingEntities)
    .where(inArray(schema.settingEntities.id, [characterAId, characterBId]))
    .all()
  if (
    rows.length !== 2 ||
    rows.some((row) => row.workId !== workId || !canJoinRelationship(row.type as SettingEntityType))
  ) {
    throw validation('角色关系的两端都必须是当前作品中的人物或生物实体。', {
      characterBId: '角色关系的两端都必须是当前作品中的人物或生物实体。',
    })
  }
  return characterAId < characterBId ? [characterAId, characterBId] : [characterBId, characterAId]
}

function ensureRelationshipNotDuplicate(
  db: Db,
  workId: string,
  lowId: string,
  highId: string,
  name: string,
  excludeId?: string,
): void {
  const duplicate = db
    .select({ id: schema.characterRelationships.id })
    .from(schema.characterRelationships)
    .where(
      and(
        eq(schema.characterRelationships.workId, workId),
        eq(schema.characterRelationships.characterLowId, lowId),
        eq(schema.characterRelationships.characterHighId, highId),
        eq(schema.characterRelationships.name, name),
      ),
    )
    .get()
  if (duplicate !== undefined && duplicate.id !== excludeId) {
    const message = `这两个人物之间已有同名关系「${name}」`
    throw validation(message, { name: message })
  }
}

export function listCharacterRelationships(db: Db, workId: string): CharacterRelationship[] {
  ensureActiveWork(db, workId)
  const rows = db
    .select()
    .from(schema.characterRelationships)
    .where(eq(schema.characterRelationships.workId, workId))
    .orderBy(desc(schema.characterRelationships.updatedAt), desc(schema.characterRelationships.id))
    .all()
  return hydrateRelationships(db, rows)
}

export function createCharacterRelationship(
  db: Db,
  request: CreateCharacterRelationshipRequest,
  nowMs: number,
): CharacterRelationship {
  ensureActiveWork(db, request.workId)
  const name = requiredTrimmed(request.name, 100, '关系名称', 'name')
  const [lowId, highId] = validateCharacterPair(db, request.workId, request.characterAId, request.characterBId)
  ensureRelationshipNotDuplicate(db, request.workId, lowId, highId, name)
  const id = randomUUID()
  asPersistence(() => {
    db.transaction((tx) => {
      tx.insert(schema.characterRelationships)
        .values({
          id,
          workId: request.workId,
          characterLowId: lowId,
          characterHighId: highId,
          name,
          description: request.description,
          createdAt: nowMs,
          updatedAt: nowMs,
        })
        .run()
    })
  })
  return getRelationshipById(db, id)
}

export function updateCharacterRelationship(
  db: Db,
  request: UpdateCharacterRelationshipRequest,
  nowMs: number,
): CharacterRelationship {
  const existing = findRelationshipRow(db, request.relationshipId)
  ensureActiveWork(db, existing.workId)
  const name = requiredTrimmed(request.name, 100, '关系名称', 'name')
  const [lowId, highId] = validateCharacterPair(db, existing.workId, request.characterAId, request.characterBId)
  ensureRelationshipNotDuplicate(db, existing.workId, lowId, highId, name, request.relationshipId)
  asPersistence(() => {
    db.transaction((tx) => {
      tx.update(schema.characterRelationships)
        .set({
          characterLowId: lowId,
          characterHighId: highId,
          name,
          description: request.description,
          updatedAt: nowMs,
        })
        .where(eq(schema.characterRelationships.id, request.relationshipId))
        .run()
    })
  })
  return getRelationshipById(db, request.relationshipId)
}

export function deleteCharacterRelationship(db: Db, relationshipId: string): void {
  const existing = findRelationshipRow(db, relationshipId)
  ensureActiveWork(db, existing.workId)
  asPersistence(() => {
    db.transaction((tx) => {
      tx.delete(schema.characterRelationships)
        .where(eq(schema.characterRelationships.id, relationshipId))
        .run()
    })
  })
}

function loadEventChapterRoles(db: Db, eventIds: string[]): Map<string, TimelineChapterRole[]> {
  const result = new Map<string, TimelineChapterRole[]>()
  if (eventIds.length === 0) return result
  const rows = db
    .select({
      eventId: schema.timelineEventChapters.eventId,
      id: schema.chapters.id,
      narrativeRole: schema.timelineEventChapters.narrativeRole,
    })
    .from(schema.timelineEventChapters)
    .innerJoin(schema.chapters, eq(schema.chapters.id, schema.timelineEventChapters.chapterId))
    .innerJoin(schema.volumes, eq(schema.volumes.id, schema.chapters.volumeId))
    .innerJoin(schema.works, eq(schema.works.id, schema.volumes.workId))
    .where(
      and(
        inArray(schema.timelineEventChapters.eventId, eventIds),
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
  for (const row of rows) {
    const list = result.get(row.eventId) ?? []
    list.push({ chapterId: row.id, narrativeRole: row.narrativeRole as TimelineNarrativeRole })
    result.set(row.eventId, list)
  }
  return result
}

function toTimelineEvent(row: TimelineEventRow, chapterRoles: TimelineChapterRole[]): TimelineEvent {
  return {
    id: row.id,
    workId: row.workId,
    title: row.title,
    timeLabel: row.timeLabel,
    timeKind: row.timeKind as TimelineTimeKind,
    description: row.description,
    chapterIds: chapterRoles.map((role) => role.chapterId),
    chapterRoles,
    sortOrder: row.sortOrder,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

export function listTimelineEvents(db: Db, workId: string): TimelineEvent[] {
  ensureActiveWork(db, workId)
  const rows = db
    .select()
    .from(schema.timelineEvents)
    .where(eq(schema.timelineEvents.workId, workId))
    .orderBy(asc(schema.timelineEvents.sortOrder), asc(schema.timelineEvents.id))
    .all()
  const links = loadEventChapterRoles(db, rows.map((row) => row.id))
  return rows.map((row) => toTimelineEvent(row, links.get(row.id) ?? []))
}

function findTimelineRow(db: Db, eventId: string): TimelineEventRow {
  const row = db.select().from(schema.timelineEvents).where(eq(schema.timelineEvents.id, eventId)).get()
  if (row === undefined) throw notFound('时间线事件不存在或已被删除。')
  return row
}

function getTimelineEventById(db: Db, eventId: string): TimelineEvent {
  const row = findTimelineRow(db, eventId)
  ensureActiveWork(db, row.workId)
  return toTimelineEvent(row, loadEventChapterRoles(db, [eventId]).get(eventId) ?? [])
}

function validateTimelineFields(titleInput: string, timeLabelInput: string): { title: string; timeLabel: string } {
  const title = requiredTrimmed(titleInput, 100, '事件标题', 'title')
  const timeLabel = timeLabelInput.trim()
  if (codePointLength(timeLabel) > 50) {
    throw validation('时间标签不能超过 50 个字符', { timeLabel: '时间标签不能超过 50 个字符' })
  }
  return { title, timeLabel }
}

const TIMELINE_TIME_KINDS: readonly TimelineTimeKind[] = ['ordered', 'relative', 'unknown']
const TIMELINE_NARRATIVE_ROLES: readonly TimelineNarrativeRole[] = ['present', 'flashback', 'mentioned']

function resolveTimelineMeta(
  chapterIds: string[],
  requested: { timeKind?: TimelineTimeKind; chapterRoles?: TimelineChapterRole[] },
  fallback?: { timeKind: TimelineTimeKind; chapterRoles: TimelineChapterRole[] },
): { timeKind: TimelineTimeKind; chapterRoles: TimelineChapterRole[] } {
  const timeKind = requested.timeKind ?? fallback?.timeKind ?? 'unknown'
  if (!TIMELINE_TIME_KINDS.includes(timeKind)) throw validation('故事时间类型无效。')
  const roleByChapter = new Map<string, TimelineNarrativeRole>()
  if (requested.chapterRoles !== undefined) {
    for (const item of requested.chapterRoles) {
      if (!chapterIds.includes(item.chapterId)) throw validation('章节叙述角色包含未关联到本事件的章节。')
      if (roleByChapter.has(item.chapterId)) throw validation('章节叙述角色不能重复。')
      if (!TIMELINE_NARRATIVE_ROLES.includes(item.narrativeRole)) throw validation('章节叙述角色无效。')
      roleByChapter.set(item.chapterId, item.narrativeRole)
    }
  } else {
    for (const item of fallback?.chapterRoles ?? []) {
      if (chapterIds.includes(item.chapterId)) roleByChapter.set(item.chapterId, item.narrativeRole)
    }
  }
  return {
    timeKind,
    chapterRoles: chapterIds.map((chapterId) => ({ chapterId, narrativeRole: roleByChapter.get(chapterId) ?? 'present' })),
  }
}

export function createTimelineEvent(
  db: Db,
  request: CreateTimelineEventRequest,
  nowMs: number,
): TimelineEvent {
  ensureActiveWork(db, request.workId)
  const { title, timeLabel } = validateTimelineFields(request.title, request.timeLabel)
  const chapterIds = validateChapterIds(db, request.workId, request.chapterIds)
  const meta = resolveTimelineMeta(chapterIds, request)
  const id = randomUUID()
  asPersistence(() => {
    db.transaction((tx) => {
      const maxRow = tx
        .select({ sortOrder: schema.timelineEvents.sortOrder })
        .from(schema.timelineEvents)
        .where(eq(schema.timelineEvents.workId, request.workId))
        .orderBy(desc(schema.timelineEvents.sortOrder))
        .get()
      const sortOrder = (maxRow?.sortOrder ?? -1) + 1
      tx.insert(schema.timelineEvents)
        .values({
          id,
          workId: request.workId,
          title,
          timeLabel,
          timeKind: meta.timeKind,
          description: request.description,
          sortOrder,
          createdAt: nowMs,
          updatedAt: nowMs,
        })
        .run()
      for (const role of meta.chapterRoles) {
        tx.insert(schema.timelineEventChapters).values({ eventId: id, chapterId: role.chapterId, narrativeRole: role.narrativeRole }).run()
      }
      bumpStoryRevision(tx as unknown as Db, request.workId, nowMs)
    })
  })
  return getTimelineEventById(db, id)
}

export function updateTimelineEvent(
  db: Db,
  request: UpdateTimelineEventRequest,
  nowMs: number,
): TimelineEvent {
  const existing = findTimelineRow(db, request.eventId)
  ensureActiveWork(db, existing.workId)
  const { title, timeLabel } = validateTimelineFields(request.title, request.timeLabel)
  const chapterIds = validateChapterIds(db, existing.workId, request.chapterIds)
  const existingRoles = loadEventChapterRoles(db, [request.eventId]).get(request.eventId) ?? []
  const meta = resolveTimelineMeta(chapterIds, request, {
    timeKind: existing.timeKind as TimelineTimeKind,
    chapterRoles: existingRoles,
  })
  asPersistence(() => {
    db.transaction((tx) => {
      tx.update(schema.timelineEvents)
        .set({ title, timeLabel, timeKind: meta.timeKind, description: request.description, updatedAt: nowMs })
        .where(eq(schema.timelineEvents.id, request.eventId))
        .run()
      tx.delete(schema.timelineEventChapters)
        .where(eq(schema.timelineEventChapters.eventId, request.eventId))
        .run()
      for (const role of meta.chapterRoles) {
        tx.insert(schema.timelineEventChapters).values({ eventId: request.eventId, chapterId: role.chapterId, narrativeRole: role.narrativeRole }).run()
      }
      bumpStoryRevision(tx as unknown as Db, existing.workId, nowMs)
    })
  })
  return getTimelineEventById(db, request.eventId)
}

export function deleteTimelineEvent(db: Db, eventId: string): void {
  const existing = findTimelineRow(db, eventId)
  ensureActiveWork(db, existing.workId)
  asPersistence(() => {
    db.transaction((tx) => {
      tx.delete(schema.timelineEvents).where(eq(schema.timelineEvents.id, eventId)).run()
      bumpStoryRevision(tx as unknown as Db, existing.workId, Date.now())
    })
  })
}

export function reorderTimelineEvents(
  db: Db,
  workId: string,
  orderedEventIds: string[],
  _nowMs: number,
): TimelineEvent[] {
  ensureActiveWork(db, workId)
  const current = db
    .select({ id: schema.timelineEvents.id })
    .from(schema.timelineEvents)
    .where(eq(schema.timelineEvents.workId, workId))
    .orderBy(asc(schema.timelineEvents.sortOrder), asc(schema.timelineEvents.id))
    .all()
    .map((row) => row.id)
  const requested = new Set(orderedEventIds)
  if (
    orderedEventIds.length !== current.length ||
    requested.size !== orderedEventIds.length ||
    current.some((id) => !requested.has(id))
  ) {
    throw conflict('时间线顺序数据已过期，请刷新后重试。')
  }
  asPersistence(() => {
    db.transaction((tx) => {
      orderedEventIds.forEach((id, index) => {
        tx.update(schema.timelineEvents)
          .set({ sortOrder: index })
          .where(eq(schema.timelineEvents.id, id))
          .run()
      })
      bumpStoryRevision(tx as unknown as Db, workId, _nowMs)
    })
  })
  return listTimelineEvents(db, workId)
}

/**
 * 章节速查里的「单条关联」：把某个设定实体挂到本章 / 从本章摘掉。
 *
 * 只碰 `setting_entity_chapters` 一张表，不动实体字段，也不推 `updatedAt` ——
 * 关联是附属信息，改它不该让设定列表的排序跳动。
 */
export function setEntityChapterLink(
  db: Db,
  request: { entityId: string; chapterId: string; linked: boolean },
): SettingEntityDetail {
  const existing = findEntityRow(db, request.entityId)
  ensureActiveWork(db, existing.workId)
  validateChapterIds(db, existing.workId, [request.chapterId])
  asPersistence(() => {
    db.transaction((tx) => {
      tx.delete(schema.settingEntityChapters)
        .where(
          and(
            eq(schema.settingEntityChapters.entityId, request.entityId),
            eq(schema.settingEntityChapters.chapterId, request.chapterId),
          ),
        )
        .run()
      if (request.linked) {
        tx.insert(schema.settingEntityChapters)
          .values({ entityId: request.entityId, chapterId: request.chapterId })
          .run()
      }
    })
  })
  return getSettingEntity(db, request.entityId)
}

/**
 * 时间线事件的单条关联。新插入的章节默认叙述角色是「现在」，已有角色在重挂时保留；
 * `timeKind` 不动（它属于事件本身，不属于某一章的关联）。
 */
export function setTimelineChapterLink(
  db: Db,
  request: { eventId: string; chapterId: string; linked: boolean },
  nowMs: number,
): TimelineEvent {
  const existing = findTimelineRow(db, request.eventId)
  ensureActiveWork(db, existing.workId)
  validateChapterIds(db, existing.workId, [request.chapterId])
  const previousRole = (loadEventChapterRoles(db, [request.eventId]).get(request.eventId) ?? []).find(
    (role) => role.chapterId === request.chapterId,
  )?.narrativeRole
  asPersistence(() => {
    db.transaction((tx) => {
      tx.delete(schema.timelineEventChapters)
        .where(
          and(
            eq(schema.timelineEventChapters.eventId, request.eventId),
            eq(schema.timelineEventChapters.chapterId, request.chapterId),
          ),
        )
        .run()
      if (request.linked) {
        tx.insert(schema.timelineEventChapters)
          .values({
            eventId: request.eventId,
            chapterId: request.chapterId,
            narrativeRole: previousRole ?? 'present',
          })
          .run()
      }
      tx.update(schema.timelineEvents)
        .set({ updatedAt: nowMs })
        .where(eq(schema.timelineEvents.id, request.eventId))
        .run()
      bumpStoryRevision(tx as unknown as Db, existing.workId, nowMs)
    })
  })
  return getTimelineEventById(db, request.eventId)
}

export function listSettingLibraryForChapter(
  db: Db,
  chapterId: string,
): SettingLibraryChapterLookup {
  const workId = getChapterWorkId(db, chapterId)
  if (workId === null) throw notFound('章节不存在或已被删除。')
  const linkedEntityIds = db
    .select({ entityId: schema.settingEntityChapters.entityId })
    .from(schema.settingEntityChapters)
    .where(eq(schema.settingEntityChapters.chapterId, chapterId))
    .all()
  const linkedSet = new Set(linkedEntityIds.map((row) => row.entityId))
  const entities = listSettingEntities(db, workId)
    .filter((entity) => linkedSet.has(entity.id))
    .sort((left, right) => {
      const byType = (ENTITY_TYPE_ORDER.get(left.type) ?? 99) - (ENTITY_TYPE_ORDER.get(right.type) ?? 99)
      if (byType !== 0) return byType
      return left.name.localeCompare(right.name, 'zh-CN')
    })
  const timelineEvents = listTimelineEvents(db, workId).filter((event) => event.chapterIds.includes(chapterId))
  return { entities, timelineEvents }
}

export { activeChapterRows }
