import { randomUUID } from 'node:crypto'
import { createHash } from 'node:crypto'
import { readFile, stat } from 'node:fs/promises'
import { asc, eq } from 'drizzle-orm'
import type { PmDoc, WorkPackagePreview, WorkSummary } from '@shared/types'
import { pmDocSchema } from '@shared/schemas'
import { sanitizeWindowsFilename } from '@core/filename'
import { countDoc } from '@core/word-count'
import { buildReadableWorkPackage } from '@core/readable-package'
import {
  WORK_PACKAGE_EXTENSION,
  WORK_PACKAGE_MAX_BYTES,
  WorkPackageError,
  buildWorkPackage,
  parseWorkPackage,
  type ParsedWorkPackage,
  type WorkPackagePayload,
  type WorkPackageV1Payload,
  type WorkPackageV2Payload,
  type WorkPackageV3Payload,
  type WorkPackageV4Payload,
  type WorkPackageV5Payload,
  type WorkPackageV6Payload,
} from '@core/work-package'
import * as schema from '../db/schema'
import { getChapterRow, getWorkSummary, getWorkTree, type Db } from '../db/repositories'
import { AppError, asPersistence, notFound } from '../errors'
import { getPlotThread, listPlotThreads } from './plotThreads'
import { markWorkSearchDirty } from './search'
import { plainTextFromPm, normalizeStoryText, findStoryQuote } from '@core/story-evidence'
import { listStoryEntries, listStorySummaries, listStoryVoiceProfiles, storySummarySourceHash } from './story'
import { bumpStoryRevision } from './storyRevision'
import {
  getSettingEntity,
  listCharacterRelationships,
  listSettingEntities,
  listTimelineEvents,
} from './settingLibrary'
import { readWorkAvatarEntries, writeAvatarEntries } from './avatars'

const workPackageBatches = new Map<string, { parsed: ParsedWorkPackage; createdAt: number }>()
const sha256Hex = (value: string): string => createHash('sha256').update(value, 'utf8').digest('hex')

function readStoredDoc(contentJson: string, title: string): PmDoc {
  let parsed: unknown
  try {
    parsed = JSON.parse(contentJson) as unknown
  } catch {
    throw new AppError('PERSISTENCE_FAILED', `章节《${title}》内容损坏，无法导出。`)
  }
  const result = pmDocSchema.safeParse(parsed)
  if (!result.success) throw new AppError('PERSISTENCE_FAILED', `章节《${title}》内容损坏，无法导出。`)
  return result.data
}

