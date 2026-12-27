import { join } from 'node:path'
import { readdirSync } from 'node:fs'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  Menu,
  nativeTheme,
  net,
  Notification,
  powerMonitor,
  protocol,
  session,
  shell,
  type OpenDialogOptions,
} from 'electron'
import { APP_ID, APP_NAME } from '@shared/defaults'
import { OPEN_SOURCE_REPOSITORIES } from '@core/home-content'
import { fileNameFromProtocolUrl } from '@core/avatar'
import { IPC_CHANNELS } from '@shared/ipc'
import type {
  AppInfo,
  BackupSummary,
  ExportFileFailure,
  ExportFilesOutcome,
  ExportFilesRequest,
  ExportFormat,
  ExportOutcome,
  ExportProgress,
  ExportRequest,
  ImportPickResult,
  ImportPreviewEditRequest,
  ImportPreviewRequest,
  ImportPreviewResult,
  StartupFailure,
  StartupStatus,
  WorkPackagePickResult,
} from '@shared/types'
import { CloseCoordinator } from './close-coordinator'
import type { DatabaseHandle } from './db/client'
import type { Db } from './db/repositories'
import { AppError } from './errors'
import { failureFromError, failureResult, ok } from './ipc/envelope'
import { dispatchInvoke, type InvokeDependencies } from './ipc/handlers'
import { registerIpcHandlers } from './ipc/register'
import { configureLogging, logger } from './logger'
import {
  configureUserDataDir,
  resolveDatabaseFile,
  resolveMigrationsFolder,
} from './paths'
import {
  copyBackupToStaging,
  createBackup,
  databaseMtime,
  isAutoBackupDue,
  listBackups,
  pruneAutoBackups,
  removeWalAndShm,
  restoreAvatarsFromBackup,
  swapDatabaseFile,
  verifyBackupFile,
} from './services/backups'
import {
  buildOneChapterFile,
  exportWorkInfo,
  prepareExport,
  preflightPerChapterExport,
  writeFileAtomically,
} from './services/export'
import type { ExportChapter } from './services/export'
import { createSplitPreviewBatch, editSplitPreviewBatch } from './services/imports'
import {
  buildChapterExportFileName,
  maxBaseLengthForDirectory,
  withUniqueSuffix,
} from '@core/export-file-names'
import {
  getBackupsDir,
  latestKnownMigrationMillis,
  markCleanExitSync,
  openStartupDatabase,
  schemaVersionOf,
} from './services/startup'
import {
  buildReadablePackageForExport,
  buildWorkPackageForExport,
  createWorkPackageBatchFromFile,
} from './services/workPackages'
import {
  ensureDailyGoalHistoryInitialized,
  getSettings,
} from './services/settings'
import { SearchIndexService } from './services/search'
import { cancelAllPreflightChecks } from './services/preflight'
import { UpdateService } from './services/updates'
import { createElectronUpdaterAdapter } from './services/electronUpdaterAdapter'
import { readUpdateBuildConfig } from './services/updateConfig'
import { saveChapterOutline, saveWorkOutline } from './services/outlines'
import { FakeUpdaterAdapter } from './services/testUpdaterAdapter'
import { AiRuntime } from './services/ai/generation'
import { StoryBibleRuntime } from './services/storyRuntime'
import { CreationRuntime } from './services/creationRuntime'
import { AgentRuntime } from './services/agent/runtime'
import { RhythmRuntime } from './services/rhythm'
import { fontsDirFor, getAppearance, resolveFontFile } from './services/appearance'
import {
  avatarsDirFor,
  gcOrphanAvatarFiles,
  registeredAvatarNames,
  resolveAvatarFile,
} from './services/avatars'
import { getWritingRhythm } from './services/settings'
import { recoverInterruptedAiGenerations } from './services/ai/history'
import {
  applyTheme,
  createMainWindow,
  refreshWindowBackground,
} from './window'

let mainWindow: BrowserWindow | null = null
let coordinator: CloseCoordinator | null = null
let aiRuntime: AiRuntime | null = null
let aiRuntimeDb: Db | null = null
let storyRuntime: StoryBibleRuntime | null = null
let storyRuntimeDb: Db | null = null
let creationRuntime: CreationRuntime | null = null
let creationRuntimeDb: Db | null = null
let agentRuntime: AgentRuntime | null = null
let agentRuntimeDb: Db | null = null
let updateService: UpdateService | null = null
let pendingUpdateInstall = false
/** v1.6 写作节律运行时（计时唯一真相，tech §4）。 */
let rhythmRuntime: RhythmRuntime | null = null
let rhythmTimer: NodeJS.Timeout | null = null
let testUpdater: FakeUpdaterAdapter | null = null
let dbHandle: DatabaseHandle | null = null
let userDataDir = ''
let lastExportPath: string | null = null
let startupFailure: StartupFailure | null = null
let recoveryNotice: 'unclean-exit' | null = null
let openingDatabase: Promise<boolean> | null = null
let restoreInProgress = false
let backupTimer: NodeJS.Timeout | null = null
let searchIndex: SearchIndexService | null = null
let backupRunning = false
let backupChain: Promise<void> = Promise.resolve()
let startedCleanly = false
const isE2E = process.env.STARDRAFT_E2E === '1'
const testState = {
  failNextSave: false,
  failNextExport: false,
  nextExportPath: null as string | null,
  nextExportDirectory: null as string | null,
  failNextExportFile: null as number | null,
  nextImportPaths: null as string[] | null,
  nextWorkPackageImportPath: null as string | null,
  nextLexiconImportPath: null as string | null,
  nextAvatarImagePath: null as string | null,
  failNextBackup: false,
}

function appInfo(): AppInfo {
  return {
    name: APP_NAME,
    version: app.getVersion(),
    dataDir: userDataDir,
    backupsDir: getBackupsDir(userDataDir),
  }
}

function getStartupStatus(): StartupStatus {
  return {
    dataDir: userDataDir,
    backupsDir: getBackupsDir(userDataDir),
    failure: startupFailure,
  }
}

function scheduleBackupTask<T>(task: () => Promise<T>): Promise<T> {
  const run = backupChain.then(task, task)
  backupChain = run.then(
    () => undefined,
    () => undefined,
  )
  return run
}

