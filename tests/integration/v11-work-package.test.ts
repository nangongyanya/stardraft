import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { strToU8, zipSync } from 'fflate'
import * as schema from '../../src/main/db/schema'
import { createTestDatabase, type TestDatabase } from './helpers'
import { createWorkFromSample } from '../../src/main/services/sampleWork'
import { plainTextFromPm } from '@core/story-evidence'
import {
  addStoryCommitmentEvidence, addStoryVoiceSample, createStoryEntry, listStoryCommitments, listStoryEntries,
  listStoryReports, listStorySummaries, listStoryVoiceProfiles, runLocalStoryAudit, saveStoryCommitment,
  saveStorySummary, saveStoryVoiceProfile, setStoryEntryStatus,
} from '../../src/main/services/story'
import { createTimelineEvent } from '../../src/main/services/settingLibrary'
import { createPlotThread } from '../../src/main/services/plotThreads'
import { buildWorkPackageForExport, commitWorkPackageImport, createWorkPackageBatchFromFile } from '../../src/main/services/workPackages'
import { parseWorkPackage } from '@core/work-package'
import { getWorkTree } from '../../src/main/db/repositories'

let testDb: TestDatabase
let filesDir: string
const NOW = new Date(2026, 11, 21, 12).getTime()

beforeEach(() => {
  testDb = createTestDatabase()
  filesDir = mkdtempSync(join(tmpdir(), 'stardraft-v11-package-'))
})
afterEach(() => {
  testDb.close()
  rmSync(filesDir, { recursive: true, force: true })
})

async function importBytes(bytes: Uint8Array, nowMs: number): Promise<string> {
  const path = join(filesDir, `${randomUUID()}.stardraft`)
  writeFileSync(path, bytes)
  const batch = await createWorkPackageBatchFromFile(path, nowMs)
  return commitWorkPackageImport(testDb.db, batch.batchId, nowMs).id
}

