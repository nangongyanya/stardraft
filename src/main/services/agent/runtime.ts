import { randomUUID } from 'node:crypto'
import { and, asc, desc, eq, inArray, isNull } from 'drizzle-orm'
import type { AgentAskView, AgentEvent, AgentMessageView, AgentRunView, AgentSessionView, AgentStepView } from '@shared/agent'
import {
  AGENT_DEFAULT_TOKEN_BUDGET,
  AGENT_BUDGET_WARN_RATIO,
  AGENT_DESTRUCTIVE_CONFIRM_TTL_MS,
  agentPlanStepSchema,
  deriveRunRisk,
  estimateAgentTokens,
  planNeedsAnswers,
  resolveAgentStepRefs,
  type AgentIntent,
  type AgentPlan,
  type AgentStepRefTarget,
} from '../../../core/agent-protocol'
import { AGENT_TOOLS, type ValidatedAgentPlanStep } from '../../../core/agent-tools'
import { planCompensation, type CompensableStep } from '../../../core/agent-compensate'
import type { Db } from '../../db/repositories'
import * as schema from '../../db/schema'
import { conflict, notFound, validation } from '../../errors'
import { deleteSessionCascade } from './cleanup'
import { applyCompensation } from './compensate'
import { executeAgentStep, type AgentExecutorDeps, type AgentStepOutcome } from './executor'
import { createAgentChapterCandidate } from './generate'
import { describeAgentError, planAgentRun, type AgentPlannerDeps } from './planner'

/**
 * v2.0 星尘助手运行中枢（tech §六 / §八）。
 *
 * 职责边界：
 * - 会话与消息的读写（`agent_sessions` / `agent_messages`）；
 * - 一次「发消息」的完整链路：落消息 → 规划 → 落计划 → 等确认 → 逐步执行 → 收尾；
 * - 事件推送（run / step / delta / usage / ask / rollback），由 host 注入发送方式；
 * - 并发锁、取消、预算、崩溃恢复。
 *
 * 不负责 UI：计划怎么画、卡片怎么排都在渲染层。
 */

export interface AgentRuntimeHost {
  send: (event: AgentEvent) => void
}

export interface AgentRuntimeDeps {
  db: Db
  dataDir: string
  fetchImpl: AgentPlannerDeps['fetchImpl']
  cipher?: AgentPlannerDeps['cipher']
  providerId?: string | null
  now?: () => number
  host: AgentRuntimeHost
}

interface PendingStepConfirm {
  resolve: (approved: boolean) => void
  timer: ReturnType<typeof setTimeout>
}

const SESSION_TITLE_MAX = 40

export class AgentRuntime {
  private readonly controllers = new Map<string, AbortController>()
  private readonly stepConfirms = new Map<string, PendingStepConfirm>()
  private readonly now: () => number

  constructor(private readonly deps: AgentRuntimeDeps) {
    this.now = deps.now ?? (() => Date.now())
  }

  // ---------- 会话 ----------

  createSession(input: { workId: string | null; title?: string }): AgentSessionView {
    const now = this.now()
    const workId = input.workId
    if (workId !== null) {
      const work = this.deps.db
        .select({ id: schema.works.id })
        .from(schema.works)
        .where(and(eq(schema.works.id, workId), isNull(schema.works.deletedAt)))
        .get()
      if (work === undefined) throw notFound('作品不存在或已被删除。')
    }
    const id = randomUUID()
    const title = (input.title ?? '').trim().slice(0, SESSION_TITLE_MAX)
    this.deps.db
      .insert(schema.agentSessions)
      .values({
        id,
        workId,
        title: title.length > 0 ? title : '新会话',
        status: 'active',
        messageCount: 0,
        createdAt: now,
        updatedAt: now,
        lastMessageAt: now,
      })
      .run()
    return this.getSession(id)
  }

  listSessions(workId: string | null): AgentSessionView[] {
    const rows =
      workId === null
        ? this.deps.db
            .select()
            .from(schema.agentSessions)
            .where(isNull(schema.agentSessions.workId))
            .orderBy(desc(schema.agentSessions.lastMessageAt))
            .all()
        : this.deps.db
            .select()
            .from(schema.agentSessions)
            .where(eq(schema.agentSessions.workId, workId))
            .orderBy(desc(schema.agentSessions.lastMessageAt))
            .all()
    return rows.map((row) => this.toSessionView(row))
  }

  getSession(sessionId: string): AgentSessionView {
    const row = this.deps.db.select().from(schema.agentSessions).where(eq(schema.agentSessions.id, sessionId)).get()
    if (row === undefined) throw notFound('这个会话不存在或已被删除。')
    return this.toSessionView(row)
  }

