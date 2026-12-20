import { describe, expect, it } from 'vitest'
import type { UpdateStatus } from '@shared/types'
import {
  UpdateService,
  type UpdaterAdapter,
  type UpdaterProgress,
  type UpdaterReleaseInfo,
} from '../../src/main/services/updates'

class FakeAdapter implements UpdaterAdapter {
  checkCalls = 0
  downloadCalls = 0
  cancelCalls = 0
  installCalls = 0
  checkImpl: () => Promise<unknown> = async () => { this.emitChecking(); this.emitAvailable(release) }
  downloadImpl: () => Promise<unknown> = async () => { this.emitProgress(40) }
  private checking = new Set<() => void>()
  private available = new Set<(info: UpdaterReleaseInfo) => void>()
  private notAvailable = new Set<(info: UpdaterReleaseInfo) => void>()
  private progress = new Set<(info: UpdaterProgress) => void>()
  private downloaded = new Set<(info: UpdaterReleaseInfo) => void>()
  private errors = new Set<(error: unknown) => void>()
  emitChecking(): void { for (const fn of this.checking) fn() }
  emitAvailable(info: UpdaterReleaseInfo = release): void { for (const fn of this.available) fn(info) }
  emitNotAvailable(info: UpdaterReleaseInfo = release): void { for (const fn of this.notAvailable) fn(info) }
  emitProgress(percent: number): void { for (const fn of this.progress) fn({ percent }) }
  emitDownloaded(info: UpdaterReleaseInfo = release): void { for (const fn of this.downloaded) fn(info) }
  emitError(error: unknown): void { for (const fn of this.errors) fn(error) }
  checkForUpdates(): Promise<unknown> { this.checkCalls += 1; return this.checkImpl() }
  downloadUpdate(): Promise<unknown> { this.downloadCalls += 1; return this.downloadImpl() }
  cancelDownload(): void { this.cancelCalls += 1 }
  quitAndInstall(): void { this.installCalls += 1 }
  onChecking(listener: () => void): () => void { this.checking.add(listener); return () => this.checking.delete(listener) }
  onAvailable(listener: (info: UpdaterReleaseInfo) => void): () => void { this.available.add(listener); return () => this.available.delete(listener) }
  onNotAvailable(listener: (info: UpdaterReleaseInfo) => void): () => void { this.notAvailable.add(listener); return () => this.notAvailable.delete(listener) }
  onProgress(listener: (progress: UpdaterProgress) => void): () => void { this.progress.add(listener); return () => this.progress.delete(listener) }
  onDownloaded(listener: (info: UpdaterReleaseInfo) => void): () => void { this.downloaded.add(listener); return () => this.downloaded.delete(listener) }
  onError(listener: (error: unknown) => void): () => void { this.errors.add(listener); return () => this.errors.delete(listener) }
}

const release: UpdaterReleaseInfo = { version: '1.0.1', releaseNotes: '修复小问题', releaseDate: '2026-12-20', sizeBytes: 2_000_000 }

function serviceWith(adapter: FakeAdapter, enabled = true, logs: string[] = []): { service: UpdateService; statuses: UpdateStatus[] } {
  const statuses: UpdateStatus[] = []
  const service = new UpdateService({ enabled, currentVersion: '1.0.0', adapter, onStatus: (status) => statuses.push(status), logError: (message) => logs.push(message) })
  return { service, statuses }
}

