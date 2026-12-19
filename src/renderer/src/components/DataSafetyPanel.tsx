import { useCallback, useEffect, useState } from 'react'
import { DatabaseBackup, RotateCcw, TriangleAlert } from 'lucide-react'
import type { BackupKind, BackupSummary } from '@shared/types'
import { ConfirmDialog } from './ConfirmDialog'
import { flushActiveDraft } from '../lib/activeDraftFlush'
import { formatBackupSize, formatDateTime } from '../lib/format'

interface DataSafetyPanelProps {
  active: boolean
  onBusyChange?: (busy: boolean) => void
}

const KIND_LABELS: Record<BackupKind, string> = {
  auto: '自动',
  manual: '手动',
  pre_migration: '迁移前',
  pre_restore: '恢复前',
}

export function DataSafetyPanel({ active, onBusyChange }: DataSafetyPanelProps) {
  const [backups, setBackups] = useState<BackupSummary[]>([])
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [confirmBackup, setConfirmBackup] = useState<BackupSummary | null>(null)

  const reload = useCallback(async (): Promise<void> => {
    setLoading(true)
    setError(null)
    try {
      const result = await window.stardraft.backups.list()
      if (result.ok) setBackups(result.data)
      else setError(result.error.message)
    } catch {
      setError('暂时无法读取备份列表，请重试。')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (active) void reload()
  }, [active, reload])

  async function createManualBackup(): Promise<void> {
    if (busy) return
    setBusy(true)
    onBusyChange?.(true)
    setError(null)
    setNotice(null)
    try {
      const result = await window.stardraft.backups.createManual()
      if (!result.ok) {
        setError(result.error.message)
        return
      }
      setNotice('备份完成')
      await reload()
    } catch {
      setError('备份失败，请重试。')
    } finally {
      setBusy(false)
      onBusyChange?.(false)
    }
  }

  async function restoreSelected(): Promise<void> {
    if (confirmBackup === null || busy) return
    setBusy(true)
    onBusyChange?.(true)
    setError(null)
    try {
      const flushed = await flushActiveDraft()
      if (!flushed) {
        setError('当前章节保存失败，已中止恢复。请先解决保存问题后再试。')
        setConfirmBackup(null)
        return
      }
      const result = await window.stardraft.backups.restore(confirmBackup.id)
      if (!result.ok) {
        setError(result.error.message)
        setConfirmBackup(null)
        return
      }
      setConfirmBackup(null)
      setNotice('正在重新启动以恢复备份…')
    } catch {
      setError('恢复失败，请重试。')
      setConfirmBackup(null)
    } finally {
      setBusy(false)
      onBusyChange?.(false)
    }
  }

  const latest = backups[0] ?? null
  const latestAuto = backups.find((backup) => backup.kind === 'auto') ?? null
  const autoOverdue = latestAuto === null || Date.now() - latestAuto.createdAt > 24 * 60 * 60 * 1000

  return (
    <div className="data-safety-panel">
      <div className="backup-summary-card">
        <span className="backup-summary-icon">
          <DatabaseBackup size={22} strokeWidth={1.5} />
        </span>
        <div className="backup-summary-text">
          <strong>自动备份已开启</strong>
          <p>{latest !== null ? `上次备份：${formatDateTime(latest.createdAt)}` : '尚未生成备份'}</p>
          <small>每 24 小时检查一次；有修改时生成自动备份，保留最近 10 份。</small>
        </div>
        <button type="button" className="btn btn-secondary btn-small" disabled={busy} onClick={() => void createManualBackup()}>
          {busy ? '正在备份…' : '立即备份'}
        </button>
      </div>
      {autoOverdue && !loading ? (
        <p className="settings-warning">最近没有可用的自动备份，建议立即手动备份。</p>
      ) : null}
      {error !== null ? (
        <div className="inline-error" role="alert">
          <TriangleAlert size={16} strokeWidth={1.5} />
          <span>{error}</span>
        </div>
      ) : null}
      {notice !== null ? (
        <p className="inline-notice" role="status">
          {notice}
        </p>
      ) : null}
      {loading && backups.length === 0 ? (
        <p className="dialog-loading" role="status">
          正在读取备份…
        </p>
      ) : backups.length === 0 ? (
        <p className="settings-note">还没有备份。可以立即创建一份。</p>
      ) : (
        <div className="backup-list" role="table" aria-label="备份列表">
          <div className="backup-row backup-row-head" role="row">
            <span role="columnheader">时间</span>
            <span role="columnheader">类型</span>
            <span role="columnheader">大小</span>
            <span role="columnheader" aria-label="操作" />
          </div>
          {backups.map((backup) => (
            <div className="backup-row" role="row" key={backup.id}>
              <span role="cell">{formatDateTime(backup.createdAt)}</span>
              <span role="cell">
                <span className="snapshot-kind">{KIND_LABELS[backup.kind]}</span>
              </span>
              <span role="cell">{formatBackupSize(backup.size)}</span>
              <span role="cell" className="backup-row-action">
                {!backup.available ? <small className="field-error">{backup.unavailableReason ?? '不可用'}</small> : null}
                <button
                  type="button"
                  className="btn btn-ghost btn-small"
                  aria-label={`恢复备份：${formatDateTime(backup.createdAt)} ${KIND_LABELS[backup.kind]}`}
                  disabled={busy || !backup.available}
                  onClick={() => setConfirmBackup(backup)}
                >
                  <RotateCcw size={14} strokeWidth={1.5} />
                  恢复
                </button>
              </span>
            </div>
          ))}
        </div>
      )}
      <ConfirmDialog
        open={confirmBackup !== null}
        title="恢复这份备份？"
        confirmLabel="恢复备份"
        tone="primary"
        busy={busy}
        onConfirm={() => void restoreSelected()}
        onCancel={() => {
          if (!busy) setConfirmBackup(null)
        }}
      >
        {confirmBackup !== null ? (
          <>
            <p>
              将恢复到 {formatDateTime(confirmBackup.createdAt)} 的备份（{KIND_LABELS[confirmBackup.kind]} · {formatBackupSize(confirmBackup.size)}）。
            </p>
            <p>当前数据会先自动备份为「恢复前」备份。恢复后应用将重新加载，当前未包含在这份备份中的修改会被替换。</p>
          </>
        ) : null}
      </ConfirmDialog>
    </div>
  )
}
