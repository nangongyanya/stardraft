import type { AiUsage } from '@shared/types'
import {
  AGENT_CONTEXT_BUDGET_CHARS,
  AGENT_HISTORY_TURNS,
  AGENT_PLAN_RETRY_LIMIT,
  agentPlanSchema,
  estimateAgentTokens,
  extractAgentPlanJson,
  planNeedsAnswers,
  type AgentPlan,
} from '../../../core/agent-protocol'
import { validateAgentPlanSteps, type ValidatedAgentPlanStep } from '../../../core/agent-tools'
import type { Db } from '../../db/repositories'
import { validation } from '../../errors'
import { AiClientError, streamAiChat, type AiFetch, type ChatMessage } from '../ai/client'
import { electronSafeStorageCipher, type SecretCipher } from '../ai/cipher'
import { resolveAiProvider, resolveTaskProviderId, type ResolvedProvider } from '../ai/providers'
import { buildAgentSnapshot, type AgentPlanningSnapshot } from './context'
import { buildAgentSystemPrompt, buildAgentUserPrompt } from './prompt'

/**
 * v2.0 规划器（tech §十四 第 3 步）：一句话 → 一份严格校验过的计划。
 *
 * 三条边界：
 * 1. 只产出计划，不碰数据。任何写库都发生在执行器里。
 * 2. 模型不可信：schema 严格校验 + 工具白名单 + 指代解析，任何一项不过就整份丢弃。
 * 3. 失败可解释：重试一次（第二次换成宽松抽取），仍失败返回 `invalid`，附一段作者能看懂的说明。
 */

export type AgentPlanInvalidReason = 'bad_json' | 'schema' | 'unknown_tool' | 'invalid_args' | 'empty_output'

export type AgentPlanOutcome =
  | { kind: 'plan'; plan: AgentPlan; steps: ValidatedAgentPlanStep[] }
  | { kind: 'blockers'; plan: AgentPlan }
  | { kind: 'invalid'; reason: AgentPlanInvalidReason; message: string; reply: string }

export interface AgentPlanResult {
  outcome: AgentPlanOutcome
  /** 最后一次模型原始输出（诊断卡与历史留档用）。 */
  raw: string
  tokensIn: number
  tokensOut: number
  estimatedTokens: boolean
  attempts: number
  providerName: string
}

export interface AgentPlannerDeps {
  db: Db
  fetchImpl: AiFetch
  cipher?: SecretCipher
  now?: () => number
  /** 测试与未来「换供应商」入口用；缺省按任务绑定 / 全局活动供应商。 */
  providerId?: string | null
}

export interface AgentPlannerHistoryTurn {
  role: 'user' | 'assistant'
  content: string
}

export interface AgentPlannerRequest {
  workId: string | null
  viewLabel?: string | null
  userText: string
  history?: AgentPlannerHistoryTurn[]
  /** 这次运行的 token 预算，用于提前拒绝明显放不下的上下文。 */
  tokenBudget?: number
}

export interface AgentPlannerHooks {
  signal: AbortSignal
  onDelta?: (text: string) => void
  onUsage?: (usage: AiUsage) => void
}

const HISTORY_CHAR_BUDGET = Math.floor(AGENT_CONTEXT_BUDGET_CHARS * 0.6)

export function resolveAgentProvider(deps: AgentPlannerDeps): ResolvedProvider {
  const providerId = deps.providerId ?? resolveTaskProviderId(deps.db, 'agent')
  return resolveAiProvider(deps.db, providerId, deps.cipher ?? electronSafeStorageCipher)
}

/** 把历史压到预算内：从最新往回取，凑满即停（保序）。 */
export function clipAgentHistory(history: AgentPlannerHistoryTurn[] | undefined): AgentPlannerHistoryTurn[] {
  if (history === undefined || history.length === 0) return []
  const picked: AgentPlannerHistoryTurn[] = []
  let used = 0
  for (let i = history.length - 1; i >= 0 && picked.length < AGENT_HISTORY_TURNS * 2; i -= 1) {
    const turn = history[i]
    const content = turn.content.trim()
    if (content.length === 0) continue
    if (used + content.length > HISTORY_CHAR_BUDGET) break
    picked.unshift({ role: turn.role, content })
    used += content.length
  }
  return picked
}

