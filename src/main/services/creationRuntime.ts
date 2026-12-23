import { randomUUID } from 'node:crypto'
import { desc, eq } from 'drizzle-orm'
import * as schema from '../db/schema'
import type { Db } from '../db/repositories'
import { AppError, validation } from '../errors'
import { AiClientError, streamAiChat, type AiFetch } from './ai/client'
import { aiReasoningRequestFields } from '@core/ai-reasoning'
import { getActiveProviderId, getTaskProviderId, resolveAiProvider, resolveTaskProviderId, setTaskProviderId, type ResolvedProvider } from './ai/providers'

import { compileCreationContext } from '@core/creation-context'
import { applySelectionRevision, countCreationChars, normalizeCreationText } from '@core/creation-text'
import { normalizeStoryText, plainTextFromPm } from '@core/story-evidence'
import type {
  CreationContextManifest, CreationContextSourceView, CreationMemoryEvidence, CreationPrepareRequest, CreationPromptPreview,
  CreationPromptPreviewPart, CreationProviderConfig, CreationRunKind, CreationRunPrepared, CreationRunView, CreationTokenUsage,
} from '@shared/creation'
import {
  creationArcFieldsSchema, creationChapterFieldsSchema, creationMemoryAiResponseSchema, creationPlanAiResponseSchema,
  creationReviewAiResponseSchema, creationRevisionAiResponseSchema,
  creationSceneFieldsSchema, creationSummaryAiResponseSchema,
} from '@shared/creationSchemas'
import { buildCreationContext } from './creationContext'
import {
  buildChapterDrafterPrompt, buildJsonRepairPrompt, buildMemoryProposalPrompt, buildMemorySummaryPrompt, buildPlannerPrompt,
  buildReviewPrompt, buildRevisionPrompt, buildSceneDrafterPrompt, formatCreationContext, joinPromptParts, REVIEW_SKILLS, tailOf,
  type ChapterFrame,
} from './creationPrompts'
import { ensureChapter, ensureWork, getArcPlanView, getChapterPlanView, hashCreationText, nextCandidateVersion } from './creation'

export const CREATION_AI_MAX_RESPONSE_BYTES = 2 * 1024 * 1024
export const CREATION_PREPARE_TTL_MS = 5 * 60 * 1000
/** A9: one settings key for the whole 章节共创 feature (all run kinds share it). */
export const CREATION_TASK_KEY = 'creation'

interface RuntimeOptions { fetchImpl: AiFetch; send: (event: CreationRunView) => void }
interface ActiveRun { workId: string; controller: AbortController }
interface PreparedRun {
  request: CreationPrepareRequest
  providerId: string
  providerName: string
  model: string
  requestCount: number
  targetLabel: string
  manifest: CreationContextManifest
  expiresAt: number
}

function runView(row: schema.CreationRunRow): CreationRunView {
  return {
    id: row.id, workId: row.workId, skill: row.skill as CreationRunKind, status: row.status as CreationRunView['status'],
    stage: row.stage, processed: row.processed, total: row.total, providerName: row.providerName, model: row.model,
    errorCode: row.errorCode, errorMessage: row.errorMessage, interrupted: row.interrupted === 1, createdAt: row.createdAt,
    updatedAt: row.updatedAt, finishedAt: row.finishedAt,
  }
}

function runScope(request: CreationPrepareRequest): Record<string, unknown> {
  return { request }
}

function candidateTextFromChapter(contentJson: string): string {
  try { return normalizeStoryText(plainTextFromPm(JSON.parse(contentJson))) } catch { return '' }
}

function sceneTextFromAiOutput(text: string): string {
  const trimmed = text.trim()
  const fence = /^```(?:json|text|markdown)?\s*\n?([\s\S]*?)\n?```$/i.exec(trimmed)
  const raw = fence === null ? trimmed : fence[1]!.trim()
  if (raw.startsWith('{')) {
    let parsed: Record<string, unknown>
    try { parsed = parseJsonObject(raw) } catch { throw validation('模型返回的场景候选不符合约定，本次未保存任何候选。') }
    if (typeof parsed.text !== 'string') throw validation('模型返回的场景候选不符合约定，本次未保存任何候选。')
    return normalizeCreationText(parsed.text)
  }
  return normalizeCreationText(raw)
}

function parseJsonObject(text: string): Record<string, unknown> {
  const trimmed = text.trim()
  const attempts: string[] = [trimmed]
  const fenced = /```(?:json)?\s*\n?([\s\S]*?)\n?```/i.exec(trimmed)
  if (fenced !== null) attempts.push(fenced[1]!.trim())
  const firstBrace = trimmed.indexOf('{')
  const lastBrace = trimmed.lastIndexOf('}')
  if (firstBrace >= 0 && lastBrace > firstBrace) attempts.push(trimmed.slice(firstBrace, lastBrace + 1))
  for (const attempt of attempts) {
    try {
      const parsed: unknown = JSON.parse(attempt)
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) continue
      return parsed as Record<string, unknown>
    } catch { /* try the next safe extraction */ }
  }
  throw validation('模型没有返回合法的 JSON，本次未保存任何候选或提案。')
}

function parseZod<T>(schemaValue: { parse: (value: unknown) => T }, value: unknown, message: string): T {
  try { return schemaValue.parse(value) } catch { throw validation(message) }
}

function normalizeMemoryChanges(raw: Record<string, unknown>): Record<string, unknown> {
  const proposals = Array.isArray(raw.proposals) ? raw.proposals.map((item) => {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) return item
    const record = item as Record<string, unknown>
    const proposal: Record<string, unknown> = {}
    for (const key of ['kind', 'operation', 'targetId', 'payload', 'rationale', 'quotes']) if (key in record) proposal[key] = record[key]
    if (proposal.operation === 'update' && proposal.kind === 'commitment' && (typeof proposal.targetId !== 'string' || proposal.targetId.trim() === '')) {
      const payload = proposal.payload
      if (typeof payload === 'object' && payload !== null && !Array.isArray(payload)) {
        const threadId = (payload as Record<string, unknown>).threadId
        if (typeof threadId === 'string' && threadId.trim() !== '') proposal.targetId = threadId.trim()
      }
    }
    return proposal
  }) : raw.proposals
  return { schemaVersion: raw.schemaVersion, proposals, carry: Array.isArray(raw.carry) ? raw.carry : [] }
}

function sourceRequired(key: string, group: CreationContextSourceView['group'], title: string, text: string, sourceRef: CreationContextSourceView['sourceRef']): CreationContextSourceView {
  return { key, group, title, text, chars: 0, required: true, truncated: false, included: false, sourceRef }
}

function finalizeManifest(sources: CreationContextSourceView[], budgetChars: number): CreationContextManifest {
  const compiled = compileCreationContext(sources.map((source) => ({ ...source, included: false, chars: 0 })), budgetChars, undefined, [])
  compiled.manifest.fingerprint = hashCreationText(compiled.fingerprintPreimage)
  return compiled.manifest
}