export function collectWorkPackageForExport(
  db: Db,
  workId: string,
  avatarsDir: string | null = null,
): { payload: WorkPackageV6Payload; title: string } {
  const tree = getWorkTree(db, workId)
  if (tree === null) throw notFound('作品不存在或已被删除。')
  const volumeIds = new Set(tree.volumes.map((volume) => volume.id))
  const chapterIds = new Set(tree.volumes.flatMap((volume) => volume.chapters.map((chapter) => chapter.id)))
  const threads = listPlotThreads(db, { workId }).map((thread) => getPlotThread(db, thread.id))
  const threadIds = new Set(threads.map((thread) => thread.id))
  const settingEntities = listSettingEntities(db, workId).map((entity) => getSettingEntity(db, entity.id))
  const relationships = listCharacterRelationships(db, workId)
  const timelineEvents = listTimelineEvents(db, workId)
  const entityIds = new Set(settingEntities.map((entity) => entity.id))
  const chapterKey = (id: string | null): string | null => (id !== null && chapterIds.has(id) ? id : null)
  const entryViews = listStoryEntries(db, workId, true)
  const summaries = listStorySummaries(db, workId).filter((summary) =>
    summary.status !== 'superseded' &&
    (summary.targetKind === 'chapter' ? chapterIds.has(summary.targetId) : volumeIds.has(summary.targetId)))
  const voices = listStoryVoiceProfiles(db, workId)
  const arcPlanRows = db.select().from(schema.creationArcPlans).where(eq(schema.creationArcPlans.workId, workId)).all()
  const chapterPlanRows = db.select().from(schema.creationChapterPlans).where(eq(schema.creationChapterPlans.workId, workId)).all()
  const sceneRows = db.select().from(schema.creationScenes).where(eq(schema.creationScenes.workId, workId)).all()
  const packageThreads = (value: string) => (JSON.parse(value) as Array<{ threadId: string; intent: 'advance' | 'resolve'; note?: string }>).filter((item) => threadIds.has(item.threadId)).map((item) => ({ threadKey: item.threadId, intent: item.intent, ...(item.note ? { note: item.note } : {}) }))
  const payload: WorkPackageV6Payload = {
    title: tree.work.title,
    genre: tree.work.genre,
    synopsis: tree.work.synopsis,
    targetWords: tree.work.targetWords,
    workOutline: tree.workOutline,
    volumes: tree.volumes.map((volume) => ({
      key: volume.id,
      title: volume.title,
      chapters: volume.chapters.map((chapter) => {
        const row = getChapterRow(db, chapter.id)
        if (row === null) throw new AppError('PERSISTENCE_FAILED', `章节《${chapter.title}》无法读取。`)
        return {
          key: row.id,
          title: row.title,
          content: readStoredDoc(row.contentJson, row.title),
          status: row.status as WorkPackagePayload['volumes'][number]['chapters'][number]['status'],
          outline: row.outline,
        }
      }),
    })),
    plotThreads: threads.map((thread) => ({
      key: thread.id,
      name: thread.name,
      type: thread.type,
      status: thread.status,
      notes: thread.notes,
      chapterKeys: thread.chapterIds,
      commitment: (() => {
        const extension = db.select().from(schema.storyCommitments).where(eq(schema.storyCommitments.threadId, thread.id)).get()
        if (extension === undefined) return null
        const evidenceRows = db.select().from(schema.storyCommitmentEvidence).where(eq(schema.storyCommitmentEvidence.threadId, thread.id)).orderBy(asc(schema.storyCommitmentEvidence.createdAt)).all()
        return {
          trackingState: extension.trackingState as 'tracking' | 'resolved' | 'abandoned',
          expectedFromChapterKey: chapterKey(extension.expectedFromChapterId),
          expectedToChapterKey: chapterKey(extension.expectedToChapterId),
          lastProgressChapterKey: chapterKey(extension.lastProgressChapterId),
          resolvedChapterKey: chapterKey(extension.resolvedChapterId),
          reason: extension.reason,
          updatedAt: extension.updatedAt,
          evidence: evidenceRows.map((row) => ({
            chapterKey: chapterKey(row.chapterId),
            chapterTitle: row.chapterTitleSnapshot,
            quoteText: row.quoteText,
            kind: row.kind as 'progress' | 'resolved',
            createdAt: row.createdAt,
          })),
        }
      })(),
    })),
    settingEntities: settingEntities.map((entity) => ({
      key: entity.id,
      type: entity.type,
      name: entity.name,
      aliases: entity.aliases,
      tags: entity.tags,
      summary: entity.summary,
      details: entity.details,
      chapterKeys: entity.chapterIds,
    })),
    characterRelationships: relationships.map((relationship) => ({
      characterAKey: relationship.characterAId,
      characterBKey: relationship.characterBId,
      name: relationship.name,
      description: relationship.description,
    })),
    timelineEvents: timelineEvents.map((event) => ({
      key: event.id,
      title: event.title,
      timeLabel: event.timeLabel,
      description: event.description,
      timeKind: event.timeKind,
      links: event.chapterRoles.filter((role) => chapterIds.has(role.chapterId)).map((role) => ({ chapterKey: role.chapterId, narrativeRole: role.narrativeRole })),
    })),
    storyEntries: entryViews.map((entry) => ({
      key: entry.id,
      kind: entry.kind,
      subjectEntityKey: entry.subjectEntityId !== null && entityIds.has(entry.subjectEntityId) ? entry.subjectEntityId : null,
      predicateKey: entry.predicateKey,
      valueText: entry.valueText,
      payload: entry.payload,
      statement: entry.statement,
      scopeFromChapterKey: chapterKey(entry.scopeFromChapterId),
      scopeToChapterKey: chapterKey(entry.scopeToChapterId),
      storyTimeText: entry.storyTimeText,
      status: entry.status,
      origin: entry.origin,
      notes: entry.notes,
      version: entry.version,
      createdAt: entry.createdAt,
      updatedAt: entry.updatedAt,
      confirmedAt: entry.status === 'void' ? null : entry.createdAt,
      lockedAt: entry.status === 'locked' ? entry.updatedAt : null,
      voidedAt: entry.status === 'void' ? entry.updatedAt : null,
      evidence: entry.evidence.map((evidence) => ({
        chapterKey: chapterKey(evidence.chapterId === '' ? null : evidence.chapterId),
        chapterTitle: evidence.chapterTitle,
        quoteText: evidence.quoteText,
        createdAt: entry.createdAt,
      })),
    })),
    storySummaries: summaries.map((summary) => ({
      key: summary.id,
      targetKind: summary.targetKind,
      targetKey: summary.targetId,
      targetTitleSnapshot: summary.targetTitle,
      content: summary.content,
      status: summary.status,
      origin: summary.origin,
      providerName: summary.providerName,
      model: summary.model,
      sourceHash: summary.sourceHash ?? '',
      stale: summary.stale,
      generatedAt: null,
      confirmedAt: summary.status === 'confirmed' ? summary.updatedAt : null,
      createdAt: summary.updatedAt,
      updatedAt: summary.updatedAt,
      version: summary.version,
    })),
    storyVoiceProfiles: voices.map((profile) => ({
      key: profile.id,
      scope: profile.scope,
      entityKey: profile.entityId !== null && entityIds.has(profile.entityId) ? profile.entityId : null,
      name: profile.name,
      pov: profile.pov,
      tense: profile.tense,
      styleNotes: profile.styleNotes,
      forbiddenPhrases: profile.forbiddenPhrases,
      createdAt: profile.updatedAt,
      updatedAt: profile.updatedAt,
      version: profile.version,
      samples: profile.samples.map((sample) => ({
        chapterKey: chapterKey(sample.chapterId),
        chapterTitle: sample.chapterTitle,
        quoteText: sample.quoteText,
        note: sample.note,
        createdAt: profile.updatedAt,
      })),
    })),
    creationPlans: {
      arcPlans: arcPlanRows.filter((plan) => volumeIds.has(plan.volumeId)).map((plan) => ({
        volumeKey: plan.volumeId, goal: plan.goal, conflict: plan.conflict, turns: JSON.parse(plan.turnsJson) as string[],
        threads: packageThreads(plan.threadsJson), taboos: JSON.parse(plan.taboosJson) as string[], status: plan.status as 'draft' | 'locked',
        version: plan.version, createdAt: plan.createdAt, updatedAt: plan.updatedAt, lockedAt: plan.lockedAt,
      })),
      chapterPlans: chapterPlanRows.filter((plan) => chapterIds.has(plan.chapterId)).map((plan) => ({
        chapterKey: plan.chapterId, goal: plan.goal, pov: plan.pov, timeLabel: plan.timeLabel, place: plan.place, entryState: plan.entryState,
        targetWords: plan.targetWords, mustHappen: JSON.parse(plan.mustHappenJson) as string[], mustNotHappen: JSON.parse(plan.mustNotHappenJson) as string[],
        threads: packageThreads(plan.threadsJson), endHook: plan.endHook, status: plan.status as 'draft' | 'locked', version: plan.version,
        createdAt: plan.createdAt, updatedAt: plan.updatedAt, lockedAt: plan.lockedAt,
        scenes: sceneRows.filter((scene) => scene.chapterPlanId === plan.id && scene.deletedAt === null).sort((a, b) => a.sortOrder - b.sortOrder).map((scene) => ({
          title: scene.title, goal: scene.goal, obstacle: scene.obstacle, turn: scene.turn, result: scene.result, targetWords: scene.targetWords,
          entityKeys: (JSON.parse(scene.entityIdsJson) as string[]).filter((id) => entityIds.has(id)), threads: packageThreads(scene.threadsJson),
          sortOrder: scene.sortOrder, createdAt: scene.createdAt, updatedAt: scene.updatedAt,
        })),
      })),
    },
    avatars: avatarsDir === null ? [] : readWorkAvatarEntries(db, avatarsDir, workId),
  }
  return { payload, title: tree.work.title }
}

