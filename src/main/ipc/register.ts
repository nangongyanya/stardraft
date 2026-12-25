import { ipcMain, type BrowserWindow, type IpcMainEvent, type IpcMainInvokeEvent } from 'electron'
import { IPC_CHANNELS } from '@shared/ipc'
import type { Result } from '@shared/types'
import { failureResult } from './envelope'

const INVOKE_CHANNELS = [
  IPC_CHANNELS.appBootstrap,
  IPC_CHANNELS.appStartupStatus,
  IPC_CHANNELS.appInviteStatus,
  IPC_CHANNELS.appRedeemInvite,
  IPC_CHANNELS.appOpenDataDir,
  IPC_CHANNELS.appCopyDataDirPath,
  IPC_CHANNELS.appCopyText,
  IPC_CHANNELS.worksList,
  IPC_CHANNELS.worksCreate,
  IPC_CHANNELS.worksUpdate,
  IPC_CHANNELS.worksDelete,
  IPC_CHANNELS.workspaceGet,
  IPC_CHANNELS.workspaceMarkChapterOpened,
  IPC_CHANNELS.chaptersGet,
  IPC_CHANNELS.chaptersCreate,
  IPC_CHANNELS.chaptersSaveDraft,
  IPC_CHANNELS.chaptersRename,
  IPC_CHANNELS.chaptersDelete,
  IPC_CHANNELS.chaptersReorder,
  IPC_CHANNELS.chaptersMove,
  IPC_CHANNELS.chaptersSetStatus,
  IPC_CHANNELS.outlinesSaveWork,
  IPC_CHANNELS.outlinesSaveChapter,
  IPC_CHANNELS.volumesCreate,
  IPC_CHANNELS.volumesRename,
  IPC_CHANNELS.volumesDelete,
  IPC_CHANNELS.volumesReorder,
  IPC_CHANNELS.settingsSetTheme,
  IPC_CHANNELS.settingsSetTypography,
  IPC_CHANNELS.settingsSetDailyGoal,
  IPC_CHANNELS.settingsSetWritingRhythm,
  IPC_CHANNELS.settingsSetTourProgress,
  IPC_CHANNELS.appearanceUpsertTheme,
  IPC_CHANNELS.appearanceDeleteTheme,
  IPC_CHANNELS.appearanceSetActiveTheme,
  IPC_CHANNELS.appearanceThemeFile,
  IPC_CHANNELS.appearanceImportFont,
  IPC_CHANNELS.appearanceRenameFont,
  IPC_CHANNELS.appearanceDeleteFont,
  IPC_CHANNELS.writingBeginSession,
  IPC_CHANNELS.writingHeartbeat,
  IPC_CHANNELS.writingEndSession,
  IPC_CHANNELS.rhythmPomodoro,
  IPC_CHANNELS.statsGetWritingTime,
  IPC_CHANNELS.statsExportWritingTime,
  IPC_CHANNELS.statsClearWritingTime,
  IPC_CHANNELS.batchReplacePreview,
  IPC_CHANNELS.batchReplacePrepare,
  IPC_CHANNELS.batchReplaceApplyChunk,
  IPC_CHANNELS.batchReplaceUndo,
  IPC_CHANNELS.statsGetToday,
  IPC_CHANNELS.snapshotsList,
  IPC_CHANNELS.snapshotsGet,
  IPC_CHANNELS.snapshotsCreateManual,
  IPC_CHANNELS.snapshotsRestore,
  IPC_CHANNELS.trashList,
  IPC_CHANNELS.trashRestore,
  IPC_CHANNELS.trashDeleteForever,
  IPC_CHANNELS.trashEmpty,
  IPC_CHANNELS.backupsList,
  IPC_CHANNELS.backupsCreateManual,
  IPC_CHANNELS.backupsRestore,
  IPC_CHANNELS.exportRun,
  IPC_CHANNELS.exportRunFiles,
  IPC_CHANNELS.exportRevealLast,
  IPC_CHANNELS.importsPick,
  IPC_CHANNELS.importsPreview,
  IPC_CHANNELS.importsPreviewEdit,
  IPC_CHANNELS.importsCommit,
  IPC_CHANNELS.importsCancel,
  IPC_CHANNELS.workPackagesExport,
  IPC_CHANNELS.workPackagesPick,
  IPC_CHANNELS.workPackagesCommit,
  IPC_CHANNELS.workPackagesCancel,
  IPC_CHANNELS.plotThreadsList,
  IPC_CHANNELS.plotThreadsGet,
  IPC_CHANNELS.plotThreadsListForChapter,
  IPC_CHANNELS.plotThreadsCreate,
  IPC_CHANNELS.plotThreadsUpdate,
  IPC_CHANNELS.plotThreadsDelete,
  IPC_CHANNELS.searchQuery,
  IPC_CHANNELS.searchRebuild,
  IPC_CHANNELS.settingLibraryListEntities,
  IPC_CHANNELS.settingLibraryGetEntity,
  IPC_CHANNELS.settingLibraryCreateEntity,
  IPC_CHANNELS.settingLibraryUpdateEntity,
  IPC_CHANNELS.settingLibraryDeleteEntity,
  IPC_CHANNELS.settingLibraryListRelationships,
  IPC_CHANNELS.settingLibraryCreateRelationship,
  IPC_CHANNELS.settingLibraryUpdateRelationship,
  IPC_CHANNELS.settingLibraryDeleteRelationship,
  IPC_CHANNELS.settingLibraryListTimeline,
  IPC_CHANNELS.settingLibraryCreateTimelineEvent,
  IPC_CHANNELS.settingLibraryUpdateTimelineEvent,
  IPC_CHANNELS.settingLibraryDeleteTimelineEvent,
  IPC_CHANNELS.settingLibraryReorderTimelineEvents,
  IPC_CHANNELS.settingLibraryListForChapter,
  IPC_CHANNELS.settingLibraryUploadAvatar,
  IPC_CHANNELS.settingLibraryClearAvatar,
  IPC_CHANNELS.settingLibrarySetEntityChapterLink,
  IPC_CHANNELS.settingLibrarySetTimelineChapterLink,
  IPC_CHANNELS.worksCreateFromTemplate,
  IPC_CHANNELS.materialsList,
  IPC_CHANNELS.materialsGet,
  IPC_CHANNELS.materialsCreate,
  IPC_CHANNELS.materialsUpdate,
  IPC_CHANNELS.materialsDelete,
  IPC_CHANNELS.preflightListCustomTerms,
  IPC_CHANNELS.preflightAddCustomTerm,
  IPC_CHANNELS.preflightRemoveCustomTerm,
  IPC_CHANNELS.preflightImportCustomTerms,
  IPC_CHANNELS.preflightStartCheck,
  IPC_CHANNELS.preflightGetCheck,
  IPC_CHANNELS.preflightCancelCheck,
  IPC_CHANNELS.statsGetWritingStats,
  IPC_CHANNELS.aiProvidersList,
  IPC_CHANNELS.aiProvidersSave,
  IPC_CHANNELS.aiProvidersRemove,
  IPC_CHANNELS.aiProvidersSetActive,
  IPC_CHANNELS.aiProvidersTest,
  IPC_CHANNELS.aiTemplatesList,
  IPC_CHANNELS.aiTemplatesCreate,
  IPC_CHANNELS.aiTemplatesUpdate,
  IPC_CHANNELS.aiTemplatesRemove,
  IPC_CHANNELS.aiPrepare,
  IPC_CHANNELS.aiStart,
  IPC_CHANNELS.aiCancel,
  IPC_CHANNELS.aiHistoryList,
  IPC_CHANNELS.aiHistoryGet,
  IPC_CHANNELS.aiHistoryDelete,
  IPC_CHANNELS.aiHistoryClear,
  IPC_CHANNELS.aiApplyCommit,
  IPC_CHANNELS.aiApplyPrepareRevert,
  IPC_CHANNELS.aiApplyCommitRevert,
  IPC_CHANNELS.appOpenRepository,
  IPC_CHANNELS.settingsMarkOnboardingSeen,
  IPC_CHANNELS.sampleGet,
  IPC_CHANNELS.sampleCreate,
  IPC_CHANNELS.updatesStatus,
  IPC_CHANNELS.updatesCheck,
  IPC_CHANNELS.updatesDownload,
  IPC_CHANNELS.updatesCancelDownload,
  IPC_CHANNELS.updatesInstall,
  IPC_CHANNELS.storyOverview,
  IPC_CHANNELS.storyEntriesList,
  IPC_CHANNELS.storyEntryCreate,
  IPC_CHANNELS.storyEntryUpdate,
  IPC_CHANNELS.storyEntryStatus,
  IPC_CHANNELS.storyProposalsList,
  IPC_CHANNELS.storyProposalsResolve,
  IPC_CHANNELS.storyAuditRun,
  IPC_CHANNELS.storyReportsList,
  IPC_CHANNELS.storyFindingStatus,
  IPC_CHANNELS.storySummariesList,
  IPC_CHANNELS.storySummarySave,
  IPC_CHANNELS.storySummaryDeleteDraft,
  IPC_CHANNELS.storySummaryAdopt,
  IPC_CHANNELS.storyVoiceList,
  IPC_CHANNELS.storyVoiceSave,
  IPC_CHANNELS.storyVoiceSampleAdd,
  IPC_CHANNELS.storyVoiceSampleRemove,
  IPC_CHANNELS.storyRunStart,
  IPC_CHANNELS.storyRunPrepare,
  IPC_CHANNELS.storyRunCancel,
  IPC_CHANNELS.storyEntryRevisions,
  IPC_CHANNELS.storyCommitmentsList,
  IPC_CHANNELS.storyCommitmentSave,
  IPC_CHANNELS.storyCommitmentEvidenceAdd,
  IPC_CHANNELS.storyCommitmentEvidenceRemove,
  IPC_CHANNELS.storyProvidersGet,
  IPC_CHANNELS.storyProvidersSetTask,
  IPC_CHANNELS.coCreationInvoke,
  IPC_CHANNELS.agentInvoke,
] as const

