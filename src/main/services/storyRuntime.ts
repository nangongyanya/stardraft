import { createHash, randomUUID } from 'node:crypto'
import { and, eq, isNull, asc, desc } from 'drizzle-orm'
import * as schema from '../db/schema'
import type { Db } from '../db/repositories'
import { AppError, validation } from '../errors'
import { streamAiChat, type AiFetch } from './ai/client'
import { getActiveProviderId, getTaskProviderId, resolveAiProvider, resolveTaskProviderId, setTaskProviderId, type ResolvedProvider } from './ai/providers'
import { normalizeStoryText, findStoryQuote, plainTextFromPm } from '@core/story-evidence'
import { STORY_RULE_SET_VERSION } from '@core/story-rules'
import type { StoryRunEvent, StoryRunPrepareView, StoryRunRequest, StoryRunView } from '@shared/story'
import type { CreationProviderConfig } from '@shared/creation'
import { storySummaryFingerprint } from './story'
import { getStoryRevision } from './storyRevision'

interface RuntimeOptions { fetchImpl: AiFetch; send: (event: StoryRunEvent) => void }
interface ActiveRun { workId: string; controller: AbortController }
interface PreparedRun {
  request: StoryRunRequest
  provider: ResolvedProvider
  chapters: schema.ChapterRow[]
  parentReportId: string | null
  fingerprint: string
  expiresAt: number
}

export const STORY_AI_MAX_RESPONSE_BYTES = 2 * 1024 * 1024
export const STORY_AI_MAX_INPUT_CHARS = 60_000
export const STORY_AI_MAX_SUMMARY_INPUT_CHARS = 80_000
export const STORY_PREPARE_TTL_MS = 5 * 60 * 1000
/** A9: settings 表里故事圣经的功能级服务商绑定键。 */
export const STORY_TASK_KEY = 'story'
const MAX_PROPOSALS_PER_CHAPTER = 80
const MAX_TIPS_PER_CHAPTER = 30

function runView(row: schema.StoryRunRow): StoryRunView {
  return { id: row.id, workId: row.workId, skill: row.skill as StoryRunView['skill'], mode: row.mode as StoryRunView['mode'], status: row.status as StoryRunView['status'], stage: row.stage, processed: row.processed, total: row.total, providerName: row.providerName, model: row.model, errorMessage: row.errorMessage, interrupted: row.interrupted === 1, createdAt: row.createdAt, finishedAt: row.finishedAt }
}

function parseJsonObject(text: string): Record<string, unknown> {
  const trimmed = text.trim()
  const fenced = /^```(?:json)?\s*\n([\s\S]*?)\n```$/i.exec(trimmed)
  const raw = fenced ? fenced[1]! : trimmed
  let parsed: unknown
  try { parsed = JSON.parse(raw) } catch { throw validation('模型没有返回合法的 JSON，本次未保存任何候选或草稿。') }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) throw validation('模型返回格式不符合故事圣经约定，本次未保存任何内容。')
  return parsed as Record<string, unknown>
}

function requireSchemaVersion(parsed: Record<string, unknown>): void {
  if (parsed.schemaVersion !== 1) throw validation('模型返回格式不符合故事圣经约定（缺少 schemaVersion: 1），本次未保存任何内容。')
}

function validText(value: unknown, max: number): value is string {
  return typeof value === 'string' && value.trim() !== '' && value.length <= max
}

function chapterPlain(chapter: schema.ChapterRow): string {
  try { return normalizeStoryText(plainTextFromPm(JSON.parse(chapter.contentJson))) } catch { return '' }
}

export class StoryBibleRuntime {
  private readonly active = new Map<string, ActiveRun>()
  private readonly prepared = new Map<string, PreparedRun>()
  constructor(private readonly db: Db, private readonly options: RuntimeOptions) {}

  recoverInterrupted(now: number): void {
    this.db.update(schema.storyRuns).set({ status: 'failed', stage: 'interrupted', errorCode: 'interrupted', errorMessage: '应用上次退出，本次任务已中断；没有自动重试。', interrupted: 1, updatedAt: now, finishedAt: now }).where(eq(schema.storyRuns.status, 'running')).run()
  }

