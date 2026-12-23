import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createServer, type Server } from 'node:http'
import { randomUUID } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { eq } from 'drizzle-orm'
import * as schema from '../../src/main/db/schema'
import { createTestDatabase, type TestDatabase } from './helpers'
import { createWorkFromSample } from '../../src/main/services/sampleWork'
import { plainTextFromPm } from '@core/story-evidence'
import { countDoc } from '@core/word-count'
import { plainTextToPmDoc } from '@core/creation-text'
import { CreationRuntime } from '../../src/main/services/creationRuntime'
import {
  assembleCandidate, commitFinalize, deleteCandidate, editCandidate, getCarry, getChapterPlanView, listCandidates, listFindings, listPlanProposals,
  previewFinalize, resolvePlanProposals, saveChapterPlan, saveArcPlan, setChapterPlanLock, setArcPlanLock, updateFindingStatus,
} from '../../src/main/services/creation'
import { buildCreationContext } from '../../src/main/services/creationContext'
import { listMemoryProposals, resolveMemoryProposals } from '../../src/main/services/creationMemory'
import { handleCreationRequest } from '../../src/main/services/creationHandlers'
import { createStoryEntry, listStorySummaries, setStoryEntryStatus } from '../../src/main/services/story'
import { buildWorkPackageForExport, commitWorkPackageImport, createWorkPackageBatchFromFile } from '../../src/main/services/workPackages'
import { parseWorkPackage } from '@core/work-package'
import type { CreationInvokeRequest, CreationPrepareRequest, CreationRunView } from '@shared/creation'

let testDb: TestDatabase
let server: Server | null = null
const NOW = new Date(2026, 11, 21, 13).getTime()
const CHAPTER_TEXT_1 = '雨夜里，林晚推开了钟楼的门。\n\n她看见桌上留着一盏灯。'
const CHAPTER_TEXT_2 = '楼梯上传来脚步声。\n\n林晚握紧了手里的钥匙。'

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
    res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: output.slice(0, 12) } }] })}\n\n`)
    res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: output.slice(12) }, finish_reason: 'stop' }] })}\n\n`)
    res.write(`data: ${JSON.stringify({ choices: [], usage: { prompt_tokens: 100, completion_tokens: 40, total_tokens: 140 } })}\n\n`)
    res.end('data: [DONE]\n\n')
  })
  await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  if (address === null || typeof address === 'string') throw new Error('server address unavailable')
  return `http://127.0.0.1:${address.port}/v1`
}

function installProvider(baseUrl: string, model = 'fake-creation'): void {
  testDb.db.insert(schema.aiProviders).values({ id: 'cc-provider', name: '受控测试服务', baseUrl, model, apiKeyCiphertext: null, createdAt: NOW, updatedAt: NOW }).run()
  testDb.db.insert(schema.settings).values({ key: 'aiActiveProviderId', valueJson: '"cc-provider"', updatedAt: NOW }).run()
}

interface Ctx {
  workId: string; chapterId: string; volumeId: string; scenes: Array<{ id: string }>; entityId: string; threadId: string
  runtime: CreationRuntime; events: CreationRunView[]
}

async function prepared(): Promise<Ctx> {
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
  const context = buildCreationContext(testDb.db, { workId, chapterId: chapter.id })
  expect(context.blockers).toEqual([])
  expect(context.overBudget).toEqual([])
  // A6: 有相关度打分的记忆条目是可选来源；规则/锁定/近 2 章状态仍然强制纳入。
  expect(context.sources.some((source) => source.group === 'canon')).toBe(true)
  expect(context.sources.some((source) => source.group === 'worldThreads')).toBe(true)
  const events: CreationRunView[] = []
  const runtime = new CreationRuntime(testDb.db, { fetchImpl: (url, init) => fetch(url, init), send: (event) => { events.push(event) } })
  const plan = getChapterPlanView(testDb.db, workId, chapter.id)
  return { workId, chapterId: chapter.id, volumeId: volume.id, scenes: plan.scenes.map((scene) => ({ id: scene.id })), entityId, threadId, runtime, events }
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
  // execute() removes the active run in finally immediately after the terminal DB update
  await new Promise<void>((resolve) => setTimeout(resolve, 20))
  return view
}

