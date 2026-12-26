import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import { Plus, Search, X } from 'lucide-react'
import type {
  PlotThreadDetail,
  PlotThreadStatus,
  PlotThreadType,
  WorkTree,
} from '@shared/types'
import { codePointLength } from '@shared/schemas'
import { ConfirmDialog } from './ConfirmDialog'
import { MarkdownPreviewButton } from './MarkdownFieldPreview'
import {
  PLOT_THREAD_STATUS_LABELS,
  PLOT_THREAD_STATUS_OPTIONS,
  PLOT_THREAD_TYPE_LABELS,
  defaultPlotThreadStatus,
} from '../lib/statusLabels'

export interface PlotThreadsViewHandle {
  hasDirty: () => boolean
}

interface PlotThreadsViewProps {
  tree: WorkTree
  threads: PlotThreadDetail[]
  initialThreadId?: string | null
  onThreadsChanged: () => Promise<void>
}

type TypeFilter = 'all' | PlotThreadType
type StatusFilter = 'all' | PlotThreadStatus
type PendingAction = { kind: 'select'; id: string } | { kind: 'new' } | null

interface FormState {
  name: string
  type: PlotThreadType
  status: PlotThreadStatus
  notes: string
  chapterIds: string[]
}

function formFromDetail(detail: PlotThreadDetail): FormState {
  return {
    name: detail.name,
    type: detail.type,
    status: detail.status,
    notes: detail.notes,
    chapterIds: detail.chapterIds,
  }
}

function blankForm(type: PlotThreadType = 'plot_thread'): FormState {
  return { name: '', type, status: defaultPlotThreadStatus(type), notes: '', chapterIds: [] }
}

function sortedIds(ids: string[]): string[] {
  return [...new Set(ids)].sort()
}

function formsEqual(left: FormState, right: FormState): boolean {
  return (
    left.name === right.name &&
    left.type === right.type &&
    left.status === right.status &&
    left.notes === right.notes &&
    JSON.stringify(sortedIds(left.chapterIds)) === JSON.stringify(sortedIds(right.chapterIds))
  )
}

