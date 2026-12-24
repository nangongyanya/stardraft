import type {
  AppearanceSettings,
  SettingsDto,
  TourSettings,
  TypographySettings,
  WritingRhythmSettings,
} from './types'
import { DEFAULT_POMODORO_CONFIG } from '@core/pomodoro'
import { DEFAULT_REMINDER_CONFIG } from '@core/reminder'

export const APP_NAME = '星尘手稿'
export const APP_ID = 'com.stardraft.app'
export const WINDOW_DEFAULT_WIDTH = 1280
export const WINDOW_DEFAULT_HEIGHT = 800
export const WINDOW_MIN_WIDTH = 1024
export const WINDOW_MIN_HEIGHT = 640

export const SAVE_DEBOUNCE_MS = 800
export const SAVE_MAX_WAIT_MS = 5_000

export const BOOK_TITLE_MAX = 100
export const CHAPTER_TITLE_MAX = 100
export const VOLUME_TITLE_MAX = 50
export const GENRE_MAX = 30
export const SYNOPSIS_MAX = 2_000

export const DEFAULT_TYPOGRAPHY: TypographySettings = {
  fontFamily: 'system',
  uiFontFamily: 'system',
  fontSizePx: 18,
  lineHeight: 1.8,
  paragraphSpacingPx: 12,
  firstLineIndentChars: 2,
  pageWidthPx: 720,
}

export const DEFAULT_SETTINGS: SettingsDto = {
  theme: 'system',
  typography: DEFAULT_TYPOGRAPHY,
  dailyGoal: null,
  onboardingSeen: false,
}

/** 内置「纸感」不在这个数组里：它是只读常量（D-2）。 */
export const DEFAULT_APPEARANCE: AppearanceSettings = {
  themes: [],
  activeThemeId: null,
  fonts: [],
}

export const DEFAULT_WRITING_RHYTHM: WritingRhythmSettings = {
  reminder: DEFAULT_REMINDER_CONFIG,
  pomodoro: DEFAULT_POMODORO_CONFIG,
  hud: { enabled: true, collapsed: false },
}

export const DEFAULT_TOUR: TourSettings = {
  base: { completed: false, stepIndex: 0 },
  advanced: { completed: false, stepIndex: 0 },
}

export const DEFAULT_WORK_VOLUME_TITLE = '第一卷'
export const DEFAULT_VOLUME_TITLE = '新卷'
export const DEFAULT_CHAPTER_TITLE = '新章节'
