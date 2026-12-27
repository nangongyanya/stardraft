import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { randomUUID } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { IPC_CHANNELS } from '@shared/ipc'
import {
  chapterTitleSchema,
  dailyGoalSchema,
  pmDocSchema,
  typographySettingsSchema,
  workInputSchema,
} from '@shared/schemas'
import type {
  BootstrapData,
  ChapterContent,
  ImportCommitResult,
  ImportPickResult,
  ImportPreviewResult,
  ChapterMoveResult,
  SaveDraftResult,
  SnapshotDetail,
  SnapshotMeta,
  SnapshotRestoreResult,
  TodayStats,
  TrashItem,
  TrashRestoreResult,
  WorkSummary,
  WorkTree,
  WorkPackagePickResult,
} from '@shared/types'
import { dispatchInvoke, type InvokeDependencies } from '../../src/main/ipc/handlers'
import { failureFromError, ok, parseRequest } from '../../src/main/ipc/envelope'
import { AppError } from '../../src/main/errors'
import { createSplitPreviewBatch } from '../../src/main/services/imports'
import {
  buildWorkPackageForExport,
  createWorkPackageBatchFromFile,
} from '../../src/main/services/workPackages'
import { createTestDatabase, localTime, type TestDatabase } from './helpers'
import type { Result } from '@shared/types'

function unwrap<T>(result: Result<unknown>): T {
  expect(result.ok).toBe(true)
  if (!result.ok) throw new Error(`unexpected failure: ${result.error.message}`)
  return result.data as T
}

const validInput = workInputSchema.parse({
  title: '长夜行',
  genre: '玄幻',
  synopsis: '一段简介',
  targetWords: 100_000,
})
const validTypography = typographySettingsSchema.parse({
  fontFamily: 'system',
  fontSizePx: 18,
  lineHeight: 1.8,
  paragraphSpacingPx: 12,
  firstLineIndentChars: 2,
  pageWidthPx: 720,
})
const doc = pmDocSchema.parse({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text: '正文六字' }] }],
})

let testDb: TestDatabase
let now: number
let deps: InvokeDependencies

beforeEach(() => {
  testDb = createTestDatabase()
  now = localTime(2026, 11, 18, 12)
  deps = {
    db: testDb.db,
    now: () => now,
    getAppInfo: vi.fn(() => ({
      name: '星尘手稿',
      version: '0.2.0',
      dataDir: 'C:/data',
      backupsDir: 'C:/data/backups',
    })),
    applyTheme: vi.fn(),
    exportWithDialog: vi.fn(async () => ({ canceled: false as const, path: 'C:/draft.txt' })),
    exportFilesWithDialog: vi.fn(async () => ({
      canceled: false as const,
      directory: 'C:/out',
      written: [],
      failures: [],
    })),
    workPackageExportWithDialog: vi.fn(async () => ({ canceled: false as const, path: 'C:/draft.stardraft' })),
    revealLast: vi.fn(),
    openDataDir: vi.fn(async () => undefined),
    copyDataDirPath: vi.fn(async () => undefined),
    writeClipboard: vi.fn(),
    getStartupStatus: vi.fn(() => ({ dataDir: 'C:/data', backupsDir: 'C:/data/backups', failure: null })),
    getRecoveryNotice: vi.fn(() => null),
    pickTextImportFiles: vi.fn(async () => ({ canceled: true as const })),
    previewTextImport: vi.fn(async () => ({ batchId: 'batch', files: [] })),
    editTextImportPreview: vi.fn(() => ({ batchId: 'batch', files: [] })),
    pickWorkPackageFile: vi.fn(async () => ({ canceled: true as const })),
    createManualBackup: vi.fn(async () => ({
      id: 'stardraft-manual-1',
      kind: 'manual' as const,
      createdAt: now,
      size: 1,
      available: true,
    })),
    restoreBackup: vi.fn(async () => undefined),
    search: {
      query: vi.fn(async () => ({ phase: 'ready' as const, total: 0, hasMore: false, hits: [] })),
      rebuild: vi.fn(async () => ({ started: true })),
    },
    logError: vi.fn(),
  }
})

afterEach(() => {
  testDb.close()
})

