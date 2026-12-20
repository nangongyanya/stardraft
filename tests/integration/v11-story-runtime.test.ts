import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createServer, type Server } from 'node:http'
import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import * as schema from '../../src/main/db/schema'
import { createTestDatabase, type TestDatabase } from './helpers'
import { createWorkFromSample } from '../../src/main/services/sampleWork'
import { plainTextFromPm } from '@core/story-evidence'
import { StoryBibleRuntime } from '../../src/main/services/storyRuntime'
import type { StoryRunEvent } from '@shared/story'
import { listStoryProposals, listStoryReports, listStorySummaries, resolveStoryProposals, runLocalStoryAudit } from '../../src/main/services/story'

let testDb: TestDatabase
let server: Server | null = null
const NOW = new Date(2026, 11, 21, 11).getTime()
beforeEach(() => { testDb = createTestDatabase() })
afterEach(async () => { testDb.close(); if (server !== null) await new Promise<void>((resolve) => server!.close(() => resolve())); server = null })

async function startFake(output: string): Promise<string> {
  server = createServer((_req, res) => {
    res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-cache' })
    res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: output.slice(0, 10) } }] })}\n\n`)
    res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: output.slice(10) }, finish_reason: 'stop' }] })}\n\n`)
    res.write(`data: ${JSON.stringify({ choices: [], usage: { prompt_tokens: 20, completion_tokens: 15, total_tokens: 35 } })}\n\n`)
    res.end('data: [DONE]\n\n')
  })
  await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  if (address === null || typeof address === 'string') throw new Error('server address unavailable')
  return `http://127.0.0.1:${address.port}/v1`
}

function startLive(runtime: StoryBibleRuntime, request: Parameters<StoryBibleRuntime['prepare']>[0]): ReturnType<StoryBibleRuntime['start']> {
  const prepared = runtime.prepare(request)
  return runtime.start({ token: prepared.token })
}

function provider(baseUrl: string): void {
  testDb.db.insert(schema.aiProviders).values({ id: 'story-provider', name: '受控测试服务', baseUrl, model: 'fake-story', apiKeyCiphertext: null, createdAt: NOW, updatedAt: NOW }).run()
  testDb.db.insert(schema.settings).values({ key: 'aiActiveProviderId', valueJson: '"story-provider"', updatedAt: NOW }).run()
}

