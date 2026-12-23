import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createServer, type Server } from 'node:http'
import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import * as schema from '../../src/main/db/schema'
import { createTestDatabase, type TestDatabase } from './helpers'
import { createWorkFromSample } from '../../src/main/services/sampleWork'
import { plainTextFromPm } from '@core/story-evidence'
import { CreationRuntime } from '../../src/main/services/creationRuntime'
import {
  createManualCandidate, getChapterPlanView, listCandidates, saveArcPlan, saveChapterPlan, setArcPlanLock, setChapterPlanLock,
} from '../../src/main/services/creation'
import { buildCreationContext } from '../../src/main/services/creationContext'
import { createStoryEntry } from '../../src/main/services/story'
import type { CreationPrepareRequest, CreationRunView } from '@shared/creation'

let testDb: TestDatabase
let server: Server | null = null
const NOW = new Date(2026, 11, 22, 10).getTime()
const WHOLE_CHAPTER = '雨夜里，林晚推开了钟楼的门。\n\n她看见桌上留着一盏灯。'

beforeEach(() => { testDb = createTestDatabase() })
afterEach(async () => {
  testDb.close()
  if (server !== null) await new Promise<void>((resolve) => server!.close(() => resolve()))
  server = null
})

async function startFakeSequence(outputs: string[]): Promise<string> {
  let index = 0
  server = createServer((_req, res) => {
    const output = outputs[index++] ?? JSON.stringify({ schemaVersion: 1, error: 'unexpected request' })
    res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-cache' })
    res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: output } }] })}\n\n`)
    res.write(`data: ${JSON.stringify({ choices: [], usage: { prompt_tokens: 120, completion_tokens: 60, total_tokens: 180 } })}\n\n`)
    res.end('data: [DONE]\n\n')
  })
  await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  if (address === null || typeof address === 'string') throw new Error('server address unavailable')
  return `http://127.0.0.1:${address.port}/v1`
}

function installProvider(id: string, name: string, baseUrl: string): void {
  testDb.db.insert(schema.aiProviders).values({ id, name, baseUrl, model: `model-${id}`, apiKeyCiphertext: null, createdAt: NOW, updatedAt: NOW }).run()
}

interface Ctx { workId: string; chapterId: string; sceneIds: string[]; runtime: CreationRuntime; events: CreationRunView[] }

function preparedRuntime(): Ctx {
  const tree = createWorkFromSample(testDb.db, NOW)
  const workId = tree.work.id
  const volume = tree.volumes[0]!
  const chapter = volume.chapters[0]!
  const entityId = randomUUID()
  const threadId = randomUUID()
  testDb.db.insert(schema.settingEntities).values({ id: entityId, workId, type: 'character', name: '林晚', summary: '人物', details: '', createdAt: NOW, updatedAt: NOW }).run()
  testDb.db.insert(schema.plotThreads).values({ id: threadId, workId, name: '钟楼的灯', type: 'foreshadowing', status: 'planted', notes: '谁留下的灯？', createdAt: NOW, updatedAt: NOW }).run()
  testDb.db.insert(schema.plotThreadChapters).values({ threadId, chapterId: chapter.id }).run()
  const chapterRow = testDb.db.select().from(schema.chapters).where(eq(schema.chapters.id, chapter.id)).get()!
  const originalText = plainTextFromPm(JSON.parse(chapterRow.contentJson))
  createStoryEntry(testDb.db, {
    workId, kind: 'fact', subjectEntityId: entityId, predicateKey: 'custom:habit', valueText: '雨夜巡查', payload: {}, statement: '林晚习惯在雨夜巡查钟楼。',
    scopeFromChapterId: chapter.id, scopeToChapterId: null, storyTimeText: '', notes: '', evidence: [{ chapterId: chapter.id, quoteText: originalText.slice(0, Math.min(12, originalText.length)) }],
  }, NOW)
  saveArcPlan(testDb.db, { workId, volumeId: volume.id, expectedVersion: null, goal: '查明钟楼之灯', conflict: '守门人隐瞒', turns: ['灯灭', '钥匙出现'], threads: [{ threadId, intent: 'advance' }], taboos: ['暂不揭示守门人身份'] }, NOW)
  const chapterPlan = saveChapterPlan(testDb.db, {
    workId, chapterId: chapter.id, expectedVersion: null, goal: '林晚进入钟楼', pov: '第三人称限知', timeLabel: '雨夜', place: '钟楼', entryState: '带着钥匙', targetWords: 1200,
    mustHappen: ['进入钟楼'], mustNotHappen: ['不要开打'], threads: [{ threadId, intent: 'advance' }], endHook: '灯为什么会亮？',
    scenes: [
      { title: '推门', goal: '进入钟楼', obstacle: '门锁着', turn: '门开了', result: '发现灯亮', targetWords: 600, entityIds: [entityId], threads: [] },
      { title: '灯下', goal: '查看灯', obstacle: '脚步声靠近', turn: '有人上楼', result: '握住钥匙', targetWords: 600, entityIds: [entityId], threads: [{ threadId, intent: 'advance' }] },
    ],
  }, NOW + 1)
  setChapterPlanLock(testDb.db, workId, chapter.id, true, chapterPlan.plan!.version, NOW + 2)
  const arcView = testDb.db.select().from(schema.creationArcPlans).where(eq(schema.creationArcPlans.volumeId, volume.id)).get()
  if (arcView !== undefined) setArcPlanLock(testDb.db, workId, volume.id, true, arcView.version, NOW + 3)
  const events: CreationRunView[] = []
  const runtime = new CreationRuntime(testDb.db, { fetchImpl: (url, init) => fetch(url, init), send: (event) => { events.push(event) } })
  const plan = getChapterPlanView(testDb.db, workId, chapter.id)
  return { workId, chapterId: chapter.id, sceneIds: plan.scenes.map((scene) => scene.id), runtime, events }
}

