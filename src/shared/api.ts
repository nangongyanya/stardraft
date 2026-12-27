import type { CreationApi, CreationProviderConfig } from './creation'
import type { AgentEvent, AgentRunView, AgentSendResult, AgentSessionView } from './agent'
import type { AgentProviderStatus, AgentSessionDetail } from './agentSchemas'
import type {
  AiApplyCommitRequest,
  AiCommitRevertRequest,
  AiHistoryDetail,
  AiHistorySummary,
  AiPreparedGeneration,
  AiPrepareRequest,
  AiProviderSaveRequest,
  AiProviderSummary,
  AiProviderTestRequest,
  AiProviderTestResult,
  BatchReplaceApplyRequest,
  BatchReplaceApplyResult,
  BatchReplacePrepareResult,
  BatchReplacePreviewRequest,
  BatchReplacePreviewResult,
  BatchReplaceUndoResult,
  AiRevertPlan,
  AiStartRequest,
  AiStarted,
  AiStreamEvent,
  AiTemplate,
  AiTemplateInput,
  BackupSummary,
  BootstrapData,
  CharacterRelationship,
  ChapterStatus,
  ChapterContent,
  ExportOutcome,
  ExportRequest,
  CreateCharacterRelationshipRequest,
  CreateSettingEntityRequest,
  CreateTimelineEventRequest,
  CustomTerm,
  CustomTermAddResult,
  ImportCommitRequest,
  ImportCommitResult,
  ImportPickResult,
  ImportPreviewEditRequest,
  ImportPreviewRequest,
  ImportPreviewResult,
  ChapterMoveRequest,
  ChapterMoveResult,
  ExportFilesOutcome,
  ExportFilesRequest,
  ExportProgress,
  PlotThreadCreateRequest,
  PlotThreadDetail,
  PlotThreadListRequest,
  PlotThreadSummary,
  PlotThreadUpdateRequest,
  LexiconImportResult,
  Material,
  MaterialInput,
  MaterialListRequest,
  MaterialListResult,
  PreflightJobState,
  Result,
  SaveDraftRequest,
  SaveDraftResult,
  SnapshotDetail,
  SnapshotMeta,
  SnapshotRestoreResult,
  SearchQueryRequest,
  SearchQueryResult,
  SearchRebuildResult,
  SettingEntityDetail,
  SettingEntitySummary,
  SettingLibraryChapterLookup,
  StartupStatus,
  InviteStatus,
  Theme,
  TodayStats,
  TrashItem,
  TrashItemType,
  TrashRestoreResult,
  TypographySettings,
  TimelineEvent,
  UpdateCharacterRelationshipRequest,
  UpdateSettingEntityRequest,
  UpdateTimelineEventRequest,
  UpdateStatus,
  WorkInput,
  WorkPackagePickResult,
  WorkTemplateId,
  WorkSummary,
  WorkTree,
  WritingStatsView,
} from './types'
import type {
  StoryCommitmentView, StoryEntryInput, StoryEntryRevisionView, StoryEntryView, StoryFindingView, StoryOverview, StoryProposalView, StoryReportView,
  StoryRunEvent, StoryRunPrepareView, StoryRunRequest, StoryRunView, StorySummaryView, StoryVoiceProfileView,
} from './story'
import type {
  AppearanceSettings,
  AppearanceTheme,
  AppearanceThemeInput,
  ImportedFont,
  RhythmSnapshot,
  ThemeFileOutcome,
  TourProgressDto,
  TourSettings,
  WritingRhythmSettings,
  WritingTimeStatsView,
} from './types'
import type { SampleWork } from '@core/sample-work'