  renameSession(sessionId: string, title: string): AgentSessionView {
    const trimmed = title.trim()
    if (trimmed.length === 0) throw validation('会话名字不能为空。')
    this.getSession(sessionId)
    this.deps.db
      .update(schema.agentSessions)
      .set({ title: trimmed.slice(0, SESSION_TITLE_MAX), updatedAt: this.now() })
      .where(eq(schema.agentSessions.id, sessionId))
      .run()
    return this.getSession(sessionId)
  }

  deleteSession(sessionId: string): null {
    this.getSession(sessionId)
    deleteSessionCascade(this.deps.db, sessionId)
    return null
  }

  clearAllSessions(workId: string | null): null {
    const ids = this.listSessions(workId).map((session) => session.id)
    for (const id of ids) deleteSessionCascade(this.deps.db, id)
    return null
  }

  listMessages(sessionId: string): AgentMessageView[] {
    this.getSession(sessionId)
    return this.deps.db
      .select()
      .from(schema.agentMessages)
      .where(eq(schema.agentMessages.sessionId, sessionId))
      .orderBy(asc(schema.agentMessages.seq))
      .all()
      .map((row) => ({
        id: row.id,
        sessionId: row.sessionId,
        seq: row.seq,
        role: row.role as AgentMessageView['role'],
        content: row.content,
        runId: row.runId,
        degraded: row.degraded === 1,
        createdAt: row.createdAt,
      }))
  }

  // ---------- 计划与执行 ----------

  async sendMessage(input: {
    sessionId: string
    text: string
    viewLabel?: string | null
  }): Promise<{ run: AgentRunView; session: AgentSessionView; questions: AgentAskView[]; reply: string }> {
    const text = input.text.trim()
    if (text.length === 0) throw validation('请先说说你想做什么。')
    const sessionRow = this.deps.db
      .select()
      .from(schema.agentSessions)
      .where(eq(schema.agentSessions.id, input.sessionId))
      .get()
    if (sessionRow === undefined) throw notFound('这个会话不存在或已被删除。')

    if (sessionRow.workId !== null) {
      const busy = this.deps.db
        .select({ id: schema.agentRuns.id })
        .from(schema.agentRuns)
        .where(
          and(
            eq(schema.agentRuns.workId, sessionRow.workId),
            inArray(schema.agentRuns.status, ['running', 'paused']),
          ),
        )
        .get()
      if (busy !== undefined) throw validation('先把上一个任务跑完，或点取消。')
    }

    const now = this.now()
    this.appendMessage(sessionRow.id, 'user', text, null, false, now)

    const history = this.listMessages(sessionRow.id)
      .slice(0, -1)
      .slice(-16)
      .map((message) => ({
        role: message.role === 'assistant' ? ('assistant' as const) : ('user' as const),
        content: message.content,
      }))

    const runId = randomUUID()
    this.deps.db
      .insert(schema.agentRuns)
      .values({
        id: runId,
        sessionId: sessionRow.id,
        workId: sessionRow.workId,
        intent: 'chat',
        planJson: 'null',
        status: 'pending',
        risk: 'low',
        totalSteps: 0,
        doneSteps: 0,
        tokensIn: 0,
        tokensOut: 0,
        tokensEstimated: 1,
        errorCode: null,
        createdAt: now,
        startedAt: null,
        endedAt: null,
      })
      .run()

    const controller = new AbortController()
    this.controllers.set(runId, controller)

    let planned
    try {
      planned = await planAgentRun(
        {
          db: this.deps.db,
          fetchImpl: this.deps.fetchImpl,
          cipher: this.deps.cipher,
          providerId: this.deps.providerId,
          now: this.now,
        },
        {
          workId: sessionRow.workId,
          viewLabel: input.viewLabel ?? null,
          userText: text,
          history,
          tokenBudget: AGENT_DEFAULT_TOKEN_BUDGET,
        },
        { signal: controller.signal },
      )
    } catch (error) {
      this.controllers.delete(runId)
      this.finishRun(runId, 'failed', error instanceof Error ? (error as { code?: string }).code ?? 'ai_error' : 'ai_error')
      const message = describeAgentError(error)
      this.appendMessage(sessionRow.id, 'assistant', message, runId, false, this.now())
      throw error
    } finally {
      this.controllers.delete(runId)
    }

    this.savePlan(runId, planned.outcome.kind === 'invalid' ? null : planned.outcome.plan)

    if (planned.outcome.kind === 'blockers') {
      this.updateRun(runId, { status: 'paused', tokensIn: planned.tokensIn, tokensOut: planned.tokensOut })
      const questions: AgentAskView[] = planned.outcome.plan.blockers.map((blocker) => ({
        field: blocker.field,
        question: blocker.question,
        options: blocker.options,
      }))
      this.emit({ type: 'ask', runId, sessionId: sessionRow.id, questions })
      return {
        run: this.getRun(runId),
        session: this.getSession(sessionRow.id),
        questions,
        reply: planned.outcome.plan.reply,
      }
    }

    if (planned.outcome.kind === 'invalid') {
      this.updateRun(runId, {
        status: 'failed',
        tokensIn: planned.tokensIn,
        tokensOut: planned.tokensOut,
        errorCode: planned.outcome.reason,
      })
      this.appendMessage(sessionRow.id, 'assistant', planned.outcome.reply, runId, true, this.now())
      return {
        run: this.getRun(runId),
        session: this.getSession(sessionRow.id),
        questions: [],
        reply: planned.outcome.reply,
      }
    }

    const plan = planned.outcome.plan
    const steps = planned.outcome.steps
    if (steps.length === 0) {
      this.updateRun(runId, {
        status: 'completed',
        intent: plan.intent,
        tokensIn: planned.tokensIn,
        tokensOut: planned.tokensOut,
        endedAt: this.now(),
      })
      this.appendMessage(sessionRow.id, 'assistant', plan.reply, runId, false, this.now())
      return {
        run: this.getRun(runId),
        session: this.getSession(sessionRow.id),
        questions: [],
        reply: plan.reply,
      }
    }

    this.ensurePlanSteps(runId, steps)
    this.updateRun(runId, {
      status: 'pending',
      intent: plan.intent,
      risk: deriveRunRisk(steps.map((step) => step.level)),
      totalSteps: steps.length,
      tokensIn: planned.tokensIn,
      tokensOut: planned.tokensOut,
    })
    this.appendMessage(sessionRow.id, 'assistant', plan.reply, runId, false, this.now())
    const run = this.getRun(runId)
    this.emit({ type: 'run', run })
    return { run, session: this.getSession(sessionRow.id), questions: [], reply: plan.reply }
  }

