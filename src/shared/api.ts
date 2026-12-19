import type {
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
  ImportCommitRequest,
  ImportCommitResult,
  ImportPickResult,
  PlotThreadCreateRequest,
  PlotThreadDetail,
  PlotThreadListRequest,
  PlotThreadSummary,
  PlotThreadUpdateRequest,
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
  WorkInput,
  WorkPackagePickResult,
  WorkSummary,
  WorkTree,
} from './types'

export interface StardraftApi {
  bootstrap(): Promise<Result<BootstrapData>>
  works: {
    list(): Promise<Result<WorkSummary[]>>
    create(input: WorkInput): Promise<Result<WorkTree>>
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
    setStatus(chapterId: string, status: ChapterStatus): Promise<Result<WorkTree>>
  }
  outlines: {
    saveWork(workId: string, text: string): Promise<Result<WorkTree>>
    saveChapter(chapterId: string, text: string): Promise<Result<WorkTree>>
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
  }
  stats: {
    getToday(): Promise<Result<TodayStats>>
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
  }
  imports: {
    pickFiles(): Promise<Result<ImportPickResult>>
    commit(request: ImportCommitRequest): Promise<Result<ImportCommitResult>>
    cancel(batchId: string): Promise<Result<null>>
  }
  workPackages: {
    export(workId: string): Promise<Result<ExportOutcome>>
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
  }
  app: {
    startupStatus(): Promise<Result<StartupStatus>>
    openDataDir(): Promise<Result<null>>
    copyDataDirPath(): Promise<Result<null>>
    allowClose(): void
    cancelClose(): void
    quit(): void
    onCloseRequested(listener: () => void): () => void
  }
}
