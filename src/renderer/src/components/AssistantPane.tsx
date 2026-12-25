import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { History, Loader2, Plus, Settings, Sparkles, X } from 'lucide-react'
import type { AgentRunView } from '@shared/agent'
import { useAgentStore } from '../lib/agentStore'
import { ConfirmDialog } from './ConfirmDialog'
import { AssistantThread } from './AssistantThread'

const WIDTH_KEY = 'stardraft.assistant.width'
const MIN_WIDTH = 360
const MAX_WIDTH = 480
const DEFAULT_WIDTH = 400

const CONFIRM_LABEL: Record<string, string> = {
  chapter_update: '覆盖正文',
  chapter_delete: '删除章节',
  'candidate.finalize': '覆盖正文',
  batch_replace: '执行批量替换',
}

function readWidth(): number {
  try {
    const raw = window.localStorage.getItem(WIDTH_KEY)
    const parsed = raw === null ? Number.NaN : Number.parseInt(raw, 10)
    if (Number.isFinite(parsed)) return Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, parsed))
  } catch {
    /* localStorage 不可用时退回默认宽 */
  }
  return DEFAULT_WIDTH
}

/**
 * 星尘助手侧栏（design §三）：头 + 作用域条 + 对话流 + 输入区。
 *
 * 宽度与收起态只记本机（localStorage），不入库；专注模式下由上层整体不渲染。
 */