  /** 确认并开始执行；执行在后台推进，进度靠事件。 */
  confirmRun(runId: string): AgentRunView {
    const run = this.requireRun(runId)
    if (run.status !== 'pending') throw conflict('这个任务已经确认过了。')
    const plan = run.plan
    if (plan === null || plan.steps.length === 0) throw validation('这个任务没有可执行的步骤。')
    const steps = this.loadValidatedSteps(runId, plan)
    this.controllers.set(runId, new AbortController())
    this.updateRun(runId, { status: 'running', startedAt: this.now() })
    const view = this.getRun(runId)
    this.emit({ type: 'run', run: view })
    void this.executeRun(runId, steps).catch((error: unknown) => {
      // 执行循环里已把单步失败写进库；这里兜住循环本身的异常，避免任务永远停在 running。
      const detail = error instanceof Error ? error.message : 'unknown'
      this.finishRun(runId, 'failed', 'runtime_error: ' + detail.slice(0, 120))
      this.emit({ type: 'run', run: this.getRun(runId) })
    })
    return view
  }

  cancelRun(runId: string): AgentRunView {
    const run = this.requireRun(runId)
    if (run.status === 'completed' || run.status === 'failed' || run.status === 'rolled_back') {
      return run
    }
    this.controllers.get(runId)?.abort()
    this.resolveStepConfirm(runId, false)
    this.updateRun(runId, { status: 'cancelled', endedAt: this.now() })
    const view = this.getRun(runId)
    this.emit({ type: 'run', run: view })
    return view
  }

  confirmStep(input: { runId: string; stepId: string; approve: boolean }): null {
    const key = `${input.runId}:${input.stepId}`
    const pending = this.stepConfirms.get(key)
    if (pending === undefined) throw notFound('这一步已经不在等确认了。')
    pending.resolve(input.approve)
    return null
  }

  async rollbackRun(runId: string): Promise<AgentRunView> {
    const run = this.requireRun(runId)
    if (!['completed', 'failed', 'cancelled', 'interrupted'].includes(run.status)) {
      throw conflict('这个任务现在不能回滚。')
    }
    const steps = this.loadJournal(runId)
    const actions = planCompensation(steps)
    const outcome = await applyCompensation(
      { db: this.deps.db, dataDir: this.deps.dataDir, now: this.now },
      actions,
    )
    this.updateRun(runId, { status: 'rolled_back', endedAt: this.now() })
    this.emit({ type: 'rollback', runId, applied: outcome.applied, skipped: outcome.skipped })
    const view = this.getRun(runId)
    this.emit({ type: 'run', run: view })
    return view
  }

