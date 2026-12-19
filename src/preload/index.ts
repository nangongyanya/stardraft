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
    createFromTemplate: (input, templateId) =>
      invoke('works:createFromTemplate', { input, templateId }),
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
    setStatus: (chapterId, status) => invoke('chapters:setStatus', { chapterId, status }),
  },
  outlines: {
    saveWork: (workId, text) => invoke('outlines:saveWork', { workId, text }),
    saveChapter: (chapterId, text) => invoke('outlines:saveChapter', { chapterId, text }),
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
    getWritingStats: (anchorDay) => invoke('stats:getWritingStats', { anchorDay }),
  },
  snapshots: {
    list: (chapterId) => invoke('snapshots:list', { chapterId }),
    get: (snapshotId) => invoke('snapshots:get', { snapshotId }),
    createManual: (chapterId, note) =>
      invoke('snapshots:createManual', { chapterId, ...(note === undefined ? {} : { note }) }),
    restore: (snapshotId) => invoke('snapshots:restore', { snapshotId }),
  },
  trash: {
    list: () => invoke('trash:list'),
    restore: (itemType, itemId) => invoke('trash:restore', { itemType, itemId }),
    deleteForever: (itemType, itemId) =>
      invoke('trash:deleteForever', { itemType, itemId }),
    empty: () => invoke('trash:empty'),
  },
  backups: {
    list: () => invoke('backups:list'),
    createManual: () => invoke('backups:createManual'),
    restore: (backupId) => invoke('backups:restore', { backupId }),
  },
  exports: {
    run: (request) => invoke('export:run', request),
    revealLast: () => invoke('export:revealLast'),
  },
  imports: {
    pickFiles: () => invoke('imports:pick'),
    commit: (request) => invoke('imports:commit', request),
    cancel: (batchId) => invoke('imports:cancel', { batchId }),
  },
  workPackages: {
    export: (workId) => invoke('workPackages:export', { workId }),
    pick: () => invoke('workPackages:pick'),
    commit: (batchId) => invoke('workPackages:commit', { batchId }),
    cancel: (batchId) => invoke('workPackages:cancel', { batchId }),
  },
  plotThreads: {
    list: (request) => invoke('plotThreads:list', request),
    get: (threadId) => invoke('plotThreads:get', { threadId }),
    listForChapter: (chapterId) => invoke('plotThreads:listForChapter', { chapterId }),
    create: (request) => invoke('plotThreads:create', request),
    update: (request) => invoke('plotThreads:update', request),
    delete: (threadId) => invoke('plotThreads:delete', { threadId }),
  },
  search: {
    query: (request) => invoke('search:query', request),
    rebuild: () => invoke('search:rebuild'),
  },
  settingLibrary: {
    listEntities: (workId) => invoke('settingLibrary:listEntities', { workId }),
    getEntity: (entityId) => invoke('settingLibrary:getEntity', { entityId }),
    createEntity: (request) => invoke('settingLibrary:createEntity', request),
    updateEntity: (request) => invoke('settingLibrary:updateEntity', request),
    deleteEntity: (entityId) => invoke('settingLibrary:deleteEntity', { entityId }),
    listRelationships: (workId) => invoke('settingLibrary:listRelationships', { workId }),
    createRelationship: (request) => invoke('settingLibrary:createRelationship', request),
    updateRelationship: (request) => invoke('settingLibrary:updateRelationship', request),
    deleteRelationship: (relationshipId) =>
      invoke('settingLibrary:deleteRelationship', { relationshipId }),
    listTimeline: (workId) => invoke('settingLibrary:listTimeline', { workId }),
    createTimelineEvent: (request) => invoke('settingLibrary:createTimelineEvent', request),
    updateTimelineEvent: (request) => invoke('settingLibrary:updateTimelineEvent', request),
    deleteTimelineEvent: (eventId) => invoke('settingLibrary:deleteTimelineEvent', { eventId }),
    reorderTimelineEvents: (workId, orderedEventIds) =>
      invoke('settingLibrary:reorderTimelineEvents', { workId, orderedEventIds }),
    listForChapter: (chapterId) => invoke('settingLibrary:listForChapter', { chapterId }),
  },
  materials: {
    list: (request = {}) => invoke('materials:list', request),
    get: (id) => invoke('materials:get', { id }),
    create: (input) => invoke('materials:create', input),
    update: (id, input) => invoke('materials:update', { id, input }),
    delete: (id) => invoke('materials:delete', { id }),
  },
  preflight: {
    listCustomTerms: () => invoke('preflight:listCustomTerms'),
    addCustomTerm: (term) => invoke('preflight:addCustomTerm', { term }),
    removeCustomTerm: (termKey) => invoke('preflight:removeCustomTerm', { termKey }),
    importCustomTerms: () => invoke('preflight:importCustomTerms'),
    startCheck: (workId) => invoke('preflight:startCheck', { workId }),
    getCheck: (jobId) => invoke('preflight:getCheck', { jobId }),
    cancelCheck: (jobId) => invoke('preflight:cancelCheck', { jobId }),
  },
  app: {
    startupStatus: () => invoke('app:startupStatus'),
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
