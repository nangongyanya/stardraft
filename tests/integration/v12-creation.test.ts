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
  assembleCandidate, getCarry, getChapterPlanView, listCandidates, listFindings,
  previewFinalize, saveChapterPlan, saveArcPlan, setChapterPlanLock, setArcPlanLock, updateFindingStatus,
} from '../../src/main/services/creation'
import { buildCreationContext } from '../../src/main/services/creationContext'
import { listMemoryProposals, resolveMemoryProposals } from '../../src/main/services/creationMemory'
import { createStoryEntry, listStorySummaries, setStoryEntryStatus } from '../../src/main/services/story'
import { buildWorkPackageForExport, commitWorkPackageImport, createWorkPackageBatchFromFile } from '../../src/main/services/workPackages'
import { parseWorkPackage } from '@core/work-package'
import type { CreationPrepareRequest, CreationRunView } from '@shared/creation'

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

function installProvider(baseUrl: string): void {
  testDb.db.insert(schema.aiProviders).values({ id: 'cc-provider', name: '受控测试服务', baseUrl, model: 'fake-creation', apiKeyCiphertext: null, createdAt: NOW, updatedAt: NOW }).run()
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
  expect(context.sources.some((source) => source.group === 'canon' && source.required)).toBe(true)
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
      JSON.stringify({ schemaVersion: 1, text: CHAPTER_TEXT_1 }),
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
    const { commitFinalize } = await import('../../src/main/services/creation')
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
    installProvider(await startFakeSequence([JSON.stringify({ schemaVersion: 1, text: CHAPTER_TEXT_1 }), 'not-json']))
    const ctx = await prepared()
    const manifest = buildCreationContext(testDb.db, { workId: ctx.workId, chapterId: ctx.chapterId })
    const run = await startRun(ctx, { kind: 'scene-drafter', workId: ctx.workId, chapterId: ctx.chapterId, sceneIds: ctx.scenes.map((scene) => scene.id), budgetChars: manifest.budgetChars, selectedOptionalKeys: manifest.selectedOptionalKeys })
    expect(run.status).toBe('failed')
    expect(testDb.db.select().from(schema.creationCandidates).all()).toHaveLength(0)
    const currentChapter = testDb.db.select().from(schema.chapters).where(eq(schema.chapters.id, ctx.chapterId)).get()!
    const currentText = plainTextFromPm(JSON.parse(currentChapter.contentJson))
    createStoryEntry(testDb.db, { workId: ctx.workId, kind: 'fact', subjectEntityId: null, predicateKey: 'custom:long', valueText: '', payload: {}, statement: '长'.repeat(1900), scopeFromChapterId: ctx.chapterId, scopeToChapterId: null, storyTimeText: '', notes: '', evidence: [{ chapterId: ctx.chapterId, quoteText: currentText.slice(0, 6) }] }, NOW + 10)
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
})