  /** 问询卡回答：把答案并入对话重新规划一次（旧 run 收尾，不占并发锁）。 */
  async answerRun(input: { runId: string; field: string; value: string }): Promise<{ planned: boolean }> {
    const run = this.requireRun(input.runId)
    if (run.status !== 'paused') throw conflict('这个任务现在不在等回答。')
    this.updateRun(input.runId, { status: 'cancelled', errorCode: 'answered', endedAt: this.now() })
    this.emit({ type: 'run', run: this.getRun(input.runId) })
    const result = await this.sendMessage({
      sessionId: run.sessionId,
      text: `补充：${input.field} = ${input.value}`,
    })
    return { planned: result.questions.length === 0 && result.run.steps.length > 0 }
  }

  /** 就地改步骤参数后重新校验：只重跑参数校验与风险派生，不重新问模型。 */
  revalidateRun(input: {
    runId: string
    edits: Array<{ seq: number; args: Record<string, unknown> }>
  }): AgentRunView {
    const run = this.requireRun(input.runId)
    if (run.status !== 'pending') throw conflict('只有还没开始的任务能改步骤。')
    if (run.plan === null) throw validation('这个任务没有可改的计划。')
    const edits = new Map(input.edits.map((edit) => [edit.seq, edit.args]))
    const steps = run.plan.steps.map((step, index) => {
      const seq = index + 1
      const candidate = edits.get(seq) === undefined ? step : { ...step, args: edits.get(seq) ?? {} }
      const parsedStep = agentPlanStepSchema.parse(candidate)
      const spec = AGENT_TOOLS[parsedStep.tool]
      if (spec === undefined) throw validation(`第 ${seq} 步的工具不在白名单里。`)
      const parsedArgs = spec.argsSchema.safeParse(parsedStep.args)
      if (!parsedArgs.success) {
        throw validation(`第 ${seq} 步的参数不合法：${parsedArgs.error.issues[0]?.message ?? '格式不对'}`)
      }
      return { ...parsedStep, args: parsedArgs.data }
    })
    this.savePlan(input.runId, { ...run.plan, steps })
    const levels = steps.map((step) => AGENT_TOOLS[step.tool]?.level ?? 'read')
    for (const [index, step] of steps.entries()) {
      const row = run.steps[index]
      if (row === undefined) continue
      this.patchStep(row.id, {
        argsJson: JSON.stringify(step.args),
        level: levels[index] ?? 'read',
        status: 'pending',
        impactJson: null,
        beforeJson: null,
        resultJson: null,
        errorCode: null,
        errorMessage: null,
        startedAt: null,
        endedAt: null,
      })
    }
    this.updateRun(input.runId, { risk: deriveRunRisk(levels), totalSteps: steps.length, doneSteps: 0 })
    const view = this.getRun(input.runId)
    this.emit({ type: 'run', run: view })
    return view
  }

  /** 重试某一步：把它重置为待执行，并从这一步往后继续。 */
  retryStep(input: { runId: string; stepId: string }): null {
    const run = this.requireRun(input.runId)
    const target = run.steps.find((step) => step.id === input.stepId)
    if (target === undefined) throw notFound('这一步不存在。')
    if (run.status === 'running') throw conflict('任务正在跑，先停下再重试。')
    if (run.status === 'pending') throw conflict('任务还没开始，直接确认即可。')
    this.patchStep(target.id, {
      status: 'pending',
      impactJson: null,
      beforeJson: null,
      resultJson: null,
      errorCode: null,
      errorMessage: null,
      startedAt: null,
      endedAt: null,
    })
    this.startFrom(input.runId, target.seq)
    return null
  }

  /** 跳过某一步：标成「未执行」，任务未结束时接着往下跑。 */
  skipStep(input: { runId: string; stepId: string }): null {
    const run = this.requireRun(input.runId)
    const target = run.steps.find((step) => step.id === input.stepId)
    if (target === undefined) throw notFound('这一步不存在。')
    if (target.status === 'succeeded') throw conflict('这一步已经成功了，不能跳过。')
    if (run.status === 'running') throw conflict('任务正在跑，先停下再跳过。')
    this.patchStep(target.id, {
      status: 'skipped',
      errorCode: 'skipped',
      errorMessage: '作者跳过了这一步。',
      endedAt: this.now(),
    })
    this.emitStep(input.runId, target.id)
    if (run.status !== 'pending') this.startFrom(input.runId, target.seq + 1)
    return null
  }