const UNAUTHORIZED: Result<never> = failureResult({
  code: 'VALIDATION_FAILED',
  message: '未授权的调用来源。',
})

export interface RegisterIpcOptions {
  getWindow: () => BrowserWindow | null
  invoke: (channel: string, payload: unknown) => Promise<Result<unknown>>
  onAllowClose: () => void
  onCancelClose: () => void
  onQuit: () => void
}

export function registerIpcHandlers(options: RegisterIpcOptions): void {
  const trusted = (event: IpcMainInvokeEvent | IpcMainEvent): boolean => {
    const window = options.getWindow()
    return window !== null && !window.isDestroyed() && event.sender.id === window.webContents.id
  }

  for (const channel of INVOKE_CHANNELS) {
    ipcMain.handle(channel, async (event, payload: unknown): Promise<Result<unknown>> => {
      if (!trusted(event)) return UNAUTHORIZED
      return options.invoke(channel, payload)
    })
  }

  ipcMain.on(IPC_CHANNELS.appAllowClose, (event) => {
    if (trusted(event)) options.onAllowClose()
  })
  ipcMain.on(IPC_CHANNELS.appCancelClose, (event) => {
    if (trusted(event)) options.onCancelClose()
  })
  ipcMain.on(IPC_CHANNELS.appQuit, (event) => {
    if (trusted(event)) options.onQuit()
  })
}

export function trustedInvokeChannels(): readonly string[] {
  return INVOKE_CHANNELS
}
