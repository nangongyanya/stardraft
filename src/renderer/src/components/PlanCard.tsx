import { useState } from 'react'
import { ChevronDown, ChevronRight, CircleAlert, Loader2, PauseCircle, RotateCcw, SkipForward, Square, TriangleAlert } from 'lucide-react'
import type { AgentRunView, AgentStepView } from '@shared/agent'

/**
 * 计划卡 / 进度卡：一张卡三种态，同一 DOM 换类名（design §4.2、§6）。
 *
 * 风险等级来自本地注册表派生（`run.risk`），不是模型自报。
 */

const TOKEN_BUDGET = 60_000

const RISK_LABEL: Record<AgentRunView['risk'], string> = {
  low: '可撤销',
  mid: '会改内容',
  high: '含覆盖/删除',
}

const STATUS_TEXT: Record<AgentStepView['status'], string> = {
  pending: '等待',
  running: '进行中',
  succeeded: '成功',
  failed: '失败',
  skipped: '已跳过',
  cancelled: '已取消',
}

const INTENT_TITLE: Record<AgentRunView['intent'], string> = {
  build_work: '建一部书',
  write_chapters: '写章节',
  rewrite_chapter: '改章节',
  diagnose: '诊断补齐',
  chat: '对话',
}

interface PlanCardProps {
  run: AgentRunView
  busy: boolean
  onConfirm: () => void
  onCancel: () => void
  onRollback: () => void
  onResume: () => void
  onStop: () => void
  onRetryStep: (stepId: string) => void
  onSkipStep: (stepId: string) => void
}

