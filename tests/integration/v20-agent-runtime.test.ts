import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { randomUUID } from 'node:crypto'
import type { AgentEvent } from '../../src/shared/agent'
import * as schema from '../../src/main/db/schema'
import { getWorkTree } from '../../src/main/db/repositories'
import { AgentRuntime } from '../../src/main/services/agent/runtime'
import type { AiFetch } from '../../src/main/services/ai/client'
import { createWork } from '../../src/main/services/works'
import { createTestDatabase, localTime, type TestDatabase } from './helpers'

/**
 * v2.0 运行中枢（tech §六 / §八）：会话、规划、确认、执行、取消、回滚、崩溃恢复。
 * 模型用脚本化的假响应，执行走真库——只测这次新增的链路。
 */

const NOW = localTime(2026, 11, 26, 14, 0)
const PROVIDER_ID = 'provider-runtime'

function scriptedFetch(contents: string[]): { fetchImpl: AiFetch } {
  const state = { calls: 0 }
  const fetchImpl: AiFetch = async () => {
    const content = contents[Math.min(state.calls, contents.length - 1)]
    state.calls += 1
    return new Response(
      JSON.stringify({
        choices: [{ message: { content }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 500, completion_tokens: 80, total_tokens: 580 },
      }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    )
  }
  return { fetchImpl }
}

const planJson = (steps: unknown[], extra: Record<string, unknown> = {}): string =>
  JSON.stringify({
    reply: '照这个走。',
    intent: 'write_chapters',
    assumptions: [],
    blockers: [],
    steps,
    ...extra,
  })

async function waitForRun(
  runtime: AgentRuntime,
  runId: string,
  accept: string[],
  timeoutMs = 4000,
): Promise<string> {
  const started = Date.now()
  for (;;) {
    const status = runtime.getRun(runId).status
    if (accept.includes(status)) return status
    if (Date.now() - started > timeoutMs) throw new Error(`超时未到达期望状态，当前 ${status}`)
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
}

describe('agent runtime', () => {
  let fixture: TestDatabase
  let events: AgentEvent[]
  let workId: string
  let chapterId: string

  const makeRuntime = (contents: string[]): AgentRuntime => {
    const scripted = scriptedFetch(contents)
    return new AgentRuntime({
      db: fixture.db,
      dataDir: fixture.dir,
      fetchImpl: scripted.fetchImpl,
      providerId: PROVIDER_ID,
      now: () => NOW,
      host: { send: (event) => events.push(event) },
    })
  }

  beforeEach(() => {
    fixture = createTestDatabase()
    events = []
    fixture.db
      .insert(schema.aiProviders)
      .values({
        id: PROVIDER_ID,
        name: '本地模型',
        baseUrl: 'http://127.0.0.1:11434/v1',
        model: 'local-model',
        reasoningEnabled: false,
        apiKeyCiphertext: null,
        createdAt: NOW,
        updatedAt: NOW,
      })
      .run()
    const tree = createWork(fixture.db, { title: '荒野回声', genre: '玄幻', synopsis: '', targetWords: null }, NOW)
    workId = tree.work.id
    chapterId = tree.volumes[0].chapters[0].id
  })

  afterEach(() => {
    fixture.close()
  })

  it('会话可以建、列、改名、删', () => {
    const runtime = makeRuntime([])
    const session = runtime.createSession({ workId })
    expect(session.workTitle).toBe('荒野回声')
    expect(runtime.listSessions(workId)).toHaveLength(1)

    const renamed = runtime.renameSession(session.id, '写第一章')
    expect(renamed.title).toBe('写第一章')

    runtime.deleteSession(session.id)
    expect(runtime.listSessions(workId)).toHaveLength(0)
  })

  it('只读计划：先 pending 等确认，确认后跑完并推 step 事件', async () => {
    const runtime = makeRuntime([planJson([{ tool: 'work.tree.get', args: {}, why: '看结构' }])])
    const session = runtime.createSession({ workId })
    const sent = await runtime.sendMessage({ sessionId: session.id, text: '看看现在有几章' })

    expect(sent.run.status).toBe('pending')
    expect(sent.run.risk).toBe('low')
    expect(sent.run.totalSteps).toBe(1)
    expect(sent.run.steps).toHaveLength(1)
    expect(sent.run.steps[0].level).toBe('read')
    expect(events.some((event) => event.type === 'run')).toBe(true)

    const running = runtime.confirmRun(sent.run.id)
    expect(running.status).toBe('running')
    await waitForRun(runtime, sent.run.id, ['completed', 'failed'])
    const done = runtime.getRun(sent.run.id)
    expect(done.doneSteps).toBe(1)
    expect(done.steps[0].status).toBe('succeeded')
    expect(events.some((event) => event.type === 'step' && event.step.status === 'succeeded')).toBe(true)
  })

  it('写步骤让风险升到 mid，并在库里真的建出章节', async () => {
    const runtime = makeRuntime([
      planJson([
        { tool: 'work.tree.get', args: {}, why: '拿卷 id' },
        { tool: 'chapter.create', args: { volumeId: '$step:1.volumes.0.id', title: '第二章　血腥味' }, why: '建章' },
      ]),
    ])
    const session = runtime.createSession({ workId })
    const sent = await runtime.sendMessage({ sessionId: session.id, text: '加一章' })
    expect(sent.run.risk).toBe('mid')

    runtime.confirmRun(sent.run.id)
    await waitForRun(runtime, sent.run.id, ['completed', 'failed'])
    const run = runtime.getRun(sent.run.id)
    expect(run.status).toBe('completed')
    const titles = getWorkTree(fixture.db, workId)?.volumes[0].chapters.map((chapter) => chapter.title) ?? []
    expect(titles).toContain('第二章　血腥味')
  })

  it('一句话建书：work.create 之后卷和章落在新作品，作用域跟着切过去', async () => {
    const runtime = makeRuntime([
      planJson(
        [
          { tool: 'work.create', args: { title: '第二本', genre: '悬疑', outline: '第一卷：雾' }, why: '建书' },
          { tool: 'volume.create', args: { title: '第一卷　雾' }, why: '建卷' },
          { tool: 'chapter.create', args: { volumeId: '$step:2.volumeId', title: '第一章　醒来' }, why: '建章' },
        ],
        { intent: 'build_work' },
      ),
    ])
    const session = runtime.createSession({ workId })
    const sent = await runtime.sendMessage({ sessionId: session.id, text: '帮我开一本悬疑新书' })
    runtime.confirmRun(sent.run.id)
    await waitForRun(runtime, sent.run.id, ['completed', 'failed'])

    const run = runtime.getRun(sent.run.id)
    expect(run.status).toBe('completed')
    const createdId = run.workId
    expect(createdId).toBeTruthy()
    expect(createdId).not.toBe(workId)
    // 作用域切到新书：任务行与新建的卷章都归新书
    const createdTree = createdId === null ? null : getWorkTree(fixture.db, createdId)
    expect(createdTree?.work.title).toBe('第二本')
    // 新书自带默认卷，AI 建的卷与章挂在新书下面
    const createdVolume = createdTree?.volumes.find((volume) => volume.title === '第一卷　雾')
    expect(createdVolume?.chapters.map((chapter) => chapter.title)).toEqual(['第一章　醒来'])
    // 会话跟着绑到新作品：进作品后还能接着这段对话
    expect(runtime.getSession(session.id).workId).toBe(createdId)
    // 原作品没被污染
    expect(getWorkTree(fixture.db, workId)?.volumes[0].chapters).toHaveLength(1)
  })

  it('L2 步骤先等单步确认：拒绝就跳过，不落库', async () => {
    const runtime = makeRuntime([
      planJson([{ tool: 'chapter.delete', args: { chapterId }, why: '删掉' }], { intent: 'rewrite_chapter' }),
    ])
    const session = runtime.createSession({ workId })
    const sent = await runtime.sendMessage({ sessionId: session.id, text: '删掉第一章' })
    expect(sent.run.risk).toBe('high')

    runtime.confirmRun(sent.run.id)
    await new Promise((resolve) => setTimeout(resolve, 80))
    const waiting = runtime.getRun(sent.run.id)
    expect(waiting.steps[0].status).toBe('pending')

    const stepId = waiting.steps[0].id
    runtime.confirmStep({ runId: sent.run.id, stepId, approve: false })
    await waitForRun(runtime, sent.run.id, ['completed'])
    expect(runtime.getRun(sent.run.id).steps[0].status).toBe('skipped')
    expect(getWorkTree(fixture.db, workId)?.volumes[0].chapters).toHaveLength(1)
  })

  it('blockers：状态 paused，推 ask 事件，不建步骤行', async () => {
    const ask = JSON.stringify({
      reply: '还差一个信息。',
      intent: 'build_work',
      assumptions: [],
      blockers: [{ field: 'title', question: '书名用什么？', options: ['荒野回声'] }],
      steps: [],
    })
    const runtime = makeRuntime([ask])
    const session = runtime.createSession({ workId: null })
    const sent = await runtime.sendMessage({ sessionId: session.id, text: '帮我建本书' })
    expect(sent.run.status).toBe('paused')
    expect(sent.questions).toHaveLength(1)
    expect(events.some((event) => event.type === 'ask')).toBe(true)
  })

  it('模型两次都坏：状态 failed，回执落进消息且标 degraded', async () => {
    const runtime = makeRuntime(['我不知道该怎么做。', '还是不知道。'])
    const session = runtime.createSession({ workId })
    const sent = await runtime.sendMessage({ sessionId: session.id, text: '随便干点什么' })
    expect(sent.run.status).toBe('failed')
    const messages = runtime.listMessages(session.id)
    expect(messages.at(-1)?.role).toBe('assistant')
    expect(messages.at(-1)?.degraded).toBe(true)
  })

  it('同一作品已有任务在跑时，再发消息直接被拒', async () => {
    const runtime = makeRuntime([
      planJson([{ tool: 'chapter.delete', args: { chapterId }, why: '删' }], { intent: 'rewrite_chapter' }),
    ])
    const session = runtime.createSession({ workId })
    const first = await runtime.sendMessage({ sessionId: session.id, text: '删掉第一章' })
    expect(first.run.status).toBe('pending')
    runtime.confirmRun(first.run.id)
    await expect(runtime.sendMessage({ sessionId: session.id, text: '再干点别的' })).rejects.toThrow()
    runtime.cancelRun(first.run.id)
  })

  it('取消：确认后立刻取消，状态 cancelled', async () => {
    const runtime = makeRuntime([
      planJson([
        { tool: 'work.tree.get', args: {}, why: '看' },
        { tool: 'chapter.delete', args: { chapterId }, why: '删' },
      ]),
    ])
    const session = runtime.createSession({ workId })
    const sent = await runtime.sendMessage({ sessionId: session.id, text: '删章' })
    runtime.confirmRun(sent.run.id)
    runtime.cancelRun(sent.run.id)
    expect(runtime.getRun(sent.run.id).status).toBe('cancelled')
  })

  it('回滚：建出来的章节被撤销，任务标 rolled_back', async () => {
    const volumeId = getWorkTree(fixture.db, workId)?.volumes[0].id ?? ''
    const runtime = makeRuntime([
      planJson([{ tool: 'chapter.create', args: { volumeId, title: '会撤销' } }]),
    ])
    const session = runtime.createSession({ workId })
    const sent = await runtime.sendMessage({ sessionId: session.id, text: '加一章' })
    runtime.confirmRun(sent.run.id)
    await waitForRun(runtime, sent.run.id, ['completed'])
    expect(getWorkTree(fixture.db, workId)?.volumes[0].chapters).toHaveLength(2)

    const rolled = await runtime.rollbackRun(sent.run.id)
    expect(rolled.status).toBe('rolled_back')
    expect(getWorkTree(fixture.db, workId)?.volumes[0].chapters).toHaveLength(1)
    expect(events.some((event) => event.type === 'rollback')).toBe(true)
  })

  it('问询回答：paused 的 run 收尾，答案并入对话后重新规划', async () => {
    const ask = JSON.stringify({
      reply: '还差一个信息。',
      intent: 'build_work',
      assumptions: [],
      blockers: [{ field: 'title', question: '书名用什么？', options: [] }],
      steps: [],
    })
    const runtime = makeRuntime([
      ask,
      planJson([{ tool: 'chapter.create', args: { volumeId: getWorkTree(fixture.db, workId)?.volumes[0].id ?? '', title: '第一章' } }], { intent: 'build_work' }),
    ])
    const session = runtime.createSession({ workId })
    const sent = await runtime.sendMessage({ sessionId: session.id, text: '帮我建本书' })
    expect(sent.run.status).toBe('paused')

    const answered = await runtime.answerRun({ runId: sent.run.id, field: 'title', value: '荒野回声' })
    expect(answered.planned).toBe(true)
    expect(runtime.getRun(sent.run.id).status).toBe('cancelled')
    const messages = runtime.listMessages(session.id)
    expect(messages.some((message) => message.content.includes('补充：title = 荒野回声'))).toBe(true)
  })

  it('改参数重新校验：改标题后计划与步骤行同步更新；参数不合法则整份拒绝', async () => {
    const volumeId = getWorkTree(fixture.db, workId)?.volumes[0].id ?? ''
    const runtime = makeRuntime([
      planJson([{ tool: 'chapter.create', args: { volumeId, title: '旧标题' } }]),
    ])
    const session = runtime.createSession({ workId })
    const sent = await runtime.sendMessage({ sessionId: session.id, text: '加一章' })

    const revalidated = runtime.revalidateRun({ runId: sent.run.id, edits: [{ seq: 1, args: { volumeId, title: '新标题' } }] })
    expect(revalidated.plan?.steps[0]?.args.title).toBe('新标题')
    expect(revalidated.steps[0].args.title).toBe('新标题')
    expect(revalidated.status).toBe('pending')

    expect(() => runtime.revalidateRun({ runId: sent.run.id, edits: [{ seq: 1, args: { title: '只有标题' } }] })).toThrow()
  })

  it('失败后跳过失败步：剩余步骤继续跑完，跳过的步标 skipped', async () => {
    const volumeId = getWorkTree(fixture.db, workId)?.volumes[0].id ?? ''
    const runtime = makeRuntime([
      planJson([
        { tool: 'chapter.create', args: { volumeId: randomUUID(), title: '注定失败' } },
        { tool: 'chapter.create', args: { volumeId, title: '后续能成' } },
      ]),
    ])
    const session = runtime.createSession({ workId })
    const sent = await runtime.sendMessage({ sessionId: session.id, text: '加两章' })
    runtime.confirmRun(sent.run.id)
    await waitForRun(runtime, sent.run.id, ['failed'])

    const failedStep = runtime.getRun(sent.run.id).steps[0]
    expect(failedStep.status).toBe('failed')
    runtime.skipStep({ runId: sent.run.id, stepId: failedStep.id })
    await waitForRun(runtime, sent.run.id, ['completed'])
    const run = runtime.getRun(sent.run.id)
    expect(run.steps[0].status).toBe('skipped')
    expect(run.steps[1].status).toBe('succeeded')
    expect(getWorkTree(fixture.db, workId)?.volumes[0].chapters.map((chapter) => chapter.title)).toContain('后续能成')
  })

  it('崩溃恢复：把 running 的任务与步骤标成 interrupted', () => {
    const runtime = makeRuntime([])
    const session = runtime.createSession({ workId })
    const runId = 'run-stale'
    fixture.db
      .insert(schema.agentRuns)
      .values({
        id: runId,
        sessionId: session.id,
        workId,
        intent: 'write_chapters',
        planJson: 'null',
        status: 'running',
        risk: 'mid',
        totalSteps: 1,
        doneSteps: 0,
        tokensIn: 0,
        tokensOut: 0,
        tokensEstimated: 1,
        errorCode: null,
        createdAt: NOW,
        startedAt: NOW,
        endedAt: null,
      })
      .run()
    fixture.db
      .insert(schema.agentSteps)
      .values({
        id: 'step-stale',
        runId,
        seq: 1,
        tool: 'chapter.create',
        argsJson: '{}',
        level: 'write',
        status: 'running',
        impactJson: null,
        beforeJson: null,
        resultJson: null,
        errorCode: null,
        errorMessage: null,
        tokens: 0,
        attempt: 1,
        startedAt: NOW,
        endedAt: null,
      })
      .run()

    expect(runtime.recoverInterrupted()).toBe(1)
    const run = runtime.getRun(runId)
    expect(run.status).toBe('interrupted')
    expect(run.steps[0].status).toBe('failed')
    expect(run.steps[0].errorCode).toBe('interrupted')
  })
})