describe('IPC dispatch: complete user flow', () => {
  it('routes every supported invoke channel through validation and services', async () => {
    const initial = unwrap<BootstrapData>(await dispatchInvoke(deps, IPC_CHANNELS.appBootstrap, undefined))
    expect(initial).toMatchObject({
      info: { name: '星尘手稿', version: '0.2.0' },
      settings: { theme: 'system', dailyGoal: null },
      works: [],
      today: { words: 0 },
    })
    expect(deps.applyTheme).toHaveBeenCalledWith('system')

    const created = unwrap<WorkTree>(await dispatchInvoke(deps, IPC_CHANNELS.worksCreate, validInput))
    const workId = created.work.id
    const volumeId = created.volumes[0]!.id
    const chapterId = created.activeChapterId!

    expect(unwrap<WorkSummary[]>(await dispatchInvoke(deps, IPC_CHANNELS.worksList, undefined))).toHaveLength(1)
    expect(unwrap<BootstrapData>(await dispatchInvoke(deps, IPC_CHANNELS.appBootstrap, undefined)).works).toHaveLength(1)

    const updatedWork = unwrap<WorkSummary>(
      await dispatchInvoke(deps, IPC_CHANNELS.worksUpdate, {
        workId,
        input: { ...validInput, title: '改名' },
      }),
    )
    expect(updatedWork.title).toBe('改名')

    const saved = unwrap<SaveDraftResult>(
      await dispatchInvoke(deps, IPC_CHANNELS.chaptersSaveDraft, {
        chapterId,
        title: '雪落',
        content: doc,
      }),
    )
    expect(saved.wordCount).toBe(4)
    expect(saved.today.words).toBe(4)

    const chapter = unwrap<ChapterContent>(
      await dispatchInvoke(deps, IPC_CHANNELS.chaptersGet, { chapterId }),
    )
    expect(chapter.title).toBe('雪落')

    const afterChapter = unwrap<WorkTree>(
      await dispatchInvoke(deps, IPC_CHANNELS.chaptersCreate, { volumeId }),
    )
    const secondChapterId = afterChapter.activeChapterId!
    expect(secondChapterId).not.toBe(chapterId)
    expect(unwrap<WorkTree>(await dispatchInvoke(deps, IPC_CHANNELS.chaptersRename, { chapterId: secondChapterId, title: '归人' })).volumes[0]?.chapters[1]?.title).toBe('归人')
    expect(
      unwrap<WorkTree>(
        await dispatchInvoke(deps, IPC_CHANNELS.chaptersReorder, {
          volumeId,
          orderedChapterIds: [secondChapterId, chapterId],
        }),
      ).volumes[0]?.chapters.map((item) => item.id),
    ).toEqual([secondChapterId, chapterId])
    unwrap<null>(await dispatchInvoke(deps, IPC_CHANNELS.workspaceMarkChapterOpened, { workId, chapterId }))
    const workspaceAfterOpen = unwrap<WorkTree>(
      await dispatchInvoke(deps, IPC_CHANNELS.workspaceGet, { workId }),
    )
    expect(workspaceAfterOpen.activeChapterId).toBe(chapterId)
    expect(workspaceAfterOpen.volumes[0]?.chapters).toHaveLength(2)

    unwrap<WorkTree>(await dispatchInvoke(deps, IPC_CHANNELS.chaptersDelete, { chapterId: secondChapterId }))

    const withSecondVolume = unwrap<WorkTree>(await dispatchInvoke(deps, IPC_CHANNELS.volumesCreate, { workId }))
    const secondVolumeId = withSecondVolume.volumes[1]!.id
    expect(
      unwrap<WorkTree>(await dispatchInvoke(deps, IPC_CHANNELS.volumesRename, { volumeId: secondVolumeId, title: '番外' })).volumes[1]?.title,
    ).toBe('番外')
    expect(
      unwrap<WorkTree>(
        await dispatchInvoke(deps, IPC_CHANNELS.volumesReorder, {
          workId,
          orderedVolumeIds: [secondVolumeId, volumeId],
        }),
      ).volumes.map((volume) => volume.id),
    ).toEqual([secondVolumeId, volumeId])
    expect(unwrap<WorkTree>(await dispatchInvoke(deps, IPC_CHANNELS.volumesDelete, { volumeId: secondVolumeId })).volumes).toHaveLength(1)

    const moved = unwrap<ChapterMoveResult>(
      await dispatchInvoke(deps, IPC_CHANNELS.chaptersMove, {
        chapterIds: [chapterId],
        targetVolumeId: volumeId,
        beforeChapterId: null,
      }),
    )
    expect(moved.movedCount).toBe(1)
    expect(moved.tree.volumes[0]?.chapters.map((chapter) => chapter.id)).toEqual([chapterId])

    expect(unwrap<TodayStats>(await dispatchInvoke(deps, IPC_CHANNELS.statsGetToday, undefined)).words).toBe(4)

    expect(unwrap<{ theme: string }>(await dispatchInvoke(deps, IPC_CHANNELS.settingsSetTheme, { theme: 'dark' })).theme).toBe('dark')
    expect(deps.applyTheme).toHaveBeenLastCalledWith('dark')
    expect(unwrap<BootstrapData>(await dispatchInvoke(deps, IPC_CHANNELS.appBootstrap, undefined)).settings.theme).toBe('dark')
    expect(unwrap<typeof validTypography>(await dispatchInvoke(deps, IPC_CHANNELS.settingsSetTypography, { typography: validTypography })).pageWidthPx).toBe(720)
    expect(unwrap<{ dailyGoal: number | null }>(await dispatchInvoke(deps, IPC_CHANNELS.settingsSetDailyGoal, { dailyGoal: 2_000 })).dailyGoal).toBe(2_000)

    unwrap<null>(await dispatchInvoke(deps, IPC_CHANNELS.appOpenDataDir, undefined))
    unwrap<null>(await dispatchInvoke(deps, IPC_CHANNELS.appCopyDataDirPath, undefined))
    expect(deps.openDataDir).toHaveBeenCalledTimes(1)
    expect(deps.copyDataDirPath).toHaveBeenCalledTimes(1)

    const exportResult = unwrap<{ canceled: boolean; path?: string }>(
      await dispatchInvoke(deps, IPC_CHANNELS.exportRun, {
        workId,
        format: 'txt',
        selectedChapterIds: [chapterId],
        includeVolumeTitles: true,
        titleFormat: 'original',
        includeWorkInfo: false,
      }),
    )
    expect(exportResult).toEqual({ canceled: false, path: 'C:/draft.txt' })
    expect(deps.exportWithDialog).toHaveBeenCalledWith({
      workId,
      format: 'txt',
      selectedChapterIds: [chapterId],
      includeVolumeTitles: true,
      titleFormat: 'original',
      includeWorkInfo: false,
    })
    unwrap<null>(await dispatchInvoke(deps, IPC_CHANNELS.exportRevealLast, undefined))
    expect(deps.revealLast).toHaveBeenCalledTimes(1)

    unwrap<null>(await dispatchInvoke(deps, IPC_CHANNELS.worksDelete, { workId }))
    expect(unwrap<WorkSummary[]>(await dispatchInvoke(deps, IPC_CHANNELS.worksList, undefined))).toEqual([])
    expect(unwrap<TodayStats>(await dispatchInvoke(deps, IPC_CHANNELS.statsGetToday, undefined)).words).toBe(0)
  })

  it('returns VALIDATION_FAILED with field errors and does not mutate data on bad payloads', async () => {
    const result = await dispatchInvoke(deps, IPC_CHANNELS.worksCreate, {
      title: ' ',
      genre: null,
      synopsis: '',
      targetWords: null,
    })
    expect(result).toMatchObject({ ok: false, error: { code: 'VALIDATION_FAILED' } })
    if (!result.ok) {
      expect(result.error.fieldErrors?.title).toBe('请输入书名')
      expect(result.error.message).not.toContain('Zod')
    }
    expect(unwrap<WorkSummary[]>(await dispatchInvoke(deps, IPC_CHANNELS.worksList, undefined))).toEqual([])

    const notFound = await dispatchInvoke(deps, IPC_CHANNELS.workspaceGet, {
      workId: '00000000-0000-4000-8000-000000000000',
    })
    expect(notFound).toMatchObject({ ok: false, error: { code: 'NOT_FOUND' } })

    const unknownChannel = await dispatchInvoke(deps, 'no:such-channel', undefined)
    expect(unknownChannel).toMatchObject({ ok: false, error: { code: 'VALIDATION_FAILED' } })
  })

  it('maps unexpected and persistence errors to safe envelopes and logs technical detail', async () => {
    const boom = new Error('secret stack detail')
    const failing = {
      ...deps,
      openDataDir: async () => {
        throw boom
      },
    }
    const result = await dispatchInvoke(failing, IPC_CHANNELS.appOpenDataDir, undefined)
    expect(result).toMatchObject({ ok: false, error: { code: 'INTERNAL_ERROR' } })
    if (!result.ok) expect(result.error.message).not.toContain('secret')
    expect(deps.logError).toHaveBeenCalledWith(boom, IPC_CHANNELS.appOpenDataDir)

    const persistence = new AppError('PERSISTENCE_FAILED', '无法写入作品数据，请检查磁盘空间或数据目录权限后重试。', { cause: boom })
    const { error } = failureFromError(persistence, 'test')
    expect(error.code).toBe('PERSISTENCE_FAILED')
    expect(error.message).toContain('无法写入作品数据')
  })
})