export function AssistantPane({
  workId,
  workTitle,
  onCollapse,
  onOpenAiSettings,
  onSettled,
}: {
  workId: string | null
  workTitle: string | null
  onCollapse: () => void
  onOpenAiSettings: () => void
  /** 任务从「跑起来了」进入终态（完成 / 失败 / 取消 / 中断）时通知上层刷新视图。 */
  onSettled?: (run: AgentRunView) => void
}): React.JSX.Element {
  const sessionId = useAgentStore((state) => state.sessionId)
  const sessions = useAgentStore((state) => state.sessions)
  const runs = useAgentStore((state) => state.runs)
  const provider = useAgentStore((state) => state.provider)
  const error = useAgentStore((state) => state.error)
  const sending = useAgentStore((state) => state.sending)

  const [width, setWidth] = useState(readWidth)
  const widthRef = useRef(width)
  const [draft, setDraft] = useState('')
  const [historyOpen, setHistoryOpen] = useState(false)
  const [rollbackTarget, setRollbackTarget] = useState<AgentRunView | null>(null)
  const [narrow, setNarrow] = useState(() => window.matchMedia('(max-width: 1100px)').matches)
  /** 已问过的 L2 步骤不重弹（runId:stepId）。 */
  const [askedConfirms, setAskedConfirms] = useState<Set<string>>(() => new Set())

  useEffect(() => {
    widthRef.current = width
  }, [width])

  useEffect(() => {
    const query = window.matchMedia('(max-width: 1100px)')
    const onChange = (): void => setNarrow(query.matches)
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, [])

  useEffect(() => {
    void useAgentStore.getState().loadSessions(workId)
  }, [workId])

  useEffect(() => {
    const off = window.stardraft.agent.onEvent((event) => useAgentStore.getState().applyEvent(event))
    return off
  }, [])

  /**
   * 任务结案 → 让上层刷新视图（新建作品要跳过去，改了正文要重读）。
   * 打开历史会话时先把「已经结束的 run」都记为已通知，避免一进来就触发一串刷新。
   */
  const notified = useRef<Set<string>>(new Set())
  const seededSession = useRef<string | null>(null)
  useEffect(() => {
    // runs 还没跟上当前会话时先不 seed，否则会把历史会话的结案当成刚发生。
    if (runs.some((run) => run.sessionId !== sessionId)) return
    if (sessionId !== seededSession.current) {
      seededSession.current = sessionId
      notified.current = new Set(runs.filter((run) => run.endedAt !== null).map((run) => run.id))
      return
    }
    for (const run of runs) {
      if (run.endedAt === null || notified.current.has(run.id)) continue
      notified.current.add(run.id)
      onSettled?.(run)
    }
  }, [runs, sessionId, onSettled])

  const running = runs.find((run) => run.status === 'running') ?? null
  const busy = sending || running !== null

  /** L2 步骤在等确认：runtime 侧把该步置 pending 后阻塞等待。 */
  const pendingL2 = useMemo(() => {
    for (const run of runs) {
      if (run.status !== 'running') continue
      const step = run.steps.find((item) => item.level === 'destructive' && item.status === 'pending')
      if (step !== undefined && !askedConfirms.has(`${run.id}:${step.id}`)) return { run, step }
    }
    return null
  }, [runs, askedConfirms])

  const confirmL2 = (approve: boolean): void => {
    if (pendingL2 === null) return
    setAskedConfirms((current) => new Set(current).add(`${pendingL2.run.id}:${pendingL2.step.id}`))
    void useAgentStore.getState().confirmStep(pendingL2.run.id, pendingL2.step.id, approve)
  }

  const submit = useCallback(async (): Promise<void> => {
    const text = draft.trim()
    if (text === '' || busy || !provider.configured) return
    setDraft('')
    const store = useAgentStore.getState()
    if (store.sessionId === null) await store.createSession(workId)
    await useAgentStore.getState().send(text)
  }, [draft, busy, provider.configured, workId])

  const startDrag = (event: React.PointerEvent<HTMLDivElement>): void => {
    if (narrow) return
    event.preventDefault()
    const startX = event.clientX
    const startWidth = widthRef.current
    const move = (moveEvent: PointerEvent): void => {
      const next = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, startWidth - (moveEvent.clientX - startX)))
      setWidth(next)
    }
    const up = (): void => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      try {
        window.localStorage.setItem(WIDTH_KEY, String(widthRef.current))
      } catch {
        /* 存不了就只用本次会话宽度 */
      }
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  const rollbackCount = rollbackTarget === null ? 0 : rollbackTarget.steps.filter((step) => step.status === 'succeeded' && step.level !== 'read').length

  return (
    <>
      {narrow ? <div className="agent-drawer-mask" role="presentation" onClick={onCollapse} /> : null}
      <aside
        className={`agent-pane${narrow ? ' agent-pane-drawer' : ''}`}
        style={narrow ? undefined : { width }}
        aria-label="星尘助手"
        onKeyDown={(event) => {
          if (event.key === 'Escape') onCollapse()
        }}
      >
        {narrow ? null : <div className="agent-pane-resizer" role="separator" aria-orientation="vertical" aria-label="调整助手宽度" onPointerDown={startDrag} />}
        <header className="agent-pane-head">
          <span className="agent-pane-title">
            <Sparkles size={14} strokeWidth={1.7} aria-hidden="true" /> 星尘助手
          </span>
          <div className="agent-pane-tools">
            <button type="button" className="icon-button agent-icon-button" title="新会话" aria-label="新会话" onClick={() => void useAgentStore.getState().createSession(workId)}>
              <Plus size={14} strokeWidth={1.7} />
            </button>
            <button
              type="button"
              className={`icon-button agent-icon-button${historyOpen ? ' is-active' : ''}`}
              title="历史会话"
              aria-label="历史会话"
              onClick={() => setHistoryOpen((open) => !open)}
            >
              <History size={14} strokeWidth={1.7} />
            </button>
            <button type="button" className="icon-button agent-icon-button" title="AI 服务设置" aria-label="AI 服务设置" onClick={onOpenAiSettings}>
              <Settings size={14} strokeWidth={1.7} />
            </button>
            <button type="button" className="icon-button agent-icon-button" title="收起助手" aria-label="收起助手" onClick={onCollapse}>
              <X size={14} strokeWidth={1.7} />
            </button>
          </div>
        </header>

        <div className="agent-scope">
          {workTitle === null
            ? '书库模式 · 可以让我新建一部书；进作品后我才能改稿'
            : `只在《${workTitle}》内操作 · 也可在这里新建一部书`}
        </div>

        {historyOpen ? (
          <div className="agent-history" role="listbox" aria-label="历史会话">
            {sessions.length === 0 ? <p className="agent-history-empty">还没有会话</p> : null}
            {sessions.map((session) => (
              <button
                key={session.id}
                type="button"
                role="option"
                aria-selected={session.id === sessionId}
                className={`agent-history-item${session.id === sessionId ? ' is-active' : ''}`}
                onClick={() => {
                  setHistoryOpen(false)
                  void useAgentStore.getState().openSession(session.id)
                }}
              >
                {session.title}
              </button>
            ))}
          </div>
        ) : null}

        <AssistantThread onRollback={(run) => setRollbackTarget(run)} />

        {error === null ? null : <p className="agent-pane-error">{error}</p>}

        {!provider.configured ? (
          <div className="agent-pane-notice">
            <span>要先连上 AI 服务才能对话。</span>
            <button type="button" className="btn btn-secondary btn-small" onClick={onOpenAiSettings}>
              去配置
            </button>
          </div>
        ) : null}

        <footer className="agent-composer">
          <textarea
            className="agent-composer-input"
            rows={2}
            value={draft}
            maxLength={4000}
            placeholder={running === null ? '说吧，想让我做什么？' : '先把上一个任务跑完，或点取消。'}
            aria-label="给助手发指令"
            disabled={!provider.configured || running !== null}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault()
                void submit()
              }
            }}
          />
          <div className="agent-composer-foot">
            <span className="agent-composer-hint">Shift+Enter 换行</span>
            <button
              type="button"
              className="btn btn-primary btn-small"
              disabled={!provider.configured || busy || draft.trim() === ''}
              onClick={() => void submit()}
            >
              {sending ? <Loader2 size={12} className="agent-spin" aria-hidden="true" /> : null}
              发送
            </button>
          </div>
        </footer>
      </aside>

      <ConfirmDialog
        open={pendingL2 !== null}
        title="这一步会改动已有内容"
        confirmLabel={pendingL2 === null ? '继续执行' : CONFIRM_LABEL[pendingL2.step.tool] ?? '继续执行'}
        onConfirm={() => confirmL2(true)}
        onCancel={() => confirmL2(false)}
      >
        {pendingL2 === null ? null : (
          <>
            <p>{pendingL2.step.impact[0]?.label ?? '这一步会改动已有内容。'}</p>
            <p>会先自动备份，可在「历史版本」里找回。</p>
          </>
        )}
      </ConfirmDialog>

      <ConfirmDialog
        open={rollbackTarget !== null}
        title="回滚到任务开始前？"
        confirmLabel="全部回滚"
        busy={false}
        onConfirm={() => {
          const target = rollbackTarget
          setRollbackTarget(null)
          if (target !== null) void useAgentStore.getState().rollback(target.id)
        }}
        onCancel={() => setRollbackTarget(null)}
      >
        <p>这会把本次任务写入的 {rollbackCount} 处内容一并撤销。</p>
      </ConfirmDialog>
    </>
  )
}
