export type Theme = 'system' | 'light' | 'dark'

export type FontFamily = 'system' | 'simsun' | 'microsoft-yahei' | 'kaiti'

export interface TypographySettings {
  fontFamily: FontFamily
  fontSizePx: number
  lineHeight: number
  paragraphSpacingPx: number
  firstLineIndentChars: number
  pageWidthPx: number
}

export interface SettingsDto {
  theme: Theme
  typography: TypographySettings
  dailyGoal: number | null
}

export interface AppInfo {
  name: string
  version: string
  dataDir: string
  backupsDir: string
}

export interface TodayStats {
  day: string
  words: number
}

export interface WorkInput {
  title: string
  genre: string | null
  synopsis: string
  targetWords: number | null
}

export interface WorkSummary {
  id: string
  title: string
  genre: string | null
  synopsis: string
  targetWords: number | null
  wordCount: number
  createdAt: number
  updatedAt: number
}

export type ChapterStatus = 'draft' | 'needs_revision' | 'completed' | 'published'

export interface ChapterMeta {
  id: string
  title: string
  wordCount: number
  status: ChapterStatus
  outline: string
  createdAt: number
  updatedAt: number
}

export interface VolumeNode {
  id: string
  title: string
  wordCount: number
  chapters: ChapterMeta[]
}

export interface WorkTree {
  work: WorkSummary
  volumes: VolumeNode[]
  activeChapterId: string | null
  workOutline: string
}

export type PmMark = { type: 'bold' | 'italic' }

export type PmText = { type: 'text'; text: string; marks?: PmMark[] }

export type PmParagraph = { type: 'paragraph'; content?: PmText[] }

export type PmDoc = { type: 'doc'; content?: PmParagraph[] }

export interface ChapterContent extends ChapterMeta {
  content: PmDoc
}

export interface BootstrapData {
  info: AppInfo
  settings: SettingsDto
  works: WorkSummary[]
  today: TodayStats
  recoveryNotice: 'unclean-exit' | null
}

export interface SaveDraftRequest {
  chapterId: string
  title: string
  content: PmDoc
}

export interface SaveDraftResult {
  chapterId: string
  title: string
  wordCount: number
  updatedAt: number
  changed: boolean
  volumeWordCount: number
  workWordCount: number
  workUpdatedAt: number
  today: TodayStats
  autoSnapshot: { created: boolean; warning: string | null }
}

export type TitleFormat = 'original' | 'numbered'

export type ExportFormat = 'txt' | 'markdown' | 'docx' | 'epub'

export interface ExportRequest {
  workId: string
  format: ExportFormat
  selectedChapterIds: string[]
  includeVolumeTitles: boolean
  titleFormat: TitleFormat
  includeWorkInfo: boolean
}

export type ExportOutcome = { canceled: true } | { canceled: false; path: string }

export type SnapshotKind = 'auto' | 'manual' | 'pre_restore'

export interface SnapshotMeta {
  id: string
  chapterId: string
  kind: SnapshotKind
  title: string
  wordCount: number
  note: string | null
  createdAt: number
}

export interface SnapshotDetail extends SnapshotMeta {
  content: PmDoc
}

export interface SnapshotRestoreResult {
  tree: WorkTree
  chapter: ChapterContent
  today: TodayStats
  snapshotId: string
  preRestoreSnapshotId: string
}

export type TrashItemType = 'work' | 'volume' | 'chapter'

export interface TrashItem {
  itemType: TrashItemType
  itemId: string
  displayName: string
  workId: string
  workTitle: string
  deletedAt: number
  wordCount: number
  chapterCount: number
  restoreBlockedBy: null | 'work' | 'volume'
}

export interface TrashRestoreResult {
  today: TodayStats
  workId: string
  itemType: TrashItemType
}

export type BackupKind = 'auto' | 'manual' | 'pre_migration' | 'pre_restore'

export interface BackupSummary {
  id: string
  kind: BackupKind
  createdAt: number
  size: number
  available: boolean
  unavailableReason?: string
}

export type ImportFileErrorCode = 'read_failed' | 'encoding' | 'empty' | 'too_large'

export interface ImportFilePreview {
  clientId: string
  fileName: string
  path: string
  title: string
  wordCount: number
  error?: { code: ImportFileErrorCode; message: string }
}

export type ImportPickResult =
  | { canceled: true }
  | { canceled: false; batchId: string; files: ImportFilePreview[] }

