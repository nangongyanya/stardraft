import { useEffect, useMemo, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { History, RotateCcw, X } from 'lucide-react'
import type { PmDoc, SnapshotDetail, SnapshotMeta, SnapshotRestoreResult } from '@shared/types'
import { extractParagraphs } from '@core/document'
import { diffSnapshotContent, type SnapshotDiffBlock } from '@core/snapshot-diff'
import { ConfirmDialog } from './ConfirmDialog'
import { formatDateTime, formatNumber } from '../lib/format'

interface HistoryDialogProps {
  open: boolean
  chapterId: string | null
  chapterTitle: string
  currentContent: PmDoc
  onClose: () => void
  onRestored: (result: SnapshotRestoreResult) => void | Promise<void>
}

const KIND_LABELS: Record<SnapshotMeta['kind'], string> = {
  auto: '自动',
  manual: '手动',
  pre_restore: '恢复前',
}

function SnapshotPreview({ detail }: { detail: SnapshotDetail }) {
  const paragraphs = extractParagraphs(detail.content)
  return (
    <div className="snapshot-preview-paper">
      <h4>{detail.title.length > 0 ? detail.title : '无标题'}</h4>
      {paragraphs.length === 0 ? (
        <p className="snapshot-empty">此快照没有正文</p>
      ) : (
        paragraphs.map((paragraph, index) =>
          paragraph.length > 0 ? <p key={`${index}-${paragraph.slice(0, 8)}`}>{paragraph}</p> : null,
        )
      )}
    </div>
  )
}

function diffBlockLabel(block: SnapshotDiffBlock): string {
  if (block.kind === 'added') return '恢复后新增段落'
  if (block.kind === 'removed') return '恢复后删除段落'
  return '未变化段落'
}

export function HistoryDialog({
  open,
  chapterId,
  chapterTitle,
  currentContent,
  onClose,
  onRestored,
}: HistoryDialogProps) {
  const [snapshots, setSnapshots] = useState<SnapshotMeta[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [detail, setDetail] = useState<SnapshotDetail | null>(null)
  const [tab, setTab] = useState<'diff' | 'preview'>('diff')
  const [loading, setLoading] = useState(false)
  const [detailLoading, setDetailLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [noteOpen, setNoteOpen] = useState(false)
  const [note, setNote] = useState('')
  const [creating, setCreating] = useState(false)
  const [busy, setBusy] = useState(false)
  const [confirmRestore, setConfirmRestore] = useState(false)

  async function reloadSnapshots(selectId?: string | null): Promise<void> {
    if (chapterId === null) return
    setLoading(true)
    setError(null)
    try {
      const result = await window.stardraft.snapshots.list(chapterId)
      if (!result.ok) {
        setError(result.error.message)
        return
      }
      setSnapshots(result.data)
      if (selectId !== undefined) setSelectedId(selectId)
      else if (result.data.length > 0 && !result.data.some((item) => item.id === selectedId)) {
        setSelectedId(result.data[0]?.id ?? null)
      }
    } catch {
      setError('暂时无法读取历史快照，请重试。')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (!open || chapterId === null) return
    setSnapshots([])
    setSelectedId(null)
    setDetail(null)
    setTab('diff')
    setError(null)
    setNoteOpen(false)
    setNote('')
    setConfirmRestore(false)
    void reloadSnapshots()
    // reloadSnapshots depends on chapterId and selectedId, which is handled on open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, chapterId])

  useEffect(() => {
    if (!open || selectedId === null) {
      setDetail(null)
      return
    }
    let cancelled = false
    setDetailLoading(true)
    void window.stardraft.snapshots
      .get(selectedId)
      .then((result) => {
        if (cancelled) return
        if (result.ok) setDetail(result.data)
        else setError(result.error.message)
      })
      .catch(() => {
        if (!cancelled) setError('读取快照失败，请重试。')
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [open, selectedId])

  const diff = useMemo(
    () => (detail === null ? [] : diffSnapshotContent(currentContent, detail.content)),
    [currentContent, detail],
  )
  const noDifference = detail !== null && diff.length === 0

  async function saveManualSnapshot(): Promise<void> {
    if (chapterId === null || creating) return
    setCreating(true)
    setError(null)
    try {
      const result = await window.stardraft.snapshots.createManual(
        chapterId,
        note.trim().length === 0 ? null : note,
      )
      if (!result.ok) {
        setError(result.error.message)
        return
      }
      setNote('')
      setNoteOpen(false)
      await reloadSnapshots(result.data.id)
    } catch {
      setError('保存快照失败，请重试。')
    } finally {
      setCreating(false)
    }
  }

  async function restoreSelected(): Promise<void> {
    if (selectedId === null || busy) return
    setBusy(true)
    setError(null)
    try {
      const result = await window.stardraft.snapshots.restore(selectedId)
      if (!result.ok) {
        setError(result.error.message)
        setConfirmRestore(false)
        return
      }
      setConfirmRestore(false)
      await onRestored(result.data)
      onClose()
    } catch {
      setError('恢复快照失败，请重试。')
      setConfirmRestore(false)
    } finally {
      setBusy(false)
    }
  }

  const selected = snapshots.find((item) => item.id === selectedId) ?? null

  return (
    <>
      <Dialog.Root
        open={open}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && !busy && !confirmRestore) onClose()
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="dialog-overlay" />
          <Dialog.Content
            className="dialog-content history-dialog"
            onInteractOutside={(event) => event.preventDefault()}
          >
            <div className="dialog-header">
              <Dialog.Title className="dialog-title">
                历史快照 <span className="history-chapter-title">{chapterTitle}</span>
              </Dialog.Title>
              <button
                type="button"
                className="icon-button"
                aria-label="关闭历史快照"
                disabled={busy}
                onClick={onClose}
              >
                <X size={18} strokeWidth={1.5} />
              </button>
            </div>
            <Dialog.Description className="dialog-description">
              查看已保存的历史版本，对比差异或恢复。
            </Dialog.Description>
            {error !== null ? (
              <div className="inline-error" role="alert">
                {error}
              </div>
            ) : null}
            <div className="history-layout">
              <div className="history-sidebar">
                <div className="history-sidebar-head">
                  <span>快照</span>
                  <button
                    type="button"
                    className="btn btn-secondary btn-small"
                    disabled={creating}
                    onClick={() => setNoteOpen((value) => !value)}
                  >
                    ＋ 保存快照
                  </button>
                </div>
                {noteOpen ? (
                  <div className="history-note-form">
                    <textarea
                      aria-label="快照备注"
                      placeholder="添加备注（可选）"
                      value={note}
                      maxLength={100}
                      disabled={creating}
                      rows={2}
                      onChange={(event) => setNote(event.target.value)}
                    />
                    <div className="history-note-meta">
                      <span>{note.length} / 100</span>
                      <button
                        type="button"
                        className="btn btn-secondary btn-small"
                        disabled={creating}
                        onClick={() => {
                          setNoteOpen(false)
                          setNote('')
                        }}
                      >
                        取消
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary btn-small"
                        disabled={creating}
                        onClick={() => void saveManualSnapshot()}
                      >
                        {creating ? '正在保存…' : '保存快照'}
                      </button>
                    </div>
                  </div>
                ) : null}
                <div className="history-list">
                  {loading && snapshots.length === 0 ? (
                    <p className="dialog-loading" role="status">
                      正在读取历史…
                    </p>
                  ) : snapshots.length === 0 ? (
                    <div className="history-empty">
                      <History size={28} strokeWidth={1.25} />
                      <p>还没有快照。保存正文后会自动生成第一份。</p>
                    </div>
                  ) : (
                    snapshots.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className={`history-item${item.id === selectedId ? ' is-selected' : ''}`}
                        aria-pressed={item.id === selectedId}
                        aria-label={`快照：${formatDateTime(item.createdAt)} ${KIND_LABELS[item.kind]}`}
                        onClick={() => setSelectedId(item.id)}
                      >
                        <span className="history-item-top">
                          <span>{formatDateTime(item.createdAt)}</span>
                          <span className="snapshot-kind">{KIND_LABELS[item.kind]}</span>
                        </span>
                        <span className="history-item-meta">{formatNumber(item.wordCount)} 字</span>
                        {item.note !== null && item.note.length > 0 ? (
                          <span className="history-item-note" title={item.note}>
                            {item.note}
                          </span>
                        ) : null}
                      </button>
                    ))
                  )}
                </div>
                <p className="history-retention">自动快照保留最近 30 份；手动与恢复前快照不会自动删除。</p>
              </div>
              <div className="history-main">
                {detailLoading ? (
                  <p className="dialog-loading" role="status">
                    正在读取快照…
                  </p>
                ) : detail === null ? (
                  <p className="history-placeholder">选择一份快照查看。</p>
                ) : (
                  <>
                    <div className="history-main-head">
                      <div className="history-tabs" role="tablist" aria-label="快照查看方式">
                        <button
                          type="button"
                          role="tab"
                          aria-selected={tab === 'diff'}
                          className={tab === 'diff' ? 'is-selected' : ''}
                          onClick={() => setTab('diff')}
                        >
                          对比当前
                        </button>
                        <button
                          type="button"
                          role="tab"
                          aria-selected={tab === 'preview'}
                          className={tab === 'preview' ? 'is-selected' : ''}
                          onClick={() => setTab('preview')}
                        >
                          预览
                        </button>
                      </div>
                      <span className="history-selected-meta">
                        {formatDateTime(detail.createdAt)} · {KIND_LABELS[detail.kind]} · {formatNumber(detail.wordCount)} 字
                      </span>
                    </div>
                    {detail.note !== null && detail.note.length > 0 ? (
                      <p className="history-selected-note">备注：{detail.note}</p>
                    ) : null}
                    {tab === 'diff' ? (
                      <div className="snapshot-diff" role="tabpanel">
                        <p className="history-diff-hint">
                          对比当前已保存版本。绿色 + 恢复后新增；红色 − 恢复后删除。
                        </p>
                        {noDifference ? (
                          <p className="snapshot-same">这个快照与当前内容相同，无需恢复。</p>
                        ) : (
                          diff.map((block, index) => (
                            <div
                              key={`${block.kind}-${index}`}
                              className={`snapshot-diff-block is-${block.kind}`}
                              aria-label={diffBlockLabel(block)}
                            >
                              <span className="snapshot-diff-marker">
                                {block.kind === 'added' ? '+' : block.kind === 'removed' ? '−' : ' '}
                              </span>
                              <span>{block.text}</span>
                            </div>
                          ))
                        )}
                      </div>
                    ) : (
                      <div role="tabpanel" className="snapshot-preview">
                        <SnapshotPreview detail={detail} />
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
            <div className="dialog-actions">
              <button type="button" className="btn btn-secondary" disabled={busy} onClick={onClose}>
                关闭
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy || selected === null || detail === null || noDifference}
                onClick={() => setConfirmRestore(true)}
              >
                <RotateCcw size={15} strokeWidth={1.5} />
                恢复此快照
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      <ConfirmDialog
        open={confirmRestore}
        title="恢复此快照？"
        confirmLabel="恢复快照"
        tone="primary"
        busy={busy}
        onConfirm={() => void restoreSelected()}
        onCancel={() => {
          if (!busy) setConfirmRestore(false)
        }}
      >
        {selected !== null ? (
          <>
            <p>
              将把本章恢复为 {formatDateTime(selected.createdAt)} 的版本（{formatNumber(selected.wordCount)} 字）。当前内容会先保存为「恢复前」快照。
            </p>
            <p>恢复后标题、正文与字数会更新；今日新增会按恢复后的字数差额变化。</p>
          </>
        ) : null}
      </ConfirmDialog>
    </>
  )
}
