import { useEffect, useMemo, useState, type ReactElement } from 'react'
import { ArrowLeft, BookOpenText, ChevronRight, Clock3, Link2, Search, X } from 'lucide-react'
import type {
  SettingEntityDetail,
  SettingEntitySummary,
  SettingEntityType,
  SettingLibraryChapterLookup,
  TimelineEvent,
  WorkTree,
} from '@shared/types'
import { SETTING_TYPE_META, SETTING_TYPE_ORDER } from '../lib/settingLabels'

interface SettingQuickLookupProps {
  workId: string
  chapterId: string | null
  tree: WorkTree
  onClose: () => void
}

type LookupTab = 'chapter' | 'link' | 'all'
type Selected = { kind: 'entity'; id: string } | { kind: 'event'; id: string } | null

/** 与主进程 `listSettingLibraryForChapter` 同序：先按类型，再按名称。 */
function sortEntitySummaries(entities: SettingEntitySummary[]): SettingEntitySummary[] {
  const order = new Map<SettingEntityType, number>()
  SETTING_TYPE_ORDER.forEach((type, index) => order.set(type, index))
  return [...entities].sort((left, right) => {
    const byType = (order.get(left.type) ?? 99) - (order.get(right.type) ?? 99)
    if (byType !== 0) return byType
    return left.name.localeCompare(right.name, 'zh-CN')
  })
}