describe('IPC dispatch: v1.1 Story Bible channels', () => {
  const docOf = (text: string) => ({ type: 'doc' as const, content: [{ type: 'paragraph' as const, content: [{ type: 'text' as const, text }] }] })

  it('routes entries, revision history, audit findings, summaries, voice and commitments through validated channels', async () => {
    const created = unwrap<WorkTree>(await dispatchInvoke(deps, IPC_CHANNELS.worksCreate, validInput))
    const workId = created.work.id
    const volumeId = created.volumes[0]!.id
    const c1 = created.activeChapterId!
    unwrap<SaveDraftResult>(await dispatchInvoke(deps, IPC_CHANNELS.chaptersSaveDraft, { chapterId: c1, title: '第一章 钟楼', content: docOf('林晚在钟楼下已经确认死亡。') }))
    const tree2 = unwrap<WorkTree>(await dispatchInvoke(deps, IPC_CHANNELS.chaptersCreate, { volumeId }))
    const c2 = tree2.activeChapterId!
    unwrap<SaveDraftResult>(await dispatchInvoke(deps, IPC_CHANNELS.chaptersSaveDraft, { chapterId: c2, title: '第二章 推门', content: docOf('林晚推门而入，点亮了灯。') }))
    const entity = unwrap<{ id: string }>(await dispatchInvoke(deps, IPC_CHANNELS.settingLibraryCreateEntity, { workId, type: 'character', name: '林晚', aliases: [], tags: [], summary: '', details: '', chapterIds: [c1] }))
    const base = { workId, subjectEntityId: entity.id, storyTimeText: '', notes: '' }
    const q1 = '林晚在钟楼下已经确认死亡。'
    const q2 = '林晚推门而入，点亮了灯。'
    const death = unwrap<{ id: string; version: number }>(await dispatchInvoke(deps, IPC_CHANNELS.storyEntryCreate, { ...base, kind: 'state', predicateKey: 'life_status', valueText: 'dead', payload: {}, statement: '林晚已死亡', scopeFromChapterId: c1, scopeToChapterId: null, evidence: [{ chapterId: c1, quoteText: q1 }] }))
    unwrap<unknown>(await dispatchInvoke(deps, IPC_CHANNELS.storyEntryCreate, { ...base, kind: 'observation', predicateKey: 'acts', valueText: 'present', payload: { exempt: false }, statement: '林晚在本章行动', scopeFromChapterId: c2, scopeToChapterId: null, evidence: [{ chapterId: c2, quoteText: q2 }] }))
    const entries = unwrap<Array<{ id: string }>>(await dispatchInvoke(deps, IPC_CHANNELS.storyEntriesList, { workId }))
    expect(entries).toHaveLength(2)
    const locked = unwrap<{ status: string; version: number }>(await dispatchInvoke(deps, IPC_CHANNELS.storyEntryStatus, { id: death.id, expectedVersion: death.version, action: 'lock' }))
    expect(locked).toMatchObject({ status: 'locked', version: 2 })
    const revisions = unwrap<Array<{ version: number }>>(await dispatchInvoke(deps, IPC_CHANNELS.storyEntryRevisions, { entryId: death.id }))
    expect(revisions.map((revision) => revision.version)).toEqual([2, 1])
    expect((await dispatchInvoke(deps, IPC_CHANNELS.storyEntryUpdate, { id: death.id, expectedVersion: 2, input: { ...base, kind: 'state', predicateKey: 'life_status', valueText: 'dead', payload: {}, statement: '改锁定项', scopeFromChapterId: c1, scopeToChapterId: null, evidence: [] } }))).toMatchObject({ ok: false, error: { code: 'CONFLICT' } })
    expect((await dispatchInvoke(deps, IPC_CHANNELS.storyEntryCreate, { ...base, kind: 'fact', predicateKey: 'custom:fact', valueText: '', payload: {}, statement: '伪造引用', scopeFromChapterId: c1, scopeToChapterId: null, evidence: [{ chapterId: c1, quoteText: '没写过的话' }] }))).toMatchObject({ ok: false, error: { code: 'VALIDATION_FAILED' } })

    const report = unwrap<{ id: string; findings: Array<{ id: string; ruleId: string }> }>(await dispatchInvoke(deps, IPC_CHANNELS.storyAuditRun, { workId, chapterIds: [c2], skill: 'continuity-auditor' }))
    expect(report.findings.some((finding) => finding.ruleId === 'life-status-acts/v1')).toBe(true)
    const finding = report.findings.find((item) => item.ruleId === 'life-status-acts/v1')!
    const handled = unwrap<{ status: string }>(await dispatchInvoke(deps, IPC_CHANNELS.storyFindingStatus, { id: finding.id, status: 'ignored', note: '作者稍后处理' }))
    expect(handled.status).toBe('ignored')
    const reports = unwrap<Array<{ id: string }>>(await dispatchInvoke(deps, IPC_CHANNELS.storyReportsList, { workId }))
    expect(reports.length).toBeGreaterThanOrEqual(1)
    expect(unwrap<{ latestReportId: string | null }>(await dispatchInvoke(deps, IPC_CHANNELS.storyOverview, { workId })).latestReportId).toBe(report.id)

    const summary = unwrap<{ id: string; status: string }>(await dispatchInvoke(deps, IPC_CHANNELS.storySummarySave, { workId, targetKind: 'chapter', targetId: c1, content: '第一章确认林晚死亡。' }))
    expect(summary.status).toBe('confirmed')
    expect(unwrap<Array<{ targetId: string }>>(await dispatchInvoke(deps, IPC_CHANNELS.storySummariesList, { workId }))[0]?.targetId).toBe(c1)

    const profile = unwrap<{ id: string }>(await dispatchInvoke(deps, IPC_CHANNELS.storyVoiceSave, { id: null, workId, scope: 'narrative', entityId: null, name: '叙述文风', pov: '第三人称', tense: '过去时', styleNotes: '克制', forbiddenPhrases: ['众所周知'] }))
    const withSample = unwrap<{ samples: Array<{ id: string }> }>(await dispatchInvoke(deps, IPC_CHANNELS.storyVoiceSampleAdd, { profileId: profile.id, chapterId: c1, quoteText: q1, note: '开篇' }))
    expect(withSample.samples).toHaveLength(1)
    expect(unwrap<Array<{ id: string }>>(await dispatchInvoke(deps, IPC_CHANNELS.storyVoiceList, { workId }))).toHaveLength(1)
    unwrap<null>(await dispatchInvoke(deps, IPC_CHANNELS.storyVoiceSampleRemove, { id: withSample.samples[0]!.id }))

    const thread = unwrap<{ id: string }>(await dispatchInvoke(deps, IPC_CHANNELS.plotThreadsCreate, { workId, name: '钟楼旧约', type: 'foreshadowing', status: 'planted', notes: '', chapterIds: [c1] }))
    const saved = unwrap<{ trackingState: string; expectedToChapterId: string | null; evidence: Array<{ id: string }> }>(await dispatchInvoke(deps, IPC_CHANNELS.storyCommitmentSave, { threadId: thread.id, trackingState: 'tracking', expectedFromChapterId: null, expectedToChapterId: c2, lastProgressChapterId: null, resolvedChapterId: null, reason: '作者设定期限' }))
    expect(saved).toMatchObject({ trackingState: 'tracking', expectedToChapterId: c2 })
    const withEvidence = unwrap<{ evidence: Array<{ id: string; kind: string; evidenceCurrent: boolean }> }>(await dispatchInvoke(deps, IPC_CHANNELS.storyCommitmentEvidenceAdd, { threadId: thread.id, chapterId: c1, quoteText: q1, kind: 'progress' }))
    expect(withEvidence.evidence[0]).toMatchObject({ kind: 'progress', evidenceCurrent: true })
    expect(unwrap<Array<{ threadId: string }>>(await dispatchInvoke(deps, IPC_CHANNELS.storyCommitmentsList, { workId }))[0]?.threadId).toBe(thread.id)
    unwrap<null>(await dispatchInvoke(deps, IPC_CHANNELS.storyCommitmentEvidenceRemove, { id: withEvidence.evidence[0]!.id }))

    const timeline = unwrap<{ id: string }>(await dispatchInvoke(deps, IPC_CHANNELS.settingLibraryCreateTimelineEvent, { workId, title: '钟楼夜变', timeLabel: '入夜', description: '', chapterIds: [c1], timeKind: 'ordered', chapterRoles: [{ chapterId: c1, narrativeRole: 'flashback' }] }))
    const timelineList = unwrap<Array<{ id: string; timeKind: string; chapterRoles: Array<{ narrativeRole: string }> }>>(await dispatchInvoke(deps, IPC_CHANNELS.settingLibraryListTimeline, { workId }))
    expect(timelineList.find((event) => event.id === timeline.id)).toMatchObject({ timeKind: 'ordered', chapterRoles: [{ narrativeRole: 'flashback' }] })
    const updatedTimeline = unwrap<{ timeKind: string }>(await dispatchInvoke(deps, IPC_CHANNELS.settingLibraryUpdateTimelineEvent, { eventId: timeline.id, title: '钟楼夜变', timeLabel: '入夜', description: '', chapterIds: [c1], timeKind: 'relative', chapterRoles: [{ chapterId: c1, narrativeRole: 'present' }] }))
    expect(updatedTimeline.timeKind).toBe('relative')
    expect((await dispatchInvoke(deps, IPC_CHANNELS.storyRunPrepare, { workId, skill: 'canon-extractor', chapterIds: [c1], useAi: true }))).toMatchObject({ ok: false, error: { code: 'AI_NOT_CONFIGURED' } })
  })
})

