import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import Database from 'better-sqlite3'
import { backupPaths, createBackup, listBackups } from '../../src/main/services/backups'
import * as schema from '../../src/main/db/schema'
import { createTestDatabase, type TestDatabase } from './helpers'
import { createWorkFromSample } from '../../src/main/services/sampleWork'
import { plainTextFromPm } from '@core/story-evidence'
import { addStoryCommitmentEvidence, createStoryEntry, getStoryOverview, listStoryEntries, listStoryEntryRevisions, listStoryReports, resolveStoryProposals, runLocalStoryAudit, saveStoryCommitment, setStoryEntryStatus, updateStoryEntry, updateStoryFindingStatus } from '../../src/main/services/story'
import { deleteWork } from '../../src/main/services/works'
import { permanentlyDeleteTrashItem, restoreTrashItem } from '../../src/main/services/trash'
import { createTimelineEvent, updateTimelineEvent } from '../../src/main/services/settingLibrary'
import { createPlotThread } from '../../src/main/services/plotThreads'
import { openStartupDatabase } from '../../src/main/services/startup'
import { deleteChapter } from '../../src/main/services/chapters'

let testDb: TestDatabase
const NOW = new Date(2026, 11, 21, 10).getTime()
beforeEach(() => { testDb = createTestDatabase() })
afterEach(() => { testDb.close() })

function seeded() {
  const tree = createWorkFromSample(testDb.db, NOW)
  const workId = tree.work.id
  const entityId = randomUUID()
  testDb.db.insert(schema.settingEntities).values({ id: entityId, workId, type: 'character', name: '林晚', summary: '', details: '', createdAt: NOW, updatedAt: NOW }).run()
  const [c1, c2] = tree.volumes[0]!.chapters
  const rows = testDb.db.select().from(schema.chapters).all()
  const text = (id: string) => plainTextFromPm(JSON.parse(rows.find((r) => r.id === id)!.contentJson))
  return { workId, entityId, c1: c1!.id, c2: c2!.id, q1: text(c1!.id), q2: text(c2!.id) }
}

