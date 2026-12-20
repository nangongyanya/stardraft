import type { UpdateError, UpdateStatus } from '@shared/types'
import { AppError } from '../errors'

export interface UpdaterReleaseInfo {
  version: string
  releaseNotes: string | null
  releaseDate: string | null
  sizeBytes: number | null
}

export interface UpdaterProgress {
  percent: number
}

/** Thin adapter so the state machine never depends on electron-updater in tests. */
export interface UpdaterAdapter {
  checkForUpdates(): Promise<unknown>
  downloadUpdate(): Promise<unknown>
  cancelDownload(): void
  quitAndInstall(): void
  onChecking(listener: () => void): () => void
  onAvailable(listener: (info: UpdaterReleaseInfo) => void): () => void
  onNotAvailable(listener: (info: UpdaterReleaseInfo) => void): () => void
  onProgress(listener: (progress: UpdaterProgress) => void): () => void
  onDownloaded(listener: (info: UpdaterReleaseInfo) => void): () => void
  onError(listener: (error: unknown) => void): () => void
}

export interface UpdateServiceOptions {
  enabled: boolean
  currentVersion: string
  adapter: UpdaterAdapter | null
  onStatus?: (status: UpdateStatus) => void
  onInstallRequested?: () => void
  logError?: (message: string) => void
}

function baseStatus(enabled: boolean, currentVersion: string): UpdateStatus {
  return {
    state: enabled ? 'idle' : 'disabled',
    currentVersion,
    availableVersion: null,
    releaseNotes: null,
    releaseDate: null,
    sizeBytes: null,
    progress: null,
    error: null,
  }
}

function safeError(error: unknown, logError?: (message: string) => void): UpdateError {
  const raw = error instanceof Error ? `${error.name} ${error.message}` : String(error)
  // Raw updater errors can contain feed URLs. Keep details only in the sanitized
  // technical log entry, never return them to the renderer.
  try {
    logError?.(`Update failed: ${raw.slice(0, 500)}`)
  } catch {
    // Logging must never change the update state.
  }
  const message = raw.toLowerCase()
  if (message.includes('enospc') || message.includes('no space') || message.includes('disk full')) {
    return { code: 'disk_full', message: '磁盘空间不足，无法下载更新。请清理空间后重试。' }
  }
  if (message.includes('certificate') || message.includes('cert ') || message.includes('tls') || message.includes('self signed')) {
    return { code: 'tls_failed', message: '更新服务的证书校验失败，已停止更新。请检查网络或稍后重试。' }
  }
  if (message.includes('signature') || message.includes('code sign') || message.includes('publisher')) {
    return { code: 'signature_failed', message: '更新包的签名校验失败，已停止更新。请手动下载官方安装包。' }
  }
  if (message.includes('enotfound') || message.includes('econnrefused') || message.includes('econnreset') || message.includes('etimedout') || message.includes('network') || message.includes('offline')) {
    return { code: 'network', message: '无法连接更新服务。请检查网络后重试，或稍后手动下载安装包。' }
  }
  if (message.includes('404') || message.includes('not found')) {
    return { code: 'not_found', message: '更新服务暂时不可用，请稍后重试。' }
  }
  return { code: 'update_failed', message: '检查或下载更新失败，请重试。若仍失败，可手动下载安装包。' }
}

export class UpdateService {
  private status: UpdateStatus
  private readonly enabled: boolean
  private readonly adapter: UpdaterAdapter | null
  private readonly onStatus: ((status: UpdateStatus) => void) | undefined
  private readonly onInstallRequested: (() => void) | undefined
  private readonly logError: ((message: string) => void) | undefined
  private readonly unsubscribe: Array<() => void> = []
  private cancelRequested = false
  private disposed = false

