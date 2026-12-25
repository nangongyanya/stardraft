import { create } from 'zustand'
import type { AgentAskView, AgentEvent, AgentMessageView, AgentRunView, AgentSessionView } from '@shared/agent'
import type { AgentProviderStatus } from '@shared/agentSchemas'

/**
 * v2.0 星尘助手的前端状态（tech §十一）。
 *
 * 只存「界面要画的」：会话、消息流、任务及其步骤。
 * 任务进度完全由 `agent:event` 驱动（`run` / `step` 事件覆盖对应行），不轮询、不整表重拉。
 */

interface AgentStore {
  sessions: AgentSessionView[]
  sessionId: string | null
  messages: AgentMessageView[]
  runs: AgentRunView[]
  /** 每个暂停任务待回答的问题（`ask` 事件写入，回答后清掉）。 */
  asks: Record<string, AgentAskView[]>
  provider: AgentProviderStatus
  loading: boolean
  sending: boolean
  /** 正在执行的 runId：输入区与计划卡的按钮要立刻进「执行中」。 */
  committing: string | null
  error: string | null

  loadSessions(workId: string | null): Promise<void>
  createSession(workId: string | null): Promise<void>
  openSession(sessionId: string): Promise<void>
  renameSession(sessionId: string, title: string): Promise<void>
  deleteSession(sessionId: string): Promise<void>
  send(text: string): Promise<void>
  confirm(runId: string): Promise<void>
  cancel(runId: string): Promise<void>
  rollback(runId: string): Promise<void>
  resume(runId: string): Promise<void>
  stop(runId: string): Promise<void>
  retryStep(runId: string, stepId: string): Promise<void>
  skipStep(runId: string, stepId: string): Promise<void>
  confirmStep(runId: string, stepId: string, approve: boolean): Promise<void>
  answer(runId: string, field: string, value: string): Promise<void>
  applyEvent(event: AgentEvent): void
  clearError(): void
  reset(): void
}

const EMPTY_PROVIDER: AgentProviderStatus = { configured: false, providerName: null }

function replaceRun(runs: AgentRunView[], incoming: AgentRunView): AgentRunView[] {
  const index = runs.findIndex((run) => run.id === incoming.id)
  if (index === -1) return [incoming, ...runs]
  const next = runs.slice()
  next[index] = incoming
  return next
}

