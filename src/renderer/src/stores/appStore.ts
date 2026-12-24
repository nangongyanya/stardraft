import { create } from 'zustand'
import type {
  AppInfo,
  AppearanceSettings,
  SettingsDto,
  StartupFailure,
  TodayStats,
  TourSettings,
  WorkSummary,
  WritingRhythmSettings,
} from '@shared/types'
import { DEFAULT_APPEARANCE, DEFAULT_SETTINGS, DEFAULT_TOUR, DEFAULT_WRITING_RHYTHM } from '@shared/defaults'

type AppStatus = 'loading' | 'ready' | 'error'

export interface AppStore {
  status: AppStatus
  errorMessage: string | null
  info: AppInfo | null
  settings: SettingsDto
  works: WorkSummary[]
  today: TodayStats
  worksError: string | null
  recoveryNotice: 'unclean-exit' | null
  startupFailure: StartupFailure | null
  startupDataDir: string | null
  startupBackupsDir: string | null
  /** v1.6：主题与已导入字体。 */
  appearance: AppearanceSettings
  writingRhythm: WritingRhythmSettings
  tour: TourSettings
  bootstrap: () => Promise<void>
  refreshWorks: () => Promise<boolean>
  refreshToday: () => Promise<void>
  setSettings: (settings: SettingsDto) => void
  setToday: (today: TodayStats) => void
  setAppearance: (appearance: AppearanceSettings) => void
  setWritingRhythm: (settings: WritingRhythmSettings) => void
  setTour: (tour: TourSettings) => void
  dismissRecoveryNotice: () => void
}

const initialSettings: SettingsDto = {
  ...DEFAULT_SETTINGS,
  typography: { ...DEFAULT_SETTINGS.typography },
}

export const useAppStore = create<AppStore>((set) => ({
  status: 'loading',
  errorMessage: null,
  info: null,
  settings: initialSettings,
  works: [],
  today: { day: '', words: 0 },
  worksError: null,
  recoveryNotice: null,
  startupFailure: null,
  startupDataDir: null,
  startupBackupsDir: null,
  appearance: { ...DEFAULT_APPEARANCE },
  writingRhythm: DEFAULT_WRITING_RHYTHM,
  tour: DEFAULT_TOUR,

  async bootstrap() {
    set({ status: 'loading', errorMessage: null, startupFailure: null })
    try {
      const result = await window.stardraft.bootstrap()
      if (result.ok) {
        set({
          status: 'ready',
          errorMessage: null,
          info: result.data.info,
          settings: result.data.settings,
          works: result.data.works,
          today: result.data.today,
          worksError: null,
          recoveryNotice: result.data.recoveryNotice,
          startupFailure: null,
          startupDataDir: result.data.info.dataDir,
          startupBackupsDir: result.data.info.backupsDir,
          appearance: result.data.appearance,
          writingRhythm: result.data.writingRhythm,
          tour: result.data.tour,
        })
        return
      }
      const status = await window.stardraft.app.startupStatus().catch(() => null)
      if (status?.ok && status.data.failure !== null) {
        set({
          status: 'error',
          errorMessage: status.data.failure.message,
          startupFailure: status.data.failure,
          startupDataDir: status.data.dataDir,
          startupBackupsDir: status.data.backupsDir,
        })
      } else {
        set({ status: 'error', errorMessage: result.error.message, startupFailure: null })
      }
    } catch {
      set({ status: 'error', errorMessage: '无法连接应用主进程，请重试。' })
    }
  },

  async refreshWorks() {
    try {
      const result = await window.stardraft.works.list()
      if (result.ok) {
        set({ works: result.data, worksError: null })
        return true
      }
      set({ worksError: result.error.message })
      return false
    } catch {
      set({ worksError: '暂时无法读取作品列表，请重试。' })
      return false
    }
  },

  async refreshToday() {
    try {
      const result = await window.stardraft.stats.getToday()
      if (result.ok) set({ today: result.data })
    } catch {
      // The next focus refresh or bootstrap will retry; the deletion itself succeeded.
    }
  },

  setSettings(settings) {
    set({ settings })
  },

  setToday(today) {
    set({ today })
  },

  setAppearance(appearance) {
    set({ appearance })
  },

  setWritingRhythm(writingRhythm) {
    set({ writingRhythm })
  },

  setTour(tour) {
    set({ tour })
  },

  dismissRecoveryNotice() {
    set({ recoveryNotice: null })
  },
}))
