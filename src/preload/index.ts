import { contextBridge, ipcRenderer } from 'electron'
import type { StardraftApi } from '@shared/api'
import { IPC_CHANNELS } from '@shared/ipc'
import type { Result } from '@shared/types'

function invoke<T>(channel: string, payload?: unknown): Promise<Result<T>> {
  const result: unknown = ipcRenderer.invoke(channel, payload)
  return result as Promise<Result<T>>
}

const api: StardraftApi = {
  bootstrap: () => invoke('app:bootstrap'),
  works: {
    list: () => invoke('works:list'),
    create: (input) => invoke('works:create', input),
    update: (workId, input) => invoke('works:update', { workId, input }),
    delete: (workId) => invoke('works:delete', { workId }),
  },
  workspace: {
    get: (workId) => invoke('workspace:get', { workId }),
    markChapterOpened: (workId, chapterId) =>
      invoke('workspace:markChapterOpened', { workId, chapterId }),
  },
  chapters: {
    get: (chapterId) => invoke('chapters:get', { chapterId }),
    create: (volumeId) => invoke('chapters:create', { volumeId }),
    saveDraft: (request) => invoke('chapters:saveDraft', request),
    rename: (chapterId, title) => invoke('chapters:rename', { chapterId, title }),
    delete: (chapterId) => invoke('chapters:delete', { chapterId }),
    reorder: (volumeId, orderedChapterIds) =>
      invoke('chapters:reorder', { volumeId, orderedChapterIds }),
  },
  volumes: {
    create: (workId) => invoke('volumes:create', { workId }),
    rename: (volumeId, title) => invoke('volumes:rename', { volumeId, title }),
    delete: (volumeId) => invoke('volumes:delete', { volumeId }),
    reorder: (workId, orderedVolumeIds) =>
      invoke('volumes:reorder', { workId, orderedVolumeIds }),
  },
  settings: {
    setTheme: (theme) => invoke('settings:setTheme', { theme }),
    setTypography: (typography) => invoke('settings:setTypography', { typography }),
    setDailyGoal: (dailyGoal) => invoke('settings:setDailyGoal', { dailyGoal }),
  },
  stats: {
    getToday: () => invoke('stats:getToday'),
  },
  exports: {
    exportTxt: (request) => invoke('export:txt', request),
    revealLast: () => invoke('export:revealLast'),
  },
  app: {
    openDataDir: () => invoke('app:openDataDir'),
    copyDataDirPath: () => invoke('app:copyDataDirPath'),
    allowClose: () => ipcRenderer.send(IPC_CHANNELS.appAllowClose),
    cancelClose: () => ipcRenderer.send(IPC_CHANNELS.appCancelClose),
    quit: () => ipcRenderer.send(IPC_CHANNELS.appQuit),
    onCloseRequested: (listener) => {
      const wrapped = (): void => listener()
      ipcRenderer.on(IPC_CHANNELS.appCloseRequested, wrapped)
      return () => {
        ipcRenderer.removeListener(IPC_CHANNELS.appCloseRequested, wrapped)
      }
    },
  },
}

contextBridge.exposeInMainWorld('stardraft', api)