async function createManualBackupNow(): Promise<BackupSummary> {
  if (isE2E && testState.failNextBackup) {
    testState.failNextBackup = false
    throw new AppError('IO_FAILED', '模拟备份失败：无法写入备份文件。')
  }
  const handle = dbHandle
  if (handle === null) throw new AppError('CONFLICT', '数据库尚未准备好，请稍后重试。')
  return scheduleBackupTask(() =>
    createBackup(
      handle,
      getBackupsDir(userDataDir),
      'manual',
      Date.now(),
      app.getVersion(),
      schemaVersionOf(handle),
      avatarsDirFor(userDataDir),
    ),
  )
}

async function checkAutoBackupDue(): Promise<void> {
  if (backupRunning || restoreInProgress || dbHandle === null) return
  backupRunning = true
  try {
    const backupsDir = getBackupsDir(userDataDir)
    const backups = await listBackups(backupsDir)
    const latestAuto =
      backups
        .filter((backup) => backup.kind === 'auto' && backup.available)
        .sort((left, right) => right.createdAt - left.createdAt)[0]?.createdAt ?? null
    const newestMtime = await databaseMtime(join(userDataDir, 'library.db'))
    if (!isAutoBackupDue(latestAuto, Date.now(), newestMtime)) return
    await scheduleBackupTask(async () => {
      if (restoreInProgress || dbHandle === null) return
      await createBackup(
        dbHandle,
        backupsDir,
        'auto',
        Date.now(),
        app.getVersion(),
        schemaVersionOf(dbHandle),
        avatarsDirFor(userDataDir),
      )
    })
    await pruneAutoBackups(backupsDir)
  } catch (error) {
    logger.warn('Automatic backup failed', error)
  } finally {
    backupRunning = false
  }
}

function startBackupScheduler(): void {
  if (backupTimer !== null) return
  void checkAutoBackupDue()
  backupTimer = setInterval(() => void checkAutoBackupDue(), 30 * 60 * 1000)
}

function stopBackupScheduler(): void {
  if (backupTimer !== null) {
    clearInterval(backupTimer)
    backupTimer = null
  }
}

function attachSearchIndex(handle: DatabaseHandle): void {
  searchIndex?.dispose()
  searchIndex = new SearchIndexService(handle.db, handle.sqlite)
  searchIndex.start()
}

function disposeSearchIndex(): void {
  searchIndex?.dispose()
  searchIndex = null
}

async function ensureDatabaseReady(): Promise<boolean> {
  if (dbHandle !== null) return true
  if (openingDatabase !== null) return openingDatabase
  const attempt = openStartupDatabase({
    userDataDir,
    migrationsFolder: resolveMigrationsFolder(),
    appVersion: app.getVersion(),
    nowMs: Date.now(),
  })
    .then((result) => {
      if (!result.ok) {
        startupFailure = result.failure
        logger.error('Library database could not be opened', result.failure)
        return false
      }
      try {
        ensureDailyGoalHistoryInitialized(result.handle.db, Date.now())
        recoverInterruptedAiGenerations(result.handle.db, Date.now())
      } catch (error) {
        result.handle.close()
        startupFailure = {
          code: 'DB_OPEN_FAILED',
          title: '无法初始化写作统计',
          message: '无法初始化每日目标记录。请检查数据目录权限或磁盘空间后重试。',
        }
        logger.error('Daily goal history initialization failed', error)
        return false
      }
      dbHandle = result.handle
      attachSearchIndex(result.handle)
      startupFailure = null
      recoveryNotice = result.recoveryNotice
      startedCleanly = true
      logger.info('Library database opened')
      startBackupScheduler()
      return true
    })
    .catch((error: unknown) => {
      startupFailure = {
        code: 'DB_OPEN_FAILED',
        title: '无法打开数据',
        message: '无法打开作品库。请检查数据目录权限或磁盘空间后重试。',
      }
      logger.error('Library database startup failed', error)
      return false
    })
    .finally(() => {
      openingDatabase = null
    })
  openingDatabase = attempt
  return attempt
}

async function openDataDir(): Promise<void> {
  try {
    const errorMessage = await shell.openPath(userDataDir)
    if (errorMessage) {
      throw new AppError('IO_FAILED', `无法打开数据目录：${errorMessage}`)
    }
  } catch (error) {
    if (error instanceof AppError) throw error
    throw new AppError('IO_FAILED', '无法打开数据目录，请手动在文件资源管理器中打开数据目录。', {
      cause: error,
    })
  }
}

const REPOSITORY_URLS = new Map(OPEN_SOURCE_REPOSITORIES.map((repo) => [repo.channel, repo.url] as const))

async function openRepository(channel: 'gitee' | 'github'): Promise<void> {
  const url = REPOSITORY_URLS.get(channel)
  if (!url) throw new AppError('IO_FAILED', '无法打开浏览器，请手动复制仓库地址。')
  try {
    await shell.openExternal(url)
    logger.info('Opened open-source repository in external browser')
  } catch (error) {
    logger.error('Unable to open open-source repository in external browser', error)
    throw new AppError('IO_FAILED', '无法打开浏览器，请手动复制仓库地址。', { cause: error })
  }
}

function initializeUpdateService(): void {
  const config = readUpdateBuildConfig(app.isPackaged)
  let adapter = null
  if (isE2E) {
    testUpdater = new FakeUpdaterAdapter()
    adapter = testUpdater
  } else if (config.enabled && config.feedUrl !== null) {
    try {
      adapter = createElectronUpdaterAdapter(config.feedUrl)
    } catch (error) {
      logger.error('Unable to initialize update adapter', error)
    }
  }
  updateService = new UpdateService({
    enabled: (isE2E || config.enabled) && adapter !== null,
    currentVersion: app.getVersion(),
    adapter,
    onStatus: (status) => {
      if (mainWindow !== null && !mainWindow.isDestroyed()) mainWindow.webContents.send(IPC_CHANNELS.updatesEvent, status)
    },
    onInstallRequested: () => {
      pendingUpdateInstall = true
      if (mainWindow !== null && !mainWindow.isDestroyed()) mainWindow.close()
    },
    logError: (message) => logger.error(message),
  })
}