  constructor(options: UpdateServiceOptions) {
    this.enabled = options.enabled && options.adapter !== null
    this.adapter = this.enabled ? options.adapter : null
    this.onStatus = options.onStatus
    this.onInstallRequested = options.onInstallRequested
    this.logError = options.logError
    this.status = baseStatus(this.enabled, options.currentVersion)
    if (this.adapter === null) return
    const adapter = this.adapter
    this.unsubscribe.push(
      adapter.onChecking(() => this.patch({ state: 'checking', progress: null, error: null })),
      adapter.onAvailable((info) => this.patch(this.releasePatch(info, 'available'))),
      adapter.onNotAvailable((info) => this.patch({ ...this.releasePatch(info, 'latest'), availableVersion: null, sizeBytes: null, releaseNotes: null, progress: null, error: null })),
      adapter.onProgress((progress) => { if (!this.cancelRequested) this.patch({ state: 'downloading', progress: Math.max(0, Math.min(100, Math.round(progress.percent))), error: null }) }),
      adapter.onDownloaded((info) => { if (!this.cancelRequested) this.patch({ ...this.releasePatch(info, 'downloaded'), progress: 100, error: null }) }),
      adapter.onError((error) => {
        if (this.cancelRequested) return
        this.patch({ state: 'error', error: safeError(error, this.logError), progress: null })
      }),
    )
  }

  getStatus(): UpdateStatus {
    return { ...this.status, error: this.status.error === null ? null : { ...this.status.error } }
  }

  private releasePatch(info: UpdaterReleaseInfo, state: 'available' | 'latest' | 'downloaded'): Partial<UpdateStatus> {
    return {
      state,
      availableVersion: info.version,
      releaseNotes: info.releaseNotes,
      releaseDate: info.releaseDate,
      sizeBytes: info.sizeBytes,
      progress: null,
      error: null,
    }
  }

  private patch(patch: Partial<UpdateStatus>): void {
    if (this.disposed) return
    this.status = { ...this.status, ...patch }
    try {
      this.onStatus?.(this.getStatus())
    } catch {
      // A destroyed window must not break the update state machine.
    }
  }

  async check(): Promise<UpdateStatus> {
    if (!this.enabled || this.adapter === null) return this.getStatus()
    if (this.status.state === 'checking' || this.status.state === 'downloading' || this.status.state === 'downloaded') return this.getStatus()
    this.cancelRequested = false
    this.patch({ state: 'checking', error: null, progress: null, availableVersion: null, releaseNotes: null, releaseDate: null, sizeBytes: null })
    try {
      await this.adapter.checkForUpdates()
    } catch (error) {
      if (this.status.state !== 'error') this.patch({ state: 'error', error: safeError(error, this.logError), progress: null })
    }
    return this.getStatus()
  }

  async download(): Promise<UpdateStatus> {
    if (!this.enabled || this.adapter === null) return this.getStatus()
    if (this.status.state !== 'available' && !(this.status.state === 'error' && this.status.availableVersion !== null)) return this.getStatus()
    this.cancelRequested = false
    this.patch({ state: 'downloading', progress: 0, error: null })
    // Start the long-running download in the background so renderer IPC returns
    // immediately and the cancel button/remaining UI stay responsive.
    void this.adapter.downloadUpdate().catch((error: unknown) => {
      if (!this.cancelRequested && !this.isDownloaded()) this.patch({ state: 'error', error: safeError(error, this.logError), progress: null })
    })
    return this.getStatus()
  }

  private isDownloaded(): boolean {
    return this.status.state === 'downloaded'
  }

  async cancelDownload(): Promise<UpdateStatus> {
    if (!this.enabled || this.adapter === null || this.status.state !== 'downloading') return this.getStatus()
    this.cancelRequested = true
    try {
      this.adapter.cancelDownload()
    } catch (error) {
      this.logError?.(`Update cancel failed: ${error instanceof Error ? error.message : String(error)}`)
    }
    if (this.status.state === 'downloading') this.patch({ state: 'available', progress: null, error: null })
    return this.getStatus()
  }

  /** Asks main to start the existing safe-close handshake; does not exit directly. */
  install(): UpdateStatus {
    if (this.status.state !== 'downloaded') throw new AppError('UPDATE_FAILED', '更新尚未下载完成，暂时不能安装。')
    this.onInstallRequested?.()
    return this.getStatus()
  }

  /** Called only after the renderer allowed the window to close. */
  quitAndInstallNow(): boolean {
    if (this.status.state !== 'downloaded' || this.adapter === null) return false
    try {
      this.adapter.quitAndInstall()
      return true
    } catch (error) {
      this.patch({ state: 'error', error: safeError(error, this.logError), progress: null })
      return false
    }
  }

  dispose(): void {
    this.disposed = true
    for (const off of this.unsubscribe.splice(0)) off()
    try {
      this.adapter?.cancelDownload()
    } catch {
      // best effort during window teardown
    }
  }
}
