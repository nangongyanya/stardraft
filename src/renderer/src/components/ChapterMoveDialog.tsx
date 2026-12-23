import { useEffect, useMemo, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import type { ChapterMoveResult, WorkTree } from '@shared/types'
import { formatNumber } from '../lib/format'
import { ConfirmDialog } from './ConfirmDialog'

interface ChapterMoveDialogProps {
  open: boolean
  tree: WorkTree
  chapterIds: string[]
  onClose: () => void
  onMoved: (result: ChapterMoveResult) => void | Promise<void>
}

interface MoveChapterMeta {
  id: string
  title: string
  wordCount: number
  volumeId: string
}

export function ChapterMoveDialog({ open, tree, chapterIds, onClose, onMoved }: ChapterMoveDialogProps) {
  const chapters = useMemo<MoveChapterMeta[]>(() => {
    const wanted = new Set(chapterIds)
    const found: MoveChapterMeta[] = []
    for (const volume of tree.volumes) {
      for (const chapter of volume.chapters) {
        if (wanted.has(chapter.id)) {
          found.push({
            id: chapter.id,
            title: chapter.title,
            wordCount: chapter.wordCount,
            volumeId: volume.id,
          })
        }
      }
    }
    return found
  }, [chapterIds, tree])

  const sourceVolumeId = chapters[0]?.volumeId ?? null
  const [targetVolumeId, setTargetVolumeId] = useState('')
  const [placement, setPlacement] = useState<'end' | 'before'>('end')
  const [beforeChapterId, setBeforeChapterId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirmOpen, setConfirmOpen] = useState(false)

  useEffect(() => {
    if (!open) return
    setTargetVolumeId(sourceVolumeId ?? tree.volumes[0]?.id ?? '')
    setPlacement('end')
    setBeforeChapterId(null)
    setBusy(false)
    setError(null)
    setConfirmOpen(false)
  }, [open, sourceVolumeId, tree.volumes])

  const targetVolume = tree.volumes.find((volume) => volume.id === targetVolumeId)
  const targetChapters = (targetVolume?.chapters ?? []).filter(
    (chapter) => !chapterIds.includes(chapter.id),
  )
  const resolvedBeforeId = placement === 'before' ? beforeChapterId : null
  const unchanged = isSamePosition()
  const totalWords = chapters.reduce((sum, chapter) => sum + chapter.wordCount, 0)
  const isBatch = chapters.length > 1

  function isSamePosition(): boolean {
    if (targetVolumeId !== sourceVolumeId || chapters.length === 0) return false
    const volume = tree.volumes.find((entry) => entry.id === targetVolumeId)
    if (volume === undefined) return false
    const ids = volume.chapters.map((chapter) => chapter.id)
    const indexes = chapters.map((chapter) => ids.indexOf(chapter.id))
    if (indexes.some((index) => index < 0)) return false
    const sorted = [...indexes].sort((left, right) => left - right)
    const contiguous = sorted.every((value, index) => index === 0 || value === (sorted[index - 1] as number) + 1)
    if (!contiguous) return false
    // A move is a no-op when the requested landing slot already follows this block.
    const nextId = ids[(sorted.at(-1) as number) + 1] ?? null
    const desiredNextId = placement === 'before' ? (beforeChapterId ?? null) : null
    return desiredNextId === nextId
  }

  const previewTitles = chapters.map((chapter) => chapter.title).join(' · ')
  const beforeIndex =
    resolvedBeforeId === null
      ? (targetVolume?.chapters.length ?? 0) + 1
      : targetChapters.findIndex((chapter) => chapter.id === resolvedBeforeId) + 1

  async function move(): Promise<void> {
    if (busy || chapters.length === 0 || targetVolumeId === '') return
    setBusy(true)
    setError(null)
    try {
      const result = await window.stardraft.chapters.move({
        chapterIds: chapters.map((chapter) => chapter.id),
        targetVolumeId,
        beforeChapterId: resolvedBeforeId,
      })
      if (!result.ok) {
        setError(`移动未完成：${result.error.message}。章节未改动。`)
        setConfirmOpen(false)
        return
      }
      setConfirmOpen(false)
      await onMoved(result.data)
      onClose()
    } catch {
      setError('移动未完成：操作异常。章节未改动。')
      setConfirmOpen(false)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !busy) onClose()
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content
          className="dialog-content dialog-small chapter-move-dialog"
          onInteractOutside={(event) => event.preventDefault()}
        >
          <div className="dialog-header">
            <Dialog.Title className="dialog-title">
              {isBatch ? `批量移动 ${chapters.length} 章` : '移动章节'}
            </Dialog.Title>
            <button
              type="button"
              className="icon-button"
              aria-label="关闭移动对话框"
              disabled={busy}
              onClick={onClose}
            >
              <X size={18} strokeWidth={1.5} />
            </button>
          </div>
          <Dialog.Description className="dialog-description">
            {isBatch ? `已选 ${chapters.length} 章` : previewTitles} · {formatNumber(totalWords)} 字
          </Dialog.Description>

          {error !== null ? (
            <div className="inline-error" role="alert">
              {error}
            </div>
          ) : null}

          <label className="import-target chapter-move-target">
            <span>目标卷</span>
            <select
              aria-label="目标卷"
              value={targetVolumeId}
              disabled={busy}
              onChange={(event) => {
                setTargetVolumeId(event.target.value)
                setBeforeChapterId(null)
                if (placement === 'before' && (event.target.value !== targetVolumeId)) setPlacement('end')
              }}
            >
              {tree.volumes.map((volume) => (
                <option key={volume.id} value={volume.id}>
                  {volume.title}
                </option>
              ))}
            </select>
          </label>

          <div className="chapter-move-placement">
            <label className="import-rule-row">
              <input
                type="radio"
                name="chapter-move-placement"
                checked={placement === 'end'}
                disabled={busy}
                onChange={() => setPlacement('end')}
              />
              <span>卷末</span>
            </label>
            <label className="import-rule-row">
              <input
                type="radio"
                name="chapter-move-placement"
                checked={placement === 'before'}
                disabled={busy || targetChapters.length === 0}
                onChange={() => setPlacement('before')}
              />
              <span>某章之前</span>
              <select
                aria-label="插入位置"
                value={beforeChapterId ?? ''}
                disabled={placement !== 'before' || targetChapters.length === 0 || busy}
                onChange={(event) => setBeforeChapterId(event.target.value || null)}
              >
                <option value="">选择章节</option>
                {targetChapters.map((chapter) => (
                  <option key={chapter.id} value={chapter.id}>
                    {chapter.title}
                  </option>
                ))}
              </select>
            </label>
            {targetChapters.length === 0 ? (
              <p className="import-rules-hint">该卷还没有章节，只能放到卷末。</p>
            ) : null}
          </div>

          <p className="chapter-move-preview">
            {placement === 'before' && resolvedBeforeId !== null
              ? `将按当前顺序插入到《${targetVolume?.title ?? ''}》第 ${beforeIndex} 章之前：${previewTitles}`
              : `将按当前顺序追加到《${targetVolume?.title ?? ''}》末尾：${previewTitles}`}
          </p>
          {unchanged ? <p className="import-rules-hint">章节已在该位置。</p> : null}

          <div className="dialog-actions">
            <button type="button" className="btn btn-secondary" disabled={busy} onClick={onClose}>
              取消
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy || unchanged || targetVolumeId === '' || (placement === 'before' && resolvedBeforeId === null)}
              onClick={() => setConfirmOpen(true)}
            >
              {busy ? '处理中…' : isBatch ? `移动 ${chapters.length} 章` : '移动'}
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
      <ConfirmDialog
        open={confirmOpen}
        title={isBatch ? `移动 ${chapters.length} 章` : '移动章节'}
        confirmLabel={isBatch ? `移动 ${chapters.length} 章` : '移动'}
        tone="primary"
        busy={busy}
        onConfirm={() => void move()}
        onCancel={() => setConfirmOpen(false)}
      >
        {placement === 'before' && resolvedBeforeId !== null
          ? `把 ${chapters.length} 章移到《${targetVolume?.title ?? ''}》第 ${beforeIndex} 章之前。`
          : `把 ${chapters.length} 章移到《${targetVolume?.title ?? ''}》末尾。`}
        移动在一个事务内完成，失败不会改动任何章节；如需可恢复点，请先在「数据与关于」里立即备份。
      </ConfirmDialog>
    </Dialog.Root>
  )
}