describe('v1.1 work package v4 and legacy regression', () => {
  it('round-trips canon entries/evidence, statuses, timeline extension, commitments, summaries and voices', async () => {
    const tree = createWorkFromSample(testDb.db, NOW)
    const workId = tree.work.id
    const c1 = tree.volumes[0]!.chapters[0]!.id
    const c2 = tree.volumes[0]!.chapters[1]!.id
    const rows = testDb.db.select().from(schema.chapters).all()
    const textOf = (id: string): string => plainTextFromPm(JSON.parse(rows.find((row) => row.id === id)!.contentJson))
    const q1 = textOf(c1)
    const q2 = textOf(c2)
    const entityId = randomUUID()
    testDb.db.insert(schema.settingEntities).values({ id: entityId, workId, type: 'character', name: '林晚', summary: '', details: '', createdAt: NOW, updatedAt: NOW }).run()

    const base = { workId, subjectEntityId: entityId, storyTimeText: '', notes: '', scopeToChapterId: null }
    const death = createStoryEntry(testDb.db, { ...base, kind: 'state', predicateKey: 'life_status', valueText: 'dead', payload: {}, statement: '林晚已死亡', scopeFromChapterId: c1, evidence: [{ chapterId: c1, quoteText: q1.slice(0, 12) }] }, NOW + 1)
    setStoryEntryStatus(testDb.db, death.id, death.version, 'lock', NOW + 2)
    createStoryEntry(testDb.db, { ...base, kind: 'observation', predicateKey: 'acts', valueText: 'present', payload: { exempt: false }, statement: '林晚在本章推门', scopeFromChapterId: c2, evidence: [{ chapterId: c2, quoteText: q2.slice(0, 12) }] }, NOW + 3)
    const archived = createStoryEntry(testDb.db, { ...base, kind: 'fact', predicateKey: 'custom:fact', valueText: '旧约', payload: {}, statement: '已作废的旧约', scopeFromChapterId: c1, evidence: [{ chapterId: c1, quoteText: q1.slice(0, 8) }] }, NOW + 4)
    setStoryEntryStatus(testDb.db, archived.id, archived.version, 'void', NOW + 5)
    const timeline = createTimelineEvent(testDb.db, { workId, title: '钟楼夜变', timeLabel: '入夜', description: '事件描述', chapterIds: [c1], timeKind: 'ordered', chapterRoles: [{ chapterId: c1, narrativeRole: 'present' }] }, NOW + 6)
    const thread = createPlotThread(testDb.db, { workId, name: '钟楼之谜', type: 'foreshadowing', status: 'planted', notes: '备注', chapterIds: [c1] }, NOW + 7)
    saveStoryCommitment(testDb.db, { threadId: thread.id, trackingState: 'tracking', expectedFromChapterId: null, expectedToChapterId: c2, lastProgressChapterId: null, resolvedChapterId: null, reason: '作者预期' }, NOW + 8)
    addStoryCommitmentEvidence(testDb.db, { threadId: thread.id, chapterId: c1, quoteText: q1.slice(0, 10), kind: 'progress' }, NOW + 9)
    saveStorySummary(testDb.db, { workId, targetKind: 'chapter', targetId: c1, content: '第一章的已确认摘要。' }, NOW + 10)
    const profile = saveStoryVoiceProfile(testDb.db, { id: null, workId, scope: 'narrative', entityId: null, name: '叙述口吻', pov: '第三人称', tense: '过去时', styleNotes: '克制', forbiddenPhrases: ['众所周知'] }, NOW + 11)
    addStoryVoiceSample(testDb.db, { profileId: profile.id, chapterId: c1, quoteText: q1.slice(0, 12), note: '开头' }, NOW + 12)
    runLocalStoryAudit(testDb.db, workId, [c2], NOW + 13)

    const exported = buildWorkPackageForExport(testDb.db, workId, NOW + 14, '1.1.0')
    const parsed = parseWorkPackage(exported.data)
    expect(parsed.version).toBe(5)
    if (parsed.version !== 5) throw new Error('expected v5 package')
    expect(parsed.payload.storyEntries.map((entry) => entry.status).sort()).toEqual(['confirmed', 'locked', 'void'])
    expect(parsed.payload.storyEntries.flatMap((entry) => entry.evidence)).toHaveLength(3)
    expect(parsed.payload.timelineEvents[0]).toMatchObject({ key: timeline.id, timeKind: 'ordered' })
    expect(parsed.payload.storySummaries).toHaveLength(1)
    expect(parsed.payload.storyVoiceProfiles[0]?.samples).toHaveLength(1)

    const fresh = createTestDatabase()
    try {
      const path = join(filesDir, 'v4.stardraft')
      writeFileSync(path, exported.data)
      const batch = await createWorkPackageBatchFromFile(path, NOW + 15)
      const imported = commitWorkPackageImport(fresh.db, batch.batchId, NOW + 16)
      expect(imported.id).not.toBe(workId)
      const freshTree = getWorkTree(fresh.db, imported.id)!
      const newC1 = freshTree.volumes[0]!.chapters[0]!.id
      const newC2 = freshTree.volumes[0]!.chapters[1]!.id
      const entries = listStoryEntries(fresh.db, imported.id, true)
      expect(entries).toHaveLength(3)
      expect(entries.find((entry) => entry.kind === 'state')).toMatchObject({ status: 'locked', origin: 'manual', statement: '林晚已死亡' })
      expect(entries.find((entry) => entry.status === 'void')).toMatchObject({ statement: '已作废的旧约' })
      expect(entries.find((entry) => entry.kind === 'state')?.subjectName).toBe('林晚')
      expect(entries.find((entry) => entry.kind === 'observation')?.evidence[0]).toMatchObject({ chapterId: newC2, evidenceCurrent: true })
      // AI review state is intentionally not part of the portable work package.
      expect(fresh.db.select().from(schema.storyRuns).all()).toHaveLength(0)
      expect(fresh.db.select().from(schema.storyProposals).all()).toHaveLength(0)
      expect(listStoryReports(fresh.db, imported.id)).toHaveLength(0)
      const report = runLocalStoryAudit(fresh.db, imported.id, [newC2], NOW + 17)
      expect(report.findings.some((finding) => finding.ruleId === 'life-status-acts/v1')).toBe(true)
      expect(listStoryReports(fresh.db, imported.id)).toHaveLength(1)

      const freshTimeline = (await import('../../src/main/services/settingLibrary')).listTimelineEvents(fresh.db, imported.id)
      expect(freshTimeline).toHaveLength(1)
      expect(freshTimeline[0]).toMatchObject({ title: '钟楼夜变', timeKind: 'ordered' })
      expect(freshTimeline[0]?.chapterRoles).toEqual([{ chapterId: newC1, narrativeRole: 'present' }])
      const commitments = listStoryCommitments(fresh.db, imported.id)
      expect(commitments).toHaveLength(1)
      expect(commitments[0]).toMatchObject({ name: '钟楼之谜', trackingState: 'tracking', expectedToChapterId: newC2, chapterCount: 1, reason: '作者预期' })
      expect(commitments[0]?.evidence[0]).toMatchObject({ kind: 'progress', chapterId: newC1, evidenceCurrent: true })
      const summaries = listStorySummaries(fresh.db, imported.id)
      expect(summaries).toHaveLength(1)
      expect(summaries[0]).toMatchObject({ content: '第一章的已确认摘要。', status: 'confirmed', stale: false, targetId: newC1 })
      const voices = listStoryVoiceProfiles(fresh.db, imported.id)
      expect(voices).toHaveLength(1)
      expect(voices[0]).toMatchObject({ name: '叙述口吻', pov: '第三人称', tense: '过去时', styleNotes: '克制', forbiddenPhrases: ['众所周知'] })
      expect(voices[0]?.samples[0]).toMatchObject({ chapterId: newC1, chapterTitle: '第一章 雪落无声', quoteText: q1.slice(0, 12), note: '开头' })
    } finally {
      fresh.close()
    }
  })

  it('still imports legacy v1, v2 and v3 packages with an empty Story Bible and intact old data', async () => {
    const doc = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: '旧正文' }] }] }
    const v1 = { title: '旧v1', genre: null, synopsis: '', targetWords: null, volumes: [{ title: '第一卷', chapters: [{ title: '旧章', content: doc }] }] }
    const v2 = { title: '旧v2', genre: null, synopsis: '', targetWords: null, workOutline: '旧大纲', volumes: [{ title: '第一卷', chapters: [{ key: 'ch1', title: '旧章', content: doc, status: 'draft', outline: '' }] }], plotThreads: [{ name: '旧线索', type: 'plot_thread', status: 'in_progress', notes: '', chapterKeys: ['ch1'] }] }
    const v3 = { ...v2, title: '旧v3', settingEntities: [{ key: 'e1', type: 'character', name: '旧人', aliases: [], tags: [], summary: '', details: '', chapterKeys: ['ch1'] }], characterRelationships: [], timelineEvents: [{ title: '旧事件', timeLabel: '过去', description: '', chapterKeys: ['ch1'] }] }
    for (const [version, payload, title] of [[1, v1, '旧v1'], [2, v2, '旧v2'], [3, v3, '旧v3']] as const) {
      const bytes = zipSync({
        'manifest.json': strToU8(JSON.stringify({ format: 'stardraft-work-package', version, exportedAt: NOW, appVersion: `0.${version}.0` })),
        'work.json': strToU8(JSON.stringify(payload)),
      })
      const workId = await importBytes(bytes, NOW + version)
      expect(getWorkTree(testDb.db, workId)?.work.title).toBe(title)
      expect(listStoryEntries(testDb.db, workId, true)).toHaveLength(0)
      expect(listStoryReports(testDb.db, workId)).toHaveLength(0)
    }
    const works = testDb.db.select().from(schema.works).all()
    expect(works).toHaveLength(3)
    expect(testDb.db.select().from(schema.settingEntities).all()).toHaveLength(1)
    expect(testDb.db.select().from(schema.timelineEvents).all()).toHaveLength(1)
    expect(testDb.db.select().from(schema.plotThreads).all()).toHaveLength(2)
  })
})
