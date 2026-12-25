import { eq } from 'drizzle-orm'
import { agentInvokeRequestSchema, type AgentProviderStatus, type AgentSessionDetail } from '@shared/agentSchemas'
import type { Db } from '../../db/repositories'
import * as schema from '../../db/schema'
import { parseRequest } from '../../ipc/envelope'
import { resolveTaskProviderId } from '../ai/providers'
import type { AgentRuntime } from './runtime'

/**
 * `agent:invoke` 的 op 分发（tech §十）。
 *
 * 这里只做「校验 + 转调」：业务规则都在 `AgentRuntime` 里，
 * `workId` 一律从 session / run 推导，不采信渲染层传的值。
 */
export async function handleAgentRequest(
  deps: { runtime: AgentRuntime; db: Db },
  payload: unknown,
): Promise<unknown> {
  const request = parseRequest(agentInvokeRequestSchema, payload)
  switch (request.op) {
    case 'sessions.create': {
      const input: { workId: string | null; title?: string } = { workId: request.workId }
      if (request.title !== undefined) input.title = request.title
      return deps.runtime.createSession(input)
    }
    case 'sessions.list':
      return deps.runtime.listSessions(request.workId)
    case 'sessions.get': {
      const detail: AgentSessionDetail = {
        session: deps.runtime.getSession(request.sessionId),
        messages: deps.runtime.listMessages(request.sessionId),
        runs: deps.runtime.listRuns(request.sessionId),
      }
      return detail
    }
    case 'sessions.rename':
      return deps.runtime.renameSession(request.sessionId, request.title)
    case 'sessions.delete':
      return deps.runtime.deleteSession(request.sessionId)
    case 'sessions.clearAll':
      return deps.runtime.clearAllSessions(request.workId)
    case 'messages.send':
      return deps.runtime.sendMessage({
        sessionId: request.sessionId,
        text: request.text,
        viewLabel: request.viewLabel ?? null,
      })
    case 'runs.get':
      return deps.runtime.getRun(request.runId)
    case 'runs.list':
      return deps.runtime.listRuns(request.sessionId)
    case 'runs.confirm':
      return deps.runtime.confirmRun(request.runId)
    case 'runs.confirmStep':
      return deps.runtime.confirmStep({
        runId: request.runId,
        stepId: request.stepId,
        approve: request.approve,
      })
    case 'runs.cancel':
      return deps.runtime.cancelRun(request.runId)
    case 'runs.rollback':
      return deps.runtime.rollbackRun(request.runId)
    case 'runs.answer':
      return deps.runtime.answerRun({ runId: request.runId, field: request.field, value: request.value })
    case 'runs.revalidate':
      return deps.runtime.revalidateRun({ runId: request.runId, edits: request.edits })
    case 'runs.retryStep':
      return deps.runtime.retryStep({ runId: request.runId, stepId: request.stepId })
    case 'runs.skipStep':
      return deps.runtime.skipStep({ runId: request.runId, stepId: request.stepId })
    case 'runs.resume':
      return deps.runtime.resumeRun(request.runId)
    case 'runs.stop':
      return deps.runtime.stopRun(request.runId)
    case 'providers.status':
      return agentProviderStatus(deps.db)
    default:
      // 联合类型已穷尽；留兜底是为了 channel 传进来未知 op 时仍给出可读错误。
      return null
  }
}

/** 助手用哪个模型服务：先看 `aiTaskProviderId.agent`，再落到全局当前服务。 */
export function agentProviderStatus(db: Db): AgentProviderStatus {
  const providerId = resolveTaskProviderId(db, 'agent')
  if (providerId === null) return { configured: false, providerName: null }
  const row = db
    .select({ name: schema.aiProviders.name })
    .from(schema.aiProviders)
    .where(eq(schema.aiProviders.id, providerId))
    .get()
  if (row === undefined) return { configured: false, providerName: null }
  return { configured: true, providerName: row.name }
}