export class CreationRuntime {
  private readonly active = new Map<string, ActiveRun>()
  private readonly prepared = new Map<string, PreparedRun>()
  constructor(private readonly db: Db, private readonly options: RuntimeOptions) {}

  recoverInterrupted(now: number): void {
    this.db.update(schema.creationRuns).set({ status: 'failed', stage: 'interrupted', errorCode: 'interrupted', errorMessage: '应用上次退出，本次任务已中断；没有自动重试。', interrupted: 1, updatedAt: now, finishedAt: now }).where(eq(schema.creationRuns.status, 'running')).run()
  }

  dispose(): void {
    for (const run of this.active.values()) run.controller.abort()
    this.active.clear()
    this.prepared.clear()
  }

  private provider(preferredId?: string | null): ResolvedProvider {
    const id = preferredId === undefined || preferredId === null || preferredId === ''
      ? resolveTaskProviderId(this.db, CREATION_TASK_KEY)
      : resolveTaskProviderId(this.db, CREATION_TASK_KEY, preferredId)
    if (id === null) throw new AppError('AI_NOT_CONFIGURED', '尚未配置可用的模型服务。请先在「AI 助手 → 服务与模板」添加配置。')
    try { return resolveAiProvider(this.db, id) } catch (error) { throw new AppError('AI_NOT_CONFIGURED', error instanceof Error ? error.message : 'AI 服务不可用。') }
  }

  private classContext(request: CreationPrepareRequest): CreationContextManifest {
    if (request.kind === 'chapter-drafter') {
      ensureChapter(this.db, request.workId, request.chapterId!)
      const manifest = buildCreationContext(this.db, { workId: request.workId, chapterId: request.chapterId!, budgetChars: request.budgetChars, selectedOptionalKeys: request.selectedOptionalKeys })
      if (manifest.blockers.length > 0 || manifest.overBudget.length > 0) throw validation(manifest.blockers[0]?.message ?? manifest.overBudget[0]?.message ?? '上下文未就绪。')
      return manifest
    }
    if (request.kind === 'scene-drafter') {
      const manifest = buildCreationContext(this.db, { workId: request.workId, chapterId: request.chapterId!, budgetChars: request.budgetChars, selectedOptionalKeys: request.selectedOptionalKeys })
      if (manifest.blockers.length > 0 || manifest.overBudget.length > 0) throw validation(manifest.blockers[0]?.message ?? manifest.overBudget[0]?.message ?? '上下文未就绪。')
      const plan = getChapterPlanView(this.db, request.workId, request.chapterId!)
      const sceneIds = request.sceneIds ?? []
      if (sceneIds.length === 0 || sceneIds.some((id) => !plan.scenes.some((scene) => scene.id === id))) throw validation('所选场景不存在或已被删除。')
      return manifest
    }
    if (request.kind === 'arc-planner') {
      ensureWork(this.db, request.workId)
      const arc = getArcPlanView(this.db, request.workId, request.volumeId!)
      const work = this.db.select().from(schema.works).where(eq(schema.works.id, request.workId)).get()!
      const chapters = arc.chapters
      const base: CreationContextSourceView[] = chapters[0] === undefined ? [] : buildCreationContext(this.db, { workId: request.workId, chapterId: chapters[0].id, budgetChars: 50000 }).sources
      const extra = sourceRequired(`volume:${request.volumeId}:${arc.volumeTitle}`, 'plan', `卷规划输入 · ${arc.volumeTitle}`, `作品：${work.title}\n简介：${work.synopsis}\n卷：${arc.volumeTitle}\n章节：\n${chapters.map((chapter) => `- ${chapter.title}`).join('\n')}\n${arc.plan === null ? '尚无已保存的弧线规划。' : `现有弧线草稿：\n目标：${arc.plan.goal}\n冲突：${arc.plan.conflict}\n转折：${arc.plan.turns.join('；')}\n禁忌：${arc.plan.taboos.join('；')}`}`, { kind: 'volume', id: request.volumeId! })
      return finalizeManifest([...base, extra], 50000)
    }
    if (request.kind === 'chapter-planner') {
      const manifest = buildCreationContext(this.db, { workId: request.workId, chapterId: request.chapterId!, budgetChars: 50000 })
      const join = ensureChapter(this.db, request.workId, request.chapterId!)
      const extra = sourceRequired(`outline:${request.chapterId}:${join.chapter.updatedAt}`, 'plan', `既有章节大纲 · ${join.chapter.title}`, join.chapter.outline || '（无自由文本大纲）', { kind: 'chapterOutline', id: request.chapterId!, chapterId: request.chapterId!, updatedAt: join.chapter.updatedAt })
      return finalizeManifest([...manifest.sources, extra], 50000)
    }
    if (request.kind === 'review' || request.kind === 'targeted-reviser') {
      const candidate = this.db.select().from(schema.creationCandidates).where(eq(schema.creationCandidates.id, request.candidateId!)).get()
      if (candidate === undefined) throw validation('候选稿不存在。')
      if (candidate.status !== 'active') throw validation('只能审校或修订尚未定稿的候选稿。')
      const source = sourceRequired(`candidate:${candidate.id}:${candidate.updatedAt}`, 'plan', `候选稿 V${candidate.version}`, candidate.contentText, { kind: 'candidate', id: candidate.id, chapterId: candidate.chapterId, updatedAt: candidate.updatedAt })
      return finalizeManifest([source], 50000)
    }
    ensureChapter(this.db, request.workId, request.chapterId!)
    const base = buildCreationContext(this.db, { workId: request.workId, chapterId: request.chapterId!, budgetChars: 50000 })
    const join = ensureChapter(this.db, request.workId, request.chapterId!)
    const chapterText = candidateTextFromChapter(join.chapter.contentJson)
    const extra = sourceRequired(`chapter:${join.chapter.id}:${join.chapter.updatedAt}`, 'plan', `定稿正文 · ${join.chapter.title}`, chapterText, { kind: 'chapter', id: join.chapter.id, chapterId: join.chapter.id, updatedAt: join.chapter.updatedAt })
    return finalizeManifest([...base.sources, extra], 50000)
  }

  private targetLabel(request: CreationPrepareRequest): string {
    if (request.kind === 'arc-planner') {
      try { return `弧线规划 · ${getArcPlanView(this.db, request.workId, request.volumeId!).volumeTitle}` } catch { return '弧线规划' }
    }
    if (request.kind === 'chapter-planner') {
      try { return `章节蓝图 · ${ensureChapter(this.db, request.workId, request.chapterId!).chapter.title}` } catch { return '章节蓝图' }
    }
    if (request.kind === 'scene-drafter') return `场景候选 · ${request.sceneIds?.length ?? 0} 个场景`
    if (request.kind === 'chapter-drafter') {
      try { return `整章正文 · ${ensureChapter(this.db, request.workId, request.chapterId!).chapter.title}` } catch { return '整章正文' }
    }
    if (request.kind === 'review') return '候选稿审校'
    if (request.kind === 'targeted-reviser') return '候选稿定向修订'
    return '定稿后记忆提案与下一章承接'
  }

