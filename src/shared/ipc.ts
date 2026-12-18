export const IPC_CHANNELS = {
  appBootstrap: 'app:bootstrap',
  appOpenDataDir: 'app:openDataDir',
  appCopyDataDirPath: 'app:copyDataDirPath',
  appAllowClose: 'app:allowClose',
  appCancelClose: 'app:cancelClose',
  appQuit: 'app:quit',
  appCloseRequested: 'app:closeRequested',

  worksList: 'works:list',
  worksCreate: 'works:create',
  worksUpdate: 'works:update',
  worksDelete: 'works:delete',

  workspaceGet: 'workspace:get',
  workspaceMarkChapterOpened: 'workspace:markChapterOpened',

  chaptersGet: 'chapters:get',
  chaptersCreate: 'chapters:create',
  chaptersSaveDraft: 'chapters:saveDraft',
  chaptersRename: 'chapters:rename',
  chaptersDelete: 'chapters:delete',
  chaptersReorder: 'chapters:reorder',

  volumesCreate: 'volumes:create',
  volumesRename: 'volumes:rename',
  volumesDelete: 'volumes:delete',
  volumesReorder: 'volumes:reorder',

  settingsSetTheme: 'settings:setTheme',
  settingsSetTypography: 'settings:setTypography',
  settingsSetDailyGoal: 'settings:setDailyGoal',

  statsGetToday: 'stats:getToday',
  exportTxt: 'export:txt',
  exportRevealLast: 'export:revealLast',
} as const

export type IpcChannelName = (typeof IPC_CHANNELS)[keyof typeof IPC_CHANNELS]