function invalidReply(reason: AgentPlanInvalidReason): string {
  switch (reason) {
    case 'empty_output':
      return '模型没有返回可用的计划，这次没有改动任何内容。可以再说一次，或换一个更具体的说法。'
    case 'bad_json':
      return '模型返回的内容不是合法 JSON，这次没有改动任何内容。再试一次通常就好了。'
    case 'schema':
      return '模型返回的计划结构不符合要求，这次没有改动任何内容。可以把要求说得更具体一些再试。'
    case 'unknown_tool':
      return '模型用了一个不存在的操作，这次没有改动任何内容。可以换个说法再试。'
    case 'invalid_args':
      return '模型给的参数不合法，这次没有改动任何内容。可以补充一下对象名称或范围再试。'
  }
}

interface ParsedAttempt {
  ok: boolean
  plan?: AgentPlan
  reason?: AgentPlanInvalidReason
  message?: string
}

function parsePlan(raw: string): ParsedAttempt {
  const trimmed = raw.trim()
  if (trimmed.length === 0) return { ok: false, reason: 'empty_output', message: '模型返回为空。' }
  let json: unknown
  try {
    json = extractAgentPlanJson(trimmed)
  } catch {
    // 抽取器在「一段话里根本找不到 JSON」时抛错，这里统一当解析失败处理（会触发一次重试）。
    return { ok: false, reason: 'bad_json', message: '返回内容无法解析为 JSON。' }
  }
  if (json === null || json === undefined) {
    return { ok: false, reason: 'bad_json', message: '返回内容无法解析为 JSON。' }
  }
  const parsed = agentPlanSchema.safeParse(json)
  if (!parsed.success) {
    const first = parsed.error.issues[0]
    const path = first?.path.join('.') ?? ''
    return {
      ok: false,
      reason: 'schema',
      message: path.length > 0 ? `字段 ${path} 不符合要求：${first?.message ?? ''}` : '计划结构不符合要求。',
    }
  }
  return { ok: true, plan: parsed.data }
}

/**
 * 规划一次运行。抛错只发生在「连模型都调不到」的情形（未配置供应商 / 网络 / 超时 / 取消）；
 * 模型输出不可用属于正常返回，用 `outcome.kind === 'invalid'` 表达。
 */
