import type {
  AgentBlocker,
  AgentIntent,
  AgentPlan,
  AgentRisk,
  AgentRunStatus,
  AgentStepStatus,
  AgentToolLevel,
} from '../core/agent-protocol'

/**
 * v2.0 星尘助手的共享视图类型（main ⇄ preload ⇄ renderer）。
 *
 * 只放「界面要显示的东西」：状态、计划、步骤、问询、回执。
 * 内部实现（prompt、token 估算、补偿算法）不进这里。
 */

export interface AgentSessionView {
  id: string
  workId: string | null
  workTitle: string | null
  title: string
  status: 'active' | 'archived'
  messageCount: number
  createdAt: number
  updatedAt: number
  lastMessageAt: number
}

export interface AgentMessageView {
  id: string
  sessionId: string
  seq: number
  role: 'user' | 'assistant' | 'system'
  content: string
  runId: string | null
  degraded: boolean
  createdAt: number
}

export interface AgentStepView {
  id: string
  runId: string
  seq: number
  tool: string
  level: AgentToolLevel
  status: AgentStepStatus
  args: Record<string, unknown>
  impact: { kind: string; label: string }[]
  errorCode: string | null
  errorMessage: string | null
  startedAt: number | null
  endedAt: number | null
}

export interface AgentRunView {
  id: string
  sessionId: string
  workId: string | null
  intent: AgentIntent
  status: AgentRunStatus
  risk: AgentRisk
  totalSteps: number
  doneSteps: number
  tokensIn: number
  tokensOut: number
  tokensEstimated: boolean
  errorCode: string | null
  createdAt: number
  startedAt: number | null
  endedAt: number | null
  plan: AgentPlan | null
  steps: AgentStepView[]
}

export interface AgentAskView {
  field: string
  question: string
  options: string[]
}

export interface AgentRollbackSkipView {
  seq: number
  label: string
  reason: string
}

export type AgentEvent =
  | { type: 'run'; run: AgentRunView }
  | { type: 'step'; runId: string; step: AgentStepView }
  | { type: 'delta'; runId: string; text: string }
  | { type: 'usage'; runId: string; tokensIn: number; tokensOut: number; estimated: boolean }
  | { type: 'ask'; runId: string; sessionId: string; questions: AgentAskView[] }
  | {
      type: 'rollback'
      runId: string
      applied: number
      skipped: AgentRollbackSkipView[]
    }

export interface AgentSendResult {
  run: AgentRunView
  session: AgentSessionView
  /** 想执行时被问询，需要作者先回答。 */
  questions: AgentAskView[]
  /** 纯对话的回执（没有计划时直接显示在气泡里）。 */
  reply: string
}

export type { AgentBlocker }
