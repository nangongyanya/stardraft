import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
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
  SaveDraftResult,
  TodayStats,
  WorkSummary,
  WorkTree,
} from '@shared/types'
import { dispatchInvoke, type InvokeDependencies } from '../../src/main/ipc/handlers'
import { failureFromError, ok, parseRequest } from '../../src/main/ipc/envelope'
import { AppError } from '../../src/main/errors'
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
    getAppInfo: vi.fn(() => ({ name: '星尘手稿', version: '0.1.0', dataDir: 'C:/data' })),
    applyTheme: vi.fn(),
    exportWithDialog: vi.fn(async () => ({ canceled: false as const, path: 'C:/draft.txt' })),
    revealLast: vi.fn(),
    openDataDir: vi.fn(async () => undefined),
    copyDataDirPath: vi.fn(async () => undefined),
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
      info: { name: '星尘手稿', version: '0.1.0' },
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
      await dispatchInvoke(deps, IPC_CHANNELS.exportTxt, {
        workId,
        selectedChapterIds: [chapterId],
        includeVolumeTitles: true,
        titleFormat: 'original',
      }),
    )
    expect(exportResult).toEqual({ canceled: false, path: 'C:/draft.txt' })
    expect(deps.exportWithDialog).toHaveBeenCalledWith({
      workId,
      selectedChapterIds: [chapterId],
      includeVolumeTitles: true,
      titleFormat: 'original',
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
