import { z } from 'zod'

/**
 * v2.0 星尘助手的计划协议（纯逻辑，可被 main 与 renderer 共用）。
 *
 * 设计约束：
 * - 模型只输出一个严格 JSON 对象（PRD P-4），由这里校验形状、由 core/agent-tools.ts 校验工具参数。
 * - `risk` 不由模型声明，一律由 tools 注册表的 level 派生（tech §4.3）。
 * - 参数里的对象 id 只接受 uuid 或 `$step:N`（可带 `.field`）引用，绝不给模型自由发挥的空间。
 */

/** 单个任务最多步数。 */
export const AGENT_MAX_STEPS = 12
/** 单任务 token 预算默认值；运行时可从设置覆盖。 */
export const AGENT_DEFAULT_TOKEN_BUDGET = 60_000
/** 预算告警阈值（占预算比例）。 */
export const AGENT_BUDGET_WARN_RATIO = 0.8
/** 带入上下文的最近对话轮数（user+assistant 各一轮）。 */
export const AGENT_HISTORY_TURNS = 8
/** 规划时上下文预算（字）。 */
export const AGENT_CONTEXT_BUDGET_CHARS = 6000
/** 计划 JSON 无效时的重试次数。 */
export const AGENT_PLAN_RETRY_LIMIT = 1
/** 一个会话连续降级多少次后建议换模型。 */
export const AGENT_DEGRADE_AFTER_FAILURES = 2
/** L2 步骤等待用户二次确认的最长时间，超时视作用户取消该步。 */
export const AGENT_DESTRUCTIVE_CONFIRM_TTL_MS = 5 * 60 * 1000

export const agentIntentSchema = z.enum(['build_work', 'write_chapters', 'rewrite_chapter', 'diagnose', 'chat'])
export type AgentIntent = z.infer<typeof agentIntentSchema>

export const agentRiskSchema = z.enum(['low', 'mid', 'high'])
export type AgentRisk = z.infer<typeof agentRiskSchema>

export const agentToolLevelSchema = z.enum(['read', 'write', 'destructive'])
export type AgentToolLevel = z.infer<typeof agentToolLevelSchema>

export const agentRunStatusSchema = z.enum([
  'pending',
  'running',
  'paused',
  'completed',
  'failed',
  'cancelled',
  'interrupted',
  'rolled_back',
])
export type AgentRunStatus = z.infer<typeof agentRunStatusSchema>

export const agentStepStatusSchema = z.enum([
  'pending',
  'running',
  'succeeded',
  'failed',
  'skipped',
  'cancelled',
])
export type AgentStepStatus = z.infer<typeof agentStepStatusSchema>

/** `$step:N` / `$step:N.field`：引用计划里第 N 步（1-based）的产出。 */
export const AGENT_STEP_REF_PATTERN = /^\$step:([1-9][0-9]*)((?:\.[A-Za-z][A-Za-z0-9]*|\.[0-9]+)*)$/

export const agentIdOrRefSchema = z.union([
  z.uuid(),
  z.string().regex(AGENT_STEP_REF_PATTERN, '需要 uuid 或 $step:N 引用'),
])
export type AgentIdOrRef = z.infer<typeof agentIdOrRefSchema>

export const agentBlockerSchema = z
  .object({
    field: z.string().min(1).max(40),
    question: z.string().min(1).max(60),
    options: z.array(z.string().min(1).max(60)).max(3).default([]),
  })
  .strict()
export type AgentBlocker = z.infer<typeof agentBlockerSchema>

export const agentPlanStepSchema = z
  .object({
    tool: z.string().min(1).max(60),
    args: z.record(z.string(), z.unknown()).default({}),
    why: z.string().max(80).default(''),
  })
  .strict()
export type AgentPlanStep = z.infer<typeof agentPlanStepSchema>

export const agentPlanSchema = z
  .object({
    reply: z.string().min(1).max(4000),
    intent: agentIntentSchema,
    assumptions: z.array(z.string().min(1).max(120)).max(8).default([]),
    blockers: z.array(agentBlockerSchema).max(3).default([]),
    steps: z.array(agentPlanStepSchema).max(AGENT_MAX_STEPS).default([]),
  })
  .strict()
export type AgentPlan = z.infer<typeof agentPlanSchema>

export interface AgentStepRefTarget {
  seq: number
  result: Record<string, unknown> | null
}

export interface AgentResolvedStepArgs {
  args: Record<string, unknown>
  /** 该步引用到的更早步骤序号（1-based），用于 journal 与调试。 */
  refs: number[]
}

export class AgentRefError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'AgentRefError'
  }
}

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