  private provider(): ResolvedProvider {
    // A9: 故事圣经有自己的功能级服务商绑定；未绑定时继承全局默认，行为与旧版一致。
    const id = resolveTaskProviderId(this.db, STORY_TASK_KEY)
    if (id === null) throw new AppError('AI_NOT_CONFIGURED', '尚未配置可用的模型服务。请先在「AI 助手 → 服务与模板」添加配置。')
    try { return resolveAiProvider(this.db, id) } catch (error) { throw new AppError('AI_NOT_CONFIGURED', error instanceof Error ? error.message : 'AI 服务不可用。') }
  }

  /** A9: 读取故事圣经当前可用服务商与绑定状态。 */
  providerConfig(): CreationProviderConfig {
    const rows = this.db.select({ id: schema.aiProviders.id, name: schema.aiProviders.name, model: schema.aiProviders.model }).from(schema.aiProviders).orderBy(asc(schema.aiProviders.name)).all()
    const taskProviderId = getTaskProviderId(this.db, STORY_TASK_KEY)
    const globalProviderId = getActiveProviderId(this.db)
    return {
      options: rows.map((row) => ({ id: row.id, name: row.name, model: row.model })),
      globalProviderId,
      taskProviderId,
      effectiveProviderId: taskProviderId ?? globalProviderId,
    }
  }

  /** A9: 随用随切；null 表示恢复"跟随全局默认"。 */
  setTaskProvider(providerId: string | null): { taskProviderId: string | null } {
    if (providerId !== null) {
      const exists = this.db.select({ id: schema.aiProviders.id }).from(schema.aiProviders).where(eq(schema.aiProviders.id, providerId)).get()
      if (exists === undefined) throw validation('所选模型服务已不存在，请重新选择。')
    }
    setTaskProviderId(this.db, STORY_TASK_KEY, providerId, Date.now())
    return { taskProviderId: providerId }
  }

  private getRun(id: string): StoryRunView {
    const row = this.db.select().from(schema.storyRuns).where(eq(schema.storyRuns.id, id)).get()
    if (row === undefined) throw new AppError('NOT_FOUND', '故事圣经任务不存在。')
    return runView(row)
  }

  private emit(id: string): void {
    this.options.send(this.getRun(id))
  }

  private chapters(workId: string): schema.ChapterRow[] {
    const rows: schema.ChapterRow[] = []
    const vols = this.db.select().from(schema.volumes).where(and(eq(schema.volumes.workId, workId), isNull(schema.volumes.deletedAt))).orderBy(asc(schema.volumes.sortOrder)).all()
    for (const volume of vols) rows.push(...this.db.select().from(schema.chapters).where(and(eq(schema.chapters.volumeId, volume.id), isNull(schema.chapters.deletedAt))).orderBy(asc(schema.chapters.sortOrder)).all())
    return rows
  }

  private latestLocalContinuityReportId(workId: string): string | null {
    const row = this.db.select({ id: schema.storyReports.id }).from(schema.storyReports)
      .where(and(eq(schema.storyReports.workId, workId), eq(schema.storyReports.skill, 'continuity-auditor'), eq(schema.storyReports.mode, 'local')))
      .orderBy(desc(schema.storyReports.createdAt)).limit(1).get()
    return row?.id ?? null
  }

  private fingerprint(request: StoryRunRequest, provider: ResolvedProvider, chapters: schema.ChapterRow[], parentReportId: string | null): string {
    return createHash('sha256').update(JSON.stringify({
      skill: request.skill,
      provider: { id: provider.id, name: provider.name, baseUrl: provider.baseUrl, model: provider.model },
      parentReportId,
      chapters: chapters.map((chapter) => [chapter.id, chapter.updatedAt, chapter.contentJson]),
    }), 'utf8').digest('hex')
  }

