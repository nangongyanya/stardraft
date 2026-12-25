import type { AiUsage } from '@shared/types'
import { normalizeAiOutput } from '@core/ai-text'
import { AiSseParser, AiSseProtocolError, parseAiNonStreamJson } from '@core/ai-sse'
import { countCodePoints } from '@core/ai-prompt'
import { chatCompletionsUrl, type ResolvedProvider } from './providers'
import { aiReasoningRequestFields } from '@core/ai-reasoning'

export type AiFetch = (url: string, init: RequestInit) => Promise<Response>

export class AiClientError extends Error {
  readonly code: string

  constructor(code: string, message: string) {
    super(message)
    this.name = 'AiClientError'
    this.code = code
  }
}

export const AI_CONNECT_TIMEOUT_MS = 60_000
export const AI_IDLE_TIMEOUT_MS = 90_000
export const AI_TOTAL_TIMEOUT_MS = 600_000
// Reasoning models may repeat id/model/system_fingerprint and reasoning fields in every
// small SSE frame; a 2 MiB raw transport cap rejects valid responses whose actual output
// is only a few thousand characters. Keep a bounded transport cap while the normalized
// output remains limited to AI_MAX_OUTPUT_CHARS (and creation/story runtimes keep their own caps).
export const AI_MAX_RESPONSE_BYTES = 32 * 1024 * 1024
export const AI_MAX_OUTPUT_CHARS = 200_000

function emptyUsage(): AiUsage {
  return { promptTokens: null, completionTokens: null, totalTokens: null }
}

function providerThinkingFields(provider: ResolvedProvider): Record<string, unknown> {
  return aiReasoningRequestFields(provider.baseUrl, provider.model, provider.reasoningEnabled !== false)
}

function headersFor(provider: ResolvedProvider, stream: boolean): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: stream ? 'text/event-stream, application/json' : 'application/json',
  }
  if (provider.apiKey.length > 0) headers.Authorization = `Bearer ${provider.apiKey}`
  return headers
}

function sanitizeMessage(value: string, apiKey: string): string {
  let text = value
  if (apiKey.length > 0) text = text.split(apiKey).join('[REDACTED]')
  text = text.replace(/Bearer\s+\S+/giu, 'Bearer [REDACTED]').replace(/\p{Cc}+/gu, ' ').replace(/\s+/gu, ' ').trim()
  return text.length > 200 ? `${text.slice(0, 200)}…` : text
}

async function extractErrorDetail(response: Response, apiKey: string): Promise<string> {
  try {
    const text = (await response.text()).slice(0, 16 * 1024)
    const parsed = JSON.parse(text) as unknown
    if (typeof parsed === 'object' && parsed !== null) {
      const error = (parsed as { error?: unknown }).error
      if (typeof error === 'object' && error !== null) {
        const message = (error as { message?: unknown }).message
        if (typeof message === 'string') return sanitizeMessage(message, apiKey)
      }
      const message = (parsed as { message?: unknown }).message
      if (typeof message === 'string') return sanitizeMessage(message, apiKey)
    }
  } catch {
    // The error body is optional and untrusted; ignore malformed JSON/HTML.
  }
  return ''
}

