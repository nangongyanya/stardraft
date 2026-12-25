import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { SettingEntitySummary, TimelineEvent, TimelineNarrativeRole, TimelineTimeKind, WorkTree } from '@shared/types'
import { SETTING_TYPE_ORDER, settingTypeLabel } from '../lib/settingLabels'
import { MarkdownPreviewButton } from './MarkdownFieldPreview'
import type {
  StoryCommitmentView, StoryEntryInput, StoryEntryRevisionView, StoryEntryView, StoryFindingView, StoryOverview,
  StoryProposalView, StoryReportView, StoryRunPrepareView, StoryRunView, StorySummaryView, StoryVoiceProfileView,
} from '@shared/story'
import type { CreationProviderConfig } from '@shared/creation'

interface Props {
  workId: string
  tree: WorkTree
  activeChapterId: string | null
  /** 外部（星尘助手）改过库后 +1：只重拉数据，不重置页签与表单。 */
  refreshToken?: number
}
type Tab = 'overview' | 'pending' | 'entries' | 'timeline' | 'threads' | 'summaries' | 'voice' | 'reports'
const TABS: Array<{ id: Tab; label: string }> = [
  { id: 'overview', label: '总览' }, { id: 'pending', label: '待确认' }, { id: 'entries', label: '人物与事实' }, { id: 'timeline', label: '时间线' },
  { id: 'threads', label: '情节线与伏笔' }, { id: 'summaries', label: '摘要' }, { id: 'voice', label: '文风' }, { id: 'reports', label: '审查报告' },
]
const EMPTY_FORM: StoryEntryInput = { workId: '', kind: 'state', subjectEntityId: null, predicateKey: 'life_status', valueText: 'dead', payload: {}, statement: '', scopeFromChapterId: null, scopeToChapterId: null, storyTimeText: '', notes: '', evidence: [] }
const errorText = (error: { message: string }): string => error.message
interface PredicateValueOption { value: string; label: string }
interface PredicateValueField { mode: 'single' | 'multi' | 'text'; options: PredicateValueOption[]; placeholder?: string }

/**
 * Built-in vocabulary for the predicates offered by the manual Story Bible form.
 * The backend still accepts legacy/free-text values; the form is stricter to help
 * authors enter values the deterministic rules can actually understand.
 */
const PREDICATE_VALUE_FIELDS: Record<string, PredicateValueField> = {
  life_status: {
    mode: 'single',
    options: [
      { value: 'alive', label: '存活' },
      { value: 'dead', label: '已死亡' },
    ],
  },
  possession: {
    mode: 'single',
    options: [
      { value: 'held', label: '持有' },
      { value: 'lost', label: '丢失' },
      { value: 'destroyed', label: '损毁' },
    ],
  },
  acts: {
    mode: 'multi',
    options: [
      { value: 'present', label: '当前发生 / 在场' },
      { value: 'flashback', label: '回忆 / 倒叙' },
      { value: 'dream', label: '梦境' },
      { value: 'impersonation', label: '冒充' },
    ],
  },
  uses_item: { mode: 'text', options: [], placeholder: '请输入物品名称' },
  location: { mode: 'text', options: [], placeholder: '请输入地点 / 地名文本' },
  applies_knowledge: { mode: 'text', options: [], placeholder: '请输入所运用的知识 / 动作对象与简述' },
  ability_max: { mode: 'text', options: [], placeholder: '请输入能力数值上限，如 3' },
  ability_forbidden: { mode: 'text', options: [], placeholder: '请输入被禁止的能力名称' },
  ability_used: { mode: 'text', options: [], placeholder: '请输入使用的能力名称或等级数值' },
  'custom:fact': { mode: 'text', options: [], placeholder: '请输入动作对象 / 简述、规则或其他事实值' },
}

const PREDICATE_LABEL: Record<string, string> = {
  life_status: '生死状态',
  acts: '行动观察',
  uses_item: '使用物品',
  possession: '物品持有',
  location: '位置',
  applies_knowledge: '运用知识',
  ability_max: '能力上限',
  ability_forbidden: '禁用能力',
  ability_used: '使用能力',
  'custom:fact': '一般事实',
}
const PREDICATE_KEYS = Object.keys(PREDICATE_LABEL)

function predicateValueField(predicateKey: string): PredicateValueField {
  return PREDICATE_VALUE_FIELDS[predicateKey] ?? { mode: 'text', options: [], placeholder: '请输入值 / 命题' }
}

function parseMultiValue(value: string): string[] {
  return value.split(',').map((item) => item.trim()).filter((item) => item.length > 0)
}


function StoryEntityPickerField({ value, entities, disabled, onChange }: {
  value: string | null; entities: SettingEntitySummary[]; disabled?: boolean; onChange: (value: string | null) => void
}): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({})
  const selected = value === null ? null : entities.find((entity) => entity.id === value) ?? null
  const close = (): void => { setOpen(false); setQuery('') }
  const choose = (entityId: string | null): void => { onChange(entityId); close() }
  const normalized = query.trim().toLowerCase()
  const matches = (entity: SettingEntitySummary): boolean => normalized === '' || entity.name.toLowerCase().includes(normalized) ||
    settingTypeLabel(entity.type).toLowerCase().includes(normalized) ||
    entity.aliases.some((alias) => alias.toLowerCase().includes(normalized)) ||
    entity.tags.some((tag) => tag.toLowerCase().includes(normalized))
  const groups = SETTING_TYPE_ORDER.map((type) => ({ type, label: settingTypeLabel(type), items: entities.filter((entity) => entity.type === type && matches(entity)) })).filter((group) => group.items.length > 0)
  const matchedCount = entities.filter(matches).length
  return <div className="cc-association-field sb-entity-picker">
    <div className="sb-entity-picker-row">
      <button type="button" id="sb-subject" className="sb-entity-picker-trigger" aria-haspopup="dialog" aria-expanded={open} disabled={disabled} onClick={() => { setOpen((current) => !current); setQuery(''); setCollapsedGroups({}) }}>
        <span className={`sb-entity-picker-value${selected === null ? ' is-placeholder' : ''}`}>{selected?.name ?? (value === null ? '无 / 未关联' : '已删除 / 未知实体')}</span>
        {selected !== null ? <span className="sb-entity-picker-type">{settingTypeLabel(selected.type)}</span> : null}
        <span className="sb-entity-picker-caret" aria-hidden="true">▾</span>
      </button>
      {value !== null ? <button type="button" className="btn btn-ghost btn-small" disabled={disabled} onClick={() => onChange(null)}>清空关联</button> : null}
    </div>
    {open ? <div className="cc-association-picker" role="dialog" aria-label="关联实体选择器">
      <div className="cc-association-toolbar">
        <input className="input cc-association-search" type="search" aria-label="筛选关联实体" placeholder="搜索名称、别名、标签或类型…" value={query} onChange={(event) => setQuery(event.target.value)} disabled={disabled} autoFocus />
        <span className="cc-muted">匹配 {matchedCount} / {entities.length}</span>
      </div>
      <div className="cc-association-options">
        <button type="button" className={`cc-association-option sb-entity-single-option${value === null ? ' is-selected' : ''}`} aria-pressed={value === null} disabled={disabled} onClick={() => choose(null)}><span>无 / 未关联</span>{value === null ? <span className="cc-muted">已选</span> : null}</button>
        {entities.length === 0 ? <p className="cc-muted">还没有设定实体，请先到「设定」创建。</p> : groups.length === 0 ? <p className="cc-muted">没有匹配的设定实体。</p> : groups.map((group) => (
          <div key={group.type} className="cc-association-group" role="group" aria-label={group.label + '分组'}>
            <button type="button" className="cc-association-group-head" aria-expanded={!collapsedGroups[group.type]} onClick={() => setCollapsedGroups((previous) => ({ ...previous, [group.type]: !previous[group.type] }))}><span className="cc-association-caret" aria-hidden="true">{collapsedGroups[group.type] ? '▸' : '▾'}</span><span className="cc-association-group-title">{group.label}</span><span className="cc-muted">{group.items.length} 项</span></button>
            {!collapsedGroups[group.type] ? <div className="cc-association-group-items">{group.items.map((entity) => (
              <button key={entity.id} type="button" className={`cc-association-option sb-entity-single-option${value === entity.id ? ' is-selected' : ''}`} aria-pressed={value === entity.id} disabled={disabled} onClick={() => choose(entity.id)}><span>{entity.name}</span>{value === entity.id ? <span className="cc-muted">已选</span> : null}</button>
            ))}</div> : null}
          </div>
        ))}
      </div>
      <div className="sb-row"><span className="cc-muted">单选；点击实体即可选中并收起。可按类型展开 / 收起分组。</span><button type="button" className="btn btn-secondary btn-small" onClick={close}>完成</button></div>
    </div> : null}
  </div>
}

type ActionResult = { ok: boolean; error?: { message: string } }
type RunAction = (task: () => Promise<ActionResult>, success: string) => Promise<boolean>

const KIND_LABEL: Record<string, string> = { fact: '事实', state: '状态', rule: '规则', knowledge: '知识', observation: '观察' }
const TRACKING_LABEL: Record<string, string> = { tracking: '推进中', resolved: '已回收', abandoned: '已放弃' }
const LEGACY_STATUS_LABEL: Record<string, string> = { not_started: '未开始', in_progress: '推进中', resolved: '已回收', not_planted: '未埋设', planted: '已埋设', paid_off: '已回收' }
const TIME_KIND_LABEL: Record<TimelineTimeKind, string> = { ordered: '明确有序', relative: '相对', unknown: '未知' }
const NARRATIVE_ROLE_LABEL: Record<TimelineNarrativeRole, string> = { present: '当前发生', flashback: '回忆 / 倒叙', mentioned: '仅提及' }
const SEVERITY_LABEL: Record<string, string> = { hard: '硬矛盾', risk: '风险', suggestion: '建议', unverified: '待核对（AI 线索）' }
const ACTOR_LABEL: Record<string, string> = { author_manual: '作者手动', author_proposal_accept: '接受候选', author_conflict_resolve: '冲突裁决' }