  private summarySelection(workId: string, picked: schema.ChapterRow[]): { targetKind: 'chapter' | 'volume'; targetId: string; chapters: schema.ChapterRow[] } {
    if (picked.length === 1) return { targetKind: 'chapter', targetId: picked[0]!.id, chapters: picked }
    const volumeIds = new Set(picked.map((chapter) => chapter.volumeId))
    if (volumeIds.size !== 1) throw validation('摘要一次只支持一章，或同一卷的全部章节；请缩小范围后重试。')
    const volumeId = picked[0]!.volumeId
    const all = this.chapters(workId).filter((chapter) => chapter.volumeId === volumeId)
    if (all.length !== picked.length) throw validation('生成卷摘要时需选择该卷的全部当前章节，避免覆盖范围不清；未自动截断。')
    return { targetKind: 'volume', targetId: volumeId, chapters: all.slice().sort((a, b) => picked.findIndex((chapter) => chapter.id === a.id) - picked.findIndex((chapter) => chapter.id === b.id)) }
  }

  prepare(request: StoryRunRequest): StoryRunPrepareView {
    if (!['canon-extractor', 'continuity-auditor', 'thread-auditor', 'memory-steward'].includes(request.skill)) throw validation('不支持的故事圣经任务。')
    if (!request.useAi) throw validation('此入口仅用于 AI 任务；本地规则审查不需要 AI。')
    if (request.skill === 'thread-auditor') throw validation('伏笔审查为本地规则，不需要 AI。')
    if (this.active.size > 0) throw new AppError('CONFLICT', '已有故事圣经任务正在运行，请等待完成或先取消。')
    const work = this.db.select({ id: schema.works.id }).from(schema.works).where(eq(schema.works.id, request.workId)).get()
    if (work === undefined) throw validation('作品不存在。')
    const provider = this.provider()
    const chapters = this.chapters(request.workId)
    const picked = chapters.filter((chapter) => request.chapterIds.includes(chapter.id))
    if (picked.length === 0) throw validation('请选择至少一章。')
    if (picked.length !== request.chapterIds.length) throw validation('所选章节中包含不存在或已删除的章节，请刷新后重新选择。')
    let parentReportId: string | null = null
    let summaryChapters = picked
    if (request.skill === 'memory-steward') {
      const selection = this.summarySelection(request.workId, picked)
      summaryChapters = selection.chapters
    } else if (request.skill === 'continuity-auditor') {
      parentReportId = this.latestLocalContinuityReportId(request.workId)
      if (parentReportId === null) throw validation('请先运行本地规则审查并保存报告，再添加 AI 线索；AI 线索不能替代确定性结论。')
    }
    let totalChars = 0
    for (const chapter of summaryChapters) {
      const length = chapterPlain(chapter).length
      totalChars += length
      if (length > STORY_AI_MAX_INPUT_CHARS) throw validation(`第「${chapter.title}」超过单章输入上限（${STORY_AI_MAX_INPUT_CHARS} 字），请缩小范围；未自动截断。`)
    }
    if (request.skill === 'memory-steward') {
      if (totalChars > STORY_AI_MAX_SUMMARY_INPUT_CHARS) throw validation(`摘要范围过长（${totalChars} 字，上限 ${STORY_AI_MAX_SUMMARY_INPUT_CHARS} 字），请减少章节后重试；未自动截断。`)
      const selection = this.summarySelection(request.workId, picked)
      const existingDraft = this.db.select({ id: schema.storySummaries.id }).from(schema.storySummaries)
        .where(and(eq(schema.storySummaries.workId, request.workId), eq(schema.storySummaries.targetKind, selection.targetKind), eq(schema.storySummaries.targetId, selection.targetId), eq(schema.storySummaries.status, 'draft'))).get()
      if (existingDraft !== undefined) throw validation('该目标已有一份未处理的 AI 摘要草稿，请先采用或丢弃后再生成；不会覆盖已有草稿。')
    }
    const now = Date.now()
    for (const [token, value] of this.prepared) if (value.expiresAt <= now) this.prepared.delete(token)
    const token = randomUUID()
    this.prepared.set(token, {
      request: { ...request, chapterIds: summaryChapters.map((chapter) => chapter.id) },
      provider,
      chapters: summaryChapters,
      parentReportId,
      fingerprint: this.fingerprint(request, provider, summaryChapters, parentReportId),
      expiresAt: now + STORY_PREPARE_TTL_MS,
    })
    return {
      token,
      workId: request.workId,
      skill: request.skill,
      chapterIds: summaryChapters.map((chapter) => chapter.id),
      chapterCount: summaryChapters.length,
      totalChars,
      estimatedRequests: request.skill === 'memory-steward' ? 1 : summaryChapters.length,
      providerName: provider.name,
      model: provider.model,
      expiresAt: now + STORY_PREPARE_TTL_MS,
    }
  }

