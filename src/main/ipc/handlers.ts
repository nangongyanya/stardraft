import type {
  AppInfo,
  BackupSummary,
  BootstrapData,
  ExportFilesOutcome,
  ExportFilesRequest,
  ExportOutcome,
  ExportRequest,
  ImportPickResult,
  ImportPreviewEditRequest,
  ImportPreviewRequest,
  ImportPreviewResult,
  Result,
  SearchQueryRequest,
  SearchQueryResult,
  SearchRebuildResult,
  StartupStatus,
  Theme,
  UpdateStatus,
  WorkPackagePickResult,
} from '@shared/types'
import { IPC_CHANNELS } from '@shared/ipc'
import { isInviteCodeValid } from '@shared/invite'
import {
  chapterCreateRequestSchema,
  chapterDeleteRequestSchema,
  chapterGetRequestSchema,
  chapterRenameRequestSchema,
  chapterOutlineSaveRequestSchema,
  chaptersReorderRequestSchema,
  chapterStatusUpdateRequestSchema,
  backupRestoreRequestSchema,
  batchRequestSchema,
  emptyRequestSchema,
  copyTextRequestSchema,
  openRepositoryRequestSchema,
  inviteRedeemRequestSchema,
  exportRequestSchema,
  exportFilesRequestSchema,
  importPreviewRequestSchema,
  importPreviewEditRequestSchema,
  chapterMoveRequestSchema,
  snapshotChapterRequestSchema,
  snapshotManualRequestSchema,
  snapshotRequestSchema,
  textImportCommitRequestSchema,
  trashItemRequestSchema,
  workPackageExportRequestSchema,
  markChapterOpenedRequestSchema,
  plotThreadChapterRequestSchema,
  plotThreadCreateRequestSchema,
  plotThreadDeleteRequestSchema,
  plotThreadGetRequestSchema,
  plotThreadListRequestSchema,
  plotThreadUpdateRequestSchema,
  saveDraftRequestSchema,
  setDailyGoalRequestSchema,
  batchReplaceApplyRequestSchema,
  batchReplacePrepareRequestSchema,
  batchReplacePreviewRequestSchema,
  batchReplaceUndoRequestSchema,
  setThemeRequestSchema,
  setTypographyRequestSchema,
  volumeCreateRequestSchema,
  volumeDeleteRequestSchema,
  volumeRenameRequestSchema,
  volumesReorderRequestSchema,
  workIdRequestSchema,
  workOutlineSaveRequestSchema,
  createSettingEntityRequestSchema,
  updateSettingEntityRequestSchema,
  settingEntityIdRequestSchema,
  settingLibraryWorkRequestSchema,
  settingLibraryChapterRequestSchema,
  setEntityChapterLinkRequestSchema,
  setTimelineChapterLinkRequestSchema,
  createCharacterRelationshipRequestSchema,
  updateCharacterRelationshipRequestSchema,
  relationshipIdRequestSchema,
  createTimelineEventRequestSchema,
  updateTimelineEventRequestSchema,
  timelineEventIdRequestSchema,
  reorderTimelineEventsRequestSchema,
  workInputSchema,
  workUpdateRequestSchema,
  workspaceGetRequestSchema,
  searchQueryRequestSchema,
  searchRebuildRequestSchema,
  materialInputSchema,
  materialIdRequestSchema,
  materialUpdateRequestSchema,
  materialsListRequestSchema,
  addCustomTermRequestSchema,
  removeCustomTermRequestSchema,
  preflightStartCheckRequestSchema,
  preflightJobIdRequestSchema,
  writingStatsRequestSchema,
  writingTimeRequestSchema,
  appearanceThemeIdSchema,
  appearanceSetActiveThemeSchema,
  appearanceThemeFileRequestSchema,
  appearanceUpsertThemeRequestSchema,
  appearanceRenameFontSchema,
  appearanceFontSchema,
  setWritingRhythmRequestSchema,
  setTourProgressRequestSchema,
  writingBeginSessionSchema,
  writingHeartbeatSchema,
  pomodoroActionSchema,
  createWorkFromTemplateRequestSchema,
  aiProviderSaveRequestSchema,
  aiProviderTestRequestSchema,
  aiTemplateInputSchema,
  aiTemplateUpdateRequestSchema,
  aiPrepareRequestSchema,
  aiStartRequestSchema,
  aiRequestIdSchema,
  aiHistoryBucketRequestSchema,
  aiGenerationIdRequestSchema,
  aiApplyCommitRequestSchema,
  aiCommitRevertRequestSchema,
} from '@shared/schemas'
import { getWorkTree } from '../db/repositories'
import type { Db } from '../db/repositories'
import { AppError, notFound } from '../errors'
import {
  createChapter,
  deleteChapter,
  getChapter,
  markChapterOpened,
  moveChapters,
  renameChapter,
  reorderChapters,
  saveDraft,
} from '../services/chapters'
import {
  getInviteActivated,
  getSettings,
  getTourSettings,
  getWritingRhythm,
  markInviteActivated,
  setDailyGoal,
  markOnboardingSeen,
  setTheme,
  setTourProgress,
  setTypography,
  setWritingRhythm,
} from '../services/settings'
import {
  deleteFont,
  deleteTheme,
  exportThemeToFile,
  getAppearance,
  importFontFile,
  importThemeFromFile,
  renameFont,
  setActiveTheme,
  upsertTheme,
} from '../services/appearance'
import type { RhythmRuntime } from '../services/rhythm'
import {
  clearWritingTime,
  exportWritingTime,
  getWritingTime,
} from '../services/writingTimeStats'
import { applyBatchReplaceChunk, prepareBatchReplace, previewBatchReplace, undoBatchReplace } from '../services/batchReplace'
import { getTodayStats } from '../services/stats'
import type { AiRuntime } from '../services/ai/generation'
import {
  listAiProviders,
  removeAiProvider,
  saveAiProvider,
  setActiveAiProvider,
} from '../services/ai/providers'
import {
  createAiTemplate,
  listAiTemplates,
  removeAiTemplate,
  updateAiTemplate,
} from '../services/ai/templates'
import {
  clearAiHistory,
  deleteAiHistory,
  getAiHistoryDetail,
  listAiHistory,
} from '../services/ai/history'
import {
  commitAiApplication,
  commitAiRevert,
  prepareAiRevert,
} from '../services/ai/apply'
import { getWritingStats } from '../services/writingStats'
import { getSampleWork, createWorkFromSample } from '../services/sampleWork'
import type { UpdateService } from '../services/updates'
import type { StoryRunRequest } from '@shared/story'
import type { StoryBibleRuntime } from '../services/storyRuntime'
import type { CreationRuntime } from '../services/creationRuntime'
import { handleCreationRequest } from '../services/creationHandlers'
import type { AgentRuntime } from '../services/agent/runtime'
import { handleAgentRequest } from '../services/agent/ipc'
import {
  adoptStorySummaryDraft, createStoryEntry, deleteStorySummaryDraft, getStoryOverview, listStoryProposals,
  listStoryReports, listStoryEntries, listStorySummaries, listStoryVoiceProfiles, resolveStoryProposals,
  runLocalStoryAudit, saveStorySummary, saveStoryVoiceProfile, setStoryEntryStatus, updateStoryEntry,
  updateStoryFindingStatus, addStoryVoiceSample, removeStoryVoiceSample,
  addStoryCommitmentEvidence, listStoryCommitments, listStoryEntryRevisions, removeStoryCommitmentEvidence,
  saveStoryCommitment,
} from '../services/story'
import {
  storyAuditRunSchema, storyEntryInputSchema, storyEntryStatusSchema, storyEntryUpdateSchema, storyFindingStatusSchema,
  storyIdSchema, storyProposalResolveSchema, storyProposalsListSchema, storyRunIdSchema, storyRunRequestSchema,
  storySummarySaveSchema, storyVoiceSaveSchema, storyVoiceSampleAddSchema, storyVoiceSampleRemoveSchema, storyWorkIdSchema,
  storyEntryRevisionListSchema, storyCommitmentSaveSchema, storyCommitmentEvidenceAddSchema, storyCommitmentEvidenceRemoveSchema,
  storyTaskProviderSchema,
  storyRunStartSchema,
} from '@shared/storySchemas'
import { creationInvokeRequestSchema } from '@shared/creationSchemas'
import {
  createMaterial,
  deleteMaterial,
  getMaterial,
  listMaterials,
  updateMaterial,
} from '../services/materials'
import {
  addCustomTerm,
  cancelPreflightCheck,
  getPreflightCheck,
  importCustomTermsFromFile,
  listCustomTerms,
  removeCustomTerm,
  startPreflightCheck,
} from '../services/preflight'
import {
  cancelTextImportBatch,
  commitTextImport,
} from '../services/imports'
import {
  cancelWorkPackageBatch,
  commitWorkPackageImport,
} from '../services/workPackages'
import {
  createManualSnapshot,
  getSnapshot,
  listSnapshots,
  restoreSnapshot,
} from '../services/snapshots'
import {
  emptyTrash,
  listTrash,
  permanentlyDeleteTrashItem,
  restoreTrashItem,
} from '../services/trash'
import { listBackups } from '../services/backups'
import { saveChapterOutline, saveWorkOutline, setChapterStatus } from '../services/outlines'
import {
  createCharacterRelationship,
  createSettingEntity,
  createTimelineEvent,
  deleteCharacterRelationship,
  deleteSettingEntity,
  deleteTimelineEvent,
  getSettingEntity,
  listCharacterRelationships,
  listSettingEntities,
  listSettingLibraryForChapter,
  listTimelineEvents,
  reorderTimelineEvents,
  setEntityChapterLink,
  setTimelineChapterLink,
  updateCharacterRelationship,
  updateSettingEntity,
  updateTimelineEvent,
} from '../services/settingLibrary'
import {
  clearAvatar,
  importAvatarFromFile,
  removeAvatarForDeletedEntity,
} from '../services/avatars'
import {
  createPlotThread,
  deletePlotThread,
  getPlotThread,
  listPlotThreads,
  listPlotThreadsForChapter,
  updatePlotThread,
} from '../services/plotThreads'
import {
  createVolume,
  deleteVolume,
  renameVolume,
  reorderVolumes,
} from '../services/volumes'
import {
  createWork,
  createWorkFromTemplate,
  deleteWork,
  listWorks,
  updateWork,
} from '../services/works'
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
  exportWithDialog: (request: ExportRequest) => Promise<ExportOutcome>
  exportFilesWithDialog: (request: ExportFilesRequest) => Promise<ExportFilesOutcome>
  workPackageExportWithDialog: (workId: string, format: 'package' | 'readable') => Promise<ExportOutcome>
  revealLast: () => void
  openDataDir: () => Promise<void>
  copyDataDirPath: () => Promise<void>
  writeClipboard: (text: string) => void
  openRepository?: (channel: 'gitee' | 'github') => Promise<void>
  getStartupStatus: () => StartupStatus
  getRecoveryNotice: () => 'unclean-exit' | null
  pickTextImportFiles: () => Promise<ImportPickResult>
  previewTextImport: (request: ImportPreviewRequest) => Promise<ImportPreviewResult>
  editTextImportPreview: (request: ImportPreviewEditRequest) => ImportPreviewResult
  pickWorkPackageFile: () => Promise<WorkPackagePickResult>
  pickCustomLexiconFile?: () => Promise<{ canceled: true } | { canceled: false; path: string }>
  createManualBackup: () => Promise<BackupSummary>
  restoreBackup: (backupId: string) => Promise<void>
  search: {
    query: (request: SearchQueryRequest) => Promise<SearchQueryResult>
    rebuild: () => Promise<SearchRebuildResult>
  }
  logError?: ErrorLogger
  aiRuntime?: AiRuntime
  updateService?: UpdateService
  storyRuntime?: StoryBibleRuntime
  creationRuntime?: CreationRuntime
  /** v2.0 星尘助手运行时。 */
  agentRuntime?: AgentRuntime
  /** v1.6 写作节律运行时（计时唯一真相）。 */
  rhythm?: RhythmRuntime
  /** v1.6 外观：字体目录与文件选择对话框。 */
  appearance?: {
    fontsDir: () => string
    pickFile: (kind: 'font' | 'theme-import' | 'theme-export' | 'stats-csv') => Promise<string | null>
  }
  /** v1.6 续：设定头像目录与图片选择对话框。 */
  avatars?: {
    dir: () => string
    pickImage: () => Promise<string | null>
  }
}