async function copyDataDirPath(): Promise<void> {
  try {
    clipboard.writeText(userDataDir)
  } catch (error) {
    throw new AppError('IO_FAILED', '无法复制数据目录路径，请重试。', { cause: error })
  }
}

const EXPORT_FORMATS: Record<
  ExportFormat,
  { label: string; extension: string; filterName: string }
> = {
  txt: { label: 'TXT', extension: 'txt', filterName: 'TXT 文本' },
  markdown: { label: 'Markdown', extension: 'md', filterName: 'Markdown' },
  docx: { label: 'Word 文档', extension: 'docx', filterName: 'Word 文档' },
  epub: { label: 'EPUB 电子书', extension: 'epub', filterName: 'EPUB 电子书' },
}

async function showSaveDialog(
  title: string,
  defaultFileName: string,
  filterName: string,
  extensions: string[],
): Promise<string | null> {
  const options = {
    title,
    defaultPath: join(app.getPath('documents'), defaultFileName),
    filters: [{ name: filterName, extensions }],
  }
  let result: Awaited<ReturnType<typeof dialog.showSaveDialog>>
  try {
    const owner = mainWindow
    result =
      owner !== null && !owner.isDestroyed()
        ? await dialog.showSaveDialog(owner, options)
        : await dialog.showSaveDialog(options)
  } catch (error) {
    throw new AppError('EXPORT_FAILED', '无法打开保存对话框，请重试。', { cause: error })
  }
  return result.canceled || !result.filePath ? null : result.filePath
}

function withExtension(filePath: string, extension: string): string {
  return filePath.toLowerCase().endsWith(`.${extension}`) ? filePath : `${filePath}.${extension}`
}

async function exportWithDialog(db: Db, request: ExportRequest): Promise<ExportOutcome> {
  if (isE2E && testState.failNextExport) {
    testState.failNextExport = false
    throw new AppError('EXPORT_FAILED', '模拟导出失败：无法写入测试文件。')
  }
  const prepared = await prepareExport(db, request)
  const format = EXPORT_FORMATS[request.format]
  let filePath: string
  if (isE2E && testState.nextExportPath !== null) {
    filePath = testState.nextExportPath
    testState.nextExportPath = null
  } else {
    const chosen = await showSaveDialog(
      `导出 ${format.label}`,
      prepared.defaultFileName,
      format.filterName,
      [format.extension],
    )
    if (chosen === null) return { canceled: true }
    filePath = withExtension(chosen, format.extension)
  }
  await writeFileAtomically(filePath, prepared.data)
  lastExportPath = filePath
  return { canceled: false, path: filePath }
}

async function workPackageExportWithDialog(
  db: Db,
  workId: string,
  readable: boolean,
): Promise<ExportOutcome> {
  if (isE2E && testState.failNextExport) {
    testState.failNextExport = false
    throw new AppError('EXPORT_FAILED', '模拟导出失败：无法写入测试文件。')
  }
  const now = Date.now()
  const appVersion = app.getVersion()
  const avatarsDir = avatarsDirFor(userDataDir)
  const prepared = readable
    ? buildReadablePackageForExport(db, workId, now, appVersion, avatarsDir)
    : buildWorkPackageForExport(db, workId, now, appVersion, avatarsDir)
  let filePath: string
  if (isE2E && testState.nextExportPath !== null) {
    filePath = testState.nextExportPath
    testState.nextExportPath = null
  } else {
    const chosen = await showSaveDialog(
      readable ? '导出可读包' : '导出作品包',
      prepared.defaultFileName,
      readable ? 'ZIP 压缩包' : 'Stardraft 作品包',
      readable ? ['zip'] : ['stardraft'],
    )
    if (chosen === null) return { canceled: true }
    filePath = withExtension(chosen, readable ? 'zip' : 'stardraft')
  }
  await writeFileAtomically(filePath, prepared.data)
  lastExportPath = filePath
  return { canceled: false, path: filePath }
}

function revealLastExport(): void {
  if (lastExportPath !== null) shell.showItemInFolder(lastExportPath)
}

async function pickTextImportFiles(): Promise<ImportPickResult> {
  let paths: string[]
  if (isE2E && testState.nextImportPaths !== null) {
    paths = testState.nextImportPaths
    testState.nextImportPaths = null
  } else {
    let result: Awaited<ReturnType<typeof dialog.showOpenDialog>>
    const options: OpenDialogOptions = {
      title: '导入 TXT / Markdown 章节',
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: '文本 / Markdown', extensions: ['txt', 'md'] }],
    }
    try {
      const owner = mainWindow
      result =
        owner !== null && !owner.isDestroyed()
          ? await dialog.showOpenDialog(owner, options)
          : await dialog.showOpenDialog(options)
    } catch (error) {
      throw new AppError('IO_FAILED', '无法打开文件选择对话框，请重试。', { cause: error })
    }
    if (result.canceled || result.filePaths.length === 0) return { canceled: true }
    paths = result.filePaths
  }
  if (paths.length === 0) return { canceled: true }
  return { canceled: false, paths }
}

async function previewTextImport(db: Db, request: ImportPreviewRequest): Promise<ImportPreviewResult> {
  const batch = await createSplitPreviewBatch(
    db,
    request.paths,
    request.rules,
    request.volumeId,
    Date.now(),
  )
  return { batchId: batch.batchId, files: batch.files }
}

function editTextImportPreview(request: ImportPreviewEditRequest): ImportPreviewResult {
  const batch = editSplitPreviewBatch(request, Date.now())
  return { batchId: batch.batchId, files: batch.files }
}

async function pickExportDirectory(): Promise<string | null> {
  if (isE2E && testState.nextExportDirectory !== null) {
    const directory = testState.nextExportDirectory
    testState.nextExportDirectory = null
    return directory
  }
  const options = {
    title: '选择导出目录',
    properties: ['openDirectory', 'createDirectory'] as const,
  }
  try {
    const owner = mainWindow
    const result =
      owner !== null && !owner.isDestroyed()
        ? await dialog.showOpenDialog(owner, { ...options, properties: [...options.properties] })
        : await dialog.showOpenDialog({ ...options, properties: [...options.properties] })
    if (result.canceled || result.filePaths.length === 0) return null
    return result.filePaths[0] ?? null
  } catch (error) {
    throw new AppError('EXPORT_FAILED', '无法打开目录选择对话框，请重试。', { cause: error })
  }
}