  start(input: { token: string }): StoryRunView {
    if (this.active.size > 0) throw new AppError('CONFLICT', '已有故事圣经任务正在运行，请等待完成或先取消。')
    const prepared = this.prepared.get(input.token)
    if (prepared === undefined) throw new AppError('AI_PREPARATION_STALE', '运行确认已失效，请重新选择范围并确认。')
    this.prepared.delete(input.token)
    if (prepared.expiresAt <= Date.now()) throw new AppError('AI_PREPARATION_STALE', '运行确认已过期，请重新选择范围并确认。')
    let provider: ResolvedProvider
    try { provider = this.provider() } catch (error) {
      if (error instanceof AppError && error.code === 'AI_NOT_CONFIGURED') throw new AppError('AI_NOT_CONFIGURED', error.message)
      throw new AppError('AI_PREPARATION_STALE', '模型服务配置已变化，请重新确认范围。')
    }
    const request = prepared.request
    const chapters = this.chapters(request.workId).filter((chapter) => request.chapterIds.includes(chapter.id))
    const parentReportId = request.skill === 'continuity-auditor' ? this.latestLocalContinuityReportId(request.workId) : null
    if (
      chapters.length !== prepared.chapters.length ||
      this.fingerprint(request, provider, chapters, parentReportId) !== prepared.fingerprint
    ) throw new AppError('AI_PREPARATION_STALE', '所选章节或模型配置在确认后发生变化，请重新确认范围。')
    const id = randomUUID()
    const now = Date.now()
    this.db.insert(schema.storyRuns).values({
      id, workId: request.workId, skill: request.skill, mode: 'ai', scopeJson: JSON.stringify({ chapterIds: chapters.map((chapter) => chapter.id) }),
      status: 'running', stage: '准备上下文', processed: 0, total: chapters.length, providerName: provider.name, model: provider.model, createdAt: now, updatedAt: now,
    }).run()
    const controller = new AbortController()
    this.active.set(id, { workId: request.workId, controller })
    this.emit(id)
    void this.execute(id, request, provider, chapters, prepared.parentReportId, controller.signal).catch(() => undefined)
    return this.getRun(id)
  }

  cancel(runId: string): boolean {
    const active = this.active.get(runId)
    if (active === undefined) return false
    active.controller.abort()
    return true
  }

  dispose(): void {
    for (const active of this.active.values()) active.controller.abort()
    this.active.clear()
    this.prepared.clear()
  }

  private async execute(runId: string, request: StoryRunRequest, provider: ResolvedProvider, chapters: schema.ChapterRow[], parentReportId: string | null, signal: AbortSignal): Promise<void> {
    try {
      if (request.skill === 'memory-steward') await this.executeSummary(runId, request.workId, provider, chapters, signal)
      else if (request.skill === 'continuity-auditor') await this.executeAiTips(runId, request.workId, provider, chapters, parentReportId, signal)
      else await this.executeExtraction(runId, request.workId, provider, chapters, signal)
    } catch (error) {
      const aborted = signal.aborted || (error instanceof Error && (error.name === 'AbortError' || error.message.includes('取消')))
      const finished = Date.now()
      this.db.update(schema.storyRuns).set({ status: aborted ? 'cancelled' : 'failed', stage: aborted ? '已取消' : '失败', errorCode: aborted ? 'cancelled' : 'invalid_or_failed', errorMessage: aborted ? '任务已取消，本次没有保存新候选、摘要或线索。' : (error instanceof Error ? error.message.slice(0, 300) : '任务失败，未保存新内容。'), updatedAt: finished, finishedAt: finished }).where(eq(schema.storyRuns.id, runId)).run()
    } finally {
      this.active.delete(runId)
      try { this.emit(runId) } catch { /* window may be closed */ }
    }
  }