describe('envelope helpers', () => {
  it('wraps successful data and converts Zod failures into field errors', () => {
    expect(ok(42)).toEqual({ ok: true, data: 42 })
    expect(() => parseRequest(workInputSchema, { title: '', genre: null, synopsis: '', targetWords: null })).toThrowError(
      /请求参数不合法/,
    )
    try {
      parseRequest(workInputSchema, { title: '', genre: null, synopsis: '', targetWords: null })
    } catch (error) {
      expect(error).toBeInstanceOf(AppError)
      if (error instanceof AppError) expect(error.fieldErrors?.title).toBe('请输入书名')
    }
    expect(parseRequest(workInputSchema, validInput).title).toBe('长夜行')
    expect(chapterTitleSchema.parse(' 标题 ')).toBe('标题')
    expect(dailyGoalSchema.parse(null)).toBeNull()
  })

  it('returns a generic message for unknown errors', () => {
    expect(failureFromError(new Error('boom'), 'x')).toEqual({
      ok: false,
      error: { code: 'INTERNAL_ERROR', message: '发生了内部错误，请重试。详细信息已写入本地日志。' },
    })
  })
})

describe('IPC dispatch: v0.2 safety and transfer channels', () => {
  it('routes snapshots, trash, backups, imports, work packages, and startup status', async () => {
    const created = unwrap<WorkTree>(await dispatchInvoke(deps, IPC_CHANNELS.worksCreate, validInput))
    const workId = created.work.id
    const volumeId = created.volumes[0]!.id
    const chapterId = created.activeChapterId!

    const saved = unwrap<SaveDraftResult>(
      await dispatchInvoke(deps, IPC_CHANNELS.chaptersSaveDraft, {
        chapterId,
        title: '新章节',
        content: doc,
      }),
    )
    expect(saved.autoSnapshot.created).toBe(true)
    const snapshots = unwrap<SnapshotMeta[]>(
      await dispatchInvoke(deps, IPC_CHANNELS.snapshotsList, { chapterId }),
    )
    expect(snapshots).toHaveLength(1)
    const manual = unwrap<SnapshotMeta>(
      await dispatchInvoke(deps, IPC_CHANNELS.snapshotsCreateManual, { chapterId, note: '重要版本' }),
    )
    const detail = unwrap<SnapshotDetail>(
      await dispatchInvoke(deps, IPC_CHANNELS.snapshotsGet, { snapshotId: manual.id }),
    )
    expect(detail.content).toEqual(doc)
    expect(detail.note).toBe('重要版本')
    const restored = unwrap<SnapshotRestoreResult>(
      await dispatchInvoke(deps, IPC_CHANNELS.snapshotsRestore, { snapshotId: manual.id }),
    )
    expect(restored.chapter.id).toBe(chapterId)
    expect(restored.today.words).toBe(4)

    unwrap<WorkTree>(await dispatchInvoke(deps, IPC_CHANNELS.chaptersDelete, { chapterId }))
    const trash = unwrap<TrashItem[]>(await dispatchInvoke(deps, IPC_CHANNELS.trashList, undefined))
    expect(trash.some((item) => item.itemId === chapterId)).toBe(true)
    const trashRestored = unwrap<TrashRestoreResult>(
      await dispatchInvoke(deps, IPC_CHANNELS.trashRestore, { itemType: 'chapter', itemId: chapterId }),
    )
    expect(trashRestored.itemType).toBe('chapter')
    unwrap<WorkTree>(await dispatchInvoke(deps, IPC_CHANNELS.chaptersDelete, { chapterId }))
    unwrap<null>(
      await dispatchInvoke(deps, IPC_CHANNELS.trashDeleteForever, {
        itemType: 'chapter',
        itemId: chapterId,
      }),
    )
    expect(unwrap<TrashItem[]>(await dispatchInvoke(deps, IPC_CHANNELS.trashList, undefined))).toEqual([])

    const second = unwrap<WorkTree>(
      await dispatchInvoke(deps, IPC_CHANNELS.worksCreate, { ...validInput, title: '第二部' }),
    )
    unwrap<null>(await dispatchInvoke(deps, IPC_CHANNELS.worksDelete, { workId: second.work.id }))
    unwrap<null>(await dispatchInvoke(deps, IPC_CHANNELS.trashEmpty, undefined))
    expect(unwrap<TrashItem[]>(await dispatchInvoke(deps, IPC_CHANNELS.trashList, undefined))).toEqual([])

    const info = deps.getAppInfo()
    deps.getAppInfo = vi.fn(() => ({ ...info, backupsDir: testDb.dir }))
    expect(unwrap<unknown[]>(await dispatchInvoke(deps, IPC_CHANNELS.backupsList, undefined))).toEqual([])
    const backup = unwrap<{ id: string; kind: string; createdAt: number; size: number; available: boolean }>(
      await dispatchInvoke(deps, IPC_CHANNELS.backupsCreateManual, undefined),
    )
    expect(backup.kind).toBe('manual')
    unwrap<null>(
      await dispatchInvoke(deps, IPC_CHANNELS.backupsRestore, { backupId: backup.id }),
    )
    expect(deps.restoreBackup).toHaveBeenCalledWith(backup.id)

    const textPath = join(testDb.dir, '导入.txt')
    writeFileSync(textPath, '导入正文', 'utf8')
    deps.pickTextImportFiles = vi.fn(async () => ({
      canceled: false as const,
      paths: [textPath],
    }))
    deps.previewTextImport = vi.fn(async () =>
      createSplitPreviewBatch(
        testDb.db,
        [textPath],
        { heading: null, separator: null },
        volumeId,
        now,
      ),
    )
    const picked = unwrap<ImportPickResult>(await dispatchInvoke(deps, IPC_CHANNELS.importsPick, undefined))
    expect(picked.canceled).toBe(false)
    if (picked.canceled) throw new Error('expected a text batch')
    const preview = unwrap<ImportPreviewResult>(
      await dispatchInvoke(deps, IPC_CHANNELS.importsPreview, {
        paths: picked.paths,
        rules: { heading: null, separator: null },
        volumeId,
      }),
    )
    expect(preview.files).toHaveLength(1)
    const candidateId = preview.files[0]!.candidates[0]!.candidateId
    const committed = unwrap<ImportCommitResult>(
      await dispatchInvoke(deps, IPC_CHANNELS.importsCommit, {
        batchId: preview.batchId,
        volumeId,
        items: [{ candidateId, title: '' }],
        conflict: 'append',
      }),
    )
    expect(committed.importedChapterIds).toHaveLength(1)
    unwrap<null>(
      await dispatchInvoke(deps, IPC_CHANNELS.importsCancel, { batchId: randomUUID() }),
    )

    const packageData = buildWorkPackageForExport(testDb.db, workId, now, '0.2.0')
    const packagePath = join(testDb.dir, '作品包.stardraft')
    writeFileSync(packagePath, packageData.data)
    const packageBatch = await createWorkPackageBatchFromFile(packagePath, now)
    deps.pickWorkPackageFile = vi.fn(async () => ({
      canceled: false as const,
      batchId: packageBatch.batchId,
      preview: packageBatch.preview,
    }))
    const packagePicked = unwrap<WorkPackagePickResult>(
      await dispatchInvoke(deps, IPC_CHANNELS.workPackagesPick, undefined),
    )
    expect(packagePicked.canceled).toBe(false)
    if (packagePicked.canceled) throw new Error('expected a work package')
    const importedWork = unwrap<WorkSummary>(
      await dispatchInvoke(deps, IPC_CHANNELS.workPackagesCommit, { batchId: packagePicked.batchId }),
    )
    expect(importedWork.title).toBe('长夜行')
    const exported = unwrap<{ canceled: boolean; path?: string }>(
      await dispatchInvoke(deps, IPC_CHANNELS.workPackagesExport, { workId }),
    )
    expect(exported).toEqual({ canceled: false, path: 'C:/draft.stardraft' })
    expect(deps.workPackageExportWithDialog).toHaveBeenCalledWith(workId, 'package')
    const exportedReadable = unwrap<{ canceled: boolean; path?: string }>(
      await dispatchInvoke(deps, IPC_CHANNELS.workPackagesExport, { workId, format: 'readable' }),
    )
    expect(exportedReadable).toEqual({ canceled: false, path: 'C:/draft.stardraft' })
    expect(deps.workPackageExportWithDialog).toHaveBeenCalledWith(workId, 'readable')
    unwrap<null>(
      await dispatchInvoke(deps, IPC_CHANNELS.workPackagesCancel, { batchId: randomUUID() }),
    )

    const startup = unwrap<{ dataDir: string; backupsDir: string }>(
      await dispatchInvoke(deps, IPC_CHANNELS.appStartupStatus, undefined),
    )
    expect(startup.dataDir).toBe('C:/data')
  })
})

