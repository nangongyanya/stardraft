import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import type {
  AiGenerationFailure,
  AiPrepareRequest,
  AiPreparedGeneration,
  AiProviderSaveRequest,
  AiProviderTestResult,
  AiStartRequest,
  AiStarted,
  AiStreamEvent,
  AiUsage,
} from '@shared/types'
import { normalizeAiOutput } from '@core/ai-text'
import type { AiTemplate } from '@shared/types'
import * as schema from '../../db/schema'
import type { Db } from '../../db/repositories'
import { AppError, asPersistence, conflict, notFound, validation } from '../../errors'
import { buildAiContext, toPreparedGeneration } from './context'
import { AiClientError, streamAiChat, testAiConnection, type AiFetch } from './client'
import { electronSafeStorageCipher, type SecretCipher } from './cipher'
import { getActiveProviderId, getAiProviderRow, isLoopbackHost, resolveAiProvider, validateAiBaseUrl, type ResolvedProvider } from './providers'
import { resolveAiTemplate } from './templates'
import { trimAiHistory } from './history'

export interface AiRuntimeOptions {
  send: (event: AiStreamEvent) => void
  fetchImpl: AiFetch
  cipher?: SecretCipher
  now?: () => number
}

interface PreparedSnapshot {
  id: string
  createdAt: number
  input: AiPrepareRequest
  providerId: string
  providerUpdatedAt: number
  template: AiTemplate
  built: AiPreparedGeneration
}

interface ActiveRequest {
  requestId: string
  controller: AbortController
  cancelRequested: boolean
  rawOutput: string
  usage: AiUsage
  provider: ResolvedProvider
  workId: string | null
  createdAt: number
}

const PREPARATION_TTL_MS = 10 * 60 * 1000

function emptyUsage(): AiUsage {
  return { promptTokens: null, completionTokens: null, totalTokens: null }
}