describe('v1.1 Story Bible services', () => {
  it('stores manual confirmed facts with verified evidence, locks and archives versions', () => {
    const s = seeded()
    const entry = createStoryEntry(testDb.db, { workId: s.workId, kind: 'state', subjectEntityId: s.entityId, predicateKey: 'life_status', valueText: 'dead', payload: {}, statement: '林晚已死亡', scopeFromChapterId: s.c1, scopeToChapterId: null, storyTimeText: '', notes: '', evidence: [{ chapterId: s.c1, quoteText: s.q1.slice(0, 12) }] }, NOW)
    expect(entry).toMatchObject({ status: 'confirmed', version: 1, origin: 'manual' })
    expect(entry.evidence[0]?.evidenceCurrent).toBe(true)
    const locked = setStoryEntryStatus(testDb.db, entry.id, 1, 'lock', NOW + 1)
    expect(locked.status).toBe('locked')
    const voided = setStoryEntryStatus(testDb.db, entry.id, 2, 'void', NOW + 2)
    expect(voided.status).toBe('void')
    expect(getStoryOverview(testDb.db, s.workId).revision).toBeGreaterThanOrEqual(3)
  })

  it('rejects fabricated quotes without creating canonical data', () => {
    const s = seeded()
    expect(() => createStoryEntry(testDb.db, { workId: s.workId, kind: 'fact', subjectEntityId: s.entityId, predicateKey: 'custom:fact', valueText: '', payload: {}, statement: '伪造依据', scopeFromChapterId: s.c1, scopeToChapterId: null, storyTimeText: '', notes: '', evidence: [{ chapterId: s.c1, quoteText: '这部小说从未写过的话' }] }, NOW)).toThrow(/找不到/)
    expect(testDb.db.select().from(schema.storyEntries).all()).toHaveLength(0)
  })

  it('emits deterministic hard finding with both evidence sides, marks stale after canon changes, and records author handling', () => {
    const s = seeded()
    const death = createStoryEntry(testDb.db, { workId: s.workId, kind: 'state', subjectEntityId: s.entityId, predicateKey: 'life_status', valueText: 'dead', payload: {}, statement: '林晚已死亡', scopeFromChapterId: s.c1, scopeToChapterId: null, storyTimeText: '', notes: '', evidence: [{ chapterId: s.c1, quoteText: s.q1.slice(0, 10) }] }, NOW)
    createStoryEntry(testDb.db, { workId: s.workId, kind: 'observation', subjectEntityId: s.entityId, predicateKey: 'acts', valueText: 'present', payload: { exempt: false }, statement: '林晚在本章推门行动', scopeFromChapterId: s.c2, scopeToChapterId: null, storyTimeText: '', notes: '', evidence: [{ chapterId: s.c2, quoteText: s.q2.slice(0, 10) }] }, NOW + 1)
    const report = runLocalStoryAudit(testDb.db, s.workId, [s.c2], NOW + 2)
    expect(report.mode).toBe('local')
    expect(report.stale).toBe(false)
    const finding = report.findings.find((f) => f.ruleId === 'life-status-acts/v1')
    expect(finding).toMatchObject({ kind: 'deterministic', severity: 'hard', status: 'open' })
    expect(finding?.evidence[0]?.quoteText.length).toBeGreaterThan(0)
    expect(finding?.basis[0]?.statement).toBe('林晚已死亡')
    const handled = updateStoryFindingStatus(testDb.db, finding!.id, 'ignored', '后续章节会解释', NOW + 3)
    expect(handled.status).toBe('ignored')
    setStoryEntryStatus(testDb.db, death.id, death.version, 'lock', NOW + 4)
    expect(listStoryReports(testDb.db, s.workId)[0]!.stale).toBe(true)
  })

  it('accepts AI candidates only explicitly as confirmed, requires valid evidence, and rejects without canonical writes', () => {
    const s = seeded()
    testDb.db.insert(schema.storyRuns).values({ id: 'run-fixture', workId: s.workId, skill: 'canon-extractor', mode: 'ai', scopeJson: '{}', status: 'completed', stage: 'completed', processed: 1, total: 1, createdAt: NOW, updatedAt: NOW, finishedAt: NOW }).run()
    const ids: string[] = []
    for (const [i, quote] of [s.q1.slice(0, 10), s.q2.slice(0, 10)].entries()) {
      const id = randomUUID(); ids.push(id)
      testDb.db.insert(schema.storyProposals).values({ id, workId: s.workId, runId: 'run-fixture', kind: 'fact', operation: 'create', targetId: null, targetVersion: null, payloadJson: JSON.stringify({ subjectEntityId: s.entityId, predicateKey: 'custom:fact', valueText: '候选', payload: {}, statement: `候选事实${i}`, scopeFromChapterId: i === 0 ? s.c1 : s.c2, scopeToChapterId: null, storyTimeText: '', notes: '' }), evidenceJson: JSON.stringify([{ chapterId: i === 0 ? s.c1 : s.c2, quoteText: quote }]), rationale: '', status: 'pending', conflictJson: null, createdAt: NOW, updatedAt: NOW }).run()
    }
    expect(resolveStoryProposals(testDb.db, [ids[0]!], 'accept', NOW + 1)).toBe(1)
    expect(resolveStoryProposals(testDb.db, [ids[1]!], 'reject', NOW + 2)).toBe(1)
    const entries = testDb.db.select().from(schema.storyEntries).all()
    expect(entries).toHaveLength(1)
    expect(entries[0]).toMatchObject({ origin: 'ai_confirmed', status: 'confirmed' })
    expect(testDb.db.select().from(schema.storyProposals).all().map((p) => p.status).sort()).toEqual(['accepted','rejected'])
  })

  it('accepts summary conflict detection from real chapter source hash', async () => {
    const { saveStorySummary, listStorySummaries } = await import('../../src/main/services/story')
    const s = seeded()
    saveStorySummary(testDb.db, { workId: s.workId, targetKind: 'chapter', targetId: s.c1, content: '本章初稿摘要。' }, NOW)
    expect(listStorySummaries(testDb.db, s.workId)[0]).toMatchObject({ status: 'confirmed', stale: false })
    testDb.db.update(schema.chapters).set({ title: '修改后的标题', updatedAt: NOW + 10 }).where((await import('drizzle-orm')).eq(schema.chapters.id, s.c1)).run()
    expect(listStorySummaries(testDb.db, s.workId)[0]?.stale).toBe(true)
  })

  it('adds and removes voice samples only from an exact current-chapter quote', async () => {
    const { addStoryVoiceSample, listStoryVoiceProfiles, removeStoryVoiceSample, saveStoryVoiceProfile } = await import('../../src/main/services/story')
    const s = seeded()
    const profile = saveStoryVoiceProfile(testDb.db, { id: null, workId: s.workId, scope: 'narrative', entityId: null, name: '叙述口吻', pov: '第三人称', tense: '过去时', styleNotes: '克制', forbiddenPhrases: ['众所周知'] }, NOW)
    expect(profile).toMatchObject({ styleNotes: '克制', pov: '第三人称', tense: '过去时', forbiddenPhrases: ['众所周知'] })
    const withSample = addStoryVoiceSample(testDb.db, { profileId: profile.id, chapterId: s.c1, quoteText: s.q1.slice(0, 12), note: '开头节奏' }, NOW + 1)
    expect(withSample.samples).toHaveLength(1)
    expect(withSample.samples[0]).toMatchObject({ chapterId: s.c1, chapterTitle: '第一章 雪落无声' })
    expect(() => addStoryVoiceSample(testDb.db, { profileId: profile.id, chapterId: s.c1, quoteText: '不在原文的伪造句子', note: '' }, NOW + 2)).toThrow(/找不到/)
    expect(listStoryVoiceProfiles(testDb.db, s.workId)[0]?.samples).toHaveLength(1)
    removeStoryVoiceSample(testDb.db, withSample.samples[0]!.id)
    expect(listStoryVoiceProfiles(testDb.db, s.workId)[0]?.samples).toHaveLength(0)
  })

  it('keeps Story Bible data through work trash/restore and cascades on permanent delete', () => {
    const s = seeded()
    createStoryEntry(testDb.db, { workId: s.workId, kind: 'fact', subjectEntityId: s.entityId, predicateKey: 'custom:fact', valueText: '旧约', payload: {}, statement: '林晚与钟楼有旧约', scopeFromChapterId: s.c1, scopeToChapterId: null, storyTimeText: '', notes: '', evidence: [{ chapterId: s.c1, quoteText: s.q1.slice(0, 10) }] }, NOW)
    deleteWork(testDb.db, s.workId, NOW + 1)
    expect(testDb.db.select().from(schema.storyEntries).where(eq(schema.storyEntries.workId, s.workId)).all()).toHaveLength(1)
    expect(testDb.db.select().from(schema.storyEntryEvidence).all()).toHaveLength(1)
    restoreTrashItem(testDb.db, 'work', s.workId, NOW + 2)
    expect(testDb.db.select().from(schema.storyEntries).all()).toHaveLength(1)
    deleteWork(testDb.db, s.workId, NOW + 3)
    permanentlyDeleteTrashItem(testDb.db, 'work', s.workId)
    expect(testDb.db.select().from(schema.storyEntries).all()).toHaveLength(0)
    expect(testDb.db.select().from(schema.storyEntryEvidence).all()).toHaveLength(0)
    expect(testDb.db.select().from(schema.storyWorkRevisions).all()).toHaveLength(0)
  })

  it('includes confirmed Story Bible data in a verifiable SQLite backup readable independently', async () => {
    const s = seeded()
    createStoryEntry(testDb.db, { workId: s.workId, kind: 'fact', subjectEntityId: s.entityId, predicateKey: 'custom:fact', valueText: '备份', payload: {}, statement: '被备份的故事记忆', scopeFromChapterId: s.c1, scopeToChapterId: null, storyTimeText: '', notes: '', evidence: [{ chapterId: s.c1, quoteText: s.q1.slice(0, 10) }] }, NOW)
    const backupsDir = mkdtempSync(join(tmpdir(), 'stardraft-v11-backup-'))
    try {
      const summary = await createBackup(testDb.handle, backupsDir, 'manual', NOW + 1, '1.1.0', 7)
      expect(summary).toMatchObject({ kind: 'manual', available: true })
      const created = (await listBackups(backupsDir)).find((item) => item.id === summary.id)
      expect(created?.available).toBe(true)
      const backupFile = backupPaths(backupsDir, summary.id).filePath
      const check = new Database(backupFile, { readonly: true, fileMustExist: true })
      try {
        const row = check.prepare('SELECT statement FROM story_entries WHERE work_id = ?').get(s.workId) as { statement: string } | undefined
        expect(row?.statement).toBe('被备份的故事记忆')
        expect((check.prepare('SELECT count(*) AS n FROM story_entry_evidence').get() as { n: number }).n).toBe(1)
      } finally { check.close() }
    } finally { rmSync(backupsDir, { recursive: true, force: true }) }
  })

  it('records every author status change as a revision and validates scope boundaries and edits', () => {
    const s = seeded()
    const input = { workId: s.workId, kind: 'state' as const, subjectEntityId: s.entityId, predicateKey: 'life_status', valueText: 'dead', payload: {}, statement: '林晚已死亡', scopeFromChapterId: s.c1, scopeToChapterId: null, storyTimeText: '', notes: '', evidence: [{ chapterId: s.c1, quoteText: s.q1.slice(0, 10) }] }
    const entry = createStoryEntry(testDb.db, input, NOW)
    const locked = setStoryEntryStatus(testDb.db, entry.id, 1, 'lock', NOW + 1)
    expect(() => updateStoryEntry(testDb.db, entry.id, locked.version, { ...input, statement: '试图直接改锁定项' }, NOW + 2)).toThrow(/锁定/)
    const unlocked = setStoryEntryStatus(testDb.db, entry.id, locked.version, 'unlock', NOW + 3)
    const edited = updateStoryEntry(testDb.db, entry.id, unlocked.version, { ...input, statement: '林晚已确认死亡（修订）' }, NOW + 4)
    expect(edited).toMatchObject({ version: 4, statement: '林晚已确认死亡（修订）', status: 'confirmed' })
    const voided = setStoryEntryStatus(testDb.db, entry.id, edited.version, 'void', NOW + 5)
    const restored = setStoryEntryStatus(testDb.db, entry.id, voided.version, 'restore', NOW + 6)
    expect(restored.version).toBe(6)
    const revisions = listStoryEntryRevisions(testDb.db, entry.id)
    expect(revisions.map((revision) => revision.version)).toEqual([6, 5, 4, 3, 2, 1])
    expect(revisions.find((revision) => revision.version === 4)?.changedFields.statement).toEqual({ from: '林晚已死亡', to: '林晚已确认死亡（修订）' })
    expect(revisions.find((revision) => revision.version === 2)?.changedFields).toHaveProperty('status')
    expect(() => createStoryEntry(testDb.db, { ...input, scopeFromChapterId: s.c2, scopeToChapterId: s.c1 }, NOW + 7)).toThrow(/起始章必须早于/)
    expect(() => createStoryEntry(testDb.db, { ...input, scopeFromChapterId: 'missing-chapter' }, NOW + 8)).toThrow(/生效范围/)
  })

  it('detects explicit ordered timeline vs narrative-role contradictions and does not flag flashback or relative events', () => {
    const s = seeded()
    const earlier = createTimelineEvent(testDb.db, { workId: s.workId, title: '先发生', timeLabel: '第一夜', description: '', chapterIds: [s.c2], timeKind: 'ordered', chapterRoles: [{ chapterId: s.c2, narrativeRole: 'present' }] }, NOW + 10)
    const later = createTimelineEvent(testDb.db, { workId: s.workId, title: '后发生', timeLabel: '第二夜', description: '', chapterIds: [s.c1], timeKind: 'ordered', chapterRoles: [{ chapterId: s.c1, narrativeRole: 'present' }] }, NOW + 11)
    const report = runLocalStoryAudit(testDb.db, s.workId, [s.c2], NOW + 12, 'continuity-auditor')
    const finding = report.findings.find((item) => item.ruleId === 'timeline-order/v1')
    expect(finding).toMatchObject({ kind: 'deterministic', severity: 'hard' })
    expect(finding?.basis.some((basis) => basis.timelineEventId === earlier.id)).toBe(true)
    expect(finding?.basis.some((basis) => basis.timelineEventId === later.id)).toBe(true)
    expect(finding?.evidence.length).toBeGreaterThanOrEqual(2)
    expect(finding?.evidence.every((evidence) => evidence.available)).toBe(true)
    const threadReport = runLocalStoryAudit(testDb.db, s.workId, [s.c2], NOW + 13, 'thread-auditor')
    expect(threadReport.findings.some((item) => item.ruleId === 'timeline-order/v1')).toBe(false)

    updateTimelineEvent(testDb.db, { eventId: later.id, title: later.title, timeLabel: later.timeLabel, description: later.description, chapterIds: [s.c1], timeKind: 'ordered', chapterRoles: [{ chapterId: s.c1, narrativeRole: 'flashback' }] }, NOW + 14)
    const relaxed = runLocalStoryAudit(testDb.db, s.workId, [s.c2], NOW + 15, 'continuity-auditor')
    expect(relaxed.findings.some((item) => item.ruleId === 'timeline-order/v1')).toBe(false)

    updateTimelineEvent(testDb.db, { eventId: later.id, title: later.title, timeLabel: later.timeLabel, description: later.description, chapterIds: [s.c1], timeKind: 'relative', chapterRoles: [{ chapterId: s.c1, narrativeRole: 'present' }] }, NOW + 16)
    const relative = runLocalStoryAudit(testDb.db, s.workId, [s.c2], NOW + 17, 'continuity-auditor')
    expect(relative.findings.some((item) => item.ruleId === 'timeline-order/v1')).toBe(false)
  })

  it('runs overdue / missing-resolved-evidence thread rules and syncs author state only through explicit actions', () => {
    const s = seeded()
    const thread = createPlotThread(testDb.db, { workId: s.workId, name: '林晚的旧约', type: 'foreshadowing', status: 'planted', notes: '', chapterIds: [s.c1] }, NOW + 20)
    const saved = saveStoryCommitment(testDb.db, { threadId: thread.id, trackingState: 'tracking', expectedFromChapterId: null, expectedToChapterId: s.c1, lastProgressChapterId: null, resolvedChapterId: null, reason: '' }, NOW + 21)
    expect(saved).toMatchObject({ trackingState: 'tracking', chapterCount: 1, hasExtension: true })
    const overdue = runLocalStoryAudit(testDb.db, s.workId, [s.c2], NOW + 22, 'thread-auditor')
    expect(overdue.findings.map((item) => item.ruleId)).toContain('thread-overdue/v1')
    const overdueFinding = overdue.findings.find((item) => item.ruleId === 'thread-overdue/v1')!
    expect(overdueFinding.evidence.length).toBeGreaterThan(0)
    expect(overdueFinding.basis[0]).toMatchObject({ threadId: thread.id })
    const continuity = runLocalStoryAudit(testDb.db, s.workId, [s.c2], NOW + 23, 'continuity-auditor')
    expect(continuity.findings.some((item) => item.ruleId === 'thread-overdue/v1')).toBe(false)

    const unresolved = saveStoryCommitment(testDb.db, { threadId: thread.id, trackingState: 'resolved', expectedFromChapterId: null, expectedToChapterId: null, lastProgressChapterId: null, resolvedChapterId: s.c1, reason: '本卷回收' }, NOW + 24)
    expect(unresolved).toMatchObject({ trackingState: 'resolved', legacyStatus: 'paid_off' })
    expect(unresolved.evidence).toHaveLength(0)
    const missingEvidence = runLocalStoryAudit(testDb.db, s.workId, [s.c2], NOW + 25, 'thread-auditor')
    expect(missingEvidence.findings.map((item) => item.ruleId)).toEqual(['thread-resolved-no-evidence/v1'])
    expect(missingEvidence.findings[0]?.severity).toBe('risk')

    const withEvidence = addStoryCommitmentEvidence(testDb.db, { threadId: thread.id, chapterId: s.c2, quoteText: s.q2.slice(0, 10), kind: 'resolved' }, NOW + 26)
    expect(withEvidence.evidence[0]).toMatchObject({ kind: 'resolved', chapterId: s.c2, evidenceCurrent: true })
    const resolved = runLocalStoryAudit(testDb.db, s.workId, [s.c2], NOW + 27, 'thread-auditor')
    expect(resolved.findings).toHaveLength(0)

    saveStoryCommitment(testDb.db, { threadId: thread.id, trackingState: 'tracking', expectedFromChapterId: null, expectedToChapterId: s.c2, lastProgressChapterId: s.c1, resolvedChapterId: null, reason: '' }, NOW + 28)
    const dueSoon = runLocalStoryAudit(testDb.db, s.workId, [s.c2], NOW + 29, 'thread-auditor')
    expect(dueSoon.findings.some((item) => item.ruleId === 'thread-due-soon/v1' && item.severity === 'suggestion')).toBe(true)

    saveStoryCommitment(testDb.db, { threadId: thread.id, trackingState: 'tracking', expectedFromChapterId: null, expectedToChapterId: null, lastProgressChapterId: null, resolvedChapterId: null, reason: '' }, NOW + 30)
    const noWindow = runLocalStoryAudit(testDb.db, s.workId, [s.c2], NOW + 31, 'thread-auditor')
    expect(noWindow.findings).toHaveLength(0)
    saveStoryCommitment(testDb.db, { threadId: thread.id, trackingState: 'abandoned', expectedFromChapterId: null, expectedToChapterId: s.c1, lastProgressChapterId: null, resolvedChapterId: null, reason: '作者放弃' }, NOW + 32)
    const abandoned = runLocalStoryAudit(testDb.db, s.workId, [s.c2], NOW + 33, 'thread-auditor')
    expect(abandoned.findings).toHaveLength(0)
  })

  it('keeps story rules silent after chapter soft-delete and restores the evidence after chapter recovery', () => {
    const s = seeded()
    createStoryEntry(testDb.db, { workId: s.workId, kind: 'state', subjectEntityId: s.entityId, predicateKey: 'life_status', valueText: 'dead', payload: {}, statement: '林晚已死亡', scopeFromChapterId: s.c1, scopeToChapterId: null, storyTimeText: '', notes: '', evidence: [{ chapterId: s.c1, quoteText: s.q1.slice(0, 10) }] }, NOW)
    createStoryEntry(testDb.db, { workId: s.workId, kind: 'observation', subjectEntityId: s.entityId, predicateKey: 'acts', valueText: 'present', payload: { exempt: false }, statement: '林晚在本章推门行动', scopeFromChapterId: s.c2, scopeToChapterId: null, storyTimeText: '', notes: '', evidence: [{ chapterId: s.c2, quoteText: s.q2.slice(0, 10) }] }, NOW + 1)
    deleteChapter(testDb.db, s.c1, NOW + 2)
    expect(listStoryEntries(testDb.db, s.workId).find((entry) => entry.kind === 'state')?.evidence[0]?.evidenceCurrent).toBe(false)
    expect(runLocalStoryAudit(testDb.db, s.workId, [s.c2], NOW + 3).findings.filter((item) => item.ruleId === 'life-status-acts/v1')).toEqual([])
    restoreTrashItem(testDb.db, 'chapter', s.c1, NOW + 4)
    expect(runLocalStoryAudit(testDb.db, s.workId, [s.c2], NOW + 5).findings.some((item) => item.ruleId === 'life-status-acts/v1')).toBe(true)
  })

  it('restores a real SQLite backup into a fresh data directory and survives a restart roundtrip', async () => {
    const s = seeded()
    createStoryEntry(testDb.db, { workId: s.workId, kind: 'fact', subjectEntityId: s.entityId, predicateKey: 'custom:fact', valueText: '约', payload: {}, statement: '备份恢复后的旧约', scopeFromChapterId: s.c1, scopeToChapterId: null, storyTimeText: '', notes: '', evidence: [{ chapterId: s.c1, quoteText: s.q1.slice(0, 10) }] }, NOW)
    const backupDir = mkdtempSync(join(tmpdir(), 'stardraft-v11-backup-src-'))
    const freshDir = mkdtempSync(join(tmpdir(), 'stardraft-v11-restore-'))
    try {
      const summary = await createBackup(testDb.handle, backupDir, 'manual', NOW + 1, '1.1.0', 7)
      const backupFile = backupPaths(backupDir, summary.id).filePath
      copyFileSync(backupFile, join(freshDir, 'library.db'))
      const first = await openStartupDatabase({ userDataDir: freshDir, migrationsFolder: resolve(process.cwd(), 'drizzle'), appVersion: '1.1.0', nowMs: NOW + 2 })
      expect(first.ok).toBe(true)
      if (!first.ok) return
      expect(first.handle.db.select().from(schema.storyEntries).all().map((row) => row.statement)).toEqual(['备份恢复后的旧约'])
      expect(first.handle.db.select().from(schema.storyEntryEvidence).all()).toHaveLength(1)
      first.handle.close()
      const second = await openStartupDatabase({ userDataDir: freshDir, migrationsFolder: resolve(process.cwd(), 'drizzle'), appVersion: '1.1.0', nowMs: NOW + 3 })
      expect(second.ok).toBe(true)
      if (second.ok) {
        expect(second.handle.db.select().from(schema.storyEntries).all()).toHaveLength(1)
        second.handle.close()
      }
    } finally {
      rmSync(backupDir, { recursive: true, force: true })
      rmSync(freshDir, { recursive: true, force: true })
    }
  })
})