  /** 继续未跑完的任务（超预算暂停、失败后重来、崩溃中断都走这里）。 */
  resumeRun(runId: string): null {
    const run = this.requireRun(runId)
    if (run.status === 'running') throw conflict('任务已经在跑了。')
    if (run.plan !== null && run.plan.blockers.length > 0) throw conflict('先回答上面的问题，助手才能继续。')
    const next = run.steps.find((step) => step.status !== 'succeeded')
    if (next === undefined) throw conflict('这个任务没有剩下的步骤了。')
    this.startFrom(runId, next.seq)
    return null
  }

  /** 停下 = 取消（已完成的步骤保留，页脚仍可全部回滚）。 */
  stopRun(runId: string): null {
    this.cancelRun(runId)
    return null
  }

  getRun(runId: string): AgentRunView {
    const row = this.deps.db.select().from(schema.agentRuns).where(eq(schema.agentRuns.id, runId)).get()
    if (row === undefined) throw notFound('这个任务不存在。')
    const stepRows = this.deps.db
      .select()
      .from(schema.agentSteps)
      .where(eq(schema.agentSteps.runId, runId))
      .orderBy(asc(schema.agentSteps.seq))
      .all()
    return {
      id: row.id,
      sessionId: row.sessionId,
      workId: row.workId,
      intent: row.intent as AgentIntent,
      status: row.status as AgentRunView['status'],
      risk: row.risk as AgentRunView['risk'],
      totalSteps: row.totalSteps,
      doneSteps: row.doneSteps,
      tokensIn: row.tokensIn,
      tokensOut: row.tokensOut,
      tokensEstimated: row.tokensEstimated === 1,
      errorCode: row.errorCode,
      createdAt: row.createdAt,
      startedAt: row.startedAt,
      endedAt: row.endedAt,
      plan: parsePlanJson(row.planJson),
      steps: stepRows.map((step) => this.toStepView(step)),
    }
  }

  listRuns(sessionId: string): AgentRunView[] {
    const rows = this.deps.db
      .select({ id: schema.agentRuns.id })
      .from(schema.agentRuns)
      .where(eq(schema.agentRuns.sessionId, sessionId))
      .orderBy(desc(schema.agentRuns.createdAt))
      .all()
    return rows.map((row) => this.getRun(row.id))
  }

  /** 窗口关闭 / 换库时中止在跑的任务，避免后台继续写库。 */
  dispose(): void {
    for (const controller of this.controllers.values()) controller.abort()
    this.controllers.clear()
    for (const pending of this.stepConfirms.values()) {
      clearTimeout(pending.timer)
      pending.resolve(false)
    }
    this.stepConfirms.clear()
  }

  /** 崩溃恢复：把上次没跑完的任务标成 interrupted（UI 可回滚）。 */
  recoverInterrupted(): number {
    const now = this.now()
    const stale = this.deps.db
      .select({ id: schema.agentRuns.id })
      .from(schema.agentRuns)
      .where(eq(schema.agentRuns.status, 'running'))
      .all()
    if (stale.length === 0) return 0
    for (const run of stale) {
      this.deps.db
        .update(schema.agentRuns)
        .set({ status: 'interrupted', endedAt: now })
        .where(eq(schema.agentRuns.id, run.id))
        .run()
      this.deps.db
        .update(schema.agentSteps)
        .set({ status: 'failed', errorCode: 'interrupted', errorMessage: '应用退出，这一步没有跑完。', endedAt: now })
        .where(and(eq(schema.agentSteps.runId, run.id), eq(schema.agentSteps.status, 'running')))
        .run()
    }
    return stale.length
  }

  // ---------- 内部 ----------

  /** 从 `fromSeq` 起继续执行；已成功的步骤保留结果，供 `$step:N` 引用。 */
  private startFrom(runId: string, fromSeq: number): void {
    const run = this.requireRun(runId)
    if (run.plan === null) throw validation('这个任务没有计划。')
    const steps = this.loadValidatedSteps(runId, run.plan)
    const bySeq = this.succeededResults(runId)
    this.controllers.set(runId, new AbortController())
    this.updateRun(runId, {
      status: 'running',
      startedAt: run.startedAt ?? this.now(),
      endedAt: null,
      errorCode: null,
      doneSteps: bySeq.size,
    })
    this.emit({ type: 'run', run: this.getRun(runId) })
    void this.executeRun(runId, steps, { fromSeq, bySeq, doneBase: bySeq.size }).catch((error: unknown) => {
      // 与 confirmRun 一致：循环本身的异常也要落库，不能停在 running。
      const detail = error instanceof Error ? error.message : 'unknown'
      this.finishRun(runId, 'failed', 'runtime_error: ' + detail.slice(0, 120))
      this.emit({ type: 'run', run: this.getRun(runId) })
    })
  }