export const useAgentStore = create<AgentStore>((set, get) => ({
  sessions: [],
  sessionId: null,
  messages: [],
  runs: [],
  asks: {},
  provider: EMPTY_PROVIDER,
  loading: false,
  sending: false,
  committing: null,
  error: null,

  async loadSessions(workId) {
    set({ loading: true, error: null })
    try {
      const [list, provider] = await Promise.all([
        window.stardraft.agent.sessions.list(workId),
        window.stardraft.agent.providers.status(),
      ])
      set({
        sessions: list.ok ? list.data : [],
        provider: provider.ok ? provider.data : EMPTY_PROVIDER,
        error: list.ok ? null : list.error.message,
        loading: false,
      })
      const current = get().sessionId
      const first = list.ok ? list.data[0] : undefined
      const owned = current !== null && list.ok && list.data.some((item) => item.id === current)
      if (owned) return
      if (first === undefined) {
        // 当前作品还没有会话：清空旧作品的对话，避免跨作品串台。
        set({ sessionId: null, messages: [], runs: [], asks: {} })
        return
      }
      await get().openSession(first.id)
    } catch {
      set({ loading: false, error: '暂时读不到会话列表，请重试。' })
    }
  },

  async createSession(workId) {
    set({ error: null })
    try {
      const result = await window.stardraft.agent.sessions.create({ workId })
      if (!result.ok) {
        set({ error: result.error.message })
        return
      }
      set((state) => ({ sessions: [result.data, ...state.sessions], sessionId: result.data.id, messages: [], runs: [], asks: {} }))
    } catch {
      set({ error: '新建会话失败，请重试。' })
    }
  },

  async openSession(sessionId) {
    set({ sessionId, loading: true, error: null })
    try {
      const result = await window.stardraft.agent.sessions.get(sessionId)
      if (!result.ok) {
        set({ loading: false, error: result.error.message })
        return
      }
      set({ messages: result.data.messages, runs: result.data.runs, asks: {}, loading: false })
    } catch {
      set({ loading: false, error: '打开会话失败，请重试。' })
    }
  },

  async renameSession(sessionId, title) {
    try {
      const result = await window.stardraft.agent.sessions.rename(sessionId, title)
      if (!result.ok) {
        set({ error: result.error.message })
        return
      }
      set((state) => ({ sessions: state.sessions.map((item) => (item.id === sessionId ? result.data : item)) }))
    } catch {
      set({ error: '重命名会话失败，请重试。' })
    }
  },

  async deleteSession(sessionId) {
    try {
      const result = await window.stardraft.agent.sessions.delete(sessionId)
      if (!result.ok) {
        set({ error: result.error.message })
        return
      }
      const rest = get().sessions.filter((item) => item.id !== sessionId)
      set({ sessions: rest, sessionId: rest[0]?.id ?? null, messages: [], runs: [], asks: {} })
      if (rest[0] !== undefined) await get().openSession(rest[0].id)
    } catch {
      set({ error: '删除会话失败，请重试。' })
    }
  },

  async send(text) {
    const sessionId = get().sessionId
    if (sessionId === null) {
      set({ error: '先新建一个会话。' })
      return
    }
    set({ sending: true, error: null })
    try {
      const result = await window.stardraft.agent.messages.send({ sessionId, text })
      if (!result.ok) {
        set({ sending: false, error: result.error.message })
        return
      }
      // 服务端可能同时落了 user 消息与助手回执，重拉一次最稳（消息条数很小）。
      const detail = await window.stardraft.agent.sessions.get(sessionId)
      set((state) => ({
        sending: false,
        messages: detail.ok ? detail.data.messages : state.messages,
        runs: detail.ok ? detail.data.runs : replaceRun(state.runs, result.data.run),
        sessions: state.sessions.map((item) => (item.id === sessionId ? result.data.session : item)),
      }))
    } catch {
      set({ sending: false, error: '发送失败，请检查网络或模型服务后重试。' })
    }
  },

  async confirm(runId) {
    set({ committing: runId, error: null })
    try {
      const result = await window.stardraft.agent.runs.confirm(runId)
      if (!result.ok) {
        set({ committing: null, error: result.error.message })
        return
      }
      set((state) => ({ runs: replaceRun(state.runs, result.data) }))
    } catch {
      set({ committing: null, error: '启动任务失败，请重试。' })
    }
  },

  async cancel(runId) {
    try {
      const result = await window.stardraft.agent.runs.cancel(runId)
      if (!result.ok) {
        set({ error: result.error.message })
        return
      }
      set((state) => ({ runs: replaceRun(state.runs, result.data), committing: null }))
    } catch {
      set({ error: '取消任务失败，请重试。' })
    }
  },

  async rollback(runId) {
    try {
      const result = await window.stardraft.agent.runs.rollback(runId)
      if (!result.ok) {
        set({ error: result.error.message })
        return
      }
      set((state) => ({ runs: replaceRun(state.runs, result.data) }))
    } catch {
      set({ error: '回滚失败，请重试。' })
    }
  },

  async resume(runId) {
    set({ committing: runId, error: null })
    try {
      const result = await window.stardraft.agent.runs.resume(runId)
      if (!result.ok) {
        set({ committing: null, error: result.error.message })
        return
      }
      const fresh = await window.stardraft.agent.runs.get(runId)
      set((state) => ({ runs: fresh.ok ? replaceRun(state.runs, fresh.data) : state.runs }))
    } catch {
      set({ committing: null, error: '继续任务失败，请重试。' })
    }
  },

  async stop(runId) {
    try {
      const result = await window.stardraft.agent.runs.stop(runId)
      if (!result.ok) {
        set({ error: result.error.message })
        return
      }
      const fresh = await window.stardraft.agent.runs.get(runId)
      set((state) => ({ runs: fresh.ok ? replaceRun(state.runs, fresh.data) : state.runs, committing: null }))
    } catch {
      set({ error: '停止任务失败，请重试。' })
    }
  },

  async retryStep(runId, stepId) {
    set({ committing: runId, error: null })
    try {
      const result = await window.stardraft.agent.runs.retryStep({ runId, stepId })
      if (!result.ok) {
        set({ committing: null, error: result.error.message })
        return
      }
      const fresh = await window.stardraft.agent.runs.get(runId)
      set((state) => ({ runs: fresh.ok ? replaceRun(state.runs, fresh.data) : state.runs }))
    } catch {
      set({ committing: null, error: '重试这一步失败，请重试。' })
    }
  },

  async skipStep(runId, stepId) {
    set({ committing: runId, error: null })
    try {
      const result = await window.stardraft.agent.runs.skipStep({ runId, stepId })
      if (!result.ok) {
        set({ committing: null, error: result.error.message })
        return
      }
      const fresh = await window.stardraft.agent.runs.get(runId)
      set((state) => ({ runs: fresh.ok ? replaceRun(state.runs, fresh.data) : state.runs }))
    } catch {
      set({ committing: null, error: '跳过这一步失败，请重试。' })
    }
  },

  async confirmStep(runId, stepId, approve) {
    try {
      await window.stardraft.agent.runs.confirmStep({ runId, stepId, approve })
    } catch {
      set({ error: '这一步的确认没有送达，请重试。' })
    }
  },

  async answer(runId, field, value) {
    set({ sending: true, error: null })
    try {
      const result = await window.stardraft.agent.runs.answer({ runId, field, value })
      if (!result.ok) {
        set({ sending: false, error: result.error.message })
        return
      }
      const sessionId = get().sessionId
      if (sessionId !== null) {
        const detail = await window.stardraft.agent.sessions.get(sessionId)
        set({
          sending: false,
          messages: detail.ok ? detail.data.messages : get().messages,
          runs: detail.ok ? detail.data.runs : get().runs,
          asks: {},
        })
      } else {
        set({ sending: false })
      }
    } catch {
      set({ sending: false, error: '提交回答失败，请重试。' })
    }
  },

  applyEvent(event) {
    if (event.type === 'run') {
      set((state) => ({
        runs: replaceRun(state.runs, event.run),
        committing: event.run.status === 'running' ? event.run.id : state.committing === event.run.id ? null : state.committing,
      }))
      return
    }
    if (event.type === 'step') {
      set((state) => ({
        runs: state.runs.map((run) =>
          run.id === event.runId
            ? { ...run, steps: run.steps.map((step) => (step.id === event.step.id ? event.step : step)) }
            : run,
        ),
      }))
      return
    }
    if (event.type === 'usage') {
      set((state) => ({
        runs: state.runs.map((run) =>
          run.id === event.runId
            ? { ...run, tokensIn: event.tokensIn, tokensOut: event.tokensOut, tokensEstimated: event.estimated }
            : run,
        ),
      }))
      return
    }
    if (event.type === 'ask') {
      set((state) => ({ asks: { ...state.asks, [event.runId]: event.questions } }))
      return
    }
    if (event.type === 'rollback') {
      // 回滚结果本身由随后的 `run` 事件收口，这里只清掉「执行中」。
      set({ committing: null })
    }
  },

  clearError() {
    set({ error: null })
  },

  reset() {
    set({
      sessions: [],
      sessionId: null,
      messages: [],
      runs: [],
      asks: {},
      loading: false,
      sending: false,
      committing: null,
      error: null,
    })
  },
}))