function sendExportProgress(progress: ExportProgress): void {
  if (mainWindow === null || mainWindow.isDestroyed()) return
  mainWindow.webContents.send(IPC_CHANNELS.exportProgress, progress)
}

function messageOf(error: unknown): string {
  if (error instanceof AppError) return error.message
  if (error instanceof Error) return error.message
  return '未知错误'
}

type ExportNameOptions = ExportFilesRequest['nameOptions']

function chapterFileNames(
  chapters: ExportChapter[],
  extension: string,
  options: ExportNameOptions,
  directory: string,
): { chapter: ExportChapter; volumeFolder: string | null; baseName: string }[] {
  const maxBaseLength = maxBaseLengthForDirectory(directory, extension)
  return chapters.map((chapter, index) => ({
    chapter,
    volumeFolder: options.volumeFolders ? chapter.volumeTitle : null,
    baseName: buildChapterExportFileName(
      index + 1,
      chapter.title,
      extension,
      { seqWidth: options.seqWidth, includeTitle: options.includeTitle },
      maxBaseLength,
    ),
  }))
}

/** Names already on disk in one folder, lowercased, loaded once per folder. */
function takenNamesInFolder(folder: string, cache: Map<string, Set<string>>): Set<string> {
  const cached = cache.get(folder)
  if (cached !== undefined) return cached
  const names = new Set<string>()
  try {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      if (entry.isFile()) names.add(entry.name.toLowerCase())
    }
  } catch {
    // Missing folder: the write step reports the real failure.
  }
  cache.set(folder, names)
  return names
}

/** One tiny probe file:无写入权限时立刻失败，而不是逐个文件写出 N 条失败。 */
async function assertDirectoryWritable(directory: string): Promise<void> {
  const probe = join(directory, `.stardraft-write-probe-${randomUUID()}.tmp`)
  try {
    await writeFile(probe, '')
  } catch (error) {
    throw new AppError(
      'EXPORT_FAILED',
      '目标文件夹不可写（没有写入权限或磁盘已满），请换一个文件夹。',
      { cause: error },
    )
  } finally {
    await rm(probe, { force: true }).catch(() => undefined)
  }
}

async function exportFilesWithDialog(
  db: Db,
  request: ExportFilesRequest,
): Promise<ExportFilesOutcome> {
  const exportRequest: ExportRequest = {
    workId: request.workId,
    format: request.format,
    selectedChapterIds: request.selectedChapterIds,
    includeVolumeTitles: request.includeVolumeTitles,
    titleFormat: request.titleFormat,
    includeWorkInfo: request.includeWorkInfo,
  }
  const preflight = preflightPerChapterExport(db, exportRequest)
  const workInfo = exportWorkInfo(db, exportRequest)

  const directory = await pickExportDirectory()
  if (directory === null) return { canceled: true }

  await assertDirectoryWritable(directory)

  const extension = EXPORT_FORMATS[request.format].extension
  const planned = chapterFileNames(preflight, extension, request.nameOptions, directory)
  const written: string[] = []
  const failures: ExportFileFailure[] = []
  const takenCache = new Map<string, Set<string>>()
  const total = planned.length
  let done = 0

  for (const [index, plan] of planned.entries()) {
    const folder = plan.volumeFolder === null ? directory : join(directory, plan.volumeFolder)
    let fileName = plan.baseName
    try {
      if (plan.volumeFolder !== null) await mkdir(folder, { recursive: true })
      const taken = takenNamesInFolder(folder, takenCache)
      if (taken.has(fileName.toLowerCase())) {
        if (request.conflict === 'skip') continue
        const unique = withUniqueSuffix(fileName, taken)
        if (unique === null) throw new AppError('EXPORT_FAILED', '同名文件过多，请更换命名规则。')
        fileName = unique
      }
      taken.add(fileName.toLowerCase())

      if (isE2E && testState.failNextExportFile !== null && testState.failNextExportFile === index) {
        testState.failNextExportFile = null
        throw new AppError('EXPORT_FAILED', '模拟导出失败：无法写入测试文件。')
      }
      const data = await buildOneChapterFile(
        plan.chapter,
        request.format,
        {
          includeVolumeTitles: request.includeVolumeTitles,
          titleFormat: request.titleFormat,
          includeWorkInfo: request.includeWorkInfo,
        },
        workInfo,
        Date.now(),
      )
      const filePath = join(folder, fileName)
      await writeFileAtomically(filePath, data)
      written.push(filePath)
      lastExportPath = filePath
    } catch (error) {
      failures.push({ fileName, reason: messageOf(error) })
    } finally {
      done += 1
      sendExportProgress({ done, total, currentTitle: plan.chapter.title })
    }
  }

  return { canceled: false, directory, written, failures }
}

async function pickWorkPackageFile(): Promise<WorkPackagePickResult> {
  let path: string | undefined
  if (isE2E && testState.nextWorkPackageImportPath !== null) {
    path = testState.nextWorkPackageImportPath
    testState.nextWorkPackageImportPath = null
  } else {
    let result: Awaited<ReturnType<typeof dialog.showOpenDialog>>
    const options: OpenDialogOptions = {
      title: '导入作品包',
      properties: ['openFile'],
      filters: [{ name: 'Stardraft 作品包', extensions: ['stardraft'] }],
    }
    try {
      const owner = mainWindow
      result =
        owner !== null && !owner.isDestroyed()
          ? await dialog.showOpenDialog(owner, options)
          : await dialog.showOpenDialog(options)
    } catch (error) {
      throw new AppError('IO_FAILED', '无法打开文件选择对话框，请重试。', { cause: error })
    }
    if (result.canceled || result.filePaths.length === 0) return { canceled: true }
    const selected = result.filePaths[0]
    if (selected === undefined) return { canceled: true }
    path = selected
  }
  if (path === undefined) return { canceled: true }
  const batch = await createWorkPackageBatchFromFile(path, Date.now())
  return { canceled: false, batchId: batch.batchId, preview: batch.preview }
}

