import { app, BrowserWindow, nativeTheme, screen } from 'electron'
import type { Rectangle } from 'electron'
import {
  APP_NAME,
  WINDOW_DEFAULT_HEIGHT,
  WINDOW_DEFAULT_WIDTH,
  WINDOW_MIN_HEIGHT,
  WINDOW_MIN_WIDTH,
} from '@shared/defaults'
import type { Theme, WindowState } from '@shared/types'
import { getWindowState, setWindowState } from './services/settings'
import type { Db } from './db/repositories'
import { logger } from './logger'

const BACKGROUND_LIGHT = '#F2EEE6'
const BACKGROUND_DARK = '#161513'

export function currentBackgroundColor(): string {
  return nativeTheme.shouldUseDarkColors ? BACKGROUND_DARK : BACKGROUND_LIGHT
}

export function applyTheme(theme: Theme): void {
  nativeTheme.themeSource = theme
  const background = currentBackgroundColor()
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) window.setBackgroundColor(background)
  }
}

export function refreshWindowBackground(): void {
  const background = currentBackgroundColor()
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) window.setBackgroundColor(background)
  }
}

function intersectsEnough(bounds: WindowState, workArea: Rectangle): boolean {
  const overlapWidth =
    Math.min(bounds.x + bounds.width, workArea.x + workArea.width) -
    Math.max(bounds.x, workArea.x)
  const overlapHeight =
    Math.min(bounds.y + bounds.height, workArea.y + workArea.height) -
    Math.max(bounds.y, workArea.y)
  return overlapWidth >= 120 && overlapHeight >= 80
}

export function initialWindowBounds(saved: WindowState | null): {
  bounds: Rectangle
  isMaximized: boolean
} {
  if (
    saved !== null &&
    saved.width >= WINDOW_MIN_WIDTH &&
    saved.height >= WINDOW_MIN_HEIGHT &&
    screen.getAllDisplays().some((display) => intersectsEnough(saved, display.workArea))
  ) {
    return {
      bounds: { x: saved.x, y: saved.y, width: saved.width, height: saved.height },
      isMaximized: saved.isMaximized,
    }
  }

  const workArea = screen.getPrimaryDisplay().workArea
  const width = Math.min(WINDOW_DEFAULT_WIDTH, Math.max(WINDOW_MIN_WIDTH, workArea.width - 48))
  const height = Math.min(WINDOW_DEFAULT_HEIGHT, Math.max(WINDOW_MIN_HEIGHT, workArea.height - 48))
  return {
    bounds: {
      x: Math.round(workArea.x + (workArea.width - width) / 2),
      y: Math.round(workArea.y + (workArea.height - height) / 2),
      width,
      height,
    },
    isMaximized: saved?.isMaximized ?? false,
  }
}

export interface MainWindowPaths {
  preload: string
  rendererHtml: string
  rendererUrl?: string
}

export function createMainWindow(db: Db | null, paths: MainWindowPaths): BrowserWindow {
  const saved = db === null ? null : getWindowState(db)
  const { bounds, isMaximized } = initialWindowBounds(saved)

  const window = new BrowserWindow({
    ...bounds,
    minWidth: WINDOW_MIN_WIDTH,
    minHeight: WINDOW_MIN_HEIGHT,
    title: APP_NAME,
    show: false,
    backgroundColor: currentBackgroundColor(),
    autoHideMenuBar: true,
    webPreferences: {
      preload: paths.preload,
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
      spellcheck: false,
      devTools: !app.isPackaged,
    },
  })

  window.once('ready-to-show', () => {
    if (window.isDestroyed()) return
    if (isMaximized) window.maximize()
    window.show()
  })

  let saveTimer: NodeJS.Timeout | null = null

  const saveState = (): void => {
    if (db === null || window.isDestroyed()) return
    try {
      const normalBounds = window.isMaximized() || window.isMinimized()
        ? window.getNormalBounds()
        : window.getBounds()
      const state: WindowState = {
        x: Math.round(normalBounds.x),
        y: Math.round(normalBounds.y),
        width: Math.round(normalBounds.width),
        height: Math.round(normalBounds.height),
        isMaximized: window.isMaximized(),
      }
      setWindowState(db, state, Date.now())
    } catch (error) {
      logger.warn('window state could not be saved', error)
    }
  }

  const scheduleSave = (): void => {
    if (window.isMinimized()) return
    if (saveTimer !== null) clearTimeout(saveTimer)
    saveTimer = setTimeout(() => {
      saveTimer = null
      saveState()
    }, 500)
  }

  window.on('resize', scheduleSave)
  window.on('move', scheduleSave)
  window.on('maximize', scheduleSave)
  window.on('unmaximize', scheduleSave)
  window.on('close', () => {
    if (saveTimer !== null) {
      clearTimeout(saveTimer)
      saveTimer = null
    }
    saveState()
  })

  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-navigate', (event) => event.preventDefault())
  window.webContents.on('will-attach-webview', (event) => event.preventDefault())

  if (paths.rendererUrl !== undefined) {
    void window.loadURL(paths.rendererUrl)
  } else {
    void window.loadFile(paths.rendererHtml)
  }

  return window
}
