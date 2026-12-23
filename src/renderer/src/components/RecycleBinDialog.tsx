import { useCallback, useEffect, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { BookOpen, FileText, Folder, RotateCcw, Trash2, TriangleAlert, X } from 'lucide-react'
import type { TrashItem } from '@shared/types'
import { ConfirmDialog } from './ConfirmDialog'
import { formatDateTime, formatNumber } from '../lib/format'

interface RecycleBinDialogProps {
  open: boolean
  onClose: () => void
  onChanged: () => void | Promise<void>
}

type ConfirmTarget =
  | { kind: 'delete'; item: TrashItem }
  | { kind: 'empty' }
  | null

function ItemIcon({ item }: { item: TrashItem }) {
  if (item.itemType === 'work') return <BookOpen size={18} strokeWidth={1.5} />
  if (item.itemType === 'volume') return <Folder size={18} strokeWidth={1.5} />
  return <FileText size={18} strokeWidth={1.5} />
}

function itemContext(item: TrashItem): string {
  if (item.itemType === 'work') {
    return `${item.chapterCount} 章 · ${formatNumber(item.wordCount)} 字`
  }
  if (item.itemType === 'volume') {
    return `所属《${item.workTitle}》 · ${item.chapterCount} 章 · ${formatNumber(item.wordCount)} 字`
  }
  return `所属《${item.workTitle}》 · ${formatNumber(item.wordCount)} 字`
}

export function RecycleBinDialog({ open, onClose, onChanged }: RecycleBinDialogProps) {
  const [items, setItems] = useState<TrashItem[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState<ConfirmTarget>(null)

  const reload = useCallback(async (): Promise<void> => {
    setLoading(true)
    setError(null)
    try {
      const result = await window.stardraft.trash.list()
      if (result.ok) setItems(result.data)
      else setError(result.error.message)
    } catch {
      setError('暂时无法读取回收站，请重试。')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!open) return
    setNotice(null)
    setConfirm(null)
    void reload()
  }, [open, reload])

  async function restoreItem(item: TrashItem): Promise<void> {
    if (busyId !== null) return
    setBusyId(item.itemId)
    setError(null)
    setNotice(null)
    try {
      const result = await window.stardraft.trash.restore(item.itemType, item.itemId)
      if (!result.ok) {
        setError(result.error.message)
        return
      }
      setNotice(`已恢复《${item.displayName}》`)
      await reload()
      await onChanged()
    } catch {
      setError('恢复失败，请重试。')
    } finally {
      setBusyId(null)
    }
  }

  async function confirmPermanentDelete(): Promise<void> {
    if (confirm === null || busy) return
    setBusy(true)
    setError(null)
    try {
      if (confirm.kind === 'delete') {
        const item = confirm.item
        const result = await window.stardraft.trash.deleteForever(item.itemType, item.itemId)
        if (!result.ok) {
          setError(result.error.message)
          setConfirm(null)
          return
        }
        setConfirm(null)
        setNotice('已永久删除')
      } else {
        const result = await window.stardraft.trash.empty()
        if (!result.ok) {
          setError(result.error.message)
          setConfirm(null)
          return
        }
        setConfirm(null)
        setNotice('回收站已清空')
      }
      await reload()
      await onChanged()
    } catch {
      setError('操作失败，请重试。')
      setConfirm(null)
    } finally {
      setBusy(false)
    }
  }

  const totalChapters = items.reduce((sum, item) => sum + item.chapterCount, 0)
  const totalWords = items.reduce((sum, item) => sum + item.wordCount, 0)
  const confirmingDelete = confirm?.kind === 'delete' ? confirm.item : null
  const confirmOpen = confirm !== null
  const confirmTitle = confirmingDelete
    ? `永久删除《${confirmingDelete.displayName}》？`
    : '清空回收站？'
  const confirmLabel = confirmingDelete ? '永久删除' : '清空回收站'

  return (
    <>
      <Dialog.Root
        open={open}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && !busy && !confirmOpen) onClose()
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="dialog-overlay" />
          <Dialog.Content
            className="dialog-content recycle-bin-dialog"
            onInteractOutside={(event) => event.preventDefault()}
          >
            <div className="dialog-header">
              <Dialog.Title className="dialog-title">回收站</Dialog.Title>
              <button
                type="button"
                className="icon-button"
                aria-label="关闭回收站"
                disabled={busy}
                onClick={onClose}
              >
                <X size={18} strokeWidth={1.5} />
              </button>
            </div>
            <Dialog.Description className="dialog-description">
              已删除的作品、卷和章会保留在这里，直到你永久删除或清空。
            </Dialog.Description>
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
            <div className="recycle-list">
              {loading && items.length === 0 ? (
                <p className="dialog-loading" role="status">
                  正在读取回收站…
                </p>
              ) : items.length === 0 ? (
                <div className="recycle-empty">
                  <Trash2 size={32} strokeWidth={1.25} />
                  <h2>回收站是空的</h2>
                  <p>删除的章节会出现在这里，可以恢复或永久删除。</p>
                </div>
              ) : (
                items.map((item) => (
                  <div className="recycle-row" key={`${item.itemType}:${item.itemId}`}>
                    <span className="recycle-icon">
                      <ItemIcon item={item} />
                    </span>
                    <div className="recycle-main">
                      <span className="recycle-name">{item.displayName}</span>
                      <small>{itemContext(item)}</small>
                      <small>删除于 {formatDateTime(item.deletedAt)}</small>
                      {item.restoreBlockedBy !== null ? (
                        <small className="recycle-blocked">
                          {item.restoreBlockedBy === 'work'
                            ? '请先恢复所属作品'
                            : '请先恢复所属卷'}
                        </small>
                      ) : null}
                    </div>
                    <div className="recycle-actions">
                      <button
                        type="button"
                        className="btn btn-secondary btn-small"
                        aria-label={`恢复：${item.displayName}`}
                        disabled={busyId !== null || busy || item.restoreBlockedBy !== null}
                        onClick={() => void restoreItem(item)}
                      >
                        <RotateCcw size={14} strokeWidth={1.5} />
                        {busyId === item.itemId ? '恢复中…' : '恢复'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-small btn-text-danger"
                        aria-label={`永久删除：${item.displayName}`}
                        disabled={busyId !== null || busy}
                        onClick={() => setConfirm({ kind: 'delete', item })}
                      >
                        永久删除
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
            <div className="dialog-actions recycle-footer">
              {items.length > 0 ? (
                <button
                  type="button"
                  className="btn btn-ghost btn-small btn-text-danger"
                  disabled={busy || busyId !== null}
                  onClick={() => setConfirm({ kind: 'empty' })}
                >
                  清空回收站
                </button>
              ) : (
                <span />
              )}
              <button type="button" className="btn btn-secondary" disabled={busy} onClick={onClose}>
                关闭
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      <ConfirmDialog
        open={confirmOpen}
        title={confirmTitle}
        confirmLabel={confirmLabel}
        busy={busy}
        onConfirm={() => void confirmPermanentDelete()}
        onCancel={() => {
          if (!busy) setConfirm(null)
        }}
      >
        {confirmingDelete !== null ? (
          <>
            <p>
              将永久删除《{confirmingDelete.displayName}》及其快照，无法恢复。
            </p>
            <p>今日新增和字数不会再次变化。</p>
          </>
        ) : (
          <>
            <p>
              将永久删除回收站中的 {items.length} 个条目（共 {totalChapters} 章、{formatNumber(totalWords)} 字）及其快照。此操作不可恢复。
            </p>
            <p>今日新增和字数不会再次变化。</p>
          </>
        )}
      </ConfirmDialog>
    </>
  )
}
