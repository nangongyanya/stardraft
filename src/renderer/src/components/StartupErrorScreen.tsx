import { useState } from 'react'
import { Copy, FolderOpen, ShieldAlert, TriangleAlert } from 'lucide-react'
import { useAppStore } from '../stores/appStore'

interface StartupErrorScreenProps {
  onRetry: () => void
}

export function StartupErrorScreen({ onRetry }: StartupErrorScreenProps) {
  const failure = useAppStore((state) => state.startupFailure)
  const errorMessage = useAppStore((state) => state.errorMessage)
  const dataDir = useAppStore((state) => state.startupDataDir)
  const backupsDir = useAppStore((state) => state.startupBackupsDir)
  const [pathError, setPathError] = useState<string | null>(null)

  async function openDataDir(): Promise<void> {
    setPathError(null)
    const result = await window.stardraft.app.openDataDir().catch(() => null)
    if (result === null || !result.ok) {
      setPathError(result?.ok === false ? result.error.message : '无法打开数据目录。')
    }
  }

  async function copyPath(): Promise<void> {
    setPathError(null)
    const result = await window.stardraft.app.copyDataDirPath().catch(() => null)
    if (result === null || !result.ok) {
      setPathError(result?.ok === false ? result.error.message : '无法复制数据目录路径。')
    }
  }

  const integrityFailure = failure?.code === 'INTEGRITY_FAILED'
  const title = failure?.title ?? '暂时无法打开书库'
  const Icon = integrityFailure ? ShieldAlert : TriangleAlert
  return (
    <div className="boot-screen boot-error startup-error-screen" role="alert">
      <div className="boot-error-icon">
        <Icon size={32} strokeWidth={1.5} />
      </div>
      <h1>{title}</h1>
      <p>{errorMessage ?? '请检查数据目录后重试。'}</p>
      {dataDir !== null ? (
        <div className="startup-path-block">
          <code className="startup-path">{dataDir}</code>
          <div className="dialog-actions-centered">
            <button type="button" className="btn btn-secondary" onClick={() => void copyPath()}>
              <Copy size={16} strokeWidth={1.5} />
              复制数据路径
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => void openDataDir()}>
              <FolderOpen size={16} strokeWidth={1.5} />
              打开数据目录
            </button>
          </div>
          {pathError !== null ? <p className="field-error">{pathError}</p> : null}
        </div>
      ) : null}
      {integrityFailure && backupsDir !== null ? (
        <p className="startup-backup-hint">
          如果你有备份，请保留当前数据目录，并在数据目录的 backups 文件夹中查找可用备份（{backupsDir}）。
        </p>
      ) : null}
      <div className="dialog-actions-centered">
        <button type="button" className="btn btn-secondary" onClick={() => window.stardraft.app.quit()}>
          退出应用
        </button>
        <button type="button" className="btn btn-primary" onClick={onRetry}>
          重试检查
        </button>
      </div>
    </div>
  )
}
