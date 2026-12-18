import type {
  BootstrapData,
  ChapterContent,
  ExportOutcome,
  ExportTxtRequest,
  Result,
  SaveDraftRequest,
  SaveDraftResult,
  Theme,
  TodayStats,
  TypographySettings,
  WorkInput,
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
  exports: {
    exportTxt(request: ExportTxtRequest): Promise<Result<ExportOutcome>>
    revealLast(): Promise<Result<null>>
  }
  app: {
    openDataDir(): Promise<Result<null>>
    copyDataDirPath(): Promise<Result<null>>
    allowClose(): void
    cancelClose(): void
    quit(): void
    onCloseRequested(listener: () => void): () => void
  }
}
