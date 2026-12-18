import type {
  AppInfo,
  BootstrapData,
  ExportOutcome,
  ExportTxtRequest,
  Result,
  Theme,
} from '@shared/types'
import { IPC_CHANNELS } from '@shared/ipc'
import {
  chapterCreateRequestSchema,
  chapterDeleteRequestSchema,
  chapterGetRequestSchema,
  chapterRenameRequestSchema,
  chaptersReorderRequestSchema,
  emptyRequestSchema,
  exportTxtRequestSchema,
  markChapterOpenedRequestSchema,
  saveDraftRequestSchema,
  setDailyGoalRequestSchema,
  setThemeRequestSchema,
  setTypographyRequestSchema,
  volumeCreateRequestSchema,
  volumeDeleteRequestSchema,
  volumeRenameRequestSchema,
  volumesReorderRequestSchema,
  workIdRequestSchema,
  workInputSchema,
  workUpdateRequestSchema,
  workspaceGetRequestSchema,
} from '@shared/schemas'
import { getWorkTree } from '../db/repositories'
import type { Db } from '../db/repositories'
import { AppError, notFound } from '../errors'
import {
  createChapter,
  deleteChapter,
  getChapter,
  markChapterOpened,
  renameChapter,
  reorderChapters,
  saveDraft,
} from '../services/chapters'
import {
  getSettings,
  setDailyGoal,
  setTheme,
  setTypography,
} from '../services/settings'
import { getTodayStats } from '../services/stats'
import {
  createVolume,
  deleteVolume,
  renameVolume,
  reorderVolumes,
} from '../services/volumes'
import { createWork, deleteWork, listWorks, updateWork } from '../services/works'
import {
  failureFromError,
  ok,
  parseRequest,
  type ErrorLogger,
} from './envelope'

export interface InvokeDependencies {
  db: Db
  now: () => number
  getAppInfo: () => AppInfo
  applyTheme: (theme: Theme) => void
  exportWithDialog: (request: ExportTxtRequest) => Promise<ExportOutcome>
  revealLast: () => void
  openDataDir: () => Promise<void>
  copyDataDirPath: () => Promise<void>
  logError?: ErrorLogger
}