  prepare(request: CreationPrepareRequest): CreationRunPrepared {
    if (this.active.size > 0) throw new AppError('BUSY', '已有章节共创任务正在运行，请等待完成或先取消。')
    const provider = this.provider(request.providerId)
    ensureWork(this.db, request.workId)
    if (request.kind === 'targeted-reviser') {
      const candidate = this.db.select().from(schema.creationCandidates).where(eq(schema.creationCandidates.id, request.candidateId!)).get()
      if (candidate === undefined) throw validation('候选稿不存在。')
      const selection = request.selection!
      if (selection.start < 0 || selection.end > candidate.contentText.length || selection.start >= selection.end) throw validation('修订选区无效，请重新选择候选中的文本。')
    }
    const manifest = this.classContext(request)
    const requestCount = request.kind === 'scene-drafter' ? request.sceneIds!.length : request.kind === 'review' || request.kind === 'memory-steward' ? 2 : 1
    const token = randomUUID()
    const expiresAt = Date.now() + CREATION_PREPARE_TTL_MS
    const prepared: PreparedRun = {
      request, providerId: provider.id, providerName: provider.name, model: provider.model, requestCount,
      targetLabel: this.targetLabel(request), manifest, expiresAt,
    }
    this.prepared.set(token, { ...prepared })
    for (const [key, value] of this.prepared) if (value.expiresAt <= Date.now()) this.prepared.delete(key)
    return {
      token, kind: request.kind, workId: request.workId, providerId: provider.id, providerName: provider.name, model: provider.model,
      requestCount, contextChars: manifest.totalChars, budgetChars: manifest.budgetChars, contextFingerprint: manifest.fingerprint,
      targetLabel: prepared.targetLabel, expiresAt,
      notes: ['AI 只返回候选稿、待核对线索或待确认提案，不会自动改正文或故事记忆。', '取消、网络失败或返回不合约时不会保存半截内容；只有返回的 JSON 无法解析时才会自动修复重试一次。', '费用由你配置的模型服务商计费，以服务商账单为准。'],
    }
  }

  /**
   * A4: render exactly the prompt text that a run would send, so the author can copy it into a
   * free web chat instead of paying for API tokens. Same builders as the runtime — no second copy.
   */
  previewPrompt(request: CreationPrepareRequest): CreationPromptPreview {
    const provider = this.provider(request.providerId)
    const manifest = this.classContext(request)
    const contextText = formatCreationContext(manifest)
    const parts: CreationPromptPreviewPart[] = []
    const notes: string[] = ['预览与实际发送使用同一套提示词构造器；在这里复制走的内容和付费跑一次时发给模型的一致。']
    if (request.kind === 'arc-planner' || request.kind === 'chapter-planner') {
      parts.push({ label: '规划建议（1 个请求）', text: this.plannerCatalog(request, manifest).prompt })
    } else if (request.kind === 'chapter-drafter') {
      const plan = getChapterPlanView(this.db, request.workId, request.chapterId!)
      parts.push({
        label: '整章正文（1 个请求）',
        text: joinPromptParts(buildChapterDrafterPrompt({
          chapterTitle: plan.chapterTitle, chapter: plan.plan, scenes: plan.scenes, contextText, referenceOutline: plan.referenceOutline,
        })),
      })
    } else if (request.kind === 'scene-drafter') {
      const plan = getChapterPlanView(this.db, request.workId, request.chapterId!)
      const sceneIds = request.sceneIds ?? []
      const frame: ChapterFrame = { chapterTitle: plan.chapterTitle, chapter: plan.plan, sceneTotal: sceneIds.length }
      sceneIds.forEach((sceneId, index) => {
        const scene = plan.scenes.find((item) => item.id === sceneId)
        if (scene === undefined) return
        const nextId = sceneIds[index + 1]
        const nextScene = nextId === undefined ? undefined : plan.scenes.find((item) => item.id === nextId)
        parts.push({
          label: `场景 ${index + 1}/${sceneIds.length} · ${scene.title}（1 个请求）`,
          text: joinPromptParts(buildSceneDrafterPrompt({
            frame, scene, contextText,
            state: { sceneIndex: index, previousTail: '', completed: [], nextScene: nextScene === undefined ? null : { title: nextScene.title, goal: nextScene.goal } },
          })),
        })
      })
      notes.push('逐场景模式下，第 2 个场景起「上一场景结尾原文」和「已完成场景落点」由运行时真实填入；预览里这两处为空，属于预期差异。')
    } else if (request.kind === 'review') {
      const candidate = this.db.select().from(schema.creationCandidates).where(eq(schema.creationCandidates.id, request.candidateId!)).get()
      if (candidate === undefined) throw validation('候选稿不存在。')
      for (const { skill, task } of REVIEW_SKILLS) {
        parts.push({ label: `审校 · ${skill === 'voice-guardian' ? '叙述口吻' : '去 AI 腔'}（1 个请求）`, text: buildReviewPrompt({ skillTask: task, candidateText: candidate.contentText, contextText }) })
      }
    } else if (request.kind === 'targeted-reviser') {
      const candidate = this.db.select().from(schema.creationCandidates).where(eq(schema.creationCandidates.id, request.candidateId!)).get()
      if (candidate === undefined) throw validation('候选稿不存在。')
      const selection = request.selection!
      parts.push({
        label: '定向修订（1 个请求）',
        text: buildRevisionPrompt({ instruction: request.instruction ?? '', selected: candidate.contentText.slice(selection.start, selection.end), fullText: candidate.contentText }),
      })
    } else {
      const join = ensureChapter(this.db, request.workId, request.chapterId!)
      const chapterText = candidateTextFromChapter(join.chapter.contentJson)
      parts.push({ label: '章节摘要（1/2）', text: buildMemorySummaryPrompt({ chapterTitle: join.chapter.title, chapterText }) })
      parts.push({
        label: '记忆提案与承接（2/2）',
        text: buildMemoryProposalPrompt({ chaptersText: `【第「${join.chapter.title}」章】\n${chapterText}`, contextText: formatCreationContext(manifest, true) }),
      })
    }
    return {
      kind: request.kind, providerId: provider.id, providerName: provider.name, model: provider.model,
      requestCount: parts.length, contextChars: manifest.totalChars, budgetChars: manifest.budgetChars,
      contextFingerprint: manifest.fingerprint, parts, notes,
    }
  }

