export const IPC_CHANNELS = {
  appBootstrap: 'app:bootstrap',
  appOpenDataDir: 'app:openDataDir',
  appCopyDataDirPath: 'app:copyDataDirPath',
  appAllowClose: 'app:allowClose',
  appCancelClose: 'app:cancelClose',
  appQuit: 'app:quit',
  appCloseRequested: 'app:closeRequested',
  appStartupStatus: 'app:startupStatus',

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
  chaptersSetStatus: 'chapters:setStatus',

  outlinesSaveWork: 'outlines:saveWork',
  outlinesSaveChapter: 'outlines:saveChapter',

  volumesCreate: 'volumes:create',
  volumesRename: 'volumes:rename',
  volumesDelete: 'volumes:delete',
  volumesReorder: 'volumes:reorder',

  settingsSetTheme: 'settings:setTheme',
  settingsSetTypography: 'settings:setTypography',
  settingsSetDailyGoal: 'settings:setDailyGoal',

  statsGetToday: 'stats:getToday',
  snapshotsList: 'snapshots:list',
  snapshotsGet: 'snapshots:get',
  snapshotsCreateManual: 'snapshots:createManual',
  snapshotsRestore: 'snapshots:restore',

  trashList: 'trash:list',
  trashRestore: 'trash:restore',
  trashDeleteForever: 'trash:deleteForever',
  trashEmpty: 'trash:empty',

  backupsList: 'backups:list',
  backupsCreateManual: 'backups:createManual',
  backupsRestore: 'backups:restore',

  exportRun: 'export:run',
  exportRevealLast: 'export:revealLast',
  importsPick: 'imports:pick',
  importsCommit: 'imports:commit',
  importsCancel: 'imports:cancel',
  workPackagesExport: 'workPackages:export',
  workPackagesPick: 'workPackages:pick',
  workPackagesCommit: 'workPackages:commit',
  workPackagesCancel: 'workPackages:cancel',

  plotThreadsList: 'plotThreads:list',
  plotThreadsGet: 'plotThreads:get',
  plotThreadsListForChapter: 'plotThreads:listForChapter',
  plotThreadsCreate: 'plotThreads:create',
  plotThreadsUpdate: 'plotThreads:update',
  plotThreadsDelete: 'plotThreads:delete',

  searchQuery: 'search:query',
  searchRebuild: 'search:rebuild',
} as const

export type IpcChannelName = (typeof IPC_CHANNELS)[keyof typeof IPC_CHANNELS]
