import { z } from 'zod'
import type { AgentMessageView, AgentRunView, AgentSessionView } from './agent'

/**
 * v2.0 `agent:invoke` 的请求协议（tech §十）。
 *
 * 单通道 + `op` 联合，和 `creation:invoke` 同款：所有字段 `.strict()`，
 * 多传一个字段就整份拒绝，避免渲染层的笔误被静默忽略。
 */

const id = z.string().trim().min(1).max(100)

export const agentInvokeRequestSchema = z.discriminatedUnion('op', [
  z.object({ op: z.literal('sessions.create'), workId: id.nullable(), title: z.string().trim().max(60).optional() }).strict(),
  z.object({ op: z.literal('sessions.list'), workId: id.nullable() }).strict(),
  z.object({ op: z.literal('sessions.get'), sessionId: id }).strict(),
  z.object({ op: z.literal('sessions.rename'), sessionId: id, title: z.string().trim().min(1).max(60) }).strict(),
  z.object({ op: z.literal('sessions.delete'), sessionId: id }).strict(),
  z.object({ op: z.literal('sessions.clearAll'), workId: id.nullable() }).strict(),
  z.object({
    op: z.literal('messages.send'),
    sessionId: id,
    text: z.string().trim().min(1).max(20000),
    viewLabel: z.string().trim().max(80).nullable().optional(),
  }).strict(),
  z.object({ op: z.literal('runs.get'), runId: id }).strict(),
  z.object({ op: z.literal('runs.list'), sessionId: id }).strict(),
  z.object({ op: z.literal('runs.confirm'), runId: id }).strict(),
  z.object({ op: z.literal('runs.confirmStep'), runId: id, stepId: id, approve: z.boolean() }).strict(),
  z.object({ op: z.literal('runs.cancel'), runId: id }).strict(),
  z.object({ op: z.literal('runs.rollback'), runId: id }).strict(),
  z.object({ op: z.literal('runs.answer'), runId: id, field: id, value: z.string().trim().min(1).max(2000) }).strict(),
  z.object({
    op: z.literal('runs.revalidate'),
    runId: id,
    edits: z.array(z.object({ seq: z.number().int().min(1).max(12), args: z.record(z.string(), z.unknown()) }).strict()).max(12),
  }).strict(),
  z.object({ op: z.literal('runs.retryStep'), runId: id, stepId: id }).strict(),
  z.object({ op: z.literal('runs.skipStep'), runId: id, stepId: id }).strict(),
  z.object({ op: z.literal('runs.resume'), runId: id }).strict(),
  z.object({ op: z.literal('runs.stop'), runId: id }).strict(),
  z.object({ op: z.literal('providers.status') }).strict(),
])

export type AgentInvokeRequest = z.infer<typeof agentInvokeRequestSchema>

/** `sessions.get` 的返回：会话 + 消息流 + 该会话的任务列表。 */
export interface AgentSessionDetail {
  session: AgentSessionView
  messages: AgentMessageView[]
  runs: AgentRunView[]
}

/** `providers.status`：助手有没有可用的模型服务。 */
export interface AgentProviderStatus {
  configured: boolean
  providerName: string | null
}