export function buildWorkPackageForExport(
  db: Db,
  workId: string,
  nowMs: number,
  appVersion: string,
  avatarsDir: string | null = null,
): { data: Uint8Array; defaultFileName: string } {
  const { payload, title } = collectWorkPackageForExport(db, workId, avatarsDir)
  return {
    data: buildWorkPackage(payload, nowMs, appVersion),
    defaultFileName: `${sanitizeWindowsFilename(title)}${WORK_PACKAGE_EXTENSION}`,
  }
}

/** 可读包：同一份作品数据摊成 Markdown 再压 zip，供作者直接打开阅读。 */
export function buildReadablePackageForExport(
  db: Db,
  workId: string,
  nowMs: number,
  appVersion: string,
  avatarsDir: string | null = null,
): { data: Uint8Array; defaultFileName: string } {
  const { payload } = collectWorkPackageForExport(db, workId, avatarsDir)
  const readable = buildReadableWorkPackage(payload, { exportedAt: nowMs, appVersion })
  return { data: readable.data, defaultFileName: readable.defaultFileName }
}

function previewOf(
  payload:
    | WorkPackageV1Payload
    | WorkPackageV2Payload
    | WorkPackageV3Payload
    | WorkPackageV4Payload
    | WorkPackageV5Payload
    | WorkPackageV6Payload,
): WorkPackagePreview {
  let chapterCount = 0
  let wordCount = 0
  for (const volume of payload.volumes) {
    for (const chapter of volume.chapters) {
      chapterCount += 1
      wordCount += countDoc(chapter.content)
    }
  }
  return {
    title: payload.title,
    genre: payload.genre,
    synopsis: payload.synopsis,
    targetWords: payload.targetWords,
    volumeCount: payload.volumes.length,
    chapterCount,
    wordCount,
  }
}

