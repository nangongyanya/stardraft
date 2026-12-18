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
}

export type TitleFormat = 'original' | 'numbered'

export interface ExportTxtRequest {
  workId: string
  selectedChapterIds: string[]
  includeVolumeTitles: boolean
  titleFormat: TitleFormat
}

export type ExportOutcome = { canceled: true } | { canceled: false; path: string }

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
  | 'INTERNAL_ERROR'

export interface AppErrorPayload {
  code: ErrorCode
  message: string
  fieldErrors?: Record<string, string>
}

export type Result<T> = { ok: true; data: T } | { ok: false; error: AppErrorPayload }
