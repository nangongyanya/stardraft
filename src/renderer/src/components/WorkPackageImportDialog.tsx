import { useEffect, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import type { WorkPackagePreview, WorkSummary } from '@shared/types'
import { formatNumber } from '../lib/format'

interface PendingPackage {
  batchId: string
  preview: WorkPackagePreview
}

interface WorkPackageImportDialogProps {
  pending: PendingPackage | null
  onClose: () => void
  onImported: (work: WorkSummary) => void | Promise<void>
}

export function WorkPackageImportDialog({
  pending,
  onClose,
  onImported,
}: WorkPackageImportDialogProps) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setBusy(false)
    setError(null)
  }, [pending])

  async function close(): Promise<void> {
    if (busy) return
    if (pending !== null) await window.stardraft.workPackages.cancel(pending.batchId).catch(() => null)
    onClose()
  }

  async function confirm(): Promise<void> {
    if (pending === null || busy) return
    setBusy(true)
    setError(null)
    try {
      const result = await window.stardraft.workPackages.commit(pending.batchId)
      if (!result.ok) {
        setError(result.error.message)
        return
      }
      await onImported(result.data)
      onClose()
    } catch {
      setError('导入作品包失败，请重试。')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog.Root
      open={pending !== null}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !busy) void close()
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content
          className="dialog-content work-package-dialog"
          onInteractOutside={(event) => event.preventDefault()}
        >
          <div className="dialog-header">
            <Dialog.Title className="dialog-title">导入作品包</Dialog.Title>
            <button
              type="button"
              className="icon-button"
              aria-label="关闭作品包导入"
              disabled={busy}
              onClick={() => void close()}
            >
              <X size={18} strokeWidth={1.5} />
            </button>
          </div>
          <Dialog.Description className="dialog-description">
            将作为一部新作品加入，不覆盖已有作品。回收站、快照和备份不会随作品包导入。
          </Dialog.Description>
          {error !== null ? (
            <div className="inline-error" role="alert">
              {error}
            </div>
          ) : null}
          {pending !== null ? (
            <div className="package-preview">
              <h3>{pending.preview.title}</h3>
              <p className="package-meta">
                {pending.preview.genre ?? '未分类'} · 目标{' '}
                {pending.preview.targetWords === null
                  ? '未设置'
                  : `${formatNumber(pending.preview.targetWords)} 字`}
              </p>
              {pending.preview.synopsis.length > 0 ? (
                <p className="package-synopsis">{pending.preview.synopsis}</p>
              ) : null}
              <p className="package-count">
                {pending.preview.volumeCount} 卷 · {pending.preview.chapterCount} 章 ·{' '}
                {formatNumber(pending.preview.wordCount)} 字
              </p>
            </div>
          ) : null}
          <div className="dialog-actions">
            <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void close()}>
              取消
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy || pending === null}
              onClick={() => void confirm()}
            >
              {busy ? '正在导入…' : '导入作品'}
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