export interface AgentApi {
  sessions: {
    create(input: { workId: string | null; title?: string }): Promise<Result<AgentSessionView>>
    list(workId: string | null): Promise<Result<AgentSessionView[]>>
    get(sessionId: string): Promise<Result<AgentSessionDetail>>
    rename(sessionId: string, title: string): Promise<Result<AgentSessionView>>
    delete(sessionId: string): Promise<Result<null>>
    clearAll(workId: string | null): Promise<Result<null>>
  }
  messages: {
    send(input: { sessionId: string; text: string; viewLabel?: string | null }): Promise<Result<AgentSendResult>>
  }
  runs: {
    get(runId: string): Promise<Result<AgentRunView>>
    list(sessionId: string): Promise<Result<AgentRunView[]>>
    confirm(runId: string): Promise<Result<AgentRunView>>
    confirmStep(input: { runId: string; stepId: string; approve: boolean }): Promise<Result<null>>
    cancel(runId: string): Promise<Result<AgentRunView>>
    rollback(runId: string): Promise<Result<AgentRunView>>
    answer(input: { runId: string; field: string; value: string }): Promise<Result<{ planned: boolean }>>
    revalidate(input: { runId: string; edits: Array<{ seq: number; args: Record<string, unknown> }> }): Promise<Result<AgentRunView>>
    retryStep(input: { runId: string; stepId: string }): Promise<Result<null>>
    skipStep(input: { runId: string; stepId: string }): Promise<Result<null>>
    resume(runId: string): Promise<Result<null>>
    stop(runId: string): Promise<Result<null>>
  }
  providers: { status(): Promise<Result<AgentProviderStatus>> }
  onEvent(listener: (event: AgentEvent) => void): () => void
}