  private async ask(runId: string, provider: ResolvedProvider, prompt: string, signal: AbortSignal): Promise<string> {
    const result = await streamAiChat(this.options.fetchImpl, provider, prompt, {
      signal,
      onDelta: () => undefined,
      onUsage: (usage) => {
        if (usage.totalTokens !== null) {
          this.db.update(schema.storyRuns).set({ usageTotalTokens: usage.totalTokens, updatedAt: Date.now() }).where(eq(schema.storyRuns.id, runId)).run()
        }
      },
    })
    if (Buffer.byteLength(result.outputText, 'utf8') > STORY_AI_MAX_RESPONSE_BYTES) throw validation('模型返回内容超过 2 MiB 上限，本次未保存任何候选、摘要或报告。')
    return result.outputText
  }

  private completeRunInTransaction(txDb: Db, runId: string, now: number, total: number): void {
    txDb.update(schema.storyRuns).set({ status: 'completed', stage: '已完成', processed: total, total, updatedAt: now, finishedAt: now }).where(eq(schema.storyRuns.id, runId)).run()
  }

  private async executeExtraction(runId: string, workId: string, provider: ResolvedProvider, chapters: schema.ChapterRow[], signal: AbortSignal): Promise<void> {
    const proposals: Array<{ kind: string; payload: Record<string, unknown>; evidence: Array<{ chapterId: string; quoteText: string }>; rationale: string }> = []
    const entities = this.db.select({ id: schema.settingEntities.id, type: schema.settingEntities.type, name: schema.settingEntities.name }).from(schema.settingEntities).where(eq(schema.settingEntities.workId, workId)).all()
    const entityHint = entities.map((entity) => `${entity.id}:${entity.type}:${entity.name}`).join('\n')
    for (const [index, chapter] of chapters.entries()) {
      if (signal.aborted) throw new Error('任务取消')
      const text = chapterPlain(chapter)
      if (text.length > STORY_AI_MAX_INPUT_CHARS) throw validation(`第「${chapter.title}」超过单章输入上限，请缩小范围；未自动截断。`)
      this.db.update(schema.storyRuns).set({ stage: `正在抽取：${chapter.title}`, processed: index, updatedAt: Date.now() }).where(eq(schema.storyRuns.id, runId)).run(); this.emit(runId)
      const prompt = [
        '你是小说设定抽取候选助手。只根据下面的章节原文提出可核对候选，不写正文，不猜测未写明内容。',
        '字段约定（kind 只能是 state/observation/fact/knowledge/rule）：\n- 人物生死：kind=state，predicateKey=life_status，subjectEntityId=人物 id，valueText 只用 dead 或 alive。\n- 物品持有/丢失/毁坏：kind=state，predicateKey=possession，subjectEntityId=物品 id，valueText 只用 held/lost/destroyed。\n- 行动：kind=observation，predicateKey=acts，subjectEntityId=行动人物 id，valueText=present。\n- 使用物品：kind=observation，predicateKey=uses_item，subjectEntityId=物品 id，valueText 写物品名。\n- 知识边界：kind=knowledge，predicateKey=knows，subjectEntityId=人物 id，valueText 写命题，payload={"mode":"unaware|knows|believes","proposition":"同一命题"}。\n- 能力：kind=rule，predicateKey=ability_max（valueText 数字上限）或 ability_forbidden（valueText 能力名），subjectEntityId=人物 id；能力使用用 kind=observation，predicateKey=ability_used。\n- 地点：kind=state，predicateKey=location，subjectEntityId=人物 id，valueText 写地点。\n- 其他可核对事实：kind=fact，predicateKey=custom:名称。\n不要输出 entity/timeline/commitment/voice 等其他 kind；无法归入受控键时才用 custom:名称。',
        `输出严格 JSON（不要 Markdown）：{"schemaVersion":1,"proposals":[{"kind":"state|observation|fact|knowledge|rule","payload":{"subjectEntityId":string|null,"predicateKey":"life_status|location|possession|acts|uses_item|applies_knowledge|ability_max|ability_forbidden|ability_used|knowledge|custom:名称","valueText":"","payload":{},"statement":"一句可读陈述","scopeFromChapterId":"本章id","scopeToChapterId":null,"storyTimeText":"","notes":""},"evidence":[{"chapterId":"${chapter.id}","quoteText":"原文中的连续原句，必须逐字存在"}],"rationale":"简短理由"}]}`,
        `可用既有设定实体（只能选这些 id，或 null）：\n${entityHint || '（无）'}`,
        `章节 id：${chapter.id}\n标题：${chapter.title}\n原文开始：\n${text}\n原文结束。`,
      ].join('\n\n')
      const parsed = parseJsonObject(await this.ask(runId, provider, prompt, signal))
      requireSchemaVersion(parsed)
      const items = parsed.proposals
      if (!Array.isArray(items) || items.length > MAX_PROPOSALS_PER_CHAPTER) throw validation('模型返回的候选结构不合法或数量过多，本次未保存任何候选。')
      for (const item of items) {
        if (typeof item !== 'object' || item === null || Array.isArray(item)) throw validation('候选格式不正确，本次未保存。')
        const candidate = item as Record<string, unknown>
        const kind = candidate.kind
        if (typeof kind !== 'string' || !['state', 'observation', 'fact', 'knowledge', 'rule'].includes(kind)) throw validation(`模型返回了不支持的候选类型「${typeof kind === 'string' ? kind.slice(0, 30) : '空'}」，本次未保存。`)
        const payload = candidate.payload
        const evidence = candidate.evidence
        if (typeof payload !== 'object' || payload === null || Array.isArray(payload) || !Array.isArray(evidence) || evidence.length === 0) throw validation('模型返回的候选缺少依据，本次未保存。')
        const checked = evidence.map((ev) => {
          if (typeof ev !== 'object' || ev === null || Array.isArray(ev)) throw validation('候选证据格式不正确。')
          const evObj = ev as Record<string, unknown>
          if (evObj.chapterId !== chapter.id || typeof evObj.quoteText !== 'string' || findStoryQuote(text, evObj.quoteText) === null) throw validation('模型引用无法在原文中定位，本次未保存。')
          return { chapterId: chapter.id, quoteText: normalizeStoryText(evObj.quoteText).trim() }
        })
        const p = payload as Record<string, unknown>
        if (typeof p.statement !== 'string' || p.statement.trim() === '' || p.statement.length > 2000 || typeof p.predicateKey !== 'string' || p.predicateKey.trim() === '') throw validation('模型返回的候选字段不完整。')
        if (p.subjectEntityId !== null && p.subjectEntityId !== undefined && (typeof p.subjectEntityId !== 'string' || !entities.some((entity) => entity.id === p.subjectEntityId))) throw validation('候选引用了不存在的设定实体，本次未保存。')
        if (p.scopeFromChapterId !== undefined && p.scopeFromChapterId !== null && p.scopeFromChapterId !== chapter.id) throw validation('模型返回的生效范围与当前章节不符，本次未保存。')
        proposals.push({ kind, payload: { subjectEntityId: null, scopeFromChapterId: chapter.id, scopeToChapterId: null, storyTimeText: '', notes: '', ...p, payload: typeof p.payload === 'object' && p.payload !== null && !Array.isArray(p.payload) ? p.payload : {} }, evidence: checked, rationale: typeof candidate.rationale === 'string' ? candidate.rationale.slice(0, 1000) : '' })
      }
      this.db.update(schema.storyRuns).set({ processed: index + 1, updatedAt: Date.now() }).where(eq(schema.storyRuns.id, runId)).run(); this.emit(runId)
    }
    if (signal.aborted) throw new Error('任务取消')
    const finished = Date.now()
    this.db.transaction((tx) => {
      const txDb = tx as unknown as Db
      for (const proposal of proposals) txDb.insert(schema.storyProposals).values({ id: randomUUID(), workId, runId, kind: proposal.kind, operation: 'create', targetId: null, targetVersion: null, payloadJson: JSON.stringify(proposal.payload), evidenceJson: JSON.stringify(proposal.evidence), rationale: proposal.rationale, status: 'pending', conflictJson: null, createdAt: finished, updatedAt: finished }).run()
      this.completeRunInTransaction(txDb, runId, finished, chapters.length)
    })
  }

