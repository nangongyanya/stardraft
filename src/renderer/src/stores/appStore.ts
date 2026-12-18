import { create } from 'zustand'
import type { AppInfo, SettingsDto, TodayStats, WorkSummary } from '@shared/types'
import { DEFAULT_SETTINGS } from '@shared/defaults'

type AppStatus = 'loading' | 'ready' | 'error'

export interface AppStore {
  status: AppStatus
  errorMessage: string | null
  info: AppInfo | null
  settings: SettingsDto
  works: WorkSummary[]
  today: TodayStats
  worksError: string | null
  bootstrap: () => Promise<void>
  refreshWorks: () => Promise<boolean>
  refreshToday: () => Promise<void>
  setSettings: (settings: SettingsDto) => void
  setToday: (today: TodayStats) => void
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

  async bootstrap() {
    set({ status: 'loading', errorMessage: null })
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
        })
        return
      }
      set({ status: 'error', errorMessage: result.error.message })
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
}))