function parseOrThrow(bytes: Uint8Array): ParsedWorkPackage {
  try {
    return parseWorkPackage(bytes)
  } catch (error) {
    if (error instanceof WorkPackageError) throw new AppError('VALIDATION_FAILED', error.message)
    throw error
  }
}

export async function createWorkPackageBatchFromFile(
  path: string,
  nowMs: number,
): Promise<{ batchId: string; preview: WorkPackagePreview }> {
  let bytes: Uint8Array
  try {
    const info = await stat(path)
    if (info.size > WORK_PACKAGE_MAX_BYTES) {
      throw new AppError('VALIDATION_FAILED', '无法读取作品包：文件过大。')
    }
    bytes = await readFile(path)
  } catch (error) {
    if (error instanceof AppError) throw error
    throw new AppError('IO_FAILED', '无法读取作品包文件，请检查文件是否存在。', { cause: error })
  }
  const parsed = parseOrThrow(bytes)
  const batchId = randomUUID()
  workPackageBatches.set(batchId, { parsed, createdAt: nowMs })
  return { batchId, preview: previewOf(parsed.payload) }
}

export function clearWorkPackageBatches(): void {
  workPackageBatches.clear()
}

export function cancelWorkPackageBatch(batchId: string): void {
  workPackageBatches.delete(batchId)
}

