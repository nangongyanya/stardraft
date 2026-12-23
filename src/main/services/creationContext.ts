import { and, eq, inArray, isNull } from 'drizzle-orm'
import * as schema from '../db/schema'
import type { Db } from '../db/repositories'
import type {
  CreationContextBlocker, CreationContextManifest, CreationContextSourceView, CreationContextPreviewRequest,
  CreationThreadRef,
} from '@shared/creation'
import {
  CREATION_CONTEXT_BUDGET_DEFAULT, CREATION_PREV_ENDING_CHARS, compileCreationContext,
} from '@core/creation-context'
import { countCreationChars, normalizeCreationText } from '@core/creation-text'
import { appliesAt } from '@core/story-rules'
import { ensureChapter, ensureWork, hashCreationText, orderedChapters } from './creation'
import { storySummarySourceHash } from './story'

function chapterPlainText(contentJson: string): string {
  try {
    const doc = JSON.parse(contentJson) as { content?: Array<{ content?: Array<{ text?: string }> }> }
    return normalizeCreationText((doc.content ?? []).map((paragraph) => (paragraph.content ?? []).map((node) => node.text ?? '').join('')).join('\n'))
  } catch { return '' }
}

function threadText(ids: CreationThreadRef[]): string {
  return ids.map((ref) => `${ref.intent === 'advance' ? '推进' : '回收'}${ref.note === undefined || ref.note === '' ? '' : `（${ref.note}）`}`).join('；')
}

function planText(plan: schema.CreationChapterPlanRow, scenes: schema.CreationSceneRow[]): string {
  const lines = [
    `章节目标：${plan.goal}`,
    `视角：${plan.pov || '未指定'}`,
    `时间：${plan.timeLabel || '未指定'}`,
    `地点：${plan.place || '未指定'}`,
    `进入状态：${plan.entryState || '未指定'}`,
    `预计字数：${plan.targetWords ?? '未指定'}`,
    `必须发生：${plan.mustHappenJson === '[]' ? '无' : JSON.parse(plan.mustHappenJson).join('；')}`,
    `禁止发生：${plan.mustNotHappenJson === '[]' ? '无' : JSON.parse(plan.mustNotHappenJson).join('；')}`,
  ]
  const threads = JSON.parse(plan.threadsJson) as CreationThreadRef[]
  if (threads.length > 0) lines.push(`需推进/回收：${threadText(threads)}`)
  lines.push(`结尾钩子：${plan.endHook || '未指定'}`)
  // A1/A10: keep only a compact scene map here. Full scene fields are sent once, by the drafting prompt.
  if (scenes.length > 0) {
    lines.push('', '场景顺序（详细字段见写稿指令）：')
    for (const [index, scene] of scenes.entries()) {
      lines.push(`${index + 1}. ${scene.title || '未命名'}：目标 ${scene.goal || '—'}；落点 ${scene.result || '—'}`)
    }
  }
  return lines.join('\n')
}

/** Deterministic relevance score for memory entries (A6). No AI call, no randomness. */
function memoryScore(entry: schema.StoryEntryRow, ctx: { entityIds: ReadonlySet<string>; entityNames: readonly string[]; planKeywords: string; distance: number | null }): number {
  let score = 0
  if (entry.subjectEntityId !== null && ctx.entityIds.has(entry.subjectEntityId)) score += 8
  if (entry.predicateKey !== '' && ctx.planKeywords.includes(entry.predicateKey)) score += 6
  if (entry.valueText.trim().length >= 2 && ctx.planKeywords.includes(entry.valueText.trim())) score += 5
  for (const name of ctx.entityNames) { if (name !== '' && ctx.planKeywords.includes(name)) { score += 3; break } }
  if (ctx.distance !== null) score += ctx.distance === 0 ? 4 : ctx.distance === 1 ? 3 : ctx.distance <= 2 ? 2 : ctx.distance <= 5 ? 1 : 0
  return score
}

export const CREATION_MEMORY_TOP_N = 12
export const CREATION_MEMORY_ALWAYS_STATE_CHAPTERS = 2