  private succeededResults(runId: string): Map<number, AgentStepRefTarget> {
    const rows = this.deps.db
      .select()
      .from(schema.agentSteps)
      .where(and(eq(schema.agentSteps.runId, runId), eq(schema.agentSteps.status, 'succeeded')))
      .all()
    const map = new Map<number, AgentStepRefTarget>()
    for (const row of rows) {
      map.set(row.seq, { seq: row.seq, result: row.resultJson === null ? null : safeJson(row.resultJson) })
    }
    return map
  }

  private async executeRun(
    runId: string,
    steps: ValidatedAgentPlanStep[],
    opts?: { fromSeq?: number; bySeq?: Map<number, AgentStepRefTarget>; doneBase?: number },
  ): Promise<void> {
    const run = this.requireRun(runId)
    const scope = { runId, workId: run.workId }
    const executorDeps: AgentExecutorDeps = {
      db: this.deps.db,
      dataDir: this.deps.dataDir,
      now: this.now,
      generateCandidate: (request) =>
        createAgentChapterCandidate(
          {
            db: this.deps.db,
            fetchImpl: this.deps.fetchImpl,
            cipher: this.deps.cipher,
            providerId: this.deps.providerId,
            now: this.now,
          },
          request,
          {
            signal: this.controllers.get(runId)?.signal ?? new AbortController().signal,
            onDelta: (text) => this.emit({ type: 'delta', runId, text }),
          },
        ),
    }

    const bySeq = opts?.bySeq ?? new Map<number, AgentStepRefTarget>()
    let done = opts?.doneBase ?? 0
    let spent = 0
    let failed = false

    for (const step of steps) {
      const controller = this.controllers.get(runId)
      if (controller?.signal.aborted === true) break
      // 续跑：跳过起点之前的步骤，不重复执行、也不重复记数。
      if (opts?.fromSeq !== undefined && step.seq < opts.fromSeq) continue

      // 计划确认前已经为每一步建过行（卡片里要先能看清单），执行时复用同一行，不能重复插入。
      const existing = this.deps.db
        .select({ id: schema.agentSteps.id })
        .from(schema.agentSteps)
        .where(and(eq(schema.agentSteps.runId, runId), eq(schema.agentSteps.seq, step.seq)))
        .get()
      const stepId = existing?.id ?? randomUUID()
      if (existing === undefined) {
        this.deps.db
          .insert(schema.agentSteps)
          .values({
            id: stepId,
            runId,
            seq: step.seq,
            tool: step.tool,
            argsJson: JSON.stringify(step.args),
            level: step.level,
            status: 'pending',
            impactJson: null,
            beforeJson: null,
            resultJson: null,
            errorCode: null,
            errorMessage: null,
            tokens: 0,
            attempt: 1,
            startedAt: null,
            endedAt: null,
          })
          .run()
      }
      this.emitStep(runId, stepId)

      if (step.level === 'destructive') {
        const approved = await this.waitStepConfirm(runId, stepId)
        if (!approved) {
          this.patchStep(stepId, { status: 'skipped', endedAt: this.now() })
          this.emitStep(runId, stepId)
          continue
        }
      }

      this.patchStep(stepId, { status: 'running', startedAt: this.now() })
      this.emitStep(runId, stepId)

      let args: Record<string, unknown>
      try {
        args = resolveAgentStepRefs(step.seq, step.args, bySeq).args
      } catch (error) {
        this.patchStep(stepId, {
          status: 'failed',
          errorCode: 'target_missing',
          errorMessage: error instanceof Error ? error.message : '引用的对象不存在。',
          endedAt: this.now(),
        })
        this.emitStep(runId, stepId)
        failed = true
        break
      }

      const outcome = await executeAgentStep(executorDeps, scope, { ...step, args }, this.now())
      this.recordStepOutcome(stepId, outcome)
      if (outcome.ok) {
        bySeq.set(step.seq, { seq: step.seq, result: outcome.result })
        done += 1
        spent += estimateAgentTokens(JSON.stringify(outcome.result))
        if (outcome.nextWorkId !== undefined && outcome.nextWorkId !== scope.workId) {
          // 建作品即切作用域（PRD P-7）：后续建卷 / 建章 / 写大纲落到新书上。
          scope.workId = outcome.nextWorkId
          this.updateRun(runId, { workId: outcome.nextWorkId })
          // 会话跟着绑到新作品：这段对话属于这本新书，进作品后还能接着聊。
          this.deps.db
            .update(schema.agentSessions)
            .set({ workId: outcome.nextWorkId, updatedAt: this.now() })
            .where(eq(schema.agentSessions.id, run.sessionId))
            .run()
          this.emit({ type: 'run', run: this.getRun(runId) })
        }
      } else {
        failed = true
      }
      this.updateRun(runId, { doneSteps: done })
      this.emitStep(runId, stepId)
      if (failed) break

      if (spent > AGENT_DEFAULT_TOKEN_BUDGET) {
        this.updateRun(runId, { status: 'paused' })
        this.emit({ type: 'run', run: this.getRun(runId) })
        return
      }
      if (spent > AGENT_DEFAULT_TOKEN_BUDGET * AGENT_BUDGET_WARN_RATIO) {
        this.emit({ type: 'usage', runId, tokensIn: 0, tokensOut: spent, estimated: true })
      }
    }

    const controller = this.controllers.get(runId)
    const cancelled = controller?.signal.aborted === true
    this.controllers.delete(runId)
    this.finishRun(runId, failed ? 'failed' : cancelled ? 'cancelled' : 'completed', failed ? 'step_failed' : null)
    this.emit({ type: 'run', run: this.getRun(runId) })
  }