function resolveRefValue(raw: string, seq: number, bySeq: Map<number, AgentStepRefTarget>): unknown {
  const match = AGENT_STEP_REF_PATTERN.exec(raw)
  if (match === null) return raw
  const target = Number.parseInt(match[1]!, 10)
  // `$step:2` 默认取 id；`$step:1.volumes.0.id` 按路径逐段走（字段或数组下标）。
  const segments = match[2] === undefined || match[2].length === 0 ? ['id'] : match[2].slice(1).split('.')
  const path = segments.join('.')
  if (target >= seq) {
    throw new AgentRefError(`第 ${seq} 步引用了第 ${target} 步，只能引用更早的步骤。`)
  }
  const source = bySeq.get(target)
  if (source === undefined) {
    throw new AgentRefError(`第 ${seq} 步引用的第 ${target} 步不存在。`)
  }
  if (source.result === null) {
    throw new AgentRefError(`第 ${seq} 步引用的第 ${target} 步没有产出。`)
  }
  let cursor: unknown = source.result
  for (const segment of segments) {
    if (!isPlainObject(cursor) && !Array.isArray(cursor)) {
      throw new AgentRefError(`第 ${seq} 步引用的第 ${target} 步里没有「${path}」。`)
    }
    cursor = (cursor as Record<string, unknown>)[segment]
  }
  if (typeof cursor !== 'string' || cursor.length === 0) {
    throw new AgentRefError(`第 ${seq} 步引用的第 ${target} 步缺少「${path}」。`)
  }
  return cursor
}

function resolveValue(
  value: unknown,
  seq: number,
  bySeq: Map<number, AgentStepRefTarget>,
  refs: Set<number>,
): unknown {
  if (typeof value === 'string' && AGENT_STEP_REF_PATTERN.test(value)) {
    const match = AGENT_STEP_REF_PATTERN.exec(value)!
    refs.add(Number.parseInt(match[1]!, 10))
    return resolveRefValue(value, seq, bySeq)
  }
  if (Array.isArray(value)) return value.map((item) => resolveValue(item, seq, bySeq, refs))
  if (isPlainObject(value)) {
    const next: Record<string, unknown> = {}
    for (const [key, item] of Object.entries(value)) {
      next[key] = resolveValue(item, seq, bySeq, refs)
    }
    return next
  }
  return value
}

/**
 * 把某一步参数里的 `$step:N` 占位解析成真实值。
 * 只允许引用**更早**且已成功的步骤，避免前向引用与执行顺序被破坏。
 */
export function resolveAgentStepRefs(
  seq: number,
  args: Record<string, unknown>,
  bySeq: Map<number, AgentStepRefTarget>,
): AgentResolvedStepArgs {
  const refs = new Set<number>()
  const resolved = resolveValue(args, seq, bySeq, refs) as Record<string, unknown>
  return { args: resolved, refs: [...refs].sort((a, b) => a - b) }
}

/** 由各步 level 派生整份计划的风险等级。 */
export function deriveRunRisk(levels: readonly AgentToolLevel[]): AgentRisk {
  if (levels.includes('destructive')) return 'high'
  if (levels.includes('write')) return 'mid'
  return 'low'
}

/** 粗略 token 估算：汉字按 1 字 ≈ 0.625 token，其它字符按 4 字符 ≈ 1 token。 */
export function estimateAgentTokens(text: string): number {
  let han = 0
  let other = 0
  for (const char of text) {
    if (char.codePointAt(0)! >= 0x2e80) han += 1
    else other += 1
  }
  return Math.max(1, Math.ceil(han / 1.6 + other / 4))
}

/** 计划是否需要先问问题（有 blocker 就不执行）。 */
export function planNeedsAnswers(plan: AgentPlan): boolean {
  return plan.blockers.length > 0
}

/** 解析模型输出文本里的第一个平衡 JSON 对象（response_format 不可用时的兜底）。 */
export function extractAgentPlanJson(raw: string): unknown {
  const trimmed = raw.trim()
  try {
    return JSON.parse(trimmed)
  } catch {
    // 落到下面的扫描逻辑。
  }
  let depth = 0
  let start = -1
  let inString = false
  let escaped = false
  for (let index = 0; index < trimmed.length; index += 1) {
    const char = trimmed[index]!
    if (inString) {
      if (escaped) escaped = false
      else if (char === '\\') escaped = true
      else if (char === '"') inString = false
      continue
    }
    if (char === '"') {
      inString = true
      continue
    }
    if (char === '{') {
      if (depth === 0) start = index
      depth += 1
      continue
    }
    if (char === '}') {
      depth -= 1
      if (depth === 0 && start >= 0) {
        const candidate = trimmed.slice(start, index + 1)
        try {
          return JSON.parse(candidate)
        } catch {
          depth = 0
          start = -1
        }
      }
    }
  }
  throw new AgentRefError('没有找到可解析的计划 JSON。')
}