export function PlanCard(props: PlanCardProps): React.JSX.Element {
  const { run, busy } = props
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set())
  const [showAll, setShowAll] = useState(false)
  const hasSuccessWrite = run.steps.some((step) => step.status === 'succeeded' && step.level !== 'read')
  const failedStep = run.steps.find((step) => step.status === 'failed') ?? null
  const visibleSteps = showAll || run.steps.length <= 6 ? run.steps : run.steps.slice(0, run.steps.length - 3)
  const overBudget = run.tokensIn + run.tokensOut > TOKEN_BUDGET * 0.8

  const toggle = (stepId: string): void => {
    setExpanded((current) => {
      const next = new Set(current)
      if (next.has(stepId)) next.delete(stepId)
      else next.add(stepId)
      return next
    })
  }

  const state = run.status
  const title = INTENT_TITLE[run.intent]

  return (
    <section className={`agent-plan agent-plan-${state}`} aria-label="执行计划">
      <header className="agent-plan-head">
        <strong className="agent-plan-title">{title}</strong>
        <span className={`agent-risk agent-risk-${run.risk}`}>{RISK_LABEL[run.risk]}</span>
        <span className="agent-plan-status">
          {state === 'pending' ? `${run.totalSteps} 步待确认` : null}
          {state === 'running' ? <><Loader2 size={12} className="agent-spin" aria-hidden="true" /> 第 {Math.min(run.doneSteps + 1, run.totalSteps)} / {run.totalSteps} 步</> : null}
          {state === 'paused' ? <><PauseCircle size={12} aria-hidden="true" /> 已暂停</> : null}
          {state === 'completed' ? `${run.doneSteps} 步已完成` : null}
          {state === 'failed' ? <><TriangleAlert size={12} aria-hidden="true" /> 停在第 {failedStep?.seq ?? run.doneSteps + 1} 步</> : null}
          {state === 'cancelled' ? '已取消' : null}
          {state === 'interrupted' ? '已中断（上次没跑完）' : null}
          {state === 'rolled_back' ? '已回滚' : null}
        </span>
      </header>

      {run.plan !== null && run.plan.assumptions.length > 0 ? (
        <p className="agent-plan-assumptions">它替你做的假设：{run.plan.assumptions.join(' · ')}</p>
      ) : null}

      <ol className="agent-step-list">
        {visibleSteps.map((step) => {
          const open = expanded.has(step.id)
          return (
            <li key={step.id} className={`agent-step agent-step-${step.status}`}>
              <button type="button" className="agent-step-row" onClick={() => toggle(step.id)} aria-expanded={open}>
                <span className={`agent-step-dot agent-step-dot-${step.status}`} aria-hidden="true">
                  {step.status === 'running' ? <Loader2 size={12} className="agent-spin" /> : null}
                  {step.status === 'failed' ? <CircleAlert size={12} /> : null}
                </span>
                <span className="agent-step-seq">{step.seq}</span>
                <span className="agent-step-label">{step.impact[0]?.label ?? step.tool}</span>
                <span className="agent-step-status-text">{STATUS_TEXT[step.status]}</span>
                {step.level === 'destructive' ? <span className="agent-step-danger">会再确认</span> : null}
                {open ? <ChevronDown size={13} strokeWidth={1.7} aria-hidden="true" /> : <ChevronRight size={13} strokeWidth={1.7} aria-hidden="true" />}
              </button>
              {open ? (
                <dl className="agent-step-args">
                  {Object.entries(step.args).map(([key, value]) => (
                    <div key={key} className="agent-step-arg">
                      <dt>{key}</dt>
                      <dd>{typeof value === 'string' ? value : JSON.stringify(value)}</dd>
                    </div>
                  ))}
                  {step.errorMessage !== null ? <p className="agent-step-error">{step.errorMessage}</p> : null}
                </dl>
              ) : null}
            </li>
          )
        })}
      </ol>

      {visibleSteps.length < run.steps.length ? (
        <button type="button" className="btn btn-ghost btn-small agent-plan-more" onClick={() => setShowAll(true)}>
          展开全部 {run.steps.length} 步
        </button>
      ) : null}

      {state === 'paused' ? (
        <div className="agent-budget-bar" role="status">
          <span>已用 {formatTokens(run.tokensIn + run.tokensOut)} / {formatTokens(TOKEN_BUDGET)} tokens。继续可能超预算。</span>
          <div className="agent-plan-actions">
            <button type="button" className="btn btn-ghost btn-small" onClick={props.onResume} disabled={busy}>继续</button>
            <button type="button" className="btn btn-secondary btn-small" onClick={props.onStop} disabled={busy}>停下</button>
          </div>
        </div>
      ) : null}

      <footer className="agent-plan-foot">
        <span className={`agent-plan-cost${overBudget ? ' agent-plan-cost-warn' : ''}`}>
          本任务 {formatTokens(run.tokensIn + run.tokensOut)} tokens
          {run.tokensEstimated ? '（估算）' : ''} · 单任务上限 {formatTokens(TOKEN_BUDGET)}
        </span>
        <div className="agent-plan-actions">
          {state === 'pending' ? (
            <>
              <button type="button" className="btn btn-ghost btn-small" onClick={props.onCancel} disabled={busy}>取消</button>
              <button type="button" className="btn btn-primary btn-small" onClick={props.onConfirm} disabled={busy}>开始执行</button>
            </>
          ) : null}
          {state === 'running' ? (
            <button type="button" className="btn btn-secondary btn-small" onClick={props.onStop} disabled={busy}>
              <Square size={12} strokeWidth={1.8} aria-hidden="true" /> 停下
            </button>
          ) : null}
          {failedStep !== null && (state === 'failed') ? (
            <>
              <button type="button" className="btn btn-secondary btn-small" onClick={() => props.onRetryStep(failedStep.id)} disabled={busy}>
                <RotateCcw size={12} strokeWidth={1.7} aria-hidden="true" /> 重试此步
              </button>
              <button type="button" className="btn btn-ghost btn-small" onClick={() => props.onSkipStep(failedStep.id)} disabled={busy}>
                <SkipForward size={12} strokeWidth={1.7} aria-hidden="true" /> 跳过此步
              </button>
            </>
          ) : null}
          {state === 'cancelled' || state === 'interrupted' ? (
            <button type="button" className="btn btn-secondary btn-small" onClick={props.onResume} disabled={busy}>重试剩余步骤</button>
          ) : null}
          {hasSuccessWrite && ['completed', 'failed', 'cancelled', 'interrupted', 'paused'].includes(state) ? (
            <button type="button" className="btn btn-ghost btn-small btn-text-danger" onClick={props.onRollback} disabled={busy}>全部回滚</button>
          ) : null}
        </div>
      </footer>
    </section>
  )
}

function formatTokens(value: number): string {
  return value.toLocaleString('zh-CN')
}