  private recordStepOutcome(stepId: string, outcome: AgentStepOutcome): void {
    if (outcome.ok) {
      this.patchStep(stepId, {
        status: 'succeeded',
        impactJson: JSON.stringify(outcome.impact),
        beforeJson: JSON.stringify(outcome.before),
        resultJson: JSON.stringify(outcome.result),
        endedAt: this.now(),
      })
      return
    }
    this.patchStep(stepId, {
      status: 'failed',
      errorCode: outcome.code,
      errorMessage: outcome.message,
      endedAt: this.now(),
    })
  }

  private waitStepConfirm(runId: string, stepId: string): Promise<boolean> {
    return new Promise<boolean>((resolve) => {
      const key = `${runId}:${stepId}`
      const timer = setTimeout(() => {
        this.stepConfirms.delete(key)
        resolve(false)
      }, AGENT_DESTRUCTIVE_CONFIRM_TTL_MS)
      this.stepConfirms.set(key, { resolve, timer })
    })
  }

  private resolveStepConfirm(runId: string, approved: boolean): void {
    for (const [key, pending] of this.stepConfirms) {
      if (!key.startsWith(`${runId}:`)) continue
      clearTimeout(pending.timer)
      this.stepConfirms.delete(key)
      pending.resolve(approved)
    }
  }

  private loadValidatedSteps(runId: string, plan: AgentPlan): ValidatedAgentPlanStep[] {
    return plan.steps.map((step, index) => ({
      seq: index + 1,
      tool: step.tool,
      level: this.stepLevel(runId, index + 1),
      args: step.args,
      why: step.why,
    }))
  }

  private stepLevel(runId: string, seq: number): ValidatedAgentPlanStep['level'] {
    const row = this.deps.db
      .select({ level: schema.agentSteps.level })
      .from(schema.agentSteps)
      .where(and(eq(schema.agentSteps.runId, runId), eq(schema.agentSteps.seq, seq)))
      .get()
    return (row?.level ?? 'read') as ValidatedAgentPlanStep['level']
  }

  private loadJournal(runId: string): CompensableStep[] {
    return this.deps.db
      .select()
      .from(schema.agentSteps)
      .where(eq(schema.agentSteps.runId, runId))
      .orderBy(asc(schema.agentSteps.seq))
      .all()
      .map((row) => ({
        seq: row.seq,
        tool: row.tool,
        status: row.status as CompensableStep['status'],
        before: row.beforeJson === null ? null : (JSON.parse(row.beforeJson) as Record<string, unknown>),
        result: row.resultJson === null ? null : (JSON.parse(row.resultJson) as Record<string, unknown>),
      }))
  }

  private appendMessage(
    sessionId: string,
    role: AgentMessageView['role'],
    content: string,
    runId: string | null,
    degraded: boolean,
    now: number,
  ): AgentMessageView {
    const last = this.deps.db
      .select({ seq: schema.agentMessages.seq })
      .from(schema.agentMessages)
      .where(eq(schema.agentMessages.sessionId, sessionId))
      .orderBy(desc(schema.agentMessages.seq))
      .get()
    const seq = (last?.seq ?? 0) + 1
    const id = randomUUID()
    this.deps.db
      .insert(schema.agentMessages)
      .values({ id, sessionId, seq, role, content, runId, degraded: degraded ? 1 : 0, createdAt: now })
      .run()
    this.deps.db
      .update(schema.agentSessions)
      .set({ messageCount: seq, updatedAt: now, lastMessageAt: now })
      .where(eq(schema.agentSessions.id, sessionId))
      .run()
    return { id, sessionId, seq, role, content, runId, degraded, createdAt: now }
  }

