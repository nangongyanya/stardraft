import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { AiFetch } from '../../src/main/services/ai/client'
import { clipAgentHistory, planAgentRun } from '../../src/main/services/agent/planner'
import { buildAgentSnapshot } from '../../src/main/services/agent/context'
import { buildAgentSystemPrompt } from '../../src/main/services/agent/prompt'
import * as schema from '../../src/main/db/schema'
import { createChapter } from '../../src/main/services/chapters'
import { createWork } from '../../src/main/services/works'
import { createTestDatabase, localTime, type TestDatabase } from '../integration/helpers'

/**
 * v2.0 规划器（tech §十四 第 3 步）：模型输出不可信，能通过的只有严格校验过的计划。
 * 这里用假的 fetch 精确控制模型「说了什么」，覆盖四条出口：
 * 计划 / 问询 / 重试后计划 / 最终失败。
 */

const NOW = localTime(2026, 11, 26, 10, 0)
const PROVIDER_ID = 'provider-planner'

interface FetchCall {
  body: Record<string, unknown>
  url: string
}

/** 按顺序吐出预设内容；每条都是 OpenAI 非流式 JSON 响应。 */
function scriptedFetch(contents: string[]): { fetchImpl: AiFetch; calls: FetchCall[] } {
  const calls: FetchCall[] = []
  const fetchImpl: AiFetch = async (url, init) => {
    calls.push({ url, body: JSON.parse(String(init.body)) as Record<string, unknown> })
    const content = contents[Math.min(calls.length - 1, contents.length - 1)]
    return new Response(
      JSON.stringify({
        choices: [{ message: { content }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 900, completion_tokens: 120, total_tokens: 1020 },
      }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    )
  }
  return { fetchImpl, calls }
}

const plan = (steps: unknown[], extra: Record<string, unknown> = {}): string =>
  JSON.stringify({
    reply: '按你说的办了。',
    intent: 'write_chapters',
    assumptions: [],
    blockers: [],
    steps,
    ...extra,
  })

describe('agent planner', () => {
  let fixture: TestDatabase
  let workId: string

  beforeEach(() => {
    fixture = createTestDatabase()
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
    workId = createWork(fixture.db, { title: '荒野回声', genre: '玄幻', synopsis: '', targetWords: null }, NOW).work.id
  })

  afterEach(() => {
    fixture.close()
  })

  const run = (
    contents: string[],
    request: { userText?: string; history?: Array<{ role: 'user' | 'assistant'; content: string }> } = {},
  ) => {
    const scripted = scriptedFetch(contents)
    const promise = planAgentRun(
      { db: fixture.db, fetchImpl: scripted.fetchImpl, providerId: PROVIDER_ID, now: () => NOW },
      {
        workId,
        userText: request.userText ?? '写三章，接在现有章节后面',
        viewLabel: '章节正文 · 第 1 章 初稿',
        history: request.history,
      },
      { signal: new AbortController().signal },
    )
    return { promise, calls: scripted.calls }
  }

  it('接受合法计划，并把风险等级换成注册表给的 level', async () => {
    const { promise, calls } = run([
      plan([
        { tool: 'work.tree.get', args: {}, why: '先看结构' },
        { tool: 'candidate.create', args: { chapterId: '$step:1.chapterId', instruction: '写第 1 章' }, why: '进候选稿' },
      ]),
    ])

    const result = await promise
    expect(result.outcome.kind).toBe('plan')
    if (result.outcome.kind !== 'plan') throw new Error('unreachable')
    expect(result.outcome.steps.map((step) => step.level)).toEqual(['read', 'write'])
    expect(result.attempts).toBe(1)
    expect(result.providerName).toBe('本地模型')
    expect(result.estimatedTokens).toBe(false)
    expect(result.tokensIn).toBe(900)
    expect(result.tokensOut).toBe(120)

    // 单次请求就成型；第一次请求要求 JSON 模式。
    expect(calls).toHaveLength(1)
    expect(calls[0].body.response_format).toEqual({ type: 'json_object' })
  })

  it('把当前作品结构喂给模型（不靠模型自己猜）', async () => {
    const { promise, calls } = run([plan([{ tool: 'work.tree.get', args: {}, why: '看结构' }])])
    await promise
    const messages = calls[0].body.messages as Array<{ role: string; content: string }>
    expect(messages[0].role).toBe('system')
    expect(messages[0].content).toContain('work.tree.get')
    const last = messages[messages.length - 1]
    expect(last.role).toBe('user')
    expect(last.content).toContain('《荒野回声》')
    expect(last.content).toContain('题材：玄幻')
    expect(last.content).toContain('第 1 章')
    expect(last.content).toContain('当前视图：章节正文 · 第 1 章 初稿')
  })

  it('模型自带 risk 字段 → 整份拒绝，重试一次仍拒绝后回可读说明', async () => {
    const withRisk = plan([{ tool: 'work.tree.get', args: {}, why: '看结构', risk: 'low' }])
    const { promise, calls } = run([withRisk, withRisk])

    const result = await promise
    expect(result.outcome.kind).toBe('invalid')
    if (result.outcome.kind !== 'invalid') throw new Error('unreachable')
    expect(result.outcome.reason).toBe('schema')
    expect(result.outcome.reply).toContain('没有改动任何内容')
    expect(result.attempts).toBe(2)
    expect(calls).toHaveLength(2)
    // 第二次换成宽松模式并显式告诉模型上一份为什么被丢。
    expect(calls[1].body.response_format).toBeUndefined()
    const retryMessages = calls[1].body.messages as Array<{ role: string; content: string }>
    expect(retryMessages.at(-1)?.content).toContain('上一份输出不能用')
  })

  it('未知工具 → invalid(unknown_tool)，不执行任何一步', async () => {
    const bad = plan([{ tool: 'work.delete', args: { workId }, why: '删掉' }])
    const result = await run([bad, bad]).promise
    expect(result.outcome.kind).toBe('invalid')
    if (result.outcome.kind !== 'invalid') throw new Error('unreachable')
    expect(result.outcome.reason).toBe('unknown_tool')
  })

  it('参数不合法（缺 chapterId）→ invalid(invalid_args)', async () => {
    const bad = plan([{ tool: 'chapter.get', args: {}, why: '读章节' }])
    const result = await run([bad, bad]).promise
    expect(result.outcome.kind).toBe('invalid')
    if (result.outcome.kind !== 'invalid') throw new Error('unreachable')
    expect(result.outcome.reason).toBe('invalid_args')
    expect(result.outcome.message).toContain('第 1 步')
  })

  it('第一份是闲聊文本 → 第二次带代码块围栏也能抽出来', async () => {
    const fenced = '```json\n' + plan([{ tool: 'work.tree.get', args: {}, why: '看结构' }]) + '\n```'
    const result = await run(['好的，我先帮你梳理一下结构。', fenced]).promise
    expect(result.outcome.kind).toBe('plan')
    expect(result.attempts).toBe(2)
  })

  it('blockers 优先：同时给了 steps 也只问不做', async () => {
    const ask = JSON.stringify({
      reply: '还差一个信息。',
      intent: 'Build_Work'.toLowerCase(),
      assumptions: [],
      blockers: [{ field: 'title', question: '书名用什么？', options: ['荒野回声', '浅洞'] }],
      steps: [{ tool: 'work.create', args: { title: '荒野回声' }, why: '建作品' }],
    })
    const result = await run([ask]).promise
    expect(result.outcome.kind).toBe('blockers')
    if (result.outcome.kind !== 'blockers') throw new Error('unreachable')
    expect(result.outcome.plan.steps).toEqual([])
    expect(result.outcome.plan.blockers[0]?.field).toBe('title')
  })

  it('纯对话（无 steps、无 blockers）也算合法计划', async () => {
    const chat = JSON.stringify({ reply: '你写了 2140 字。', intent: 'chat', assumptions: [], blockers: [], steps: [] })
    const result = await run([chat]).promise
    expect(result.outcome.kind).toBe('plan')
    if (result.outcome.kind !== 'plan') throw new Error('unreachable')
    expect(result.outcome.steps).toEqual([])
  })

  it('空输入直接拒绝（不打模型）', async () => {
    const scripted = scriptedFetch([])
    await expect(
      planAgentRun(
        { db: fixture.db, fetchImpl: scripted.fetchImpl, providerId: PROVIDER_ID, now: () => NOW },
        { workId, userText: '   ' },
        { signal: new AbortController().signal },
      ),
    ).rejects.toThrow()
    expect(scripted.calls).toHaveLength(0)
  })
})

describe('agent planning context', () => {
  let fixture: TestDatabase

  beforeEach(() => {
    fixture = createTestDatabase()
  })
  afterEach(() => {
    fixture.close()
  })

  it('无作品时给出空快照而不是报错', () => {
    const snapshot = buildAgentSnapshot(fixture.db, null, { nowMs: NOW })
    expect(snapshot.work).toBeNull()
    expect(snapshot.treeText).toBe('')
    expect(snapshot.nowIso).toBe(new Date(NOW).toISOString())
  })

  it('卷章树按预算截断，并把截断事实写进快照', () => {
    const tree = createWork(fixture.db, { title: '长夜', genre: '悬疑', synopsis: '', targetWords: null }, NOW)
    const volumeId = tree.volumes[0].id
    createChapter(fixture.db, volumeId, NOW)
    createChapter(fixture.db, volumeId, NOW)
    const snapshot = buildAgentSnapshot(fixture.db, tree.work.id, { nowMs: NOW, maxChaptersPerVolume: 1 })
    expect(snapshot.work?.title).toBe('长夜')
    expect(snapshot.treeText).toContain('第 1 章')
    expect(snapshot.truncated).toBe(true)
  })

  it('系统提示里列出全部工具与硬规则', () => {
    const prompt = buildAgentSystemPrompt()
    expect(prompt).toContain('只输出一个 JSON 对象')
    expect(prompt).toContain('$step:2')
    expect(prompt).toContain('batchReplace.run')
    expect(prompt).toContain('最多 12 步')
  })

  it('历史按预算从最新往回取，且不超过 16 条', () => {
    const history = Array.from({ length: 30 }, (_, index) => ({
      role: (index % 2 === 0 ? 'user' : 'assistant') as 'user' | 'assistant',
      content: `第 ${index} 条：` + '垫'.repeat(200),
    }))
    const clipped = clipAgentHistory(history)
    expect(clipped.length).toBeLessThanOrEqual(16)
    expect(clipped.at(-1)?.content.startsWith('第 29 条')).toBe(true)
    expect(clipped.reduce((sum, turn) => sum + turn.content.length, 0)).toBeLessThanOrEqual(3600)
  })
})