export interface ImportCommitRequest {
  batchId: string
  volumeId: string
  orderedClientIds: string[]
}

export interface ImportCommitResult {
  tree: WorkTree
  today: TodayStats
  importedChapterIds: string[]
}

export interface WorkPackagePreview {
  title: string
  genre: string | null
  synopsis: string
  targetWords: number | null
  volumeCount: number
  chapterCount: number
  wordCount: number
}

export type WorkPackagePickResult =
  | { canceled: true }
  | { canceled: false; batchId: string; preview: WorkPackagePreview }

export type PlotThreadType = 'plot_thread' | 'foreshadowing'

export type PlotThreadStatus =
  | 'not_started'
  | 'in_progress'
  | 'resolved'
  | 'not_planted'
  | 'planted'
  | 'paid_off'

export interface PlotThreadSummary {
  id: string
  workId: string
  name: string
  type: PlotThreadType
  status: PlotThreadStatus
  chapterCount: number
  createdAt: number
  updatedAt: number
}

export interface PlotThreadDetail extends PlotThreadSummary {
  notes: string
  chapterIds: string[]
}

export interface PlotThreadListRequest {
  workId: string
  type?: PlotThreadType
  status?: PlotThreadStatus
  chapterId?: string
}

export interface PlotThreadCreateRequest {
  workId: string
  name: string
  type: PlotThreadType
  status: PlotThreadStatus
  notes: string
  chapterIds: string[]
}

export interface PlotThreadUpdateRequest {
  threadId: string
  name: string
  status: PlotThreadStatus
  notes: string
  chapterIds: string[]
}

export type SearchField = 'chapter_title' | 'chapter_body' | 'chapter_outline' | 'work_outline'

export interface SearchHit {
  id: string
  workId: string
  workTitle: string
  volumeId: string | null
  volumeTitle: string | null
  chapterId: string | null
  chapterTitle: string | null
  field: SearchField
  fieldOffset: number
  matchLength: number
  snippet: { before: string; match: string; after: string }
}

export interface SearchQueryRequest {
  query: string
  workId?: string
  volumeId?: string
  offset?: number
  limit?: number
}

export type SearchQueryResult =
  | { phase: 'ready'; total: number; hasMore: boolean; hits: SearchHit[] }
  | { phase: 'building'; processed: number; total: number }

export interface SearchRebuildResult {
  started: boolean
}

export type SettingEntityType = 'character' | 'location' | 'faction' | 'item' | 'world_rule'

export interface SettingEntitySummary {
  id: string
  workId: string
  type: SettingEntityType
  name: string
  aliases: string[]
  tags: string[]
  summary: string
  updatedAt: number
}

export interface SettingEntityDetail extends SettingEntitySummary {
  details: string
  chapterIds: string[]
  createdAt: number
}

export interface CharacterRelationship {
  id: string
  workId: string
  characterAId: string
  characterBId: string
  characterAName: string
  characterBName: string
  name: string
  description: string
  createdAt: number
  updatedAt: number
}

export interface TimelineEvent {
  id: string
  workId: string
  title: string
  timeLabel: string
  description: string
  chapterIds: string[]
  sortOrder: number
  createdAt: number
  updatedAt: number
}

export interface SettingLibraryChapterLookup {
  entities: SettingEntitySummary[]
  timelineEvents: TimelineEvent[]
}

export interface CreateSettingEntityRequest {
  workId: string
  type: SettingEntityType
  name: string
  aliases: string[]
  tags: string[]
  summary: string
  details: string
  chapterIds: string[]
}

export interface UpdateSettingEntityRequest {
  entityId: string
  name: string
  aliases: string[]
  tags: string[]
  summary: string
  details: string
  chapterIds: string[]
}

export interface CreateCharacterRelationshipRequest {
  workId: string
  characterAId: string
  characterBId: string
  name: string
  description: string
}

export interface UpdateCharacterRelationshipRequest {
  relationshipId: string
  characterAId: string
  characterBId: string
  name: string
  description: string
}

export interface CreateTimelineEventRequest {
  workId: string
  title: string
  timeLabel: string
  description: string
  chapterIds: string[]
}

export interface UpdateTimelineEventRequest {
  eventId: string
  title: string
  timeLabel: string
  description: string
  chapterIds: string[]
}