  private savePlan(runId: string, plan: AgentPlan | null): void {
    this.deps.db
      .update(schema.agentRuns)
      .set({ planJson: plan === null ? 'null' : JSON.stringify(plan) })
      .where(eq(schema.agentRuns.id, runId))
      .run()
  }

  private updateRun(
    runId: string,
    patch: Partial<{
      status: AgentRunView['status']
      intent: AgentIntent
      risk: AgentRunView['risk']
      workId: string | null
      totalSteps: number
      doneSteps: number
      tokensIn: number
      tokensOut: number
      startedAt: number | null
      endedAt: number | null
      errorCode: string | null
    }>,
  ): void {
    this.deps.db.update(schema.agentRuns).set(patch).where(eq(schema.agentRuns.id, runId)).run()
  }

  private finishRun(runId: string, status: AgentRunView['status'], errorCode: string | null): void {
    this.updateRun(runId, { status, errorCode, endedAt: this.now() })
  }

  private patchStep(
    stepId: string,
    patch: Partial<{
      status: AgentStepView['status']
      level: AgentStepView['level']
      argsJson: string
      impactJson: string | null
      beforeJson: string | null
      resultJson: string | null
      errorCode: string | null
      errorMessage: string | null
      startedAt: number | null
      endedAt: number | null
    }>,
  ): void {
    this.deps.db.update(schema.agentSteps).set(patch).where(eq(schema.agentSteps.id, stepId)).run()
  }

  private requireRun(runId: string): AgentRunView {
    return this.getRun(runId)
  }

  private toSessionView(row: schema.AgentSessionRow): AgentSessionView {
    const workTitle =
      row.workId === null
        ? null
        : (this.deps.db
            .select({ title: schema.works.title })
            .from(schema.works)
            .where(eq(schema.works.id, row.workId))
            .get()?.title ?? null)
    return {
      id: row.id,
      workId: row.workId,
      workTitle,
      title: row.title,
      status: row.status as AgentSessionView['status'],
      messageCount: row.messageCount,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      lastMessageAt: row.lastMessageAt,
    }
  }

  private toStepView(row: schema.AgentStepRow): AgentStepView {
    return {
      id: row.id,
      runId: row.runId,
      seq: row.seq,
      tool: row.tool,
      level: row.level as AgentStepView['level'],
      status: row.status as AgentStepView['status'],
      args: safeJson(row.argsJson),
      impact: row.impactJson === null ? [] : (safeJsonArray(row.impactJson) as AgentStepView['impact']),
      errorCode: row.errorCode,
      errorMessage: row.errorMessage,
      startedAt: row.startedAt,
      endedAt: row.endedAt,
    }
  }

  private emitStep(runId: string, stepId: string): void {
    const run = this.getRun(runId)
    const step = run.steps.find((item) => item.id === stepId)
    if (step !== undefined) this.emit({ type: 'step', runId, step })
  }

  private emit(event: AgentEvent): void {
    this.deps.host.send(event)
  }

  /** 有计划但还没落步骤行时，先按计划建行（确认前就能在卡片里看到清单）。 */
  ensurePlanSteps(runId: string, steps: ValidatedAgentPlanStep[]): void {
    for (const step of steps) {
      const existing = this.deps.db
        .select({ id: schema.agentSteps.id })
        .from(schema.agentSteps)
        .where(and(eq(schema.agentSteps.runId, runId), eq(schema.agentSteps.seq, step.seq)))
        .get()
      if (existing !== undefined) continue
      this.deps.db
        .insert(schema.agentSteps)
        .values({
          id: randomUUID(),
          runId,
          seq: step.seq,
          tool: step.tool,
          argsJson: JSON.stringify(step.args),
          level: step.level,
          status: 'pending',
          impactJson: null,
          beforeJson: null,
          resultJson: null,
          errorCode: null,
          errorMessage: null,
          tokens: 0,
          attempt: 1,
          startedAt: null,
          endedAt: null,
        })
        .run()
    }
  }
}

function parsePlanJson(raw: string): AgentPlan | null {
  if (raw === 'null' || raw.trim().length === 0) return null
  try {
    return JSON.parse(raw) as AgentPlan
  } catch {
    return null
  }
}

function safeJson(raw: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(raw)
    return typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

function safeJsonArray(raw: string): unknown[] {
  try {
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

/** 计划里 blockers 存在时不需要执行步骤（供 UI 判断）。 */
export function runNeedsAnswers(plan: AgentPlan): boolean {
  return planNeedsAnswers(plan)
}