  providerConfig(): CreationProviderConfig {
    const options = this.db.select({ id: schema.aiProviders.id, name: schema.aiProviders.name, model: schema.aiProviders.model }).from(schema.aiProviders).all()
    const globalProviderId = getActiveProviderId(this.db)
    const taskProviderId = getTaskProviderId(this.db, CREATION_TASK_KEY)
    return { options, globalProviderId, taskProviderId, effectiveProviderId: taskProviderId ?? globalProviderId }
  }

  setTaskProvider(providerId: string | null): { taskProviderId: string | null } {
    if (providerId !== null) {
      const exists = this.db.select({ id: schema.aiProviders.id }).from(schema.aiProviders).where(eq(schema.aiProviders.id, providerId)).get()
      if (exists === undefined) throw validation('所选模型服务已不存在，请重新选择。')
    }
    setTaskProviderId(this.db, CREATION_TASK_KEY, providerId, Date.now())
    return { taskProviderId: providerId }
  }

  /** A8: token totals recorded from vendor `usage` fields, per work. */
  tokenUsage(workId: string): CreationTokenUsage {
    const rows = this.db.select({
      promptTokens: schema.creationRuns.usagePromptTokens, completionTokens: schema.creationRuns.usageCompletionTokens,
      totalTokens: schema.creationRuns.usageTotalTokens, createdAt: schema.creationRuns.createdAt,
    }).from(schema.creationRuns).where(eq(schema.creationRuns.workId, workId)).all()
    let promptTokens = 0
    let completionTokens = 0
    let totalTokens = 0
    let runs = 0
    let lastRunAt: number | null = null
    for (const row of rows) {
      const prompt = row.promptTokens ?? 0
      const completion = row.completionTokens ?? 0
      const total = row.totalTokens ?? prompt + completion
      if (prompt + completion + total === 0) continue
      runs += 1
      promptTokens += prompt
      completionTokens += completion
      totalTokens += total
      if (lastRunAt === null || row.createdAt > lastRunAt) lastRunAt = row.createdAt
    }
    return { runs, promptTokens, completionTokens, totalTokens, lastRunAt }
  }

  start(token: string): CreationRunView {
    const prepared = this.prepared.get(token)
    if (prepared === undefined || prepared.expiresAt <= Date.now()) { this.prepared.delete(token); throw new AppError('STALE_PREPARE', '本次运行确认已失效，请重新确认。') }
    this.prepared.delete(token)
    if (this.active.size > 0) throw new AppError('BUSY', '已有章节共创任务正在运行，请等待完成或先取消。')
    const provider = this.provider(prepared.providerId)
    if (provider.id !== prepared.providerId || provider.model !== prepared.model || provider.baseUrl !== resolveAiProvider(this.db, prepared.providerId).baseUrl) throw new AppError('STALE_PREPARE', '模型服务配置已变化，请重新确认。')
    const manifest = this.classContext(prepared.request)
    if (manifest.fingerprint !== prepared.manifest.fingerprint) throw new AppError('STALE_PREPARE', '蓝图、故事记忆、候选或章节在确认后已变化，请重新确认。')
    const now = Date.now()
    const runId = randomUUID()
    this.db.insert(schema.creationRuns).values({
      id: runId, workId: prepared.request.workId, skill: prepared.request.kind, status: 'running', stage: '准备上下文', processed: 0, total: prepared.requestCount,
      scopeJson: JSON.stringify(runScope(prepared.request)), contextFingerprint: manifest.fingerprint, contextManifestJson: JSON.stringify(manifest),
      contextChars: manifest.totalChars, budgetChars: manifest.budgetChars, providerName: provider.name, model: provider.model,
      estimatedRequests: prepared.requestCount, createdAt: now, updatedAt: now,
    }).run()
    const controller = new AbortController()
    this.active.set(runId, { workId: prepared.request.workId, controller })
    this.emit(runId)
    void this.execute(runId, { ...prepared, providerId: provider.id, providerName: provider.name, model: provider.model, manifest }, provider, controller.signal)
    return this.getRun(runId)
  }

  cancel(runId: string): boolean {
    const active = this.active.get(runId)
    if (active === undefined) return false
    active.controller.abort()
    return true
  }

  getRun(id: string): CreationRunView {
    const row = this.db.select().from(schema.creationRuns).where(eq(schema.creationRuns.id, id)).get()
    if (row === undefined) throw new AppError('NOT_FOUND', '章节共创任务不存在。')
    return runView(row)
  }

  listRuns(workId: string): CreationRunView[] {
    return this.db.select().from(schema.creationRuns).where(eq(schema.creationRuns.workId, workId)).orderBy(desc(schema.creationRuns.createdAt)).all().map(runView)
  }

  private emit(runId: string): void {
    try { this.options.send(this.getRun(runId)) } catch { /* window may be closed */ }
  }

  private progress(runId: string, processed: number): void {
    const now = Date.now()
    this.db.update(schema.creationRuns).set({ processed, stage: `已完成 ${processed} 个请求`, updatedAt: now }).where(eq(schema.creationRuns.id, runId)).run()
    this.emit(runId)
  }

  private async ask(runId: string, provider: ResolvedProvider, prompt: string, signal: AbortSignal, responseFormat: 'json_object' | null = 'json_object', reasoningEnabledOverride?: boolean): Promise<string> {
    const result = await streamAiChat(this.options.fetchImpl, provider, prompt, {
      signal, onDelta: () => undefined, ...(responseFormat === 'json_object' ? { responseFormat } : {}),
      ...(reasoningEnabledOverride === undefined ? {} : { reasoningEnabledOverride }),
      onUsage: (usage) => {
        this.db.update(schema.creationRuns).set({ usagePromptTokens: usage.promptTokens, usageCompletionTokens: usage.completionTokens, usageTotalTokens: usage.totalTokens, updatedAt: Date.now() }).where(eq(schema.creationRuns.id, runId)).run()
      },
    })
    if (Buffer.byteLength(result.outputText, 'utf8') > CREATION_AI_MAX_RESPONSE_BYTES) throw validation('模型返回内容超过 2 MiB 上限，本次未保存任何内容。')
    return result.outputText
  }

  private async askObject(runId: string, provider: ResolvedProvider, prompt: string, signal: AbortSignal): Promise<Record<string, unknown>> {
    return parseJsonObject(await this.ask(runId, provider, prompt, signal, 'json_object'))
  }

  /**
   * A12: one repair round when the model returns broken JSON or a payload that fails the contract.
   * Still no silent retry for network/timeout errors, and no second repair attempt.
   */
  private async askValidated<T>(
    runId: string, provider: ResolvedProvider, prompt: string, signal: AbortSignal,
    schemaValue: { parse: (value: unknown) => T }, message: string, requirement: string,
  ): Promise<T> {
    const first = await this.ask(runId, provider, prompt, signal, 'json_object')
    try {
      return parseZod(schemaValue, parseJsonObject(first), message)
    } catch (error) {
      if (!(error instanceof AppError) || error.code !== 'VALIDATION_FAILED') throw error
      const repairPrompt = buildJsonRepairPrompt({ original: first, requirement })
      const second = await this.ask(runId, provider, repairPrompt, signal, 'json_object')
      try {
        return parseZod(schemaValue, parseJsonObject(second), message)
      } catch (repairError) {
        if (repairError instanceof AppError && repairError.code === 'VALIDATION_FAILED') throw validation(`${message}（已自动修复重试一次）`)
        throw repairError
      }
    }
  }