async function invoke(deps: InvokeDependencies, channel: string, payload: unknown): Promise<unknown> {
  switch (channel) {
    case IPC_CHANNELS.appBootstrap: {
      parseRequest(emptyRequestSchema, payload)
      const settings = getSettings(deps.db)
      deps.applyTheme(settings.theme)
      const data: BootstrapData = {
        info: deps.getAppInfo(),
        settings,
        works: listWorks(deps.db),
        today: getTodayStats(deps.db, deps.now()),
      }
      return data
    }
    case IPC_CHANNELS.appOpenDataDir:
      parseRequest(emptyRequestSchema, payload)
      await deps.openDataDir()
      return null
    case IPC_CHANNELS.appCopyDataDirPath:
      parseRequest(emptyRequestSchema, payload)
      await deps.copyDataDirPath()
      return null
    case IPC_CHANNELS.worksList:
      parseRequest(emptyRequestSchema, payload)
      return listWorks(deps.db)
    case IPC_CHANNELS.worksCreate: {
      const input = parseRequest(workInputSchema, payload)
      return createWork(deps.db, input, deps.now())
    }
    case IPC_CHANNELS.worksUpdate: {
      const { workId, input } = parseRequest(workUpdateRequestSchema, payload)
      return updateWork(deps.db, workId, input, deps.now())
    }
    case IPC_CHANNELS.worksDelete: {
      const { workId } = parseRequest(workIdRequestSchema, payload)
      deleteWork(deps.db, workId, deps.now())
      return null
    }
    case IPC_CHANNELS.workspaceGet: {
      const { workId } = parseRequest(workspaceGetRequestSchema, payload)
      const tree = getWorkTree(deps.db, workId)
      if (tree === null) throw notFound('作品不存在或已被删除。')
      return tree
    }
    case IPC_CHANNELS.workspaceMarkChapterOpened: {
      const { workId, chapterId } = parseRequest(markChapterOpenedRequestSchema, payload)
      markChapterOpened(deps.db, workId, chapterId)
      return null
    }
    case IPC_CHANNELS.chaptersGet: {
      const { chapterId } = parseRequest(chapterGetRequestSchema, payload)
      return getChapter(deps.db, chapterId)
    }
    case IPC_CHANNELS.chaptersCreate: {
      const { volumeId } = parseRequest(chapterCreateRequestSchema, payload)
      return createChapter(deps.db, volumeId, deps.now())
    }
    case IPC_CHANNELS.chaptersSaveDraft: {
      const request = parseRequest(saveDraftRequestSchema, payload)
      return saveDraft(deps.db, request, deps.now())
    }
    case IPC_CHANNELS.chaptersRename: {
      const { chapterId, title } = parseRequest(chapterRenameRequestSchema, payload)
      return renameChapter(deps.db, chapterId, title, deps.now())
    }
    case IPC_CHANNELS.chaptersDelete: {
      const { chapterId } = parseRequest(chapterDeleteRequestSchema, payload)
      return deleteChapter(deps.db, chapterId, deps.now())
    }
    case IPC_CHANNELS.chaptersReorder: {
      const { volumeId, orderedChapterIds } = parseRequest(chaptersReorderRequestSchema, payload)
      return reorderChapters(deps.db, volumeId, orderedChapterIds, deps.now())
    }
    case IPC_CHANNELS.volumesCreate: {
      const { workId } = parseRequest(volumeCreateRequestSchema, payload)
      return createVolume(deps.db, workId, deps.now())
    }
    case IPC_CHANNELS.volumesRename: {
      const { volumeId, title } = parseRequest(volumeRenameRequestSchema, payload)
      return renameVolume(deps.db, volumeId, title, deps.now())
    }
    case IPC_CHANNELS.volumesDelete: {
      const { volumeId } = parseRequest(volumeDeleteRequestSchema, payload)
      return deleteVolume(deps.db, volumeId, deps.now())
    }
    case IPC_CHANNELS.volumesReorder: {
      const { workId, orderedVolumeIds } = parseRequest(volumesReorderRequestSchema, payload)
      return reorderVolumes(deps.db, workId, orderedVolumeIds, deps.now())
    }
    case IPC_CHANNELS.settingsSetTheme: {
      const { theme } = parseRequest(setThemeRequestSchema, payload)
      setTheme(deps.db, theme, deps.now())
      deps.applyTheme(theme)
      return { theme }
    }
    case IPC_CHANNELS.settingsSetTypography: {
      const { typography } = parseRequest(setTypographyRequestSchema, payload)
      setTypography(deps.db, typography, deps.now())
      return typography
    }
    case IPC_CHANNELS.settingsSetDailyGoal: {
      const { dailyGoal } = parseRequest(setDailyGoalRequestSchema, payload)
      setDailyGoal(deps.db, dailyGoal, deps.now())
      return { dailyGoal }
    }
    case IPC_CHANNELS.statsGetToday:
      parseRequest(emptyRequestSchema, payload)
      return getTodayStats(deps.db, deps.now())
    case IPC_CHANNELS.exportTxt: {
      const request = parseRequest(exportTxtRequestSchema, payload)
      return deps.exportWithDialog(request)
    }
    case IPC_CHANNELS.exportRevealLast:
      parseRequest(emptyRequestSchema, payload)
      deps.revealLast()
      return null
    default:
      throw new AppError('VALIDATION_FAILED', `不支持的 IPC 通道：${channel}`)
  }
}

export async function dispatchInvoke(
  deps: InvokeDependencies,
  channel: string,
  payload: unknown,
): Promise<Result<unknown>> {
  try {
    return ok(await invoke(deps, channel, payload))
  } catch (error) {
    return failureFromError(error, channel, deps.logError)
  }
}
