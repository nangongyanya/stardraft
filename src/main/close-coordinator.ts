import type { BrowserWindow } from 'electron'
import { IPC_CHANNELS } from '@shared/ipc'

const LOADED_SETTLE_MS = 300

/**
 * Main-side half of the save-before-close handshake (tech.md §3.5).
 * The renderer has the final say while it is ready; a blank/loading window or
 * a crashed renderer must never trap the user.
 */
export class CloseCoordinator {
  private allowed = false
  private waiting = false
  private rendererReady = false

  constructor(
    private readonly window: BrowserWindow,
    private readonly onAllowed?: () => void,
  ) {
    window.on('close', (event) => {
      if (this.allowed) return
      if (!this.rendererReady) {
        this.allowed = true
        return
      }
      event.preventDefault()
      if (this.waiting) return
      this.waiting = true
      window.webContents.send(IPC_CHANNELS.appCloseRequested)
    })

    window.webContents.once('did-finish-load', () => {
      setTimeout(() => {
        if (!window.isDestroyed()) this.rendererReady = true
      }, LOADED_SETTLE_MS)
    })

    window.webContents.on('render-process-gone', () => {
      this.allowed = true
      if (!window.isDestroyed()) window.close()
    })
  }

  allowClose(): void {
    this.allowed = true
    if (!this.window.isDestroyed()) this.window.close()
    this.onAllowed?.()
  }

  cancelClose(): void {
    this.waiting = false
  }

  quit(): void {
    this.allowed = true
    this.window.close()
  }
}
