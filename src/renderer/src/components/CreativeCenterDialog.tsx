import { useCallback, useEffect, useRef, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import {
  BarChart3,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Library,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import type {
  Material,
  MaterialListResult,
  MaterialInput,
  MaterialSummary,
  WritingStatsDay,
  WritingStatsView,
} from '@shared/types'
import { formatNumber, formatSignedNumber } from '../lib/format'
import { generateNames, type GeneratedName } from '@core/name-generator'
import { ConfirmDialog } from './ConfirmDialog'
import { MarkdownSplitPane, MarkdownSplitToggle } from './MarkdownFieldPreview'
import { WritingTimePanel } from './WritingTimePanel'

export type CreativeCenterTab = 'materials' | 'names' | 'stats'

interface CreativeCenterDialogProps {
  open: boolean
  initialTab?: CreativeCenterTab
  onClose: () => void
  /** Present only when opened from the writing view with an active chapter. */
  insertionEnabled?: boolean
  insertionLabel?: string
  onInsertMaterial?: (body: string) => { ok: true } | { ok: false; error: string }
  onDirtyChange?: (dirty: boolean) => void
}

const EMPTY_DRAFT: MaterialInput = { title: '', body: '', tags: [], source: '' }

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : '操作失败，请重试。'
}

export function CreativeCenterDialog({
  open,
  initialTab = 'materials',
  onClose,
  insertionEnabled = false,
  insertionLabel = '',
  onInsertMaterial,
  onDirtyChange,
}: CreativeCenterDialogProps) {
  const [tab, setTab] = useState<CreativeCenterTab>(initialTab)
  const pendingDiscard = useRef<(() => void) | null>(null)
  const [discardOpen, setDiscardOpen] = useState(false)
  const dirtyRef = useRef(false)
  const discardRef = useRef(onClose)
  discardRef.current = onClose
  const updateMaterialDirty = useCallback(
    (dirty: boolean): void => {
      dirtyRef.current = dirty
      onDirtyChange?.(dirty)
    },
    [onDirtyChange],
  )

  useEffect(() => {
    if (!open) return
    setTab(initialTab)
  }, [open, initialTab])

  function guarded(action: () => void): void {
    if (!dirtyRef.current) {
      action()
      return
    }
    pendingDiscard.current = action
    setDiscardOpen(true)
  }

  function requestClose(): void {
    guarded(onClose)
  }

  function switchTab(next: CreativeCenterTab): void {
    if (next === tab) return
    guarded(() => setTab(next))
  }

  return (
    <>
      <Dialog.Root
        open={open}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) requestClose()
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="dialog-overlay" />
          <Dialog.Content
            className="dialog-content creative-center-dialog"
            aria-label="创作中心"
            onInteractOutside={(event) => event.preventDefault()}
          >
            <div className="creative-center-head">
              <div>
                <Dialog.Title className="sr-only">创作中心</Dialog.Title>
                <Dialog.Description className="sr-only">
                  素材库、起名器与写作统计；全部离线保存在本机。
                </Dialog.Description>
                <div className="creative-center-tabs" role="tablist" aria-label="创作中心标签">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={tab === 'materials'}
                    className={`creative-center-tab${tab === 'materials' ? ' is-active' : ''}`}
                    onClick={() => switchTab('materials')}
                  >
                    <Library size={16} strokeWidth={1.6} /> 素材库
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={tab === 'names'}
                    className={`creative-center-tab${tab === 'names' ? ' is-active' : ''}`}
                    onClick={() => switchTab('names')}
                  >
                    <Sparkles size={16} strokeWidth={1.6} /> 起名器
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={tab === 'stats'}
                    className={`creative-center-tab${tab === 'stats' ? ' is-active' : ''}`}
                    onClick={() => switchTab('stats')}
                  >
                    <BarChart3 size={16} strokeWidth={1.6} /> 写作统计
                  </button>
                </div>
              </div>
              <Dialog.Close asChild>
                <button type="button" className="icon-button" aria-label="关闭创作中心">
                  <X size={18} strokeWidth={1.6} />
                </button>
              </Dialog.Close>
            </div>
            <div className="creative-center-body">
              {tab === 'materials' ? (
                <MaterialLibraryPanel
                  onDirty={updateMaterialDirty}
                  insertionEnabled={insertionEnabled}
                  insertionLabel={insertionLabel}
                  onInsertMaterial={(body) => {
                    if (onInsertMaterial === undefined) {
                      return { ok: false, error: '在写作视图打开章节后可插入正文。' }
                    }
                    return onInsertMaterial(body)
                  }}
                  onInserted={onClose}
                  guarded={guarded}
                />
              ) : null}
              {tab === 'names' ? <NameGeneratorPanel /> : null}
              {tab === 'stats' ? <StatsTabPanels /> : null}
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      <ConfirmDialog
        open={discardOpen}
        title="放弃未保存的素材修改？"
        confirmLabel="放弃修改"
        tone="danger"
        onCancel={() => {
          setDiscardOpen(false)
          pendingDiscard.current = null
        }}
        onConfirm={() => {
          setDiscardOpen(false)
          updateMaterialDirty(false)
          const action = pendingDiscard.current
          pendingDiscard.current = null
          action?.()
        }}
      >
        <p>你正在编辑的素材尚未保存。放弃后，这次修改将丢失。</p>
      </ConfirmDialog>
    </>
  )
}