  private async executeAiTips(runId: string, workId: string, provider: ResolvedProvider, chapters: schema.ChapterRow[], parentReportId: string | null, signal: AbortSignal): Promise<void> {
    if (parentReportId === null) throw validation('请先运行本地规则审查并保存报告，再添加 AI 线索。')
    const parent = this.db.select().from(schema.storyReports).where(eq(schema.storyReports.id, parentReportId)).get()
    if (parent === undefined) throw validation('本地审查报告已失效，请重新运行本地规则审查后再添加 AI 线索。')
    const tips: Array<{ chapterId: string; category: string; title: string; explanation: string; chapterQuote: string; basisQuote: string | null }> = []
    for (const [index, chapter] of chapters.entries()) {
      if (signal.aborted) throw new Error('任务取消')
      const text = chapterPlain(chapter)
      if (text.length > STORY_AI_MAX_INPUT_CHARS) throw validation(`第「${chapter.title}」超过单章输入上限，请缩小范围；未自动截断。`)
      this.db.update(schema.storyRuns).set({ stage: `正在寻找线索：${chapter.title}`, processed: index, updatedAt: Date.now() }).where(eq(schema.storyRuns.id, runId)).run(); this.emit(runId)
      const prompt = [
        '你是小说连续性审查的线索助手。你只能提出需要作者核对的线索，不能宣判“硬矛盾”，不能编造原文。只基于下面这一章的原文。',
        `输出严格 JSON（不要 Markdown）：{"schemaVersion":1,"tips":[{"category":"如 人物一致性/情节衔接","title":"简短问题标题","explanation":"为什么值得核对，不确定时请说明","chapterQuote":"本章原文中的连续原句，必须逐字存在","basisQuote":"可选的本章原文依据片段，必须逐字存在"}]}。没有可提线索时返回 {"schemaVersion":1,"tips":[]}。`,
        `章节 id：${chapter.id}\n标题：${chapter.title}\n原文开始：\n${text}\n原文结束。`,
      ].join('\n\n')
      const parsed = parseJsonObject(await this.ask(runId, provider, prompt, signal))
      requireSchemaVersion(parsed)
      const rawTips = parsed.tips
      if (!Array.isArray(rawTips) || rawTips.length > MAX_TIPS_PER_CHAPTER) throw validation('模型返回的线索结构不合法或数量过多，本次未保存任何线索。')
      for (const item of rawTips) {
        if (typeof item !== 'object' || item === null || Array.isArray(item)) throw validation('模型返回的线索格式不正确，本次未保存。')
        const tip = item as Record<string, unknown>
        if (!validText(tip.category, 60) || !validText(tip.title, 160) || !validText(tip.explanation, 1200) || typeof tip.chapterQuote !== 'string' || tip.chapterQuote.trim() === '' || tip.chapterQuote.length > 2000) throw validation('模型返回的线索字段不完整，本次未保存。')
        if (findStoryQuote(text, tip.chapterQuote) === null) throw validation('模型线索的章节引用无法在原文中定位，本次未保存。')
        let basisQuote: string | null = null
        if (tip.basisQuote !== undefined && tip.basisQuote !== null && tip.basisQuote !== '') {
          if (typeof tip.basisQuote !== 'string' || tip.basisQuote.length > 2000 || findStoryQuote(text, tip.basisQuote) === null) throw validation('模型线索的依据引用无法在原文中定位，本次未保存。')
          basisQuote = normalizeStoryText(tip.basisQuote).trim()
        }
        tips.push({ chapterId: chapter.id, category: tip.category.trim(), title: tip.title.trim(), explanation: tip.explanation.trim(), chapterQuote: normalizeStoryText(tip.chapterQuote).trim(), basisQuote })
      }
      this.db.update(schema.storyRuns).set({ processed: index + 1, updatedAt: Date.now() }).where(eq(schema.storyRuns.id, runId)).run(); this.emit(runId)
    }
    if (signal.aborted) throw new Error('任务取消')
    const finished = Date.now()
    const reportId = randomUUID()
    const chapterById = new Map(chapters.map((chapter) => [chapter.id, chapter]))
    const revision = getStoryRevision(this.db, workId)
    const scopeSnapshot = { chapters: chapters.map((chapter) => ({ id: chapter.id, updatedAt: chapter.updatedAt, deletedAt: chapter.deletedAt })) }
    this.db.transaction((tx) => {
      const txDb = tx as unknown as Db
      txDb.insert(schema.storyReports).values({
        id: reportId, workId, runId, parentReportId, skill: 'continuity-auditor', mode: 'ai_tips',
        scopeJson: JSON.stringify({ chapterIds: chapters.map((chapter) => chapter.id) }), ruleSetVersion: STORY_RULE_SET_VERSION,
        storyRevision: revision, scopeSnapshotJson: JSON.stringify(scopeSnapshot), providerName: provider.name, model: provider.model,
        createdAt: finished, completedAt: finished,
      }).run()
      tips.forEach((tip, index) => {
        const chapter = chapterById.get(tip.chapterId)
        txDb.insert(schema.storyFindings).values({
          id: randomUUID(), reportId, workId, kind: 'ai_tip', severity: 'unverified', ruleId: null, category: tip.category.slice(0, 60), title: tip.title.slice(0, 160),
          explanation: tip.explanation.slice(0, 1200), suggestion: '这是 AI 线索待核对，不是确定性结论。请核对原文；若认可，可手工把相关事实确认入账后重新运行本地规则。',
          status: 'open', note: '',
          evidenceJson: JSON.stringify([{ chapterId: tip.chapterId, chapterTitle: chapter?.title ?? '', quoteText: tip.chapterQuote, available: true }]),
          basisJson: JSON.stringify(tip.basisQuote === null ? [] : [{ label: 'AI 提供的依据片段（待核对）', statement: tip.basisQuote }]),
          dedupeKey: `ai-tip:${reportId}:${tip.chapterId}:${index}`, createdAt: finished, updatedAt: finished,
        }).run()
      })
      this.completeRunInTransaction(txDb, runId, finished, chapters.length)
    })
  }