function EntryForm({ workId, chapters, entities, initial, activeChapterId, busy, onSave, onCancel }: {
  workId: string
  chapters: Array<{ id: string; title: string }>
  entities: SettingEntitySummary[]
  initial: StoryEntryView | null
  activeChapterId: string | null
  busy: boolean
  onSave: (input: StoryEntryInput, editing: StoryEntryView | null) => Promise<void>
  onCancel: () => void
}): React.JSX.Element {
  const hostRef = useRef<HTMLElement | null>(null)
  const [form, setForm] = useState<StoryEntryInput>(() => initial === null
    ? { ...EMPTY_FORM, workId, scopeFromChapterId: activeChapterId ?? chapters[0]?.id ?? null }
    : { workId, kind: initial.kind, subjectEntityId: initial.subjectEntityId, predicateKey: initial.predicateKey, valueText: initial.valueText, payload: initial.payload, statement: initial.statement, scopeFromChapterId: initial.scopeFromChapterId, scopeToChapterId: initial.scopeToChapterId, storyTimeText: initial.storyTimeText, notes: initial.notes, evidence: [] })
  const [quote, setQuote] = useState(initial?.evidence[0]?.chapterId === form.scopeFromChapterId ? initial.evidence[0]?.quoteText ?? '' : '')
  const [localError, setLocalError] = useState<string | null>(null)
  const [knowledgeMode, setKnowledgeMode] = useState(String(initial?.payload.mode ?? 'unaware'))
  const [narrativeMode, setNarrativeMode] = useState(String(initial?.payload.narrativeMode ?? 'present'))
  const valueField = predicateValueField(form.predicateKey)
  const multiValues = valueField.mode === 'multi' ? parseMultiValue(form.valueText) : []
  const save = (): void => {
    let evidence: StoryEntryInput['evidence'] = []
    if (quote.trim() !== '') {
      if (form.scopeFromChapterId === null) { setLocalError('填写原文证据前请先选择证据所在章（生效起始章）。'); return }
      evidence = [{ chapterId: form.scopeFromChapterId, quoteText: quote }]
    } else if (initial !== null) {
      evidence = initial.evidence.filter((item) => item.chapterId !== '').map((item) => ({ chapterId: item.chapterId, quoteText: item.quoteText }))
    }
    let payload: Record<string, unknown> = form.payload
    if (form.kind === 'knowledge') payload = { ...form.payload, mode: knowledgeMode, proposition: form.valueText }
    else if (form.kind === 'observation') {
      const selectedMode = form.predicateKey === 'acts' ? parseMultiValue(form.valueText).find((value) => value === 'flashback' || value === 'dream' || value === 'impersonation') : undefined
      const effectiveMode = selectedMode ?? narrativeMode
      payload = effectiveMode === 'present' ? { ...form.payload, exempt: false } : { ...form.payload, exempt: true, narrativeMode: effectiveMode }
    }
    setLocalError(null)
    void onSave({ ...form, payload, evidence }, initial)
  }
  useEffect(() => {
    // 就地展开时把表单滚入视口并接管焦点，避免用户改完/开始改还要手动上下找表单。
    hostRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' })
    hostRef.current?.focus({ preventScroll: true })
  }, [])

  return <section ref={hostRef} tabIndex={-1} className="sb-card sb-form" aria-label={initial === null ? '新增故事记忆' : '编辑故事记忆'}>
    <h2>{initial === null ? '新增故事记忆' : '编辑故事记忆'}</h2>
    <p className="field-help">手动保存即由作者确认。填写原文引用后才会用于确定性的硬矛盾/风险规则；“未提供依据”仅供阅读。</p>
    <label className="field-label" htmlFor="sb-kind">类型</label>
    <select id="sb-kind" className="select" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as StoryEntryInput['kind'] })}><option value="state">人物/物品状态</option><option value="observation">章节观察（角色行动）</option><option value="fact">事实</option><option value="knowledge">人物知识边界</option><option value="rule">世界规则/能力约束</option></select>
    <label className="field-label" htmlFor="sb-subject">关联实体</label>
    <StoryEntityPickerField value={form.subjectEntityId} entities={entities} disabled={busy} onChange={(subjectEntityId) => setForm({ ...form, subjectEntityId })} />
    <label className="field-label" htmlFor="sb-predicate">判定键</label>
    <select id="sb-predicate" className="select" value={form.predicateKey} onChange={(e) => {
        const nextKey = e.target.value
        const nextField = predicateValueField(nextKey)
        const defaultValue = nextField.mode === 'text' ? '' : nextField.options[0]?.value ?? ''
        setForm({ ...form, predicateKey: nextKey, valueText: defaultValue })
        if (nextKey === 'acts') setNarrativeMode('present')
      }}>
      {PREDICATE_KEYS.map((key) => <option key={key} value={key}>{PREDICATE_LABEL[key]}</option>)}
    </select>
    {form.kind === 'knowledge' ? <><label className="field-label" htmlFor="sb-mode">知识模式</label><select id="sb-mode" className="select" value={knowledgeMode} onChange={(e) => setKnowledgeMode(e.target.value)}><option value="unaware">不知道</option><option value="knows">知道</option><option value="believes">误信</option></select></> : null}
    {form.kind === 'observation' ? <><label className="field-label" htmlFor="sb-narrative-mode">观察叙事模式</label><select id="sb-narrative-mode" className="select" value={narrativeMode} onChange={(e) => { const next = e.target.value; setNarrativeMode(next); if (form.predicateKey === 'acts') setForm({ ...form, valueText: next }) }}><option value="present">当前发生</option><option value="flashback">回忆/倒叙</option><option value="dream">梦境</option><option value="impersonation">冒充</option></select></> : null}
    {form.kind === 'rule' ? <p className="field-help">只有已锁定、可比较的数值上限或禁用能力规则参与硬结论；例外由结构化规则数据确认。</p> : null}
    {valueField.mode === 'single' ? (
      <>
        <label className="field-label" htmlFor="sb-value">值 / 命题</label>
        <select id="sb-value" className="select" value={form.valueText} onChange={(e) => setForm({ ...form, valueText: e.target.value })}>
          {valueField.options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          {form.valueText !== '' && !valueField.options.some((option) => option.value === form.valueText) ? <option value={form.valueText}>{form.valueText}（当前值）</option> : null}
        </select>
      </>
    ) : valueField.mode === 'multi' ? (
      <div className="threads-form-field">
        <span className="field-label" id="sb-value-label">值 / 命题（可多选）</span>
        <details className="sb-multi-select" aria-labelledby="sb-value-label">
          <summary className="select">{valueField.options.filter((option) => multiValues.includes(option.value)).map((option) => option.label).concat(multiValues.filter((value) => !valueField.options.some((option) => option.value === value)).map((value) => value + '（当前值）')).join('、') || '请选择值 / 命题…'}</summary>
          <div className="sb-multi-options">
            {valueField.options.map((option) => (
              <label key={option.value} className="cc-check-label">
                <input type="checkbox" checked={multiValues.includes(option.value)} onChange={(event) => {
                  const next = event.target.checked ? [...multiValues, option.value] : multiValues.filter((value) => value !== option.value)
                  setForm({ ...form, valueText: next.join(',') })
                  if (form.kind === 'observation' && form.predicateKey === 'acts') setNarrativeMode(next.find((value) => value === 'flashback' || value === 'dream' || value === 'impersonation') ?? 'present')
                }} /> {option.label}
              </label>
            ))}
            {multiValues.filter((value) => !valueField.options.some((option) => option.value === value)).map((value) => (
              <label key={value} className="cc-check-label"><input type="checkbox" checked readOnly /> {value}（当前旧值）</label>
            ))}
          </div>
        </details>
      </div>
    ) : (
      <>
        <label className="field-label" htmlFor="sb-value">值 / 命题</label>
        <input id="sb-value" className="input" value={form.valueText} onChange={(e) => setForm({ ...form, valueText: e.target.value })} placeholder={valueField.placeholder ?? '请输入值 / 命题'} />
      </>
    )}
    <label className="field-label" htmlFor="sb-statement">可读陈述</label>
    <textarea id="sb-statement" className="textarea" rows={2} value={form.statement} onChange={(e) => setForm({ ...form, statement: e.target.value })} placeholder="如：林昭在第 8 章已确认死亡，且没有复活记录。" />
    <div className="field-actions">
      <MarkdownPreviewButton source={form.statement} title="可读陈述" />
    </div>
    <label className="field-label" htmlFor="sb-from">生效从哪一章起</label>
    <select id="sb-from" className="select" value={form.scopeFromChapterId ?? ''} onChange={(e) => setForm({ ...form, scopeFromChapterId: e.target.value === '' ? null : e.target.value })}><option value="">未知 / 不限</option>{chapters.map((chapter) => <option key={chapter.id} value={chapter.id}>{chapter.title}</option>)}</select>
    <label className="field-label" htmlFor="sb-to">生效到哪一章前（不含，可不设）</label>
    <select id="sb-to" className="select" value={form.scopeToChapterId ?? ''} onChange={(e) => setForm({ ...form, scopeToChapterId: e.target.value === '' ? null : e.target.value })}><option value="">无已知结束</option>{chapters.map((chapter) => <option key={chapter.id} value={chapter.id}>{chapter.title}</option>)}</select>
    <label className="field-label" htmlFor="sb-time">故事内时间（可留空为未知）</label><input id="sb-time" className="input" value={form.storyTimeText} onChange={(e) => setForm({ ...form, storyTimeText: e.target.value })} />
    <label className="field-label" htmlFor="sb-quote">原文证据（选填，须逐字来自所选章节）</label><textarea id="sb-quote" className="textarea" rows={2} value={quote} onChange={(e) => setQuote(e.target.value)} placeholder="粘贴证据所在章节中的原句。复杂转写/标点不一致会校验失败。" />
    {localError !== null ? <p className="inline-error" role="alert">{localError}</p> : null}
    <div className="sb-row"><button className="btn btn-primary" disabled={busy || form.statement.trim() === ''} onClick={save}>{initial === null ? '保存并确认' : '保存修改'}</button><button className="btn btn-secondary" onClick={onCancel}>取消</button></div>
  </section>
}