export interface StardraftApi {
  bootstrap(): Promise<Result<BootstrapData>>
  works: {
    list(): Promise<Result<WorkSummary[]>>
    create(input: WorkInput): Promise<Result<WorkTree>>
    createFromTemplate(input: WorkInput, templateId: WorkTemplateId): Promise<Result<WorkTree>>
    update(workId: string, input: WorkInput): Promise<Result<WorkSummary>>
    delete(workId: string): Promise<Result<null>>
  }
  workspace: {
    get(workId: string): Promise<Result<WorkTree>>
    markChapterOpened(workId: string, chapterId: string): Promise<Result<null>>
  }
  chapters: {
    get(chapterId: string): Promise<Result<ChapterContent>>
    create(volumeId: string): Promise<Result<WorkTree>>
    saveDraft(request: SaveDraftRequest): Promise<Result<SaveDraftResult>>
    rename(chapterId: string, title: string): Promise<Result<WorkTree>>
    delete(chapterId: string): Promise<Result<WorkTree>>
    reorder(volumeId: string, orderedChapterIds: string[]): Promise<Result<WorkTree>>
    move(request: ChapterMoveRequest): Promise<Result<ChapterMoveResult>>
    setStatus(chapterId: string, status: ChapterStatus): Promise<Result<WorkTree>>
  }
  outlines: {
    saveWork(workId: string, text: string, expectedText?: string): Promise<Result<WorkTree>>
    saveChapter(chapterId: string, text: string, expectedText?: string): Promise<Result<WorkTree>>
  }
  batchReplace: {
    preview(request: BatchReplacePreviewRequest): Promise<Result<BatchReplacePreviewResult>>
    prepare(workId: string): Promise<Result<BatchReplacePrepareResult>>
    applyChunk(request: BatchReplaceApplyRequest): Promise<Result<BatchReplaceApplyResult>>
    undo(batchId: string): Promise<Result<BatchReplaceUndoResult>>
  }
  volumes: {
    create(workId: string): Promise<Result<WorkTree>>
    rename(volumeId: string, title: string): Promise<Result<WorkTree>>
    delete(volumeId: string): Promise<Result<WorkTree>>
    reorder(workId: string, orderedVolumeIds: string[]): Promise<Result<WorkTree>>
  }
  settings: {
    setTheme(theme: Theme): Promise<Result<{ theme: Theme }>>
    setTypography(typography: TypographySettings): Promise<Result<TypographySettings>>
    setDailyGoal(dailyGoal: number | null): Promise<Result<{ dailyGoal: number | null }>>
    markOnboardingSeen(): Promise<Result<boolean>>
    /** v1.6 写作节律（提醒 / 番茄钟 / 悬浮条开关）。 */
    setWritingRhythm(settings: WritingRhythmSettings): Promise<Result<WritingRhythmSettings>>
    /** v1.6 引导进度（base / advanced）。 */
    setTourProgress(tour: 'base' | 'advanced', progress: TourProgressDto): Promise<Result<TourSettings>>
  }
  /** v1.6 主题与字体。 */
  appearance: {
    upsertTheme(input: AppearanceThemeInput): Promise<Result<AppearanceTheme>>
    deleteTheme(id: string): Promise<Result<AppearanceSettings>>
    setActiveTheme(
      id: string | null,
    ): Promise<Result<{ appearance: AppearanceSettings; typography: TypographySettings }>>
    themeFile(request: {
      action: 'import' | 'export'
      id?: string | null
      mode?: 'overwrite' | 'duplicate'
    }): Promise<Result<ThemeFileOutcome>>
    importFont(): Promise<Result<{ font: ImportedFont; appearance: AppearanceSettings }>>
    renameFont(id: string, name: string): Promise<Result<AppearanceSettings>>
    deleteFont(
      id: string,
    ): Promise<Result<{ appearance: AppearanceSettings; typography: TypographySettings }>>
  }
  /** v1.6 写作节律运行时（计时真相在主进程）。 */
  writing: {
    beginSession(workId: string): Promise<Result<RhythmSnapshot>>
    heartbeat(workId: string, chapterId: string | null): Promise<Result<RhythmSnapshot>>
    endSession(): Promise<Result<null>>
    pomodoro(action: 'start' | 'pause' | 'resume' | 'skip' | 'stop'): Promise<Result<RhythmSnapshot>>
    onTick(listener: (snapshot: RhythmSnapshot) => void): () => void
  }
  sample: {
    get(): Promise<Result<SampleWork>>
    create(): Promise<Result<WorkTree>>
  }
  updates: {
    status(): Promise<Result<UpdateStatus>>
    check(): Promise<Result<UpdateStatus>>
    download(): Promise<Result<UpdateStatus>>
    cancelDownload(): Promise<Result<UpdateStatus>>
    install(): Promise<Result<UpdateStatus>>
    onEvent(listener: (status: UpdateStatus) => void): () => void
  }
  stats: {
    getToday(): Promise<Result<TodayStats>>
    getWritingStats(anchorDay: string | null): Promise<Result<WritingStatsView>>
    /** v1.6 写作时长口径（与字数口径并列，不混算）。 */
    getWritingTime(anchorDay: string | null): Promise<Result<WritingTimeStatsView>>
    exportWritingTime(): Promise<Result<{ path: string | null; rows: number }>>
    clearWritingTime(): Promise<Result<{ deleted: number }>>
  }
  snapshots: {
    list(chapterId: string): Promise<Result<SnapshotMeta[]>>
    get(snapshotId: string): Promise<Result<SnapshotDetail>>
    createManual(chapterId: string, note?: string | null): Promise<Result<SnapshotMeta>>
    restore(snapshotId: string): Promise<Result<SnapshotRestoreResult>>
  }
  trash: {
    list(): Promise<Result<TrashItem[]>>
    restore(itemType: TrashItemType, itemId: string): Promise<Result<TrashRestoreResult>>
    deleteForever(itemType: TrashItemType, itemId: string): Promise<Result<null>>
    empty(): Promise<Result<null>>
  }
  backups: {
    list(): Promise<Result<BackupSummary[]>>
    createManual(): Promise<Result<BackupSummary>>
    restore(backupId: string): Promise<Result<null>>
  }
  exports: {
    run(request: ExportRequest): Promise<Result<ExportOutcome>>
    revealLast(): Promise<Result<null>>
    runFiles(request: ExportFilesRequest): Promise<Result<ExportFilesOutcome>>
    onProgress(listener: (progress: ExportProgress) => void): () => void
  }
  imports: {
    pickFiles(): Promise<Result<ImportPickResult>>
    preview(request: ImportPreviewRequest): Promise<Result<ImportPreviewResult>>
    previewEdit(request: ImportPreviewEditRequest): Promise<Result<ImportPreviewResult>>
    commit(request: ImportCommitRequest): Promise<Result<ImportCommitResult>>
    cancel(batchId: string): Promise<Result<null>>
  }
  workPackages: {
    export(workId: string, format?: 'package' | 'readable'): Promise<Result<ExportOutcome>>
    pick(): Promise<Result<WorkPackagePickResult>>
    commit(batchId: string): Promise<Result<WorkSummary>>
    cancel(batchId: string): Promise<Result<null>>
  }
  plotThreads: {
    list(request: PlotThreadListRequest): Promise<Result<PlotThreadSummary[]>>
    get(threadId: string): Promise<Result<PlotThreadDetail>>
    listForChapter(chapterId: string): Promise<Result<PlotThreadSummary[]>>
    create(request: PlotThreadCreateRequest): Promise<Result<PlotThreadDetail>>
    update(request: PlotThreadUpdateRequest): Promise<Result<PlotThreadDetail>>
    delete(threadId: string): Promise<Result<null>>
  }
  search: {
    query(request: SearchQueryRequest): Promise<Result<SearchQueryResult>>
    rebuild(): Promise<Result<SearchRebuildResult>>
  }
  settingLibrary: {
    listEntities(workId: string): Promise<Result<SettingEntitySummary[]>>
    getEntity(entityId: string): Promise<Result<SettingEntityDetail>>
    createEntity(request: CreateSettingEntityRequest): Promise<Result<SettingEntityDetail>>
    updateEntity(request: UpdateSettingEntityRequest): Promise<Result<SettingEntityDetail>>
    deleteEntity(entityId: string): Promise<Result<null>>
    listRelationships(workId: string): Promise<Result<CharacterRelationship[]>>
    createRelationship(request: CreateCharacterRelationshipRequest): Promise<Result<CharacterRelationship>>
    updateRelationship(request: UpdateCharacterRelationshipRequest): Promise<Result<CharacterRelationship>>
    deleteRelationship(relationshipId: string): Promise<Result<null>>
    listTimeline(workId: string): Promise<Result<TimelineEvent[]>>
    createTimelineEvent(request: CreateTimelineEventRequest): Promise<Result<TimelineEvent>>
    updateTimelineEvent(request: UpdateTimelineEventRequest): Promise<Result<TimelineEvent>>
    deleteTimelineEvent(eventId: string): Promise<Result<null>>
    reorderTimelineEvents(workId: string, orderedEventIds: string[]): Promise<Result<TimelineEvent[]>>
    listForChapter(chapterId: string): Promise<Result<SettingLibraryChapterLookup>>
    uploadAvatar(entityId: string): Promise<Result<SettingEntityDetail | null>>
    clearAvatar(entityId: string): Promise<Result<SettingEntityDetail>>
    setEntityChapterLink(request: {
      entityId: string
      chapterId: string
      linked: boolean
    }): Promise<Result<SettingEntityDetail>>
    setTimelineChapterLink(request: {
      eventId: string
      chapterId: string
      linked: boolean
    }): Promise<Result<TimelineEvent>>
  }
  materials: {
    list(request?: MaterialListRequest): Promise<Result<MaterialListResult>>
    get(id: string): Promise<Result<Material>>
    create(input: MaterialInput): Promise<Result<Material>>
    update(id: string, input: MaterialInput): Promise<Result<Material>>
    delete(id: string): Promise<Result<null>>
  }
  preflight: {
    listCustomTerms(): Promise<Result<CustomTerm[]>>
    addCustomTerm(term: string): Promise<Result<CustomTermAddResult>>
    removeCustomTerm(termKey: string): Promise<Result<{ removed: boolean }>>
    importCustomTerms(): Promise<Result<LexiconImportResult>>
    startCheck(workId: string): Promise<Result<{ jobId: string; totalChapters: number }>>
    getCheck(jobId: string): Promise<Result<PreflightJobState>>
    cancelCheck(jobId: string): Promise<Result<{ cancelled: boolean }>>
  }
  ai: {
    providers: {
      list(): Promise<Result<AiProviderSummary[]>>
      save(input: AiProviderSaveRequest): Promise<Result<AiProviderSummary>>
      remove(id: string): Promise<Result<null>>
      setActive(id: string): Promise<Result<AiProviderSummary>>
      test(input: AiProviderTestRequest): Promise<Result<AiProviderTestResult>>
    }
    templates: {
      list(): Promise<Result<AiTemplate[]>>
      create(input: AiTemplateInput): Promise<Result<AiTemplate>>
      update(id: string, input: AiTemplateInput): Promise<Result<AiTemplate>>
      remove(id: string): Promise<Result<null>>
    }
    prepare(request: AiPrepareRequest): Promise<Result<AiPreparedGeneration>>
    start(request: AiStartRequest): Promise<Result<AiStarted>>
    cancel(requestId: string): Promise<Result<{ cancelled: boolean }>>
    onEvent(listener: (event: AiStreamEvent) => void): () => void
    history: {
      list(workId: string | null): Promise<Result<AiHistorySummary[]>>
      get(id: string): Promise<Result<AiHistoryDetail>>
      delete(id: string): Promise<Result<null>>
      clear(workId: string | null): Promise<Result<{ deleted: number }>>
    }
    apply: {
      commit(request: AiApplyCommitRequest): Promise<Result<AiHistoryDetail>>
      prepareRevert(generationId: string): Promise<Result<AiRevertPlan>>
      commitRevert(request: AiCommitRevertRequest): Promise<Result<AiHistoryDetail>>
    }
  }
  storyBible: {
    overview(workId: string): Promise<Result<StoryOverview>>
    entries: {
      list(workId: string): Promise<Result<StoryEntryView[]>>
      create(input: StoryEntryInput): Promise<Result<StoryEntryView>>
      update(id: string, expectedVersion: number, input: StoryEntryInput): Promise<Result<StoryEntryView>>
      setStatus(id: string, expectedVersion: number, action: 'lock' | 'unlock' | 'void' | 'restore'): Promise<Result<StoryEntryView>>
      history(entryId: string): Promise<Result<StoryEntryRevisionView[]>>
    }
    proposals: {
      list(workId: string, status?: 'pending' | 'accepted' | 'rejected' | 'stale' | 'all'): Promise<Result<StoryProposalView[]>>
      resolve(ids: string[], decision: 'accept' | 'reject'): Promise<Result<number>>
    }
    audit: { run(workId: string, chapterIds: string[] | null, skill?: 'continuity-auditor' | 'thread-auditor'): Promise<Result<StoryReportView>> }
    reports: { list(workId: string): Promise<Result<StoryReportView[]>> }
    findings: { updateStatus(id: string, status: 'open' | 'handled' | 'ignored' | 'false_positive', note: string): Promise<Result<StoryFindingView>> }
    summaries: {
      list(workId: string): Promise<Result<StorySummaryView[]>>
      save(input: { id?: string; workId: string; targetKind: 'chapter' | 'volume'; targetId: string; content: string }): Promise<Result<StorySummaryView>>
      deleteDraft(id: string): Promise<Result<null>>
      adopt(id: string): Promise<Result<StorySummaryView>>
    }
    voice: {
      list(workId: string): Promise<Result<StoryVoiceProfileView[]>>
      save(input: Omit<StoryVoiceProfileView, 'id' | 'updatedAt' | 'version' | 'samples'> & { id: string | null }): Promise<Result<StoryVoiceProfileView>>
      addSample(input: { profileId: string; chapterId: string; quoteText: string; note: string }): Promise<Result<StoryVoiceProfileView>>
      removeSample(id: string): Promise<Result<null>>
    }
    commitments: {
      list(workId: string): Promise<Result<StoryCommitmentView[]>>
      save(input: {
        threadId: string
        trackingState: StoryCommitmentView['trackingState']
        expectedFromChapterId: string | null
        expectedToChapterId: string | null
        lastProgressChapterId: string | null
        resolvedChapterId: string | null
        reason: string
      }): Promise<Result<StoryCommitmentView>>
      addEvidence(input: { threadId: string; chapterId: string; quoteText: string; kind: 'progress' | 'resolved' }): Promise<Result<StoryCommitmentView>>
      removeEvidence(id: string): Promise<Result<null>>
    }
    runs: {
      prepare(request: StoryRunRequest): Promise<Result<StoryRunPrepareView>>
      start(request: { token: string }): Promise<Result<StoryRunView>>
      cancel(runId: string): Promise<Result<boolean>>
      onEvent(listener: (event: StoryRunEvent) => void): () => void
    }
    providers: {
      get(): Promise<Result<CreationProviderConfig>>
      setTask(providerId: string | null): Promise<Result<{ taskProviderId: string | null }>>
    }
  }
  coCreation: CreationApi
  /** v2.0 星尘助手：单通道 `agent:invoke` + 事件流 `agent:event`。 */
  agent: AgentApi
  app: {
    startupStatus(): Promise<Result<StartupStatus>>
    /** 邀请码激活（本机校验，通过后写本机 KV，不入作品数据）。 */
    inviteStatus(): Promise<Result<InviteStatus>>
    redeemInvite(code: string): Promise<Result<InviteStatus>>
    openDataDir(): Promise<Result<null>>
    copyDataDirPath(): Promise<Result<null>>
    copyText(text: string): Promise<Result<boolean>>
    openRepository(channel: 'gitee' | 'github'): Promise<Result<null>>
    allowClose(): void
    cancelClose(): void
    quit(): void
    onCloseRequested(listener: () => void): () => void
    /** v1.6 通知点击后回到上次作品。 */
    onOpenLastChapter(listener: (payload: { workId: string }) => void): () => void
  }
}
