import { join } from 'node:path'
import { app, BrowserWindow, clipboard, dialog, Menu, nativeTheme, session, shell } from 'electron'
import { APP_ID, APP_NAME } from '@shared/defaults'
import { IPC_CHANNELS } from '@shared/ipc'
import type { AppInfo, ExportOutcome, ExportTxtRequest } from '@shared/types'
import { CloseCoordinator } from './close-coordinator'
import { openDatabase, type DatabaseHandle } from './db/client'
import type { Db } from './db/repositories'
import { AppError } from './errors'
import { failureResult } from './ipc/envelope'
import { dispatchInvoke, type InvokeDependencies } from './ipc/handlers'
import { registerIpcHandlers } from './ipc/register'
import { configureLogging, logger } from './logger'
import {
  configureUserDataDir,
  resolveDatabaseFile,
  resolveMigrationsFolder,
} from './paths'
import { prepareTxtExport, writeTextFileAtomically } from './services/export'
import { getSettings } from './services/settings'
import {
  applyTheme,
  createMainWindow,
  refreshWindowBackground,
} from './window'

let mainWindow: BrowserWindow | null = null
let coordinator: CloseCoordinator | null = null
let dbHandle: DatabaseHandle | null = null
let userDataDir = ''
let lastExportPath: string | null = null
const isE2E = process.env.STARDRAFT_E2E === '1'
const testState = {
  failNextSave: false,
  failNextExport: false,
  nextExportPath: null as string | null,
}

function tryOpenDatabase(): boolean {
  if (dbHandle !== null) return true
  try {
    dbHandle = openDatabase({
      filePath: resolveDatabaseFile(userDataDir),
      migrationsFolder: resolveMigrationsFolder(),
    })
    logger.info('Library database opened')
    return true
  } catch (error) {
    logger.error('Library database could not be opened', error)
    return false
  }
}

function appInfo(): AppInfo {
  return {
    name: APP_NAME,
    version: app.getVersion(),
    dataDir: userDataDir,
  }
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

async function copyDataDirPath(): Promise<void> {
  try {
    clipboard.writeText(userDataDir)
  } catch (error) {
    throw new AppError('IO_FAILED', '无法复制数据目录路径，请重试。', { cause: error })
  }
}

async function exportWithDialog(db: Db, request: ExportTxtRequest): Promise<ExportOutcome> {
  if (isE2E && testState.failNextExport) {
    testState.failNextExport = false
    throw new AppError('EXPORT_FAILED', '模拟导出失败：无法写入测试文件。')
  }

  const prepared = prepareTxtExport(db, request)

  if (isE2E && testState.nextExportPath !== null) {
    const filePath = testState.nextExportPath
    testState.nextExportPath = null
    await writeTextFileAtomically(filePath, prepared.text)
    lastExportPath = filePath
    return { canceled: false, path: filePath }
  }

  const defaultPath = join(app.getPath('documents'), prepared.defaultFileName)
  const options = {
    title: '导出 TXT',
    defaultPath,
    filters: [{ name: '文本文件', extensions: ['txt'] }],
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

  if (result.canceled || !result.filePath) return { canceled: true }

  const filePath = result.filePath.toLowerCase().endsWith('.txt')
    ? result.filePath
    : `${result.filePath}.txt`

  await writeTextFileAtomically(filePath, prepared.text)
  lastExportPath = filePath
  return { canceled: false, path: filePath }
}

function revealLastExport(): void {
  if (lastExportPath !== null) shell.showItemInFolder(lastExportPath)
}

function makeDependencies(db: Db): InvokeDependencies {
  return {
    db,
    now: () => Date.now(),
    getAppInfo: appInfo,
    applyTheme,
    exportWithDialog: (request) => exportWithDialog(db, request),
    revealLast: revealLastExport,
    openDataDir,
    copyDataDirPath,
    logError: (error, channel) => logger.error(`[${channel}]`, error),
  }
}

async function invokeChannel(channel: string, payload: unknown) {
  if (channel === IPC_CHANNELS.appBootstrap) {
    tryOpenDatabase()
  }
  if (dbHandle === null) {
    return failureResult({
      code: 'PERSISTENCE_FAILED',
      message: '无法打开作品库。请检查数据目录权限或磁盘空间后重试。',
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

  session.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => {
    callback(false)
  })
  session.defaultSession.setPermissionCheckHandler(() => false)
  nativeTheme.on('updated', refreshWindowBackground)

  if (tryOpenDatabase() && dbHandle !== null) {
    applyTheme(getSettings(dbHandle.db).theme)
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
  coordinator = new CloseCoordinator(mainWindow)

  mainWindow.on('closed', () => {
    mainWindow = null
    coordinator = null
  })

  registerIpcHandlers({
    getWindow: () => mainWindow,
    invoke: invokeChannel,
    onAllowClose: () => coordinator?.allowClose(),
    onCancelClose: () => coordinator?.cancelClose(),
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
    const handle = dbHandle
    dbHandle = null
    try {
      handle?.close()
    } catch (error) {
      logger.warn('Library database close failed', error)
    }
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