describe('v1.2 章节共创服务与运行', () => {
  it('drafts per scene, reviews, revises locally, finalizes into正文 with snapshot, and keeps memory proposals pending until accepted', async () => {
    const base = await startFakeSequence([
      CHAPTER_TEXT_1,
      JSON.stringify({ schemaVersion: 1, text: CHAPTER_TEXT_2 }),
      JSON.stringify({ schemaVersion: 1, findings: [{ category: 'voice', title: '口吻略生硬', explanation: '句子偏硬', suggestion: '稍微放柔', quote: '林晚推开了钟楼的门' }] }),
      JSON.stringify({ schemaVersion: 1, findings: [] }),
      JSON.stringify({ schemaVersion: 1, replacement: '林晚轻轻推开了钟楼的门' }),
      JSON.stringify({ schemaVersion: 1, summary: '林晚在雨夜进入钟楼，发现桌上的灯并听见脚步声。' }),
      JSON.stringify({ schemaVersion: 1, proposals: [{ kind: 'entry', operation: 'create', payload: { entryKind: 'fact', subjectEntityId: null, predicateKey: 'custom:door', valueText: '打开', statement: '林晚在雨夜推开了钟楼的门。', payload: {}, scopeFromChapterId: null, scopeToChapterId: null, storyTimeText: '', notes: '' }, rationale: '本章发生了推门', quotes: ['林晚轻轻推开了钟楼的门'] }], carry: [{ kind: 'hook', text: '楼梯上的脚步声来自谁？', sourceRefs: ['钟楼的灯'] }] }),
    ])
    installProvider(base)
    const ctx = await prepared()
    // prepare uses the chosen scene ids and exact context; start revalidates the fingerprint.
    const manifest = buildCreationContext(testDb.db, { workId: ctx.workId, chapterId: ctx.chapterId })
    expect(manifest.groups.find((group) => group.group === 'plan')?.sources[0]?.required).toBe(true)

    const sceneRun = await startRun(ctx, { kind: 'scene-drafter', workId: ctx.workId, chapterId: ctx.chapterId, sceneIds: ctx.scenes.map((scene) => scene.id), budgetChars: manifest.budgetChars, selectedOptionalKeys: manifest.selectedOptionalKeys })
    expect(sceneRun).toMatchObject({ status: 'completed', processed: 2, total: 2, skill: 'scene-drafter' })
    const beforeChapter = testDb.db.select().from(schema.chapters).where(eq(schema.chapters.id, ctx.chapterId)).get()!
    expect(plainTextFromPm(JSON.parse(beforeChapter.contentJson))).not.toContain('雨夜里，林晚轻轻推开了钟楼的门')
    expect(testDb.db.select().from(schema.creationCandidates).all()).toHaveLength(2)
    const sceneCandidates = listCandidates(testDb.db, ctx.chapterId)
    expect(sceneCandidates.every((candidate) => candidate.status === 'active' && candidate.kind === 'scene')).toBe(true)
    // assemble chapter candidate in scene order
    const picked = ctx.scenes.map((scene) => ({ sceneId: scene.id, sceneCandidateId: sceneCandidates.find((candidate) => candidate.sceneId === scene.id)!.id }))
    const chapterCandidate = assembleCandidate(testDb.db, ctx.chapterId, picked, NOW + 10)
    expect(chapterCandidate.contentText).toBe(`${CHAPTER_TEXT_1}\n\n${CHAPTER_TEXT_2}`)
    expect(testDb.db.select().from(schema.storyEntries).all()).toHaveLength(1)

    const reviewRun = await startRun(ctx, { kind: 'review', workId: ctx.workId, candidateId: chapterCandidate.id })
    expect(reviewRun.status).toBe('completed')
    const findings = listFindings(testDb.db, chapterCandidate.id)
    expect(findings).toHaveLength(1)
    expect(findings[0]).toMatchObject({ skill: 'voice-guardian', status: 'open', quoteText: '林晚推开了钟楼的门' })
    expect(findings[0]!.quoteStart).toBeGreaterThanOrEqual(0)
    const ignored = updateFindingStatus(testDb.db, findings[0]!.id, 'ignored', '先不改', NOW + 11)
    expect(ignored.status).toBe('ignored')
    // targeted revision only replaces the selected quote range; old candidate remains.
    const revisionSelection = { start: findings[0]!.quoteStart!, end: findings[0]!.quoteEnd! }
    const revisionRun = await startRun(ctx, { kind: 'targeted-reviser', workId: ctx.workId, candidateId: chapterCandidate.id, selection: revisionSelection, instruction: '只改这一处，更柔和' })
    expect(revisionRun.status).toBe('completed')
    const afterRevision = listCandidates(testDb.db, ctx.chapterId).find((candidate) => candidate.originSkill === 'targeted-reviser')!
    expect(afterRevision.parentCandidateId).toBe(chapterCandidate.id)
    expect(afterRevision.contentText).toBe(`${CHAPTER_TEXT_1.replace('林晚推开了钟楼的门', '林晚轻轻推开了钟楼的门')}\n\n${CHAPTER_TEXT_2}`)
    expect(listCandidates(testDb.db, ctx.chapterId).some((candidate) => candidate.id === chapterCandidate.id)).toBe(true)

    const preview = previewFinalize(testDb.db, afterRevision.id)
    expect(preview.beforeText).not.toBe(preview.afterText)
    expect(preview.afterWordCount).toBe(countDoc(plainTextToPmDoc(afterRevision.contentText)))
    const snapshotsBefore = testDb.db.select().from(schema.chapterSnapshots).all().length
    // import inside the test file keeps the finalize call local for clarity
    const finalized = commitFinalize(testDb.db, afterRevision.id, preview.baseChapterHash, preview.baseChapterUpdatedAt, preview.candidateHash, NOW + 20)
    expect(finalized.wordCount).toBe(preview.afterWordCount)
    expect(testDb.db.select().from(schema.chapterSnapshots).all().length).toBe(snapshotsBefore + 1)
    const chapterAfter = testDb.db.select().from(schema.chapters).where(eq(schema.chapters.id, ctx.chapterId)).get()!
    expect(JSON.parse(chapterAfter.contentJson)).toEqual(plainTextToPmDoc(afterRevision.contentText))
    expect(testDb.db.select().from(schema.creationCandidates).where(eq(schema.creationCandidates.id, afterRevision.id)).get()!.status).toBe('applied')
    const snapshot = testDb.db.select().from(schema.chapterSnapshots).all().find((item) => item.id === finalized.snapshotId)!
    expect(snapshot.contentJson).toBe(beforeChapter.contentJson)

    const memoryRun = await startRun(ctx, { kind: 'memory-steward', workId: ctx.workId, chapterId: ctx.chapterId })
    expect(memoryRun.status).toBe('completed')
    const proposals = listMemoryProposals(testDb.db, ctx.chapterId)
    expect(proposals.map((item) => item.kind).sort()).toEqual(['entry', 'summary'])
    expect(proposals.every((item) => item.status === 'pending')).toBe(true)
    const summary = proposals.find((item) => item.kind === 'summary')!
    const entry = proposals.find((item) => item.kind === 'entry')!
    const summaryResult = resolveMemoryProposals(testDb.db, [summary.id], 'accept', NOW + 30)
    expect(summaryResult.accepted).toBe(1)
    expect(listStorySummaries(testDb.db, ctx.workId).some((item) => item.status === 'confirmed' && item.content.includes('林晚在雨夜进入钟楼'))).toBe(true)
    const entriesBefore = testDb.db.select().from(schema.storyEntries).all().length
    const entryResult = resolveMemoryProposals(testDb.db, [entry.id], 'accept', NOW + 31)
    expect(entryResult.accepted).toBe(1)
    expect(testDb.db.select().from(schema.storyEntries).all().length).toBe(entriesBefore + 1)
    expect(listMemoryProposals(testDb.db, ctx.chapterId).find((item) => item.id === entry.id)?.status).toBe('accepted')
    const carry = getCarry(testDb.db, ctx.chapterId)
    expect(carry?.items[0]).toMatchObject({ kind: 'hook', text: '楼梯上的脚步声来自谁？', include: true })
    const { saveCarry } = await import('../../src/main/services/creation')
    const edited = await saveCarry(testDb.db, ctx.chapterId, carry!.items.map((item) => ({ ...item, text: '谁在楼梯上？', edited: true })), carry!.version, NOW + 32)
    expect(edited.items[0]?.text).toBe('谁在楼梯上？')

    // A locked target can never be silently updated by a memory proposal.
    const locked = createStoryEntry(testDb.db, { workId: ctx.workId, kind: 'fact', subjectEntityId: ctx.entityId, predicateKey: 'custom:locked', valueText: '原值', payload: {}, statement: '钟楼的门原本是锁着的。', scopeFromChapterId: ctx.chapterId, scopeToChapterId: null, storyTimeText: '', notes: '', evidence: [{ chapterId: ctx.chapterId, quoteText: '钟楼的门' }] }, NOW + 40)
    setStoryEntryStatus(testDb.db, locked.id, locked.version, 'lock', NOW + 41)
    const lockedRow = testDb.db.select().from(schema.storyEntries).where(eq(schema.storyEntries.id, locked.id)).get()!
    const conflictProposalId = randomUUID()
    testDb.db.insert(schema.creationMemoryProposals).values({
      id: conflictProposalId, workId: ctx.workId, chapterId: ctx.chapterId, runId: memoryRun.id, kind: 'entry', operation: 'update', targetId: locked.id,
      payloadJson: JSON.stringify({ expectedVersion: lockedRow.version, entryKind: 'fact', subjectEntityId: ctx.entityId, predicateKey: 'custom:locked', valueText: '新值', statement: '钟楼的门打开了。', payload: {}, scopeFromChapterId: ctx.chapterId, scopeToChapterId: null, storyTimeText: '', notes: '' }),
      evidenceJson: JSON.stringify([{ chapterId: ctx.chapterId, quote: '林晚轻轻推开了钟楼的门' }]), rationale: '试图覆盖锁定', sourceChapterUpdatedAt: chapterAfter.updatedAt,
      status: 'pending', createdAt: NOW + 42, updatedAt: NOW + 42,
    }).run()
    const conflictResult = resolveMemoryProposals(testDb.db, [conflictProposalId], 'accept', NOW + 43)
    expect(conflictResult.accepted).toBe(0)
    expect(conflictResult.skipped[0]).toMatchObject({ id: conflictProposalId, conflictCode: 'LOCKED_TARGET' })
    expect(testDb.db.select().from(schema.storyEntries).where(eq(schema.storyEntries.id, locked.id)).get()!.valueText).toBe('原值')
  })

  it('atomically discards all scene outputs when a later request is invalid, and reports a configurable budget error for required sources', async () => {
    installProvider(await startFakeSequence([CHAPTER_TEXT_1, '{"schemaVersion":1']))
    const ctx = await prepared()
    const manifest = buildCreationContext(testDb.db, { workId: ctx.workId, chapterId: ctx.chapterId })
    const run = await startRun(ctx, { kind: 'scene-drafter', workId: ctx.workId, chapterId: ctx.chapterId, sceneIds: ctx.scenes.map((scene) => scene.id), budgetChars: manifest.budgetChars, selectedOptionalKeys: manifest.selectedOptionalKeys })
    expect(run.status).toBe('failed')
    expect(testDb.db.select().from(schema.creationCandidates).all()).toHaveLength(0)
    const currentChapter = testDb.db.select().from(schema.chapters).where(eq(schema.chapters.id, ctx.chapterId)).get()!
    const currentText = plainTextFromPm(JSON.parse(currentChapter.contentJson))
    // A6 之后普通事实可以被预算裁掉，所以这里用“规则”条目（始终强制纳入）来验证预算溢出提示。
    createStoryEntry(testDb.db, { workId: ctx.workId, kind: 'rule', subjectEntityId: null, predicateKey: 'custom:long', valueText: '', payload: {}, statement: '长'.repeat(1900), scopeFromChapterId: ctx.chapterId, scopeToChapterId: null, storyTimeText: '', notes: '', evidence: [{ chapterId: ctx.chapterId, quoteText: currentText.slice(0, 6) }] }, NOW + 10)
    const small = buildCreationContext(testDb.db, { workId: ctx.workId, chapterId: ctx.chapterId, budgetChars: 2000 })
    expect(small.overBudget.length).toBeGreaterThan(0)
  })

  it('exports v1.2 planning data as a v5 work package and imports it into a fresh library with remapped references', async () => {
    const ctx = await prepared()
    const exported = buildWorkPackageForExport(testDb.db, ctx.workId, NOW + 20, '1.2.0')
    const parsed = parseWorkPackage(exported.data)
    expect(parsed.version).toBe(5)
    if (parsed.version !== 5) throw new Error('expected v5 package')
    expect(parsed.payload.creationPlans.arcPlans).toHaveLength(1)
    expect(parsed.payload.creationPlans.chapterPlans).toHaveLength(1)
    expect(parsed.payload.creationPlans.chapterPlans[0]?.scenes).toHaveLength(2)
    const path = join(testDb.dir, 'v12-roundtrip.stardraft')
    writeFileSync(path, exported.data)
    const fresh = createTestDatabase()
    try {
      const batch = await createWorkPackageBatchFromFile(path, NOW + 21)
      const imported = commitWorkPackageImport(fresh.db, batch.batchId, NOW + 22)
      const arc = fresh.db.select().from(schema.creationArcPlans).where(eq(schema.creationArcPlans.workId, imported.id)).get()
      expect(arc).toMatchObject({ goal: '查明钟楼之灯', status: 'locked' })
      const plan = fresh.db.select().from(schema.creationChapterPlans).where(eq(schema.creationChapterPlans.workId, imported.id)).get()
      expect(plan).toMatchObject({ goal: '林晚进入钟楼', status: 'locked' })
      const scenes = fresh.db.select().from(schema.creationScenes).where(eq(schema.creationScenes.workId, imported.id)).all()
      expect(scenes).toHaveLength(2)
      const threads = fresh.db.select().from(schema.plotThreads).where(eq(schema.plotThreads.workId, imported.id)).all()
      const threadRefs = JSON.parse(plan!.threadsJson) as Array<{ threadId: string }>
      expect(threads.some((thread) => thread.id === threadRefs[0]?.threadId)).toBe(true)
      expect(fresh.db.select().from(schema.creationCandidates).all()).toHaveLength(0)
    } finally { fresh.close() }
  })

  it('accepts/rejects AI planning proposals only while unlocked and refuses locked targets', async () => {
    const ctx = await prepared()
    installProvider(await startFakeSequence([
      JSON.stringify({ schemaVersion: 1, proposals: [{ field: 'goal', value: '新的弧线目标', rationale: '更聚焦' }, { field: 'taboos', value: ['新禁忌'], rationale: '更明确' }] }),
      JSON.stringify({ schemaVersion: 1, proposals: [{ field: 'goal', value: '新的章节目标', rationale: '更清晰' }, { field: 'scenes', value: [{ title: '新场景', goal: '新目标', obstacle: '', turn: '', result: '', targetWords: null, entityIds: [], threads: [] }], rationale: '缩成一个场景' }] }),
    ]))
    const arcRow = testDb.db.select().from(schema.creationArcPlans).where(eq(schema.creationArcPlans.volumeId, ctx.volumeId)).get()!
    setArcPlanLock(testDb.db, ctx.workId, ctx.volumeId, false, arcRow.version, NOW + 30)
    const chapterRow = testDb.db.select().from(schema.creationChapterPlans).where(eq(schema.creationChapterPlans.chapterId, ctx.chapterId)).get()!
    setChapterPlanLock(testDb.db, ctx.workId, ctx.chapterId, false, chapterRow.version, NOW + 31)
    const arcRun = await startRun(ctx, { kind: 'arc-planner', workId: ctx.workId, volumeId: ctx.volumeId })
    expect(arcRun.status).toBe('completed')
    const arcProposals = listPlanProposals(testDb.db, ctx.workId, 'pending').filter((item) => item.targetKind === 'arc')
    expect(arcProposals).toHaveLength(2)
    const goalProposal = arcProposals.find((item) => item.field === 'goal')!
    const tabooProposal = arcProposals.find((item) => item.field === 'taboos')!
    expect(resolvePlanProposals(testDb.db, [goalProposal.id], 'accept', NOW + 32)).toEqual({ accepted: 1, rejected: 0 })
    expect(resolvePlanProposals(testDb.db, [tabooProposal.id], 'reject', NOW + 33)).toEqual({ accepted: 0, rejected: 1 })
    let arcAfter = testDb.db.select().from(schema.creationArcPlans).where(eq(schema.creationArcPlans.volumeId, ctx.volumeId)).get()!
    expect(arcAfter.goal).toBe('新的弧线目标')
    expect(JSON.parse(arcAfter.taboosJson)).toEqual(['暂不揭示守门人身份'])
    expect(arcAfter.status).toBe('draft')
    const chapterRun = await startRun(ctx, { kind: 'chapter-planner', workId: ctx.workId, chapterId: ctx.chapterId })
    expect(chapterRun.status).toBe('completed')
    const chapterProposals = listPlanProposals(testDb.db, ctx.workId, 'pending').filter((item) => item.targetKind === 'chapter')
    expect(chapterProposals.length).toBeGreaterThanOrEqual(2)
    const chapterGoal = chapterProposals.find((item) => item.field === 'goal')!
    const scenesProposal = chapterProposals.find((item) => item.field === 'scenes')!
    expect(resolvePlanProposals(testDb.db, [chapterGoal.id, scenesProposal.id], 'accept', NOW + 34)).toEqual({ accepted: 2, rejected: 0 })
    const chapterAfter = getChapterPlanView(testDb.db, ctx.workId, ctx.chapterId)
    expect(chapterAfter.plan?.goal).toBe('新的章节目标')
    expect(chapterAfter.scenes).toHaveLength(1)
    expect(chapterAfter.scenes[0]).toMatchObject({ title: '新场景', goal: '新目标' })
    // Once locked, accepting a pending proposal must fail without changing the proposal or the plan.
    const lockedArc = testDb.db.select().from(schema.creationArcPlans).where(eq(schema.creationArcPlans.volumeId, ctx.volumeId)).get()!
    setArcPlanLock(testDb.db, ctx.workId, ctx.volumeId, true, lockedArc.version, NOW + 35)
    const pendingId = randomUUID()
    testDb.db.insert(schema.creationPlanProposals).values({
      id: pendingId, workId: ctx.workId, runId: arcRun.id, targetKind: 'arc', targetId: ctx.volumeId, field: 'conflict',
      valueJson: JSON.stringify('新的冲突'), status: 'pending', createdAt: NOW + 36,
    }).run()
    expect(() => resolvePlanProposals(testDb.db, [pendingId], 'accept', NOW + 37)).toThrow(/锁定/)
    expect(testDb.db.select().from(schema.creationPlanProposals).where(eq(schema.creationPlanProposals.id, pendingId)).get()!.status).toBe('pending')
    arcAfter = testDb.db.select().from(schema.creationArcPlans).where(eq(schema.creationArcPlans.volumeId, ctx.volumeId)).get()!
    expect(arcAfter.conflict).toBe('守门人隐瞒')
  })

  it('normalizes planner thread/entity names or pipe strings to real ids instead of failing', async () => {
    const ctx = await prepared()
    installProvider(await startFakeSequence([
      JSON.stringify({ schemaVersion: 1, proposals: [{ field: 'threads', value: [{ threadId: '钟楼的灯', intent: 'resolve', note: '本章回收' }], rationale: '按名称给出' }] }),
      JSON.stringify({ schemaVersion: 1, proposals: [
        { field: 'threads', value: ['钟楼的灯|回收'], rationale: '按名称与意图给出' },
        { field: 'scenes', value: [{ title: '归一化场景', goal: '验证名称', obstacle: '', turn: '', result: '', targetWords: null, entityIds: ['林晚'], threads: [{ threadId: '钟楼的灯', intent: 'advance' }] }], rationale: '按名称给出场景引用' },
      ] }),
    ]))
    const arcRow = testDb.db.select().from(schema.creationArcPlans).where(eq(schema.creationArcPlans.volumeId, ctx.volumeId)).get()!
    setArcPlanLock(testDb.db, ctx.workId, ctx.volumeId, false, arcRow.version, NOW + 38)
    const chapterRow = testDb.db.select().from(schema.creationChapterPlans).where(eq(schema.creationChapterPlans.chapterId, ctx.chapterId)).get()!
    setChapterPlanLock(testDb.db, ctx.workId, ctx.chapterId, false, chapterRow.version, NOW + 39)
    const arcRun = await startRun(ctx, { kind: 'arc-planner', workId: ctx.workId, volumeId: ctx.volumeId })
    expect(arcRun.status).toBe('completed')
    const arcThreads = listPlanProposals(testDb.db, ctx.workId, 'pending').find((item) => item.targetKind === 'arc' && item.field === 'threads')!
    expect(arcThreads.value).toEqual([{ threadId: ctx.threadId, intent: 'resolve', note: '本章回收' }])
    const chapterRun = await startRun(ctx, { kind: 'chapter-planner', workId: ctx.workId, chapterId: ctx.chapterId })
    expect(chapterRun.status).toBe('completed')
    const chapterProposals = listPlanProposals(testDb.db, ctx.workId, 'pending').filter((item) => item.targetKind === 'chapter')
    expect(chapterProposals.find((item) => item.field === 'threads')!.value).toEqual([{ threadId: ctx.threadId, intent: 'resolve' }])
    const scenesProposal = chapterProposals.find((item) => item.field === 'scenes')!
    expect(scenesProposal.value).toEqual([{ title: '归一化场景', goal: '验证名称', obstacle: '', turn: '', result: '', targetWords: null, entityIds: [ctx.entityId], threads: [{ threadId: ctx.threadId, intent: 'advance' }] }])
  })

  it('accepts AI planner proposals on a chapter/volume that has no saved blueprint yet', async () => {
    const tree = createWorkFromSample(testDb.db, NOW)
    const workId = tree.work.id
    const volumeId = tree.volumes[0]!.id
    const chapterId = tree.volumes[0]!.chapters[0]!.id
    installProvider(await startFakeSequence([
      JSON.stringify({ schemaVersion: 1, proposals: [{ field: 'goal', value: '新建弧线目标', rationale: '首次采用' }] }),
      JSON.stringify({ schemaVersion: 1, proposals: [
        { field: 'goal', value: '新建章节目标', rationale: '首次采用' },
        { field: 'scenes', value: [{ title: '新建场景', goal: '场景目标', obstacle: '', turn: '', result: '', targetWords: null, entityIds: [], threads: [] }], rationale: '首次采用场景' },
      ] }),
    ]))
    const runtime = new CreationRuntime(testDb.db, { fetchImpl: (url, init) => fetch(url, init), send: () => undefined })
    const ctx: Ctx = { workId, chapterId, volumeId, scenes: [], entityId: '', threadId: '', runtime, events: [] }
    expect(getChapterPlanView(testDb.db, workId, chapterId).plan).toBeNull()
    const arcRun = await startRun(ctx, { kind: 'arc-planner', workId, volumeId })
    expect(arcRun.status).toBe('completed')
    const arcProposal = listPlanProposals(testDb.db, workId, 'pending').find((item) => item.targetKind === 'arc' && item.field === 'goal')!
    expect(resolvePlanProposals(testDb.db, [arcProposal.id], 'accept', NOW + 40)).toEqual({ accepted: 1, rejected: 0 })
    expect(testDb.db.select().from(schema.creationArcPlans).where(eq(schema.creationArcPlans.volumeId, volumeId)).get()!.goal).toBe('新建弧线目标')
    const chapterRun = await startRun(ctx, { kind: 'chapter-planner', workId, chapterId })
    expect(chapterRun.status).toBe('completed')
    const chapterProposalIds = listPlanProposals(testDb.db, workId, 'pending').filter((item) => item.targetKind === 'chapter').map((item) => item.id)
    expect(resolvePlanProposals(testDb.db, chapterProposalIds, 'accept', NOW + 41)).toEqual({ accepted: 2, rejected: 0 })
    const chapterPlan = getChapterPlanView(testDb.db, workId, chapterId)
    expect(chapterPlan.plan?.goal).toBe('新建章节目标')
    expect(chapterPlan.scenes.map((scene) => scene.title)).toEqual(['新建场景'])
    runtime.dispose()
  })

  it('edits/deletes candidates without touching正文, rejects stale finalize commits, and accepts timeline/commitment memory proposals while rejecting summary', async () => {
    const ctx = await prepared()
    const chapterBefore = testDb.db.select().from(schema.chapters).where(eq(schema.chapters.id, ctx.chapterId)).get()!
    const candidateId = randomUUID()
    testDb.db.insert(schema.creationCandidates).values({
      id: candidateId, workId: ctx.workId, chapterId: ctx.chapterId, kind: 'chapter', version: 1,
      contentText: '新的候选正文\n\n第二段', originSkill: 'manual', status: 'active', createdAt: NOW + 50, updatedAt: NOW + 50,
    }).run()
    const edited = editCandidate(testDb.db, candidateId, NOW + 50, '编辑后的候选正文', NOW + 51)
    expect(edited).toMatchObject({ version: 2, parentCandidateId: candidateId, originSkill: 'manual', contentText: '编辑后的候选正文' })
    expect(testDb.db.select().from(schema.creationCandidates).where(eq(schema.creationCandidates.id, candidateId)).get()!.status).toBe('active')
    deleteCandidate(testDb.db, edited.id, NOW + 52)
    expect(testDb.db.select().from(schema.creationCandidates).where(eq(schema.creationCandidates.id, edited.id)).get()!.status).toBe('deleted')
    expect(testDb.db.select().from(schema.chapters).where(eq(schema.chapters.id, ctx.chapterId)).get()!.contentJson).toBe(chapterBefore.contentJson)
    const preview = previewFinalize(testDb.db, candidateId)
    testDb.db.update(schema.chapters).set({ contentJson: JSON.stringify(plainTextToPmDoc('作者刚刚又改过的正文')), updatedAt: preview.baseChapterUpdatedAt + 1 }).where(eq(schema.chapters.id, ctx.chapterId)).run()
    expect(() => commitFinalize(testDb.db, candidateId, preview.baseChapterHash, preview.baseChapterUpdatedAt, preview.candidateHash, NOW + 53)).toThrow(/正文已变化/)
    expect(testDb.db.select().from(schema.creationCandidates).where(eq(schema.creationCandidates.id, candidateId)).get()!.status).toBe('active')
    expect(plainTextFromPm(JSON.parse(testDb.db.select().from(schema.chapters).where(eq(schema.chapters.id, ctx.chapterId)).get()!.contentJson))).toBe('作者刚刚又改过的正文')
    // Reset正文 for the rest of this test's independent memory proposals.
    const currentChapter = testDb.db.select().from(schema.chapters).where(eq(schema.chapters.id, ctx.chapterId)).get()!
    const runId = randomUUID()
    testDb.db.insert(schema.creationRuns).values({
      id: runId, workId: ctx.workId, skill: 'memory-steward', status: 'completed', stage: '测试', processed: 2, total: 2,
      scopeJson: '{}', createdAt: NOW + 60, updatedAt: NOW + 60,
    }).run()
    const insertProposal = (kind: string, operation: string, payload: unknown, targetId: string | null = null): string => {
      const id = randomUUID()
      testDb.db.insert(schema.creationMemoryProposals).values({
        id, workId: ctx.workId, chapterId: ctx.chapterId, runId, kind, operation, targetId,
        payloadJson: JSON.stringify(payload), evidenceJson: '[]', rationale: '边界测试', sourceChapterUpdatedAt: currentChapter.updatedAt,
        status: 'pending', createdAt: NOW + 61, updatedAt: NOW + 61,
      }).run()
      return id
    }
    const summaryId = insertProposal('summary', 'create', { content: '不能自动接受的摘要' })
    const timelineId = insertProposal('timeline', 'create', { title: '新时间线事件', timeLabel: '当夜', description: '雨夜事件', chapterIds: [ctx.chapterId] })
    const commitmentId = insertProposal('commitment', 'update', { trackingState: 'resolved', expectedFromChapterId: null, expectedToChapterId: null, lastProgressChapterId: ctx.chapterId, resolvedChapterId: ctx.chapterId, reason: '本提案回收' }, ctx.threadId)
    expect(resolveMemoryProposals(testDb.db, [summaryId], 'reject', NOW + 62)).toMatchObject({ accepted: 0, rejected: 1 })
    expect(listMemoryProposals(testDb.db, ctx.chapterId).find((item) => item.id === summaryId)?.status).toBe('rejected')
    expect(resolveMemoryProposals(testDb.db, [timelineId, commitmentId], 'accept', NOW + 63)).toMatchObject({ accepted: 2, skipped: [] })
    const timeline = testDb.db.select().from(schema.timelineEvents).all().find((row) => row.title === '新时间线事件')
    expect(timeline).toBeDefined()
    expect(testDb.db.select().from(schema.storyCommitments).where(eq(schema.storyCommitments.threadId, ctx.threadId)).get()).toMatchObject({ trackingState: 'resolved' })
  })

  it('previews and auto-links planned entities and threads to the chapter on finalize commit', async () => {
    const ctx = await prepared()
    testDb.db.delete(schema.plotThreadChapters).where(eq(schema.plotThreadChapters.threadId, ctx.threadId)).run()
    testDb.db.delete(schema.settingEntityChapters).where(eq(schema.settingEntityChapters.entityId, ctx.entityId)).run()
    const candidateId = randomUUID()
    testDb.db.insert(schema.creationCandidates).values({
      id: candidateId, workId: ctx.workId, chapterId: ctx.chapterId, kind: 'chapter', version: 1,
      contentText: '林晚轻轻推开了钟楼的门。', originSkill: 'manual', status: 'active', createdAt: NOW + 70, updatedAt: NOW + 70,
    }).run()
    const preview = previewFinalize(testDb.db, candidateId)
    expect(preview.links.entityIds).toEqual([ctx.entityId])
    expect(preview.links.entityNames).toEqual(['林晚'])
    expect(preview.links.threadIds).toEqual([ctx.threadId])
    expect(preview.links.threadNames).toEqual(['钟楼的灯'])
    const saved = commitFinalize(testDb.db, candidateId, preview.baseChapterHash, preview.baseChapterUpdatedAt, preview.candidateHash, NOW + 71)
    expect(saved.linkedEntityIds).toEqual([ctx.entityId])
    expect(saved.linkedThreadIds).toEqual([ctx.threadId])
    expect(testDb.db.select().from(schema.settingEntityChapters).where(eq(schema.settingEntityChapters.entityId, ctx.entityId)).all().map((row) => row.chapterId)).toEqual([ctx.chapterId])
    expect(testDb.db.select().from(schema.plotThreadChapters).where(eq(schema.plotThreadChapters.threadId, ctx.threadId)).all().map((row) => row.chapterId)).toEqual([ctx.chapterId])
  })

  it('dispatches every typed coCreation operation through the main creation handler (invalid/missing ids still return a stable error)', async () => {
    const ctx = await prepared()
    const call = (request: CreationInvokeRequest): unknown => handleCreationRequest(testDb.db, request, NOW + 100, ctx.runtime)
    const missing = '00000000-0000-4000-8000-000000000000'
    expect(() => handleCreationRequest(testDb.db, { op: 'runs.list', workId: ctx.workId }, NOW, undefined)).toThrow(/运行时暂不可用/)
    expect(call({ op: 'plans.arcGet', workId: ctx.workId, volumeId: ctx.volumeId })).toBeTruthy()
    expect(() => call({ op: 'plans.arcSave', input: { workId: ctx.workId, volumeId: ctx.volumeId, expectedVersion: null, goal: 'x', conflict: '', turns: [], threads: [], taboos: [] } })).toThrow(/锁定/)
    expect(call({ op: 'plans.arcSetLock', workId: ctx.workId, volumeId: ctx.volumeId, locked: false, expectedVersion: testDb.db.select().from(schema.creationArcPlans).where(eq(schema.creationArcPlans.volumeId, ctx.volumeId)).get()!.version })).toBeTruthy()
    expect(call({ op: 'plans.chapterGet', workId: ctx.workId, chapterId: ctx.chapterId })).toBeTruthy()
    expect(() => call({ op: 'plans.chapterSave', input: { workId: ctx.workId, chapterId: ctx.chapterId, expectedVersion: null, goal: 'x', pov: '', timeLabel: '', place: '', entryState: '', targetWords: null, mustHappen: [], mustNotHappen: [], threads: [], endHook: '', scenes: [] } })).toThrow(/锁定/)
    expect(call({ op: 'plans.chapterSetLock', workId: ctx.workId, chapterId: ctx.chapterId, locked: false, expectedVersion: testDb.db.select().from(schema.creationChapterPlans).where(eq(schema.creationChapterPlans.chapterId, ctx.chapterId)).get()!.version })).toBeTruthy()
    expect(call({ op: 'planProposals.list', workId: ctx.workId })).toEqual([])
    expect(() => call({ op: 'planProposals.resolve', ids: [missing], decision: 'reject' })).toThrow()
    expect(call({ op: 'context.preview', request: { workId: ctx.workId, chapterId: ctx.chapterId } })).toBeTruthy()
    expect(() => call({ op: 'runs.prepare', request: { kind: 'chapter-planner', workId: ctx.workId, chapterId: ctx.chapterId } })).toThrow(/尚未配置/)
    expect(() => call({ op: 'runs.start', token: 'missing-token' })).toThrow(/失效/)
    expect(call({ op: 'runs.cancel', runId: missing })).toBe(false)
    expect(() => call({ op: 'runs.get', runId: missing })).toThrow(/不存在/)
    expect(call({ op: 'runs.list', workId: ctx.workId })).toEqual([])
    expect(call({ op: 'candidates.list', chapterId: ctx.chapterId })).toEqual([])
    expect(() => call({ op: 'candidates.get', id: missing })).toThrow(/不存在/)
    expect(() => call({ op: 'candidates.edit', candidateId: missing, expectedUpdatedAt: 1, text: 'x' })).toThrow(/不存在/)
    expect(() => call({ op: 'candidates.delete', candidateId: missing })).toThrow(/不存在/)
    expect(() => call({ op: 'candidates.assemble', chapterId: ctx.chapterId, picks: [{ sceneId: ctx.scenes[0]!.id, sceneCandidateId: missing }] })).toThrow()
    expect(() => call({ op: 'review.findings.list', candidateId: missing })).toThrow(/不存在/)
    expect(() => call({ op: 'review.findings.updateStatus', id: missing, status: 'ignored' })).toThrow(/不存在/)
    expect(call({ op: 'memory.proposals.list', chapterId: ctx.chapterId })).toEqual([])
    expect(() => call({ op: 'memory.proposals.resolve', ids: [missing], decision: 'reject' })).toThrow(/不存在/)
    expect(call({ op: 'carry.get', chapterId: ctx.chapterId })).toBeNull()
    expect(call({ op: 'carry.save', chapterId: ctx.chapterId, items: [], expectedVersion: null })).toMatchObject({ version: 1, items: [] })
    expect(() => call({ op: 'finalize.preview', candidateId: missing })).toThrow(/不存在/)
    expect(() => call({ op: 'finalize.commit', candidateId: missing, expectedChapterHash: '0'.repeat(64), expectedChapterUpdatedAt: 0, expectedCandidateHash: '0'.repeat(64) })).toThrow(/不存在/)
  })

  it('saves existing chapter-blueprint scenes with their ids instead of rejecting id as an extra field', () => {
    const tree = createWorkFromSample(testDb.db, NOW)
    const workId = tree.work.id
    const chapterId = tree.volumes[0]!.chapters[0]!.id
    const base = {
      workId, chapterId, goal: '进入钟楼', pov: '', timeLabel: '', place: '', entryState: '', targetWords: 1200,
      mustHappen: [], mustNotHappen: [], threads: [], endHook: '',
    }
    const first = saveChapterPlan(testDb.db, {
      ...base, expectedVersion: null, scenes: [{ title: '推门', goal: '进入钟楼', obstacle: '', turn: '', result: '', targetWords: 600, entityIds: [], threads: [] }],
    }, NOW + 1)
    const firstScene = first.scenes[0]!
    const updated = saveChapterPlan(testDb.db, {
      ...base, goal: '修改后的章节目标', expectedVersion: first.plan!.version,
      scenes: [{ id: firstScene.id, title: '推门（改）', goal: '进入钟楼', obstacle: '', turn: '', result: '', targetWords: 600, entityIds: [], threads: [] }],
    }, NOW + 2)
    expect(updated.plan?.version).toBe(first.plan!.version + 1)
    expect(updated.plan?.goal).toBe('修改后的章节目标')
    expect(updated.scenes).toHaveLength(1)
    expect(updated.scenes[0]!.id).toBe(firstScene.id)
    expect(updated.scenes[0]!.title).toBe('推门（改）')
  })

  it('retries an empty reasoning-only scene response once with thinking disabled', async () => {
    const requestBodies: Array<Record<string, unknown>> = []
    let requestCount = 0
    server = createServer((req, res) => {
      const chunks: Buffer[] = []
      req.on('data', (chunk: Buffer) => chunks.push(chunk))
      req.on('end', () => {
        requestBodies.push(JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>)
        const reasoningOnly = requestCount === 0
        requestCount += 1
        res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-cache' })
        if (reasoningOnly) {
          res.write(`data: ${JSON.stringify({ choices: [{ delta: { reasoning_content: '我先想一想。' } }] })}\n\n`)
          res.write(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: 'stop' }] })}\n\n`)
        } else {
          res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: CHAPTER_TEXT_1 } }] })}\n\n`)
          res.write(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: 'stop' }] })}\n\n`)
        }
        res.end('data: [DONE]\n\n')
      })
    })
    await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve))
    const address = server.address()
    if (address === null || typeof address === 'string') throw new Error('server address unavailable')
    installProvider(`http://127.0.0.1:${address.port}/v1`, 'deepseek-flash')
    const ctx = await prepared()
    ctx.runtime = new CreationRuntime(testDb.db, {
      fetchImpl: (_url, init) => fetch(`http://127.0.0.1:${address.port}/v1/chat/completions`, init),
      send: () => undefined,
    })
    const manifest = buildCreationContext(testDb.db, { workId: ctx.workId, chapterId: ctx.chapterId })
    const run = await startRun(ctx, { kind: 'scene-drafter', workId: ctx.workId, chapterId: ctx.chapterId, sceneIds: [ctx.scenes[0]!.id], budgetChars: manifest.budgetChars, selectedOptionalKeys: manifest.selectedOptionalKeys })
    expect(run.status).toBe('completed')
    expect(requestBodies).toHaveLength(2)
    expect(requestBodies[0]?.thinking).toEqual({ type: 'enabled' })
    expect(requestBodies[1]?.thinking).toEqual({ type: 'disabled' })
    expect(requestBodies[1]).not.toHaveProperty('response_format')
    expect(listCandidates(testDb.db, ctx.chapterId).filter((candidate) => candidate.kind === 'scene')).toHaveLength(1)
  })

  it('normalizes memory updates that target a commitment through payload.threadId and ignores harmless extra model notes', async () => {
    const ctx = await prepared()
    const chapterRow = testDb.db.select().from(schema.chapters).where(eq(schema.chapters.id, ctx.chapterId)).get()!
    const chapterText = plainTextFromPm(JSON.parse(chapterRow.contentJson))
    const quote = chapterText.slice(0, Math.min(10, chapterText.length))
    installProvider(await startFakeSequence([
      JSON.stringify({ schemaVersion: 1, summary: '摘要测试' }),
      JSON.stringify({
        schemaVersion: 1,
        proposalsNote: '这不是协议字段，应该被忽略',
        proposals: [{ kind: 'commitment', operation: 'update', payload: { threadId: ctx.threadId, trackingState: 'resolved', reason: '已回收' }, rationale: '情节线已经回收', quotes: [quote] }],
        carry: [],
      }),
    ]))
    const run = await startRun(ctx, { kind: 'memory-steward', workId: ctx.workId, chapterId: ctx.chapterId })
    expect(run.status).toBe('completed')
    const proposals = listMemoryProposals(testDb.db, ctx.chapterId)
    const update = proposals.find((item) => item.kind === 'commitment')!
    expect(update).toMatchObject({ operation: 'update', targetId: ctx.threadId, status: 'pending' })
    expect(resolveMemoryProposals(testDb.db, [update.id], 'accept', NOW + 50)).toMatchObject({ accepted: 1, skipped: [] })
    expect(testDb.db.select().from(schema.storyCommitments).where(eq(schema.storyCommitments.threadId, ctx.threadId)).get()).toMatchObject({ trackingState: 'resolved' })
  })
})