  private async executeSummary(runId: string, workId: string, provider: ResolvedProvider, chapters: schema.ChapterRow[], signal: AbortSignal): Promise<void> {
    const targetKind: 'chapter' | 'volume' = chapters.length === 1 ? 'chapter' : 'volume'
    const targetId = targetKind === 'chapter' ? chapters[0]!.id : chapters[0]!.volumeId
    const volumeTitle = targetKind === 'volume' ? (this.db.select({ title: schema.volumes.title }).from(schema.volumes).where(eq(schema.volumes.id, targetId)).get()?.title ?? '卷摘要') : ''
    const targetTitle = targetKind === 'chapter' ? chapters[0]!.title : volumeTitle
    const sourceHash = storySummaryFingerprint(targetKind, targetTitle, chapters)
    let text = ''
    for (const [index, chapter] of chapters.entries()) text += `\n第${index + 1}章 ${chapter.title}\n${chapterPlain(chapter)}\n`
    if (text.length > STORY_AI_MAX_SUMMARY_INPUT_CHARS) throw validation('摘要范围过长，请减少章节后重试；未自动截断。')
    this.db.update(schema.storyRuns).set({ stage: '正在生成摘要草稿', updatedAt: Date.now() }).where(eq(schema.storyRuns.id, runId)).run(); this.emit(runId)
    const raw = await this.ask(runId, provider, [
      '请用中文为下面内容写一份忠实摘要，只概括原文已发生事实，不补充推断，不写正文。200–1200字。',
      '只输出严格 JSON（不要 Markdown）：{"schemaVersion":1,"summary":"摘要正文"}。',
      text,
    ].join('\n\n'), signal)
    const parsed = parseJsonObject(raw)
    requireSchemaVersion(parsed)
    if (typeof parsed.summary !== 'string') throw validation('模型摘要为空或格式不正确，未保存。')
    const content = normalizeStoryText(parsed.summary).trim()
    if (content.length < 1 || content.length > 4000) throw validation('模型摘要为空或超长，未保存。')
    if (signal.aborted) throw new Error('任务取消')
    const finished = Date.now()
    this.db.transaction((tx) => {
      const txDb = tx as unknown as Db
      txDb.insert(schema.storySummaries).values({
        id: randomUUID(), workId, targetKind, targetId, targetTitleSnapshot: targetTitle,
        rangeFromChapterId: chapters[0]!.id, rangeToChapterId: chapters[chapters.length - 1]!.id,
        content, status: 'draft', origin: 'ai', providerName: provider.name, model: provider.model, sourceHash,
        generatedAt: finished, createdAt: finished, updatedAt: finished, version: 1,
      }).run()
      this.completeRunInTransaction(txDb, runId, finished, chapters.length)
    })
  }
}
