import { forwardRef, useEffect, useImperativeHandle, useRef, useState, type ReactNode } from 'react'
import type { WorkTree } from '@shared/types'
import { formatNumber } from '../lib/format'
import { MarkdownSplitPane, MarkdownSplitToggle } from './MarkdownFieldPreview'
import { OutlineMindMap } from './OutlineMindMap'

type OutlineMode = 'text' | 'map'

export interface OutlineViewHandle {
  flush: () => Promise<boolean>
  hasUnsaved: () => boolean
  focusText: (field: 'work_outline' | 'chapter_outline', offset: number, length: number) => void
  applyAiOutline: (
    chapterId: string,
    text: string,
  ) => { ok: true; previous: string } | { ok: false; error: string }
}

interface OutlineViewProps {
  tree: WorkTree
  activeChapterId: string | null
  readOnly: boolean
  pane: 'chapter' | 'work'
  onPaneChange: (pane: 'chapter' | 'work') => void
  onTreeUpdated: (tree: WorkTree) => void
  onSelectChapter: (chapterId: string) => Promise<void>
  /** 外部（星尘助手）改过库后 +1：同步已保存文本；本地有未保存改动时不覆盖。 */
  externalRevision?: number
}

type SaveState = { status: 'idle' | 'saving' | 'saved' | 'error'; message: string | null }

function stateLabel(status: SaveState['status'], dirty: boolean): string {
  if (status === 'error') return '保存失败'
  if (status === 'saving') return '保存中…'
  if (dirty) return '未保存'
  if (status === 'saved') return '已保存'
  return '尚无修改'
}

