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

export interface ChapterMeta {
  id: string
  title: string
  wordCount: number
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
  | 'INTERNAL_ERROR'

export interface AppErrorPayload {
  code: ErrorCode
  message: string
  fieldErrors?: Record<string, string>
}

export type Result<T> = { ok: true; data: T } | { ok: false; error: AppErrorPayload }