async function pickCustomLexiconFile(): Promise<
  { canceled: true } | { canceled: false; path: string }
> {
  let path: string | undefined
  if (isE2E && testState.nextLexiconImportPath !== null) {
    path = testState.nextLexiconImportPath
    testState.nextLexiconImportPath = null
  } else {
    let result: Awaited<ReturnType<typeof dialog.showOpenDialog>>
    const options: OpenDialogOptions = {
      title: '导入自定义敏感词库',
      properties: ['openFile'],
      filters: [{ name: 'UTF-8 文本词库', extensions: ['txt'] }],
    }
    try {
      const owner = mainWindow
      result =
        owner !== null && !owner.isDestroyed()
          ? await dialog.showOpenDialog(owner, options)
          : await dialog.showOpenDialog(options)
    } catch (error) {
      throw new AppError('IO_FAILED', '无法打开文件选择对话框，请重试。', { cause: error })
    }
    if (result.canceled || result.filePaths.length === 0) return { canceled: true }
    path = result.filePaths[0]
  }
  if (path === undefined) return { canceled: true }
  return { canceled: false, path }
}

async function restoreBackupNow(backupId: string): Promise<void> {
  if (restoreInProgress) throw new AppError('CONFLICT', '正在恢复备份，请稍候。')
  const handle = dbHandle
  if (handle === null) throw new AppError('CONFLICT', '数据库尚未准备好，请稍后重试。')
  const verified = await verifyBackupFile(
    getBackupsDir(userDataDir),
    backupId,
    latestKnownMigrationMillis(resolveMigrationsFolder()),
  )
  const libraryDbPath = resolveDatabaseFile(userDataDir)
  restoreInProgress = true
  let stagingPath: string | null = null
  let closed = false
  try {
    await scheduleBackupTask(() =>
      createBackup(
        handle,
        getBackupsDir(userDataDir),
        'pre_restore',
        Date.now(),
        app.getVersion(),
        schemaVersionOf(handle),
        avatarsDirFor(userDataDir),
      ),
    )
    stagingPath = await copyBackupToStaging(verified, libraryDbPath)
    try {
      handle.sqlite.pragma('wal_checkpoint(TRUNCATE)')
    } catch {
      // Closing SQLite still checkpoints pending WAL pages.
    }
    disposeSearchIndex()
    cancelAllPreflightChecks()
    aiRuntime?.dispose()
    aiRuntime = null
    aiRuntimeDb = null
    handle.close()
    dbHandle = null
    closed = true
    await removeWalAndShm(libraryDbPath)
    await swapDatabaseFile(libraryDbPath, stagingPath)
    stagingPath = null
    await restoreAvatarsFromBackup(
      getBackupsDir(userDataDir),
      backupId,
      avatarsDirFor(userDataDir),
    ).catch((error: unknown) => {
      logger.warn('Restore avatars failed', { error })
    })
    markCleanExitSync(userDataDir)
    if (isE2E) {
      // Playwright cannot reattach to a process spawned by app.relaunch().
      // Keep the same restored-database path but reload in-process for E2E.
      restoreInProgress = false
      if (await ensureDatabaseReady()) mainWindow?.webContents.reload()
    } else {
      setImmediate(() => {
        app.relaunch()
        app.exit(0)
      })
    }
  } catch (error) {
    if (stagingPath !== null) await rm(stagingPath, { force: true }).catch(() => undefined)
    if (closed) {
      const result = await openStartupDatabase({
        userDataDir,
        migrationsFolder: resolveMigrationsFolder(),
        appVersion: app.getVersion(),
        nowMs: Date.now(),
      }).catch(() => null)
      if (result?.ok) {
        try {
          ensureDailyGoalHistoryInitialized(result.handle.db, Date.now())
          recoverInterruptedAiGenerations(result.handle.db, Date.now())
          dbHandle = result.handle
          attachSearchIndex(result.handle)
          startupFailure = null
        } catch (error) {
          result.handle.close()
          startupFailure = {
            code: 'DB_OPEN_FAILED',
            title: '无法初始化写作统计',
            message: '无法初始化每日目标记录。请检查数据目录权限或磁盘空间后重试。',
          }
          logger.error('Daily goal history initialization after restore failed', error)
        }
      } else if (result !== null) {
        startupFailure = result.failure
      }
    }
    restoreInProgress = false
    if (error instanceof AppError) throw error
    throw new AppError('IO_FAILED', '恢复失败：无法替换当前数据库，请保留数据后重试。', {
      cause: error,
    })
  }
}

function ensureAiRuntime(db: Db): AiRuntime {
  if (aiRuntime === null || aiRuntimeDb !== db) {
    aiRuntime?.dispose()
    aiRuntime = new AiRuntime(db, {
      send: (event) => {
        if (mainWindow !== null && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send(IPC_CHANNELS.aiEvent, event)
        }
      },
      fetchImpl: (url, init) => net.fetch(url, init),
    })
    aiRuntimeDb = db
  }
  return aiRuntime
}

function ensureStoryRuntime(db: Db): StoryBibleRuntime {
  if (storyRuntime === null || storyRuntimeDb !== db) {
    storyRuntime?.dispose()
    storyRuntime = new StoryBibleRuntime(db, {
      send: (event) => {
        if (mainWindow !== null && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send(IPC_CHANNELS.storyRunEvent, event)
        }
      },
      fetchImpl: (url, init) => net.fetch(url, init),
    })
    storyRuntime.recoverInterrupted(Date.now())
    storyRuntimeDb = db
  }
  return storyRuntime
}

function ensureCreationRuntime(db: Db): CreationRuntime {
  if (creationRuntime === null || creationRuntimeDb !== db) {
    creationRuntime?.dispose()
    creationRuntime = new CreationRuntime(db, {
      send: (event) => {
        if (mainWindow !== null && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send(IPC_CHANNELS.coCreationRunEvent, event)
        }
      },
      fetchImpl: (url, init) => net.fetch(url, init),
    })
    creationRuntime.recoverInterrupted(Date.now())
    creationRuntimeDb = db
  }
  return creationRuntime
}