function EntryCard({ entry, busy, runAction, onEdit }: { entry: StoryEntryView; busy: boolean; runAction: RunAction; onEdit: (entry: StoryEntryView) => void }): React.JSX.Element {
  const [history, setHistory] = useState<StoryEntryRevisionView[] | null>(null)
  const loadHistory = async (): Promise<void> => {
    if (history !== null) { setHistory(null); return }
    const result = await window.stardraft.storyBible.entries.history(entry.id)
    if (result.ok) setHistory(result.data)
  }
  return <article id={`sb-entry-${entry.id}`} className="sb-item">
    <div className="sb-row"><strong>{entry.statement}</strong><span className={`sb-badge sb-${entry.status}`}>{entry.status === 'locked' ? '已锁定' : entry.status === 'confirmed' ? '已确认' : '已作废'}</span></div>
    <p className="field-help">{KIND_LABEL[entry.kind] ?? entry.kind} · {PREDICATE_LABEL[entry.predicateKey] ?? entry.predicateKey} · {entry.subjectName ?? '未关联实体'} · 从 {entry.scopeFromTitle ?? '未知章节'} 起{entry.scopeToTitle !== null ? `，到 ${entry.scopeToTitle} 前` : ''}{entry.scopeFromChapterId === null ? '（无范围，不参与硬规则）' : ''}{entry.origin === 'ai_confirmed' ? ' · 来源：AI 候选经作者确认' : ' · 来源：作者手动'}</p>
    {entry.evidence.map((ev) => <blockquote key={ev.id} className="sb-quote">{ev.quoteText} <small>· {ev.chapterTitle} · {ev.evidenceCurrent ? '来源有效' : '来源已变更/不可用'}</small></blockquote>)}
    {entry.evidence.length === 0 ? <p className="field-help">未提供依据：可阅读与手工参考，不用于确定性硬结论。</p> : null}
    <div className="sb-row">
      {entry.status === 'confirmed' ? <button className="btn btn-secondary btn-small" disabled={busy} onClick={() => void runAction(() => window.stardraft.storyBible.entries.setStatus(entry.id, entry.version, 'lock'), '已锁定。')}>锁定</button> : null}
      {entry.status === 'locked' ? <button className="btn btn-secondary btn-small" disabled={busy} onClick={() => void runAction(() => window.stardraft.storyBible.entries.setStatus(entry.id, entry.version, 'unlock'), '已解锁，可编辑。')}>解锁</button> : null}
      {entry.status !== 'void' ? <><button className="btn btn-secondary btn-small" disabled={busy} onClick={() => onEdit(entry)}>编辑</button><button className="btn btn-ghost btn-small btn-text-danger" disabled={busy} onClick={() => void runAction(() => window.stardraft.storyBible.entries.setStatus(entry.id, entry.version, 'void'), '已作废并归档。')}>作废</button></> : <button className="btn btn-secondary btn-small" disabled={busy} onClick={() => void runAction(() => window.stardraft.storyBible.entries.setStatus(entry.id, entry.version, 'restore'), '已恢复为已确认。')}>恢复</button>}
      <button className="btn btn-ghost btn-small" onClick={() => void loadHistory()}>{history === null ? '查看修订历史' : '收起修订历史'}</button>
    </div>
    {history !== null ? <div className="sb-history"><p className="field-help">共 {history.length} 条已保存版本（旧值不会被覆盖）。</p>{history.map((item) => <p key={item.id} className="field-help">v{item.version} · {ACTOR_LABEL[item.actorKind] ?? item.actorKind} · {new Date(item.changedAt).toLocaleString('zh-CN')} · 变更：{Object.keys(item.changedFields).join('、') || '（无字段差异）'}</p>)}</div> : null}
  </article>
}