export function commitWorkPackageImport(
  db: Db,
  batchId: string,
  nowMs: number,
  avatarsDir: string | null = null,
): WorkSummary {
  const batch = workPackageBatches.get(batchId)
  if (batch === undefined) throw notFound('导入预览已失效，请重新选择作品包。')
  const { parsed } = batch
  const { payload } = parsed
  const isV2Plus = parsed.version >= 2
  const v2Payload = isV2Plus ? (payload as WorkPackageV2Payload | WorkPackageV3Payload | WorkPackageV4Payload) : null
  const v4Payload: WorkPackageV4Payload | null = parsed.version >= 4 ? (payload as WorkPackageV4Payload) : null
  const v5Payload: WorkPackageV5Payload | null = parsed.version >= 5 ? (payload as WorkPackageV5Payload) : null
  const v6Payload: WorkPackageV6Payload | null = parsed.version === 6 ? (payload as WorkPackageV6Payload) : null
  const workId = randomUUID()
  const chapterIdByKey = new Map<string, string>()
  const volumeIdByKey = new Map<string, string>()
  const threadIdByKey = new Map<string, string>()
  const chapterTextByKey = new Map<string, string>()
  const entityIdByKey = new Map<string, string>()

  asPersistence(() =>
    db.transaction((tx) => {
      tx.insert(schema.works)
        .values({
          id: workId,
          title: payload.title,
          genre: payload.genre,
          synopsis: payload.synopsis,
          targetWords: payload.targetWords,
          outline: v2Payload?.workOutline ?? '',
          createdAt: nowMs,
          updatedAt: nowMs,
        })
        .run()
      let firstChapterId: string | null = null
      for (let volumeIndex = 0; volumeIndex < payload.volumes.length; volumeIndex += 1) {
        const volume = payload.volumes[volumeIndex]!
        const volumeId = randomUUID()
        if (v4Payload !== null) volumeIdByKey.set((volume as WorkPackageV4Payload['volumes'][number]).key, volumeId)
        tx.insert(schema.volumes)
          .values({
            id: volumeId,
            workId,
            title: volume.title,
            sortOrder: volumeIndex,
            createdAt: nowMs,
            updatedAt: nowMs,
          })
          .run()
        for (let chapterIndex = 0; chapterIndex < volume.chapters.length; chapterIndex += 1) {
          const chapter = volume.chapters[chapterIndex]!
          const v2Chapter = isV2Plus
            ? (chapter as WorkPackageV2Payload['volumes'][number]['chapters'][number])
            : null
          const chapterId = randomUUID()
          if (firstChapterId === null) firstChapterId = chapterId
          if (v2Chapter !== null) chapterIdByKey.set(v2Chapter.key, chapterId)
          if (v4Payload !== null && v2Chapter !== null) chapterTextByKey.set(v2Chapter.key, normalizeStoryText(plainTextFromPm(chapter.content)))
          tx.insert(schema.chapters)
            .values({
              id: chapterId,
              volumeId,
              title: chapter.title,
              contentJson: JSON.stringify(chapter.content),
              wordCount: countDoc(chapter.content),
              sortOrder: chapterIndex,
              createdAt: nowMs,
              updatedAt: nowMs,
              status: v2Chapter?.status ?? 'draft',
              outline: v2Chapter?.outline ?? '',
            })
            .run()
        }
      }
      if (v2Payload !== null) {
        for (const thread of v2Payload.plotThreads) {
          const threadId = randomUUID()
          tx.insert(schema.plotThreads)
            .values({
              id: threadId,
              workId,
              name: thread.name,
              type: thread.type,
              status: thread.status,
              notes: thread.notes,
              createdAt: nowMs,
              updatedAt: nowMs,
            })
            .run()
          for (const chapterKey of thread.chapterKeys) {
            const chapterId = chapterIdByKey.get(chapterKey)
            if (chapterId === undefined) throw new AppError('VALIDATION_FAILED', '作品包中的章节关联无效。')
            tx.insert(schema.plotThreadChapters).values({ threadId, chapterId }).run()
          }
          if (v4Payload !== null) threadIdByKey.set((thread as WorkPackageV4Payload['plotThreads'][number]).key, threadId)
        }
      }
      if (parsed.version >= 3) {
        const v3Payload = payload as WorkPackageV3Payload | WorkPackageV4Payload
        for (const entity of v3Payload.settingEntities) {
          const entityId = randomUUID()
          entityIdByKey.set(entity.key, entityId)
          tx.insert(schema.settingEntities)
            .values({
              id: entityId,
              workId,
              type: entity.type,
              name: entity.name,
              summary: entity.summary,
              details: entity.details,
              createdAt: nowMs,
              updatedAt: nowMs,
            })
            .run()
          Array.from(new Set(entity.aliases)).forEach((alias, index) => {
            tx.insert(schema.settingEntityAliases).values({ entityId, alias, sortOrder: index }).run()
          })
          Array.from(new Set(entity.tags)).forEach((tag, index) => {
            tx.insert(schema.settingEntityTags).values({ entityId, tag, sortOrder: index }).run()
          })
          for (const chapterKey of entity.chapterKeys) {
            const chapterId = chapterIdByKey.get(chapterKey)
            if (chapterId === undefined) throw new AppError('VALIDATION_FAILED', '作品包中的章节关联无效。')
            tx.insert(schema.settingEntityChapters).values({ entityId, chapterId }).run()
          }
        }
        for (const relationship of v3Payload.characterRelationships) {
          const left = entityIdByKey.get(relationship.characterAKey)
          const right = entityIdByKey.get(relationship.characterBKey)
          if (left === undefined || right === undefined || left === right) {
            throw new AppError('VALIDATION_FAILED', '作品包中的角色关系无效。')
          }
          const [characterLowId, characterHighId] = left < right ? [left, right] : [right, left]
          tx.insert(schema.characterRelationships)
            .values({
              id: randomUUID(),
              workId,
              characterLowId,
              characterHighId,
              name: relationship.name,
              description: relationship.description,
              createdAt: nowMs,
              updatedAt: nowMs,
            })
            .run()
        }
        v3Payload.timelineEvents.forEach((event, index) => {
          const eventId = randomUUID()
          const v4Event = v4Payload !== null ? (event as WorkPackageV4Payload['timelineEvents'][number]) : null
          tx.insert(schema.timelineEvents)
            .values({
              id: eventId,
              workId,
              title: event.title,
              timeLabel: event.timeLabel,
              timeKind: v4Event?.timeKind ?? 'unknown',
              description: event.description,
              sortOrder: index,
              createdAt: nowMs,
              updatedAt: nowMs,
            })
            .run()
          if (v4Event !== null) {
            for (const link of v4Event.links) {
              const chapterId = chapterIdByKey.get(link.chapterKey)
              if (chapterId === undefined) throw new AppError('VALIDATION_FAILED', '作品包中的章节关联无效。')
              tx.insert(schema.timelineEventChapters).values({ eventId, chapterId, narrativeRole: link.narrativeRole }).run()
            }
          } else {
            for (const chapterKey of (event as WorkPackageV3Payload['timelineEvents'][number]).chapterKeys) {
              const chapterId = chapterIdByKey.get(chapterKey)
              if (chapterId === undefined) throw new AppError('VALIDATION_FAILED', '作品包中的章节关联无效。')
              tx.insert(schema.timelineEventChapters).values({ eventId, chapterId }).run()
            }
          }
        })
      }
      if (v4Payload !== null) {
        const located = (chapterKey: string | null, quoteText: string): { quote: string; found: { start: number; end: number } | null } => {
          const quote = normalizeStoryText(quoteText).trim()
          if (chapterKey === null) return { quote, found: null }
          const text = chapterTextByKey.get(chapterKey) ?? ''
          return { quote, found: findStoryQuote(text, quote) }
        }
        for (const entry of v4Payload.storyEntries) {
          const entryId = randomUUID()
          tx.insert(schema.storyEntries).values({
            id: entryId,
            workId,
            kind: entry.kind,
            subjectEntityId: entry.subjectEntityKey === null ? null : entityIdByKey.get(entry.subjectEntityKey) ?? null,
            predicateKey: entry.predicateKey,
            valueText: entry.valueText,
            payloadJson: JSON.stringify(entry.payload),
            statement: entry.statement,
            scopeFromChapterId: entry.scopeFromChapterKey === null ? null : chapterIdByKey.get(entry.scopeFromChapterKey) ?? null,
            scopeToChapterId: entry.scopeToChapterKey === null ? null : chapterIdByKey.get(entry.scopeToChapterKey) ?? null,
            storyTimeText: entry.storyTimeText,
            status: entry.status,
            origin: entry.origin,
            notes: entry.notes,
            version: entry.version,
            createdAt: entry.createdAt,
            updatedAt: entry.updatedAt,
            confirmedAt: entry.confirmedAt,
            lockedAt: entry.lockedAt,
            voidedAt: entry.voidedAt,
          }).run()
          for (const evidence of entry.evidence) {
            const chapterId = evidence.chapterKey === null ? null : chapterIdByKey.get(evidence.chapterKey) ?? null
            const { quote, found } = located(evidence.chapterKey, evidence.quoteText)
            tx.insert(schema.storyEntryEvidence).values({
              id: randomUUID(), entryId, chapterId, chapterTitleSnapshot: evidence.chapterTitle, quoteText: quote,
              quoteStart: found?.start ?? null, quoteEnd: found?.end ?? null, quoteDigest: sha256Hex(quote), createdAt: evidence.createdAt,
            }).run()
          }
        }
        for (const thread of v4Payload.plotThreads) {
          if (thread.commitment === null) continue
          const threadId = threadIdByKey.get(thread.key)
          if (threadId === undefined) throw new AppError('VALIDATION_FAILED', '作品包中的情节线关联无效。')
          const commitment = thread.commitment
          tx.insert(schema.storyCommitments).values({
            threadId,
            workId,
            expectedFromChapterId: commitment.expectedFromChapterKey === null ? null : chapterIdByKey.get(commitment.expectedFromChapterKey) ?? null,
            expectedToChapterId: commitment.expectedToChapterKey === null ? null : chapterIdByKey.get(commitment.expectedToChapterKey) ?? null,
            trackingState: commitment.trackingState,
            lastProgressChapterId: commitment.lastProgressChapterKey === null ? null : chapterIdByKey.get(commitment.lastProgressChapterKey) ?? null,
            resolvedChapterId: commitment.resolvedChapterKey === null ? null : chapterIdByKey.get(commitment.resolvedChapterKey) ?? null,
            reason: commitment.reason,
            updatedAt: commitment.updatedAt,
          }).run()
          for (const evidence of commitment.evidence) {
            const chapterId = evidence.chapterKey === null ? null : chapterIdByKey.get(evidence.chapterKey) ?? null
            const { quote, found } = located(evidence.chapterKey, evidence.quoteText)
            tx.insert(schema.storyCommitmentEvidence).values({
              id: randomUUID(), threadId, chapterId, chapterTitleSnapshot: evidence.chapterTitle, quoteText: quote,
              quoteDigest: sha256Hex(quote), quoteStart: found?.start ?? null, quoteEnd: found?.end ?? null,
              kind: evidence.kind, createdAt: evidence.createdAt,
            }).run()
          }
        }
        for (const summary of v4Payload.storySummaries) {
          const targetId = summary.targetKind === 'chapter' ? chapterIdByKey.get(summary.targetKey) : volumeIdByKey.get(summary.targetKey)
          if (targetId === undefined) throw new AppError('VALIDATION_FAILED', '作品包中的摘要目标无效。')
          let rangeFrom: string | null = targetId
          let rangeTo: string | null = targetId
          if (summary.targetKind === 'volume') {
            const volume = v4Payload.volumes.find((item) => item.key === summary.targetKey)
            rangeFrom = volume?.chapters[0] ? chapterIdByKey.get(volume.chapters[0].key) ?? null : null
            const last = volume?.chapters[volume.chapters.length - 1]
            rangeTo = last ? chapterIdByKey.get(last.key) ?? null : null
          }
          const currentHash = storySummarySourceHash(tx as unknown as Db, workId, summary.targetKind, targetId)
          tx.insert(schema.storySummaries).values({
            id: randomUUID(), workId, targetKind: summary.targetKind, targetId, targetTitleSnapshot: summary.targetTitleSnapshot,
            rangeFromChapterId: rangeFrom, rangeToChapterId: rangeTo, content: summary.content, status: summary.status,
            origin: summary.origin, providerName: summary.providerName, model: summary.model,
            sourceHash: summary.stale || currentHash === null ? `stale:${summary.sourceHash}` : currentHash,
            generatedAt: summary.generatedAt, confirmedAt: summary.confirmedAt, createdAt: summary.createdAt,
            updatedAt: summary.updatedAt, version: summary.version,
          }).run()
        }
        for (const profile of v4Payload.storyVoiceProfiles) {
          const profileId = randomUUID()
          tx.insert(schema.storyVoiceProfiles).values({
            id: profileId, workId, scope: profile.scope,
            entityId: profile.entityKey === null ? null : entityIdByKey.get(profile.entityKey) ?? null,
            name: profile.name, pov: profile.pov, tense: profile.tense, styleNotes: profile.styleNotes,
            forbiddenPhrasesJson: JSON.stringify(profile.forbiddenPhrases), createdAt: profile.createdAt, updatedAt: profile.updatedAt, version: profile.version,
          }).run()
          for (const sample of profile.samples) {
            const chapterId = sample.chapterKey === null ? null : chapterIdByKey.get(sample.chapterKey) ?? null
            const { quote, found } = located(sample.chapterKey, sample.quoteText)
            tx.insert(schema.storyVoiceSamples).values({
              id: randomUUID(), profileId, chapterId, chapterTitleSnapshot: sample.chapterTitle, quoteText: quote,
              quoteStart: found?.start ?? null, quoteEnd: found?.end ?? null, quoteDigest: sha256Hex(quote), note: sample.note, createdAt: sample.createdAt,
            }).run()
          }
        }
        if (v5Payload !== null) {
          const remapThreads = (refs: Array<{ threadKey: string; intent: string; note?: string }>) => refs.flatMap((ref) => {
            const threadId = threadIdByKey.get(ref.threadKey)
            return threadId === undefined ? [] : [{ threadId, intent: ref.intent, ...(ref.note ? { note: ref.note } : {}) }]
          })
          for (const plan of v5Payload.creationPlans.arcPlans) {
            const volumeId = volumeIdByKey.get(plan.volumeKey)
            if (volumeId === undefined) continue
            tx.insert(schema.creationArcPlans).values({
              id: randomUUID(), workId, volumeId, goal: plan.goal, conflict: plan.conflict, turnsJson: JSON.stringify(plan.turns),
              threadsJson: JSON.stringify(remapThreads(plan.threads)), taboosJson: JSON.stringify(plan.taboos), status: plan.status,
              version: plan.version, createdAt: plan.createdAt, updatedAt: plan.updatedAt, lockedAt: plan.lockedAt,
            }).run()
          }
          for (const plan of v5Payload.creationPlans.chapterPlans) {
            const chapterId = chapterIdByKey.get(plan.chapterKey)
            if (chapterId === undefined) continue
            const planId = randomUUID()
            tx.insert(schema.creationChapterPlans).values({
              id: planId, workId, chapterId, goal: plan.goal, pov: plan.pov, timeLabel: plan.timeLabel, place: plan.place, entryState: plan.entryState,
              targetWords: plan.targetWords, mustHappenJson: JSON.stringify(plan.mustHappen), mustNotHappenJson: JSON.stringify(plan.mustNotHappen),
              threadsJson: JSON.stringify(remapThreads(plan.threads)), endHook: plan.endHook, status: plan.status, version: plan.version,
              createdAt: plan.createdAt, updatedAt: plan.updatedAt, lockedAt: plan.lockedAt,
            }).run()
            for (const scene of plan.scenes) {
              tx.insert(schema.creationScenes).values({
                id: randomUUID(), chapterPlanId: planId, workId, chapterId, title: scene.title, goal: scene.goal, obstacle: scene.obstacle, turn: scene.turn,
                result: scene.result, targetWords: scene.targetWords, entityIdsJson: JSON.stringify(scene.entityKeys.flatMap((key) => entityIdByKey.get(key) ?? [])),
                threadsJson: JSON.stringify(remapThreads(scene.threads)), sortOrder: scene.sortOrder, createdAt: scene.createdAt, updatedAt: scene.updatedAt,
              }).run()
            }
          }
        }
        bumpStoryRevision(tx as unknown as Db, workId, nowMs)
      }
      tx.insert(schema.workState).values({ workId, lastChapterId: firstChapterId }).run()
      markWorkSearchDirty(tx, workId)
    }),
  )

  workPackageBatches.delete(batchId)
  if (v6Payload !== null && avatarsDir !== null) {
    writeAvatarEntries(db, avatarsDir, entityIdByKey, v6Payload.avatars, nowMs)
  }
  const summary = getWorkSummary(db, workId)
  if (summary === null) throw new AppError('PERSISTENCE_FAILED', '导入后无法读取作品。')
  return summary
}