/** v2.0：星尘助手运行时；事件走 `agent:event`。 */
function ensureAgentRuntime(db: Db): AgentRuntime {
  if (agentRuntime === null || agentRuntimeDb !== db) {
    agentRuntime?.dispose()
    agentRuntime = new AgentRuntime({
      db,
      dataDir: userDataDir,
      host: {
        send: (event) => {
          if (mainWindow !== null && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send(IPC_CHANNELS.agentEvent, event)
          }
        },
      },
      fetchImpl: (url, init) => net.fetch(url, init),
    })
    agentRuntime.recoverInterrupted()
    agentRuntimeDb = db
  }
  return agentRuntime
}

/** v1.6：唯一放行的权限，只有本机字体枚举（tech §5.1）。其余一律拒绝。 */
const ALLOWED_PERMISSION = 'local-fonts'
const FONT_PROTOCOL = 'stardraft-font'
const AVATAR_PROTOCOL = 'stardraft-avatar'

// 必须在 app ready 之前登记特权，否则渲染层拿不到字体文件（tech §5.2）
protocol.registerSchemesAsPrivileged([
  { scheme: FONT_PROTOCOL, privileges: { standard: true, secure: true, supportFetchAPI: true } },
  { scheme: AVATAR_PROTOCOL, privileges: { standard: true, secure: true, supportFetchAPI: true } },
])

/**
 * 从自定义协议地址里取文件名。
 *
 * 规则与测试在 `@core/avatar` 的 `fileNameFromProtocolUrl`：standard scheme 下
 * `scheme://local/x` 的 host 是 `local`、pathname 是 `/x`，不能只截 `/local/` 前缀。
 */
const localFileNameFromUrl = fileNameFromProtocolUrl


function isTrustedSender(webContents: Electron.WebContents | null): boolean {
  return (
    mainWindow !== null &&
    !mainWindow.isDestroyed() &&
    webContents !== null &&
    webContents.id === mainWindow.webContents.id
  )
}

function sendRhythmNotification(message: string): void {  try {
    if (!Notification.isSupported()) {
      return
    }
    const notification = new Notification({ title: APP_NAME, body: message, silent: true })
    notification.on('click', () => {
      if (mainWindow === null || mainWindow.isDestroyed()) {
        return
      }
      mainWindow.show()
      mainWindow.focus()
      const workId = rhythmRuntime?.lastActiveWorkId
      if (workId !== null && workId !== undefined) {
        mainWindow.webContents.send(IPC_CHANNELS.appOpenLastChapter, { workId })
      }
    })
    notification.show()
  } catch (error) {
    logger.warn('Rhythm notification failed', error)
  }
}

function ensureRhythmRuntime(db: Db): RhythmRuntime {
  if (rhythmRuntime !== null) {
    return rhythmRuntime
  }
  rhythmRuntime = new RhythmRuntime({
    getDb: () => db,
    now: () => Date.now(),
    notify: sendRhythmNotification,
    getSettings: () => getWritingRhythm(db),
    onTick: (snapshot) => {
      if (mainWindow !== null && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send(IPC_CHANNELS.rhythmTick, snapshot)
      }
    },
  })
  if (rhythmTimer === null) {
    rhythmTimer = setInterval(() => {
      try {
        rhythmRuntime?.tick()
      } catch (error) {
        logger.warn('Rhythm tick failed', error)
      }
    }, 1_000)
    rhythmTimer.unref()
  }
  return rhythmRuntime
}

/** 字体与主题文件选择对话框（渲染层不碰文件系统）。 */
async function pickAppearanceFile(
  kind: 'font' | 'theme-import' | 'theme-export' | 'stats-csv',
): Promise<string | null> {
  if (kind === 'font') {
    const result = await dialog.showOpenDialog({
      title: '导入字体文件',
      properties: ['openFile'],
      filters: [{ name: '字体文件', extensions: ['ttf', 'otf', 'ttc'] }],
    })
    return result.canceled ? null : (result.filePaths[0] ?? null)
  }
  if (kind === 'theme-import') {
    const result = await dialog.showOpenDialog({
      title: '导入主题',
      properties: ['openFile'],
      filters: [{ name: '星尘手稿主题', extensions: ['json'] }],
    })
    return result.canceled ? null : (result.filePaths[0] ?? null)
  }
  const defaultPath =
    kind === 'stats-csv'
      ? join(app.getPath('documents'), `写作时长-${new Date().toISOString().slice(0, 10)}.csv`)
      : join(app.getPath('documents'), 'stardraft-theme.json')
  const result = await dialog.showSaveDialog({
    title: kind === 'stats-csv' ? '导出写作时长' : '导出主题',
    defaultPath,
    filters:
      kind === 'stats-csv' ? [{ name: 'CSV', extensions: ['csv'] }] : [{ name: '星尘手稿主题', extensions: ['json'] }],
  })
  return result.canceled || result.filePath === undefined ? null : result.filePath
}

async function pickAvatarImageFile(): Promise<string | null> {
  // 测试里不能弹真实文件对话框，由 E2E 预先塞路径（仅 STARDRAFT_E2E=1 生效）。
  if (isE2E && testState.nextAvatarImagePath !== null) {
    const path = testState.nextAvatarImagePath
    testState.nextAvatarImagePath = null
    return path
  }
  const result = await dialog.showOpenDialog({
    title: '选择头像图片',
    properties: ['openFile'],
    filters: [
      { name: '图片', extensions: ['png', 'jpg', 'jpeg', 'webp', 'bmp'] },
    ],
  })
  return result.canceled ? null : (result.filePaths[0] ?? null)
}