describe('v1.0 UpdateService state machine', () => {
  it('disabled builds never request, download, cancel or install and never claim an update', async () => {
    const adapter = new FakeAdapter()
    const { service, statuses } = serviceWith(adapter, false)
    expect(service.getStatus()).toMatchObject({ state: 'disabled', currentVersion: '1.0.0', availableVersion: null })
    expect(await service.check()).toMatchObject({ state: 'disabled' })
    expect(await service.download()).toMatchObject({ state: 'disabled' })
    expect(await service.cancelDownload()).toMatchObject({ state: 'disabled' })
    expect(() => service.install()).toThrow(/尚未下载完成/)
    expect(adapter.checkCalls + adapter.downloadCalls + adapter.cancelCalls + adapter.installCalls).toBe(0)
    expect(statuses).toHaveLength(0)
    service.dispose()
  })

  it('only checks when asked, exposes available metadata, downloads with progress and installs only after explicit handoff', async () => {
    const adapter = new FakeAdapter()
    let installRequested = 0
    const statuses: UpdateStatus[] = []
    const service = new UpdateService({ enabled: true, currentVersion: '1.0.0', adapter, onStatus: (s) => statuses.push(s), onInstallRequested: () => { installRequested += 1 } })
    expect(adapter.checkCalls).toBe(0)
    expect(service.getStatus().state).toBe('idle')
    const available = await service.check()
    expect(adapter.checkCalls).toBe(1)
    expect(available).toMatchObject({ state: 'available', availableVersion: '1.0.1', releaseNotes: '修复小问题', sizeBytes: 2_000_000, progress: null })
    expect(statuses.map((s) => s.state)).toEqual(['checking', 'checking', 'available'])
    await service.download()
    expect(adapter.downloadCalls).toBe(1)
    expect(service.getStatus()).toMatchObject({ state: 'downloading', progress: 40 })
    adapter.emitProgress(100.6)
    expect(service.getStatus().progress).toBe(100)
    adapter.emitDownloaded()
    expect(service.getStatus()).toMatchObject({ state: 'downloaded', progress: 100, availableVersion: '1.0.1' })
    // Install is a handoff to the safe-close flow, not an immediate restart.
    expect(service.install()).toMatchObject({ state: 'downloaded' })
    expect(installRequested).toBe(1)
    expect(adapter.installCalls).toBe(0)
    expect(service.quitAndInstallNow()).toBe(true)
    expect(adapter.installCalls).toBe(1)
    service.dispose()
  })

  it('keeps a latest result and blocks concurrent checks/downloads', async () => {
    const adapter = new FakeAdapter()
    const checkGate: { resolve: (() => void) | null } = { resolve: null }
    adapter.checkImpl = () => new Promise<void>((resolve) => { adapter.emitChecking(); checkGate.resolve = resolve })
    const { service } = serviceWith(adapter)
    const pending = service.check()
    expect(service.getStatus().state).toBe('checking')
    await service.check()
    expect(adapter.checkCalls).toBe(1)
    checkGate.resolve?.()
    await pending
    expect(service.getStatus().state).toBe('checking')
    adapter.emitNotAvailable()
    expect(service.getStatus()).toMatchObject({ state: 'latest', availableVersion: null })
    await service.download()
    expect(adapter.downloadCalls).toBe(0)
    adapter.checkImpl = async () => { adapter.emitChecking(); adapter.emitAvailable() }
    await service.check()
    expect(service.getStatus().state).toBe('available')
    service.dispose()
  })

  it('cancel marks the download available again and ignores late progress/download/error events', async () => {
    const adapter = new FakeAdapter()
    const downloadGate: { reject: ((error: Error) => void) | null } = { reject: null }
    adapter.downloadImpl = () => new Promise<void>((_resolve, reject) => { downloadGate.reject = reject })
    const { service } = serviceWith(adapter)
    await service.check()
    const pending = service.download()
    expect(service.getStatus().state).toBe('downloading')
    const cancelled = await service.cancelDownload()
    expect(cancelled).toMatchObject({ state: 'available', progress: null, availableVersion: '1.0.1' })
    expect(adapter.cancelCalls).toBe(1)
    adapter.emitProgress(80)
    adapter.emitDownloaded()
    adapter.emitError(new Error('cancelled'))
    expect(service.getStatus().state).toBe('available')
    downloadGate.reject?.(new Error('cancelled by user'))
    await pending
    expect(service.getStatus()).toMatchObject({ state: 'available', error: null })
    service.dispose()
  })

  it('maps network, disk, TLS and signature errors to friendly messages without leaking raw URLs', async () => {
    const logs: string[] = []
    const adapter = new FakeAdapter()
    const { service } = serviceWith(adapter, true, logs)
    adapter.checkImpl = async () => { adapter.emitChecking(); adapter.emitError(new Error('request https://updates.example.com/?token=SUPERSECRET failed: getaddrinfo ENOTFOUND')) }
    const status = await service.check()
    expect(status.state).toBe('error')
    expect(status.error?.code).toBe('network')
    expect(status.error?.message).toContain('无法连接更新服务')
    expect(JSON.stringify(status)).not.toContain('SUPERSECRET')
    expect(JSON.stringify(status)).not.toContain('updates.example.com')
    expect(logs.join('\n')).toContain('Update failed')
    for (const [raw, code] of [['ENOSPC: no space left on device', 'disk_full'], ['self signed certificate', 'tls_failed'], ['code signature publisher mismatch', 'signature_failed']] as const) {
      adapter.checkImpl = async () => { adapter.emitChecking(); adapter.emitError(new Error(raw)) }
      const errorStatus = await service.check()
      expect(errorStatus.error?.code).toBe(code)
      expect(errorStatus.error?.message).not.toContain(raw)
    }
    service.dispose()
  })

  it('allows retry after a download error only when a real update is available', async () => {
    const adapter = new FakeAdapter()
    adapter.downloadImpl = async () => { adapter.emitProgress(10); adapter.emitError(new Error('ENOSPC')) }
    const { service } = serviceWith(adapter)
    await service.check()
    const failed = await service.download()
    expect(failed).toMatchObject({ state: 'error', availableVersion: '1.0.1' })
    expect(failed.error?.code).toBe('disk_full')
    adapter.downloadImpl = async () => { adapter.emitProgress(50); adapter.emitDownloaded() }
    const retried = await service.download()
    expect(retried.state).toBe('downloaded')
    expect(adapter.downloadCalls).toBe(2)
    service.dispose()
  })
})
