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
import { createTextImportBatch } from '../../src/main/services/imports'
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
    workPackageExportWithDialog: vi.fn(async () => ({ canceled: false as const, path: 'C:/draft.stardraft' })),
    revealLast: vi.fn(),
    openDataDir: vi.fn(async () => undefined),
    copyDataDirPath: vi.fn(async () => undefined),
    getStartupStatus: vi.fn(() => ({ dataDir: 'C:/data', backupsDir: 'C:/data/backups', failure: null })),
    getRecoveryNotice: vi.fn(() => null),
    pickTextImportFiles: vi.fn(async () => ({ canceled: true as const })),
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
    const textBatch = await createTextImportBatch([textPath], now)
    deps.pickTextImportFiles = vi.fn(async () => ({
      canceled: false as const,
      batchId: textBatch.batchId,
      files: textBatch.files,
    }))
    const picked = unwrap<ImportPickResult>(await dispatchInvoke(deps, IPC_CHANNELS.importsPick, undefined))
    expect(picked.canceled).toBe(false)
    if (picked.canceled) throw new Error('expected a text batch')
    const committed = unwrap<ImportCommitResult>(
      await dispatchInvoke(deps, IPC_CHANNELS.importsCommit, {
        batchId: picked.batchId,
        volumeId,
        orderedClientIds: picked.files.map((file) => file.clientId),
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
    expect(deps.workPackageExportWithDialog).toHaveBeenCalledWith(workId)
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