function makeDependencies(db: Db): InvokeDependencies {  const runtime = mainWindow !== null ? ensureAiRuntime(db) : null
  const stories = mainWindow !== null ? ensureStoryRuntime(db) : null
  const creations = mainWindow !== null ? ensureCreationRuntime(db) : null
  const agents = mainWindow !== null ? ensureAgentRuntime(db) : null
  return {
    db,
    now: () => Date.now(),
    getAppInfo: appInfo,
    applyTheme,
    exportWithDialog: (request) => exportWithDialog(db, request),
    exportFilesWithDialog: (request) => exportFilesWithDialog(db, request),
    workPackageExportWithDialog: (workId, format) =>
      workPackageExportWithDialog(db, workId, format === 'readable'),
    revealLast: revealLastExport,
    openDataDir,
    copyDataDirPath,
    writeClipboard: (text: string) => clipboard.writeText(text),
    openRepository,
    getStartupStatus,
    getRecoveryNotice: () => recoveryNotice,
    pickTextImportFiles,
    previewTextImport: (request) => previewTextImport(db, request),
    editTextImportPreview,
    pickWorkPackageFile,
    pickCustomLexiconFile,
    createManualBackup: createManualBackupNow,
    restoreBackup: restoreBackupNow,
    search: {
      query: (request) => {
        if (searchIndex === null) {
          return Promise.reject(new AppError('SEARCH_FAILED', '搜索索引暂时不可用，请重试重建。'))
        }
        return searchIndex.query(request)
      },
      rebuild: () => {
        if (searchIndex === null) {
          return Promise.reject(new AppError('SEARCH_FAILED', '搜索索引暂时不可用，请重试重建。'))
        }
        return searchIndex.rebuild()
      },
    },
    logError: (error, channel) => logger.error(`[${channel}]`, error),
    ...(runtime === null ? {} : { aiRuntime: runtime }),
    ...(stories === null ? {} : { storyRuntime: stories }),
    ...(creations === null ? {} : { creationRuntime: creations }),
    ...(agents === null ? {} : { agentRuntime: agents }),
    ...(updateService === null ? {} : { updateService }),
    rhythm: ensureRhythmRuntime(db),
    appearance: {
      fontsDir: () => fontsDirFor(userDataDir),
      pickFile: (kind) => pickAppearanceFile(kind),
    },
    avatars: {
      dir: () => avatarsDirFor(userDataDir),
      pickImage: () => pickAvatarImageFile(),
    },
  }
}

async function invokeChannel(channel: string, payload: unknown) {
  if (restoreInProgress && channel !== IPC_CHANNELS.appStartupStatus) {
    return failureResult({ code: 'CONFLICT', message: '正在恢复备份，请稍候。' })
  }
  if (channel === IPC_CHANNELS.appStartupStatus) return ok(getStartupStatus())
  if (channel === IPC_CHANNELS.appOpenDataDir) {
    try {
      await openDataDir()
      return ok(null)
    } catch (error) {
      return failureFromError(error, channel)
    }
  }
  if (channel === IPC_CHANNELS.appCopyDataDirPath) {
    try {
      await copyDataDirPath()
      return ok(null)
    } catch (error) {
      return failureFromError(error, channel)
    }
  }
  if (channel === IPC_CHANNELS.appBootstrap) await ensureDatabaseReady()
  if (dbHandle === null) {
    return failureResult({
      code: channel === IPC_CHANNELS.appBootstrap ? 'STARTUP_FAILED' : 'PERSISTENCE_FAILED',
      message: startupFailure?.message ?? '无法打开作品库。请检查数据目录权限或磁盘空间后重试。',
    })
  }
  if (isE2E && channel === IPC_CHANNELS.chaptersSaveDraft && testState.failNextSave) {
    testState.failNextSave = false
    return failureResult({
      code: 'PERSISTENCE_FAILED',
      message: '模拟保存失败：无法写入测试数据。',
    })
  }
  return dispatchInvoke(makeDependencies(dbHandle.db), channel, payload)
}

async function startup(): Promise<void> {
  app.setAppUserModelId(APP_ID)
  Menu.setApplicationMenu(null)

  // v1.6：**唯一**放行的权限是本机字体枚举（tech §5.1 / T-6）。
  // 其余权限（摄像头、麦克风、通知、剪贴板读等）继续一律拒绝；改动这里需要新的决策记录。
  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
    callback(permission === ALLOWED_PERMISSION && isTrustedSender(webContents))
  })
  session.defaultSession.setPermissionCheckHandler((webContents, permission) => {
    return permission === ALLOWED_PERMISSION && isTrustedSender(webContents)
  })

  // 锁屏 / 休眠不计写作时间（tech §4.2）
  powerMonitor.on('lock-screen', () => rhythmRuntime?.setPaused(true))
  powerMonitor.on('suspend', () => rhythmRuntime?.setPaused(true))
  powerMonitor.on('unlock-screen', () => rhythmRuntime?.setPaused(false))
  powerMonitor.on('resume', () => rhythmRuntime?.setPaused(false))
  nativeTheme.on('updated', refreshWindowBackground)

  if ((await ensureDatabaseReady()) && dbHandle !== null) {
    applyTheme(getSettings(dbHandle.db).theme)
  }

  // v1.6 已导入字体：自定义协议只服务 userData/fonts 下、清单内登记过的文件（tech §5.2）
  protocol.handle(FONT_PROTOCOL, (request) => {
    const fileName = localFileNameFromUrl(new URL(request.url))
    if (dbHandle === null) {
      return new Response('not found', { status: 404 })
    }
    const fonts = getAppearance(dbHandle.db).fonts
    const target = resolveFontFile(fontsDirFor(userDataDir), fileName, fonts)
    if (target === null) {
      logger.warn('Font protocol rejected', { fileName })
      return new Response('not found', { status: 404 })
    }
    return net.fetch(`file://${target.replaceAll('\\', '/')}`)
  })

  // 设定头像：同样只服务 userData/avatars 下、库内有实体引用的文件
  protocol.handle(AVATAR_PROTOCOL, (request) => {
    const fileName = localFileNameFromUrl(new URL(request.url))
    if (dbHandle === null) {
      return new Response('not found', { status: 404 })
    }
    const target = resolveAvatarFile(avatarsDirFor(userDataDir), fileName, registeredAvatarNames(dbHandle.db))
    if (target === null) {
      logger.warn('Avatar protocol rejected', { fileName })
      return new Response('not found', { status: 404 })
    }
    return net.fetch(`file://${target.replaceAll('\\', '/')}`)
  })

  // 启动时清掉没有任何实体引用的头像文件
  if (dbHandle !== null) {
    try {
      gcOrphanAvatarFiles(dbHandle.db, avatarsDirFor(userDataDir))
    } catch (error) {
      logger.warn('Avatar orphan cleanup failed', { error })
    }
  }

  const rendererUrl =
    !app.isPackaged && process.env.ELECTRON_RENDERER_URL
      ? process.env.ELECTRON_RENDERER_URL
      : undefined

  mainWindow = createMainWindow(dbHandle?.db ?? null, {
    preload: join(__dirname, '../preload/index.js'),
    rendererHtml: join(__dirname, '../renderer/index.html'),
    rendererUrl,
  })
  coordinator = new CloseCoordinator(mainWindow, () => {
    if (!pendingUpdateInstall) return
    pendingUpdateInstall = false
    setImmediate(() => {
      if (updateService?.quitAndInstallNow() !== true) {
        logger.error('Update install could not be started after safe close')
      }
    })
  })
  initializeUpdateService()

  mainWindow.on('closed', () => {
    aiRuntime?.dispose()
    aiRuntime = null
    aiRuntimeDb = null
    storyRuntime?.dispose()
    storyRuntime = null
    storyRuntimeDb = null
    creationRuntime?.dispose()
    creationRuntime = null
    creationRuntimeDb = null
    agentRuntime?.dispose()
    agentRuntime = null
    agentRuntimeDb = null
    mainWindow = null
    coordinator = null
  })
  mainWindow.webContents.on('did-start-navigation', (_event, _url, _isInPlace, isMainFrame) => {
    if (isMainFrame) {
      aiRuntime?.dispose()
      aiRuntime = null
      aiRuntimeDb = null
      storyRuntime?.dispose()
      storyRuntime = null
      storyRuntimeDb = null
      creationRuntime?.dispose()
      creationRuntime = null
      creationRuntimeDb = null
      agentRuntime?.dispose()
      agentRuntime = null
      agentRuntimeDb = null
    }
  })

  registerIpcHandlers({
    getWindow: () => mainWindow,
    invoke: invokeChannel,
    onAllowClose: () => coordinator?.allowClose(),
    onCancelClose: () => {
      pendingUpdateInstall = false
      coordinator?.cancelClose()
    },
    onQuit: () => coordinator?.quit(),
  })
}

