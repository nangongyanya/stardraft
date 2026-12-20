import type { AiUsage } from '@shared/types'

export class AiSseProtocolError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'AiSseProtocolError'
  }
}

export interface AiSseStep {
  deltas: string[]
  usage: AiUsage | null
  done: boolean
  finishReason: string | null
}

function emptyUsage(): AiUsage {
  return { promptTokens: null, completionTokens: null, totalTokens: null }
}

function tokenOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null
}

export function parseAiUsage(raw: unknown): AiUsage | null {
  if (typeof raw !== 'object' || raw === null) return null
  const value = raw as Record<string, unknown>
  const promptTokens = tokenOrNull(value.prompt_tokens)
  const completionTokens = tokenOrNull(value.completion_tokens)
  const totalTokens = tokenOrNull(value.total_tokens)
  if (promptTokens === null && completionTokens === null && totalTokens === null) return null
  return { promptTokens, completionTokens, totalTokens }
}

interface ChunkPayload {
  choices?: unknown
  usage?: unknown
}

function parsePayload(data: string): { deltas: string[]; usage: AiUsage | null; finishReason: string | null } {
  let raw: unknown
  try {
    raw = JSON.parse(data) as unknown
  } catch {
    throw new AiSseProtocolError('服务商返回了无法解析的流式数据。')
  }
  if (typeof raw !== 'object' || raw === null) throw new AiSseProtocolError('服务商返回了无效的响应结构。')
  const payload = raw as ChunkPayload
  if (!Array.isArray(payload.choices)) {
    if (payload.choices === undefined && payload.usage !== undefined) {
      return { deltas: [], usage: parseAiUsage(payload.usage), finishReason: null }
    }
    throw new AiSseProtocolError('服务商响应缺少 choices。')
  }
  const deltas: string[] = []
  let finishReason: string | null = null
  for (const item of payload.choices) {
    if (typeof item !== 'object' || item === null) throw new AiSseProtocolError('服务商响应包含无效的候选内容。')
    const choice = item as { delta?: unknown; message?: unknown; finish_reason?: unknown }
    if (choice.finish_reason !== undefined && choice.finish_reason !== null) {
      if (typeof choice.finish_reason !== 'string') throw new AiSseProtocolError('服务商返回了无效的结束原因。')
      finishReason = choice.finish_reason
    }
    const container =
      choice.delta !== undefined
        ? choice.delta
        : choice.message !== undefined
          ? choice.message
          : null
    if (container !== null) {
      if (typeof container !== 'object') throw new AiSseProtocolError('服务商响应包含无效的增量。')
      const content = (container as { content?: unknown }).content
      if (content !== undefined && content !== null) {
        if (typeof content !== 'string') throw new AiSseProtocolError('服务商返回了暂不支持的内容格式。')
        if (content.length > 0) deltas.push(content)
      }
    }
  }
  return { deltas, usage: parseAiUsage(payload.usage), finishReason }
}

export class AiSseParser {
  private buffer = ''
  private dataLines: string[] = []
  private done = false
  private finishReason: string | null = null
  private usage: AiUsage | null = null

  feed(chunk: string): AiSseStep {
    if (this.done) return { deltas: [], usage: null, done: true, finishReason: this.finishReason }
    this.buffer += chunk
    const deltas: string[] = []
    let sawDone = false
    let stepUsage: AiUsage | null = null
    for (;;) {
      const newline = this.buffer.indexOf('\n')
      if (newline < 0) break
      let line = this.buffer.slice(0, newline)
      this.buffer = this.buffer.slice(newline + 1)
      if (line.endsWith('\r')) line = line.slice(0, -1)
      if (line === '') {
        const dispatch = this.dispatch()
        if (dispatch.done) sawDone = true
        if (dispatch.usage !== null) stepUsage = dispatch.usage
        deltas.push(...dispatch.deltas)
        if (this.done) {
          this.buffer = ''
          break
        }
      } else if (line.startsWith('data:')) {
        this.dataLines.push(line.slice(5).replace(/^ /u, ''))
      }
    }
    return { deltas, usage: stepUsage, done: sawDone || this.done, finishReason: this.finishReason }
  }

  private dispatch(): { deltas: string[]; usage: AiUsage | null; done: boolean } {
    if (this.dataLines.length === 0) return { deltas: [], usage: null, done: false }
    const data = this.dataLines.join('\n')
    this.dataLines = []
    if (data.trim() === '[DONE]') {
      this.done = true
      return { deltas: [], usage: null, done: true }
    }
    const parsed = parsePayload(data)
    if (parsed.finishReason !== null) this.finishReason = parsed.finishReason
    if (parsed.usage !== null) this.usage = parsed.usage
    return { deltas: parsed.deltas, usage: parsed.usage, done: false }
  }

  end(): AiSseStep {
    if (!this.done) {
      if (this.buffer.length > 0) {
        if (this.buffer.endsWith('\r')) this.buffer = this.buffer.slice(0, -1)
        if (this.buffer.startsWith('data:')) this.dataLines.push(this.buffer.slice(5).replace(/^ /u, ''))
        this.buffer = ''
      }
      const finalDispatch = this.dispatch()
      if (finalDispatch.done) return { deltas: finalDispatch.deltas, usage: finalDispatch.usage, done: true, finishReason: this.finishReason }
      if (!this.done && this.finishReason === null) {
        throw new AiSseProtocolError('响应流在完成前中断。')
      }
      return { deltas: finalDispatch.deltas, usage: finalDispatch.usage, done: true, finishReason: this.finishReason }
    }
    return { deltas: [], usage: this.usage, done: true, finishReason: this.finishReason }
  }
}

export function parseAiNonStreamJson(raw: string): { text: string; usage: AiUsage | null; finishReason: string | null } {
  let parsed: unknown
  try {
    parsed = JSON.parse(raw) as unknown
  } catch {
    throw new AiSseProtocolError('服务商返回了无法解析的响应。')
  }
  if (typeof parsed !== 'object' || parsed === null) throw new AiSseProtocolError('服务商返回了无效的响应结构。')
  const payload = parsed as { choices?: unknown; usage?: unknown }
  if (!Array.isArray(payload.choices) || payload.choices.length === 0) {
    throw new AiSseProtocolError('服务商响应缺少 choices。')
  }
  const first = payload.choices[0]
  if (typeof first !== 'object' || first === null) throw new AiSseProtocolError('服务商返回了无效的候选内容。')
  const choice = first as { message?: unknown; finish_reason?: unknown }
  if (typeof choice.message !== 'object' || choice.message === null) throw new AiSseProtocolError('服务商响应缺少 message。')
  const content = (choice.message as { content?: unknown }).content
  if (typeof content !== 'string') throw new AiSseProtocolError('服务商返回了暂不支持的内容格式。')
  return {
    text: content,
    usage: parseAiUsage(payload.usage),
    finishReason: typeof choice.finish_reason === 'string' ? choice.finish_reason : null,
  }
}

export { emptyUsage }
