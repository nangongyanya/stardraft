import { useEffect, useRef, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { LoaderCircle, Replace, Search, X } from 'lucide-react'
import type { SearchField, SearchHit, SearchQueryResult } from '@shared/types'
import { useAppStore } from '../stores/appStore'

interface SearchDialogProps {
  open: boolean
  initialWorkId: string | null
  /** 当前正在编辑的章节：打开面板时章节筛选默认选中并定位到它。 */
  initialChapterId?: string | null
  onClose: () => void
  onSelectHit: (hit: SearchHit) => void
  /** Opens the batch-replace dialog, carrying the current query and work filter. */
  onOpenBatchReplace?: (query: string, workId: string | null) => void
}

const FIELD_LABELS: Record<SearchField, string> = {
  chapter_title: '章节标题',
  chapter_body: '正文',
  chapter_outline: '章节大纲',
  work_outline: '作品大纲',
}

export function SearchDialog({ open, initialWorkId, initialChapterId = null, onClose, onSelectHit, onOpenBatchReplace }: SearchDialogProps) {
  const works = useAppStore((state) => state.works)
  const [query, setQuery] = useState('')
  const [workFilter, setWorkFilter] = useState('')
  const [volumeFilter, setVolumeFilter] = useState('')
  const [chapterFilter, setChapterFilter] = useState('')
  const [volumes, setVolumes] = useState<Array<{ id: string; title: string }>>([])
  const [chapters, setChapters] = useState<Array<{ id: string; title: string; volumeId: string }>>([])
  const [phase, setPhase] = useState<'idle' | 'searching' | 'ready' | 'building' | 'error'>('idle')
  const [hits, setHits] = useState<SearchHit[]>([])
  const [total, setTotal] = useState(0)
  const [hasMore, setHasMore] = useState(false)
  const [progress, setProgress] = useState({ processed: 0, total: 0 })
  const [error, setError] = useState<string | null>(null)
  const [retryVersion, setRetryVersion] = useState(0)
  const [compositionVersion, setCompositionVersion] = useState(0)
  const composing = useRef(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const requestToken = useRef(0)
  const retryTimer = useRef<number | null>(null)

  useEffect(() => {
    if (!open) return
    setQuery('')
    setWorkFilter(initialWorkId ?? '')
    setVolumeFilter('')
    setChapterFilter(initialChapterId ?? '')
    setPhase('idle')
    setHits([])
    setTotal(0)
    setHasMore(false)
    setError(null)
    requestToken.current += 1
    const timer = window.setTimeout(() => inputRef.current?.focus(), 0)
    return () => window.clearTimeout(timer)
  }, [open, initialWorkId, initialChapterId])

  useEffect(() => {
    if (!open || workFilter === '') {
      setVolumes([])
      setChapters([])
      setChapterFilter('')
      setVolumeFilter('')
      return
    }
    let cancelled = false
    void window.stardraft.workspace.get(workFilter).then((result) => {
      if (cancelled) return
      if (result.ok) {
        // 卷与章一律倒序：最近写的卷 / 章排在最前，和目录树里「往下写」的直觉一致。
        const reversedVolumes = [...result.data.volumes].reverse()
        setVolumes(reversedVolumes.map((volume) => ({ id: volume.id, title: volume.title })))
        const nextChapters = reversedVolumes.flatMap((volume) =>
          [...volume.chapters]
            .reverse()
            .map((chapter) => ({ id: chapter.id, title: chapter.title, volumeId: volume.id })),
        )
        setChapters(nextChapters)
        // 默认落到「当前章 + 它所在的那一卷」；章不属于这个作品（切了作品 / 章节被删）就都退回全部。
        const targetChapter = nextChapters.find((chapter) => chapter.id === initialChapterId) ?? null
        setChapterFilter(targetChapter?.id ?? '')
        setVolumeFilter(targetChapter?.volumeId ?? '')
      } else {
        setVolumes([])
        setChapters([])
        setChapterFilter('')
        setVolumeFilter('')
      }
    })
    return () => {
      cancelled = true
    }
  }, [open, workFilter, initialChapterId])

  useEffect(() => {
    if (!open) return
    if (retryTimer.current !== null) {
      window.clearTimeout(retryTimer.current)
      retryTimer.current = null
    }
    const trimmed = query.trim()
    if (Array.from(trimmed).length < 2 || composing.current) {
      if (!composing.current) {
        setPhase('idle')
        setHits([])
        setTotal(0)
        setHasMore(false)
      }
      return
    }
    const token = ++requestToken.current
    const workId = workFilter
    const volumeId = volumeFilter
    const chapterId = chapterFilter
    setHits([])
    setTotal(0)
    setHasMore(false)
    setError(null)
    setPhase('searching')

    const run = async (offset: number, append: boolean): Promise<void> => {
      if (requestToken.current !== token) return
      let result: Awaited<ReturnType<typeof window.stardraft.search.query>>
      try {
        result = await window.stardraft.search.query({
          query: trimmed,
          ...(workId === '' ? {} : { workId }),
          ...(volumeId === '' ? {} : { volumeId }),
          ...(chapterId === '' ? {} : { chapterId }),
          offset,
          limit: 50,
        })
      } catch {
        if (requestToken.current !== token) return
        setPhase('error')
        setError('搜索暂时不可用，请重试。')
        return
      }
      if (requestToken.current !== token) return
      if (!result.ok) {
        setPhase('error')
        setError(result.error.message)
        return
      }
      const data: SearchQueryResult = result.data
      if (data.phase === 'building') {
        setPhase('building')
        setProgress({ processed: data.processed, total: data.total })
        retryTimer.current = window.setTimeout(() => void run(offset, append), 350)
        return
      }
      setPhase('ready')
      setProgress({ processed: 0, total: 0 })
      setHits((previous) => (append ? [...previous, ...data.hits] : data.hits))
      setTotal(data.total)
      setHasMore(data.hasMore)
    }

    const timer = window.setTimeout(() => void run(0, false), 250)
    return () => {
      window.clearTimeout(timer)
      if (retryTimer.current !== null) {
        window.clearTimeout(retryTimer.current)
        retryTimer.current = null
      }
    }
  }, [open, query, workFilter, volumeFilter, chapterFilter, retryVersion, compositionVersion])

  useEffect(() => {
    if (!open) return
    return () => {
      requestToken.current += 1
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    const handler = (event: KeyboardEvent): void => {
      if (event.key === 'Enter' && !event.isComposing && document.activeElement === inputRef.current) {
        event.preventDefault()
        setRetryVersion((value) => value + 1)
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [open])

  function selectHit(hit: SearchHit): void {
    onSelectHit(hit)
  }

  async function loadMore(token: number, offset: number): Promise<void> {
    if (requestToken.current !== token) return
    setPhase('searching')
    try {
      const result = await window.stardraft.search.query({
        query: trimmed,
        ...(workFilter === '' ? {} : { workId: workFilter }),
        ...(volumeFilter === '' ? {} : { volumeId: volumeFilter }),
        ...(chapterFilter === '' ? {} : { chapterId: chapterFilter }),
        offset,
        limit: 50,
      })
      if (requestToken.current !== token) return
      if (!result.ok) {
        setPhase('error')
        setError(result.error.message)
        return
      }
      if (result.data.phase === 'building') {
        setPhase('building')
        setProgress({ processed: result.data.processed, total: result.data.total })
        retryTimer.current = window.setTimeout(() => void loadMore(token, offset), 350)
        return
      }
      const ready = result.data
      setPhase('ready')
      setHits((previous) => [...previous, ...ready.hits])
      setTotal(ready.total)
      setHasMore(ready.hasMore)
    } catch {
      if (requestToken.current !== token) return
      setPhase('error')
      setError('搜索暂时不可用，请重试。')
    }
  }

  const trimmed = query.trim()
  const validQuery = Array.from(trimmed).length >= 2
  // 章节列表按卷分组；选了某一卷就只列这一卷的章。
  const visibleVolumes = volumeFilter === '' ? volumes : volumes.filter((volume) => volume.id === volumeFilter)

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose()
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content
          className="dialog-content search-dialog"
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => {
            event.preventDefault()
            inputRef.current?.focus()
          }}
        >
          <div className="search-header">
            <Dialog.Title className="dialog-title">搜索作品</Dialog.Title>
            <div className="search-header-actions">
              {onOpenBatchReplace !== undefined ? (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => onOpenBatchReplace(query, workFilter === '' ? initialWorkId : workFilter)}
                >
                  <Replace size={16} strokeWidth={1.6} aria-hidden="true" />
                  批量替换
                </button>
              ) : null}
              <Dialog.Close asChild>
                <button type="button" className="icon-button" aria-label="关闭搜索">
                  <X size={18} strokeWidth={1.5} />
                </button>
              </Dialog.Close>
            </div>
          </div>
          <div className="search-input-row">
            <Search size={18} strokeWidth={1.5} aria-hidden="true" />
            <input
              ref={inputRef}
              aria-label="搜索内容"
              className="search-input"
              placeholder="输入至少 2 个字符，搜索正文、标题与大纲"
              value={query}
              spellCheck={false}
              onChange={(event) => setQuery(event.target.value)}
              onCompositionStart={() => {
                composing.current = true
              }}
              onCompositionEnd={() => {
                composing.current = false
                setCompositionVersion((value) => value + 1)
              }}
            />
          </div>
          <div className="search-filters">
            <label className="search-filter">
              <span>作品</span>
              <select
                aria-label="筛选作品"
                value={workFilter}
                onChange={(event) => {
                  setWorkFilter(event.target.value)
                  setVolumeFilter('')
                  setChapterFilter('')
                }}
              >
                <option value="">全部作品</option>
                {works.map((work) => (
                  <option key={work.id} value={work.id}>
                    {work.title}
                  </option>
                ))}
              </select>
            </label>
            <label className="search-filter">
              <span>卷</span>
              <select
                aria-label="筛选卷"
                value={volumeFilter}
                disabled={workFilter === ''}
                onChange={(event) => {
                  const nextVolume = event.target.value
                  setVolumeFilter(nextVolume)
                  setChapterFilter((current) => {
                    if (current === '') return current
                    const chapter = chapters.find((item) => item.id === current)
                    if (chapter === undefined) return ''
                    return nextVolume === '' || chapter.volumeId === nextVolume ? current : ''
                  })
                }}
              >
                <option value="">全部卷</option>
                {volumes.map((volume) => (
                  <option key={volume.id} value={volume.id}>
                    {volume.title}
                  </option>
                ))}
              </select>
            </label>
            <label className="search-filter">
              <span>章节</span>
              <select
                aria-label="筛选章节"
                value={chapterFilter}
                disabled={workFilter === '' || chapters.length === 0}
                onChange={(event) => setChapterFilter(event.target.value)}
              >
                <option value="">全部章节</option>
                {visibleVolumes.map((volume) => {
                  const items = chapters.filter((chapter) => chapter.volumeId === volume.id)
                  if (items.length === 0) return null
                  return (
                    <optgroup key={volume.id} label={volume.title}>
                      {items.map((chapter) => (
                        <option key={chapter.id} value={chapter.id}>
                          {chapter.title}
                        </option>
                      ))}
                    </optgroup>
                  )
                })}
              </select>
            </label>
          </div>

          <div className="search-results" aria-live="polite">
            {!validQuery ? (
              <p className="search-hint">中文按原文查找，拉丁字母不区分大小写；支持搜索正文、章节标题、章节大纲与作品大纲。</p>
            ) : null}
            {phase === 'searching' && hits.length === 0 ? (
              <p className="search-status">
                <LoaderCircle size={16} className="spin" aria-hidden="true" /> 正在搜索…
              </p>
            ) : null}
            {phase === 'building' ? (
              <div className="search-status" role="status">
                <LoaderCircle size={16} className="spin" aria-hidden="true" />
                正在建立搜索索引… {progress.processed} / {progress.total}
              </div>
            ) : null}
            {phase === 'error' ? (
              <div className="search-error" role="alert">
                <p>{error ?? '搜索暂时不可用。'}</p>
                <button
                  type="button"
                  className="btn btn-secondary btn-small"
                  onClick={() => {
                    void window.stardraft.search.rebuild().finally(() => {
                      setRetryVersion((value) => value + 1)
                    })
                  }}
                >
                  重建索引并重试
                </button>
              </div>
            ) : null}
            {phase === 'ready' && hits.length === 0 ? <p className="search-empty">没有找到包含「{trimmed}」的内容。</p> : null}
            {phase === 'ready' && hits.length > 0 ? (
              <p className="search-total">找到 {total} 处匹配</p>
            ) : null}
            {hits.map((hit) => (
              <button
                key={hit.id}
                type="button"
                className="search-result"
                onClick={() => selectHit(hit)}
              >
                <span className="search-result-meta">
                  <span className="search-result-source">{FIELD_LABELS[hit.field]}</span>
                  <span>
                    {hit.workTitle}
                    {hit.volumeTitle !== null ? ` / ${hit.volumeTitle}` : ''}
                    {hit.chapterTitle !== null ? ` / ${hit.chapterTitle}` : ''}
                  </span>
                </span>
                <span className="search-snippet">
                  {hit.snippet.before}
                  <mark>{hit.snippet.match}</mark>
                  {hit.snippet.after}
                </span>
              </button>
            ))}
            {hasMore && phase !== 'building' ? (
              <button
                type="button"
                className="btn btn-secondary search-more"
                disabled={phase === 'searching'}
                onClick={() => void loadMore(requestToken.current, hits.length)}
              >
                加载更多
              </button>
            ) : null}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