app.setName(APP_NAME)

// Electron/Chromium initialise their profile before the ready event. The
// userData path must therefore be redirected before the single-instance lock
// or any other startup work touches the default profile location.
try {
  userDataDir = configureUserDataDir()
  configureLogging(userDataDir)
} catch (error) {
  console.error('Stardraft could not prepare its data directory', error)
  userDataDir = app.getPath('userData')
}

const gotTheLock = app.requestSingleInstanceLock()

if (!gotTheLock) {
  app.quit()
} else {
  if (isE2E) {
    const bridge = {
      failNextSave: () => {
        testState.failNextSave = true
      },
      failNextExport: () => {
        testState.failNextExport = true
      },
      setNextExportPath: (targetPath: string | null) => {
        testState.nextExportPath = targetPath
      },
      setNextImportPaths: (paths: string[] | null) => {
        testState.nextImportPaths = paths
      },
      setNextExportDirectory: (directory: string | null) => {
        testState.nextExportDirectory = directory
      },
      failNextExportFile: (index: number | null) => {
        testState.failNextExportFile = index
      },
      setNextWorkPackageImportPath: (targetPath: string | null) => {
        testState.nextWorkPackageImportPath = targetPath
      },
      setNextLexiconImportPath: (targetPath: string | null) => {
        testState.nextLexiconImportPath = targetPath
      },
      setNextAvatarImagePath: (targetPath: string | null) => {
        testState.nextAvatarImagePath = targetPath
      },
      failNextBackup: () => {
        testState.failNextBackup = true
      },
      setOutlineText: (payload: { kind: 'work' | 'chapter'; id: string; text: string }) => {
        const handle = dbHandle
        if (handle === null) throw new Error('数据库尚未准备好')
        const nowMs = Date.now()
        if (payload.kind === 'work') saveWorkOutline(handle.db, payload.id, payload.text, nowMs)
        else saveChapterOutline(handle.db, payload.id, payload.text, nowMs)
      },
      updateSetNextCheck: (result: 'available' | 'latest' | 'error') => { testUpdater?.setNextCheck(result) },
      updateEmitProgress: (percent: number) => { testUpdater?.emitProgress(percent) },
      updateCompleteDownload: () => { testUpdater?.completeDownload() },
      updateEmitError: (message: string) => { testUpdater?.emitError(message) },
      getUpdateTestCounts: () => testUpdater?.getCounts() ?? { check: 0, download: 0, cancel: 0, install: 0 },
    }
    ;(globalThis as unknown as { __stardraftTest?: typeof bridge }).__stardraftTest = bridge
  }


  app.on('second-instance', () => {
    if (mainWindow === null) return
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.show()
    mainWindow.focus()
  })

  app.on('window-all-closed', () => {
    app.quit()
  })

  app.on('will-quit', () => {
    stopBackupScheduler()
    disposeSearchIndex()
    if (rhythmTimer !== null) {
      clearInterval(rhythmTimer)
      rhythmTimer = null
    }
    try {
      rhythmRuntime?.endSession()
    } catch (error) {
      logger.warn('Rhythm end-session on quit failed', error)
    }
    rhythmRuntime = null
    const handle = dbHandle
    dbHandle = null
    try {
      handle?.close()
    } catch (error) {
      logger.warn('Library database close failed', error)
    }
    if (startedCleanly) markCleanExitSync(userDataDir)
  })

  app.on('web-contents-created', (_event, contents) => {
    contents.on('will-attach-webview', (navigationEvent) => navigationEvent.preventDefault())
  })

  app.whenReady()
    .then(startup)
    .catch((error: unknown) => {
      logger.error('Stardraft failed to start', error)
      dialog.showErrorBox('星尘手稿启动失败', '应用启动时出现错误，请查看日志后重试。')
      app.quit()
    })

}