export const OutlineView = forwardRef<OutlineViewHandle, OutlineViewProps>(function OutlineView(
  { tree, activeChapterId, readOnly, pane, onPaneChange, onTreeUpdated, onSelectChapter, externalRevision },
  ref,
) {
  const chapters = tree.volumes.flatMap((volume) =>
    volume.chapters.map((chapter) => ({ ...chapter, volumeTitle: volume.title })),
  )
  const currentChapter = chapters.find((chapter) => chapter.id === activeChapterId) ?? null
  const initialChapterOutline = currentChapter?.outline ?? ''

  const [workDraft, setWorkDraftState] = useState(tree.workOutline)
  const [workSaved, setWorkSavedState] = useState(tree.workOutline)
  const [workStatus, setWorkStatus] = useState<SaveState>({ status: 'idle', message: null })
  const [chapterDraft, setChapterDraftState] = useState(initialChapterOutline)
  const [chapterSaved, setChapterSavedState] = useState(initialChapterOutline)
  const [chapterStatus, setChapterStatus] = useState<SaveState>({ status: 'idle', message: null })
  const [workPreviewOpen, setWorkPreviewOpen] = useState(false)
  const [chapterPreviewOpen, setChapterPreviewOpen] = useState(false)
  const [workMode, setWorkMode] = useState<OutlineMode>('text')
  const [chapterMode, setChapterMode] = useState<OutlineMode>('text')
  const [workConflict, setWorkConflict] = useState(false)
  const [chapterConflict, setChapterConflict] = useState(false)
  const workScrollRef = useRef(0)
  const chapterScrollRef = useRef(0)
  const workDraftRef = useRef(workDraft)
  const workSavedRef = useRef(workSaved)
  const chapterDraftRef = useRef(chapterDraft)
  const chapterSavedRef = useRef(chapterSaved)
  const workSavingRef = useRef<Promise<boolean> | null>(null)
  const chapterSavingRef = useRef<Promise<boolean> | null>(null)
  const workTimer = useRef<number | null>(null)
  const workMaxTimer = useRef<number | null>(null)
  const chapterTimer = useRef<number | null>(null)
  const chapterMaxTimer = useRef<number | null>(null)
  const workInputRef = useRef<HTMLTextAreaElement>(null)
  const chapterInputRef = useRef<HTMLTextAreaElement>(null)
  const activeChapterRef = useRef(activeChapterId)
  activeChapterRef.current = activeChapterId

  function setWorkDraft(value: string): void {
    workDraftRef.current = value
    setWorkDraftState(value)
  }

  function setChapterDraft(value: string): void {
    chapterDraftRef.current = value
    setChapterDraftState(value)
  }

  function clearWorkTimers(): void {
    if (workTimer.current !== null) window.clearTimeout(workTimer.current)
    if (workMaxTimer.current !== null) window.clearTimeout(workMaxTimer.current)
    workTimer.current = null
    workMaxTimer.current = null
  }

  function clearChapterTimers(): void {
    if (chapterTimer.current !== null) window.clearTimeout(chapterTimer.current)
    if (chapterMaxTimer.current !== null) window.clearTimeout(chapterMaxTimer.current)
    chapterTimer.current = null
    chapterMaxTimer.current = null
  }

  function armWorkSave(): void {
    if (workTimer.current !== null) window.clearTimeout(workTimer.current)
    workTimer.current = window.setTimeout(() => {
      workTimer.current = null
      void saveWork()
    }, 800)
    if (workMaxTimer.current === null) {
      workMaxTimer.current = window.setTimeout(() => {
        workMaxTimer.current = null
        void saveWork()
      }, 5000)
    }
  }

  function armChapterSave(): void {
    if (chapterTimer.current !== null) window.clearTimeout(chapterTimer.current)
    chapterTimer.current = window.setTimeout(() => {
      chapterTimer.current = null
      void saveChapter()
    }, 800)
    if (chapterMaxTimer.current === null) {
      chapterMaxTimer.current = window.setTimeout(() => {
        chapterMaxTimer.current = null
        void saveChapter()
      }, 5000)
    }
  }

  function saveWork(): Promise<boolean> {
    if (workSavingRef.current !== null) return workSavingRef.current
    clearWorkTimers()
    const sent = workDraftRef.current
    setWorkStatus({ status: 'saving', message: null })
    const request = window.stardraft.outlines
      .saveWork(tree.work.id, sent, workSavedRef.current)
      .then((result) => {
        if (!result.ok) {
          setWorkStatus({ status: 'error', message: result.error.message })
          if (result.error.code === 'CONFLICT') setWorkConflict(true)
          return false
        }
        setWorkConflict(false)
        workSavedRef.current = sent
        setWorkSavedState(sent)
        onTreeUpdated(result.data)
        if (workDraftRef.current === sent) {
          setWorkStatus({ status: 'saved', message: null })
        } else {
          setWorkStatus({ status: 'idle', message: null })
          armWorkSave()
        }
        return true
      })
      .catch(() => {
        setWorkStatus({ status: 'error', message: '保存失败，请重试。' })
        return false
      })
      .finally(() => {
        workSavingRef.current = null
      })
    workSavingRef.current = request
    return request
  }

  function saveChapter(): Promise<boolean> {
    if (chapterSavingRef.current !== null) return chapterSavingRef.current
    const chapterId = activeChapterRef.current
    if (chapterId === null) return Promise.resolve(true)
    clearChapterTimers()
    const sent = chapterDraftRef.current
    setChapterStatus({ status: 'saving', message: null })
    const request = window.stardraft.outlines
      .saveChapter(chapterId, sent, chapterSavedRef.current)
      .then((result) => {
        if (!result.ok) {
          setChapterStatus({ status: 'error', message: result.error.message })
          if (result.error.code === 'CONFLICT') setChapterConflict(true)
          return false
        }
        if (activeChapterRef.current !== chapterId) return true
        setChapterConflict(false)
        chapterSavedRef.current = sent
        setChapterSavedState(sent)
        onTreeUpdated(result.data)
        if (chapterDraftRef.current === sent) {
          setChapterStatus({ status: 'saved', message: null })
        } else {
          setChapterStatus({ status: 'idle', message: null })
          armChapterSave()
        }
        return true
      })
      .catch(() => {
        setChapterStatus({ status: 'error', message: '保存失败，请重试。' })
        return false
      })
      .finally(() => {
        chapterSavingRef.current = null
      })
    chapterSavingRef.current = request
    return request
  }

  async function flushWork(): Promise<boolean> {
    clearWorkTimers()
    for (;;) {
      if (workSavingRef.current !== null) {
        const ok = await workSavingRef.current
        if (!ok) return false
      } else if (workDraftRef.current !== workSavedRef.current) {
        const ok = await saveWork()
        if (!ok) return false
      } else {
        return true
      }
      if (workDraftRef.current === workSavedRef.current && workSavingRef.current === null) return true
    }
  }

  async function flushChapter(): Promise<boolean> {
    clearChapterTimers()
    for (;;) {
      if (chapterSavingRef.current !== null) {
        const ok = await chapterSavingRef.current
        if (!ok) return false
      } else if (chapterDraftRef.current !== chapterSavedRef.current) {
        const ok = await saveChapter()
        if (!ok) return false
      } else {
        return true
      }
      if (chapterDraftRef.current === chapterSavedRef.current && chapterSavingRef.current === null) return true
    }
  }

  useImperativeHandle(ref, () => ({
    flush: async () => {
      const workOk = await flushWork()
      if (!workOk) return false
      return flushChapter()
    },
    hasUnsaved: () =>
      workDraftRef.current !== workSavedRef.current || chapterDraftRef.current !== chapterSavedRef.current,
    focusText: (field, offset, length) => {
      const nextPane = field === 'work_outline' ? 'work' : 'chapter'
      onPaneChange(nextPane)
      const apply = (): void => {
        const target = field === 'work_outline' ? workInputRef.current : chapterInputRef.current
        if (target === null) return
        target.focus()
        target.setSelectionRange(offset, offset + length)
        target.scrollIntoView({ block: 'center' })
      }
      // 面板是 hidden 切换出来的，等一帧再聚焦，否则隐藏元素拿不到焦点。
      requestAnimationFrame(() => requestAnimationFrame(apply))
    },
    applyAiOutline: (chapterId, text) => {
      if (readOnly) return { ok: false, error: '当前大纲为只读状态。' }
      const target = chapterInputRef.current
      if (target === null || activeChapterId !== chapterId) {
        return { ok: false, error: '当前章节大纲已变化，请重新生成。' }
      }
      const previous = chapterDraftRef.current
      target.focus()
      target.select()
      let applied = false
      if (text.length > 0) {
        try {
          applied = document.execCommand('insertText', false, text)
        } catch {
          applied = false
        }
      }
      if (!applied) {
        target.setRangeText(text, 0, target.value.length, 'end')
        target.dispatchEvent(new Event('input', { bubbles: true }))
      }
      return { ok: true, previous }
    },
  }))

  useEffect(() => {
    const outline = chapters.find((chapter) => chapter.id === activeChapterId)?.outline ?? ''
    clearChapterTimers()
    chapterSavingRef.current = null
    chapterDraftRef.current = outline
    chapterSavedRef.current = outline
    setChapterDraftState(outline)
    setChapterSavedState(outline)
    setChapterStatus({ status: 'idle', message: null })
    setChapterConflict(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeChapterId])

  // 外部写入作品大纲时（新手引导「帮我填好」写库后回推 tree）同步到文本域：
  // 本地没有未保存改动才覆盖，避免把用户正在敲的字冲掉。
  useEffect(() => {
    if (tree.workOutline === workSavedRef.current) return
    if (workDraftRef.current !== workSavedRef.current) return
    workDraftRef.current = tree.workOutline
    workSavedRef.current = tree.workOutline
    setWorkDraftState(tree.workOutline)
    setWorkSavedState(tree.workOutline)
  }, [tree.workOutline])

  // 助手改过库之后同步当前章的已保存大纲；本地还有未保存改动时保持原样。
  useEffect(() => {
    if (externalRevision === undefined || externalRevision === 0) return
    if (chapterDraftRef.current !== chapterSavedRef.current) return
    const outline = chapters.find((chapter) => chapter.id === activeChapterId)?.outline ?? ''
    if (outline === chapterSavedRef.current) return
    chapterDraftRef.current = outline
    chapterSavedRef.current = outline
    setChapterDraftState(outline)
    setChapterSavedState(outline)
    // 只在外部信号变化时同步，避免把用户输入判成等值而反复重设。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalRevision])

  useEffect(
    () => () => {
      clearWorkTimers()
      clearChapterTimers()
    },
    [],
  )

  async function chooseChapter(chapterId: string): Promise<void> {
    if (chapterId === activeChapterId) return
    const workOk = await flushWork()
    if (!workOk) return
    const chapterOk = await flushChapter()
    if (!chapterOk) return
    onSelectChapter(chapterId)
  }

  function statusLine(state: SaveState, dirty: boolean, onRetry: () => void): ReactNode {
    return (
      <div className={`outline-save-status outline-save-${state.status}`} role="status">
        <span>{state.status === 'error' && state.message ? `保存失败：${state.message}` : stateLabel(state.status, dirty)}</span>
        {state.status === 'error' ? (
          <button type="button" className="btn btn-secondary btn-small" onClick={onRetry}>
            重试
          </button>
        ) : null}
      </div>
    )
  }

  async function switchMode(panel: 'work' | 'chapter', next: OutlineMode): Promise<void> {
    const current = panel === 'work' ? workMode : chapterMode
    if (next === current) return
    const target = panel === 'work' ? workInputRef.current : chapterInputRef.current
    if (target !== null) {
      if (panel === 'work') workScrollRef.current = target.scrollTop
      else chapterScrollRef.current = target.scrollTop
    }
    if (current === 'text') {
      const flushed = panel === 'work' ? await flushWork() : await flushChapter()
      if (!flushed) return
    }
    if (panel === 'work') setWorkMode(next)
    else setChapterMode(next)
    if (next === 'text') {
      requestAnimationFrame(() => {
        const input = panel === 'work' ? workInputRef.current : chapterInputRef.current
        if (input === null) return
        input.scrollTop = panel === 'work' ? workScrollRef.current : chapterScrollRef.current
      })
    }
  }

  async function reloadWork(): Promise<void> {
    const result = await window.stardraft.workspace.get(tree.work.id)
    if (!result.ok) {
      setWorkStatus({ status: 'error', message: result.error.message })
      return
    }
    workSavedRef.current = result.data.workOutline
    workDraftRef.current = result.data.workOutline
    setWorkSavedState(result.data.workOutline)
    setWorkDraftState(result.data.workOutline)
    setWorkConflict(false)
    setWorkStatus({ status: 'idle', message: null })
    onTreeUpdated(result.data)
  }

  async function reloadChapter(): Promise<void> {
    const chapterId = activeChapterRef.current
    if (chapterId === null) return
    const result = await window.stardraft.workspace.get(tree.work.id)
    if (!result.ok) {
      setChapterStatus({ status: 'error', message: result.error.message })
      return
    }
    const chapter = result.data.volumes
      .flatMap((volume) => volume.chapters)
      .find((item) => item.id === chapterId)
    if (chapter === undefined) return
    chapterSavedRef.current = chapter.outline
    chapterDraftRef.current = chapter.outline
    setChapterSavedState(chapter.outline)
    setChapterDraftState(chapter.outline)
    setChapterConflict(false)
    setChapterStatus({ status: 'idle', message: null })
    onTreeUpdated(result.data)
  }

  function conflictBanner(
    conflict: boolean,
    onReload: () => void,
    onDismiss: () => void,
  ): ReactNode {
    if (!conflict) return null
    return (
      <div className="outline-conflict-bar" role="alert">
        <div className="outline-conflict-copy">
          <strong>这部大纲在别处刚被修改过，导图里的改动还没有写回。</strong>
          <span>重新加载会丢弃你在导图里做的改动。</span>
        </div>
        <div className="outline-conflict-actions">
          <button type="button" className="btn btn-secondary btn-small" onClick={onReload}>
            重新加载
          </button>
          <button type="button" className="btn btn-ghost btn-small" onClick={onDismiss}>
            留在导图
          </button>
        </div>
      </div>
    )
  }

  function modeSwitch(panel: 'work' | 'chapter'): ReactNode {
    const mode = panel === 'work' ? workMode : chapterMode
    return (
      <div className="outline-mode-switch" role="group" aria-label="切换大纲视图" data-tour="outline-view-toggle">
        <button
          type="button"
          className={`outline-mode-button${mode === 'text' ? ' is-active' : ''}`}
          aria-pressed={mode === 'text'}
          disabled={readOnly}
          onClick={() => void switchMode(panel, 'text')}
        >
          文本
        </button>
        <button
          type="button"
          className={`outline-mode-button${mode === 'map' ? ' is-active' : ''}`}
          aria-pressed={mode === 'map'}
          disabled={readOnly}
          onClick={() => void switchMode(panel, 'map')}
        >
          导图
        </button>
      </div>
    )
  }

  const workDirty = workDraft !== workSaved
  const chapterDirty = chapterDraft !== chapterSaved

  return (
    <div className="outline-view">
      <div className="outline-view-header">
        <div>
          <h1>{pane === 'work' ? '作品大纲' : '章节大纲'}</h1>
          <p>
            {pane === 'work'
              ? '整部作品的主线与走向，保存后用于写作与章节共创；不计入正文字数。'
              : '当前章节的细纲，保存后用于写作与章节共创；不计入正文字数。'}
          </p>
        </div>
      </div>
      <div className="setting-library-tabs" role="group" aria-label="切换大纲">
        <button
          type="button"
          aria-pressed={pane === 'work'}
          className={`setting-library-tab${pane === 'work' ? ' setting-library-tab-active' : ''}`}
          onClick={() => onPaneChange('work')}
        >
          作品大纲
        </button>
        <button
          type="button"
          aria-pressed={pane === 'chapter'}
          className={`setting-library-tab${pane === 'chapter' ? ' setting-library-tab-active' : ''}`}
          onClick={() => onPaneChange('chapter')}
        >
          章节大纲
        </button>
      </div>
      <div className="outline-panels">
      <section className="outline-panel" aria-label="作品大纲" hidden={pane !== 'work'}>
        <div className="outline-panel-header">
          <div className="outline-panel-actions">
            {modeSwitch('work')}
            {workMode === 'text' ? (
              <>
                <MarkdownSplitToggle
                  open={workPreviewOpen}
                  onToggle={() => setWorkPreviewOpen((open) => !open)}
                />
                {statusLine(workStatus, workDirty, () => void saveWork())}
              </>
            ) : null}
          </div>
        </div>
        {conflictBanner(workConflict, () => void reloadWork(), () => setWorkConflict(false))}
        <div className="md-split" hidden={workMode !== 'text'}>
          <textarea
            ref={workInputRef}
            className="outline-textarea"
            aria-label="作品大纲"
            placeholder="写下作品的核心设定、主线与走向……"
            value={workDraft}
            readOnly={readOnly}
            spellCheck={false}
            onChange={(event) => {
              setWorkDraft(event.target.value)
              setWorkStatus({ status: 'idle', message: null })
              armWorkSave()
            }}
          />
          <MarkdownSplitPane open={workPreviewOpen} source={workDraft} label="作品大纲预览" />
        </div>
        {workMode === 'map' ? (
          <OutlineMindMap
            value={workDraft}
            readOnly={readOnly}
            onChange={(next) => {
              setWorkDraft(next)
              setWorkStatus({ status: 'idle', message: null })
              armWorkSave()
            }}
            onSwitchToText={() => void switchMode('work', 'text')}
            status={statusLine(workStatus, workDirty, () => void saveWork())}
          />
        ) : null}
        <div className="outline-panel-footer">
          <p className="outline-count">{formatNumber(Array.from(workDraft).length)} 字符</p>
        </div>
      </section>

      <section className="outline-panel" aria-label="章节大纲" hidden={pane !== 'chapter'}>
        <div className="outline-panel-header">
          <div className="outline-panel-actions">
            {modeSwitch('chapter')}
            {chapterMode === 'text' ? (
              <>
                <MarkdownSplitToggle
                  open={chapterPreviewOpen}
                  onToggle={() => setChapterPreviewOpen((open) => !open)}
                />
                {activeChapterId !== null
                  ? statusLine(chapterStatus, chapterDirty, () => void saveChapter())
                  : null}
              </>
            ) : null}
          </div>
        </div>
        {conflictBanner(chapterConflict, () => void reloadChapter(), () => setChapterConflict(false))}
        <label className="outline-chapter-select">
          <span>当前章节</span>
          <select
            aria-label="选择大纲章节"
            value={activeChapterId ?? ''}
            disabled={readOnly || chapters.length === 0}
            onChange={(event) => void chooseChapter(event.target.value)}
          >
            {chapters.length === 0 ? <option value="">暂无可选章节</option> : null}
            {/* 卷与章倒序：最近写的排在前面，和「往下接着写」的习惯一致。 */}
            {[...tree.volumes].reverse().map((volume) => (
              <optgroup key={volume.id} label={volume.title}>
                {[...volume.chapters].reverse().map((chapter) => (
                  <option key={chapter.id} value={chapter.id}>
                    {chapter.title}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
        {currentChapter === null ? (
          <p className="outline-empty">当前作品没有章节。先在「写作」里新建章节，再记录章节大纲。</p>
        ) : (
          <>
            <div className="md-split" hidden={chapterMode !== 'text'}>
              <textarea
                ref={chapterInputRef}
                className="outline-textarea outline-textarea-chapter"
                aria-label="章节大纲"
                placeholder="这一章要发生什么、留下哪些线索？"
                value={chapterDraft}
                readOnly={readOnly}
                spellCheck={false}
                onChange={(event) => {
                  setChapterDraft(event.target.value)
                  setChapterStatus({ status: 'idle', message: null })
                  armChapterSave()
                }}
              />
              <MarkdownSplitPane open={chapterPreviewOpen} source={chapterDraft} label="章节大纲预览" />
            </div>
            {chapterMode === 'map' ? (
              <OutlineMindMap
                value={chapterDraft}
                readOnly={readOnly}
                onChange={(next) => {
                  setChapterDraft(next)
                  setChapterStatus({ status: 'idle', message: null })
                  armChapterSave()
                }}
                onSwitchToText={() => void switchMode('chapter', 'text')}
                status={statusLine(chapterStatus, chapterDirty, () => void saveChapter())}
              />
            ) : null}
            <div className="outline-panel-footer">
              <p className="outline-count">
                {formatNumber(Array.from(chapterDraft).length)} 字符 · {currentChapter.volumeTitle}
              </p>
            </div>
          </>
        )}
      </section>
      </div>
    </div>
  )
})
