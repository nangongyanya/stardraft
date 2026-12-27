import { contextBridge, ipcRenderer } from 'electron'
import type { StardraftApi } from '@shared/api'
import { IPC_CHANNELS } from '@shared/ipc'
import type { AiStreamEvent, ExportProgress, Result, RhythmSnapshot, UpdateStatus } from '@shared/types'
import type { StoryRunEvent } from '@shared/story'
import type { CreationInvokeRequest, CreationResultMap, CreationRunView } from '@shared/creation'
import type { AgentEvent } from '@shared/agent'
import type { AgentInvokeRequest, AgentProviderStatus, AgentSessionDetail } from '@shared/agentSchemas'
import type { AgentRunView, AgentSendResult, AgentSessionView } from '@shared/agent'

function invoke<T>(channel: string, payload?: unknown): Promise<Result<T>> {
  const result: unknown = ipcRenderer.invoke(channel, payload)
  return result as Promise<Result<T>>
}

function invokeAgent<T>(request: AgentInvokeRequest): Promise<Result<T>> {
  return invoke<T>('agent:invoke', request)
}

function invokeCreation<K extends CreationInvokeRequest['op']>(request: Extract<CreationInvokeRequest, { op: K }>): Promise<Result<CreationResultMap[K]>> {
  return invoke<CreationResultMap[K]>('creation:invoke', request)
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
    move: (request) => invoke('chapters:move', request),
    setStatus: (chapterId, status) => invoke('chapters:setStatus', { chapterId, status }),
  },
  outlines: {
    saveWork: (workId, text, expectedText) =>
      invoke(
        'outlines:saveWork',
        expectedText === undefined ? { workId, text } : { workId, text, expectedText },
      ),
    saveChapter: (chapterId, text, expectedText) =>
      invoke(
        'outlines:saveChapter',
        expectedText === undefined
          ? { chapterId, text }
          : { chapterId, text, expectedText },
      ),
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
    markOnboardingSeen: () => invoke('settings:markOnboardingSeen'),
    setWritingRhythm: (settings) => invoke('settings:setWritingRhythm', { settings }),
    setTourProgress: (tour, progress) =>
      invoke('settings:setTourProgress', { tour, completed: progress.completed, stepIndex: progress.stepIndex }),
  },
  appearance: {
    upsertTheme: (input) => invoke('appearance:upsertTheme', { theme: input }),
    deleteTheme: (id) => invoke('appearance:deleteTheme', { id }),
    setActiveTheme: (id) => invoke('appearance:setActiveTheme', { id }),
    themeFile: (request) => invoke('appearance:themeFile', request),
    importFont: () => invoke('appearance:importFont'),
    renameFont: (id, name) => invoke('appearance:renameFont', { id, name }),
    deleteFont: (id) => invoke('appearance:deleteFont', { id }),
  },
  writing: {
    beginSession: (workId) => invoke('writing:beginSession', { workId }),
    heartbeat: (workId, chapterId) => invoke('writing:heartbeat', { workId, chapterId }),
    endSession: () => invoke('writing:endSession'),
    pomodoro: (action) => invoke('rhythm:pomodoro', { action }),
    onTick: (listener) => {
      const wrapped = (_event: Electron.IpcRendererEvent, payload: RhythmSnapshot): void =>
        listener(payload)
      ipcRenderer.on(IPC_CHANNELS.rhythmTick, wrapped)
      return () => ipcRenderer.removeListener(IPC_CHANNELS.rhythmTick, wrapped)
    },
  },
  batchReplace: {
    preview: (request) => invoke('batchReplace:preview', request),
    prepare: (workId) => invoke('batchReplace:prepare', { workId }),
    applyChunk: (request) => invoke('batchReplace:applyChunk', request),
    undo: (batchId) => invoke('batchReplace:undo', { batchId }),
  },
  sample: {
    get: () => invoke('sample:get'),
    create: () => invoke('sample:create'),
  },
  updates: {
    status: () => invoke('updates:status'),
    check: () => invoke('updates:check'),
    download: () => invoke('updates:download'),
    cancelDownload: () => invoke('updates:cancelDownload'),
    install: () => invoke('updates:install'),
    onEvent: (listener) => {
      const wrapped = (_event: Electron.IpcRendererEvent, payload: UpdateStatus): void => listener(payload)
      ipcRenderer.on(IPC_CHANNELS.updatesEvent, wrapped)
      return () => ipcRenderer.removeListener(IPC_CHANNELS.updatesEvent, wrapped)
    },
  },
  stats: {
    getToday: () => invoke('stats:getToday'),
    getWritingStats: (anchorDay) => invoke('stats:getWritingStats', { anchorDay }),
    getWritingTime: (anchorDay) => invoke('stats:getWritingTime', { anchorDay }),
    exportWritingTime: () => invoke('stats:exportWritingTime'),
    clearWritingTime: () => invoke('stats:clearWritingTime'),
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
    runFiles: (request) => invoke('export:runFiles', request),
    onProgress: (listener) => {
      const wrapped = (_event: Electron.IpcRendererEvent, payload: ExportProgress): void =>
        listener(payload)
      ipcRenderer.on(IPC_CHANNELS.exportProgress, wrapped)
      return () => ipcRenderer.removeListener(IPC_CHANNELS.exportProgress, wrapped)
    },
  },
  imports: {
    pickFiles: () => invoke('imports:pick'),
    preview: (request) => invoke('imports:preview', request),
    previewEdit: (request) => invoke('imports:previewEdit', request),
    commit: (request) => invoke('imports:commit', request),
    cancel: (batchId) => invoke('imports:cancel', { batchId }),
  },
  workPackages: {
    export: (workId, format) => invoke('workPackages:export', { workId, format }),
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
    uploadAvatar: (entityId) => invoke('settingLibrary:uploadAvatar', { entityId }),
    clearAvatar: (entityId) => invoke('settingLibrary:clearAvatar', { entityId }),
    setEntityChapterLink: (request) => invoke('settingLibrary:setEntityChapterLink', request),
    setTimelineChapterLink: (request) => invoke('settingLibrary:setTimelineChapterLink', request),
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
  ai: {
    providers: {
      list: () => invoke('ai:providers:list'),
      save: (input) => invoke('ai:providers:save', input),
      remove: (id) => invoke('ai:providers:remove', { id }),
      setActive: (id) => invoke('ai:providers:setActive', { id }),
      test: (input) => invoke('ai:providers:test', input),
    },
    templates: {
      list: () => invoke('ai:templates:list'),
      create: (input) => invoke('ai:templates:create', input),
      update: (id, input) => invoke('ai:templates:update', { id, input }),
      remove: (id) => invoke('ai:templates:remove', { id }),
    },
    prepare: (request) => invoke('ai:prepare', request),
    start: (request) => invoke('ai:start', request),
    cancel: (requestId) => invoke('ai:cancel', { requestId }),
    onEvent: (listener) => {
      const wrapped = (_event: Electron.IpcRendererEvent, payload: AiStreamEvent): void => {
        listener(payload)
      }
      ipcRenderer.on(IPC_CHANNELS.aiEvent, wrapped)
      return () => {
        ipcRenderer.removeListener(IPC_CHANNELS.aiEvent, wrapped)
      }
    },
    history: {
      list: (workId) => invoke('ai:history:list', { workId }),
      get: (id) => invoke('ai:history:get', { id }),
      delete: (id) => invoke('ai:history:delete', { id }),
      clear: (workId) => invoke('ai:history:clear', { workId }),
    },
    apply: {
      commit: (request) => invoke('ai:apply:commit', request),
      prepareRevert: (generationId) =>
        invoke('ai:apply:prepareRevert', { id: generationId }),
      commitRevert: (request) => invoke('ai:apply:commitRevert', request),
    },
  },
  storyBible: {
    overview: (workId) => invoke('story:overview', { workId }),
    entries: {
      list: (workId) => invoke('story:entries:list', { workId }),
      create: (input) => invoke('story:entries:create', input),
      update: (id, expectedVersion, input) => invoke('story:entries:update', { id, expectedVersion, input }),
      setStatus: (id, expectedVersion, action) => invoke('story:entries:status', { id, expectedVersion, action }),
      history: (entryId) => invoke('story:entries:revisions', { entryId }),
    },
    proposals: {
      list: (workId, status) => invoke('story:proposals:list', { workId, ...(status === undefined ? {} : { status }) }),
      resolve: (ids, decision) => invoke('story:proposals:resolve', { ids, decision }),
    },
    audit: { run: (workId, chapterIds, skill) => invoke('story:audit:run', { workId, chapterIds, ...(skill === undefined ? {} : { skill }) }) },
    reports: { list: (workId) => invoke('story:reports:list', { workId }) },
    findings: { updateStatus: (id, status, note) => invoke('story:findings:status', { id, status, note }) },
    summaries: {
      list: (workId) => invoke('story:summaries:list', { workId }),
      save: (input) => invoke('story:summaries:save', input),
      deleteDraft: (id) => invoke('story:summaries:deleteDraft', { id }),
      adopt: (id) => invoke('story:summaries:adopt', { id }),
    },
    voice: {
      list: (workId) => invoke('story:voice:list', { workId }),
      save: (input) => invoke('story:voice:save', input),
      addSample: (input) => invoke('story:voice:addSample', input),
      removeSample: (id) => invoke('story:voice:removeSample', { id }),
    },
    commitments: {
      list: (workId) => invoke('story:commitments:list', { workId }),
      save: (input) => invoke('story:commitments:save', input),
      addEvidence: (input) => invoke('story:commitments:addEvidence', input),
      removeEvidence: (id) => invoke('story:commitments:removeEvidence', { id }),
    },
    runs: {
      prepare: (request) => invoke('story:runs:prepare', request),
      start: (request) => invoke('story:runs:start', request),
      cancel: (runId) => invoke('story:runs:cancel', { runId }),
      onEvent: (listener) => {
        const wrapped = (_event: Electron.IpcRendererEvent, payload: StoryRunEvent): void => listener(payload)
        ipcRenderer.on('story:runs:event', wrapped)
        return () => { ipcRenderer.removeListener('story:runs:event', wrapped) }
      },
    },
    providers: {
      get: () => invoke('story:providers:get', {}),
      setTask: (providerId) => invoke('story:providers:setTask', { providerId }),
    },
  },
  coCreation: {
    plans: {
      arcGet: (workId, volumeId) => invokeCreation({ op: 'plans.arcGet', workId, volumeId }),
      arcSave: (input) => invokeCreation({ op: 'plans.arcSave', input }),
      arcSetLock: (workId, volumeId, locked, expectedVersion) => invokeCreation({ op: 'plans.arcSetLock', workId, volumeId, locked, expectedVersion }),
      chapterGet: (workId, chapterId) => invokeCreation({ op: 'plans.chapterGet', workId, chapterId }),
      chapterSave: (input) => invokeCreation({ op: 'plans.chapterSave', input }),
      chapterSetLock: (workId, chapterId, locked, expectedVersion) => invokeCreation({ op: 'plans.chapterSetLock', workId, chapterId, locked, expectedVersion }),
    },
    planProposals: {
      list: (workId, status) => invokeCreation({ op: 'planProposals.list', workId, ...(status === undefined ? {} : { status }) }),
      resolve: (ids, decision) => invokeCreation({ op: 'planProposals.resolve', ids, decision }),
    },
    context: { preview: (request) => invokeCreation({ op: 'context.preview', request }) },
    prompt: { preview: (request) => invokeCreation({ op: 'prompt.preview', request }) },
    providers: {
      get: () => invokeCreation({ op: 'providers.get' }),
      setTask: (providerId) => invokeCreation({ op: 'providers.setTask', providerId }),
    },
    runs: {
      prepare: (request) => invokeCreation({ op: 'runs.prepare', request }),
      start: (token) => invokeCreation({ op: 'runs.start', token }),
      cancel: (runId) => invokeCreation({ op: 'runs.cancel', runId }),
      get: (runId) => invokeCreation({ op: 'runs.get', runId }),
      list: (workId) => invokeCreation({ op: 'runs.list', workId }),
      onEvent: (listener) => {
        const wrapped = (_event: Electron.IpcRendererEvent, payload: CreationRunView): void => listener(payload)
        ipcRenderer.on('creation:runs:event', wrapped)
        return () => { ipcRenderer.removeListener('creation:runs:event', wrapped) }
      },
    },
    candidates: {
      list: (chapterId) => invokeCreation({ op: 'candidates.list', chapterId }),
      get: (id) => invokeCreation({ op: 'candidates.get', id }),
      edit: (candidateId, expectedUpdatedAt, text) => invokeCreation({ op: 'candidates.edit', candidateId, expectedUpdatedAt, text }),
      createManual: (chapterId, title, text) => invokeCreation({ op: 'candidates.createManual', chapterId, title, text }),
      delete: (candidateId) => invokeCreation({ op: 'candidates.delete', candidateId }),
      assemble: (chapterId, picks) => invokeCreation({ op: 'candidates.assemble', chapterId, picks }),
    },
    review: {
      findings: {
        list: (candidateId, status) => invokeCreation({ op: 'review.findings.list', candidateId, ...(status === undefined ? {} : { status }) }),
        updateStatus: (id, status, note) => invokeCreation({ op: 'review.findings.updateStatus', id, status, ...(note === undefined ? {} : { note }) }),
      },
    },
    memory: {
      proposals: {
        list: (chapterId, status) => invokeCreation({ op: 'memory.proposals.list', chapterId, ...(status === undefined ? {} : { status }) }),
        resolve: (ids, decision) => invokeCreation({ op: 'memory.proposals.resolve', ids, decision }),
      },
    },
    carry: {
      get: (chapterId) => invokeCreation({ op: 'carry.get', chapterId }),
      save: (chapterId, items, expectedVersion) => invokeCreation({ op: 'carry.save', chapterId, items, expectedVersion }),
    },
    finalize: {
      preview: (candidateId) => invokeCreation({ op: 'finalize.preview', candidateId }),
      commit: (candidateId, expectedChapterHash, expectedChapterUpdatedAt, expectedCandidateHash) => invokeCreation({ op: 'finalize.commit', candidateId, expectedChapterHash, expectedChapterUpdatedAt, expectedCandidateHash }),
    },
    stats: { tokens: (workId) => invokeCreation({ op: 'stats.tokens', workId }) },
  },
  agent: {
    sessions: {
      create: (input) => invokeAgent<AgentSessionView>({ op: 'sessions.create', workId: input.workId, ...(input.title === undefined ? {} : { title: input.title }) }),
      list: (workId) => invokeAgent<AgentSessionView[]>({ op: 'sessions.list', workId }),
      get: (sessionId) => invokeAgent<AgentSessionDetail>({ op: 'sessions.get', sessionId }),
      rename: (sessionId, title) => invokeAgent<AgentSessionView>({ op: 'sessions.rename', sessionId, title }),
      delete: (sessionId) => invokeAgent<null>({ op: 'sessions.delete', sessionId }),
      clearAll: (workId) => invokeAgent<null>({ op: 'sessions.clearAll', workId }),
    },
    messages: {
      send: (input) => invokeAgent<AgentSendResult>({
        op: 'messages.send',
        sessionId: input.sessionId,
        text: input.text,
        ...(input.viewLabel === undefined ? {} : { viewLabel: input.viewLabel }),
      }),
    },
    runs: {
      get: (runId) => invokeAgent<AgentRunView>({ op: 'runs.get', runId }),
      list: (sessionId) => invokeAgent<AgentRunView[]>({ op: 'runs.list', sessionId }),
      confirm: (runId) => invokeAgent<AgentRunView>({ op: 'runs.confirm', runId }),
      confirmStep: (input) => invokeAgent<null>({ op: 'runs.confirmStep', runId: input.runId, stepId: input.stepId, approve: input.approve }),
      cancel: (runId) => invokeAgent<AgentRunView>({ op: 'runs.cancel', runId }),
      rollback: (runId) => invokeAgent<AgentRunView>({ op: 'runs.rollback', runId }),
      answer: (input) => invokeAgent<{ planned: boolean }>({ op: 'runs.answer', runId: input.runId, field: input.field, value: input.value }),
      revalidate: (input) => invokeAgent<AgentRunView>({ op: 'runs.revalidate', runId: input.runId, edits: input.edits }),
      retryStep: (input) => invokeAgent<null>({ op: 'runs.retryStep', runId: input.runId, stepId: input.stepId }),
      skipStep: (input) => invokeAgent<null>({ op: 'runs.skipStep', runId: input.runId, stepId: input.stepId }),
      resume: (runId) => invokeAgent<null>({ op: 'runs.resume', runId }),
      stop: (runId) => invokeAgent<null>({ op: 'runs.stop', runId }),
    },
    providers: { status: () => invokeAgent<AgentProviderStatus>({ op: 'providers.status' }) },
    onEvent: (listener) => {
      const wrapped = (_event: Electron.IpcRendererEvent, payload: AgentEvent): void => listener(payload)
      ipcRenderer.on(IPC_CHANNELS.agentEvent, wrapped)
      return () => { ipcRenderer.removeListener(IPC_CHANNELS.agentEvent, wrapped) }
    },
  },
  app: {
    startupStatus: () => invoke('app:startupStatus'),
    inviteStatus: () => invoke('app:inviteStatus'),
    redeemInvite: (code: string) => invoke('app:redeemInvite', { code }),
    openDataDir: () => invoke('app:openDataDir'),
    copyDataDirPath: () => invoke('app:copyDataDirPath'),
    copyText: (text: string) => invoke('app:copyText', { text }),
    openRepository: (channel: 'gitee' | 'github') => invoke('app:openRepository', { channel }),
    allowClose: () => ipcRenderer.send(IPC_CHANNELS.appAllowClose),
    cancelClose: () => ipcRenderer.send(IPC_CHANNELS.appCancelClose),
    quit: () => ipcRenderer.send(IPC_CHANNELS.appQuit),
    onOpenLastChapter: (listener) => {
      const wrapped = (_event: Electron.IpcRendererEvent, payload: { workId: string }): void => listener(payload)
      ipcRenderer.on(IPC_CHANNELS.appOpenLastChapter, wrapped)
      return () => {
        ipcRenderer.removeListener(IPC_CHANNELS.appOpenLastChapter, wrapped)
      }
    },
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