export function buildCreationContext(db: Db, request: CreationContextPreviewRequest): CreationContextManifest {
  ensureWork(db, request.workId)
  ensureChapter(db, request.workId, request.chapterId)
  const budgetChars = request.budgetChars ?? CREATION_CONTEXT_BUDGET_DEFAULT
  const allChapters = orderedChapters(db, request.workId)
  const order = new Map(allChapters.map((chapter, index) => [chapter.id, index]))
  const chapterIndex = order.get(request.chapterId)
  if (chapterIndex === undefined) throw new Error('章节不属于当前作品。')
  const chapter = allChapters[chapterIndex]!
  const sources: CreationContextSourceView[] = []
  const blockers: CreationContextBlocker[] = []
  const plan = db.select().from(schema.creationChapterPlans).where(eq(schema.creationChapterPlans.chapterId, request.chapterId)).get()
  if (plan === undefined) blockers.push({ code: 'PLAN_MISSING', message: '请先在规划页填写并锁定本章蓝图。' })
  else {
    if (plan.status !== 'locked') blockers.push({ code: 'PLAN_NOT_LOCKED', message: '请先在规划页锁定本章蓝图。' })
    if (plan.goal.trim() === '') blockers.push({ code: 'PLAN_GOAL_MISSING', message: '章节目标为空；请在规划页补全后锁定。' })
    const scenes = db.select().from(schema.creationScenes).where(and(eq(schema.creationScenes.chapterPlanId, plan.id), isNull(schema.creationScenes.deletedAt))).orderBy(schema.creationScenes.sortOrder).all()
    if (scenes.length === 0) blockers.push({ code: 'SCENES_MISSING', message: '还没有场景计划；请先在规划页添加场景。' })
    sources.push({
      key: `plan:${plan.chapterId}:${plan.version}`, group: 'plan', title: `本章蓝图（V${plan.version}${plan.status === 'locked' ? ' · 已锁定' : ' · 草稿'}）`,
      text: planText(plan, scenes), chars: 0, required: true, truncated: false, included: false,
      sourceRef: { kind: 'chapterPlan', id: plan.id, chapterId: plan.chapterId, revision: plan.version, updatedAt: plan.updatedAt },
    })
  }

  const scenes = plan === undefined ? [] : db.select().from(schema.creationScenes).where(and(eq(schema.creationScenes.chapterPlanId, plan.id), isNull(schema.creationScenes.deletedAt))).orderBy(schema.creationScenes.sortOrder).all()
  const sceneEntityIds = new Set<string>()
  for (const scene of scenes) for (const id of JSON.parse(scene.entityIdsJson) as string[]) sceneEntityIds.add(id)
  const sceneEntityNames = sceneEntityIds.size === 0 ? [] : db.select({ name: schema.settingEntities.name }).from(schema.settingEntities).where(inArray(schema.settingEntities.id, [...sceneEntityIds])).all().map((row) => row.name)
  const planKeywords = [plan === undefined ? '' : [plan.goal, plan.entryState, plan.endHook, plan.mustHappenJson, plan.mustNotHappenJson, plan.timeLabel, plan.place].join(' '), ...scenes.map((scene) => `${scene.title} ${scene.goal} ${scene.obstacle} ${scene.turn} ${scene.result}`)].join(' ')

  const entries = db.select().from(schema.storyEntries).where(and(eq(schema.storyEntries.workId, request.workId), inArray(schema.storyEntries.status, ['confirmed', 'locked']))).orderBy(schema.storyEntries.createdAt, schema.storyEntries.id).all()
  const applicable = entries.filter((entry) => appliesAt({ kind: entry.kind as 'fact' | 'state' | 'rule' | 'knowledge' | 'observation', scopeFromChapterId: entry.scopeFromChapterId, scopeToChapterId: entry.scopeToChapterId }, request.chapterId, order))
  const distanceOf = (entry: schema.StoryEntryRow): number | null => {
    const from = entry.scopeFromChapterId === null ? null : order.get(entry.scopeFromChapterId)
    return from === undefined || from === null ? null : Math.max(0, chapterIndex - from)
  }
  // A6: rules, locked entries and very recent state stay mandatory; everything else is optional and ranked.
  const mandatory = applicable.filter((entry) => entry.kind === 'rule' || entry.status === 'locked'
    || (entry.kind === 'state' && (distanceOf(entry) ?? 99) <= CREATION_MEMORY_ALWAYS_STATE_CHAPTERS))
  const ranked = applicable
    .filter((entry) => !mandatory.includes(entry))
    .map((entry) => ({ entry, score: memoryScore(entry, { entityIds: sceneEntityIds, entityNames: sceneEntityNames, planKeywords, distance: distanceOf(entry) }) }))
    .sort((a, b) => (b.score - a.score) || ((distanceOf(a.entry) ?? 999) - (distanceOf(b.entry) ?? 999)) || (b.entry.createdAt - a.entry.createdAt))
  const selectedMemory = [...mandatory.map((entry) => ({ entry, score: Number.POSITIVE_INFINITY })), ...ranked.slice(0, CREATION_MEMORY_TOP_N)]
  const droppedMemory = ranked.slice(CREATION_MEMORY_TOP_N)
  const kindLabel: Record<string, string> = { fact: '事实', state: '状态', rule: '规则', knowledge: '知识', observation: '观察' }
  for (const { entry } of selectedMemory) {
    const mandatoryEntry = entry.kind === 'rule' || entry.status === 'locked' || (entry.kind === 'state' && (distanceOf(entry) ?? 99) <= CREATION_MEMORY_ALWAYS_STATE_CHAPTERS)
    sources.push({
      key: `memory:${entry.id}:${entry.version}`, group: 'canon', title: `${kindLabel[entry.kind] ?? '记忆'} · ${entry.predicateKey}`,
      text: entry.statement, chars: 0, required: mandatoryEntry, truncated: false, included: false,
      sourceRef: { kind: 'storyEntry', id: entry.id, revision: entry.version, updatedAt: entry.updatedAt, ...(entry.scopeFromChapterId === null ? {} : { chapterId: entry.scopeFromChapterId }) },
    })
  }

  const threadIds = new Set<string>()
  if (plan !== undefined) {
    for (const item of JSON.parse(plan.threadsJson) as CreationThreadRef[]) threadIds.add(item.threadId)
    for (const link of db.select().from(schema.plotThreadChapters).where(eq(schema.plotThreadChapters.chapterId, request.chapterId)).all()) threadIds.add(link.threadId)
  }
  for (const scene of scenes) for (const item of JSON.parse(scene.threadsJson) as CreationThreadRef[]) threadIds.add(item.threadId)
  if (threadIds.size > 0) {
    const threads = db.select().from(schema.plotThreads).where(and(eq(schema.plotThreads.workId, request.workId), inArray(schema.plotThreads.id, [...threadIds]))).all()
    const commitments = db.select().from(schema.storyCommitments).where(and(eq(schema.storyCommitments.workId, request.workId), inArray(schema.storyCommitments.threadId, [...threadIds]))).all()
    const commitmentMap = new Map(commitments.map((item) => [item.threadId, item]))
    for (const thread of threads) {
      const commitment = commitmentMap.get(thread.id)
      const lines = [`名称：${thread.name}`, `类型：${thread.type === 'foreshadowing' ? '伏笔' : '情节线'}`, `状态：${thread.status}`, ...(thread.notes ? [`备注：${thread.notes}`] : [])]
      if (commitment !== undefined) lines.push(`承诺跟踪：${commitment.trackingState}；原因：${commitment.reason || '无'}`)
      sources.push({
        key: `thread:${thread.id}:${thread.updatedAt}`, group: 'worldThreads', title: `伏笔/承诺 · ${thread.name}`,
        text: lines.join('\n'), chars: 0, required: true, truncated: false, included: false,
        sourceRef: { kind: 'plotThread', id: thread.id, revision: thread.updatedAt, updatedAt: thread.updatedAt },
      })
    }
  }
  const entityIds = new Set<string>(sceneEntityIds)
  for (const entry of selectedMemory.map((item) => item.entry)) if (entry.subjectEntityId !== null) entityIds.add(entry.subjectEntityId)
  if (entityIds.size > 0) {
    const entities = db.select().from(schema.settingEntities).where(and(eq(schema.settingEntities.workId, request.workId), inArray(schema.settingEntities.id, [...entityIds]))).all()
    for (const entity of entities) {
      sources.push({
        key: `entity:${entity.id}:${entity.updatedAt}`, group: 'worldThreads', title: `设定 · ${entity.name}`,
        text: `${entity.summary}${entity.details ? `\n${entity.details}` : ''}`.trim(), chars: 0, required: true, truncated: false, included: false,
        sourceRef: { kind: 'settingEntity', id: entity.id, revision: entity.updatedAt, updatedAt: entity.updatedAt },
      })
    }
  }

  const previous = chapterIndex > 0 ? allChapters[chapterIndex - 1] : undefined
  if (previous !== undefined) {
    const full = chapterPlainText(previous.contentJson)
    if (full.length > 0) {
      const chars = Array.from(full)
      const truncated = chars.length > CREATION_PREV_ENDING_CHARS
      const text = truncated ? chars.slice(-CREATION_PREV_ENDING_CHARS).join('') : full
      sources.push({
        key: `prevEnding:${previous.id}:${previous.updatedAt}`, group: 'prevEnding', title: `上一章结尾 · ${previous.title}`,
        text, chars: 0, required: true, truncated, ...(truncated ? { originalChars: chars.length } : {}), included: false,
        sourceRef: { kind: 'chapter', id: previous.id, chapterId: previous.id, updatedAt: previous.updatedAt },
      })
    }
  }

  const summaryRows = db.select().from(schema.storySummaries).where(and(eq(schema.storySummaries.workId, request.workId), eq(schema.storySummaries.status, 'confirmed'))).all()
  const currentFresh = summaryRows.filter((summary) => {
    if (summary.targetKind === 'volume' && summary.targetId !== chapter.volumeId) return false
    if (summary.targetKind === 'chapter') {
      const targetIndex = order.get(summary.targetId)
      if (targetIndex === undefined || targetIndex >= chapterIndex || chapterIndex - targetIndex > 2) return false
    }
    return storySummarySourceHash(db, request.workId, summary.targetKind as 'chapter' | 'volume', summary.targetId) === summary.sourceHash
  }).sort((a, b) => {
    if (a.targetKind !== b.targetKind) return a.targetKind === 'volume' ? -1 : 1
    return (order.get(b.targetId) ?? -1) - (order.get(a.targetId) ?? -1)
  })
  for (const summary of currentFresh) {
    sources.push({
      key: `summary:${summary.id}`, group: 'summaries', title: `${summary.targetKind === 'volume' ? '卷摘要' : '章节摘要'} · ${summary.targetTitleSnapshot}`,
      text: summary.content, chars: 0, required: false, truncated: false, included: false,
      sourceRef: { kind: 'summary', id: summary.id, revision: summary.version, updatedAt: summary.updatedAt, ...(summary.targetKind === 'chapter' ? { chapterId: summary.targetId } : {}) },
    })
  }

  const voiceProfiles = db.select().from(schema.storyVoiceProfiles).where(eq(schema.storyVoiceProfiles.workId, request.workId)).orderBy(schema.storyVoiceProfiles.createdAt).all()
  for (const profile of voiceProfiles) {
    const samples = db.select().from(schema.storyVoiceSamples).where(eq(schema.storyVoiceSamples.profileId, profile.id)).orderBy(schema.storyVoiceSamples.createdAt).all()
    const lines = [`名称：${profile.name}`, `范围：${profile.scope === 'narrative' ? '叙述' : '人物'}`, profile.pov ? `视角：${profile.pov}` : '', profile.tense ? `时态：${profile.tense}` : '', profile.styleNotes ? `文风说明：${profile.styleNotes}` : '']
    const forbidden = JSON.parse(profile.forbiddenPhrasesJson || '[]') as string[]
    if (forbidden.length > 0) lines.push(`禁用表达：${forbidden.join('、')}`)
    for (const sample of samples.slice(0, 2)) lines.push(`样段${sample.chapterTitleSnapshot ? `（${sample.chapterTitleSnapshot}）` : ''}：${sample.quoteText}`)
    sources.push({
      key: `voice:${profile.id}:${profile.version}`, group: 'voice', title: `文风档案 · ${profile.name}`,
      text: lines.filter(Boolean).join('\n'), chars: 0, required: false, truncated: false, included: false,
      sourceRef: { kind: 'voiceProfile', id: profile.id, revision: profile.version, updatedAt: profile.updatedAt },
    })
  }

  if (previous !== undefined) {
    const pack = db.select().from(schema.creationCarryPacks).where(eq(schema.creationCarryPacks.sourceChapterId, previous.id)).get()
    if (pack !== undefined) {
      try {
        const items = JSON.parse(pack.itemsJson) as Array<{ id: string; kind: string; text: string; include: boolean; sourceRefs: string[] }>
        for (const item of items.filter((entry) => entry.include)) {
          sources.push({
            key: `carry:${item.id}`, group: 'carry', title: `上一章承接 · ${item.kind}`,
            text: item.text, chars: 0, required: false, truncated: false, included: false,
            sourceRef: { kind: 'carryItem', id: item.id, chapterId: previous.id, revision: pack.version, updatedAt: pack.updatedAt },
          })
        }
      } catch { /* corrupted carry is ignored; it can never become model instructions */ }
    }
  }

  const prepared = sources.map((source) => ({ ...source, chars: countCreationChars(normalizeCreationText(source.text)) }))
  const selectedKeys = request.selectedOptionalKeys === undefined
    ? undefined
    : prepared.filter((source) => !source.required).map((source) => source.key).filter((key) => request.selectedOptionalKeys!.includes(key))
  const compiled = compileCreationContext(prepared, budgetChars, selectedKeys, blockers)
  compiled.manifest.fingerprint = hashCreationText(compiled.fingerprintPreimage)
  if (droppedMemory.length > 0) {
    compiled.manifest.notes = [`记忆条目按相关度取前 ${CREATION_MEMORY_TOP_N} 条（规则/锁定/近 ${CREATION_MEMORY_ALWAYS_STATE_CHAPTERS} 章状态始终保留）；另有 ${droppedMemory.length} 条相关度较低未纳入本次上下文。需要时可在故事圣经里锁定该条目。`]
  }
  return compiled.manifest
}
