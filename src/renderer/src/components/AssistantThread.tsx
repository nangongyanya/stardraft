import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ArrowDown, Loader2 } from 'lucide-react'
import type { AgentRunView } from '@shared/agent'
import { useAgentStore } from '../lib/agentStore'
import { AssistantMessage } from './AssistantMessage'
import { AskCard } from './AskCard'
import { PlanCard } from './PlanCard'

/**
 * 对话流（design §3.1、§四、§五）。
 *
 * 顺序按消息：助手回执之后紧跟它那条计划卡/进度卡；问询卡只出现在待回答任务的卡内。
 * 新消息自动滚底；用户手动上滚后停止跟随，并出现「回到最新」浮标。
 */
export function AssistantThread({ onRollback }: { onRollback: (run: AgentRunView) => void }): React.JSX.Element {
  const messages = useAgentStore((state) => state.messages)
  const runs = useAgentStore((state) => state.runs)
  const asks = useAgentStore((state) => state.asks)
  const sending = useAgentStore((state) => state.sending)
  const committing = useAgentStore((state) => state.committing)
  const loading = useAgentStore((state) => state.loading)
  const sessions = useAgentStore((state) => state.sessions)
  const provider = useAgentStore((state) => state.provider)
  const { confirm, cancel, resume, stop, retryStep, skipStep, answer } = useAgentStore.getState()

  const scroller = useRef<HTMLDivElement>(null)
  const [follow, setFollow] = useState(true)
  const busy = sending || committing !== null

  const nodes = useMemo(() => {
    const byId = new Map(runs.map((run) => [run.id, run]))
    const placed = new Set<string>()
    const list: ReactNode[] = []
    const card = (run: AgentRunView): ReactNode => (
      <div key={`run-${run.id}`} className="agent-card-wrap">
        <PlanCard
          run={run}
          busy={busy || committing !== null}
          onConfirm={() => void confirm(run.id)}
          onCancel={() => void cancel(run.id)}
          onRollback={() => onRollback(run)}
          onResume={() => void resume(run.id)}
          onStop={() => void stop(run.id)}
          onRetryStep={(stepId) => void retryStep(run.id, stepId)}
          onSkipStep={(stepId) => void skipStep(run.id, stepId)}
        />
        {asks[run.id] === undefined ? null : (
          <AskCard questions={asks[run.id]} busy={busy} onAnswer={(field, value) => void answer(run.id, field, value)} />
        )}
      </div>
    )
    for (const message of messages) {
      if (message.role === 'system') continue
      list.push(<AssistantMessage key={message.id} message={message} />)
      const runId = message.runId
      if (runId === null || placed.has(runId)) continue
      const run = byId.get(runId)
      if (run === undefined) continue
      placed.add(runId)
      list.push(card(run))
    }
    for (const run of [...runs].sort((left, right) => left.createdAt - right.createdAt)) {
      if (placed.has(run.id)) continue
      list.push(card(run))
    }
    return list
  }, [messages, runs, asks, busy, committing, onRollback, confirm, cancel, resume, stop, retryStep, skipStep, answer])

  useEffect(() => {
    if (!follow) return
    const element = scroller.current
    if (element === null) return
    element.scrollTop = element.scrollHeight
  }, [nodes, follow])

  const onScroll = (): void => {
    const element = scroller.current
    if (element === null) return
    setFollow(element.scrollHeight - element.scrollTop - element.clientHeight < 48)
  }

  const empty = nodes.length === 0

  return (
    <div className="agent-thread-shell">
      <div className="agent-thread" ref={scroller} onScroll={onScroll} aria-live="polite">
        {loading && empty ? (
          <p className="agent-thread-hint">
            <Loader2 size={13} className="agent-spin" aria-hidden="true" /> 正在打开会话…
          </p>
        ) : null}
        {!loading && empty ? (
          <div className="agent-empty">
            <p className="agent-empty-title">
              {sessions.length === 0 ? '还没有对话' : provider.configured ? '说吧，想让我做什么？' : '还差一个 AI 服务'}
            </p>
            <p className="agent-empty-text">
              {!provider.configured
                ? '星尘助手需要先配置一个 AI 服务，配好之后才能拆解任务、写章节。'
                : sessions.length === 0
                  ? '发一句话开始：建作品、写章节、改正文、诊断补齐都能拆成步骤让你先确认。'
                  : '例如「建一部玄幻，主角是个能听懂兽语的野人」「把第 3 章按现在的设定重写」「看看这本书还缺哪些设定」。'}
            </p>
          </div>
        ) : null}
        {nodes}
        {sending ? (
          <p className="agent-thread-hint">
            <Loader2 size={13} className="agent-spin" aria-hidden="true" /> 正在按你的回答重算…
          </p>
        ) : null}
      </div>
      {follow ? null : (
        <button
          type="button"
          className="agent-jump-latest"
          onClick={() => {
            const element = scroller.current
            if (element !== null) element.scrollTop = element.scrollHeight
            setFollow(true)
          }}
        >
          <ArrowDown size={12} strokeWidth={1.8} aria-hidden="true" /> 回到最新
        </button>
      )}
    </div>
  )
}