  private async askScene(runId: string, provider: ResolvedProvider, prompt: string, signal: AbortSignal): Promise<string> {
    try {
      return await this.ask(runId, provider, prompt, signal, null)
    } catch (error) {
      if (!(error instanceof AiClientError) || error.code !== 'empty') throw error
      const canDisableReasoning = provider.reasoningEnabled !== false && Object.keys(aiReasoningRequestFields(provider.baseUrl, provider.model, true)).length > 0
      if (!canDisableReasoning) throw error
      return this.ask(runId, provider, prompt + '\n\n上一次只返回了思考过程，没有返回场景正文。这一次请直接输出场景候选正文纯文本，不要只思考、不要解释。', signal, null, false)
    }
  }

  private completeRun(txDb: Db, runId: string, now: number, total: number): void {
    txDb.update(schema.creationRuns).set({ status: 'completed', stage: '已完成', processed: total, total, updatedAt: now, finishedAt: now }).where(eq(schema.creationRuns.id, runId)).run()
  }

  private plannerCatalog(request: CreationPrepareRequest, manifest: CreationContextManifest): {
    targetKind: 'arc' | 'chapter'
    prompt: string
    threadRows: Array<{ id: string; name: string; type: string; status: string }>
    entityRows: Array<{ id: string; name: string }>
    threadById: Map<string, { id: string; name: string; type: string; status: string }>
    threadByName: Map<string, { id: string; name: string; type: string; status: string }>
    entityById: Map<string, { id: string; name: string }>
    entityByName: Map<string, { id: string; name: string }>
  } {
    const targetKind = request.kind === 'arc-planner' ? 'arc' : 'chapter'
    const threadRows = this.db.select({ id: schema.plotThreads.id, name: schema.plotThreads.name, type: schema.plotThreads.type, status: schema.plotThreads.status }).from(schema.plotThreads).where(eq(schema.plotThreads.workId, request.workId)).all()
    const entityRows = this.db.select({ id: schema.settingEntities.id, name: schema.settingEntities.name }).from(schema.settingEntities).where(eq(schema.settingEntities.workId, request.workId)).all()
    const threadById = new Map(threadRows.map((row) => [row.id, row]))
    const threadByName = new Map(threadRows.map((row) => [row.name, row]))
    const entityById = new Map(entityRows.map((row) => [row.id, row]))
    const entityByName = new Map(entityRows.map((row) => [row.name, row]))
    const threadExample = '[{"threadId":"真实 threadId","intent":"advance"|"resolve"}]'
    const fields = targetKind === 'arc'
      ? 'goal, conflict, turns(字符串数组), threads(' + threadExample + '), taboos(字符串数组)'
      : 'goal, pov, timeLabel, place, entryState, targetWords(整数或null), mustHappen(字符串数组), mustNotHappen(字符串数组), threads(' + threadExample + '), endHook, scenes([{title,goal,obstacle,turn,result,targetWords,entityIds:["真实实体ID"],threads:' + threadExample + '}])'
    const threadCatalog = threadRows.length === 0 ? '（当前作品尚无情节线或伏笔；threads 只能返回 []）' : threadRows.map((row) => '- threadId=' + row.id + ' | 名称=' + row.name + ' | ' + (row.type === 'foreshadowing' ? '伏笔' : '情节线')).join('\n')
    const entityCatalog = entityRows.length === 0 ? '（当前作品尚无设定实体；scenes.entityIds 只能返回 []）' : entityRows.map((row) => '- ' + row.id + ' | ' + row.name).join('\n')
    const prompt = buildPlannerPrompt({
      targetKind,
      schemaHint: [
        '你是中文长篇小说的结构化规划助手。只提出候选建议，由作者决定是否采用；不能声称已修改任何蓝图。',
        '任务：为' + (targetKind === 'arc' ? '卷弧线规划' : '章节蓝图') + '提出建议。',
        '只输出一个 JSON 对象，不要 Markdown、解释或额外文字：{"schemaVersion":1,"proposals":[{"field":"...","value":...,"rationale":"..."}]}',
        '可用字段：' + fields + '。只使用这些字段；每个字段至多一条建议；没有把握就返回空 proposals。',
        'threads 只能引用下方目录中的真实 threadId，intent 只能是 advance 或 resolve；scenes.entityIds 只能引用下列真实实体 ID。不要用名称代替 ID，不要编造不存在的 ID。',
      ].join('\n\n'),
      threadCatalog: '可用情节线与伏笔目录：\n' + threadCatalog,
      entityCatalog: '可用设定实体目录：\n' + entityCatalog,
      contextText: formatCreationContext(manifest),
    })
    return { targetKind, prompt, threadRows, entityRows, threadById, threadByName, entityById, entityByName }
  }