export function SettingQuickLookup({ workId, chapterId, tree, onClose }: SettingQuickLookupProps) {
  const [tab, setTab] = useState<LookupTab>('chapter')
  const [allEntities, setAllEntities] = useState<SettingEntitySummary[]>([])
  const [allEvents, setAllEvents] = useState<TimelineEvent[]>([])
  const [lookup, setLookup] = useState<SettingLibraryChapterLookup | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [retry, setRetry] = useState(0)
  const [selected, setSelected] = useState<Selected>(null)
  const [detail, setDetail] = useState<SettingEntityDetail | null>(null)
  const [search, setSearch] = useState('')
  const [typeFilter, setTypeFilter] = useState<'all' | SettingEntityType>('all')
  const [tagFilter, setTagFilter] = useState('all')
  const [linkingKey, setLinkingKey] = useState<string | null>(null)
  const [linkError, setLinkError] = useState<string | null>(null)

  const chapterTitle = useMemo(() => {
    const map = new Map<string, string>()
    for (const volume of tree.volumes) for (const chapter of volume.chapters) map.set(chapter.id, chapter.title)
    return map
  }, [tree])

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    setSelected(null)
    setDetail(null)
    void Promise.all([
      window.stardraft.settingLibrary.listEntities(workId),
      window.stardraft.settingLibrary.listTimeline(workId),
      chapterId === null
        ? Promise.resolve({ ok: true as const, data: { entities: [], timelineEvents: [] } })
        : window.stardraft.settingLibrary.listForChapter(chapterId),
    ]).then(([entitiesResult, eventsResult, lookupResult]) => {
      if (cancelled) return
      if (!entitiesResult.ok || !eventsResult.ok || !lookupResult.ok) {
        setError('设定速查加载失败，请重试')
      } else {
        setAllEntities(entitiesResult.data)
        setAllEvents(eventsResult.data)
        setLookup(lookupResult.data)
      }
      setLoading(false)
    })
    return () => {
      cancelled = true
    }
  }, [workId, chapterId, retry])

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent): void {
      if (event.key !== 'Escape' || event.isComposing) return
      if (document.querySelector('[role="dialog"], [role="alertdialog"]') !== null) return
      if (selected !== null) {
        setSelected(null)
        setDetail(null)
        event.preventDefault()
      } else {
        onClose()
        event.preventDefault()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose, selected])

  const tags = useMemo(
    () => Array.from(new Set(allEntities.flatMap((entity) => entity.tags))).sort((a, b) => a.localeCompare(b, 'zh-CN')),
    [allEntities],
  )
  const filteredAll = useMemo(() => {
    const query = search.trim().toLowerCase()
    return allEntities.filter((entity) => {
      if (typeFilter !== 'all' && entity.type !== typeFilter) return false
      if (tagFilter !== 'all' && !entity.tags.includes(tagFilter)) return false
      if (query.length === 0) return true
      return entity.name.toLowerCase().includes(query) || entity.aliases.some((alias) => alias.toLowerCase().includes(query))
    })
  }, [allEntities, search, tagFilter, typeFilter])
  const linkedEntityIds = useMemo(
    () => new Set((lookup?.entities ?? []).map((entity) => entity.id)),
    [lookup],
  )
  const linkedEventIds = useMemo(
    () => new Set((lookup?.timelineEvents ?? []).map((event) => event.id)),
    [lookup],
  )

  function openEntity(id: string): void {
    setSelected({ kind: 'entity', id })
    setDetail(null)
    void window.stardraft.settingLibrary.getEntity(id).then((result) => {
      if (result.ok) setDetail(result.data)
      else setError('设定速查加载失败，请重试')
    })
  }

  function openEvent(event: TimelineEvent): void {
    setSelected({ kind: 'event', id: event.id })
    setDetail(null)
  }

  /** 勾选即保存：只改「本章」这一条关联，不碰实体其它字段。 */
  async function toggleEntityLink(entity: SettingEntitySummary, linked: boolean): Promise<void> {
    if (chapterId === null || linkingKey !== null) return
    setLinkingKey(`entity:${entity.id}`)
    setLinkError(null)
    const result = await window.stardraft.settingLibrary.setEntityChapterLink({
      entityId: entity.id,
      chapterId,
      linked,
    })
    setLinkingKey(null)
    if (!result.ok) {
      setLinkError('关联没有保存成功，请重试。')
      return
    }
    setLookup((current) =>
      current === null
        ? current
        : {
            entities: linked
              ? sortEntitySummaries([...current.entities.filter((item) => item.id !== entity.id), entity])
              : current.entities.filter((item) => item.id !== entity.id),
            timelineEvents: current.timelineEvents,
          },
    )
    setDetail((current) => (current !== null && current.id === entity.id ? result.data : current))
  }

  async function toggleEventLink(event: TimelineEvent, linked: boolean): Promise<void> {
    if (chapterId === null || linkingKey !== null) return
    setLinkingKey(`event:${event.id}`)
    setLinkError(null)
    const result = await window.stardraft.settingLibrary.setTimelineChapterLink({
      eventId: event.id,
      chapterId,
      linked,
    })
    setLinkingKey(null)
    if (!result.ok) {
      setLinkError('关联没有保存成功，请重试。')
      return
    }
    const saved = result.data
    setAllEvents((current) => current.map((item) => (item.id === saved.id ? saved : item)))
    setLookup((current) =>
      current === null
        ? current
        : {
            entities: current.entities,
            timelineEvents: linked
              ? [...current.timelineEvents.filter((item) => item.id !== saved.id), saved]
              : current.timelineEvents.filter((item) => item.id !== saved.id),
          },
    )
  }

  function renderChapters(ids: string[]): string {
    if (ids.length === 0) return '未关联章节'
    return ids.map((id) => chapterTitle.get(id) ?? '未知章节').join('、')
  }

  function renderDetail() {
    if (selected === null) return null
    if (selected.kind === 'event') {
      const event = (lookup?.timelineEvents.find((item) => item.id === selected.id)) ?? allEvents.find((item) => item.id === selected.id)
      if (event === undefined) return null
      return (
        <div className="settings-lookup-detail">
          <button type="button" className="btn btn-ghost btn-small settings-lookup-back" onClick={() => setSelected(null)}>
            <ArrowLeft size={14} /> 返回列表
          </button>
          <h2>{event.title}</h2>
          <p className="settings-lookup-meta">{event.timeLabel || '未标时间'}</p>
          <div className="settings-lookup-block"><h3>描述</h3><p>{event.description || '暂无描述'}</p></div>
          <div className="settings-lookup-block"><h3>关联章节</h3><p>{renderChapters(event.chapterIds)}</p></div>
        </div>
      )
    }
    if (detail === null) {
      return <p className="threads-list-empty">正在加载设定…</p>
    }
    const { label, Icon } = SETTING_TYPE_META[detail.type]
    return (
      <div className="settings-lookup-detail">
        <button type="button" className="btn btn-ghost btn-small settings-lookup-back" onClick={() => { setSelected(null); setDetail(null) }}>
          <ArrowLeft size={14} /> 返回列表
        </button>
        <p className="settings-type-badge"><Icon size={14} strokeWidth={1.5} /> {label}</p>
        <h2>{detail.name}</h2>
        {detail.aliases.length > 0 ? <div className="settings-lookup-block"><h3>别名</h3><p>{detail.aliases.join('、')}</p></div> : null}
        {detail.tags.length > 0 ? <div className="settings-lookup-block"><h3>标签</h3><p>{detail.tags.join('、')}</p></div> : null}
        {detail.summary.length > 0 ? <div className="settings-lookup-block"><h3>摘要</h3><p>{detail.summary}</p></div> : null}
        <div className="settings-lookup-block"><h3>详细描述</h3><p className="settings-lookup-pre">{detail.details || '暂无描述'}</p></div>
        <div className="settings-lookup-block"><h3>出场章节</h3><p>{renderChapters(detail.chapterIds)}</p></div>
      </div>
    )
  }

  function renderChapterList(): ReactElement {
    if (chapterId === null) return <p className="threads-list-empty">当前没有章节</p>
    if (lookup === null || (lookup.entities.length === 0 && lookup.timelineEvents.length === 0)) {
      return (
        <div className="threads-empty">
          <p className="threads-list-empty">本章尚未关联设定或时间线</p>
          <button type="button" className="btn btn-primary btn-small" onClick={() => setTab('link')}>
            <Link2 size={14} strokeWidth={1.6} /> 关联本章设定
          </button>
        </div>
      )
    }
    return (
      <>
        {lookup.entities.length > 0 ? (
          <div className="settings-lookup-section">
            <h3>设定实体</h3>
            {lookup.entities.map((entity) => {
              const { Icon, label } = SETTING_TYPE_META[entity.type]
              return (
                <div key={entity.id} className="settings-lookup-row">
                  <button type="button" className="settings-lookup-item" onClick={() => openEntity(entity.id)}>
                    <span className="settings-lookup-item-main"><Icon size={14} /><span className="settings-lookup-type">{label}</span><span className="settings-lookup-name">{entity.name}</span></span>
                    <ChevronRight size={14} />
                  </button>
                  <button
                    type="button"
                    className="settings-lookup-unlink"
                    aria-label={`从本章移除「${entity.name}」`}
                    title="从本章移除"
                    disabled={linkingKey !== null}
                    onClick={() => void toggleEntityLink(entity, false)}
                  >
                    <X size={13} />
                  </button>
                </div>
              )
            })}
          </div>
        ) : null}
        {lookup.timelineEvents.length > 0 ? (
          <div className="settings-lookup-section">
            <h3>时间线事件</h3>
            {lookup.timelineEvents.map((event) => (
              <div key={event.id} className="settings-lookup-row">
                <button type="button" className="settings-lookup-item" onClick={() => openEvent(event)}>
                  <span className="settings-lookup-item-main"><span className="settings-time-label">{event.timeLabel || '未标时间'}</span><span className="settings-lookup-name">{event.title}</span></span>
                  <ChevronRight size={14} />
                </button>
                <button
                  type="button"
                  className="settings-lookup-unlink"
                  aria-label={`从本章移除「${event.title}」`}
                  title="从本章移除"
                  disabled={linkingKey !== null}
                  onClick={() => void toggleEventLink(event, false)}
                >
                  <X size={13} />
                </button>
              </div>
            ))}
          </div>
        ) : null}
        <button type="button" className="btn btn-primary btn-small settings-lookup-switch" onClick={() => setTab('link')}>
          <Link2 size={14} strokeWidth={1.6} /> 关联本章设定
        </button>
      </>
    )
  }

  function renderLinkList(): ReactElement {
    if (chapterId === null) return <p className="threads-list-empty">当前没有章节</p>
    const linked = filteredAll.filter((entity) => linkedEntityIds.has(entity.id))
    const rest = filteredAll.filter((entity) => !linkedEntityIds.has(entity.id))
    const linkedEvents = allEvents.filter((event) => linkedEventIds.has(event.id))
    const restEvents = allEvents.filter((event) => !linkedEventIds.has(event.id))
    const renderEntityRow = (entity: SettingEntitySummary): ReactElement => {
      const { Icon, label } = SETTING_TYPE_META[entity.type]
      const checked = linkedEntityIds.has(entity.id)
      return (
        <div key={entity.id} className="settings-link-row">
          <label className="settings-link-check">
            <input
              type="checkbox"
              checked={checked}
              disabled={linkingKey !== null}
              aria-label={`把「${entity.name}」关联到本章`}
              onChange={(event) => void toggleEntityLink(entity, event.target.checked)}
            />
            <Icon size={14} />
            <span className="settings-lookup-type">{label}</span>
            <span className="settings-lookup-name">{entity.name}</span>
          </label>
          <button type="button" className="settings-lookup-open" aria-label={`查看「${entity.name}」详情`} onClick={() => openEntity(entity.id)}>
            <ChevronRight size={14} />
          </button>
        </div>
      )
    }
    const renderEventRow = (event: TimelineEvent): ReactElement => {
      const checked = linkedEventIds.has(event.id)
      return (
        <div key={event.id} className="settings-link-row">
          <label className="settings-link-check">
            <input
              type="checkbox"
              checked={checked}
              disabled={linkingKey !== null}
              aria-label={`把事件「${event.title}」关联到本章`}
              onChange={(input) => void toggleEventLink(event, input.target.checked)}
            />
            <Clock3 size={14} />
            <span className="settings-lookup-type">{event.timeLabel || '未标时间'}</span>
            <span className="settings-lookup-name">{event.title}</span>
          </label>
          <button type="button" className="settings-lookup-open" aria-label={`查看事件「${event.title}」详情`} onClick={() => openEvent(event)}>
            <ChevronRight size={14} />
          </button>
        </div>
      )
    }
    return (
      <>
        <p className="settings-link-hint">勾选即保存到本章，取消勾选就从本章移除。</p>
        {linkError !== null ? <div className="inline-error" role="alert"><span>{linkError}</span></div> : null}
        <div className="settings-lookup-filters">
          <div className="chapter-link-search"><Search size={15} aria-hidden="true" /><input aria-label="关联面板筛选名称或别名" value={search} placeholder="筛选名称或别名" onChange={(event) => setSearch(event.target.value)} /></div>
          <div className="settings-filter-row">
            <select aria-label="关联面板筛选类型" value={typeFilter} onChange={(event) => setTypeFilter(event.target.value as 'all' | SettingEntityType)}>
              <option value="all">全部类型</option>
              {SETTING_TYPE_ORDER.map((type) => <option key={type} value={type}>{SETTING_TYPE_META[type].label}</option>)}
            </select>
            <select aria-label="关联面板筛选标签" value={tagFilter} onChange={(event) => setTagFilter(event.target.value)}>
              <option value="all">全部标签</option>
              {tags.map((tag) => <option key={tag} value={tag}>{tag}</option>)}
            </select>
          </div>
        </div>
        {allEntities.length === 0 ? <p className="threads-list-empty">还没有设定实体</p> : (
          <>
            {linked.length > 0 ? (
              <div className="settings-lookup-section">
                <h3>本章已关联（{linked.length}）</h3>
                {linked.map(renderEntityRow)}
              </div>
            ) : null}
            <div className="settings-lookup-section">
              <h3>{linked.length > 0 ? '其它设定' : '设定实体'}</h3>
              {rest.length === 0 ? <p className="threads-list-empty">没有符合条件的实体</p> : rest.map(renderEntityRow)}
            </div>
          </>
        )}
        {allEvents.length > 0 ? (
          <div className="settings-lookup-section">
            <h3>时间线事件</h3>
            {linkedEvents.length > 0 ? linkedEvents.map(renderEventRow) : null}
            {restEvents.map(renderEventRow)}
            {linkedEvents.length === 0 && restEvents.length === 0 ? <p className="threads-list-empty">还没有时间线事件</p> : null}
          </div>
        ) : null}
      </>
    )
  }

  function renderAllList(): ReactElement {
    return (
      <>
        <div className="settings-lookup-filters">
          <div className="chapter-link-search"><Search size={15} aria-hidden="true" /><input aria-label="速查筛选名称或别名" value={search} placeholder="筛选名称或别名" onChange={(event) => setSearch(event.target.value)} /></div>
          <div className="settings-filter-row">
            <select aria-label="速查筛选类型" value={typeFilter} onChange={(event) => setTypeFilter(event.target.value as 'all' | SettingEntityType)}>
              <option value="all">全部类型</option>
              {SETTING_TYPE_ORDER.map((type) => <option key={type} value={type}>{SETTING_TYPE_META[type].label}</option>)}
            </select>
            <select aria-label="速查筛选标签" value={tagFilter} onChange={(event) => setTagFilter(event.target.value)}>
              <option value="all">全部标签</option>
              {tags.map((tag) => <option key={tag} value={tag}>{tag}</option>)}
            </select>
          </div>
          {(search.length > 0 || typeFilter !== 'all' || tagFilter !== 'all') ? <button type="button" className="btn btn-ghost btn-small" onClick={() => { setSearch(''); setTypeFilter('all'); setTagFilter('all') }}><X size={13} /> 清除筛选</button> : null}
        </div>
        {allEntities.length === 0 ? <p className="threads-list-empty">还没有设定实体</p> : filteredAll.length === 0 ? <p className="threads-list-empty">没有符合条件的实体</p> : (
          <div className="settings-lookup-section">
            {filteredAll.map((entity) => {
              const { Icon, label } = SETTING_TYPE_META[entity.type]
              return <button key={entity.id} type="button" className="settings-lookup-item" onClick={() => openEntity(entity.id)}><span className="settings-lookup-item-main"><Icon size={14} /><span className="settings-lookup-type">{label}</span><span className="settings-lookup-name">{entity.name}</span></span><ChevronRight size={14} /></button>
            })}
          </div>
        )}
      </>
    )
  }

  return (
    <div className="settings-lookup">
      <div className="sidebar-title-row">
        <span className="settings-lookup-title"><BookOpenText size={15} strokeWidth={1.5} /> 设定速查</span>
        <button type="button" className="btn btn-ghost btn-small" onClick={onClose}>返回目录</button>
      </div>
      <div className="settings-lookup-tabs" role="group" aria-label="速查范围">
        <button type="button" className={`segmented-button${tab === 'chapter' ? ' segmented-button-active' : ''}`} aria-pressed={tab === 'chapter'} onClick={() => { setTab('chapter'); setSelected(null); setDetail(null) }}>本章</button>
        <button type="button" className={`segmented-button${tab === 'link' ? ' segmented-button-active' : ''}`} aria-pressed={tab === 'link'} onClick={() => { setTab('link'); setSelected(null); setDetail(null) }}>关联</button>
        <button type="button" className={`segmented-button${tab === 'all' ? ' segmented-button-active' : ''}`} aria-pressed={tab === 'all'} onClick={() => { setTab('all'); setSelected(null); setDetail(null) }}>全部</button>
      </div>
      <div className="settings-lookup-body">
        {error !== null ? (
          <div className="inline-error" role="alert"><span>{error}</span><button type="button" className="btn btn-ghost btn-small" onClick={() => setRetry((value) => value + 1)}>重试</button></div>
        ) : loading ? (
          <p className="threads-list-empty">正在加载设定…</p>
        ) : selected !== null ? (
          renderDetail()
        ) : tab === 'chapter' ? (
          renderChapterList()
        ) : tab === 'link' ? (
          renderLinkList()
        ) : (
          renderAllList()
        )}
      </div>
    </div>
  )
}
