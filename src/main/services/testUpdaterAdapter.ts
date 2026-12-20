import type { UpdaterAdapter, UpdaterProgress, UpdaterReleaseInfo } from './updates'

export type FakeCheckResult = 'available' | 'latest' | 'error'

/** Only instantiated when STARDRAFT_E2E=1; never reads files or the network. */
export class FakeUpdaterAdapter implements UpdaterAdapter {
  checkCalls = 0
  downloadCalls = 0
  cancelCalls = 0
  installCalls = 0
  private nextCheck: FakeCheckResult = 'available'
  private checking = new Set<() => void>()
  private available = new Set<(info: UpdaterReleaseInfo) => void>()
  private notAvailable = new Set<(info: UpdaterReleaseInfo) => void>()
  private progress = new Set<(progress: UpdaterProgress) => void>()
  private downloaded = new Set<(info: UpdaterReleaseInfo) => void>()
  private errors = new Set<(error: unknown) => void>()
  private pendingDownloadResolve: (() => void) | null = null

  private readonly release: UpdaterReleaseInfo = { version: '1.0.1', releaseNotes: '• 修复更新中心的小问题\n• 提高大书稿稳定性', releaseDate: '2026-12-21', sizeBytes: 2_500_000 }

  setNextCheck(result: FakeCheckResult): void { this.nextCheck = result }
  emitProgress(percent: number): void { for (const fn of this.progress) fn({ percent }) }
  completeDownload(): void { for (const fn of this.downloaded) fn(this.release); this.pendingDownloadResolve?.(); this.pendingDownloadResolve = null }
  emitError(message: string): void { for (const fn of this.errors) fn(new Error(message)) }
  getCounts(): { check: number; download: number; cancel: number; install: number } { return { check: this.checkCalls, download: this.downloadCalls, cancel: this.cancelCalls, install: this.installCalls } }

  checkForUpdates(): Promise<unknown> {
    this.checkCalls += 1
    for (const fn of this.checking) fn()
    if (this.nextCheck === 'available') for (const fn of this.available) fn(this.release)
    else if (this.nextCheck === 'latest') for (const fn of this.notAvailable) fn(this.release)
    else for (const fn of this.errors) fn(new Error('simulated update feed offline ENOTFOUND'))
    return Promise.resolve()
  }
  downloadUpdate(): Promise<unknown> {
    this.downloadCalls += 1
    this.emitProgress(35)
    return new Promise<void>((resolve) => { this.pendingDownloadResolve = resolve })
  }
  cancelDownload(): void {
    this.cancelCalls += 1
    this.pendingDownloadResolve?.()
    this.pendingDownloadResolve = null
  }
  quitAndInstall(): void { this.installCalls += 1 }
  onChecking(listener: () => void): () => void { this.checking.add(listener); return () => this.checking.delete(listener) }
  onAvailable(listener: (info: UpdaterReleaseInfo) => void): () => void { this.available.add(listener); return () => this.available.delete(listener) }
  onNotAvailable(listener: (info: UpdaterReleaseInfo) => void): () => void { this.notAvailable.add(listener); return () => this.notAvailable.delete(listener) }
  onProgress(listener: (progress: UpdaterProgress) => void): () => void { this.progress.add(listener); return () => this.progress.delete(listener) }
  onDownloaded(listener: (info: UpdaterReleaseInfo) => void): () => void { this.downloaded.add(listener); return () => this.downloaded.delete(listener) }
  onError(listener: (error: unknown) => void): () => void { this.errors.add(listener); return () => this.errors.delete(listener) }
}
