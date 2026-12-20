import { autoUpdater, CancellationToken, type ProgressInfo, type UpdateInfo } from 'electron-updater'
import type { UpdaterAdapter, UpdaterProgress, UpdaterReleaseInfo } from './updates'

function releaseInfo(info: UpdateInfo): UpdaterReleaseInfo {
  const notes = info.releaseNotes
  let releaseNotes: string | null = null
  if (typeof notes === 'string') releaseNotes = notes
  else if (Array.isArray(notes)) releaseNotes = notes.map((note) => note.note ?? '').filter((note) => note.length > 0).join('\n')
  const files = (info.files ?? []) as Array<{ size?: number }>
  const size = files.reduce((sum, file) => sum + (typeof file.size === 'number' ? file.size : 0), 0)
  return {
    version: info.version,
    releaseNotes,
    releaseDate: typeof info.releaseDate === 'string' ? info.releaseDate : null,
    sizeBytes: size > 0 ? size : null,
  }
}

/** The only file that imports electron-updater; state-machine tests inject a fake. */
export function createElectronUpdaterAdapter(feedUrl: string): UpdaterAdapter {
  autoUpdater.autoDownload = false
  autoUpdater.autoInstallOnAppQuit = false
  autoUpdater.allowPrerelease = false
  autoUpdater.setFeedURL({ provider: 'generic', url: feedUrl })
  let cancelToken: CancellationToken | null = null

  return {
    checkForUpdates: async () => autoUpdater.checkForUpdates(),
    downloadUpdate: async () => {
      const token = new CancellationToken()
      cancelToken = token
      try {
        return await autoUpdater.downloadUpdate(token)
      } finally {
        if (cancelToken === token) cancelToken = null
      }
    },
    cancelDownload: () => { cancelToken?.cancel() },
    quitAndInstall: () => { autoUpdater.quitAndInstall(false, true) },
    onChecking: (listener) => {
      const handler = (): void => listener()
      autoUpdater.on('checking-for-update', handler)
      return () => autoUpdater.removeListener('checking-for-update', handler)
    },
    onAvailable: (listener) => {
      const handler = (info: UpdateInfo): void => listener(releaseInfo(info))
      autoUpdater.on('update-available', handler)
      return () => autoUpdater.removeListener('update-available', handler)
    },
    onNotAvailable: (listener) => {
      const handler = (info: UpdateInfo): void => listener(releaseInfo(info))
      autoUpdater.on('update-not-available', handler)
      return () => autoUpdater.removeListener('update-not-available', handler)
    },
    onProgress: (listener) => {
      const handler = (progress: ProgressInfo): void => listener({ percent: progress.percent } satisfies UpdaterProgress)
      autoUpdater.on('download-progress', handler)
      return () => autoUpdater.removeListener('download-progress', handler)
    },
    onDownloaded: (listener) => {
      const handler = (info: UpdateInfo): void => listener(releaseInfo(info))
      autoUpdater.on('update-downloaded', handler)
      return () => autoUpdater.removeListener('update-downloaded', handler)
    },
    onError: (listener) => {
      const handler = (error: Error): void => listener(error)
      autoUpdater.on('error', handler)
      return () => autoUpdater.removeListener('error', handler)
    },
  }
}