export const PlotThreadsView = forwardRef<PlotThreadsViewHandle, PlotThreadsViewProps>(function PlotThreadsView(
  { tree, threads, initialThreadId = null, onThreadsChanged },
  ref,
) {
  const chapters = useMemo(
    // 卷与章倒序：关联章节时最近写的排在前面，和筛选下拉的顺序一致。
    () =>
      [...tree.volumes].reverse().flatMap((volume) =>
        [...volume.chapters]
          .reverse()
          .map((chapter) => ({ ...chapter, volumeId: volume.id, volumeTitle: volume.title })),
      ),
    [tree],
  )
  const chapterById = useMemo(() => new Map(chapters.map((chapter) => [chapter.id, chapter])), [chapters])
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [form, setForm] = useState<FormState | null>(null)
  const [baseline, setBaseline] = useState<FormState | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [pendingAction, setPendingAction] = useState<PendingAction>(null)
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [chapterSearch, setChapterSearch] = useState('')
  const alreadyInitial = useRef(false)

  const dirty = form !== null && baseline !== null && !formsEqual(form, baseline)
  const dirtyRef = useRef(dirty)
  dirtyRef.current = dirty
  useImperativeHandle(ref, () => ({ hasDirty: () => dirtyRef.current }))

  function applyDetail(detail: PlotThreadDetail): void {
    const next = formFromDetail(detail)
    setSelectedId(detail.id)
    setCreating(false)
    setForm(next)
    setBaseline(next)
    setFormError(null)
    setPickerOpen(false)
  }

  function loadExistingThread(threadId: string): void {
    const detail = threads.find((item) => item.id === threadId)
    if (detail === undefined) {
      setSelectedId(null)
      setCreating(false)
      setForm(null)
      setBaseline(null)
      return
    }
    applyDetail(detail)
    setNotice(null)
  }

  function startNew(): void {
    const next = blankForm()
    setSelectedId(null)
    setCreating(true)
    setForm(next)
    setBaseline(next)
    setFormError(null)
    setNotice(null)
    setPickerOpen(false)
  }

  useEffect(() => {
    if (alreadyInitial.current) return
    alreadyInitial.current = true
    if (initialThreadId !== null) {
      const detail = threads.find((item) => item.id === initialThreadId)
      if (detail !== undefined) applyDetail(detail)
    }
    // Initial selection only; later changes must not overwrite a dirty form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (creating || selectedId === null) return
    const detail = threads.find((item) => item.id === selectedId)
    if (detail === undefined) return
    if (!dirty) applyDetail(detail)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [threads])

  function selectThread(threadId: string): void {
    if (dirty) setPendingAction({ kind: 'select', id: threadId })
    else loadExistingThread(threadId)
  }

  function requestNew(): void {
    if (dirty) setPendingAction({ kind: 'new' })
    else startNew()
  }

  function applyPending(): void {
    const action = pendingAction
    setPendingAction(null)
    if (action?.kind === 'select') loadExistingThread(action.id)
    else if (action?.kind === 'new') startNew()
  }

  function updateForm(next: FormState): void {
    setForm(next)
    setNotice(null)
  }

  function changeType(type: PlotThreadType): void {
    if (form === null || baseline === null) return
    if (!creating) return
    updateForm({ ...form, type, status: defaultPlotThreadStatus(type) })
  }

  function toggleChapter(chapterId: string): void {
    if (form === null) return
    updateForm({
      ...form,
      chapterIds: form.chapterIds.includes(chapterId)
        ? form.chapterIds.filter((id) => id !== chapterId)
        : [...form.chapterIds, chapterId],
    })
  }

  async function save(): Promise<void> {
    if (form === null || baseline === null || saving) return
    const name = form.name.trim()
    const length = codePointLength(name)
    if (length === 0) {
      setFormError('请输入名称')
      return
    }
    if (length > 100) {
      setFormError('名称不能超过 100 个字符')
      return
    }
    setSaving(true)
    setFormError(null)
    try {
      const response =
        creating || selectedId === null
          ? await window.stardraft.plotThreads.create({
              workId: tree.work.id,
              name,
              type: form.type,
              status: form.status,
              notes: form.notes,
              chapterIds: form.chapterIds,
            })
          : await window.stardraft.plotThreads.update({
              threadId: selectedId,
              name,
              status: form.status,
              notes: form.notes,
              chapterIds: form.chapterIds,
            })
      if (!response.ok) {
        setFormError(response.error.message)
        return
      }
      applyDetail(response.data)
      setNotice('已保存')
      await onThreadsChanged()
    } catch {
      setFormError('保存失败，请重试。')
    } finally {
      setSaving(false)
    }
  }

  async function confirmDelete(): Promise<void> {
    if (deleteTargetId === null || deleting) return
    setDeleting(true)
    try {
      const response = await window.stardraft.plotThreads.delete(deleteTargetId)
      if (!response.ok) {
        setFormError(response.error.message)
        return
      }
      setDeleteTargetId(null)
      if (selectedId === deleteTargetId) {
        setSelectedId(null)
        setCreating(false)
        setForm(null)
        setBaseline(null)
      }
      setNotice('条目已删除')
      await onThreadsChanged()
    } catch {
      setFormError('删除失败，请重试。')
    } finally {
      setDeleting(false)
    }
  }

  const filteredThreads = threads.filter((thread) => {
    if (typeFilter !== 'all' && thread.type !== typeFilter) return false
    if (statusFilter !== 'all' && thread.status !== statusFilter) return false
    return true
  })
  const statusOptions: Array<{ value: PlotThreadStatus; label: string }> =
    typeFilter === 'all'
      ? [
          ...PLOT_THREAD_STATUS_OPTIONS.plot_thread,
          ...PLOT_THREAD_STATUS_OPTIONS.foreshadowing.map((item) => ({
            value: item.value,
            label: `${PLOT_THREAD_TYPE_LABELS.foreshadowing}：${item.label}`,
          })),
        ]
      : PLOT_THREAD_STATUS_OPTIONS[typeFilter]
  const availableStatuses = form === null ? [] : PLOT_THREAD_STATUS_OPTIONS[form.type]
  const visibleChapters = chapters.filter((chapter) =>
    chapter.title.toLowerCase().includes(chapterSearch.trim().toLowerCase()),
  )
  const chapterGroups = [...tree.volumes]
    .reverse()
    .map((volume) => ({
      id: volume.id,
      title: volume.title,
      chapters: visibleChapters.filter((chapter) => chapter.volumeId === volume.id),
    }))
    .filter((group) => group.chapters.length > 0)
  const deleteTarget = deleteTargetId === null ? undefined : threads.find((thread) => thread.id === deleteTargetId)

  return (
    <div className="threads-view">
      <div className="threads-view-header">
        <div>
          <h1>情节线与伏笔</h1>
          <p>把贯穿全书的情节线与伏笔，与相关章节关联起来。</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={requestNew}>
          <Plus size={15} strokeWidth={1.7} /> 新建条目
        </button>
      </div>

      <div className="threads-filter-bar" aria-label="筛选情节线与伏笔">
        <div className="segmented-control">
          {(['all', 'plot_thread', 'foreshadowing'] as const).map((value) => (
            <button
              key={value}
              type="button"
              className={`segmented-button${typeFilter === value ? ' segmented-button-active' : ''}`}
              aria-pressed={typeFilter === value}
              onClick={() => {
                setTypeFilter(value)
                setStatusFilter('all')
              }}
            >
              {value === 'all' ? '全部' : PLOT_THREAD_TYPE_LABELS[value]}
            </button>
          ))}
        </div>
        <label className="threads-status-filter">
          <span>状态</span>
          <select
            aria-label="按状态筛选条目"
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}
          >
            <option value="all">全部状态</option>
            {statusOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <span className="threads-count">共 {filteredThreads.length} 条</span>
      </div>

      <div className="threads-panes">
        <aside className="threads-list-pane" aria-label="情节线与伏笔列表">
          {filteredThreads.length === 0 ? (
            <p className="threads-list-empty">还没有符合条件的条目。</p>
          ) : (
            <div className="threads-list">
              {filteredThreads.map((thread) => (
                <button
                  key={thread.id}
                  type="button"
                  className={`threads-list-item${selectedId === thread.id ? ' threads-list-item-active' : ''}`}
                  aria-pressed={selectedId === thread.id}
                  onClick={() => selectThread(thread.id)}
                >
                  <span className="threads-list-top">
                    <span className="threads-type-label">{PLOT_THREAD_TYPE_LABELS[thread.type]}</span>
                    <span className={`threads-status-badge threads-status-${thread.status}`}>
                      {PLOT_THREAD_STATUS_LABELS[thread.status]}
                    </span>
                  </span>
                  <span className="threads-list-name">{thread.name}</span>
                  <span className="threads-list-meta">
                    {thread.chapterCount} 个关联章节
                  </span>
                </button>
              ))}
            </div>
          )}
        </aside>

        <section className="threads-form-pane" aria-label="条目详情">
          {form === null ? (
            <div className="threads-empty">
              <h2>选择左侧条目，或新建一条</h2>
              <p>情节线适合长期主线；伏笔适合埋设与回收。每条只属于当前作品。</p>
            </div>
          ) : (
            <div className="threads-form">
              <div className="threads-form-heading">
                <div>
                  <h2>{creating || selectedId === null ? '新建条目' : '编辑条目'}</h2>
                  {!creating && selectedId !== null ? (
                    <p className="threads-type-fixed">{PLOT_THREAD_TYPE_LABELS[form.type]} · 类型创建后不可修改</p>
                  ) : (
                    <p className="threads-type-fixed">保存后类型不可修改</p>
                  )}
                </div>
                {!creating && selectedId !== null ? (
                  <button
                    type="button"
                    className="btn btn-ghost btn-small btn-text-danger threads-delete-button"
                    onClick={() => setDeleteTargetId(selectedId)}
                  >
                    删除条目
                  </button>
                ) : null}
              </div>

              {formError !== null ? (
                <div className="inline-error threads-form-error" role="alert">
                  <span>{formError}</span>
                  <button type="button" className="inline-dismiss" aria-label="关闭错误提示" onClick={() => setFormError(null)}>
                    <X size={14} strokeWidth={1.5} />
                  </button>
                </div>
              ) : null}
              {notice !== null ? <p className="threads-saved-notice" role="status">{notice}</p> : null}

              <fieldset className="threads-form-field" disabled={saving}>
                <legend>类型</legend>
                <div className="threads-radio-row">
                  {(['plot_thread', 'foreshadowing'] as const).map((type) => (
                    <label key={type} className="threads-radio">
                      <input
                        type="radio"
                        name="plot-thread-type"
                        value={type}
                        checked={form.type === type}
                        disabled={!creating && selectedId !== null}
                        onChange={() => changeType(type)}
                      />
                      <span>{PLOT_THREAD_TYPE_LABELS[type]}</span>
                    </label>
                  ))}
                </div>
              </fieldset>

              <div className="threads-form-grid">
                <label className="threads-form-field threads-form-name">
                  <span>名称</span>
                  <input
                    aria-label="条目名称"
                    type="text"
                    maxLength={100}
                    placeholder="例如：失落王冠的真相"
                    value={form.name}
                    onChange={(event) => {
                      if (form !== null) updateForm({ ...form, name: event.target.value })
                    }}
                  />
                </label>
                <label className="threads-form-field threads-form-status">
                  <span>状态</span>
                  <select
                    aria-label="条目状态"
                    value={form.status}
                    onChange={(event) => {
                      if (form !== null) updateForm({ ...form, status: event.target.value as PlotThreadStatus })
                    }}
                  >
                    {availableStatuses.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="threads-form-field">
                <div className="threads-field-label-row">
                  <span>关联章节</span>
                  <button
                    type="button"
                    className="btn btn-ghost btn-small"
                    aria-expanded={pickerOpen}
                    onClick={() => setPickerOpen((value) => !value)}
                  >
                    <Plus size={14} strokeWidth={1.6} /> 关联章节
                  </button>
                </div>
                <div className="threads-chapter-chips">
                  {form.chapterIds.length === 0 ? (
                    <span className="threads-no-chapters">尚未关联章节</span>
                  ) : (
                    form.chapterIds.map((chapterId) => {
                      const chapter = chapterById.get(chapterId)
                      return (
                        <span key={chapterId} className="thread-chip">
                          {chapter?.title ?? '未知章节'}
                          {chapter !== undefined ? (
                            <button
                              type="button"
                              className="thread-chip-remove"
                              aria-label={`移除关联章节：${chapter.title}`}
                              onClick={() => toggleChapter(chapterId)}
                            >
                              <X size={12} strokeWidth={1.6} />
                            </button>
                          ) : null}
                        </span>
                      )
                    })
                  )}
                </div>
                {pickerOpen ? (
                  <div className="chapter-link-picker" role="dialog" aria-label="选择关联章节">
                    <div className="chapter-link-search">
                      <Search size={15} strokeWidth={1.5} aria-hidden="true" />
                      <input
                        aria-label="搜索可关联章节"
                        value={chapterSearch}
                        placeholder="按章节标题筛选"
                        onChange={(event) => setChapterSearch(event.target.value)}
                      />
                    </div>
                    <div className="chapter-link-options">
                      {chapterGroups.length === 0 ? <p className="threads-list-empty">没有可关联的章节。</p> : null}
                      {chapterGroups.map((group) => (
                        <div key={group.id} className="chapter-link-group">
                          <h3>{group.title}</h3>
                          {group.chapters.map((chapter) => (
                            <label key={chapter.id} className="chapter-link-option">
                              <input
                                type="checkbox"
                                checked={form.chapterIds.includes(chapter.id)}
                                onChange={() => toggleChapter(chapter.id)}
                              />
                              <span>{chapter.title}</span>
                            </label>
                          ))}
                        </div>
                      ))}
                    </div>
                    <button type="button" className="btn btn-secondary btn-small" onClick={() => setPickerOpen(false)}>
                      完成
                    </button>
                  </div>
                ) : null}
              </div>

              <div className="threads-form-field">
                <div className="threads-field-label-row">
                  <span>备注（可选）</span>
                  <MarkdownPreviewButton source={form?.notes ?? ''} title="备注" />
                </div>
                <textarea
                  aria-label="条目备注"
                  rows={5}
                  placeholder="记录设定、推进节奏或回收计划……支持 Markdown"
                  value={form.notes}
                  onChange={(event) => {
                    if (form !== null) updateForm({ ...form, notes: event.target.value })
                  }}
                />
              </div>

              <div className="threads-form-actions">
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={saving || !dirty}
                  onClick={() => void save()}
                >
                  {saving ? '保存中…' : '保存条目'}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={saving}
                  onClick={() => {
                    if (creating || selectedId === null) startNew()
                    else loadExistingThread(selectedId)
                  }}
                >
                  取消
                </button>
                {dirty ? <span className="threads-unsaved-hint">有未保存修改</span> : null}
              </div>
            </div>
          )}
        </section>
      </div>

      <ConfirmDialog
        open={pendingAction !== null}
        title="放弃未保存的修改？"
        confirmLabel="放弃修改"
        tone="danger"
        onConfirm={applyPending}
        onCancel={() => setPendingAction(null)}
      >
        <p>当前表单的修改尚未保存。放弃后不会写入，且无法恢复。</p>
      </ConfirmDialog>

      <ConfirmDialog
        open={deleteTargetId !== null}
        title="删除这个条目？"
        confirmLabel="删除条目"
        busy={deleting}
        onConfirm={() => void confirmDelete()}
        onCancel={() => {
          if (!deleting) setDeleteTargetId(null)
        }}
      >
        <p>将删除「{deleteTarget?.name ?? ''}」以及它与 {deleteTarget?.chapterCount ?? 0} 个章节的关联。</p>
        <p>章节正文与大纲不受影响；此操作无法撤销。</p>
      </ConfirmDialog>
    </div>
  )
})