describe('IPC dispatch: v0.3 search and planning channels', () => {
  it('routes outlines, statuses, plot threads and search through validation and services', async () => {
    const created = unwrap<WorkTree>(await dispatchInvoke(deps, IPC_CHANNELS.worksCreate, validInput))
    const workId = created.work.id
    const volumeId = created.volumes[0]!.id
    const chapterId = created.activeChapterId!

    const workTree = unwrap<WorkTree>(
      await dispatchInvoke(deps, IPC_CHANNELS.outlinesSaveWork, { workId, text: '作品大纲' }),
    )
    expect(workTree.workOutline).toBe('作品大纲')
    const chapterTree = unwrap<WorkTree>(
      await dispatchInvoke(deps, IPC_CHANNELS.outlinesSaveChapter, { chapterId, text: '章节大纲' }),
    )
    expect(chapterTree.volumes[0]!.chapters[0]!.outline).toBe('章节大纲')
    const statusTree = unwrap<WorkTree>(
      await dispatchInvoke(deps, IPC_CHANNELS.chaptersSetStatus, { chapterId, status: 'completed' }),
    )
    expect(statusTree.volumes[0]!.chapters[0]!.status).toBe('completed')
    const invalidStatus = await dispatchInvoke(deps, IPC_CHANNELS.chaptersSetStatus, {
      chapterId,
      status: 'unknown',
    })
    expect(invalidStatus).toMatchObject({ ok: false, error: { code: 'VALIDATION_FAILED' } })

    const thread = unwrap<{ id: string; type: string; status: string; chapterIds: string[]; chapterCount: number }>(
      await dispatchInvoke(deps, IPC_CHANNELS.plotThreadsCreate, {
        workId,
        name: '失落王冠',
        type: 'foreshadowing',
        status: 'planted',
        notes: '',
        chapterIds: [chapterId],
      }),
    )
    expect(thread).toMatchObject({ type: 'foreshadowing', status: 'planted', chapterCount: 1 })
    const list = unwrap<Array<{ id: string }>>(
      await dispatchInvoke(deps, IPC_CHANNELS.plotThreadsList, { workId, type: 'foreshadowing' }),
    )
    expect(list.map((item) => item.id)).toEqual([thread.id])
    const detail = unwrap<{ id: string; name: string }>(
      await dispatchInvoke(deps, IPC_CHANNELS.plotThreadsGet, { threadId: thread.id }),
    )
    expect(detail.name).toBe('失落王冠')
    const reverse = unwrap<Array<{ id: string }>>(
      await dispatchInvoke(deps, IPC_CHANNELS.plotThreadsListForChapter, { chapterId }),
    )
    expect(reverse.map((item) => item.id)).toEqual([thread.id])
    const updated = unwrap<{ status: string; chapterIds: string[] }>(
      await dispatchInvoke(deps, IPC_CHANNELS.plotThreadsUpdate, {
        threadId: thread.id,
        name: '失落王冠的真相',
        status: 'paid_off',
        notes: '已回收',
        chapterIds: [],
      }),
    )
    expect(updated).toMatchObject({ status: 'paid_off', chapterIds: [] })
    const badPair = await dispatchInvoke(deps, IPC_CHANNELS.plotThreadsCreate, {
      workId,
      name: '错误状态',
      type: 'plot_thread',
      status: 'planted',
      notes: '',
      chapterIds: [],
    })
    expect(badPair).toMatchObject({ ok: false, error: { code: 'VALIDATION_FAILED' } })

    unwrap<unknown>(await dispatchInvoke(deps, IPC_CHANNELS.searchQuery, { query: '雪落', workId, volumeId, offset: 0, limit: 20 }))
    expect(deps.search.query).toHaveBeenCalledWith({ query: '雪落', workId, volumeId, offset: 0, limit: 20 })
    const shortQuery = await dispatchInvoke(deps, IPC_CHANNELS.searchQuery, { query: '雪' })
    expect(shortQuery).toMatchObject({ ok: false, error: { code: 'VALIDATION_FAILED' } })
    unwrap<{ started: boolean }>(await dispatchInvoke(deps, IPC_CHANNELS.searchRebuild, undefined))
    expect(deps.search.rebuild).toHaveBeenCalledTimes(1)

    unwrap<null>(await dispatchInvoke(deps, IPC_CHANNELS.plotThreadsDelete, { threadId: thread.id }))
    expect(unwrap<unknown[]>(await dispatchInvoke(deps, IPC_CHANNELS.plotThreadsList, { workId }))).toEqual([])
  })
})