async function startRun(ctx: Ctx, request: CreationPrepareRequest): Promise<CreationRunView> {
  const prep = ctx.runtime.prepare(request)
  const started = ctx.runtime.start(prep.token)
  const deadline = Date.now() + 5000
  let view = ctx.runtime.getRun(started.id)
  while (view.status === 'running' && Date.now() < deadline) {
    await new Promise<void>((resolve) => setTimeout(resolve, 10))
    view = ctx.runtime.getRun(started.id)
  }
  await new Promise<void>((resolve) => setTimeout(resolve, 20))
  return view
}

describe('v1.2.1 章节共创改造', () => {
  it('A3/A5: 整章直出只发一次请求，产出一份章节候选并能记账 token', async () => {
    installProvider('p1', '主服务', await startFakeSequence([WHOLE_CHAPTER]))
    testDb.db.insert(schema.settings).values({ key: 'aiActiveProviderId', valueJson: '"p1"', updatedAt: NOW }).run()
    const ctx = preparedRuntime()
    const run = await startRun(ctx, { kind: 'chapter-drafter', workId: ctx.workId, chapterId: ctx.chapterId, budgetChars: 40000 })
    expect(run).toMatchObject({ status: 'completed', skill: 'chapter-drafter', processed: 1, total: 1 })
    const candidates = listCandidates(testDb.db, ctx.chapterId)
    expect(candidates).toHaveLength(1)
    expect(candidates[0]).toMatchObject({ kind: 'chapter', originSkill: 'chapter-drafter', sceneId: null })
    expect(candidates[0]!.contentText).toContain('桌上留着一盏灯')
    // 正文未被改动，候选仍然只是候选
    const chapterRow = testDb.db.select().from(schema.chapters).where(eq(schema.chapters.id, ctx.chapterId)).get()!
    expect(plainTextFromPm(JSON.parse(chapterRow.contentJson))).not.toContain('桌上留着一盏灯')
    const usage = ctx.runtime.tokenUsage(ctx.workId)
    expect(usage).toMatchObject({ promptTokens: 120, completionTokens: 60, totalTokens: 180 })
  })

  it('A4: 提示词预览与真实请求同源，且不写入任何候选', async () => {
    installProvider('p1', '主服务', await startFakeSequence([WHOLE_CHAPTER]))
    testDb.db.insert(schema.settings).values({ key: 'aiActiveProviderId', valueJson: '"p1"', updatedAt: NOW }).run()
    const ctx = preparedRuntime()
    const preview = ctx.runtime.previewPrompt({ kind: 'chapter-drafter', workId: ctx.workId, chapterId: ctx.chapterId, budgetChars: 40000 })
    expect(preview.kind).toBe('chapter-drafter')
    expect(preview.requestCount).toBe(1)
    expect(preview.providerName).toBe('主服务')
    expect(preview.parts).toHaveLength(1)
    expect(preview.parts[0]!.text).toContain('林晚')
    expect(listCandidates(testDb.db, ctx.chapterId)).toHaveLength(0)
    const scenePreview = ctx.runtime.previewPrompt({ kind: 'scene-drafter', workId: ctx.workId, chapterId: ctx.chapterId, sceneIds: ctx.sceneIds, budgetChars: 40000 })
    expect(scenePreview.requestCount).toBe(2)
    expect(scenePreview.parts).toHaveLength(2)
  })

  it('A4: 外部粘贴的整章正文可成为章节候选并进入定稿链路', () => {
    const ctx = preparedRuntime()
    const created = createManualCandidate(testDb.db, ctx.chapterId, '网页版第一稿', '林晚把灯端起来，走出了钟楼。', NOW + 20)
    expect(created).toMatchObject({ kind: 'chapter', originSkill: 'manual', status: 'active' })
    expect(created.contentText).toContain('走出了钟楼')
    expect(created.version).toBe(1)
    expect(listCandidates(testDb.db, ctx.chapterId).map((candidate) => candidate.id)).toContain(created.id)
    const next = createManualCandidate(testDb.db, ctx.chapterId, '', '第二次粘贴。', NOW + 21)
    expect(next.version).toBe(2)
  })

  it('A9: 章节共创可随用随切服务商，切换后 prepare 立即生效', async () => {
    const first = await startFakeSequence([WHOLE_CHAPTER])
    installProvider('p1', '主服务', first)
    installProvider('p2', '便宜服务', first)
    testDb.db.insert(schema.settings).values({ key: 'aiActiveProviderId', valueJson: '"p1"', updatedAt: NOW }).run()
    const ctx = preparedRuntime()
    expect(ctx.runtime.providerConfig()).toMatchObject({ globalProviderId: 'p1', taskProviderId: null, effectiveProviderId: 'p1' })
    expect(ctx.runtime.prepare({ kind: 'chapter-drafter', workId: ctx.workId, chapterId: ctx.chapterId, budgetChars: 40000 }).providerName).toBe('主服务')
    ctx.runtime.setTaskProvider('p2')
    const config = ctx.runtime.providerConfig()
    expect(config).toMatchObject({ taskProviderId: 'p2', effectiveProviderId: 'p2' })
    const prepared = ctx.runtime.prepare({ kind: 'chapter-drafter', workId: ctx.workId, chapterId: ctx.chapterId, budgetChars: 40000 })
    expect(prepared.providerName).toBe('便宜服务')
    // 单次覆盖优先于功能绑定
    expect(ctx.runtime.prepare({ kind: 'chapter-drafter', workId: ctx.workId, chapterId: ctx.chapterId, budgetChars: 40000, providerId: 'p1' }).providerName).toBe('主服务')
    ctx.runtime.setTaskProvider(null)
    expect(ctx.runtime.providerConfig()).toMatchObject({ taskProviderId: null, effectiveProviderId: 'p1' })
  })

  it('A6/A10: 预算紧张时可选记忆按相关度截断，并在 manifest 里给出原因', () => {
    const ctx = preparedRuntime()
    for (let index = 0; index < 24; index += 1) {
      const entityId = randomUUID()
      testDb.db.insert(schema.settingEntities).values({ id: entityId, workId: ctx.workId, type: 'character', name: `配角${index}`, summary: '', details: '', createdAt: NOW, updatedAt: NOW }).run()
      createStoryEntry(testDb.db, {
        workId: ctx.workId, kind: 'fact', subjectEntityId: entityId, predicateKey: 'custom:note', valueText: `备注${index}`, payload: {}, statement: `配角${index}有一段无关紧要的旧事。`,
        scopeFromChapterId: ctx.chapterId, scopeToChapterId: null, storyTimeText: '', notes: '', evidence: [],
      }, NOW + 10)
    }
    const manifest = buildCreationContext(testDb.db, { workId: ctx.workId, chapterId: ctx.chapterId, budgetChars: 40000 })
    const canonSources = manifest.sources.filter((source) => source.group === 'canon')
    expect(canonSources.length).toBeGreaterThan(0)
    expect((manifest.notes ?? []).some((note) => note.includes('记忆'))).toBe(true)
  })
})