function CommitmentCard({ commitment, chapters, busy, runAction }: { commitment: StoryCommitmentView; chapters: Array<{ id: string; title: string }>; busy: boolean; runAction: RunAction }): React.JSX.Element {
  const [trackingState, setTrackingState] = useState(commitment.trackingState)
  const [expectedFrom, setExpectedFrom] = useState(commitment.expectedFromChapterId ?? '')
  const [expectedTo, setExpectedTo] = useState(commitment.expectedToChapterId ?? '')
  const [lastProgress, setLastProgress] = useState(commitment.lastProgressChapterId ?? '')
  const [resolvedChapter, setResolvedChapter] = useState(commitment.resolvedChapterId ?? '')
  const [reason, setReason] = useState(commitment.reason)
  const [kind, setKind] = useState<'progress' | 'resolved'>('progress')
  const [quote, setQuote] = useState('')
  useEffect(() => {
    setTrackingState(commitment.trackingState)
    setExpectedFrom(commitment.expectedFromChapterId ?? '')
    setExpectedTo(commitment.expectedToChapterId ?? '')
    setLastProgress(commitment.lastProgressChapterId ?? '')
    setResolvedChapter(commitment.resolvedChapterId ?? '')
    setReason(commitment.reason)
  }, [commitment])
  const save = (): Promise<boolean> => runAction(() => window.stardraft.storyBible.commitments.save({
    threadId: commitment.threadId, trackingState, expectedFromChapterId: expectedFrom === '' ? null : expectedFrom,
    expectedToChapterId: expectedTo === '' ? null : expectedTo, lastProgressChapterId: lastProgress === '' ? null : lastProgress,
    resolvedChapterId: resolvedChapter === '' ? null : resolvedChapter, reason,
  }), '回收追踪设置已保存。')
  const addEvidence = async (): Promise<void> => {
    const ok = await runAction(() => window.stardraft.storyBible.commitments.addEvidence({ threadId: commitment.threadId, chapterId: lastProgress || resolvedChapter || chapters[0]?.id || '', quoteText: quote, kind }), '已添加并校验推进/回收证据。')
    if (ok) setQuote('')
  }
  const evidenceChapter = kind === 'resolved' ? (resolvedChapter || chapters[0]?.id || '') : (lastProgress || chapters[0]?.id || '')
  return <article className="sb-item sb-editor-card">
    <div className="sb-row sb-editor-card-head">
      <strong>{commitment.name}</strong>
      <span className="sb-badge">{commitment.type === 'foreshadowing' ? '伏笔' : '情节线'} · {LEGACY_STATUS_LABEL[commitment.legacyStatus] ?? commitment.legacyStatus}</span>
      <span className="sb-badge">回收追踪：{TRACKING_LABEL[commitment.trackingState]}</span>
    </div>
    <p className="field-help"><span>关联章节 {commitment.chapterCount} 个</span>{commitment.trackingState === 'tracking' && commitment.expectedToChapterId === null ? ' · 未设预期截止章：不判逾期' : ''}{commitment.evidence.length === 0 ? ' · 尚无回收/推进证据' : ' · 证据 ' + commitment.evidence.length + ' 条'}</p>
    <div className="sb-field-grid">
      <div className="sb-field">
        <label className="field-label" htmlFor={`sb-commit-state-${commitment.threadId}`}>追踪状态</label>
        <select id={`sb-commit-state-${commitment.threadId}`} className="select" value={trackingState} onChange={(e) => setTrackingState(e.target.value as StoryCommitmentView['trackingState'])}>{Object.entries(TRACKING_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
      </div>
      <div className="sb-field">
        <label className="field-label" htmlFor={`sb-commit-from-${commitment.threadId}`}>预期回收起始章（可不设）</label>
        <select id={`sb-commit-from-${commitment.threadId}`} className="select" value={expectedFrom} onChange={(e) => setExpectedFrom(e.target.value)}><option value="">未设</option>{chapters.map((chapter) => <option key={chapter.id} value={chapter.id}>{chapter.title}</option>)}</select>
      </div>
      <div className="sb-field">
        <label className="field-label" htmlFor={`sb-commit-to-${commitment.threadId}`}>预期回收截止章（含；不设则不判逾期）</label>
        <select id={`sb-commit-to-${commitment.threadId}`} className="select" value={expectedTo} onChange={(e) => setExpectedTo(e.target.value)}><option value="">未设</option>{chapters.map((chapter) => <option key={chapter.id} value={chapter.id}>{chapter.title}</option>)}</select>
      </div>
      <div className="sb-field">
        <label className="field-label" htmlFor={`sb-commit-progress-${commitment.threadId}`}>最近推进章</label>
        <select id={`sb-commit-progress-${commitment.threadId}`} className="select" value={lastProgress} onChange={(e) => setLastProgress(e.target.value)}><option value="">未记录</option>{chapters.map((chapter) => <option key={chapter.id} value={chapter.id}>{chapter.title}</option>)}</select>
      </div>
      <div className="sb-field">
        <label className="field-label" htmlFor={`sb-commit-resolved-${commitment.threadId}`}>回收章</label>
        <select id={`sb-commit-resolved-${commitment.threadId}`} className="select" value={resolvedChapter} onChange={(e) => setResolvedChapter(e.target.value)}><option value="">未指定</option>{chapters.map((chapter) => <option key={chapter.id} value={chapter.id}>{chapter.title}</option>)}</select>
      </div>
      <div className="sb-field sb-field-wide">
        <label className="field-label" htmlFor={`sb-commit-reason-${commitment.threadId}`}>延期/放弃/回收说明</label>
        <input id={`sb-commit-reason-${commitment.threadId}`} className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="例如：本卷暂不回收，已与编辑确认延后。" />
      </div>
    </div>
    <div className="sb-editor-actions"><button className="btn btn-primary" disabled={busy} onClick={() => void save()}>保存回收追踪设置</button></div>
    <div className="sb-subcard">
      <h4 className="sb-subcard-title">推进与回收证据 · {commitment.evidence.length} 条</h4>
      {commitment.evidence.length === 0
        ? <p className="field-help">尚无推进或回收证据。可按下方类型补录逐字原文。</p>
        : <div className="sb-evidence-items">{commitment.evidence.map((item) => <div key={item.id} className="sb-quote">{item.quoteText}<small> · {item.chapterTitle} · {item.kind === 'resolved' ? '回收证据' : '推进证据'} · {item.evidenceCurrent ? '来源有效' : '来源已变更/不可用'}</small> <button className="btn btn-ghost btn-small btn-text-danger" aria-label={`移除「${commitment.name}」的推进/回收证据`} disabled={busy} onClick={() => void runAction(() => window.stardraft.storyBible.commitments.removeEvidence(item.id), '已移除推进/回收证据，未改动正文。')}>移除证据</button></div>)}</div>}
      <div className="sb-field-grid">
        <div className="sb-field">
          <label className="field-label" htmlFor={`sb-commit-kind-${commitment.threadId}`}>新增证据类型</label>
          <select id={`sb-commit-kind-${commitment.threadId}`} className="select" value={kind} onChange={(e) => setKind(e.target.value as 'progress' | 'resolved')}><option value="progress">推进证据</option><option value="resolved">回收证据</option></select>
        </div>
        <div className="sb-field sb-field-wide">
          <label className="field-label" htmlFor={`sb-commit-quote-${commitment.threadId}`}>新增证据原文（须逐字来自 {chapters.find((chapter) => chapter.id === evidenceChapter)?.title ?? '所选章节'}）</label>
          <textarea id={`sb-commit-quote-${commitment.threadId}`} className="textarea" rows={2} value={quote} onChange={(e) => setQuote(e.target.value)} disabled={evidenceChapter === ''} />
        </div>
      </div>
      <div className="sb-editor-actions"><button className="btn btn-secondary btn-small" disabled={busy || quote.trim() === '' || evidenceChapter === ''} onClick={() => void addEvidence()}>添加推进/回收证据</button></div>
    </div>
  </article>
}

function TimelineCard({ event, chapters, busy, runAction }: { event: TimelineEvent; chapters: Array<{ id: string; title: string }>; busy: boolean; runAction: RunAction }): React.JSX.Element {
  const [timeKind, setTimeKind] = useState<TimelineTimeKind>(event.timeKind)
  const [roles, setRoles] = useState<Record<string, TimelineNarrativeRole>>(() => Object.fromEntries(event.chapterRoles.map((role) => [role.chapterId, role.narrativeRole])))
  const rolesSignature = event.chapterRoles.map((role) => `${role.chapterId}:${role.narrativeRole}`).join('|')
  useEffect(() => {
    setTimeKind(event.timeKind)
    setRoles(Object.fromEntries(event.chapterRoles.map((role) => [role.chapterId, role.narrativeRole])))
    // Refresh returns a fresh row object with the same updatedAt; do not wipe an in-progress local edit for it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [event.id, event.updatedAt, event.timeKind, rolesSignature])
  const title = (id: string): string => chapters.find((chapter) => chapter.id === id)?.title ?? '已删除/未知章节'
  const save = (): Promise<boolean> => runAction(() => window.stardraft.settingLibrary.updateTimelineEvent({
    eventId: event.id, title: event.title, timeLabel: event.timeLabel, description: event.description, chapterIds: event.chapterIds,
    timeKind, chapterRoles: event.chapterIds.map((id) => ({ chapterId: id, narrativeRole: roles[id] ?? 'present' })),
  }), '时间线设置已保存。')
  return <article className="sb-item sb-editor-card">
    <div className="sb-row sb-editor-card-head">
      <strong>{event.title}</strong>
      <span className="sb-badge">{event.timeLabel.trim() === '' ? '故事时间未定' : event.timeLabel}</span>
      <span className="sb-badge">时间类型：{TIME_KIND_LABEL[event.timeKind]}</span>
      {event.description.trim().length > 0 ? <MarkdownPreviewButton source={event.description} title="事件描述" className="btn btn-ghost btn-small sb-head-action" /> : null}
    </div>
    <p className="sb-editor-description">{event.description || '暂无描述'}</p>
    <p className="field-help">关联章节 {event.chapterIds.length} 个{event.chapterIds.length > 0 ? '：' + event.chapterIds.map(title).join('、') : ''}</p>
    <div className="sb-field-grid">
      <div className="sb-field">
        <label className="field-label" htmlFor={`sb-time-kind-${event.id}`}>故事时间类型</label>
        <select id={`sb-time-kind-${event.id}`} className="select" value={timeKind} onChange={(e) => setTimeKind(e.target.value as TimelineTimeKind)}>{(Object.keys(TIME_KIND_LABEL) as TimelineTimeKind[]).map((kind) => <option key={kind} value={kind}>{TIME_KIND_LABEL[kind]}</option>)}</select>
      </div>
      {event.chapterIds.map((chapterId) => <div key={chapterId} className="sb-field">
        <label className="field-label" htmlFor={`sb-role-${event.id}-${chapterId}`}>事件「{event.title}」在「{title(chapterId)}」的叙述角色</label>
        <select id={`sb-role-${event.id}-${chapterId}`} className="select" value={roles[chapterId] ?? 'present'} onChange={(e) => setRoles({ ...roles, [chapterId]: e.target.value as TimelineNarrativeRole })}>{(Object.keys(NARRATIVE_ROLE_LABEL) as TimelineNarrativeRole[]).map((role) => <option key={role} value={role}>{NARRATIVE_ROLE_LABEL[role]}</option>)}</select>
      </div>)}
    </div>
    <div className="sb-editor-actions"><button className="btn btn-primary btn-small" disabled={busy} onClick={() => void save()}>保存时间线设置</button></div>
  </article>
}

function SummaryCard({ summary, busy, runAction }: { summary: StorySummaryView; busy: boolean; runAction: RunAction }): React.JSX.Element {
  const [edit, setEdit] = useState(summary.content)
  const [editingOpen, setEditingOpen] = useState(false)
  useEffect(() => { setEdit(summary.content) }, [summary.content, summary.updatedAt])
  const label = summary.status === 'draft' ? 'AI 草稿' : summary.status === 'confirmed' ? '已确认' : '历史版本'
  return <article className="sb-item sb-editor-card sb-summary-card">
    <div className="sb-row sb-editor-card-head"><strong>{summary.targetTitle} · {label}</strong>{summary.stale ? <span className="sb-badge warn">可能过期：正文或顺序已变化</span> : null}</div>
    <p className="sb-summary-content">{summary.content}</p>
    {summary.origin === 'ai' ? <p className="field-help">AI 草稿来源：{summary.providerName ?? '模型服务'} · {summary.model ?? '未知模型'}{summary.status === 'draft' ? '；采用前不会覆盖已确认摘要。' : ''}</p> : null}
    {summary.status === 'draft' ? <div className="sb-editor-actions"><button className="btn btn-primary btn-small" disabled={busy} onClick={() => void runAction(() => window.stardraft.storyBible.summaries.adopt(summary.id), '已采用为已确认摘要。')}>采用为已确认</button><button className="btn btn-ghost btn-small btn-text-danger" disabled={busy} onClick={() => void runAction(() => window.stardraft.storyBible.summaries.deleteDraft(summary.id), '已丢弃摘要草稿。')}>丢弃草稿</button></div> : null}
    {summary.status === 'confirmed' ? <details className="sb-history" open={editingOpen} onToggle={(event) => setEditingOpen(event.currentTarget.open)}><summary>编辑已确认摘要</summary>
      {editingOpen ? <div className="sb-summary-editor">
        <label className="field-label" htmlFor={`sb-summary-edit-${summary.id}`}>编辑摘要：{summary.targetTitle}</label>
        <textarea id={`sb-summary-edit-${summary.id}`} className="textarea" rows={3} value={edit} onChange={(e) => setEdit(e.target.value)} />
        <div className="field-actions">
          <MarkdownPreviewButton source={edit} title="摘要" />
        </div>
        <div className="sb-editor-actions"><button className="btn btn-secondary btn-small" disabled={busy || edit.trim() === ''} onClick={() => void runAction(() => window.stardraft.storyBible.summaries.save({ id: summary.id, workId: summary.workId, targetKind: summary.targetKind, targetId: summary.targetId, content: edit }), '摘要已更新。')}>保存摘要修改</button></div>
      </div> : null}
    </details> : null}
  </article>
}

function ChapterScopePicker({ volumes, selectedIds, activeChapterId, disabled, onChange }: {
  volumes: WorkTree['volumes']; selectedIds: string[]; activeChapterId: string | null; disabled: boolean; onChange: (ids: string[]) => void
}): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const allChapters = useMemo(() => volumes.flatMap((volume) => volume.chapters), [volumes])
  const allIds = useMemo(() => allChapters.map((chapter) => chapter.id), [allChapters])
  const selectedSet = new Set(selectedIds)
  const normalized = query.trim().toLowerCase()
  const filteredVolumes = volumes.map((volume) => ({
    volume,
    chapters: normalized === '' ? volume.chapters : volume.chapters.filter((chapter) => chapter.title.toLowerCase().includes(normalized) || volume.title.toLowerCase().includes(normalized)),
  })).filter((item) => item.chapters.length > 0)
  const selectedChars = allChapters.reduce((sum, chapter) => selectedSet.has(chapter.id) ? sum + chapter.wordCount : sum, 0)
  const canCurrent = activeChapterId !== null && allIds.includes(activeChapterId)
  const currentSelected = canCurrent && selectedIds.length === 1 && selectedIds[0] === activeChapterId
  const allSelected = allIds.length > 0 && selectedIds.length === allIds.length
  const close = (): void => { setOpen(false); setQuery('') }
  const toggle = (chapterId: string): void => onChange(selectedSet.has(chapterId) ? selectedIds.filter((id) => id !== chapterId) : [...selectedIds, chapterId])
  const toggleChapters = (chapters: WorkTree['volumes'][number]['chapters']): void => {
    const ids = chapters.map((chapter) => chapter.id)
    onChange(ids.every((id) => selectedSet.has(id)) ? selectedIds.filter((id) => !ids.includes(id)) : [...new Set([...selectedIds, ...ids])])
  }
  return <section className="sb-scope-bar" aria-label="章节范围">
    <div className="sb-scope-summary">
      <span className="sb-scope-kicker">审查 / 抽取范围</span>
      <strong>已选 {selectedIds.length} 章</strong>
      <span className="sb-scope-meta">约 {selectedChars.toLocaleString('zh-CN')} 字</span>
      {currentSelected ? <span className="sb-badge sb-scope-tag">当前章</span> : allSelected ? <span className="sb-badge sb-scope-tag">全部章节</span> : selectedIds.length === 0 ? <span className="sb-badge sb-warn">尚未选章</span> : null}
    </div>
    <div className="sb-scope-controls">
      <button type="button" className={`btn btn-secondary btn-small${currentSelected ? ' is-selected' : ''}`} disabled={disabled || !canCurrent} onClick={() => { if (activeChapterId !== null) { onChange([activeChapterId]); close() } }}>当前章</button>
      <button type="button" className={`btn btn-secondary btn-small${allSelected ? ' is-selected' : ''}`} disabled={disabled || allIds.length === 0} onClick={() => { onChange(allIds); close() }}>全部章节</button>
      <button type="button" className="btn btn-secondary btn-small" disabled={disabled || allIds.length === 0} aria-expanded={open} aria-haspopup="dialog" onClick={() => { if (open) close(); else setOpen(true) }}>选择章节</button>
    </div>
    {open ? <div className="sb-scope-popover" role="dialog" aria-label="选择章节范围">
      <div className="sb-scope-popover-head">
        <div><strong>选择章节范围</strong><span>已选 {selectedIds.length} / {allIds.length} 章</span></div>
        <button type="button" className="btn btn-secondary btn-small" onClick={close}>完成</button>
      </div>
      <input className="input" type="search" aria-label="筛选章节范围" placeholder="搜索章节或卷名…" value={query} onChange={(event) => setQuery(event.target.value)} autoFocus />
      <div className="sb-scope-volume-list">
        {filteredVolumes.length === 0 ? <div className="sb-empty">没有匹配的章节。</div> : filteredVolumes.map(({ volume, chapters: visibleChapters }) => {
          const allIn = visibleChapters.every((chapter) => selectedSet.has(chapter.id))
          const someIn = visibleChapters.some((chapter) => selectedSet.has(chapter.id))
          return <section key={volume.id} className="sb-scope-volume">
            <div className="sb-scope-volume-head">
              <label className="cc-check-label"><input type="checkbox" checked={allIn} ref={(element) => { if (element !== null) element.indeterminate = someIn && !allIn }} onChange={() => toggleChapters(visibleChapters)} /><strong>{volume.title}</strong></label>
              <span className="cc-muted">{visibleChapters.filter((chapter) => selectedSet.has(chapter.id)).length}/{visibleChapters.length}</span>
            </div>
            <div className="sb-scope-chapter-list">{visibleChapters.map((chapter) => <label key={chapter.id} className="cc-check-label sb-scope-chapter"><input type="checkbox" checked={selectedSet.has(chapter.id)} onChange={() => toggle(chapter.id)} /><span>{chapter.title}</span></label>)}</div>
          </section>
        })}
      </div>
      <p className="field-help">这四个入口共用此范围：从正文抽取、AI 辅助审查、运行本地审查、运行伏笔审查。范围越大，AI 请求与耗时越多。</p>
    </div> : null}
  </section>
}

export function StoryBibleView({ workId, tree, activeChapterId, refreshToken = 0 }: Props): React.JSX.Element {
  const [tab, setTab] = useState<Tab>('overview')
  const [overview, setOverview] = useState<StoryOverview | null>(null)
  const [entries, setEntries] = useState<StoryEntryView[]>([])
  const [proposals, setProposals] = useState<StoryProposalView[]>([])
  const [reports, setReports] = useState<StoryReportView[]>([])
  const [summaries, setSummaries] = useState<StorySummaryView[]>([])
  const [voices, setVoices] = useState<StoryVoiceProfileView[]>([])
  const [timeline, setTimeline] = useState<TimelineEvent[]>([])
  const [commitments, setCommitments] = useState<StoryCommitmentView[]>([])
  const [entities, setEntities] = useState<SettingEntitySummary[]>([])
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [showForm, setShowForm] = useState(false)
  const [editing, setEditing] = useState<StoryEntryView | null>(null)
  const [entryQuery, setEntryQuery] = useState('')
  const [summaryText, setSummaryText] = useState('')
  const [voiceText, setVoiceText] = useState('')
  const [sampleQuote, setSampleQuote] = useState('')
  const [activeRun, setActiveRun] = useState<StoryRunView | null>(null)
  const [pendingRun, setPendingRun] = useState<StoryRunPrepareView | null>(null)
  const [providerConfig, setProviderConfig] = useState<CreationProviderConfig | null>(null)
  const [selected, setSelected] = useState<string[]>([])
  const refreshSeq = useRef(0)
  const lastEditedIdRef = useRef<string | null>(null)
  const chapters = useMemo(() => tree.volumes.flatMap((volume) => volume.chapters), [tree])
  const allChapterIds = useMemo(() => chapters.map((chapter) => chapter.id), [chapters])
  const [scopeIds, setScopeIds] = useState<string[]>(() => activeChapterId !== null && allChapterIds.includes(activeChapterId) ? [activeChapterId] : allChapterIds)
  const scopeWorkIdRef = useRef(workId)
  useEffect(() => {
    if (scopeWorkIdRef.current !== workId) {
      scopeWorkIdRef.current = workId
      setScopeIds(activeChapterId !== null && allChapterIds.includes(activeChapterId) ? [activeChapterId] : allChapterIds)
      return
    }
    setScopeIds((previous) => {
      const valid = previous.filter((id) => allChapterIds.includes(id))
      return valid.length === previous.length ? previous : valid
    })
  }, [workId, activeChapterId, allChapterIds])

  const refresh = useCallback(async (): Promise<void> => {
    // A refresh started before a save must never overwrite the newer state when it resolves later.
    const seq = ++refreshSeq.current
    const [o, e, p, r, s, v, t, c] = await Promise.all([
      window.stardraft.storyBible.overview(workId), window.stardraft.storyBible.entries.list(workId), window.stardraft.storyBible.proposals.list(workId, 'all'),
      window.stardraft.storyBible.reports.list(workId), window.stardraft.storyBible.summaries.list(workId), window.stardraft.storyBible.voice.list(workId),
      window.stardraft.settingLibrary.listTimeline(workId), window.stardraft.storyBible.commitments.list(workId),
    ])
    if (seq !== refreshSeq.current) return
    if (!o.ok) { setError(errorText(o.error)); return }
    setOverview(o.data); setEntries(e.ok ? e.data : []); setProposals(p.ok ? p.data : []); setReports(r.ok ? r.data : []); setSummaries(s.ok ? s.data : []); setVoices(v.ok ? v.data : []); setTimeline(t.ok ? t.data : []); setCommitments(c.ok ? c.data : [])
    const ent = await window.stardraft.settingLibrary.listEntities(workId)
    if (seq === refreshSeq.current && ent.ok) setEntities(ent.data)
  }, [workId])
  useEffect(() => { void refresh() }, [refresh, tab, refreshToken])
  useEffect(() => {
    // 保存或取消后回到刚改过的那一条，避免列表重新渲染后把读者丢到别处。
    if (showForm) return
    const id = lastEditedIdRef.current
    if (id === null) return
    lastEditedIdRef.current = null
    document.getElementById(`sb-entry-${id}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [showForm, entries])
  useEffect(() => window.stardraft.storyBible.runs.onEvent((run) => { if (run.workId === workId) { setActiveRun(run); if (run.status !== 'running') void refresh() } }), [workId, refresh])
  const loadProviderConfig = useCallback(async (): Promise<void> => {
    const res = await window.stardraft.storyBible.providers.get()
    if (res.ok) setProviderConfig(res.data)
  }, [])
  useEffect(() => { void loadProviderConfig() }, [loadProviderConfig])
  const switchProvider = async (value: string): Promise<void> => {
    const res = await window.stardraft.storyBible.providers.setTask(value === '' ? null : value)
    if (!res.ok) { setError(errorText(res.error)); return }
    setNotice(value === '' ? '故事圣经已改为跟随全局默认服务商。' : '已切换故事圣经使用的服务商；之后每次运行都用它。')
    await loadProviderConfig()
  }

  const act = async (task: () => Promise<ActionResult>, success: string): Promise<boolean> => {
    setBusy(true); setError(null); setNotice(null)
    try {
      const result = await task()
      if (!result.ok) { setError(errorText(result.error ?? { message: '操作失败。' })); return false }
      setNotice(success); await refresh(); return true
    } finally { setBusy(false) }
  }
  const resolveProposalSelection = async (ids: string[], decision: 'accept' | 'reject', success: string): Promise<void> => {
    const ok = await act(() => window.stardraft.storyBible.proposals.resolve(ids, decision), success)
    if (ok) setSelected((current) => current.filter((id) => !ids.includes(id)))
  }
  const saveEntry = async (input: StoryEntryInput, original: StoryEntryView | null): Promise<void> => {
    const ok = await act(() => original === null ? window.stardraft.storyBible.entries.create(input) : window.stardraft.storyBible.entries.update(original.id, original.version, input), original === null ? '已保存并确认到故事圣经。' : '已保存故事记忆修改。')
    if (ok) { setShowForm(false); setEditing(null) }
  }
  const openEntryForm = (entry: StoryEntryView | null): void => {
    setTab('entries')
    setEditing(entry)
    setShowForm(true)
    lastEditedIdRef.current = entry?.id ?? null
  }
  const closeEntryForm = (): void => {
    setShowForm(false)
    setEditing(null)
  }
  const runLocal = async (skill: 'continuity-auditor' | 'thread-auditor' = 'continuity-auditor'): Promise<void> => {
    if (scopeIds.length === 0) { setError('请先在上方选择至少一章作为操作范围。'); return }
    await act(() => window.stardraft.storyBible.audit.run(workId, scopeIds, skill), skill === 'thread-auditor' ? '情节线与伏笔审查完成，报告已保存。' : '本地规则检查完成，报告已保存。')
    setTab('reports')
  }
  const currentIds = (skill: 'canon-extractor' | 'continuity-auditor' | 'memory-steward'): string[] => {
    if (skill === 'memory-steward') return activeChapterId !== null && chapters.some((chapter) => chapter.id === activeChapterId) ? [activeChapterId] : chapters.length === 1 ? [chapters[0]!.id] : []
    return scopeIds
  }
  const prepareRun = async (skill: 'canon-extractor' | 'continuity-auditor' | 'memory-steward'): Promise<void> => {
    if (busy || activeRun?.status === 'running') return
    setError(null); setNotice(null); setPendingRun(null)
    const ids = currentIds(skill)
    if (ids.length === 0) { setError(skill === 'memory-steward' ? '生成卷摘要时请选择该卷的全部章节，或先在写作视图选中一章。' : '请先在上方选择至少一章作为操作范围。'); return }
    if (skill === 'continuity-auditor' && !reports.some((report) => report.mode === 'local' && report.skill === 'continuity-auditor')) {
      const audit = await window.stardraft.storyBible.audit.run(workId, ids, 'continuity-auditor')
      if (!audit.ok) { setError(audit.error.message); return }
    }
    const prepared = await window.stardraft.storyBible.runs.prepare({ workId, skill, chapterIds: ids, useAi: true })
    if (!prepared.ok) { setError(prepared.error.message); return }
    setPendingRun(prepared.data)
  }
  const confirmRun = async (): Promise<void> => {
    if (pendingRun === null) return
    setError(null); setNotice(null)
    const result = await window.stardraft.storyBible.runs.start({ token: pendingRun.token })
    if (!result.ok) { setError(result.error.message); setPendingRun(null); return }
    setPendingRun(null); setActiveRun(result.data); setNotice('故事圣经任务已开始；只读取所选范围，不改正文。')
  }
  const findingAction = async (finding: StoryFindingView, status: 'open' | 'handled' | 'ignored' | 'false_positive'): Promise<void> => {
    await act(() => window.stardraft.storyBible.findings.updateStatus(finding.id, status, ''), '已记录你的处理状态。')
  }
  const pendingProposals = proposals.filter((proposal) => proposal.status === 'pending')
  const localReports = reports.filter((report) => report.mode === 'local')
  const topReport = localReports.find((report) => report.skill === 'continuity-auditor') ?? localReports[0] ?? null
  const visibleEntries = entries.filter((entry) => entryQuery.trim() === '' || `${entry.statement} ${entry.subjectName ?? ''} ${entry.predicateKey} ${entry.kind}`.includes(entryQuery.trim()))
  const activeIndex = chapters.findIndex((chapter) => chapter.id === activeChapterId)
  const currentEntries = activeIndex < 0 ? [] : entries.filter((entry) => {
    if (entry.status === 'void' || !entry.evidence.some((item) => item.evidenceCurrent)) return false
    if (entry.kind === 'observation') return entry.scopeFromChapterId === activeChapterId
    if (entry.scopeFromChapterId === null) return false
    const from = chapters.findIndex((chapter) => chapter.id === entry.scopeFromChapterId)
    const to = entry.scopeToChapterId === null ? chapters.length : chapters.findIndex((chapter) => chapter.id === entry.scopeToChapterId)
    return from >= 0 && from <= activeIndex && (entry.scopeToChapterId === null || (to >= 0 && activeIndex < to))
  })
  const statusLabel = (run: StoryRunView): string => run.status === 'completed' ? '已完成' : run.status === 'cancelled' ? '已取消' : run.status === 'failed' ? '失败' : '运行中'
  const editingListed = editing !== null && visibleEntries.some((entry) => entry.id === editing.id)
  const showTopForm = showForm && (editing === null || !editingListed)
  const providerOptions = providerConfig?.options ?? []
  const globalProviderOption = providerOptions.find((option) => option.id === providerConfig?.globalProviderId) ?? null
  const providerLocked = busy || activeRun?.status === 'running'

  return <main className="story-bible-page" aria-label="故事圣经">
    <header className="sb-head"><div><h1>故事圣经</h1><p>可信的事实、随章节变化的状态与有证据的审查；AI 只提议，你确认才算数。</p></div>
      <div className="sb-head-actions">
        <button className="btn btn-secondary" onClick={() => openEntryForm(null)}>新增故事记忆</button>
        <button className="btn btn-secondary" disabled={busy || activeRun?.status === 'running'} onClick={() => void prepareRun('canon-extractor')}>从正文抽取</button>
        <button className="btn btn-secondary" disabled={busy || activeRun?.status === 'running'} onClick={() => void prepareRun('continuity-auditor')}>AI 辅助审查</button>
        <button className="btn btn-primary" disabled={busy} onClick={() => void runLocal('continuity-auditor')}>运行本地审查</button>
        <button className="btn btn-secondary" disabled={busy} onClick={() => void runLocal('thread-auditor')}>运行伏笔审查</button>
      </div>
    </header>
    <ChapterScopePicker volumes={tree.volumes} selectedIds={scopeIds} activeChapterId={activeChapterId} disabled={busy || activeRun?.status === 'running'} onChange={(ids) => { setScopeIds(ids); setPendingRun(null) }} />
    {overview !== null ? <div className="sb-summary" aria-label="故事圣经状态摘要"><span>已确认 {overview.confirmed}</span><span>已锁定 {overview.locked}</span><span>待确认 {overview.pending}</span><span>未处理硬矛盾 {overview.hardOpen}</span><span>风险 {overview.riskOpen}</span><span>章节 {overview.totalChapters}</span><span>摘要确认 {overview.summaryConfirmed} / 草稿 {overview.summaryDraft} / 过期 {overview.summaryStale}</span></div> : null}
    {error !== null ? <p className="inline-error" role="alert">{error}</p> : null}{notice !== null ? <p className="inline-notice" role="status">{notice}</p> : null}
    {activeRun !== null ? <div className="sb-run" role="status"><span>故事圣经任务：{activeRun.stage}（{activeRun.processed}/{activeRun.total}） · {statusLabel(activeRun)}</span>{activeRun.errorMessage !== null ? <span> · {activeRun.errorMessage}</span> : null}{activeRun.status === 'running' ? <button className="btn btn-secondary btn-small" onClick={() => void window.stardraft.storyBible.runs.cancel(activeRun.id)}>取消任务</button> : null}</div> : null}
    {pendingRun !== null ? <section className="sb-card sb-run-confirm" aria-label="运行确认">
      <h2>确认本次 AI 运行</h2>
      <p>将把 {pendingRun.chapterCount} 章（约 {pendingRun.totalChars} 字）发送给「{pendingRun.providerName} · {pendingRun.model}」，预计 {pendingRun.estimatedRequests} 次模型请求；费用由服务商结算，金额以服务商计费为准。</p>
      <p className="field-help">只读取所选范围；AI 只返回候选、摘要草稿或待核对线索，不会直接修改正文、设定或已确认内容。取消/失败不保存任何新内容，也不会自动重试。</p>
      <div className="sb-row"><button className="btn btn-primary" onClick={() => void confirmRun()}>确认开始</button><button className="btn btn-secondary" onClick={() => setPendingRun(null)}>取消确认</button></div>
    </section> : null}
    <div className="sb-tabs" role="tablist" aria-label="故事圣经页签">{TABS.map((item) => <button key={item.id} role="tab" aria-selected={tab === item.id} className={`sb-tab${tab === item.id ? ' is-active' : ''}`} onClick={() => setTab(item.id)}>{item.label}{item.id === 'pending' && overview !== null && overview.pending > 0 ? ` ${overview.pending}` : ''}{item.id === 'reports' && topReport !== null ? ` ${topReport.findings.filter((finding) => finding.status === 'open' && (finding.severity === 'hard' || finding.severity === 'risk')).length}` : ''}</button>)}</div>


    {tab === 'overview' ? <section className="sb-card sb-overview">
      <h2>从这里开始</h2>
      <p>先建立可信的故事事实，再运行本地规则审查。AI 只能把候选放入「待确认」，不会直接写入。</p>
      <div className="sb-overview-panels">
        <div className="sb-overview-panel">
          <div className="sb-overview-panel-title">当前 AI 服务</div>
          {providerOptions.length > 0 ? (
            <>
              <select
                id="sb-provider-select"
                className="select"
                aria-label="故事圣经用哪个模型"
                value={providerConfig?.taskProviderId ?? ''}
                disabled={providerLocked}
                onChange={(event) => void switchProvider(event.target.value)}
              >
                <option value="">跟随全局默认{globalProviderOption !== null ? `（${globalProviderOption.name} · ${globalProviderOption.model}）` : ''}</option>
                {providerOptions.map((option) => <option key={option.id} value={option.id}>{option.name} · {option.model}</option>)}
              </select>
              <p className="field-help">
                {providerConfig?.taskProviderId === null || providerConfig === null
                  ? '跟随全局默认：就是「AI 助手 → 服务与模板」里标着「当前使用」的那个配置，改它会同时影响故事圣经。'
                  : '已单独指定：只影响故事圣经的 AI 抽取、辅助审查与摘要；其它功能仍按各自配置或全局默认。'}
              </p>
            </>
          ) : <p className="inline-notice">尚未配置 AI 服务。仍可手动维护并运行本地规则；AI 抽取与摘要需先配置模型服务。</p>}
        </div>
        <div className="sb-overview-panel">
          <div className="sb-overview-panel-title">快捷入口</div>
          <div className="sb-row sb-overview-actions">
            <button className="btn btn-secondary" onClick={() => setTab('entries')}>查看故事记忆</button>
            <button className="btn btn-secondary" onClick={() => setTab('summaries')}>查看摘要覆盖</button>
          </div>
          <p className="field-help">故事记忆集中查看人物状态、知识与规则；摘要覆盖用于核对各章摘要是否齐全。</p>
        </div>
      </div>
      <div className="sb-current-memory">
        <div className="sb-current-memory-head">
          <div>
            <h3>当前章可核对的记忆</h3>
            {activeChapterId !== null && chapters[activeIndex] ? <p className="field-help">{chapters[activeIndex]!.title}</p> : null}
          </div>
          <span className="sb-badge">{currentEntries.length} 条可用</span>
        </div>
        {activeChapterId === null
          ? <div className="sb-empty">请先在写作视图选择一章，再回到这里查看「此刻」的已确认状态。</div>
          : currentEntries.length === 0
            ? <div className="sb-empty">当前章没有带有有效原文证据、生效范围覆盖本章的已确认/已锁定条目。未知字段不显示为“没有问题”。</div>
            : <ul className="sb-memory-list">{currentEntries.map((entry) => (
              <li key={entry.id} className="sb-memory-item">
                <div className="sb-memory-main"><strong>{entry.statement}</strong><p className="field-help">{KIND_LABEL[entry.kind] ?? entry.kind} · {entry.scopeFromTitle ?? '未知章节'} 起{entry.scopeToTitle !== null ? `，至 ${entry.scopeToTitle} 前` : ''}</p></div>
                <span className={`sb-badge sb-${entry.status}`}>{entry.status === 'locked' ? '已锁定' : '已确认'}</span>
              </li>
            ))}</ul>}
        <p className="sb-note">这里只显示已确认且有当前有效证据的条目，不发起 AI 请求，也不是自动生成上下文包。</p>
      </div>
    </section> : null}

    {tab === 'pending' ? <section className="sb-card sb-list-tab"><h2>待确认候选</h2><p className="field-help">以下是 AI 候选，尚未写入故事圣经。请核对原文依据后确认；AI 也可能出错。已接受或已拒绝的候选会自动从本列表移除。</p>{pendingProposals.length === 0 ? <div className="sb-empty">当前没有待确认候选。</div> : pendingProposals.map((p) => <article key={p.id} className="sb-item">
      <label><input type="checkbox" checked={selected.includes(p.id)} disabled={p.status !== 'pending'} onChange={(e) => setSelected(e.target.checked ? [...selected, p.id] : selected.filter((id) => id !== p.id))} /> <strong>{KIND_LABEL[p.kind] ?? p.kind} · {p.status === 'pending' ? 'AI 候选' : p.status === 'accepted' ? '已接受' : p.status === 'rejected' ? '已拒绝' : '已过期'}</strong></label>
      <p>{String(p.payload.statement ?? '（此候选类型暂未支持直接入账）')}</p>
      {p.conflict !== null ? <p className="inline-error">待裁决：与已确认/锁定事实冲突，不能直接接受；请核对旧值后再决定拒绝或修改事实。</p> : null}
      {p.evidence.map((ev, i) => <blockquote key={i} className="sb-quote">{ev.quoteText} <small>· {chapters.find((chapter) => chapter.id === ev.chapterId)?.title ?? '来源章节'}</small></blockquote>)}
      {p.status === 'pending' && p.conflict === null ? <div className="sb-row"><button className="btn btn-primary btn-small" disabled={busy} onClick={() => void resolveProposalSelection([p.id], 'accept', '已接受为已确认故事记忆。')}>接受并写入</button><button className="btn btn-secondary btn-small" disabled={busy} onClick={() => void resolveProposalSelection([p.id], 'reject', '已拒绝该候选，未修改事实。')}>拒绝</button></div> : null}
      {p.status === 'pending' && p.conflict !== null ? <div className="sb-row"><button className="btn btn-secondary btn-small" disabled={busy} onClick={() => void resolveProposalSelection([p.id], 'reject', '已保留原有事实并拒绝该候选。')}>拒绝并保留原值</button></div> : null}
    </article>)}{pendingProposals.length > 0 ? <div className="sb-row"><button className="btn btn-secondary" disabled={busy || selected.length === 0 || selected.some((id) => pendingProposals.find((p) => p.id === id)?.conflict != null)} onClick={() => void resolveProposalSelection(selected, 'accept', '已批量接受所选候选。')}>接受已勾选（{selected.length}）</button><button className="btn btn-secondary" disabled={busy || selected.length === 0} onClick={() => void resolveProposalSelection(selected, 'reject', '已批量拒绝所选候选。')}>拒绝已勾选</button></div> : null}</section> : null}

    {tab === 'entries' ? <section className="sb-card"><h2>人物状态、知识与事实规则</h2><p className="field-help">已确认 {entries.filter((entry) => entry.status !== 'void').length} 条（含已锁定；作废条目默认收起）。已锁定的条目不会被 AI 覆盖；修改需先解锁。</p>
      {showTopForm ? <EntryForm key={editing === null ? 'sb-entry-new' : `sb-entry-top-${editing.id}`} workId={workId} chapters={chapters} entities={entities} initial={editing} activeChapterId={activeChapterId} busy={busy} onSave={saveEntry} onCancel={closeEntryForm} /> : null}
      <label className="field-label" htmlFor="sb-entry-filter">筛选故事记忆</label><input id="sb-entry-filter" className="input" value={entryQuery} onChange={(e) => setEntryQuery(e.target.value)} placeholder="按陈述、人物、判定键或类型筛选" />
      {visibleEntries.length === 0 ? <p>{entries.length === 0 ? '还没有可核对的故事记忆。手写录入，或从正文抽取后逐项确认。' : '没有匹配筛选条件的故事记忆。'}</p> : visibleEntries.map((entry) => showForm && editing?.id === entry.id
        ? <EntryForm key={`sb-entry-edit-${entry.id}`} workId={workId} chapters={chapters} entities={entities} initial={entry} activeChapterId={activeChapterId} busy={busy} onSave={saveEntry} onCancel={closeEntryForm} />
        : <EntryCard key={entry.id} entry={entry} busy={busy} runAction={act} onEdit={openEntryForm} />)}
    </section> : null}

    {tab === 'timeline' ? <section className="sb-card">
      <h2>时间线</h2>
      <p className="field-help">故事时间类型与章节叙述角色决定时间线规则；只有明确有序且都标为“当前发生”的事件，才会与叙述顺序比较。倒叙/回忆/提及/相对/未知不会报硬矛盾。</p>
      {timeline.length === 0 ? <div className="sb-empty">还没有时间线事件。可到「设定 → 时间线」添加。</div> : <div className="sb-editor-list">{timeline.map((event) => <TimelineCard key={event.id} event={event} chapters={chapters} busy={busy} runAction={act} />)}</div>}
    </section> : null}

    {tab === 'threads' ? <section className="sb-card">
      <h2>情节线与伏笔</h2>
      <p className="field-help">这里追踪每条情节线或伏笔的回收安排：可设置预期回收窗口、最近推进章、回收章与证据。只有你明确设了截止章，超过它且仍为“推进中”的情节线/伏笔才会被判为风险；未设期限不判逾期。已标记回收但没有当前有效回收证据会提示补证。AI 不会直接修改这些状态。</p>
      {commitments.length === 0 ? <div className="sb-empty">还没有情节线或伏笔。可到「情节线与伏笔」创建。</div> : <div className="sb-editor-list">{commitments.map((commitment) => <CommitmentCard key={commitment.threadId} commitment={commitment} chapters={chapters} busy={busy} runAction={act} />)}</div>}
    </section> : null}

    {tab === 'summaries' ? <section className="sb-card">
      <h2>摘要</h2>
      <p className="field-help">摘要用于帮助回顾，不是事实证据；与已确认事实冲突时请核对原文。手写保存即确认；AI 摘要先成草稿，采用才替换已确认摘要。</p>
      <div className="sb-compose-card">
        <label className="field-label" htmlFor="sb-summary">为当前章手写摘要</label>
        <textarea id="sb-summary" className="textarea" rows={4} value={summaryText} onChange={(e) => setSummaryText(e.target.value)} />
        <div className="sb-editor-actions"><button className="btn btn-primary" disabled={busy || summaryText.trim() === '' || activeChapterId === null} onClick={() => void act(async () => { if (activeChapterId === null) return { ok: false, error: { message: '请先在写作视图选择章节。' } }; const res = await window.stardraft.storyBible.summaries.save({ workId, targetKind: 'chapter', targetId: activeChapterId, content: summaryText }); if (res.ok) setSummaryText(''); return res }, '已保存并确认摘要。')}>保存并确认</button><button className="btn btn-secondary" disabled={busy || activeRun?.status === 'running'} onClick={() => void prepareRun('memory-steward')}>生成 AI 摘要草稿</button></div>
      </div>
      <div className="sb-list-heading"><h3>已保存摘要</h3><span>{summaries.length} 条</span></div>
      {summaries.length === 0 ? <div className="sb-empty">还没有摘要。可以手写当前章摘要，或配置 AI 后生成草稿。</div> : <div className="sb-editor-list">{summaries.map((summary) => <SummaryCard key={summary.id} summary={summary} busy={busy} runAction={act} />)}</div>}
    </section> : null}

    {tab === 'voice' ? <section className="sb-card">
      <h2>文风档案</h2>
      <p className="field-help">这些是写作参考，不是不可改的硬规则；本版只维护，不会自动检测或修改正文。</p>
      <div className="sb-editor-list">
        {voices.map((v) => (
          <article className="sb-item sb-editor-card sb-voice-card" key={v.id}>
            <div className="sb-row sb-editor-card-head">
              <strong>{v.name}</strong>
              <span className="sb-badge">文风档案</span>
            </div>
            <p className="sb-editor-description">{v.styleNotes}</p>
            <p className="field-help">{v.scope === 'character' ? '人物口吻' : '叙述文风'} · {v.pov || '未设视角'} · {v.tense || '未设时态'} · {v.samples.length} 条原文样本{v.forbiddenPhrases.length > 0 ? ` · 禁用表达：${v.forbiddenPhrases.join('、')}` : ''}</p>
            {v.samples.length > 0
              ? <div className="sb-subcard">
                <h4 className="sb-subcard-title">原文样本 · {v.samples.length} 条</h4>
                <div className="sb-evidence-items">{v.samples.map((sample) => <div key={sample.id} className="sb-quote">{sample.quoteText}<small> · {sample.chapterTitle}</small> <button className="btn btn-ghost btn-small btn-text-danger" disabled={busy} onClick={() => void act(() => window.stardraft.storyBible.voice.removeSample(sample.id), '已移除文风样段，不改动原章节。')}>移除样段</button></div>)}</div>
              </div>
              : <p className="field-help">还没有原文样本；可在下方粘贴当前章的连续原句。</p>}
          </article>
        ))}
        {voices.length === 0 ? <div className="sb-empty">还没有文风档案。可以先写一段叙述风格或人物口吻说明。</div> : null}
      </div>
      <div className="sb-compose-card sb-voice-compose">
        <label className="field-label" htmlFor="sb-voice">新增叙述文风档案</label>
        <textarea id="sb-voice" className="textarea" rows={3} value={voiceText} onChange={(e) => setVoiceText(e.target.value)} placeholder="如：第一人称与第三人称交替时保持克制；避免通用抒情套话。" />
        <div className="field-actions">
          <MarkdownPreviewButton source={voiceText} title="文风说明" />
        </div>
        <div className="sb-editor-actions"><button className="btn btn-primary" disabled={busy || voiceText.trim() === ''} onClick={() => void act(() => window.stardraft.storyBible.voice.save({ id: null, workId, scope: 'narrative', entityId: null, name: '叙述文风', pov: '', tense: '', styleNotes: voiceText, forbiddenPhrases: [] }), '文风档案已保存。')}>保存文风档案</button></div>
      </div>
      {voices.length > 0 && activeChapterId !== null ? <div className="sb-compose-card sb-voice-compose">
        <label className="field-label" htmlFor="sb-sample">为「{voices[0]!.name}」添加当前章原文样段</label>
        <textarea id="sb-sample" className="textarea" rows={2} value={sampleQuote} onChange={(e) => setSampleQuote(e.target.value)} placeholder="粘贴当前章节中的连续原句，须逐字一致。" />
        <div className="sb-editor-actions"><button className="btn btn-secondary" disabled={busy || sampleQuote.trim() === ''} onClick={() => void act(async () => { const result = await window.stardraft.storyBible.voice.addSample({ profileId: voices[0]!.id, chapterId: activeChapterId, quoteText: sampleQuote, note: '' }); if (result.ok) setSampleQuote(''); return result }, '已添加并校验原文样段。')}>添加原文样段</button></div>
      </div> : null}
    </section> : null}

    {tab === 'reports' ? <section className="sb-card sb-list-tab"><h2>审查报告</h2><p className="field-help">只读取，不改稿。硬矛盾/风险只来自本地确定性规则；AI 线索只标“待核对（AI 线索）”，不进入硬矛盾/风险计数。报告可能漏报，结果仅供核对。</p>
      {reports.length === 0 ? <div className="sb-empty">还没有审查记录。点击「运行本地审查」或「运行伏笔审查」，由规则检查已确认事实与原文证据。</div> : localReports.map((report) => {
        const childTips = reports.filter((item) => item.parentReportId === report.id && item.mode === 'ai_tips')
        const tipFindings = childTips.flatMap((item) => item.findings)
        return <article key={report.id} className="sb-item">
          <div className="sb-row"><strong>{report.skill === 'thread-auditor' ? '伏笔审查' : '连续性审查'} · 本地规则 {report.ruleSetVersion}</strong>{report.stale ? <span className="sb-badge warn">可能过期</span> : <span className="sb-badge">有效</span>}</div>
          <p className="field-help">{new Date(report.createdAt).toLocaleString('zh-CN')} · {report.findings.length} 条发现{report.staleReason !== null ? ` · ${report.staleReason}` : ''}</p>
          {report.findings.length === 0 ? <p>本次检查未发现可由当前规则确认的问题。它不代表故事一定没有问题，也不代表语义检查已经完成。</p> : report.findings.map((finding) => <details key={finding.id} className="sb-finding" open={finding.status === 'open'}>
            <summary><span className={`sb-badge sb-${finding.severity}`}>{SEVERITY_LABEL[finding.severity] ?? finding.severity}</span> {finding.title} {finding.status !== 'open' ? `（${finding.status === 'handled' ? '已处理' : finding.status === 'ignored' ? '已忽略' : '已标记误报'}）` : ''}</summary>
            <p>{finding.explanation}</p>
            <div className="sb-evidence"><div><h4>当前章节证据</h4>{finding.evidence.map((ev, i) => <blockquote key={i} className="sb-quote">{ev.quoteText !== '' ? ev.quoteText : `（章节位置证据：${ev.chapterTitle}）`}<small>· {ev.chapterTitle} {ev.available ? '' : '（来源已变更或不可用）'}</small></blockquote>)}</div><div><h4>设定/前文依据</h4>{finding.basis.map((basis, i) => <div key={i}><p><strong>{basis.label}</strong>：{basis.statement}</p>{(basis.evidence ?? []).map((ev, j) => <blockquote key={j} className="sb-quote">{ev.quoteText}<small>· {ev.chapterTitle} {ev.available ? '' : '（来源已变更或不可用）'}</small></blockquote>)}</div>)}</div></div>
            <p className="field-help">建议：{finding.suggestion}</p>
            <div className="sb-row"><button className="btn btn-secondary btn-small" onClick={() => void findingAction(finding, finding.status === 'handled' ? 'open' : 'handled')}>{finding.status === 'handled' ? '重新打开' : '标记已处理'}</button><button className="btn btn-secondary btn-small" onClick={() => void findingAction(finding, finding.status === 'false_positive' ? 'open' : 'false_positive')}>{finding.status === 'false_positive' ? '取消误报' : '标记误报'}</button><button className="btn btn-ghost btn-small" onClick={() => void findingAction(finding, finding.status === 'ignored' ? 'open' : 'ignored')}>{finding.status === 'ignored' ? '取消忽略' : '忽略'}</button></div>
          </details>)}
          {childTips.length > 0 ? <div className="sb-ai-tips"><h4>待核对（AI 线索，不是结论）</h4>{childTips.map((tipReport) => <p key={tipReport.id} className="field-help">{tipReport.providerName ?? '模型服务'} · {tipReport.model ?? '未知模型'} · {new Date(tipReport.createdAt).toLocaleString('zh-CN')}{tipReport.stale ? ' · 可能过期：内容或故事圣经已修改' : ''}</p>)}{tipFindings.length === 0 ? <p>本次 AI 没有返回可用线索；这不代表不存在问题。</p> : tipFindings.map((finding) => <div key={finding.id} className="sb-tip"><p><span className="sb-badge sb-unverified">待核对（AI 线索）</span> {finding.title}</p><p>{finding.explanation}</p>{finding.evidence.map((ev, i) => <blockquote key={i} className="sb-quote">{ev.quoteText}<small>· {ev.chapterTitle}</small></blockquote>)}{finding.basis.map((basis, i) => <p key={i} className="field-help">{basis.label}：{basis.statement}</p>)}<button className="btn btn-ghost btn-small" onClick={() => void findingAction(finding, finding.status === 'ignored' ? 'open' : 'ignored')}>{finding.status === 'ignored' ? '取消忽略线索' : '忽略线索'}</button></div>)}</div> : null}
        </article>
      })}
    </section> : null}
    {busy ? <p className="field-help" role="status">正在处理…</p> : null}
  </main>
}
