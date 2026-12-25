export type Theme = 'system' | 'light' | 'dark'

/** system = 跟随系统默认；SD-<字体id> = 已导入字体；其它 = 手输的字体名（v1.6 字体三条路）。 */
export type FontFamily = string

export interface TypographySettings {
  fontFamily: FontFamily
  /** 界面字体（与正文字体分开设置，P-2）。 */
  uiFontFamily: FontFamily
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
  onboardingSeen: boolean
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
  /** v1.6：主题与已导入字体。 */
  appearance: AppearanceSettings
  writingRhythm: WritingRhythmSettings
  tour: TourSettings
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
  /** Defaults to 'single' so existing callers keep working (tech §4.2). */
  mode?: 'single' | 'perChapter'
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

export type ImportFileErrorCode =
  | 'read_failed'
  | 'encoding'
  | 'empty'
  | 'too_large'
  | 'regex_invalid'

export type ImportHeadingPattern = 'di-nzhang' | 'chapter-n' | 'markdown-h2' | 'bracket' | 'custom'

export interface ImportSplitRules {
  heading: { pattern: ImportHeadingPattern; custom: string } | null
  separator: { tokens: string[] } | null
}

export type ImportCandidateFlag = 'no_title' | 'title_too_long' | 'duplicate' | 'exists'

export interface ImportCandidateSummary {
  candidateId: string
  title: string
  head: string
  tail: string
  wordCount: number
  paragraphCount: number
  flags: ImportCandidateFlag[]
  ignored: boolean
}

export interface ImportIgnoredSummary {
  line: number
  text: string
}

export interface ImportFilePreview {
  clientId: string
  fileName: string
  path: string
  error?: { code: ImportFileErrorCode; message: string }
  candidates: ImportCandidateSummary[]
  ignored: ImportIgnoredSummary[]
}

export interface ImportPreviewRequest {
  paths: string[]
  rules: ImportSplitRules
  volumeId: string | null
}

export interface ImportPreviewResult {
  batchId: string
  files: ImportFilePreview[]
}

export type ImportPreviewEditOp =
  | 'merge'
  | 'split'
  | 'rename'
  | 'ignore'
  | 'restore'
  | 'reset'
  | 'setIgnoreTarget'

export interface ImportPreviewEditRequest {
  batchId: string
  op: ImportPreviewEditOp
  candidateIds: string[]
  title?: string
  paragraphIndex?: number
  ignoredLine?: number
  target?: 'prev' | 'next' | null
}

export type ImportPickResult = { canceled: true } | { canceled: false; paths: string[] }

export interface ImportCommitItem {
  candidateId: string
  title: string
}

export interface ImportCommitRequest {
  batchId: string
  volumeId: string
  items: ImportCommitItem[]
  conflict: 'append' | 'skip'
}

export interface ImportCommitResult {
  tree: WorkTree
  today: TodayStats
  importedChapterIds: string[]
  skippedCount: number
}

export interface ChapterMoveRequest {
  chapterIds: string[]
  targetVolumeId: string
  beforeChapterId: string | null
}

export interface ChapterMoveResult {
  tree: WorkTree
  movedCount: number
}

export type ExportMode = 'single' | 'perChapter'

export interface ExportFileNameOptions {
  seqWidth: 4 | 2 | 0
  includeTitle: boolean
  volumeFolders: boolean
}

export interface ExportFilesRequest {
  workId: string
  format: ExportFormat
  selectedChapterIds: string[]
  nameOptions: ExportFileNameOptions
  conflict: 'addSuffix' | 'skip'
  includeVolumeTitles: boolean
  titleFormat: TitleFormat
  includeWorkInfo: boolean
}

export interface ExportFileFailure {
  fileName: string
  reason: string
}

export type ExportFilesOutcome =
  | { canceled: true }
  | {
      canceled: false
      directory: string
      written: string[]
      failures: ExportFileFailure[]
    }

export interface ExportProgress {
  done: number
  total: number
  currentTitle: string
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
  chapterId?: string
  offset?: number
  limit?: number
}

export type SearchQueryResult =
  | { phase: 'ready'; total: number; hasMore: boolean; hits: SearchHit[] }
  | { phase: 'building'; processed: number; total: number }

export interface SearchRebuildResult {
  started: boolean
}

export type SettingEntityType = 'character' | 'creature' | 'location' | 'faction' | 'item' | 'world_rule'

export interface SettingEntitySummary {
  id: string
  workId: string
  type: SettingEntityType
  name: string
  aliases: string[]
  tags: string[]
  summary: string
  /** 头像文件名（userData/avatars 下），null 表示未设置；渲染层用 avatarUrl() 拼地址。 */
  avatarFile: string | null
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

export type TimelineTimeKind = 'ordered' | 'relative' | 'unknown'
export type TimelineNarrativeRole = 'present' | 'flashback' | 'mentioned'

export interface TimelineChapterRole {
  chapterId: string
  narrativeRole: TimelineNarrativeRole
}

export interface TimelineEvent {
  id: string
  workId: string
  title: string
  timeLabel: string
  timeKind: TimelineTimeKind
  description: string
  chapterIds: string[]
  chapterRoles: TimelineChapterRole[]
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
  type: SettingEntityType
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
  timeKind?: TimelineTimeKind
  chapterRoles?: TimelineChapterRole[]
}

export interface UpdateTimelineEventRequest {
  eventId: string
  title: string
  timeLabel: string
  description: string
  chapterIds: string[]
  timeKind?: TimelineTimeKind
  chapterRoles?: TimelineChapterRole[]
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

/** 邀请码激活状态（只在本机 settings KV 里，不进作品数据、不上传）。 */
export interface InviteStatus {
  activated: boolean
}

export interface WindowState {
  x: number
  y: number
  width: number
  height: number
  isMaximized: boolean
}

export type AiCapability =
  | 'continue'
  | 'expand'
  | 'condense'
  | 'polish'
  | 'names'
  | 'chapter_outline'
  | 'chapter_body'

export type AiContextSourceKey =
  | 'chapter'
  | 'selection'
  | 'cursor'
  | 'chapter_outline'
  | 'work_outline'
  | 'linked'
  | 'titles'
  | 'previous_tail'

export interface AiProviderSummary {
  id: string
  name: string
  baseUrl: string
  model: string
  reasoningEnabled: boolean
  hasKey: boolean
  keyAvailable: boolean
  isActive: boolean
  createdAt: number
  updatedAt: number
}

export interface AiProviderSaveRequest {
  id?: string
  name: string
  baseUrl: string
  model: string
  apiKey?: string
  reasoningEnabled?: boolean
}

export interface AiProviderTestRequest {
  id?: string
  name: string
  baseUrl: string
  model: string
  apiKey?: string
  reasoningEnabled?: boolean
}

export interface AiProviderTestResult {
  latencyMs: number
  model: string
}

export interface AiTemplate {
  id: string
  name: string
  capability: AiCapability
  promptText: string
  builtin: boolean
  createdAt?: number
  updatedAt?: number
}

export interface AiTemplateInput {
  name: string
  capability: AiCapability
  promptText: string
}

export interface AiUsage {
  promptTokens: number | null
  completionTokens: number | null
  totalTokens: number | null
}

export interface AiContextSourceSummary {
  key: AiContextSourceKey
  label: string
  rawChars: number
  includedChars: number
  truncated: boolean
}

export interface AiBodyTarget {
  kind: 'body'
  workId: string
  chapterId: string
  mode: 'insert' | 'replace' | 'replace_all'
  from: number
  to: number
  expectedText: string
}

export interface AiOutlineTarget {
  kind: 'outline'
  workId: string
  chapterId: string
  expectedOutline: string
}

export type AiGenerationTarget = AiBodyTarget | AiOutlineTarget

export interface AiPrepareRequest {
  capability: AiCapability
  templateId: string
  workId: string | null
  chapterId: string | null
  selection: { from: number; to: number } | null
  instruction: string
  sourceKeys: AiContextSourceKey[]
  limitChars: number
  truncate: 'none' | 'cursor-window'
}

export interface AiPreparedGeneration {
  preparationId: string
  provider: { id: string; name: string; model: string }
  capability: AiCapability
  template: { id: string; name: string; promptText: string; builtin: boolean }
  instruction: string
  contextLimit: number
  sources: AiContextSourceSummary[]
  contextChars: number
  templateChars: number
  instructionChars: number
  promptChars: number
  overLimit: boolean
  truncated: boolean
  canStart: boolean
  blockers: string[]
  renderedPrompt: string
  target: AiGenerationTarget | null
}

export interface AiStartRequest {
  requestId: string
  preparationId: string
}

export interface AiStarted {
  requestId: string
  historyId: string
}

export interface AiGenerationFailure {
  code: string
  message: string
}

export type AiStreamEvent =
  | { type: 'delta'; requestId: string; text: string }
  | { type: 'completed'; requestId: string; outputText: string; usage: AiUsage }
  | { type: 'cancelled'; requestId: string; outputText: string; usage: AiUsage }
  | { type: 'failed'; requestId: string; outputText: string; error: AiGenerationFailure }

export type AiGenerationStatus = 'running' | 'completed' | 'cancelled' | 'failed'
export type AiApplicationState = 'none' | 'applied' | 'reverted'

export interface AiGenerationApplication {
  kind: 'body' | 'outline'
  beforeText: string
  afterText: string
  appliedAt: number
  revertedAt: number | null
  canRevert: boolean
}

export interface AiHistorySummary {
  id: string
  workId: string | null
  chapterId: string | null
  chapterTitle: string
  capability: AiCapability
  providerName: string
  model: string
  status: AiGenerationStatus
  outputPreview: string
  outputChars: number
  createdAt: number
  updatedAt: number
  completedAt: number | null
  errorMessage: string | null
  applicationState: AiApplicationState
  canRevert: boolean
}

export interface AiHistoryDetail extends AiHistorySummary {
  templateId: string | null
  templateName: string
  templateText: string
  instruction: string
  contextLimit: number
  contextChars: number
  templateChars: number
  instructionChars: number
  sources: AiContextSourceSummary[]
  usage: AiUsage
  outputText: string
  renderedPrompt: string
  target: AiGenerationTarget | null
  errorCode: string | null
  errorMessage: string | null
  application: AiGenerationApplication | null
}

export interface AiApplyCommitRequest {
  generationId: string
  afterFrom: number | null
  afterTo: number | null
}

export interface AiRevertPlan {
  generationId: string
  kind: 'body' | 'outline'
  workId: string
  chapterId: string
  from: number | null
  to: number | null
  beforeText: string
  mode?: 'insert' | 'replace' | 'replace_all'
}

export interface AiCommitRevertRequest {
  generationId: string
  restoredFrom: number | null
  restoredTo: number | null
}

export type UpdateState =
  | 'disabled'
  | 'idle'
  | 'checking'
  | 'latest'
  | 'available'
  | 'downloading'
  | 'downloaded'
  | 'error'

export interface UpdateError {
  code: string
  message: string
}

export interface UpdateStatus {
  state: UpdateState
  currentVersion: string
  availableVersion: string | null
  releaseNotes: string | null
  releaseDate: string | null
  sizeBytes: number | null
  progress: number | null
  error: UpdateError | null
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
  | 'AI_NOT_CONFIGURED'
  | 'AI_REQUEST_FAILED'
  | 'AI_PREPARATION_STALE'
  | 'AI_ENCRYPTION_UNAVAILABLE'
  | 'UPDATE_FAILED'
  | 'INTERNAL_ERROR'
  | 'STALE_PREPARE'
  | 'OVER_BUDGET'
  | 'LOCKED_TARGET'
  | 'STALE_TARGET'
  | 'STALE_SOURCE'
  | 'BUSY'
  | 'CANCELLED'
  /** v1.6：导入字体等超出上限。 */
  | 'LIMIT_EXCEEDED'

export interface AppErrorPayload {
  code: ErrorCode
  message: string
  fieldErrors?: Record<string, string>
}

export type Result<T> = { ok: true; data: T } | { ok: false; error: AppErrorPayload }

// --- v1.3 批量替换（batch replace） -------------------------------------

export type BatchTargetKind =
  | 'work_outline'
  | 'chapter_outline'
  | 'chapter_body'
  | 'setting_summary'
  | 'setting_detail'
  | 'setting_relationship'
  | 'setting_timeline'
  | 'story_readable'
  | 'story_summary'
  | 'story_voice'
  | 'material_body'

export interface BatchReplaceOptions {
  caseSensitive: boolean
  regex: boolean
}

export interface BatchReplaceScope {
  workOutline: boolean
  chapterOutlines: boolean
  settingLibrary: { summary: boolean; detail: boolean; relationship: boolean; timeline: boolean } | null
  storyBible: { readable: boolean; summaryDraft: boolean; voiceNote: boolean } | null
  materials: boolean
  chapterBody: 'none' | 'all' | 'volume' | 'selected'
  volumeId?: string
  chapterIds?: string[]
}

export interface BatchHitRow {
  kind: BatchTargetKind
  targetId: string | null
  title: string
  excerpt: string
  hits: number
}

export interface BatchTextTarget {
  kind: BatchTargetKind
  id: string
  field: string
  hits: number
}

export interface BatchReplacePreviewRequest {
  workId: string
  query: string
  replacement: string
  options: BatchReplaceOptions
  scope: BatchReplaceScope
}

export interface BatchReplacePreviewResult {
  totalHits: number
  chapterCount: number
  estimatedChars: number
  skippedCrossParagraph: number
  quoteHits: number
  groups: { kind: BatchTargetKind; hits: number; items: number }[]
  hits: BatchHitRow[]
  more: number
  chapterIds: string[]
  textTargets: BatchTextTarget[]
  warnings: string[]
}

export interface BatchReplacePrepareResult {
  batchId: string
  backupId: string
}

export interface BatchReplaceApplyRequest {
  workId: string
  batchId: string
  query: string
  replacement: string
  options: BatchReplaceOptions
  chapterIds: string[]
  textTargets?: BatchTextTarget[]
}

export interface BatchReplaceApplyResult {
  batchId: string
  chaptersDone: number
  hits: number
  skippedCrossParagraph: number
  currentChapterStale: boolean
}

export interface BatchReplaceUndoRequest {
  batchId: string
}

export interface BatchReplaceUndoResult {
  chaptersRestored: number
  textFieldsRestored: number
}

// ---------------------------------------------------------------------------
// v1.6「个性书房与写作节律」共享契约
// ---------------------------------------------------------------------------

/** 主题六令牌（P-1 / tech §3.3）。 */
export interface AppearanceThemeTokens {
  canvas: string
  text: string
  accent: string
  uiText: string
  border: string
}

export interface AppearanceThemeTypography {
  fontSizePx: number
  lineHeight: number
}

export interface AppearanceTheme {
  id: string
  name: string
  tokens: AppearanceThemeTokens
  typography: AppearanceThemeTypography
  createdAt: number
  updatedAt: number
}

export interface AppearanceThemeInput {
  id?: string | null
  name: string
  tokens: AppearanceThemeTokens
  typography: AppearanceThemeTypography
}

export interface ImportedFont {
  id: string
  name: string
  fileName: string
  bytes: number
  importedAt: number
}

export interface AppearanceSettings {
  themes: AppearanceTheme[]
  activeThemeId: string | null
  fonts: ImportedFont[]
}

export interface ReminderSettings {
  enabled: boolean
  /** 1 = 周一 … 7 = 周日。 */
  weekdays: number[]
  /** 本地时间 HH:mm。 */
  time: string
  sound: boolean
}

export interface PomodoroSettings {
  focusMinutes: number
  shortBreakMinutes: number
  longBreakMinutes: number
  longBreakEvery: number
}

export interface WritingRhythmSettings {
  reminder: ReminderSettings
  pomodoro: PomodoroSettings
  hud: {
    enabled: boolean
    collapsed: boolean
  }
}

export interface TourProgressDto {
  completed: boolean
  stepIndex: number
}

export interface TourSettings {
  base: TourProgressDto
  advanced: TourProgressDto
}

export type PomodoroPhaseDto = 'idle' | 'focusing' | 'shortBreak' | 'longBreak'

export interface RhythmSnapshot {
  hud: {
    workId: string
    effectiveSeconds: number
    netChars: number
    rate: number | null
    ready: boolean
  } | null
  pomodoro: {
    phase: PomodoroPhaseDto
    remainingSeconds: number
    running: boolean
    round: number
  }
  at: number
}

export interface WritingTimeDayView {
  day: string
  seconds: number
  netChars: number
  segments: number
  longestSeconds: number
}

export interface WritingTimeWorkView {
  workId: string
  title: string
  seconds: number
  segments: number
}

export interface WritingTimeStatsView {
  anchorDay: string
  todaySeconds: number
  todayNetChars: number
  todaySegments: number
  weekSeconds: number
  monthSeconds: number
  averageSeconds: number
  longestSeconds: number
  activeDays: number
  totalSegments: number
  firstDay: string | null
  byDay: WritingTimeDayView[]
  byWork: WritingTimeWorkView[]
}

export interface ThemeFileOutcome {
  ok: boolean
  theme: AppearanceTheme | null
  path: string | null
  conflict: boolean
  message: string | null
}