export async function planAgentRun(
  deps: AgentPlannerDeps,
  request: AgentPlannerRequest,
  hooks: AgentPlannerHooks,
): Promise<AgentPlanResult> {
  const userText = request.userText.trim()
  if (userText.length === 0) throw validation('请先说说你想做什么。')

  const provider = resolveAgentProvider(deps)
  const nowMs = deps.now === undefined ? Date.now() : deps.now()
  const snapshot = buildAgentSnapshot(deps.db, request.workId, {
    nowMs,
    viewLabel: request.viewLabel ?? null,
  })

  const systemPrompt = buildAgentSystemPrompt()
  const userPrompt = buildAgentUserPrompt({ snapshot, userText })
  const history = clipAgentHistory(request.history)

  const messages: ChatMessage[] = [
    { role: 'system', content: systemPrompt },
    ...history.map((turn) => ({ role: turn.role, content: turn.content }) as ChatMessage),
    { role: 'user', content: userPrompt },
  ]

  const estimatedPromptTokens = estimateAgentTokens(messages.map((message) => message.content).join('\n'))
  if (request.tokenBudget !== undefined && estimatedPromptTokens > request.tokenBudget) {
    throw validation('这次对话的上下文太长了，先新建一个会话再继续。')
  }

  let tokensIn = 0
  let tokensOut = 0
  let estimatedTokens = true
  let raw = ''
  let attempts = 0
  let lastInvalid: ParsedAttempt = { ok: false, reason: 'empty_output', message: '未尝试调用模型。' }

  for (let attempt = 0; attempt <= AGENT_PLAN_RETRY_LIMIT; attempt += 1) {
    attempts = attempt + 1
    const attemptMessages: ChatMessage[] =
      attempt === 0
        ? messages
        : [
            ...messages,
            { role: 'assistant', content: raw.slice(0, 4000) },
            {
              role: 'user',
              content: `上一份输出不能用（${lastInvalid.message ?? '格式不对'}）。只输出一个符合要求的 JSON 对象，不要任何其他文字。`,
            },
          ]

    const response = await streamAiChat(deps.fetchImpl, provider, '', {
      signal: hooks.signal,
      messages: attemptMessages,
      responseFormat: attempt === 0 ? 'json_object' : 'text',
      onDelta: hooks.onDelta ?? (() => {}),
      onUsage: (usage) => {
        tokensIn = usage.promptTokens ?? 0
        tokensOut = usage.completionTokens ?? 0
        estimatedTokens = false
        hooks.onUsage?.(usage)
      },
    })

    raw = response.outputText
    if (estimateAgentTokens(raw) > 0 && tokensOut === 0) {
      tokensOut = estimateAgentTokens(raw)
      tokensIn = estimatedPromptTokens
      estimatedTokens = true
    }

    const parsed = parsePlan(raw)
    if (!parsed.ok || parsed.plan === undefined) {
      lastInvalid = parsed
      continue
    }

    const plan = parsed.plan
    // 模型同时给 blockers 和 steps 时不猜它的意图：问作者更安全，steps 丢掉。
    if (planNeedsAnswers(plan)) {
      return {
        outcome: { kind: 'blockers', plan: { ...plan, steps: [] } },
        raw,
        tokensIn,
        tokensOut,
        estimatedTokens,
        attempts,
        providerName: provider.name,
      }
    }

    if (plan.steps.length === 0) {
      return {
        outcome: { kind: 'plan', plan, steps: [] },
        raw,
        tokensIn,
        tokensOut,
        estimatedTokens,
        attempts,
        providerName: provider.name,
      }
    }

    const validated = validateAgentPlanSteps(plan)
    if (!validated.ok) {
      lastInvalid = {
        ok: false,
        reason: validated.reason === 'unknown_tool' ? 'unknown_tool' : 'invalid_args',
        message: `第 ${validated.seq} 步（${validated.reason === 'unknown_tool' ? '未知工具' : '参数不合法'}）：${validated.message}`,
      }
      continue
    }

    return {
      outcome: { kind: 'plan', plan, steps: validated.steps },
      raw,
      tokensIn,
      tokensOut,
      estimatedTokens,
      attempts,
      providerName: provider.name,
    }
  }

  const reason = lastInvalid.reason ?? 'schema'
  return {
    outcome: { kind: 'invalid', reason, message: lastInvalid.message ?? '输出不可用。', reply: invalidReply(reason) },
    raw,
    tokensIn,
    tokensOut,
    estimatedTokens,
    attempts,
    providerName: provider.name,
  }
}

/** 供渲染层/诊断卡复用的快照出口（历史会话重开时也能按当前结构重算上下文）。 */
export type { AgentPlanningSnapshot }

/** 把 AI 客户端错误翻成作者能懂的一句话；取消不提示。 */
export function describeAgentError(error: unknown): string {
  if (error instanceof AiClientError) {
    switch (error.code) {
      case 'aborted':
        return '已取消。'
      case 'timeout':
        return '模型服务响应超时，这次没有改动任何内容。'
      case 'network':
        return '连不上模型服务，请检查网络或服务地址。'
      case 'auth':
        return '模型服务拒绝了这次请求的密钥，请到「服务与模板」检查。'
      case 'rate_limit':
        return '模型服务限流了，等一会儿再试。'
      case 'too_large':
        return '这次要处理的内容太大，超出了可接收的上限。'
      default:
        return '模型服务返回了异常结果，这次没有改动任何内容。'
    }
  }
  return error instanceof Error ? error.message : '出现了未知错误。'
}
