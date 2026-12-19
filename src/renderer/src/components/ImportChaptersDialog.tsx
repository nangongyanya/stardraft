import { useEffect, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { ArrowDown, ArrowUp, FileText, Upload, X } from 'lucide-react'
import type { ImportCommitResult, ImportFilePreview } from '@shared/types'
import { formatNumber } from '../lib/format'

interface VolumeOption {
  id: string
  title: string
}

interface ImportChaptersDialogProps {
  open: boolean
  volumes: VolumeOption[]
  defaultVolumeId: string | null
  onClose: () => void
  onImported: (result: ImportCommitResult) => void | Promise<void>
}

export function ImportChaptersDialog({
  open,
  volumes,
  defaultVolumeId,
  onClose,
  onImported,
}: ImportChaptersDialogProps) {
  const [batchId, setBatchId] = useState<string | null>(null)
  const [files, setFiles] = useState<ImportFilePreview[]>([])
  const [targetVolumeId, setTargetVolumeId] = useState('')
  const [picking, setPicking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setBatchId(null)
    setFiles([])
    setTargetVolumeId(defaultVolumeId ?? volumes[0]?.id ?? '')
    setPicking(false)
    setBusy(false)
    setError(null)
    // Volumes are stable for the lifetime of one open workspace dialog.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, defaultVolumeId])

  async function pickFiles(): Promise<void> {
    if (picking || busy) return
    setPicking(true)
    setError(null)
    try {
      if (batchId !== null) await window.stardraft.imports.cancel(batchId).catch(() => null)
      const result = await window.stardraft.imports.pickFiles()
      if (!result.ok) {
        setError(result.error.message)
        return
      }
      if (result.data.canceled) return
      setBatchId(result.data.batchId)
      setFiles(result.data.files)
    } catch {
      setError('无法选择或读取文件，请重试。')
    } finally {
      setPicking(false)
    }
  }

  function move(index: number, direction: -1 | 1): void {
    setFiles((previous) => {
      const target = index + direction
      if (target < 0 || target >= previous.length) return previous
      const next = [...previous]
      const current = next[index]
      const other = next[target]
      if (current === undefined || other === undefined) return previous
      next[index] = other
      next[target] = current
      return next
    })
  }

  function removeFile(index: number): void {
    setFiles((previous) => previous.filter((_, itemIndex) => itemIndex !== index))
  }

  async function closeDialog(): Promise<void> {
    if (busy) return
    if (batchId !== null) await window.stardraft.imports.cancel(batchId).catch(() => null)
    onClose()
  }

  async function commit(): Promise<void> {
    if (batchId === null || busy || targetVolumeId.length === 0) return
    if (files.length === 0 || files.some((file) => file.error !== undefined)) return
    setBusy(true)
    setError(null)
    try {
      const result = await window.stardraft.imports.commit({
        batchId,
        volumeId: targetVolumeId,
        orderedClientIds: files.map((file) => file.clientId),
      })
      if (!result.ok) {
        setError(result.error.message)
        return
      }
      setBatchId(null)
      await onImported(result.data)
      onClose()
    } catch {
      setError('导入失败，请重试。')
    } finally {
      setBusy(false)
    }
  }

  const invalid = files.some((file) => file.error !== undefined)
  const totalWords = files.reduce((sum, file) => sum + file.wordCount, 0)
  const targetVolume = volumes.find((volume) => volume.id === targetVolumeId)
  const canImport = batchId !== null && files.length > 0 && !invalid && targetVolumeId !== ''

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !busy) void closeDialog()
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content
          className="dialog-content import-dialog"
          onInteractOutside={(event) => event.preventDefault()}
        >
          <div className="dialog-header">
            <Dialog.Title className="dialog-title">导入章节</Dialog.Title>
            <button
              type="button"
              className="icon-button"
              aria-label="关闭导入对话框"
              disabled={busy}
              onClick={() => void closeDialog()}
            >
              <X size={18} strokeWidth={1.5} />
            </button>
          </div>
          <Dialog.Description className="dialog-description">
            选择一个或多个 .txt / .md 文件，每个文件生成一个新章节。
          </Dialog.Description>
          {error !== null ? (
            <div className="inline-error" role="alert">
              {error}
            </div>
          ) : null}
          <div className="import-toolbar">
            <button
              type="button"
              className="btn btn-secondary"
              disabled={picking || busy}
              onClick={() => void pickFiles()}
            >
              <Upload size={15} strokeWidth={1.5} />
              {picking ? '正在读取…' : '选择文件…'}
            </button>
            <span className="import-count">已选 {files.length} 个文件</span>
            <label className="import-target">
              <span>目标卷</span>
              <select
                aria-label="目标卷"
                value={targetVolumeId}
                disabled={busy}
                onChange={(event) => setTargetVolumeId(event.target.value)}
              >
                {volumes.map((volume) => (
                  <option key={volume.id} value={volume.id}>
                    {volume.title}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="import-preview">
            {files.length === 0 ? (
              <div className="import-empty">
                <Upload size={30} strokeWidth={1.25} />
                <strong>还没有选择文件</strong>
                <p>选择 .txt 或 .md 文件后，这里会显示标题、字数和目标卷。</p>
              </div>
            ) : (
              files.map((file, index) => (
                <div
                  key={file.clientId}
                  className={`import-file-row${file.error !== undefined ? ' has-error' : ''}`}
                >
                  <div className="import-order">
                    <span>{index + 1}</span>
                    <button
                      type="button"
                      className="icon-button"
                      aria-label={`上移 ${file.fileName}`}
                      disabled={index === 0 || busy}
                      onClick={() => move(index, -1)}
                    >
                      <ArrowUp size={14} strokeWidth={1.5} />
                    </button>
                    <button
                      type="button"
                      className="icon-button"
                      aria-label={`下移 ${file.fileName}`}
                      disabled={index === files.length - 1 || busy}
                      onClick={() => move(index, 1)}
                    >
                      <ArrowDown size={14} strokeWidth={1.5} />
                    </button>
                  </div>
                  <FileText size={18} strokeWidth={1.5} />
                  <div className="import-file-main">
                    <strong title={file.path}>{file.fileName}</strong>
                    <small>章节标题：{file.title}</small>
                    {file.error !== undefined ? (
                      <small className="import-file-error">{file.error.message}</small>
                    ) : null}
                  </div>
                  <span className="import-file-words">
                    {file.error === undefined ? `${formatNumber(file.wordCount)} 字` : '—'}
                  </span>
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={`移除 ${file.fileName}`}
                    disabled={busy}
                    onClick={() => removeFile(index)}
                  >
                    <X size={15} strokeWidth={1.5} />
                  </button>
                </div>
              ))
            )}
          </div>
          {files.length > 0 ? (
            <p className="import-summary">
              {invalid
                ? '先移除有问题的文件。'
                : `将新增 ${files.length} 章 · 约 ${formatNumber(totalWords)} 字到《${targetVolume?.title ?? '未选择'}》`}
            </p>
          ) : null}
          <div className="dialog-actions">
            <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void closeDialog()}>
              取消
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={!canImport || busy}
              onClick={() => void commit()}
            >
              {busy ? '正在导入…' : `导入 ${files.length} 章`}
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