describe('v1.1 StoryBibleRuntime structured AI boundary', () => {
  it('refuses AI extraction without a configured provider and creates no run or request', () => {
    const tree = createWorkFromSample(testDb.db, NOW)
    const chapter = tree.volumes[0]!.chapters[0]!
    let requests = 0
    const runtime = new StoryBibleRuntime(testDb.db, { fetchImpl: async () => { requests += 1; throw new Error('must not fetch') }, send: () => undefined })
    expect(() => runtime.prepare({ workId: tree.work.id, skill: 'canon-extractor', chapterIds: [chapter.id], useAi: true })).toThrow(/尚未配置可用的模型服务/)
    expect(testDb.db.select().from(schema.storyRuns).all()).toHaveLength(0)
    expect(testDb.db.select().from(schema.storyProposals).all()).toHaveLength(0)
    expect(requests).toBe(0)
  })

  it('persists only schema- and quote-validated candidates after the run completes; author accepts explicitly', async () => {
    const tree = createWorkFromSample(testDb.db, NOW)
    const chapter = tree.volumes[0]!.chapters[0]!
    const row = testDb.db.select().from(schema.chapters).where(eq(schema.chapters.id, chapter.id)).get()!
    const plain = plainTextFromPm(JSON.parse(row.contentJson))
    const quote = plain.slice(0, 12)
    provider(await startFake(JSON.stringify({ schemaVersion: 1, proposals: [{ kind: 'fact', payload: { subjectEntityId: null, predicateKey: 'custom:fact', valueText: '雪夜', payload: {}, statement: '第一章是雪夜。', scopeFromChapterId: chapter.id, scopeToChapterId: null, storyTimeText: '', notes: '' }, evidence: [{ chapterId: chapter.id, quoteText: quote }], rationale: '原文提到雪' }] })))
    const events: StoryRunEvent[] = []
    let finish: (() => void) | null = null
    const done = new Promise<void>((resolve) => { finish = resolve })
    const runtime = new StoryBibleRuntime(testDb.db, { fetchImpl: (url, init) => fetch(url, init), send: (event) => { events.push(event); if (event.status !== 'running') finish?.() } })
    const run = startLive(runtime, { workId: tree.work.id, skill: 'canon-extractor', chapterIds: [chapter.id], useAi: true })
    expect(run.status).toBe('running')
    await done
    expect(events.at(-1)).toMatchObject({ status: 'completed', processed: 1, total: 1 })
    const proposals = listStoryProposals(testDb.db, tree.work.id)
    expect(proposals).toHaveLength(1)
    expect(proposals[0]).toMatchObject({ status: 'pending', kind: 'fact' })
    expect(testDb.db.select().from(schema.storyEntries).all()).toHaveLength(0)
    expect(resolveStoryProposals(testDb.db, [proposals[0]!.id], 'accept', NOW + 1)).toBe(1)
    const accepted = testDb.db.select().from(schema.storyEntries).all()
    expect(accepted).toHaveLength(1)
    expect(accepted[0]).toMatchObject({ origin: 'ai_confirmed', status: 'confirmed', statement: '第一章是雪夜。' })
  })

  it('rejects a model quote not present in the chapter and stores no candidate', async () => {
    const tree = createWorkFromSample(testDb.db, NOW)
    const chapter = tree.volumes[0]!.chapters[0]!
    provider(await startFake(JSON.stringify({ schemaVersion: 1, proposals: [{ kind: 'fact', payload: { subjectEntityId: null, predicateKey: 'custom:fact', valueText: '', payload: {}, statement: '捏造事实', scopeFromChapterId: chapter.id, scopeToChapterId: null, storyTimeText: '', notes: '' }, evidence: [{ chapterId: chapter.id, quoteText: '这句话从未出现在原文中' }] }] })))
    let finish: (() => void) | null = null
    const done = new Promise<void>((resolve) => { finish = resolve })
    const runtime = new StoryBibleRuntime(testDb.db, { fetchImpl: (url, init) => fetch(url, init), send: (event) => { if (event.status !== 'running') finish?.() } })
    startLive(runtime, { workId: tree.work.id, skill: 'canon-extractor', chapterIds: [chapter.id], useAi: true })
    await done
    expect(testDb.db.select().from(schema.storyRuns).get()).toMatchObject({ status: 'failed', errorCode: 'invalid_or_failed' })
    expect(testDb.db.select().from(schema.storyProposals).all()).toHaveLength(0)
    expect(testDb.db.select().from(schema.storyEntries).all()).toHaveLength(0)
  })

  it('marks running rows interrupted on recovery and never auto-retries', () => {
    const tree = createWorkFromSample(testDb.db, NOW)
    testDb.db.insert(schema.storyRuns).values({ id: randomUUID(), workId: tree.work.id, skill: 'canon-extractor', mode: 'ai', scopeJson: '{}', status: 'running', stage: '请求模型', processed: 0, total: 1, createdAt: NOW, updatedAt: NOW }).run()
    const runtime = new StoryBibleRuntime(testDb.db, { fetchImpl: (url, init) => fetch(url, init), send: () => undefined })
    runtime.recoverInterrupted(NOW + 5)
    const row = testDb.db.select().from(schema.storyRuns).get()!
    expect(row).toMatchObject({ status: 'failed', errorCode: 'interrupted', interrupted: 1 })
  })

  it('rejects malformed JSON from the model without creating candidates or canon', async () => {
    const tree = createWorkFromSample(testDb.db, NOW)
    const chapter = tree.volumes[0]!.chapters[0]!
    provider(await startFake('这不是合法 JSON，模型跑题了。'))
    let finish: (() => void) | null = null
    const done = new Promise<void>((resolve) => { finish = resolve })
    const runtime = new StoryBibleRuntime(testDb.db, { fetchImpl: (url, init) => fetch(url, init), send: (event) => { if (event.status !== 'running') finish?.() } })
    startLive(runtime, { workId: tree.work.id, skill: 'canon-extractor', chapterIds: [chapter.id], useAi: true })
    await done
    expect(testDb.db.select().from(schema.storyRuns).get()).toMatchObject({ status: 'failed', errorCode: 'invalid_or_failed' })
    expect(testDb.db.select().from(schema.storyProposals).all()).toHaveLength(0)
    expect(testDb.db.select().from(schema.storyEntries).all()).toHaveLength(0)
    expect(testDb.db.select().from(schema.storySummaries).all()).toHaveLength(0)
  })

  it('saves an AI summary only as a draft after completion and never writes chapter prose', async () => {
    const tree = createWorkFromSample(testDb.db, NOW)
    const chapter = tree.volumes[0]!.chapters[0]!
    const before = testDb.db.select().from(schema.chapters).where(eq(schema.chapters.id, chapter.id)).get()!
    provider(await startFake(JSON.stringify({ schemaVersion: 1, summary: '这是一份根据本章原文生成的摘要草稿。' })))
    let finish: (() => void) | null = null
    const done = new Promise<void>((resolve) => { finish = resolve })
    const runtime = new StoryBibleRuntime(testDb.db, { fetchImpl: (url, init) => fetch(url, init), send: (event) => { if (event.status !== 'running') finish?.() } })
    startLive(runtime, { workId: tree.work.id, skill: 'memory-steward', chapterIds: [chapter.id], useAi: true })
    await done
    expect(testDb.db.select().from(schema.storyRuns).get()).toMatchObject({ status: 'completed', skill: 'memory-steward' })
    const draft = testDb.db.select().from(schema.storySummaries).get()!
    expect(draft).toMatchObject({ status: 'draft', origin: 'ai', targetId: chapter.id })
    expect(draft.content).toContain('摘要草稿')
    expect(listStorySummaries(testDb.db, tree.work.id).find((item) => item.id === draft.id)).toMatchObject({ status: 'draft', origin: 'ai', stale: false })
    const after = testDb.db.select().from(schema.chapters).where(eq(schema.chapters.id, chapter.id)).get()!
    expect(after.contentJson).toBe(before.contentJson)
    expect(after.updatedAt).toBe(before.updatedAt)
    expect(() => runtime.prepare({ workId: tree.work.id, skill: 'memory-steward', chapterIds: [chapter.id], useAi: true })).toThrow(/已有一份未处理的 AI 摘要草稿/)
  })

  it('cancels an in-flight stream, marks the run cancelled and leaves no partial candidate', async () => {
    const tree = createWorkFromSample(testDb.db, NOW)
    const chapter = tree.volumes[0]!.chapters[0]!
    server = createServer((_req, res) => {
      res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-cache' })
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: '{"proposals":[' } }] })}\n\n`)
      const timer = setInterval(() => {
        if (!res.writableEnded) res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: ' ' } }] })}\n\n`)
      }, 20)
      res.on('close', () => clearInterval(timer))
    })
    await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve))
    const address = server.address()
    if (address === null || typeof address === 'string') throw new Error('server address unavailable')
    provider(`http://127.0.0.1:${address.port}/v1`)
    let finish: (() => void) | null = null
    const done = new Promise<void>((resolve) => { finish = resolve })
    const runtime = new StoryBibleRuntime(testDb.db, { fetchImpl: (url, init) => fetch(url, init), send: (event) => { if (event.status !== 'running') finish?.() } })
    const run = startLive(runtime, { workId: tree.work.id, skill: 'canon-extractor', chapterIds: [chapter.id], useAi: true })
    await new Promise<void>((resolve) => setTimeout(resolve, 80))
    expect(runtime.cancel(run.id)).toBe(true)
    await done
    expect(testDb.db.select().from(schema.storyRuns).where(eq(schema.storyRuns.id, run.id)).get()).toMatchObject({ status: 'cancelled', errorCode: 'cancelled' })
    expect(testDb.db.select().from(schema.storyProposals).all()).toHaveLength(0)
  })

  it('maps an upstream HTTP failure to a failed run without candidates or automatic retry', async () => {
    const tree = createWorkFromSample(testDb.db, NOW)
    const chapter = tree.volumes[0]!.chapters[0]!
    let requests = 0
    server = createServer((_req, res) => {
      requests += 1
      res.writeHead(503, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ error: { message: 'provider unavailable' } }))
    })
    await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve))
    const address = server.address()
    if (address === null || typeof address === 'string') throw new Error('server address unavailable')
    provider(`http://127.0.0.1:${address.port}/v1`)
    let finish: (() => void) | null = null
    const done = new Promise<void>((resolve) => { finish = resolve })
    const runtime = new StoryBibleRuntime(testDb.db, { fetchImpl: (url, init) => fetch(url, init), send: (event) => { if (event.status !== 'running') finish?.() } })
    const run = startLive(runtime, { workId: tree.work.id, skill: 'canon-extractor', chapterIds: [chapter.id], useAi: true })
    await done
    expect(testDb.db.select().from(schema.storyRuns).where(eq(schema.storyRuns.id, run.id)).get()).toMatchObject({ status: 'failed', errorCode: 'invalid_or_failed' })
    expect(requests).toBe(1)
    expect(testDb.db.select().from(schema.storyProposals).all()).toHaveLength(0)
    expect(testDb.db.select().from(schema.storySummaries).all()).toHaveLength(0)
  })

  it('rejects a structurally valid candidate that has no evidence array', async () => {
    const tree = createWorkFromSample(testDb.db, NOW)
    const chapter = tree.volumes[0]!.chapters[0]!
    provider(await startFake(JSON.stringify({ schemaVersion: 1, proposals: [{ kind: 'fact', payload: { subjectEntityId: null, predicateKey: 'custom:fact', valueText: '', payload: {}, statement: '没有依据的候选', scopeFromChapterId: chapter.id, scopeToChapterId: null, storyTimeText: '', notes: '' } }] })))
    let finish: (() => void) | null = null
    const done = new Promise<void>((resolve) => { finish = resolve })
    const runtime = new StoryBibleRuntime(testDb.db, { fetchImpl: (url, init) => fetch(url, init), send: (event) => { if (event.status !== 'running') finish?.() } })
    startLive(runtime, { workId: tree.work.id, skill: 'canon-extractor', chapterIds: [chapter.id], useAi: true })
    await done
    expect(testDb.db.select().from(schema.storyRuns).get()).toMatchObject({ status: 'failed', errorCode: 'invalid_or_failed' })
    expect(testDb.db.select().from(schema.storyProposals).all()).toHaveLength(0)
    expect(testDb.db.select().from(schema.storyEntries).all()).toHaveLength(0)
  })

  it('rejects an oversized model response before parsing or persisting a summary', async () => {
    const tree = createWorkFromSample(testDb.db, NOW)
    const chapter = tree.volumes[0]!.chapters[0]!
    provider(await startFake('x'.repeat(2 * 1024 * 1024 + 1)))
    let finish: (() => void) | null = null
    const done = new Promise<void>((resolve) => { finish = resolve })
    const runtime = new StoryBibleRuntime(testDb.db, { fetchImpl: (url, init) => fetch(url, init), send: (event) => { if (event.status !== 'running') finish?.() } })
    startLive(runtime, { workId: tree.work.id, skill: 'memory-steward', chapterIds: [chapter.id], useAi: true })
    await done
    const run = testDb.db.select().from(schema.storyRuns).get()!
    expect(run).toMatchObject({ status: 'failed', errorCode: 'invalid_or_failed' })
    expect(run.errorMessage).toMatch(/超过|上限/u)
    expect(testDb.db.select().from(schema.storySummaries).all()).toHaveLength(0)
  })

  it('requires a fresh prepare token and rejects replay or a stale chapter snapshot without creating a run', async () => {
    const tree = createWorkFromSample(testDb.db, NOW)
    const chapter = tree.volumes[0]!.chapters[0]!
    const row = testDb.db.select().from(schema.chapters).where(eq(schema.chapters.id, chapter.id)).get()!
    const plain = plainTextFromPm(JSON.parse(row.contentJson))
    provider(await startFake(JSON.stringify({ schemaVersion: 1, proposals: [] })))
    const runtime = new StoryBibleRuntime(testDb.db, { fetchImpl: (url, init) => fetch(url, init), send: () => undefined })
    const request = { workId: tree.work.id, skill: 'canon-extractor' as const, chapterIds: [chapter.id], useAi: true }
    const prepared = runtime.prepare(request)
    expect(prepared).toMatchObject({ chapterCount: 1, estimatedRequests: 1, totalChars: plain.trim().length, skill: 'canon-extractor' })
    expect(prepared.expiresAt).toBeGreaterThan(Date.now())
    testDb.db.update(schema.chapters).set({ updatedAt: row.updatedAt + 5 }).where(eq(schema.chapters.id, chapter.id)).run()
    expect(() => runtime.start({ token: prepared.token })).toThrow(/重新确认|发生变化/)
    expect(testDb.db.select().from(schema.storyRuns).all()).toHaveLength(0)
    let finish: (() => void) | null = null
    const done = new Promise<void>((resolve) => { finish = resolve })
    const liveRuntime = new StoryBibleRuntime(testDb.db, { fetchImpl: (url, init) => fetch(url, init), send: (event) => { if (event.status !== 'running') finish?.() } })
    const second = liveRuntime.prepare(request)
    const run = liveRuntime.start({ token: second.token })
    await done
    expect(testDb.db.select().from(schema.storyRuns).where(eq(schema.storyRuns.id, run.id)).get()).toMatchObject({ status: 'completed' })
    expect(() => liveRuntime.start({ token: second.token })).toThrow(/失效|重新确认/)
    expect(() => liveRuntime.start({ token: 'not-a-token' })).toThrow(/失效|重新确认/)
  })

  it('adds AI tips only as unverified clues under the local report and keeps canon untouched', async () => {
    const tree = createWorkFromSample(testDb.db, NOW)
    const chapter = tree.volumes[0]!.chapters[0]!
    const row = testDb.db.select().from(schema.chapters).where(eq(schema.chapters.id, chapter.id)).get()!
    const plain = plainTextFromPm(JSON.parse(row.contentJson))
    const quote = plain.slice(0, 12)
    provider(await startFake(JSON.stringify({ schemaVersion: 1, tips: [{ category: '人物一致性', title: '值得核对的线索', explanation: '这里可能需要作者核对人物动机。', chapterQuote: quote }] })))
    let finish: (() => void) | null = null
    const done = new Promise<void>((resolve) => { finish = resolve })
    const runtime = new StoryBibleRuntime(testDb.db, { fetchImpl: (url, init) => fetch(url, init), send: (event) => { if (event.status !== 'running') finish?.() } })
    const request = { workId: tree.work.id, skill: 'continuity-auditor' as const, chapterIds: [chapter.id], useAi: true }
    expect(() => runtime.prepare(request)).toThrow(/先运行本地规则审查/)
    expect(testDb.db.select().from(schema.storyRuns).all()).toHaveLength(0)
    const local = runLocalStoryAudit(testDb.db, tree.work.id, [chapter.id], NOW + 1)
    const prepared = runtime.prepare(request)
    expect(prepared).toMatchObject({ skill: 'continuity-auditor', estimatedRequests: 1 })
    runtime.start({ token: prepared.token })
    await done
    const reports = listStoryReports(testDb.db, tree.work.id)
    const tipsReport = reports.find((report) => report.mode === 'ai_tips')
    expect(tipsReport).toMatchObject({ parentReportId: local.id, skill: 'continuity-auditor', stale: false })
    expect(tipsReport?.findings).toHaveLength(1)
    expect(tipsReport?.findings[0]).toMatchObject({ kind: 'ai_tip', severity: 'unverified', ruleId: null, category: '人物一致性' })
    expect(tipsReport?.findings[0]?.evidence[0]).toMatchObject({ chapterId: chapter.id, quoteText: quote, available: true })
    expect(testDb.db.select().from(schema.storyEntries).all()).toHaveLength(0)
    expect(reports.find((report) => report.id === local.id)?.findings.every((finding) => finding.kind === 'deterministic')).toBe(true)
  })

  it('rejects an AI tip whose chapter quote cannot be located and saves no ai_tips report', async () => {
    const tree = createWorkFromSample(testDb.db, NOW)
    const chapter = tree.volumes[0]!.chapters[0]!
    provider(await startFake(JSON.stringify({ schemaVersion: 1, tips: [{ category: '人物一致性', title: '捏造引用的线索', explanation: '不应写入。', chapterQuote: '原文中不存在的一句话' }] })))
    runLocalStoryAudit(testDb.db, tree.work.id, [chapter.id], NOW + 1)
    let finish: (() => void) | null = null
    const done = new Promise<void>((resolve) => { finish = resolve })
    const runtime = new StoryBibleRuntime(testDb.db, { fetchImpl: (url, init) => fetch(url, init), send: (event) => { if (event.status !== 'running') finish?.() } })
    const prepared = runtime.prepare({ workId: tree.work.id, skill: 'continuity-auditor', chapterIds: [chapter.id], useAi: true })
    runtime.start({ token: prepared.token })
    await done
    expect(testDb.db.select().from(schema.storyRuns).all().at(-1)).toMatchObject({ status: 'failed', errorCode: 'invalid_or_failed' })
    expect(listStoryReports(testDb.db, tree.work.id).some((report) => report.mode === 'ai_tips')).toBe(false)
    expect(testDb.db.select().from(schema.storyFindings).all()).toHaveLength(0)
  })
})
