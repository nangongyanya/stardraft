import { useMemo, useRef, useState } from 'react'
import type { DragEvent } from 'react'
import { BookOpen, ChevronDown, ChevronRight, GripVertical, ListTree, Waypoints } from 'lucide-react'
import type { ChapterMeta, ChapterStatus, PlotThreadDetail, WorkTree } from '@shared/types'
import { CHAPTER_STATUS_LABELS, CHAPTER_STATUS_OPTIONS } from '../lib/statusLabels'
import { formatNumber } from '../lib/format'

interface ChapterCardsViewProps {
  tree: WorkTree
  busy: boolean
  threadDetails: PlotThreadDetail[]
  onTreeUpdated: (tree: WorkTree) => void
  onOpenChapter: (chapterId: string) => void
  onOpenOutline: (chapterId: string) => void
  onShowClues: (chapterId: string) => void
}

type Filter = 'all' | ChapterStatus

export function ChapterCardsView({
  tree,
  busy,
  threadDetails,
  onTreeUpdated,
  onOpenChapter,
  onOpenOutline,
  onShowClues,
}: ChapterCardsViewProps) {
  const [filter, setFilter] = useState<Filter>('all')
  const [collapsedVolumes, setCollapsedVolumes] = useState<Set<string>>(() => new Set())
  const [drag, setDrag] = useState<{ chapterId: string; volumeId: string } | null>(null)
  const [dropTarget, setDropTarget] = useState<string | null>(null)
  const [savingId, setSavingId] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const dragRef = useRef<{ chapterId: string; volumeId: string } | null>(null)

  const allChapters = tree.volumes.flatMap((volume) => volume.chapters)
  const counts = useMemo(() => {
    const result: Record<Filter, number> = {
      all: allChapters.length,
      draft: 0,
      needs_revision: 0,
      completed: 0,
      published: 0,
    }
    for (const chapter of allChapters) result[chapter.status] += 1
    return result
  }, [allChapters])
  const clueCounts = useMemo(() => {
    const result = new Map<string, number>()
    for (const thread of threadDetails) {
      for (const chapterId of thread.chapterIds) {
        result.set(chapterId, (result.get(chapterId) ?? 0) + 1)
      }
    }
    return result
  }, [threadDetails])

  function startDrag(event: DragEvent<HTMLSpanElement>, chapter: ChapterMeta, volumeId: string): void {
    if (filter !== 'all' || busy) {
      event.preventDefault()
      return
    }
    dragRef.current = { chapterId: chapter.id, volumeId }
    setDrag(dragRef.current)
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', chapter.id)
  }

  function endDrag(): void {
    dragRef.current = null
    setDrag(null)
    setDropTarget(null)
  }

  async function dropOnChapter(event: DragEvent<HTMLElement>, targetId: string, volumeId: string): Promise<void> {
    event.preventDefault()
    const source = dragRef.current
    if (source === null || source.volumeId !== volumeId || source.chapterId === targetId || busy) return
    const volume = tree.volumes.find((item) => item.id === volumeId)
    if (volume === undefined) return
    const ids = volume.chapters.map((chapter) => chapter.id)
    const from = ids.indexOf(source.chapterId)
    const to = ids.indexOf(targetId)
    if (from < 0 || to < 0) return
    const reordered = [...ids]
    reordered.splice(from, 1)
    reordered.splice(to, 0, source.chapterId)
    endDrag()
    setActionError(null)
    try {
      const result = await window.stardraft.chapters.reorder(volumeId, reordered)
      if (result.ok) onTreeUpdated(result.data)
      else setActionError(result.error.message)
    } catch {
      setActionError('调整章节顺序失败，已恢复原顺序。')
    }
  }

  async function changeStatus(chapterId: string, status: ChapterStatus): Promise<void> {
    if (busy || savingId !== null) return
    setSavingId(chapterId)
    setActionError(null)
    try {
      const result = await window.stardraft.chapters.setStatus(chapterId, status)
      if (result.ok) onTreeUpdated(result.data)
      else setActionError(result.error.message)
    } catch {
      setActionError('修改章节状态失败，已恢复原状态。')
    } finally {
      setSavingId(null)
    }
  }

  return (
    <div className="cards-view">
      <div className="cards-view-header">
        <div>
          <h1>章节卡片</h1>
          <p>按卷查看章节进度与大纲摘要；同卷内可拖动排序。</p>
        </div>
      </div>
      <div className="cards-filter-bar" aria-label="按状态筛选">
        <div className="segmented-control">
          {([['all', '全部'], ...CHAPTER_STATUS_OPTIONS.map((item) => [item.value, item.label] as const)] as const).map(
            ([value, label]) => (
              <button
                key={value}
                type="button"
                className={`segmented-button${filter === value ? ' segmented-button-active' : ''}`}
                aria-pressed={filter === value}
                onClick={() => setFilter(value)}
              >
                {label} <span className="segmented-count">{counts[value]}</span>
              </button>
            ),
          )}
        </div>
        {filter !== 'all' ? <span className="cards-filter-hint">筛选时暂停拖动排序</span> : null}
      </div>
      {actionError !== null ? (
        <div className="inline-error error-with-dismiss cards-action-error" role="alert">
          <span>{actionError}</span>
          <button type="button" className="inline-dismiss" aria-label="关闭错误提示" onClick={() => setActionError(null)}>
            ×
          </button>
        </div>
      ) : null}
      <div className="cards-scroll">
        {tree.volumes.map((volume) => {
          const chapters = volume.chapters.filter((chapter) => filter === 'all' || chapter.status === filter)
          if (chapters.length === 0) return null
          const volumeCollapsed = collapsedVolumes.has(volume.id)
          return (
            <section key={volume.id} className="cards-volume" aria-label={`卷：${volume.title}`}>
              <div className="cards-volume-heading">
                <button
                  type="button"
                  className="cards-volume-toggle"
                  aria-label={`${volumeCollapsed ? '展开' : '隐藏'}卷：${volume.title}`}
                  aria-expanded={!volumeCollapsed}
                  onClick={() => setCollapsedVolumes((current) => { const next = new Set(current); if (next.has(volume.id)) next.delete(volume.id); else next.add(volume.id); return next })}
                >
                  {volumeCollapsed ? <ChevronRight size={16} strokeWidth={1.7} /> : <ChevronDown size={16} strokeWidth={1.7} />}
                </button>
                <h2>{volume.title}</h2>
                <span>{chapters.length} 章</span>
              </div>
              {!volumeCollapsed ? (
              <div className="cards-grid">
                {chapters.map((chapter) => {
                  const clueCount = clueCounts.get(chapter.id) ?? 0
                  const isDragging = drag?.chapterId === chapter.id
                  return (
                    <article
                      key={chapter.id}
                      className={`chapter-card${isDragging ? ' chapter-card-dragging' : ''}${dropTarget === chapter.id ? ' chapter-card-drop-target' : ''}`}
                      onDragOver={(event) => {
                        if (filter === 'all' && drag !== null && drag.volumeId === volume.id && drag.chapterId !== chapter.id) {
                          event.preventDefault()
                          setDropTarget(chapter.id)
                        }
                      }}
                      onDragLeave={() => setDropTarget((current) => (current === chapter.id ? null : current))}
                      onDrop={(event) => void dropOnChapter(event, chapter.id, volume.id)}
                    >
                      <div className="chapter-card-top">
                        <span
                          className={`card-drag-handle${filter !== 'all' ? ' card-drag-disabled' : ''}`}
                          draggable={filter === 'all' && !busy}
                          title={filter === 'all' ? '拖动排序' : '筛选时暂停拖动排序'}
                          aria-hidden="true"
                          onDragStart={(event) => startDrag(event, chapter, volume.id)}
                          onDragEnd={endDrag}
                        >
                          <GripVertical size={16} strokeWidth={1.5} />
                        </span>
                        <button
                          type="button"
                          className="chapter-card-title"
                          title={chapter.title}
                          onClick={() => onOpenChapter(chapter.id)}
                        >
                          {chapter.title}
                        </button>
                        <select
                          className={`chapter-status-select chapter-status-${chapter.status}`}
                          aria-label={`章节状态：${chapter.title}`}
                          title="设置章节状态"
                          value={chapter.status}
                          disabled={busy || savingId === chapter.id}
                          onChange={(event) => void changeStatus(chapter.id, event.target.value as ChapterStatus)}
                        >
                          {CHAPTER_STATUS_OPTIONS.map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <p className="chapter-card-meta">{formatNumber(chapter.wordCount)} 字 · {CHAPTER_STATUS_LABELS[chapter.status]}</p>
                      <p
                        className={`chapter-card-outline${chapter.outline.trim() === '' ? ' chapter-card-outline-empty' : ''}`}
                        title={chapter.outline || '尚未填写章节大纲'}
                      >
                        {chapter.outline.trim() === '' ? '尚未填写章节大纲' : chapter.outline}
                      </p>
                      <div className="chapter-card-actions">
                        <button type="button" className="btn btn-ghost btn-small" onClick={() => onOpenOutline(chapter.id)}>
                          <BookOpen size={14} strokeWidth={1.5} /> 编辑章节大纲
                        </button>
                        <button type="button" className="btn btn-ghost btn-small" onClick={() => onShowClues(chapter.id)}>
                          <Waypoints size={14} strokeWidth={1.5} /> 线索 {clueCount}
                        </button>
                      </div>
                      <span className="chapter-card-list-mark" aria-hidden="true">
                        <ListTree size={14} strokeWidth={1.4} />
                      </span>
                    </article>
                  )
                })}
              </div>
              ) : null}
            </section>
          )
        })}
        {allChapters.length === 0 ? <p className="cards-empty">还没有章节。切回「写作」新建章节后，这里会按卷显示卡片。</p> : null}
      </div>
    </div>
  )
}