  private async runPlanner(runId: string, prepared: PreparedRun, provider: ResolvedProvider, signal: AbortSignal): Promise<void> {
    const { request, manifest } = prepared
    const { targetKind, prompt, threadById, threadByName, entityById, entityByName } = this.plannerCatalog(request, manifest)
    const targetId = targetKind === 'arc' ? request.volumeId! : request.chapterId!
    const parsed = await this.askValidated(runId, provider, prompt, signal, creationPlanAiResponseSchema, '模型返回的规划建议不符合约定，本次未保存任何建议。', 'JSON 形状必须是 {"schemaVersion":1,"proposals":[{"field":"...","value":...,"rationale":"..."}]}，field 只能取自任务说明的可用字段，value 必须符合该字段的类型。')
    if (parsed.schemaVersion !== 1) throw validation('模型返回缺少 schemaVersion: 1。')
    const normalizeThreadList = (rawValue: unknown): Array<{ threadId: string; intent: 'advance' | 'resolve'; note?: string }> => {
      const rawItems: unknown[] = Array.isArray(rawValue) ? rawValue : typeof rawValue === 'string' ? rawValue.split(/\r?\n|[,，;；]+/u).map((item) => item.trim()).filter(Boolean) : []
      const normalized = new Map<string, { threadId: string; intent: 'advance' | 'resolve'; note?: string }>()
      for (const rawItem of rawItems) {
        let rawId: string
        let rawIntent = ''
        let note = ''
        if (typeof rawItem === 'string') {
          const parts = rawItem.split('|').map((part) => part.trim())
          rawId = parts[0] ?? ''
          if (parts.length > 1) rawIntent = parts[1] ?? ''
          if (parts.length > 2) note = parts.slice(2).join('|').trim()
          if (!threadById.has(rawId) && !threadByName.has(rawId)) {
            const suffixed = /^(.*?)(?:[（(]\s*|\s+)(回收|resolve|推进|advance)\s*[）)]?$/iu.exec(rawItem.trim())
            rawId = suffixed === null ? rawItem.trim() : suffixed[1]!.trim()
            if (suffixed !== null) rawIntent = suffixed[2]!
          }
        } else if (rawItem !== null && typeof rawItem === 'object' && !Array.isArray(rawItem)) {
          const record = rawItem as Record<string, unknown>
          rawId = typeof record.threadId === 'string' ? record.threadId.trim() : typeof record.name === 'string' ? record.name.trim() : typeof record.id === 'string' ? record.id.trim() : ''
          rawIntent = typeof record.intent === 'string' ? record.intent : typeof record.action === 'string' ? record.action : ''
          note = typeof record.note === 'string' ? record.note.trim() : ''
        } else continue
        const thread = threadById.get(rawId) ?? threadByName.get(rawId)
        if (thread === undefined) continue
        const intent: 'advance' | 'resolve' = /resolve|回收/i.test(rawIntent) ? 'resolve' : 'advance'
        normalized.set(thread.id, { threadId: thread.id, intent, ...(note === '' ? {} : { note: note.slice(0, 500) }) })
      }
      return Array.from(normalized.values()).slice(0, 100)
    }
    const normalizeEntityIds = (rawValue: unknown): string[] => {
      const rawItems: unknown[] = Array.isArray(rawValue) ? rawValue : typeof rawValue === 'string' ? rawValue.split(/[,，、;；\s]+/u) : []
      const result: string[] = []
      for (const rawItem of rawItems) {
        if (typeof rawItem !== 'string') continue
        const key = rawItem.trim()
        const entity = entityById.get(key) ?? entityByName.get(key)
        if (entity !== undefined && !result.includes(entity.id)) result.push(entity.id)
      }
      return result.slice(0, 100)
    }
    const normalizeProposal = (item: (typeof parsed.proposals)[number]): (typeof parsed.proposals)[number] => {
      let value = item.value
      if (item.field === 'threads') value = normalizeThreadList(value)
      else if (targetKind === 'chapter' && item.field === 'scenes' && Array.isArray(value)) {
        value = value.map((scene) => {
          if (scene === null || typeof scene !== 'object' || Array.isArray(scene)) return scene
          const record = scene as Record<string, unknown>
          return { ...record, entityIds: normalizeEntityIds(record.entityIds), threads: normalizeThreadList(record.threads) }
        })
      }
      return { ...item, value }
    }
    const accepted: Array<{ field: string; value: unknown; rationale: string }> = []
    for (const item of parsed.proposals.map(normalizeProposal)) {
      if (targetKind === 'arc') {
        const field = item.field as keyof typeof creationArcFieldsSchema.shape
        const schemaField = creationArcFieldsSchema.shape[field]
        if (schemaField === undefined) throw validation('模型返回了不支持的弧线字段：' + item.field)
        const value = parseZod<unknown>(schemaField, item.value, '模型返回的 ' + item.field + ' 值无效，整次规划建议未保存。')
        accepted.push({ field: item.field, value, rationale: item.rationale ?? '' })
      } else if (item.field === 'scenes') {
        if (!Array.isArray(item.value) || item.value.length < 1 || item.value.length > 60) throw validation('模型返回的场景计划为空或数量不合法，整次规划建议未保存。')
        const value = item.value.map((scene) => parseZod(creationSceneFieldsSchema, scene, '模型返回的场景计划无效，整次规划建议未保存。'))
        accepted.push({ field: item.field, value, rationale: item.rationale ?? '' })
      } else {
        const field = item.field as keyof typeof creationChapterFieldsSchema.shape
        const schemaField = creationChapterFieldsSchema.shape[field]
        if (schemaField === undefined) throw validation('模型返回了不支持的章节字段：' + item.field)
        const value = parseZod<unknown>(schemaField, item.value, '模型返回的 ' + item.field + ' 值无效，整次规划建议未保存。')
        accepted.push({ field: item.field, value, rationale: item.rationale ?? '' })
      }
    }
    const now = Date.now()
    this.db.transaction((tx) => {
      const txDb = tx as unknown as Db
      for (const item of accepted) {
        txDb.insert(schema.creationPlanProposals).values({
          id: randomUUID(), workId: request.workId, runId, targetKind, targetId, field: item.field,
          valueJson: JSON.stringify(item.value), rationale: item.rationale, status: 'pending', createdAt: now,
        }).run()
      }
      this.completeRun(txDb, runId, now, prepared.requestCount)
    })
  }

  private async runSceneDrafter(runId: string, prepared: PreparedRun, provider: ResolvedProvider, signal: AbortSignal): Promise<void> {
    const { request, manifest } = prepared
    const plan = getChapterPlanView(this.db, request.workId, request.chapterId!)
    if (plan.plan === null || plan.plan.status !== 'locked') throw validation('蓝图未锁定，不能起草场景候选。')
    const contextText = formatCreationContext(manifest)
    const sceneIds = request.sceneIds!
    const frame: ChapterFrame = { chapterTitle: plan.chapterTitle, chapter: plan.plan, sceneTotal: sceneIds.length }
    const results: Array<{ sceneId: string; sceneTitle: string; text: string }> = []
    const completed: Array<{ title: string; result: string }> = []
    let previousTail = ''
    let processed = 0
    for (const [index, sceneId] of sceneIds.entries()) {
      const scene = plan.scenes.find((item) => item.id === sceneId)
      if (scene === undefined) throw validation('场景不存在或已被删除。')
      const nextId = sceneIds[index + 1]
      const nextScene = nextId === undefined ? undefined : plan.scenes.find((item) => item.id === nextId)
      const prompt = joinPromptParts(buildSceneDrafterPrompt({
        frame,
        scene,
        state: {
          sceneIndex: index,
          previousTail,
          completed: [...completed],
          nextScene: nextScene === undefined ? null : { title: nextScene.title, goal: nextScene.goal },
        },
        contextText,
      }))
      const raw = await this.askScene(runId, provider, prompt, signal)
      const text = sceneTextFromAiOutput(raw)
      if (text.length === 0) throw validation('模型返回了空候选，本次未保存任何候选。')
      if (countCreationChars(text) > 50000) throw validation('场景候选超过 50,000 字上限，本次未保存任何候选。')
      results.push({ sceneId, sceneTitle: scene.title, text })
      completed.push({ title: scene.title, result: scene.result })
      previousTail = tailOf(text)
      processed += 1
      this.progress(runId, processed)
    }
    const now = Date.now()
    this.db.transaction((tx) => {
      const txDb = tx as unknown as Db
      for (const result of results) {
        txDb.insert(schema.creationCandidates).values({
          id: randomUUID(), workId: request.workId, chapterId: request.chapterId!, kind: 'scene', sceneId: result.sceneId,
          sceneTitleSnapshot: result.sceneTitle, version: nextCandidateVersion(txDb, request.chapterId!, 'scene', result.sceneId),
          contentText: result.text, originSkill: 'scene-drafter', status: 'active', runId, planVersion: plan.plan!.version,
          contextFingerprint: manifest.fingerprint, providerName: provider.name, model: provider.model, createdAt: now, updatedAt: now,
        }).run()
      }
      this.completeRun(txDb, runId, now, prepared.requestCount)
    })
  }

