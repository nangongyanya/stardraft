import { useEffect } from 'react'
import { X } from 'lucide-react'
import type { PlotThreadDetail } from '@shared/types'
import {
  PLOT_THREAD_STATUS_LABELS,
  PLOT_THREAD_TYPE_LABELS,
} from '../lib/statusLabels'

interface ChapterCluesPopoverProps {
  chapterId: string
  chapterTitle: string
  threads: PlotThreadDetail[]
  onClose: () => void
  onManage: (threadId?: string) => void
}

export function ChapterCluesPopover({
  chapterId,
  chapterTitle,
  threads,
  onClose,
  onManage,
}: ChapterCluesPopoverProps) {
  const linked = threads.filter((thread) => thread.chapterIds.includes(chapterId))

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && !event.isComposing) onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  return (
    <div className="clues-popover-layer" role="presentation" onMouseDown={onClose}>
      <div
        className="clues-popover"
        role="dialog"
        aria-label="本章情节线与伏笔"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="clues-popover-header">
          <div>
            <h2>本章情节线与伏笔</h2>
            <p title={chapterTitle}>{chapterTitle}</p>
          </div>
          <button type="button" className="icon-button" aria-label="关闭本章线索" onClick={onClose}>
            <X size={16} strokeWidth={1.5} />
          </button>
        </div>
        {linked.length === 0 ? (
          <p className="clues-popover-empty">本章尚未关联情节线或伏笔。</p>
        ) : (
          <div className="clues-popover-list">
            {linked.map((thread) => (
              <button
                key={thread.id}
                type="button"
                className="clues-popover-item"
                title="在情节线与伏笔中查看"
                onClick={() => onManage(thread.id)}
              >
                <span className="clues-popover-item-top">
                  <span className="threads-type-label">{PLOT_THREAD_TYPE_LABELS[thread.type]}</span>
                  <span className={`threads-status-badge threads-status-${thread.status}`}>
                    {PLOT_THREAD_STATUS_LABELS[thread.status]}
                  </span>
                </span>
                <span className="clues-popover-name">{thread.name}</span>
              </button>
            ))}
          </div>
        )}
        <button type="button" className="btn btn-secondary clues-manage-button" onClick={() => onManage()}>
          管理情节线与伏笔
        </button>
      </div>
    </div>
  )
}