function isAbortError(error: unknown): boolean {
  return error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError')
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

export interface StreamChatOptions {
  signal: AbortSignal
  onDelta: (text: string) => void
  onUsage?: (usage: AiUsage) => void
  /** Request a JSON object response when the caller's prompt/schema expects structured output. */
  responseFormat?: 'text' | 'json_object'
  /** Per-request override for empty-output recovery; omit to use the provider setting. */
  reasoningEnabledOverride?: boolean
  /**
   * 多轮对话消息（v2.0）。传入时**忽略** `prompt` 参数，直接用它作为 messages；
   * 单轮调用（v0.6 / v1.2 等）继续用 `prompt` 即可，行为不变。
   */
  messages?: ChatMessage[]
}

export async function streamAiChat(
  fetchImpl: AiFetch,
  provider: ResolvedProvider,
  prompt: string,
  options: StreamChatOptions,
): Promise<{ outputText: string; usage: AiUsage }> {
  const endpoint = chatCompletionsUrl(provider.baseUrl)
  const controller = new AbortController()
  let internalTimeout: 'connect' | 'idle' | 'total' | null = null
  let connectTimer: ReturnType<typeof setTimeout> | null = null
  let idleTimer: ReturnType<typeof setTimeout> | null = null
  let totalTimer: ReturnType<typeof setTimeout> | null = null
  const clearTimers = (): void => {
    if (connectTimer !== null) clearTimeout(connectTimer)
    if (idleTimer !== null) clearTimeout(idleTimer)
    if (totalTimer !== null) clearTimeout(totalTimer)
    connectTimer = null
    idleTimer = null
    totalTimer = null
  }
  const armConnect = (): void => {
    if (connectTimer !== null) clearTimeout(connectTimer)
    connectTimer = setTimeout(() => {
      internalTimeout = connectTimer === null ? internalTimeout : 'connect'
      controller.abort()
    }, AI_CONNECT_TIMEOUT_MS)
  }
  const armIdle = (): void => {
    if (idleTimer !== null) clearTimeout(idleTimer)
    idleTimer = setTimeout(() => {
      internalTimeout = internalTimeout ?? 'idle'
      controller.abort()
    }, AI_IDLE_TIMEOUT_MS)
  }
  const onExternalAbort = (): void => controller.abort()
  if (options.signal.aborted) controller.abort()
  else options.signal.addEventListener('abort', onExternalAbort, { once: true })
  totalTimer = setTimeout(() => {
    internalTimeout = internalTimeout ?? 'total'
    controller.abort()
  }, AI_TOTAL_TIMEOUT_MS)
  armConnect()
  let reader: ReadableStreamDefaultReader<Uint8Array> | null = null
  let rawOutput = ''
  let usage: AiUsage = emptyUsage()
  try {
    let response: Response
    try {
      response = await fetchImpl(endpoint, {
        method: 'POST',
        headers: headersFor(provider, true),
        body: JSON.stringify({
          model: provider.model,
          messages: options.messages ?? [{ role: 'user', content: prompt }],
          ...(options.reasoningEnabledOverride === undefined ? providerThinkingFields(provider) : aiReasoningRequestFields(provider.baseUrl, provider.model, options.reasoningEnabledOverride)),
          ...(options.responseFormat === 'json_object' ? { response_format: { type: 'json_object' } } : {}),
          stream: true,
        }),
        redirect: 'error',
        signal: controller.signal,
      })
    } catch (error) {
      if (options.signal.aborted && !internalTimeout) throw new AiClientError('aborted', '生成已取消。')
      if (internalTimeout !== null) throw new AiClientError('timeout', '模型服务响应超时。原稿未改变，可手动重试。')
      if (isAbortError(error)) throw new AiClientError('timeout', '模型服务响应超时。原稿未改变，可手动重试。')
      throw new AiClientError('network', '无法连接模型服务。请检查网络、Base URL 与模型名后手动重试；原稿未改变。')
    }
    if (connectTimer !== null) clearTimeout(connectTimer)
    connectTimer = null
    if (!response.ok) {
      const detail = await extractErrorDetail(response, provider.apiKey)
      if (response.status === 401 || response.status === 403) throw new AiClientError('auth', '认证失败：请检查 API Key 或服务商权限。原稿未改变。')
      if (response.status === 429) throw new AiClientError('rate_limit', '服务商提示请求过多或额度不足，请稍后手动重试。原稿未改变。')
      throw new AiClientError('request_failed', `服务商返回错误（HTTP ${response.status}）${detail ? `：${detail}` : '。'}不会自动重试。`)
    }
    const contentType = (response.headers.get('content-type') ?? '').toLowerCase()
    if (contentType.includes('text/event-stream')) {
      if (response.body === null) throw new AiClientError('invalid_response', '服务商返回了空的响应流。')
      reader = response.body.getReader()
      const decoder = new TextDecoder()
      const parser = new AiSseParser()
      let bytes = 0
      let parseDone = false
      armIdle()
      for (;;) {
        const chunk = await reader.read()
        if (chunk.done) break
        bytes += chunk.value.byteLength
        if (bytes > AI_MAX_RESPONSE_BYTES) throw new AiClientError('too_large', '服务商响应超过本版可接收的大小上限，已停止接收。')
        armIdle()
        railCheck(options.signal)
        const text = decoder.decode(chunk.value, { stream: true })
        const step = parser.feed(text)
        for (const delta of step.deltas) {
          rawOutput += delta
          if (countCodePoints(rawOutput) > AI_MAX_OUTPUT_CHARS) throw new AiClientError('too_large', '生成结果超过本版可接收的长度上限，已停止接收。')
          options.onDelta(delta)
        }
        if (step.usage !== null) {
          usage = step.usage
          options.onUsage?.(usage)
        }
        if (step.done) parseDone = true
      }
      const tail = decoder.decode()
      if (tail.length > 0) {
        const step = parser.feed(tail)
        for (const delta of step.deltas) {
          rawOutput += delta
          if (countCodePoints(rawOutput) > AI_MAX_OUTPUT_CHARS) throw new AiClientError('too_large', '生成结果超过本版可接收的长度上限，已停止接收。')
          options.onDelta(delta)
        }
        if (step.usage !== null) usage = step.usage
        if (step.done) parseDone = true
      }
      if (!parseDone) {
        const finalStep = parser.end()
        for (const delta of finalStep.deltas) {
          rawOutput += delta
          if (countCodePoints(rawOutput) > AI_MAX_OUTPUT_CHARS) throw new AiClientError('too_large', '生成结果超过本版可接收的长度上限，已停止接收。')
          options.onDelta(delta)
        }
        if (finalStep.usage !== null) usage = finalStep.usage
      }
    } else if (contentType.includes('application/json')) {
      armIdle()
      const raw = await response.text()
      if (raw.length * 4 > AI_MAX_RESPONSE_BYTES) throw new AiClientError('too_large', '服务商响应超过本版可接收的大小上限，已停止接收。')
      const parsed = parseAiNonStreamJson(raw)
      rawOutput = parsed.text
      usage = parsed.usage ?? emptyUsage()
      if (countCodePoints(rawOutput) > AI_MAX_OUTPUT_CHARS) throw new AiClientError('too_large', '生成结果超过本版可接收的长度上限，已停止接收。')
      if (rawOutput.length > 0) options.onDelta(rawOutput)
      options.onUsage?.(usage)
    } else {
      throw new AiClientError('invalid_response', '服务商返回了暂不支持的响应格式。原稿未改变，未自动重试。')
    }
    const normalized = normalizeAiOutput(rawOutput)
    if (normalized.trim().length === 0) throw new AiClientError('empty', '服务商没有返回可用的生成内容。可以查看错误信息或手动重试。')
    return { outputText: normalized, usage }
  } catch (error) {
    if (error instanceof AiClientError) throw error
    if (error instanceof AiSseProtocolError) throw new AiClientError('invalid_response', `${error.message} 原稿未改变，未自动重试。`)
    if (options.signal.aborted && !internalTimeout) throw new AiClientError('aborted', '生成已取消。')
    if (internalTimeout !== null) throw new AiClientError('timeout', '模型服务响应超时。原稿未改变，可手动重试。')
    if (isAbortError(error)) throw new AiClientError('timeout', '模型服务响应超时。原稿未改变，可手动重试。')
    throw new AiClientError('network', '与服务商的连接中断。原稿未改变，未自动重试。')
  } finally {
    clearTimers()
    options.signal.removeEventListener('abort', onExternalAbort)
    if (reader !== null) {
      try {
        await reader.cancel()
      } catch {
        // The request may already be aborted.
      }
      try {
        reader.releaseLock()
      } catch {
        // ignore
      }
    }
  }
}

function railCheck(signal: AbortSignal): void {
  if (signal.aborted) throw new AiClientError('aborted', '生成已取消。')
}

export async function testAiConnection(
  fetchImpl: AiFetch,
  provider: ResolvedProvider,
): Promise<{ latencyMs: number; model: string }> {
  const endpoint = chatCompletionsUrl(provider.baseUrl)
  const controller = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, AI_CONNECT_TIMEOUT_MS)
  const started = Date.now()
  try {
    let response: Response
    try {
      response = await fetchImpl(endpoint, {
        method: 'POST',
        headers: headersFor(provider, false),
        body: JSON.stringify({
          model: provider.model,
          messages: [{ role: 'user', content: 'ping' }],
          ...providerThinkingFields(provider),
          max_tokens: 1,
          stream: false,
        }),
        redirect: 'error',
        signal: controller.signal,
      })
    } catch {
      if (timedOut) throw new AiClientError('timeout', '连接超时。请检查网络、Base URL 与模型名后手动重试。')
      throw new AiClientError('network', '无法连接模型服务。请检查网络、Base URL 与模型名后手动重试。')
    }
    if (!response.ok) {
      const detail = await extractErrorDetail(response, provider.apiKey)
      if (response.status === 401 || response.status === 403) throw new AiClientError('auth', '认证失败：请检查 API Key 或服务商权限。')
      if (response.status === 429) throw new AiClientError('rate_limit', '服务商提示请求过多或额度不足，请稍后手动重试。')
      throw new AiClientError('request_failed', `连接失败（HTTP ${response.status}）${detail ? `：${detail}` : '。'}不会自动重试。`)
    }
    return { latencyMs: Math.max(0, Date.now() - started), model: provider.model }
  } finally {
    clearTimeout(timer)
  }
}