  /**
   * A3: one request for the whole chapter (default path). Scene-level drafting stays available
   * as the optional "逐场景打磨" mode.
   */
  private async runChapterDrafter(runId: string, prepared: PreparedRun, provider: ResolvedProvider, signal: AbortSignal): Promise<void> {
    const { request, manifest } = prepared
    const plan = getChapterPlanView(this.db, request.workId, request.chapterId!)
    const prompt = joinPromptParts(buildChapterDrafterPrompt({
      chapterTitle: plan.chapterTitle,
      chapter: plan.plan,
      scenes: plan.scenes,
      contextText: formatCreationContext(manifest),
      referenceOutline: plan.referenceOutline,
    }))
    const raw = await this.askScene(runId, provider, prompt, signal)
    const text = sceneTextFromAiOutput(raw)
    if (text.length === 0) throw validation('模型返回了空候选，本次未保存任何候选。')
    if (countCreationChars(text) > 50000) throw validation('章节候选超过 50,000 字上限，本次未保存任何候选。')
    const now = Date.now()
    this.db.transaction((tx) => {
      const txDb = tx as unknown as Db
      txDb.insert(schema.creationCandidates).values({
        id: randomUUID(), workId: request.workId, chapterId: request.chapterId!, kind: 'chapter', sceneId: null,
        sceneTitleSnapshot: `整章 · ${plan.chapterTitle}`, version: nextCandidateVersion(txDb, request.chapterId!, 'chapter', null),
        contentText: text, originSkill: 'chapter-drafter', status: 'active', runId,
        planVersion: plan.plan === null ? null : plan.plan.version, contextFingerprint: manifest.fingerprint,
        providerName: provider.name, model: provider.model, createdAt: now, updatedAt: now,
      }).run()
      this.completeRun(txDb, runId, now, prepared.requestCount)
    })
  }

  private async runReview(runId: string, prepared: PreparedRun, provider: ResolvedProvider, signal: AbortSignal): Promise<void> {
    const candidate = this.db.select().from(schema.creationCandidates).where(eq(schema.creationCandidates.id, prepared.request.candidateId!)).get()
    if (candidate === undefined || candidate.status !== 'active') throw validation('只能审校尚未定稿的候选稿。')
    const context = formatCreationContext(prepared.manifest)
    const skills = REVIEW_SKILLS
    const findings: Array<{ skill: 'voice-guardian' | 'de-ai-prose-editor'; item: { category: string; title: string; explanation: string; suggestion?: string; quote: string } }> = []
    let dropped = 0
    let processed = 0
    for (const { skill, task } of skills) {
      const prompt = buildReviewPrompt({
        skillTask: [
          '你是中文长篇小说审校助手。只给作者待核对的 AI 线索，不是事实结论或硬矛盾；不要自动改稿。',
          `审校任务：${task}`,
          '输出 JSON：{"schemaVersion":1,"findings":[{"category":"...","title":"...","explanation":"...","suggestion":"...","quote":"必须从候选正文逐字引用的一段"}]}。没有发现就返回空数组；不要编造引句。',
          'category 仅可用 voice,pov,tense,forbidden-phrase,cliche,repetition,summary-tone,over-explanation,metaphor,coincidence,character,continuity,transition,other。',
        ].join('\n'),
        candidateText: candidate.contentText,
        contextText: context,
      })
      const parsed = await this.askValidated(runId, provider, prompt, signal, creationReviewAiResponseSchema, '模型返回的审校结果不符合约定，本次未保存任何线索。', 'JSON 形状必须是 {"schemaVersion":1,"findings":[{"category":"...","title":"...","explanation":"...","suggestion":"...","quote":"..."}]}，category 只能取给定枚举。')
      for (const item of parsed.findings) {
        // A7: 一条引句对不上只丢弃这一条，不让整批线索一起失败。
        if (candidate.contentText.indexOf(item.quote) < 0) { dropped += 1; continue }
        findings.push({ skill, item })
      }
      processed += 1
      this.progress(runId, processed)
    }
    const now = Date.now()
    this.db.transaction((tx) => {
      const txDb = tx as unknown as Db
      for (const { skill, item } of findings) {
        const start = candidate.contentText.indexOf(item.quote)
        txDb.insert(schema.creationReviewFindings).values({
          id: randomUUID(), workId: candidate.workId, chapterId: candidate.chapterId, candidateId: candidate.id, runId, skill,
          category: item.category, title: item.title, explanation: item.explanation, suggestion: item.suggestion ?? '', quoteText: item.quote,
          quoteStart: start, quoteEnd: start + item.quote.length, status: 'open', note: '', createdAt: now, updatedAt: now,
        }).run()
      }
      this.completeRun(txDb, runId, now, prepared.requestCount)
      if (dropped > 0) txDb.update(schema.creationRuns).set({ stage: `已完成（${dropped} 条引句无法定位，已逐条丢弃）` }).where(eq(schema.creationRuns.id, runId)).run()
    })
  }

  private async runTargetedRevision(runId: string, prepared: PreparedRun, provider: ResolvedProvider, signal: AbortSignal): Promise<void> {
    const request = prepared.request
    const candidate = this.db.select().from(schema.creationCandidates).where(eq(schema.creationCandidates.id, request.candidateId!)).get()
    if (candidate === undefined || candidate.status !== 'active') throw validation('只能修订尚未定稿的候选稿。')
    const selection = request.selection!
    if (selection.start < 0 || selection.end > candidate.contentText.length || selection.start >= selection.end) throw validation('修订选区无效，请重新选择。')
    const selected = candidate.contentText.slice(selection.start, selection.end)
    const prompt = buildRevisionPrompt({ instruction: request.instruction ?? '', selected, fullText: candidate.contentText })
    const parsed = await this.askValidated(runId, provider, prompt, signal, creationRevisionAiResponseSchema, '模型返回的修订候选不符合约定，本次未保存修订。', 'JSON 形状必须是 {"schemaVersion":1,"replacement":"替换后的文本","rationale":"..."}。')
    if (parsed.schemaVersion !== 1) throw validation('模型返回缺少 schemaVersion: 1。')
    let nextText: string
    try { nextText = applySelectionRevision(candidate.contentText, selection, parsed.replacement) } catch (error) { throw validation(error instanceof Error ? error.message : '修订候选无效。') }
    const now = Date.now()
    this.db.transaction((tx) => {
      const txDb = tx as unknown as Db
      txDb.insert(schema.creationCandidates).values({
        id: randomUUID(), workId: candidate.workId, chapterId: candidate.chapterId, kind: candidate.kind, sceneId: candidate.sceneId,
        sceneTitleSnapshot: candidate.sceneTitleSnapshot, version: nextCandidateVersion(txDb, candidate.chapterId, candidate.kind, candidate.sceneId),
        contentText: nextText, originSkill: 'targeted-reviser', status: 'active', runId, parentCandidateId: candidate.id,
        planVersion: candidate.planVersion, contextFingerprint: prepared.manifest.fingerprint, providerName: provider.name, model: provider.model,
        createdAt: now, updatedAt: now,
      }).run()
      this.completeRun(txDb, runId, now, prepared.requestCount)
    })
  }