function requireRhythm(deps: InvokeDependencies): RhythmRuntime {
  if (deps.rhythm === undefined) {
    throw new AppError('INTERNAL_ERROR', '写作节律运行时未启动')
  }
  return deps.rhythm
}

function currentUpdateStatus(deps: InvokeDependencies): UpdateStatus {
  const status = deps.updateService?.getStatus()
  if (status !== undefined) return status
  return { state: 'disabled', currentVersion: deps.getAppInfo().version, availableVersion: null, releaseNotes: null, releaseDate: null, sizeBytes: null, progress: null, error: null }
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
        recoveryNotice: deps.getRecoveryNotice(),
        appearance: getAppearance(deps.db),
        writingRhythm: getWritingRhythm(deps.db),
        tour: getTourSettings(deps.db),
      }
      return data
    }
    case IPC_CHANNELS.appStartupStatus:
      parseRequest(emptyRequestSchema, payload)
      return deps.getStartupStatus()
    case IPC_CHANNELS.appInviteStatus:
      parseRequest(emptyRequestSchema, payload)
      // E2E 一律视为已激活，否则每个用例都要先过邀请码；正式运行只看本机标记。
      return { activated: process.env.STARDRAFT_E2E === '1' || getInviteActivated(deps.db) }
    case IPC_CHANNELS.appRedeemInvite: {
      const { code } = parseRequest(inviteRedeemRequestSchema, payload)
      if (!isInviteCodeValid(code)) {
        throw new AppError('VALIDATION_FAILED', '邀请码不对，请再核对一下；没有码可以关注「星尘手稿」公众号发送「邀请码」获取。')
      }
      markInviteActivated(deps.db, deps.now())
      return { activated: true }
    }
    case IPC_CHANNELS.appOpenDataDir:
      parseRequest(emptyRequestSchema, payload)
      await deps.openDataDir()
      return null
    case IPC_CHANNELS.appCopyDataDirPath:
      parseRequest(emptyRequestSchema, payload)
      await deps.copyDataDirPath()
      return null
    case IPC_CHANNELS.appCopyText: {
      const { text } = parseRequest(copyTextRequestSchema, payload)
      deps.writeClipboard(text)
      return true
    }
    case IPC_CHANNELS.appOpenRepository: {
      const { channel: repoChannel } = parseRequest(openRepositoryRequestSchema, payload)
      if (deps.openRepository === undefined) throw new AppError('IO_FAILED', '无法打开浏览器，请手动复制仓库地址。')
      await deps.openRepository(repoChannel)
      return null
    }
    case IPC_CHANNELS.worksList:
      parseRequest(emptyRequestSchema, payload)
      return listWorks(deps.db)
    case IPC_CHANNELS.worksCreate: {
      const input = parseRequest(workInputSchema, payload)
      return createWork(deps.db, input, deps.now())
    }
    case IPC_CHANNELS.worksCreateFromTemplate: {
      const { input, templateId } = parseRequest(createWorkFromTemplateRequestSchema, payload)
      return createWorkFromTemplate(deps.db, input, templateId, deps.now())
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
      return saveDraft(deps.db, request, deps.now(), {
        recordSessionChars: (tx, workId, delta) => {
          deps.rhythm?.recordChars(tx, workId, delta)
        },
      })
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
    case IPC_CHANNELS.chaptersSetStatus: {
      const { chapterId, status } = parseRequest(chapterStatusUpdateRequestSchema, payload)
      return setChapterStatus(deps.db, chapterId, status, deps.now())
    }
    case IPC_CHANNELS.outlinesSaveWork: {
      const { workId, text, expectedText } = parseRequest(workOutlineSaveRequestSchema, payload)
      return saveWorkOutline(deps.db, workId, text, deps.now(), expectedText)
    }
    case IPC_CHANNELS.outlinesSaveChapter: {
      const { chapterId, text, expectedText } = parseRequest(chapterOutlineSaveRequestSchema, payload)
      return saveChapterOutline(deps.db, chapterId, text, deps.now(), expectedText)
    }
    case IPC_CHANNELS.batchReplacePreview: {
      const request = parseRequest(batchReplacePreviewRequestSchema, payload)
      return previewBatchReplace(deps.db, request)
    }
    case IPC_CHANNELS.batchReplacePrepare: {
      parseRequest(batchReplacePrepareRequestSchema, payload)
      const backup = await deps.createManualBackup()
      const prepared = await prepareBatchReplace(deps.getAppInfo().dataDir, deps.now())
      return { batchId: prepared.batchId, backupId: backup.id }
    }
    case IPC_CHANNELS.batchReplaceApplyChunk: {
      const request = parseRequest(batchReplaceApplyRequestSchema, payload)
      return applyBatchReplaceChunk(deps.db, deps.getAppInfo().dataDir, request, deps.now())
    }
    case IPC_CHANNELS.batchReplaceUndo: {
      const { batchId } = parseRequest(batchReplaceUndoRequestSchema, payload)
      return undoBatchReplace(deps.db, deps.getAppInfo().dataDir, batchId, deps.now())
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
    case IPC_CHANNELS.settingsMarkOnboardingSeen:
      parseRequest(emptyRequestSchema, payload)
      return markOnboardingSeen(deps.db, deps.now())
    case IPC_CHANNELS.sampleGet:
      parseRequest(emptyRequestSchema, payload)
      return getSampleWork()
    case IPC_CHANNELS.sampleCreate:
      parseRequest(emptyRequestSchema, payload)
      return createWorkFromSample(deps.db, deps.now())

    // --- v1.6 个性书房与写作节律 -------------------------------------------
    case IPC_CHANNELS.settingsSetWritingRhythm: {
      const { settings } = parseRequest(setWritingRhythmRequestSchema, payload)
      return setWritingRhythm(deps.db, settings, deps.now())
    }
    case IPC_CHANNELS.settingsSetTourProgress: {
      const { tour, completed, stepIndex } = parseRequest(setTourProgressRequestSchema, payload)
      return setTourProgress(deps.db, tour, { completed, stepIndex }, deps.now())
    }
    case IPC_CHANNELS.appearanceUpsertTheme: {
      const { theme } = parseRequest(appearanceUpsertThemeRequestSchema, payload)
      return upsertTheme(deps.db, theme, deps.now())
    }
    case IPC_CHANNELS.appearanceDeleteTheme: {
      const { id } = parseRequest(appearanceThemeIdSchema, payload)
      return deleteTheme(deps.db, id, deps.now()).appearance
    }
    case IPC_CHANNELS.appearanceSetActiveTheme: {
      const { id } = parseRequest(appearanceSetActiveThemeSchema, payload)
      return setActiveTheme(deps.db, id, deps.now())
    }
    case IPC_CHANNELS.appearanceThemeFile: {
      const request = parseRequest(appearanceThemeFileRequestSchema, payload)
      if (deps.appearance === undefined) {
        throw new AppError('IO_FAILED', '当前环境不支持文件选择')
      }
      if (request.action === 'export') {
        if (request.id === null || request.id === undefined) {
          throw new AppError('VALIDATION_FAILED', '请选择要导出的主题')
        }
        const target = await deps.appearance.pickFile('theme-export')
        if (target === null) {
          return { ok: false, theme: null, path: null, conflict: false, message: '已取消' }
        }
        return exportThemeToFile(deps.db, request.id, target)
      }
      const source = await deps.appearance.pickFile('theme-import')
      if (source === null) {
        return { ok: false, theme: null, path: null, conflict: false, message: '已取消' }
      }
      return importThemeFromFile(deps.db, source, request.mode, deps.now())
    }
    case IPC_CHANNELS.appearanceImportFont: {
      parseRequest(emptyRequestSchema, payload)
      if (deps.appearance === undefined) {
        throw new AppError('IO_FAILED', '当前环境不支持文件选择')
      }
      const source = await deps.appearance.pickFile('font')
      if (source === null) {
        throw new AppError('CANCELLED', '已取消导入')
      }
      return importFontFile(deps.db, deps.appearance.fontsDir(), source, deps.now())
    }
    case IPC_CHANNELS.appearanceRenameFont: {
      const { id, name } = parseRequest(appearanceRenameFontSchema, payload)
      return renameFont(deps.db, id, name, deps.now())
    }
    case IPC_CHANNELS.appearanceDeleteFont: {
      const { id } = parseRequest(appearanceFontSchema, payload)
      if (deps.appearance === undefined) {
        throw new AppError('IO_FAILED', '当前环境不支持字体目录')
      }
      return deleteFont(deps.db, deps.appearance.fontsDir(), id, deps.now())
    }
    case IPC_CHANNELS.writingBeginSession: {
      const { workId } = parseRequest(writingBeginSessionSchema, payload)
      return requireRhythm(deps).beginSession(workId)
    }
    case IPC_CHANNELS.writingHeartbeat: {
      const { workId, chapterId } = parseRequest(writingHeartbeatSchema, payload)
      return requireRhythm(deps).heartbeat(workId, chapterId)
    }
    case IPC_CHANNELS.writingEndSession: {
      parseRequest(emptyRequestSchema, payload)
      requireRhythm(deps).endSession()
      return null
    }
    case IPC_CHANNELS.rhythmPomodoro: {
      const { action } = parseRequest(pomodoroActionSchema, payload)
      return requireRhythm(deps).pomodoroAction(action)
    }
    case IPC_CHANNELS.statsGetWritingTime: {
      const { anchorDay } = parseRequest(writingTimeRequestSchema, payload)
      return getWritingTime(deps.db, anchorDay ?? null, deps.now())
    }
    case IPC_CHANNELS.statsExportWritingTime: {
      parseRequest(emptyRequestSchema, payload)
      if (deps.appearance === undefined) {
        throw new AppError('IO_FAILED', '当前环境不支持文件保存')
      }
      const target = await deps.appearance.pickFile('theme-export')
      if (target === null) {
        return { path: null, rows: 0 }
      }
      return exportWritingTime(deps.db, target)
    }
    case IPC_CHANNELS.statsClearWritingTime: {
      parseRequest(emptyRequestSchema, payload)
      return { deleted: clearWritingTime(deps.db) }
    }
    case IPC_CHANNELS.updatesStatus:
      parseRequest(emptyRequestSchema, payload)
      return currentUpdateStatus(deps)
    case IPC_CHANNELS.updatesCheck:
      parseRequest(emptyRequestSchema, payload)
      return deps.updateService === undefined ? currentUpdateStatus(deps) : deps.updateService.check()
    case IPC_CHANNELS.updatesDownload:
      parseRequest(emptyRequestSchema, payload)
      return deps.updateService === undefined ? currentUpdateStatus(deps) : deps.updateService.download()
    case IPC_CHANNELS.updatesCancelDownload:
      parseRequest(emptyRequestSchema, payload)
      return deps.updateService === undefined ? currentUpdateStatus(deps) : deps.updateService.cancelDownload()
    case IPC_CHANNELS.updatesInstall:
      parseRequest(emptyRequestSchema, payload)
      if (deps.updateService === undefined) throw new AppError('UPDATE_FAILED', '更新尚未下载完成，暂时不能安装。')
      return deps.updateService.install()
    case IPC_CHANNELS.statsGetToday:
      parseRequest(emptyRequestSchema, payload)
      return getTodayStats(deps.db, deps.now())
    case IPC_CHANNELS.statsGetWritingStats: {
      const { anchorDay } = parseRequest(writingStatsRequestSchema, payload)
      return getWritingStats(deps.db, anchorDay ?? null, deps.now())
    }
    case IPC_CHANNELS.snapshotsList: {
      const { chapterId } = parseRequest(snapshotChapterRequestSchema, payload)
      return listSnapshots(deps.db, chapterId)
    }
    case IPC_CHANNELS.snapshotsGet: {
      const { snapshotId } = parseRequest(snapshotRequestSchema, payload)
      return getSnapshot(deps.db, snapshotId)
    }
    case IPC_CHANNELS.snapshotsCreateManual: {
      const { chapterId, note } = parseRequest(snapshotManualRequestSchema, payload)
      return createManualSnapshot(deps.db, chapterId, note, deps.now())
    }
    case IPC_CHANNELS.snapshotsRestore: {
      const { snapshotId } = parseRequest(snapshotRequestSchema, payload)
      return restoreSnapshot(deps.db, snapshotId, deps.now())
    }
    case IPC_CHANNELS.trashList:
      parseRequest(emptyRequestSchema, payload)
      return listTrash(deps.db)
    case IPC_CHANNELS.trashRestore: {
      const { itemType, itemId } = parseRequest(trashItemRequestSchema, payload)
      return restoreTrashItem(deps.db, itemType, itemId, deps.now())
    }
    case IPC_CHANNELS.trashDeleteForever: {
      const { itemType, itemId } = parseRequest(trashItemRequestSchema, payload)
      permanentlyDeleteTrashItem(deps.db, itemType, itemId)
      return null
    }
    case IPC_CHANNELS.trashEmpty:
      parseRequest(emptyRequestSchema, payload)
      emptyTrash(deps.db)
      return null
    case IPC_CHANNELS.backupsList: {
      parseRequest(emptyRequestSchema, payload)
      const backups = await listBackups(deps.getAppInfo().backupsDir)
      return backups.map(
        ({ id, kind, createdAt, size, available, unavailableReason }): BackupSummary => ({
          id,
          kind,
          createdAt,
          size,
          available,
          ...(unavailableReason === undefined ? {} : { unavailableReason }),
        }),
      )
    }
    case IPC_CHANNELS.backupsCreateManual:
      parseRequest(emptyRequestSchema, payload)
      return deps.createManualBackup()
    case IPC_CHANNELS.backupsRestore: {
      const { backupId } = parseRequest(backupRestoreRequestSchema, payload)
      await deps.restoreBackup(backupId)
      return null
    }
    case IPC_CHANNELS.exportRun: {
      const request = parseRequest(exportRequestSchema, payload)
      return deps.exportWithDialog(request)
    }
    case IPC_CHANNELS.exportRunFiles: {
      const request = parseRequest(exportFilesRequestSchema, payload)
      return deps.exportFilesWithDialog(request)
    }
    case IPC_CHANNELS.exportRevealLast:
      parseRequest(emptyRequestSchema, payload)
      deps.revealLast()
      return null
    case IPC_CHANNELS.importsPick:
      parseRequest(emptyRequestSchema, payload)
      return deps.pickTextImportFiles()
    case IPC_CHANNELS.importsPreview: {
      const request = parseRequest(importPreviewRequestSchema, payload)
      return deps.previewTextImport(request)
    }
    case IPC_CHANNELS.importsPreviewEdit: {
      const request = parseRequest(importPreviewEditRequestSchema, payload)
      return deps.editTextImportPreview(request)
    }
    case IPC_CHANNELS.chaptersMove: {
      const request = parseRequest(chapterMoveRequestSchema, payload)
      const moved = moveChapters(
        deps.db,
        request.chapterIds,
        request.targetVolumeId,
        request.beforeChapterId ?? null,
        deps.now(),
      )
      return { tree: getWorkTree(deps.db, moved.workId), movedCount: moved.movedCount }
    }
    case IPC_CHANNELS.importsCommit: {
      const request = parseRequest(textImportCommitRequestSchema, payload)
      return commitTextImport(deps.db, request, deps.now())
    }
    case IPC_CHANNELS.importsCancel: {
      const { batchId } = parseRequest(batchRequestSchema, payload)
      cancelTextImportBatch(batchId)
      return null
    }
    case IPC_CHANNELS.workPackagesExport: {
      const { workId, format } = parseRequest(workPackageExportRequestSchema, payload)
      return deps.workPackageExportWithDialog(workId, format ?? 'package')
    }
    case IPC_CHANNELS.workPackagesPick:
      parseRequest(emptyRequestSchema, payload)
      return deps.pickWorkPackageFile()
    case IPC_CHANNELS.workPackagesCommit: {
      const { batchId } = parseRequest(batchRequestSchema, payload)
      return commitWorkPackageImport(
        deps.db,
        batchId,
        deps.now(),
        deps.avatars === undefined ? null : deps.avatars.dir(),
      )
    }
    case IPC_CHANNELS.workPackagesCancel: {
      const { batchId } = parseRequest(batchRequestSchema, payload)
      cancelWorkPackageBatch(batchId)
      return null
    }
    case IPC_CHANNELS.plotThreadsList: {
      const request = parseRequest(plotThreadListRequestSchema, payload)
      return listPlotThreads(deps.db, request)
    }
    case IPC_CHANNELS.plotThreadsGet: {
      const { threadId } = parseRequest(plotThreadGetRequestSchema, payload)
      return getPlotThread(deps.db, threadId)
    }
    case IPC_CHANNELS.plotThreadsListForChapter: {
      const { chapterId } = parseRequest(plotThreadChapterRequestSchema, payload)
      return listPlotThreadsForChapter(deps.db, chapterId)
    }
    case IPC_CHANNELS.plotThreadsCreate: {
      const request = parseRequest(plotThreadCreateRequestSchema, payload)
      return createPlotThread(deps.db, request, deps.now())
    }
    case IPC_CHANNELS.plotThreadsUpdate: {
      const request = parseRequest(plotThreadUpdateRequestSchema, payload)
      return updatePlotThread(deps.db, request, deps.now())
    }
    case IPC_CHANNELS.plotThreadsDelete: {
      const { threadId } = parseRequest(plotThreadDeleteRequestSchema, payload)
      deletePlotThread(deps.db, threadId)
      return null
    }
    case IPC_CHANNELS.searchQuery: {
      const request = parseRequest(searchQueryRequestSchema, payload)
      return deps.search.query(request)
    }
    case IPC_CHANNELS.searchRebuild: {
      parseRequest(searchRebuildRequestSchema, payload)
      return deps.search.rebuild()
    }
    case IPC_CHANNELS.settingLibraryListEntities: {
      const { workId } = parseRequest(settingLibraryWorkRequestSchema, payload)
      return listSettingEntities(deps.db, workId)
    }
    case IPC_CHANNELS.settingLibraryGetEntity: {
      const { entityId } = parseRequest(settingEntityIdRequestSchema, payload)
      return getSettingEntity(deps.db, entityId)
    }
    case IPC_CHANNELS.settingLibraryCreateEntity: {
      const request = parseRequest(createSettingEntityRequestSchema, payload)
      return createSettingEntity(deps.db, request, deps.now())
    }
    case IPC_CHANNELS.settingLibraryUpdateEntity: {
      const request = parseRequest(updateSettingEntityRequestSchema, payload)
      return updateSettingEntity(deps.db, request, deps.now())
    }
    case IPC_CHANNELS.settingLibraryDeleteEntity: {
      const { entityId } = parseRequest(settingEntityIdRequestSchema, payload)
      const avatars = deps.avatars
      const avatarFile = avatars === undefined ? null : getSettingEntity(deps.db, entityId).avatarFile
      deleteSettingEntity(deps.db, entityId)
      if (avatars !== undefined && avatarFile !== null) {
        await removeAvatarForDeletedEntity(deps.db, avatars.dir(), avatarFile)
      }
      return null
    }
    case IPC_CHANNELS.settingLibraryListRelationships: {
      const { workId } = parseRequest(settingLibraryWorkRequestSchema, payload)
      return listCharacterRelationships(deps.db, workId)
    }
    case IPC_CHANNELS.settingLibraryCreateRelationship: {
      const request = parseRequest(createCharacterRelationshipRequestSchema, payload)
      return createCharacterRelationship(deps.db, request, deps.now())
    }
    case IPC_CHANNELS.settingLibraryUpdateRelationship: {
      const request = parseRequest(updateCharacterRelationshipRequestSchema, payload)
      return updateCharacterRelationship(deps.db, request, deps.now())
    }
    case IPC_CHANNELS.settingLibraryDeleteRelationship: {
      const { relationshipId } = parseRequest(relationshipIdRequestSchema, payload)
      deleteCharacterRelationship(deps.db, relationshipId)
      return null
    }
    case IPC_CHANNELS.settingLibraryListTimeline: {
      const { workId } = parseRequest(settingLibraryWorkRequestSchema, payload)
      return listTimelineEvents(deps.db, workId)
    }
    case IPC_CHANNELS.settingLibraryCreateTimelineEvent: {
      const request = parseRequest(createTimelineEventRequestSchema, payload)
      return createTimelineEvent(deps.db, request, deps.now())
    }
    case IPC_CHANNELS.settingLibraryUpdateTimelineEvent: {
      const request = parseRequest(updateTimelineEventRequestSchema, payload)
      return updateTimelineEvent(deps.db, request, deps.now())
    }
    case IPC_CHANNELS.settingLibraryDeleteTimelineEvent: {
      const { eventId } = parseRequest(timelineEventIdRequestSchema, payload)
      deleteTimelineEvent(deps.db, eventId)
      return null
    }
    case IPC_CHANNELS.settingLibraryReorderTimelineEvents: {
      const { workId, orderedEventIds } = parseRequest(reorderTimelineEventsRequestSchema, payload)
      return reorderTimelineEvents(deps.db, workId, orderedEventIds, deps.now())
    }
    case IPC_CHANNELS.settingLibraryListForChapter: {
      const { chapterId } = parseRequest(settingLibraryChapterRequestSchema, payload)
      return listSettingLibraryForChapter(deps.db, chapterId)
    }
    case IPC_CHANNELS.settingLibraryUploadAvatar: {
      const { entityId } = parseRequest(settingEntityIdRequestSchema, payload)
      if (deps.avatars === undefined) {
        throw new AppError('IO_FAILED', '当前环境不支持选择图片。')
      }
      const picked = await deps.avatars.pickImage()
      if (picked === null) return null
      const { entity } = await importAvatarFromFile(
        deps.db,
        deps.avatars.dir(),
        entityId,
        picked,
        deps.now(),
      )
      return entity
    }
    case IPC_CHANNELS.settingLibraryClearAvatar: {
      const { entityId } = parseRequest(settingEntityIdRequestSchema, payload)
      if (deps.avatars === undefined) {
        throw new AppError('IO_FAILED', '当前环境不支持头像操作。')
      }
      return clearAvatar(deps.db, deps.avatars.dir(), entityId, deps.now())
    }
    case IPC_CHANNELS.settingLibrarySetEntityChapterLink: {
      const request = parseRequest(setEntityChapterLinkRequestSchema, payload)
      return setEntityChapterLink(deps.db, request)
    }
    case IPC_CHANNELS.settingLibrarySetTimelineChapterLink: {
      const request = parseRequest(setTimelineChapterLinkRequestSchema, payload)
      return setTimelineChapterLink(deps.db, request, deps.now())
    }
    case IPC_CHANNELS.materialsList: {
      const request = parseRequest(materialsListRequestSchema, payload)
      return listMaterials(deps.db, request)
    }
    case IPC_CHANNELS.materialsGet: {
      const { id } = parseRequest(materialIdRequestSchema, payload)
      return getMaterial(deps.db, id)
    }
    case IPC_CHANNELS.materialsCreate: {
      const input = parseRequest(materialInputSchema, payload)
      return createMaterial(deps.db, input, deps.now())
    }
    case IPC_CHANNELS.materialsUpdate: {
      const { id, input } = parseRequest(materialUpdateRequestSchema, payload)
      return updateMaterial(deps.db, id, input, deps.now())
    }
    case IPC_CHANNELS.materialsDelete: {
      const { id } = parseRequest(materialIdRequestSchema, payload)
      deleteMaterial(deps.db, id)
      return null
    }
    case IPC_CHANNELS.preflightListCustomTerms:
      parseRequest(emptyRequestSchema, payload)
      return listCustomTerms(deps.db)
    case IPC_CHANNELS.preflightAddCustomTerm: {
      const { term } = parseRequest(addCustomTermRequestSchema, payload)
      return addCustomTerm(deps.db, term, deps.now())
    }
    case IPC_CHANNELS.preflightRemoveCustomTerm: {
      const { termKey } = parseRequest(removeCustomTermRequestSchema, payload)
      return removeCustomTerm(deps.db, termKey)
    }
    case IPC_CHANNELS.preflightImportCustomTerms: {
      parseRequest(emptyRequestSchema, payload)
      if (deps.pickCustomLexiconFile === undefined) {
        throw new AppError('INTERNAL_ERROR', '无法打开词库文件选择器，请重试。')
      }
      const picked = await deps.pickCustomLexiconFile()
      if (picked.canceled) return picked
      return importCustomTermsFromFile(deps.db, picked.path, deps.now())
    }
    case IPC_CHANNELS.preflightStartCheck: {
      const { workId } = parseRequest(preflightStartCheckRequestSchema, payload)
      return startPreflightCheck(deps.db, workId, deps.now())
    }
    case IPC_CHANNELS.preflightGetCheck: {
      const { jobId } = parseRequest(preflightJobIdRequestSchema, payload)
      return getPreflightCheck(jobId)
    }
    case IPC_CHANNELS.preflightCancelCheck: {
      const { jobId } = parseRequest(preflightJobIdRequestSchema, payload)
      return cancelPreflightCheck(jobId)
    }
    case IPC_CHANNELS.aiProvidersList:
      parseRequest(emptyRequestSchema, payload)
      return listAiProviders(deps.db)
    case IPC_CHANNELS.aiProvidersSave: {
      const input = parseRequest(aiProviderSaveRequestSchema, payload)
      return saveAiProvider(deps.db, input, deps.now())
    }
    case IPC_CHANNELS.aiProvidersRemove: {
      const { id } = parseRequest(aiGenerationIdRequestSchema, payload)
      return removeAiProvider(deps.db, id, deps.now())
    }
    case IPC_CHANNELS.aiProvidersSetActive: {
      const { id } = parseRequest(aiGenerationIdRequestSchema, payload)
      return setActiveAiProvider(deps.db, id, deps.now())
    }
    case IPC_CHANNELS.aiProvidersTest: {
      const input = parseRequest(aiProviderTestRequestSchema, payload)
      if (deps.aiRuntime === undefined) throw new AppError('AI_REQUEST_FAILED', 'AI 运行时暂不可用，请重试。')
      return deps.aiRuntime.testProvider(input)
    }
    case IPC_CHANNELS.aiTemplatesList:
      parseRequest(emptyRequestSchema, payload)
      return listAiTemplates(deps.db)
    case IPC_CHANNELS.aiTemplatesCreate: {
      const input = parseRequest(aiTemplateInputSchema, payload)
      return createAiTemplate(deps.db, input, deps.now())
    }
    case IPC_CHANNELS.aiTemplatesUpdate: {
      const { id, input } = parseRequest(aiTemplateUpdateRequestSchema, payload)
      return updateAiTemplate(deps.db, id, input, deps.now())
    }
    case IPC_CHANNELS.aiTemplatesRemove: {
      const { id } = parseRequest(aiGenerationIdRequestSchema, payload)
      return removeAiTemplate(deps.db, id)
    }
    case IPC_CHANNELS.aiPrepare: {
      const request = parseRequest(aiPrepareRequestSchema, payload)
      if (deps.aiRuntime === undefined) throw new AppError('AI_NOT_CONFIGURED', 'AI 运行时暂不可用，请重试。')
      return deps.aiRuntime.prepare(request)
    }
    case IPC_CHANNELS.aiStart: {
      const request = parseRequest(aiStartRequestSchema, payload)
      if (deps.aiRuntime === undefined) throw new AppError('AI_NOT_CONFIGURED', 'AI 运行时暂不可用，请重试。')
      return deps.aiRuntime.start(request)
    }
    case IPC_CHANNELS.aiCancel: {
      const { requestId } = parseRequest(aiRequestIdSchema, payload)
      if (deps.aiRuntime === undefined) return { cancelled: false }
      return deps.aiRuntime.cancel(requestId)
    }
    case IPC_CHANNELS.aiHistoryList: {
      const { workId } = parseRequest(aiHistoryBucketRequestSchema, payload)
      return listAiHistory(deps.db, workId)
    }
    case IPC_CHANNELS.aiHistoryGet: {
      const { id } = parseRequest(aiGenerationIdRequestSchema, payload)
      return getAiHistoryDetail(deps.db, id)
    }
    case IPC_CHANNELS.aiHistoryDelete: {
      const { id } = parseRequest(aiGenerationIdRequestSchema, payload)
      return deleteAiHistory(deps.db, id)
    }
    case IPC_CHANNELS.aiHistoryClear: {
      const { workId } = parseRequest(aiHistoryBucketRequestSchema, payload)
      return clearAiHistory(deps.db, workId)
    }
    case IPC_CHANNELS.aiApplyCommit: {
      const request = parseRequest(aiApplyCommitRequestSchema, payload)
      return commitAiApplication(deps.db, request, deps.now())
    }
    case IPC_CHANNELS.aiApplyPrepareRevert: {
      const { id } = parseRequest(aiGenerationIdRequestSchema, payload)
      return prepareAiRevert(deps.db, id)
    }
    case IPC_CHANNELS.aiApplyCommitRevert: {
      const request = parseRequest(aiCommitRevertRequestSchema, payload)
      return commitAiRevert(deps.db, request, deps.now())
    }
    case 'story:overview': {
      const { workId } = parseRequest(storyWorkIdSchema, payload)
      return getStoryOverview(deps.db, workId)
    }
    case 'story:entries:list': {
      const { workId } = parseRequest(storyWorkIdSchema, payload)
      return listStoryEntries(deps.db, workId)
    }
    case 'story:entries:create': {
      const input = parseRequest(storyEntryInputSchema, payload) as Parameters<typeof createStoryEntry>[1]
      return createStoryEntry(deps.db, input, deps.now())
    }
    case 'story:entries:update': {
      const { id, expectedVersion, input } = parseRequest(storyEntryUpdateSchema, payload)
      return updateStoryEntry(deps.db, id, expectedVersion, input as Parameters<typeof createStoryEntry>[1], deps.now())
    }
    case 'story:entries:status': {
      const { id, expectedVersion, action } = parseRequest(storyEntryStatusSchema, payload)
      return setStoryEntryStatus(deps.db, id, expectedVersion, action, deps.now())
    }
    case 'story:entries:revisions': {
      const { entryId } = parseRequest(storyEntryRevisionListSchema, payload)
      return listStoryEntryRevisions(deps.db, entryId)
    }
    case 'story:proposals:list': {
      const { workId, status } = parseRequest(storyProposalsListSchema, payload)
      return listStoryProposals(deps.db, workId, status)
    }
    case 'story:proposals:resolve': {
      const { ids, decision } = parseRequest(storyProposalResolveSchema, payload)
      return resolveStoryProposals(deps.db, ids, decision, deps.now())
    }
    case 'story:audit:run': {
      const { workId, chapterIds, skill } = parseRequest(storyAuditRunSchema, payload)
      return runLocalStoryAudit(deps.db, workId, chapterIds, deps.now(), skill)
    }
    case 'story:reports:list': {
      const { workId } = parseRequest(storyWorkIdSchema, payload)
      return listStoryReports(deps.db, workId)
    }
    case 'story:findings:status': {
      const { id, status, note } = parseRequest(storyFindingStatusSchema, payload)
      return updateStoryFindingStatus(deps.db, id, status, note, deps.now())
    }
    case 'story:summaries:list': {
      const { workId } = parseRequest(storyWorkIdSchema, payload)
      return listStorySummaries(deps.db, workId)
    }
    case 'story:summaries:save': {
      const input = parseRequest(storySummarySaveSchema, payload)
      return saveStorySummary(deps.db, input, deps.now())
    }
    case 'story:summaries:deleteDraft': {
      const { id } = parseRequest(storyIdSchema, payload)
      return deleteStorySummaryDraft(deps.db, id)
    }
    case 'story:summaries:adopt': {
      const { id } = parseRequest(storyIdSchema, payload)
      return adoptStorySummaryDraft(deps.db, id, deps.now())
    }
    case 'story:voice:list': {
      const { workId } = parseRequest(storyWorkIdSchema, payload)
      return listStoryVoiceProfiles(deps.db, workId)
    }
    case 'story:voice:save': {
      const input = parseRequest(storyVoiceSaveSchema, payload)
      return saveStoryVoiceProfile(deps.db, input as Parameters<typeof saveStoryVoiceProfile>[1], deps.now())
    }
    case 'story:voice:addSample': {
      const input = parseRequest(storyVoiceSampleAddSchema, payload)
      return addStoryVoiceSample(deps.db, input, deps.now())
    }
    case 'story:voice:removeSample': {
      const { id } = parseRequest(storyVoiceSampleRemoveSchema, payload)
      return removeStoryVoiceSample(deps.db, id)
    }
    case 'story:commitments:list': {
      const { workId } = parseRequest(storyWorkIdSchema, payload)
      return listStoryCommitments(deps.db, workId)
    }
    case 'story:commitments:save': {
      const input = parseRequest(storyCommitmentSaveSchema, payload)
      return saveStoryCommitment(deps.db, input, deps.now())
    }
    case 'story:commitments:addEvidence': {
      const input = parseRequest(storyCommitmentEvidenceAddSchema, payload)
      return addStoryCommitmentEvidence(deps.db, input, deps.now())
    }
    case 'story:commitments:removeEvidence': {
      const { id } = parseRequest(storyCommitmentEvidenceRemoveSchema, payload)
      return removeStoryCommitmentEvidence(deps.db, id)
    }
    case 'story:runs:prepare': {
      if (deps.storyRuntime === undefined) throw new AppError('AI_NOT_CONFIGURED', '故事圣经 AI 运行时暂不可用。')
      const input = parseRequest(storyRunRequestSchema, payload) as StoryRunRequest
      return deps.storyRuntime.prepare(input)
    }
    case 'story:runs:start': {
      if (deps.storyRuntime === undefined) throw new AppError('AI_NOT_CONFIGURED', '故事圣经 AI 运行时暂不可用。')
      const input = parseRequest(storyRunStartSchema, payload)
      return deps.storyRuntime.start(input)
    }
    case 'story:runs:cancel': {
      const { runId } = parseRequest(storyRunIdSchema, payload)
      return deps.storyRuntime?.cancel(runId) ?? false
    }
    case 'story:providers:get': {
      if (deps.storyRuntime === undefined) throw new AppError('AI_NOT_CONFIGURED', '故事圣经 AI 运行时暂不可用。')
      return deps.storyRuntime.providerConfig()
    }
    case 'story:providers:setTask': {
      if (deps.storyRuntime === undefined) throw new AppError('AI_NOT_CONFIGURED', '故事圣经 AI 运行时暂不可用。')
      const { providerId } = parseRequest(storyTaskProviderSchema, payload)
      return deps.storyRuntime.setTaskProvider(providerId)
    }
    case IPC_CHANNELS.coCreationInvoke: {
      const request = parseRequest(creationInvokeRequestSchema, payload)
      return handleCreationRequest(deps.db, request, deps.now(), deps.creationRuntime)
    }
    case IPC_CHANNELS.agentInvoke: {
      if (deps.agentRuntime === undefined) throw new AppError('AI_NOT_CONFIGURED', '星尘助手暂不可用。')
      return handleAgentRequest({ runtime: deps.agentRuntime, db: deps.db }, payload)
    }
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