export interface MaterialInput {
  title: string
  body: string
  tags: string[]
  source: string
}

export type WorkTemplateId = 'eastern-fantasy' | 'urban-mystery' | 'western-fantasy'

export interface MaterialSummary {
  id: string
  title: string
  excerpt: string
  tags: string[]
  source: string
  updatedAt: number
}

export interface Material extends MaterialSummary {
  body: string
  createdAt: number
}

export interface MaterialListRequest {
  query?: string
  tag?: string | null
}

export interface MaterialListResult {
  items: MaterialSummary[]
  total: number
  tags: string[]
}

export interface CustomTerm {
  termKey: string
  term: string
  createdAt: number
}

export interface CustomTermAddResult {
  outcome: 'added' | 'duplicate'
  term: CustomTerm
}

export type LexiconImportResult =
  | { canceled: true }
  | { canceled: false; added: number; duplicates: number; skippedTooLong: number }

export interface PreflightSnippet {
  before: string
  match: string
  after: string
}

export type PreflightIssue =
  | {
      type: 'sensitive'
      chapterId: string
      chapterTitle: string
      volumeTitle: string
      term: string
      offset: number
      length: number
      snippet: PreflightSnippet
      from: number | null
      to: number | null
    }
  | {
      type: 'punctuation'
      chapterId: string
      chapterTitle: string
      volumeTitle: string
      rule: 'duplicate-punctuation' | 'halfwidth-punctuation'
      offset: number
      length: number
      snippet: PreflightSnippet
      from: number | null
      to: number | null
    }
  | {
      type: 'empty_chapter'
      chapterId: string
      chapterTitle: string
      volumeTitle: string
    }
  | {
      type: 'duplicate_title'
      chapterId: string
      chapterTitle: string
      volumeTitle: string
      otherChapterTitles: string[]
      groupTitle: string
    }

export interface PreflightCounts {
  sensitive: number
  emptyChapter: number
  duplicateTitle: number
  punctuation: number
}

export interface PreflightReport {
  workId: string
  checkedAt: number
  totalChapters: number
  counts: PreflightCounts
  issues: PreflightIssue[]
}

export type PreflightJobState =
  | { status: 'running'; scanned: number; totalChapters: number }
  | { status: 'completed'; scanned: number; totalChapters: number; report: PreflightReport }
  | { status: 'cancelled'; scanned: number; totalChapters: number }
  | { status: 'failed'; scanned: number; totalChapters: number; message: string }

export type WritingGoalStatus = 'unrecorded' | 'unset' | 'set'

export interface WritingStatsDay {
  day: string
  delta: number
  goalStatus: WritingGoalStatus
  goal: number | null
  achieved: boolean | null
  isToday: boolean
  isFuture: boolean
}

export interface WritingStatsPeriodSummary {
  startDay: string
  endDay: string
  net: number
  elapsedDays: number
  averagePerDay: number
  goalDays: number
  achievedDays: number
}

export interface WritingStatsView {
  today: string
  overview: {
    todayDelta: number
    currentWeekNet: number
    currentMonthNet: number
    streakDays: number
    countingFromYesterday: boolean
  }
  calendar: {
    year: number
    month: number
    days: WritingStatsDay[]
  }
  selected: {
    day: WritingStatsDay
    week: WritingStatsPeriodSummary
    month: WritingStatsPeriodSummary
  }
}

export type StartupErrorCode =
  | 'INTEGRITY_FAILED'
  | 'PRE_MIGRATION_BACKUP_FAILED'
  | 'MIGRATION_FAILED'
  | 'DB_OPEN_FAILED'

export interface StartupFailure {
  code: StartupErrorCode
  title: string
  message: string
}

export interface StartupStatus {
  dataDir: string
  backupsDir: string
  failure: StartupFailure | null
}

export interface WindowState {
  x: number
  y: number
  width: number
  height: number
  isMaximized: boolean
}

export type ErrorCode =
  | 'VALIDATION_FAILED'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'PERSISTENCE_FAILED'
  | 'EXPORT_FAILED'
  | 'IO_FAILED'
  | 'STARTUP_FAILED'
  | 'SEARCH_FAILED'
  | 'INTERNAL_ERROR'

export interface AppErrorPayload {
  code: ErrorCode
  message: string
  fieldErrors?: Record<string, string>
}

export type Result<T> = { ok: true; data: T } | { ok: false; error: AppErrorPayload }