function sameJson(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

export class AiRuntime {
  private readonly cipher: SecretCipher
  private readonly now: () => number
  private preparation: PreparedSnapshot | null = null
  private active: ActiveRequest | null = null

  constructor(
    private readonly db: Db,
    private readonly options: AiRuntimeOptions,
  ) {
    this.cipher = options.cipher ?? electronSafeStorageCipher
    this.now = options.now ?? (() => Date.now())
  }

  private emit(event: AiStreamEvent): void {
    try {
      this.options.send(event)
    } catch {
      // The window may be closing; never let event delivery break history finalization.
    }
  }

  prepare(request: AiPrepareRequest): AiPreparedGeneration {
    if (this.active !== null) throw conflict('正在生成，完成或取消后再准备下一次生成。')
    const providerId = getActiveProviderId(this.db)
    if (providerId === null) throw new AppError('AI_NOT_CONFIGURED', '尚未配置可用的模型服务。请先在「服务与模板」添加并选择配置。')
    const providerRow = getAiProviderRow(this.db, providerId)
    if (providerRow === undefined) throw new AppError('AI_NOT_CONFIGURED', '尚未配置可用的模型服务。请先在「服务与模板」添加并选择配置。')
    const resolved = resolveAiProvider(this.db, providerId, this.cipher)
    const template = resolveAiTemplate(this.db, request.templateId)
    if (template.capability !== request.capability) throw validation('所选模板不适用于当前生成能力。', { templateId: '请选择与当前能力匹配的模板' })
    const built = buildAiContext(this.db, template, {
      capability: request.capability,
      workId: request.workId,
      chapterId: request.chapterId,
      selection: request.selection,
      instruction: request.instruction,
      sourceKeys: Array.from(new Set(request.sourceKeys)),
      limitChars: request.limitChars,
      truncate: request.truncate,
    })
    const preparationId = randomUUID()
    const prepared = toPreparedGeneration(
      preparationId,
      { id: resolved.id, name: resolved.name, model: resolved.model },
      { id: template.id, name: template.name, promptText: template.promptText, builtin: template.builtin },
      { capability: request.capability, instruction: request.instruction, limitChars: request.limitChars },
      built,
    )
    this.preparation = {
      id: preparationId,
      createdAt: this.now(),
      input: { ...request, sourceKeys: [...request.sourceKeys] },
      providerId: resolved.id,
      providerUpdatedAt: providerRow.updatedAt,
      template,
      built: prepared,
    }
    return prepared
  }

  start(request: AiStartRequest): AiStarted {
    if (this.active !== null) throw conflict('正在生成，完成或取消后再开始新的请求。')
    const prep = this.preparation
    if (prep === null || prep.id !== request.preparationId) {
      throw new AppError('AI_PREPARATION_STALE', '发送前的上下文摘要已失效，请重新准备并确认。')
    }
    if (this.now() - prep.createdAt > PREPARATION_TTL_MS) {
      this.preparation = null
      throw new AppError('AI_PREPARATION_STALE', '发送前的上下文摘要已过期，请重新准备并确认。')
    }
    const existing = this.db.select({ id: schema.aiGenerations.id }).from(schema.aiGenerations).where(eq(schema.aiGenerations.id, request.requestId)).get()
    if (existing !== undefined) throw conflict('生成请求 id 已存在，请重新开始。')
    // A start may only use the exact prepared snapshot. Rebuild against saved DB first.
    const activeProviderId = getActiveProviderId(this.db)
    const providerRow = getAiProviderRow(this.db, prep.providerId)
    if (activeProviderId !== prep.providerId || providerRow === undefined || providerRow.updatedAt !== prep.providerUpdatedAt) {
      this.preparation = null
      throw new AppError('AI_PREPARATION_STALE', '发送前的服务商配置已变化，已更新摘要；请确认后再次点击开始生成。')
    }
    const resolved = resolveAiProvider(this.db, prep.providerId, this.cipher)
    let freshBuilt
    let freshTemplate
    try {
      freshTemplate = resolveAiTemplate(this.db, prep.template.id)
      if (
        freshTemplate.capability !== prep.template.capability ||
        freshTemplate.promptText !== prep.template.promptText ||
        freshTemplate.name !== prep.template.name
      ) {
        throw new AppError('AI_PREPARATION_STALE', '发送前的模板已变化，请重新准备并确认。')
      }
      freshBuilt = buildAiContext(this.db, freshTemplate, {
        capability: prep.input.capability,
        workId: prep.input.workId,
        chapterId: prep.input.chapterId,
        selection: prep.input.selection,
        instruction: prep.input.instruction,
        sourceKeys: Array.from(new Set(prep.input.sourceKeys)),
        limitChars: prep.input.limitChars,
        truncate: prep.input.truncate,
      })
    } catch (error) {
      if (error instanceof AppError && error.code === 'AI_ENCRYPTION_UNAVAILABLE') throw error
      this.preparation = null
      throw new AppError('AI_PREPARATION_STALE', '发送前的正文、上下文或模板已变化，已更新摘要；请确认后再次点击开始生成。')
    }
    if (!freshBuilt.canStart) {
      this.preparation = null
      throw new AppError('AI_PREPARATION_STALE', freshBuilt.blockers[0] ?? '发送前的上下文已变化，请重新准备并确认。')
    }
    if (
      freshBuilt.renderedPrompt !== prep.built.renderedPrompt ||
      !sameJson(freshBuilt.target, prep.built.target) ||
      freshBuilt.contextChars !== prep.built.contextChars ||
      !sameJson(freshBuilt.sources, prep.built.sources)
    ) {
      this.preparation = null
      throw new AppError('AI_PREPARATION_STALE', '发送前的正文或上下文已变化，已更新摘要；请确认后再次点击开始生成。')
    }
    this.preparation = null
    const now = this.now()
    const built = prep.built
    let chapterTitle = ''
    if (prep.input.chapterId !== null) {
      const ch = this.db.select({ title: schema.chapters.title }).from(schema.chapters).where(eq(schema.chapters.id, prep.input.chapterId)).get()
      chapterTitle = ch?.title ?? ''
    }
    asPersistence(() => {
      this.db.insert(schema.aiGenerations).values({
        id: request.requestId,
        workId: prep.input.workId,
        chapterId: prep.input.chapterId,
        chapterTitle,
        capability: prep.input.capability,
        providerName: resolved.name,
        model: resolved.model,
        templateId: prep.template.id,
        templateName: prep.template.name,
        templateText: prep.template.promptText,
        instruction: built.instruction,
        contextJson: JSON.stringify(built.sources),
        contextChars: built.contextChars,
        contextLimit: built.contextLimit,
        templateChars: built.templateChars,
        instructionChars: built.instructionChars,
        renderedPrompt: built.renderedPrompt,
        targetJson: built.target === null ? null : JSON.stringify(built.target),
        status: 'running',
        outputText: '',
        usagePromptTokens: null,
        usageCompletionTokens: null,
        usageTotalTokens: null,
        errorCode: null,
        errorMessage: null,
        createdAt: now,
        updatedAt: now,
        completedAt: null,
      }).run()
    })
    const active: ActiveRequest = {
      requestId: request.requestId,
      controller: new AbortController(),
      cancelRequested: false,
      rawOutput: '',
      usage: emptyUsage(),
      provider: resolved,
      workId: prep.input.workId,
      createdAt: now,
    }
    this.active = active
    setImmediate(() => {
      void this.run(active)
    })
    return { requestId: request.requestId, historyId: request.requestId }
  }

  private async run(active: ActiveRequest): Promise<void> {
    if (this.active !== active) return
    const prompt = this.db
      .select({ prompt: schema.aiGenerations.renderedPrompt })
      .from(schema.aiGenerations)
      .where(eq(schema.aiGenerations.id, active.requestId))
      .get()?.prompt
    if (prompt === undefined) {
      this.active = null
      return
    }
    try {
      const result = await streamAiChat(this.options.fetchImpl, active.provider, prompt, {
        signal: active.controller.signal,
        onDelta: (text) => {
          if (this.active !== active) return
          active.rawOutput += text
          this.emit({ type: 'delta', requestId: active.requestId, text })
        },
        onUsage: (usage) => {
          active.usage = usage
        },
      })
      if (this.active !== active) return
      if (active.cancelRequested) {
        this.finish(active, 'cancelled', result.outputText, result.usage, null)
      } else {
        this.finish(active, 'completed', result.outputText, result.usage, null)
      }
    } catch (error) {
      if (this.active !== active) return
      const outputText = normalizeAiOutput(active.rawOutput)
      if (active.cancelRequested || (error instanceof AiClientError && error.code === 'aborted')) {
        this.finish(active, 'cancelled', outputText, active.usage, null)
      } else {
        const failure: AiGenerationFailure =
          error instanceof AiClientError
            ? { code: error.code, message: error.message }
            : { code: 'internal', message: '生成时发生内部错误。原稿未改变，可手动重试。' }
        this.finish(active, 'failed', outputText, active.usage, failure)
      }
    }
  }

  private finish(
    active: ActiveRequest,
    status: 'completed' | 'cancelled' | 'failed',
    outputText: string,
    usage: AiUsage,
    failure: AiGenerationFailure | null,
  ): void {
    if (this.active !== active) return
    this.active = null
    const now = this.now()
    let dbError = false
    try {
      asPersistence(() => {
        this.db.transaction((tx) => {
          tx.update(schema.aiGenerations)
            .set({
              status,
              outputText,
              usagePromptTokens: usage.promptTokens,
              usageCompletionTokens: usage.completionTokens,
              usageTotalTokens: usage.totalTokens,
              errorCode: failure?.code ?? null,
              errorMessage: failure?.message ?? null,
              updatedAt: now,
              completedAt: now,
            })
            .where(eq(schema.aiGenerations.id, active.requestId))
            .run()
          trimAiHistory(tx, active.workId)
        })
      })
    } catch {
      dbError = true
    }
    // Emit only after the terminal history state was committed.
    if (dbError || status === 'failed') {
      this.emit({
        type: 'failed',
        requestId: active.requestId,
        outputText,
        error: failure ?? { code: 'internal', message: '生成结果已接收，但保存生成历史失败。请检查磁盘空间或数据目录权限。' },
      })
    } else if (status === 'cancelled') {
      this.emit({ type: 'cancelled', requestId: active.requestId, outputText, usage })
    } else {
      this.emit({ type: 'completed', requestId: active.requestId, outputText, usage })
    }
  }

  cancel(requestId: string): { cancelled: boolean } {
    const active = this.active
    if (active === null || active.requestId !== requestId || active.controller.signal.aborted) return { cancelled: false }
    active.cancelRequested = true
    active.controller.abort()
    return { cancelled: true }
  }

  testProvider(input: AiProviderSaveRequest): Promise<AiProviderTestResult> {
    return testAiProviderDirect(this.db, input, this.options.fetchImpl, this.cipher)
  }

  dispose(): void {
    this.preparation = null
    const active = this.active
    if (active !== null) {
      active.cancelRequested = true
      active.controller.abort()
      this.finish(active, 'cancelled', normalizeAiOutput(active.rawOutput), active.usage, null)
    }
  }
}

export async function testAiProviderDirect(
  db: Db,
  input: AiProviderSaveRequest,
  fetchImpl: AiFetch,
  cipher: SecretCipher = electronSafeStorageCipher,
): Promise<AiProviderTestResult> {
  const baseUrl = validateAiBaseUrl(input.baseUrl)
  const model = input.model.trim()
  if (model.length === 0) throw validation('请输入模型名。', { model: '请输入模型名' })
  let apiKey = input.apiKey?.trim() ?? ''
  if (apiKey.length === 0 && input.id !== undefined) {
    const existing = getAiProviderRow(db, input.id)
    if (existing === undefined) throw notFound('服务商配置不存在或已被删除。')
    if (existing.apiKeyCiphertext !== null) apiKey = cipher.decryptString(existing.apiKeyCiphertext)
  }
  const parsed = new URL(baseUrl)
  if (apiKey.length === 0 && !isLoopbackHost(parsed.hostname)) {
    throw validation('远程服务需要 API Key。请填写后再测试。', { apiKey: '远程服务需要 API Key' })
  }
  const existing = input.id !== undefined ? getAiProviderRow(db, input.id) : undefined
  const provider: ResolvedProvider = { id: input.id ?? 'test', name: input.name.trim() || '连接测试', baseUrl, model, apiKey, reasoningEnabled: input.reasoningEnabled ?? existing?.reasoningEnabled ?? true }
  try {
    return await testAiConnection(fetchImpl, provider)
  } catch (error) {
    if (error instanceof AiClientError) throw new AppError('AI_REQUEST_FAILED', error.message)
    throw new AppError('AI_REQUEST_FAILED', '连接失败。请检查网络与配置后手动重试。')
  }
}