  private async runMemory(runId: string, prepared: PreparedRun, provider: ResolvedProvider, signal: AbortSignal): Promise<void> {
    const { request, manifest } = prepared
    const join = ensureChapter(this.db, request.workId, request.chapterId!)
    const chapter = join.chapter
    const chapterText = candidateTextFromChapter(chapter.contentJson)
    let processed = 0
    const summaryPrompt = buildMemorySummaryPrompt({ chapterTitle: chapter.title, chapterText })
    const summaryParsed = await this.askValidated(runId, provider, summaryPrompt, signal, creationSummaryAiResponseSchema, '模型返回的摘要提案不符合约定，本次未保存任何提案。', 'JSON 形状必须是 {"schemaVersion":1,"summary":"不超过 4000 字的本章摘要"}。')
    processed += 1
    this.progress(runId, processed)
    const proposalPrompt = buildMemoryProposalPrompt({ chaptersText: `【第「${chapter.title}」章】\n${chapterText}`, contextText: formatCreationContext(manifest, true) })
    const changesRaw = await this.ask(runId, provider, proposalPrompt, signal, 'json_object')
    const changes = parseZod(creationMemoryAiResponseSchema, normalizeMemoryChanges(parseJsonObject(changesRaw)), '模型返回的记忆提案不符合约定，本次未保存任何提案。')
    const evidenceFor = (quotes: string[]): CreationMemoryEvidence[] => quotes.map((quote) => {
      if (chapterText.indexOf(quote) < 0) throw validation('模型返回的记忆提案引句无法在定稿正文中定位，本次未保存任何提案。')
      return { chapterId: chapter.id, quote }
    })
    const rawProposals = changes.proposals.map((proposal) => {
      if (proposal.operation === 'update' && (proposal.targetId === undefined || proposal.targetId === '')) throw validation('更新类记忆提案缺少目标。')
      if (proposal.operation === 'create' && proposal.targetId !== undefined) throw validation('新建类记忆提案不应带目标 id。')
      return { ...proposal, evidence: evidenceFor(proposal.quotes ?? []) }
    })
    const now = Date.now()
    this.db.transaction((tx) => {
      const txDb = tx as unknown as Db
      txDb.insert(schema.creationMemoryProposals).values({
        id: randomUUID(), workId: request.workId, chapterId: chapter.id, runId, kind: 'summary', operation: 'create', targetId: null,
        payloadJson: JSON.stringify({ content: summaryParsed.summary }), baseSnapshotJson: null, evidenceJson: JSON.stringify([]), rationale: '',
        sourceChapterUpdatedAt: chapter.updatedAt, status: 'pending', createdAt: now, updatedAt: now,
      }).run()
      for (const proposal of rawProposals) {
        txDb.insert(schema.creationMemoryProposals).values({
          id: randomUUID(), workId: request.workId, chapterId: chapter.id, runId, kind: proposal.kind, operation: proposal.operation,
          targetId: proposal.targetId ?? null, payloadJson: JSON.stringify(proposal.payload), baseSnapshotJson: null,
          evidenceJson: JSON.stringify(proposal.evidence), rationale: proposal.rationale ?? '', sourceChapterUpdatedAt: chapter.updatedAt,
          status: 'pending', createdAt: now, updatedAt: now,
        }).run()
      }
      const existing = txDb.select({ id: schema.creationCarryPacks.id }).from(schema.creationCarryPacks).where(eq(schema.creationCarryPacks.sourceChapterId, chapter.id)).get()
      if (existing === undefined && changes.carry.length > 0) {
        const items = changes.carry.map((item) => ({ id: randomUUID(), kind: item.kind, text: item.text, sourceRefs: item.sourceRefs ?? [], include: true, edited: false }))
        txDb.insert(schema.creationCarryPacks).values({ id: randomUUID(), workId: request.workId, sourceChapterId: chapter.id, runId, itemsJson: JSON.stringify(items), version: 1, sourceChapterUpdatedAt: chapter.updatedAt, createdAt: now, updatedAt: now }).run()
      }
      this.completeRun(txDb, runId, now, prepared.requestCount)
    })
  }

  private async execute(runId: string, prepared: PreparedRun, provider: ResolvedProvider, signal: AbortSignal): Promise<void> {
    try {
      if (prepared.request.kind === 'arc-planner' || prepared.request.kind === 'chapter-planner') await this.runPlanner(runId, prepared, provider, signal)
      else if (prepared.request.kind === 'chapter-drafter') await this.runChapterDrafter(runId, prepared, provider, signal)
      else if (prepared.request.kind === 'scene-drafter') await this.runSceneDrafter(runId, prepared, provider, signal)
      else if (prepared.request.kind === 'review') await this.runReview(runId, prepared, provider, signal)
      else if (prepared.request.kind === 'targeted-reviser') await this.runTargetedRevision(runId, prepared, provider, signal)
      else await this.runMemory(runId, prepared, provider, signal)
      // A9: a temporary inline provider choice is written back to this feature's config only after success.
      if (prepared.request.providerId !== undefined && prepared.request.providerId !== '') {
        setTaskProviderId(this.db, CREATION_TASK_KEY, provider.id, Date.now())
      }
    } catch (error) {
      const aborted = signal.aborted || (error instanceof Error && (error.name === 'AbortError' || error.message.includes('取消')))
      const finished = Date.now()
      this.db.update(schema.creationRuns).set({
        status: aborted ? 'cancelled' : 'failed', stage: aborted ? '已取消' : '失败',
        errorCode: aborted ? 'cancelled' : error instanceof AppError ? error.code : 'AI_REQUEST_FAILED',
        errorMessage: aborted ? '任务已取消，本次没有保存任何候选、线索或提案。' : (error instanceof Error ? error.message.slice(0, 300) : '任务失败，未保存任何内容。'),
        updatedAt: finished, finishedAt: finished,
      }).where(eq(schema.creationRuns.id, runId)).run()
    } finally {
      this.active.delete(runId)
      this.emit(runId)
    }
  }
}