interface MaterialLibraryPanelProps {
  onDirty: (dirty: boolean) => void
  insertionEnabled: boolean
  insertionLabel: string
  onInsertMaterial: (body: string) => { ok: true } | { ok: false; error: string }
  onInserted: () => void
  guarded: (action: () => void) => void
}

function MaterialLibraryPanel({
  onDirty,
  insertionEnabled,
  insertionLabel,
  onInsertMaterial,
  onInserted,
  guarded,
}: MaterialLibraryPanelProps) {
  const [query, setQuery] = useState('')
  const [tagFilter, setTagFilter] = useState('')
  const [data, setData] = useState<MaterialListResult>({ items: [], total: 0, tags: [] })
  const [listLoading, setListLoading] = useState(true)
  const [listError, setListError] = useState<string | null>(null)
  const [refreshToken, setRefreshToken] = useState(0)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [detail, setDetail] = useState<Material | null>(null)
  const [isNew, setIsNew] = useState(false)
  const [draft, setDraft] = useState<MaterialInput>(EMPTY_DRAFT)
  const [tagInput, setTagInput] = useState('')
  const [dirty, setDirty] = useState(false)
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailError, setDetailError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const requestToken = useRef(0)
  const [bodyPreviewOpen, setBodyPreviewOpen] = useState(false)
  const detailToken = useRef(0)

  useEffect(() => {
    const token = ++requestToken.current
    setListLoading(true)
    setListError(null)
    const timer = window.setTimeout(() => {
      void window.stardraft.materials
        .list({ query: query.trim(), tag: tagFilter === '' ? null : tagFilter })
        .then((result) => {
          if (token !== requestToken.current) return
          if (!result.ok) {
            setListError(result.error.message)
          } else {
            setData(result.data)
          }
          setListLoading(false)
        })
        .catch(() => {
          if (token !== requestToken.current) return
          setListError('素材库加载失败，请重试。')
          setListLoading(false)
        })
    }, query.trim() === '' && tagFilter === '' ? 0 : 150)
    return () => window.clearTimeout(timer)
  }, [query, tagFilter, refreshToken])

  useEffect(() => () => onDirty(false), [onDirty])

  function markDraft(next: MaterialInput): void {
    setDraft(next)
    setDirty(true)
    onDirty(true)
    setFieldErrors({})
    setFormError(null)
  }

  function clearDirty(): void {
    setDirty(false)
    onDirty(false)
  }

  async function openMaterial(id: string): Promise<void> {
    const token = ++detailToken.current
    setSelectedId(id)
    setIsNew(false)
    setDetail(null)
    setDetailLoading(true)
    setDetailError(null)
    setFieldErrors({})
    setFormError(null)
    setNotice(null)
    setTagInput('')
    try {
      const result = await window.stardraft.materials.get(id)
      if (token !== detailToken.current) return
      if (!result.ok) {
        setDetailError(result.error.message)
      } else {
        setDetail(result.data)
        setDraft({
          title: result.data.title,
          body: result.data.body,
          tags: [...result.data.tags],
          source: result.data.source,
        })
        clearDirty()
      }
    } catch {
      if (token === detailToken.current) setDetailError('素材加载失败，请重试。')
    } finally {
      if (token === detailToken.current) setDetailLoading(false)
    }
  }

  function selectMaterial(id: string): void {
    if (id === selectedId && !isNew) return
    guarded(() => {
      clearDirty()
      void openMaterial(id)
    })
  }

  function newMaterial(): void {
    guarded(() => {
      clearDirty()
      detailToken.current += 1
      setSelectedId(null)
      setDetail(null)
      setIsNew(true)
      setDraft({ ...EMPTY_DRAFT, tags: [] })
      setTagInput('')
      setFieldErrors({})
      setFormError(null)
      setDetailError(null)
      setNotice(null)
    })
  }

  function addTag(): void {
    const value = tagInput.trim()
    if (value === '') return
    if (Array.from(value).length > 20) {
      setFieldErrors((previous) => ({ ...previous, tags: '标签不能超过 20 个字符' }))
      return
    }
    if (draft.tags.includes(value)) {
      setTagInput('')
      setNotice('该标签已存在')
      return
    }
    if (draft.tags.length >= 10) {
      setFieldErrors((previous) => ({ ...previous, tags: '最多添加 10 个标签' }))
      return
    }
    markDraft({ ...draft, tags: [...draft.tags, value] })
    setTagInput('')
  }

  async function saveMaterial(): Promise<void> {
    if (busy) return
    setBusy(true)
    setFormError(null)
    setNotice(null)
    try {
      const result =
        isNew || detail === null
          ? await window.stardraft.materials.create(draft)
          : await window.stardraft.materials.update(detail.id, draft)
      if (!result.ok) {
        setFieldErrors(result.error.fieldErrors ?? {})
        setFormError(result.error.message)
        return
      }
      const saved = result.data
      setDetail(saved)
      setSelectedId(saved.id)
      setIsNew(false)
      setDraft({ title: saved.title, body: saved.body, tags: [...saved.tags], source: saved.source })
      clearDirty()
      setNotice('素材已保存')
      setRefreshToken((value) => value + 1)
    } catch {
      setFormError('素材保存失败，请重试。')
    } finally {
      setBusy(false)
    }
  }

  async function deleteMaterial(): Promise<void> {
    if (detail === null || busy) return
    setBusy(true)
    try {
      const result = await window.stardraft.materials.delete(detail.id)
      if (!result.ok) {
        setFormError(result.error.message)
        setDeleteOpen(false)
        return
      }
      setDeleteOpen(false)
      clearDirty()
      setSelectedId(null)
      setDetail(null)
      setIsNew(false)
      setDraft({ ...EMPTY_DRAFT, tags: [] })
      setNotice('素材已删除')
      setRefreshToken((value) => value + 1)
    } catch {
      setFormError('删除素材失败，请重试。')
      setDeleteOpen(false)
    } finally {
      setBusy(false)
    }
  }

  function tryInsert(): void {
    if (!insertionEnabled || isNew || dirty || detail === null) return
    const result = onInsertMaterial(detail.body)
    if (!result.ok) {
      setFormError(result.error)
      return
    }
    clearDirty()
    onInserted()
    window.setTimeout(() => {
      window.dispatchEvent(new CustomEvent('stardraft:material-inserted', { detail: detail.title }))
    }, 0)
  }

  const showEditor = isNew || detail !== null || detailLoading || detailError !== null
  const canInsert = insertionEnabled && !isNew && detail !== null && !dirty && !busy
  const insertHint =
    insertionEnabled && insertionLabel !== ''
      ? `将插入当前章节《${insertionLabel}》的光标处`
      : '在写作视图打开章节后可插入正文'

  return (
    <div className="material-panel">
      <div className="material-list-pane">
        <div className="material-list-top">
          <input
            className="input material-search"
            aria-label="搜索素材"
            placeholder="搜索标题、正文、来源或标签"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <div className="material-list-controls">
            <select
              className="select material-tag-filter"
              aria-label="按标签筛选"
              value={tagFilter}
              onChange={(event) => setTagFilter(event.target.value)}
            >
              <option value="">全部标签</option>
              {data.tags.map((tag) => (
                <option key={tag} value={tag}>{tag}</option>
              ))}
            </select>
            <button type="button" className="btn btn-secondary btn-small" onClick={newMaterial}>
              <Plus size={14} /> 新建素材
            </button>
          </div>
          <p className="material-count">共 {formatNumber(data.total)} 条素材</p>
        </div>
        <div className="material-list-scroll">
          {listLoading ? <p className="panel-state">正在加载素材…</p> : null}
          {listError !== null ? (
            <div className="inline-error panel-state" role="alert">
              <span>素材库加载失败：{listError}</span>
              <button type="button" className="btn btn-ghost btn-small" onClick={() => setRefreshToken((v) => v + 1)}>重试</button>
            </div>
          ) : null}
          {!listLoading && listError === null && data.items.length === 0 ? (
            <div className="material-list-empty">
              <p>{query.trim() !== '' || tagFilter !== '' ? '没有符合条件的素材' : '还没有素材'}</p>
              {query.trim() !== '' || tagFilter !== '' ? (
                <button type="button" className="btn btn-secondary btn-small" onClick={() => { setQuery(''); setTagFilter('') }}>清除筛选</button>
              ) : <p className="field-help">记下第一条灵感、描写或金句，写作时可直接插入。</p>}
            </div>
          ) : null}
          {data.items.map((item: MaterialSummary) => (
            <button
              key={item.id}
              type="button"
              className={`material-list-item${selectedId === item.id && !isNew ? ' is-selected' : ''}`}
              aria-pressed={selectedId === item.id && !isNew}
              onClick={() => selectMaterial(item.id)}
            >
              <strong>{item.title}</strong>
              <span className="material-excerpt">{item.excerpt}</span>
              {item.tags.length > 0 ? (
                <span className="material-item-tags">
                  {item.tags.slice(0, 3).map((tag) => <span key={tag} className="chip">#{tag}</span>)}
                  {item.tags.length > 3 ? <span className="tag-more">+{item.tags.length - 3}</span> : null}
                </span>
              ) : null}
            </button>
          ))}
        </div>
      </div>
      <div className="material-detail-pane">
        {!showEditor ? (
          <div className="panel-empty">
            <Library size={30} strokeWidth={1.25} />
            <p>{data.total === 0 && !listLoading ? '素材库还是空的' : '选择左侧素材，或新建一条'}</p>
            <p className="panel-subtle">素材只在点击插入时进入正文</p>
            {data.total === 0 && !listLoading ? <button type="button" className="btn btn-primary" onClick={newMaterial}>新建素材</button> : null}
          </div>
        ) : null}
        {detailLoading ? <p className="panel-state">正在加载素材…</p> : null}
        {detailError !== null ? (
          <div className="inline-error" role="alert">素材加载失败：{detailError}</div>
        ) : null}
        {showEditor && !detailLoading && detailError === null ? (
          <div className="material-form">
            <div className="material-form-head">
              <h2>{isNew ? '新建素材' : '编辑素材'}</h2>
              {!isNew && detail !== null ? (
                <button type="button" className="btn btn-ghost btn-small btn-text-danger" aria-label="删除素材" onClick={() => setDeleteOpen(true)}>
                  <Trash2 size={14} /> 删除素材
                </button>
              ) : null}
            </div>
            {notice !== null ? <p className="inline-notice" role="status">{notice}</p> : null}
            {formError !== null ? <p className="inline-error" role="alert">{formError}</p> : null}
            <div className="form-field">
              <label className="field-label" htmlFor="material-title">标题</label>
              <input id="material-title" className="input" value={draft.title} onChange={(event) => markDraft({ ...draft, title: event.target.value })} />
              {fieldErrors.title ? <p className="field-error" role="alert">{fieldErrors.title}</p> : null}
            </div>
            <div className="form-field">
              <div className="field-label-row">
                <label className="field-label" htmlFor="material-body">正文</label>
                <MarkdownSplitToggle open={bodyPreviewOpen} onToggle={() => setBodyPreviewOpen((open) => !open)} />
              </div>
              <div className="md-split">
                <textarea id="material-body" className="textarea material-body-input" rows={8} value={draft.body} onChange={(event) => markDraft({ ...draft, body: event.target.value })} />
                <MarkdownSplitPane open={bodyPreviewOpen} source={draft.body} label="素材正文预览" />
              </div>
              {fieldErrors.body ? <p className="field-error" role="alert">{fieldErrors.body}</p> : null}
            </div>
            <div className="form-field">
              <label className="field-label" htmlFor="material-tags">标签</label>
              <div className="chip-input material-tags-input">
                {draft.tags.map((tag) => (
                  <span key={tag} className="chip">
                    {tag}
                    <button type="button" aria-label={`移除标签：${tag}`} onClick={() => markDraft({ ...draft, tags: draft.tags.filter((value) => value !== tag) })}>×</button>
                  </span>
                ))}
                <input
                  id="material-tags"
                  aria-label="素材标签"
                  placeholder="输入标签后按 Enter"
                  value={tagInput}
                  onChange={(event) => setTagInput(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.nativeEvent.isComposing) return
                    if (event.key === 'Enter') {
                      event.preventDefault()
                      addTag()
                    }
                  }}
                  onBlur={addTag}
                />
              </div>
              {fieldErrors.tags ? <p className="field-error" role="alert">{fieldErrors.tags}</p> : null}
            </div>
            <div className="form-field">
              <label className="field-label" htmlFor="material-source">来源</label>
              <input id="material-source" className="input" placeholder="可选：灵感、摘录出处…" value={draft.source} onChange={(event) => markDraft({ ...draft, source: event.target.value })} />
              {fieldErrors.source ? <p className="field-error" role="alert">{fieldErrors.source}</p> : null}
            </div>
            <div className="material-form-footer">
              <div className="material-save-actions">
                <button type="button" className="btn btn-secondary" disabled={busy || !dirty && !isNew} onClick={() => { if (detail !== null && !isNew) { setDraft({ title: detail.title, body: detail.body, tags: [...detail.tags], source: detail.source }); clearDirty(); setFieldErrors({}); setFormError(null) } }}>取消</button>
                <button type="button" className="btn btn-primary" disabled={busy || !dirty && !isNew} onClick={() => void saveMaterial()}>{busy ? '正在保存…' : '保存素材'}</button>
              </div>
              <div className="material-insert-row">
                <span className="field-help">{dirty && insertionEnabled ? '请先保存素材，再插入当前章节' : insertHint}</span>
                <button type="button" className="btn btn-secondary" disabled={!canInsert || busy} onClick={tryInsert}>插入当前章节</button>
              </div>
            </div>
          </div>
        ) : null}
      </div>
      <ConfirmDialog
        open={deleteOpen}
        title="删除素材？"
        confirmLabel="删除素材"
        tone="danger"
        busy={busy}
        onCancel={() => setDeleteOpen(false)}
        onConfirm={() => void deleteMaterial()}
      >
        <p>《{detail?.title ?? ''}》将从素材库中删除。已经插入正文的文字不会受影响。</p>
      </ConfirmDialog>
    </div>
  )
}

function NameGeneratorPanel() {
  const [gender, setGender] = useState<'any' | 'male' | 'female'>('any')
  const [style, setStyle] = useState<'any' | 'ancient' | 'modern'>('any')
  const [results, setResults] = useState<GeneratedName[] | null>(null)
  const [caption, setCaption] = useState('')
  const [copied, setCopied] = useState<string | null>(null)
  const [collected, setCollected] = useState<Set<string>>(new Set())
  const [busyName, setBusyName] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const timeout = useRef<number | null>(null)
  useEffect(() => () => { if (timeout.current !== null) window.clearTimeout(timeout.current) }, [])

  const genderLabel = gender === 'any' ? '不限' : gender === 'male' ? '男' : '女'
  const styleLabel = style === 'any' ? '不限' : style === 'ancient' ? '古风' : '现代'
  function announce(value: string): void {
    setNotice(value)
    if (timeout.current !== null) window.clearTimeout(timeout.current)
    timeout.current = window.setTimeout(() => setNotice(null), 2500)
  }
  function generate(): void {
    setError(null)
    try {
      const generated = generateNames({ gender, style, count: 10 })
      setResults(generated)
      setCollected(new Set())
      setCaption(`性别 ${genderLabel} · 风格 ${styleLabel}`)
      announce('已生成 10 个名字')
    } catch (caught) {
      setError(`暂时无法生成名字：${messageOf(caught)}`)
    }
  }
  async function copyText(text: string, label: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(label)
      announce(label === '__all' ? '已复制本批 10 个名字' : `已复制姓名：${text}`)
      if (timeout.current !== null) window.clearTimeout(timeout.current)
      timeout.current = window.setTimeout(() => setCopied(null), 1500)
    } catch {
      setError('复制失败，请重试。')
    }
  }
  async function collect(name: GeneratedName): Promise<void> {
    if (busyName !== null || collected.has(name.name)) return
    setBusyName(name.name)
    setError(null)
    try {
      const result = await window.stardraft.materials.create({ title: name.name, body: name.name, tags: ['起名'], source: '起名器' })
      if (!result.ok) setError(result.error.message)
      else {
        setCollected((previous) => new Set(previous).add(name.name))
        announce(`已将 ${name.name} 收藏到素材库`)
      }
    } catch {
      setError('收藏失败，请重试。')
    } finally {
      setBusyName(null)
    }
  }
  return (
    <div className="name-panel">
      <div className="name-panel-intro">
        <h2>起名器</h2>
        <p>从内置中文姓氏与名字库离线生成，不会自动写入正文或设定。</p>
      </div>
      <div className="name-controls">
        <fieldset className="name-control-group">
          <legend>性别</legend>
          {([['any', '不限'], ['male', '男'], ['female', '女']] as const).map(([value, label]) => (
            <label key={value}><input type="radio" name="name-gender" checked={gender === value} onChange={() => setGender(value)} />{label}</label>
          ))}
        </fieldset>
        <fieldset className="name-control-group">
          <legend>风格</legend>
          {([['any', '不限'], ['ancient', '古风'], ['modern', '现代']] as const).map(([value, label]) => (
            <label key={value}><input type="radio" name="name-style" checked={style === value} onChange={() => setStyle(value)} />{label}</label>
          ))}
        </fieldset>
        <button type="button" className="btn btn-primary name-generate-button" onClick={generate}><Sparkles size={15} /> 生成 10 个名字</button>
      </div>
      {error !== null ? <p className="inline-error" role="alert">{error}</p> : null}
      {notice !== null ? <p className="inline-notice" role="status">{notice}</p> : null}
      {results === null ? (
        <div className="panel-empty name-empty"><Sparkles size={30} strokeWidth={1.25} /><p>选好性别与风格，点击「生成 10 个名字」</p></div>
      ) : (
        <>
          <div className="name-results-head">
            <div><h3>本次结果</h3><span className="field-help">本批条件：{caption}</span></div>
            <button type="button" className="btn btn-secondary btn-small" onClick={() => void copyText(results.map((item) => item.name).join('\n'), '__all')}>复制全部</button>
          </div>
          <div className="name-results-grid">
            {results.map((item) => {
              const isCollected = collected.has(item.name)
              return (
                <div key={item.name} className="name-result-card">
                  <span className="name-result-text">{item.name}</span>
                  <div className="name-result-actions">
                    <button type="button" className="btn btn-ghost btn-small" aria-label={`复制姓名：${item.name}`} onClick={() => void copyText(item.name, item.name)}>{copied === item.name ? <Check size={14} /> : <Copy size={14} />} {copied === item.name ? '已复制' : '复制'}</button>
                    <button type="button" className="btn btn-ghost btn-small" aria-label={`收藏姓名：${item.name}`} disabled={isCollected || busyName !== null} onClick={() => void collect(item)}>{isCollected ? <Check size={14} /> : <Plus size={14} />} {isCollected ? '已收藏' : '收藏'}</button>
                  </div>
                </div>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}

const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日']

function partsOfDay(day: string): { year: number; month: number; date: number } {
  const [year, month, date] = day.split('-').map(Number)
  return { year: year ?? 0, month: month ?? 1, date: date ?? 1 }
}
function dayKey(year: number, month: number, date: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(date).padStart(2, '0')}`
}
function daysInMonthOf(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}
function weekdayIndex(day: string): number {
  const { year, month, date } = partsOfDay(day)
  return (new Date(Date.UTC(year, month - 1, date)).getUTCDay() + 6) % 7
}
function fmtAvg(value: number): string {
  const rounded = Math.round(value * 10) / 10
  const text = Number.isInteger(rounded) ? formatNumber(rounded) : formatNumber(rounded).replace(/\.0$/u, '')
  return rounded > 0 ? `+${text}` : text
}
function monthText(day: string): string {
  const { year, month } = partsOfDay(day)
  return `${year}年${month}月`
}
function dateLabel(day: string): string {
  const { year, month, date } = partsOfDay(day)
  const week = ['日', '一', '二', '三', '四', '五', '六'][new Date(Date.UTC(year, month - 1, date)).getUTCDay()]
  return `${month}月${date}日 · 周${week}`
}
function goalText(day: WritingStatsDay): string {
  if (day.goalStatus === 'unrecorded') return '未记录目标（v0.5 升级前）'
  if (day.goalStatus === 'unset' || day.goal === null) return '未设置目标'
  return `${formatNumber(day.goal)} 字 · ${day.achieved ? '已达标 ✓' : day.isFuture ? '尚未到当天' : '未达标'}`
}

type StatsMetric = 'words' | 'time'

/** 写作统计页签内两套口径：字数（v1.1 起）与写作时长（v1.6），不混算。 */
function StatsTabPanels() {
  const [metric, setMetric] = useState<StatsMetric>('words')
  return (
    <div className="stats-tab">
      <div className="segmented-control" role="tablist" aria-label="统计口径">
        <button
          type="button"
          role="tab"
          aria-selected={metric === 'words'}
          className={`segmented-button${metric === 'words' ? ' segmented-button-active' : ''}`}
          onClick={() => setMetric('words')}
        >
          字数
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={metric === 'time'}
          className={`segmented-button${metric === 'time' ? ' segmented-button-active' : ''}`}
          onClick={() => setMetric('time')}
        >
          写作时长
        </button>
      </div>
      {metric === 'words' ? <WritingStatsPanel /> : <WritingTimePanel />}
    </div>
  )
}

function WritingStatsPanel() {
  const [anchorDay, setAnchorDay] = useState<string | null>(null)
  const [view, setView] = useState<WritingStatsView | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [refreshToken, setRefreshToken] = useState(0)
  const token = useRef(0)

  useEffect(() => {
    const current = ++token.current
    setLoading(true)
    setError(null)
    void window.stardraft.stats
      .getWritingStats(anchorDay)
      .then((result) => {
        if (current !== token.current) return
        if (!result.ok) setError(result.error.message)
        else setView(result.data)
        setLoading(false)
      })
      .catch(() => {
        if (current !== token.current) return
        setError('写作统计加载失败，请重试。')
        setLoading(false)
      })
  }, [anchorDay, refreshToken])

  if (error !== null && view === null) {
    return <div className="stats-panel"><div className="panel-empty"><BarChart3 size={30} strokeWidth={1.25} /><p>写作统计加载失败</p><p className="field-error" role="alert">{error}</p><button type="button" className="btn btn-secondary" onClick={() => setRefreshToken((v) => v + 1)}>重试</button></div></div>
  }
  if (view === null) return <div className="stats-panel"><div className="panel-empty"><RefreshCw size={24} className="spin" /><p role="status">正在计算写作统计…</p></div></div>
  const { calendar, selected, overview, today } = view
  const firstOffset = weekdayIndex(calendar.days[0]?.day ?? today)
  const hasAnyRecord = overview.todayDelta !== 0 || overview.currentWeekNet !== 0 || overview.currentMonthNet !== 0 || calendar.days.some((item) => item.delta !== 0)
  const currentMonth = today.slice(0, 7)
  const shownMonth = `${calendar.year}-${String(calendar.month).padStart(2, '0')}`
  const atCurrentMonth = shownMonth >= currentMonth
  const selectedDate = partsOfDay(selected.day.day).date
  const shiftMonth = (delta: number): void => {
    let year = calendar.year
    let month = calendar.month + delta
    if (month < 1) { month = 12; year -= 1 }
    if (month > 12) { month = 1; year += 1 }
    const date = Math.min(selectedDate, daysInMonthOf(year, month))
    setAnchorDay(dayKey(year, month, date))
  }
  const selectedWeekLabel = `${partsOfDay(selected.week.startDay).month}月${partsOfDay(selected.week.startDay).date}日—${partsOfDay(selected.week.endDay).month}月${partsOfDay(selected.week.endDay).date}日`
  const goalRate = (achieved: number, total: number): string => (total === 0 ? '无目标' : `${achieved} / ${total} 天`)
  return (
    <div className="stats-panel">
      <div className="stats-heading">
        <div><h2>写作统计</h2><p className="field-help">跨作品合计 · 按本地自然日 · 仅统计已保存正文的净变化</p></div>
        <button type="button" className="btn btn-ghost btn-small" onClick={() => setRefreshToken((v) => v + 1)} disabled={loading}><RefreshCw size={14} className={loading ? 'spin' : ''} /> 刷新</button>
      </div>
      {error !== null ? <p className="inline-error" role="alert">{error}（显示上次成功的数据）</p> : null}
      <div className="stats-cards">
        <div className="stats-card"><span>今日净增</span><strong>{formatSignedNumber(overview.todayDelta)}</strong><small>字</small></div>
        <div className="stats-card"><span>本周合计</span><strong>{formatSignedNumber(overview.currentWeekNet)}</strong><small>字</small></div>
        <div className="stats-card"><span>本月合计</span><strong>{formatSignedNumber(overview.currentMonthNet)}</strong><small>字</small></div>
        <div className="stats-card"><span>连续写作天数</span><strong>{overview.streakDays}</strong><small>天</small>{overview.countingFromYesterday ? <em>今天尚未达到正增，连续保持到昨日</em> : null}</div>
      </div>
      {!hasAnyRecord ? <p className="inline-notice" role="status">还没有已保存的写作记录。写下并保存第一段正文后，这里会出现数据。</p> : null}
      <div className="stats-main-grid">
        <section className="calendar-card" aria-label="写作日历">
          <div className="calendar-head">
            <button type="button" className="icon-button" aria-label="上一月" onClick={() => shiftMonth(-1)}><ChevronLeft size={17} /></button>
            <h3>{monthText(selected.day.day)}</h3>
            <button type="button" className="icon-button" aria-label="下一月" disabled={atCurrentMonth} onClick={() => shiftMonth(1)}><ChevronRight size={17} /></button>
            <button type="button" className="btn btn-ghost btn-small calendar-today" onClick={() => setAnchorDay(null)}>回到本月</button>
          </div>
          <div className="calendar-weekdays">{WEEKDAYS.map((name) => <span key={name}>{name}</span>)}</div>
          <div className="calendar-grid">
            {Array.from({ length: firstOffset }, (_, index) => <span key={`blank-${index}`} className="calendar-blank" />)}
            {calendar.days.map((day) => {
              const date = partsOfDay(day.day).date
              const isSelected = day.day === selected.day.day
              const aria = `${day.day}，${day.isToday ? '今天，' : ''}净增 ${formatSignedNumber(day.delta)} 字，${goalText(day)}`
              return (
                <button
                  key={day.day}
                  type="button"
                  className={`calendar-day${isSelected ? ' is-selected' : ''}${day.isToday ? ' is-today' : ''}${day.delta < 0 ? ' is-negative' : ''}${day.goalStatus === 'set' && day.achieved ? ' is-goal' : ''}`}
                  aria-label={aria}
                  aria-pressed={isSelected}
                  disabled={day.isFuture}
                  onClick={() => setAnchorDay(day.day)}
                >
                  <span className="calendar-date">{date}{day.isToday ? <small>今天</small> : null}</span>
                  <span className="calendar-delta">{day.delta === 0 ? 0 : formatSignedNumber(day.delta)}</span>
                  {day.goalStatus === 'set' && day.achieved ? <span className="calendar-goal-mark" aria-hidden="true">✓</span> : null}
                </button>
              )
            })}
          </div>
        </section>
        <section className="stats-detail-card" aria-label="所选日期统计">
          <h3>{dateLabel(selected.day.day)}</h3>
          <dl className="stats-detail-list">
            <div><dt>日净增</dt><dd>{formatSignedNumber(selected.day.delta)} 字</dd></div>
            <div><dt>所在周合计</dt><dd>{formatSignedNumber(selected.week.net)} 字 <small>{selectedWeekLabel}</small></dd></div>
            <div><dt>所在月合计</dt><dd>{formatSignedNumber(selected.month.net)} 字 <small>{monthText(selected.month.startDay)}</small></dd></div>
            <div><dt>本周日均净增</dt><dd>{fmtAvg(selected.week.averagePerDay)} 字/天</dd></div>
            <div><dt>本月日均净增</dt><dd>{fmtAvg(selected.month.averagePerDay)} 字/天</dd></div>
            <div><dt>当日目标</dt><dd>{goalText(selected.day)}</dd></div>
            <div><dt>目标完成 · 本周</dt><dd>{goalRate(selected.week.achievedDays, selected.week.goalDays)}</dd></div>
            <div><dt>目标完成 · 本月</dt><dd>{goalRate(selected.month.achievedDays, selected.month.goalDays)}</dd></div>
          </dl>
          <p className="field-help">写作速度为周期日均净增（净增 ÷ 已过自然日数），不是每小时码字速度。</p>
        </section>
      </div>
    </div>
  )
}
