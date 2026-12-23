import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import type { PlotThreadSummary, SettingEntitySummary, WorkTree } from '@shared/types'
import { X } from 'lucide-react'
import type {
  CreationArcPlanGetView, CreationCandidateView, CreationCarryItem, CreationCarryView, CreationChapterPlanGetView,
  CreationContextManifest, CreationContextSourceView, CreationFinalizePreview, CreationMemoryProposalView, CreationPlanProposalView,
  CreationPrepareRequest, CreationPromptPreview, CreationProviderConfig, CreationReviewFindingView, CreationRunPrepared, CreationRunView,
  CreationTokenUsage,
} from '@shared/creation'
import { diffAiText } from '@core/ai-text'
import { SETTING_TYPE_ORDER, settingTypeLabel } from '../lib/settingLabels'
import { ConfirmDialog } from './ConfirmDialog'
import { MarkdownPreviewButton } from './MarkdownFieldPreview'

interface Props { workId: string; tree: WorkTree; activeChapterId: string | null; onDataChanged?: () => void }
export interface ChapterCreationViewHandle { hasDirty(): boolean; discardDirty(): void }
type Tab = 'plan' | 'context' | 'candidates' | 'review' | 'finalize'
type PrepareFn = (request: CreationPrepareRequest) => Promise<void>
type ResultLike<T> = { ok: true; data: T } | { ok: false; error: { message: string } }

const TABS: Array<{ id: Tab; label: string }> = [
  { id: 'plan', label: '① 规划' }, { id: 'context', label: '② 上下文' }, { id: 'candidates', label: '③ 候选稿' },
  { id: 'review', label: '④ 审校' }, { id: 'finalize', label: '⑤ 定稿与承接' },
]
const DEFAULT_BUDGET = 20000
const CANDIDATE_ORIGIN_LABEL: Record<CreationCandidateView['originSkill'], string> = {
  'scene-drafter': 'AI 起草（逐场景）',
  'chapter-drafter': 'AI 起草（整章）',
  'targeted-reviser': '定向修订',
  manual: '作者编辑/粘贴',
  assemble: '组装',
}
const REVIEW_FINDING_STATUS_LABEL: Record<CreationReviewFindingView['status'], string> = {
  open: '待处理',
  handled: '已处理',
  ignored: '已忽略',
  false_positive: '已标误报',
}
const MEMORY_PROPOSAL_KIND_LABEL: Record<string, string> = { summary: '摘要', entry: '故事记忆', timeline: '时间线事件', commitment: '情节线与伏笔' }
const MEMORY_PROPOSAL_OPERATION_LABEL: Record<string, string> = { create: '新增', update: '更新' }
const MEMORY_CONFLICT_LABEL: Record<string, string> = { STALE_TARGET: '目标已变化', STALE_SOURCE: '来源章节已变化', LOCKED_TARGET: '目标已锁定' }
const CARRY_KIND_LABEL: Record<string, string> = { ending: '结尾状态', state: '状态变化', fact: '事实', thread: '活跃伏笔 / 情节线', hook: '结尾钩子', open: '未解决事项' }
const MEMORY_ENTRY_KIND_LABEL: Record<string, string> = { fact: '事实', state: '状态', rule: '规则', knowledge: '知识', observation: '观察' }
const MEMORY_TRACKING_LABEL: Record<string, string> = { tracking: '推进中', resolved: '已回收', abandoned: '已放弃' }
interface MemoryProposalLookups { entities: Record<string, string>; threads: Record<string, string>; chapters: Record<string, string> }
const EMPTY_MEMORY_LOOKUPS: MemoryProposalLookups = { entities: {}, threads: {}, chapters: {} }

function proposalText(value: unknown): string {
  return typeof value === 'string' ? value : typeof value === 'number' ? String(value) : ''
}

function proposalChapterName(lookups: MemoryProposalLookups, value: unknown): string {
  const id = proposalText(value)
  if (id === '') return ''
  return lookups.chapters[id] ?? '已删除或未知章节'
}

function MemoryProposalDetails({ proposal, lookups }: { proposal: CreationMemoryProposalView; lookups: MemoryProposalLookups }): React.JSX.Element {
  const payload = proposal.payload !== null && typeof proposal.payload === 'object' && !Array.isArray(proposal.payload)
    ? proposal.payload as Record<string, unknown>
    : {}
  const rows: Array<{ label: string; value: string }> = []
  const add = (label: string, value: unknown): void => {
    const text = proposalText(value).trim()
    if (text !== '') rows.push({ label, value: text })
  }
  if (proposal.kind === 'summary') {
    add('摘要内容', payload.content)
  } else if (proposal.kind === 'entry') {
    add('记忆类型', MEMORY_ENTRY_KIND_LABEL[proposalText(payload.entryKind)] ?? payload.entryKind)
    add('可读陈述', payload.statement)
    add('判定键', payload.predicateKey)
    add('值 / 命题', payload.valueText)
    const subjectEntityId = proposalText(payload.subjectEntityId)
    if (subjectEntityId !== '') add('关联实体', lookups.entities[subjectEntityId] ?? '未找到对应设定实体')
    add('故事内时间', payload.storyTimeText)
    const from = proposalChapterName(lookups, payload.scopeFromChapterId)
    const to = proposalChapterName(lookups, payload.scopeToChapterId)
    if (from !== '' || to !== '') rows.push({ label: '生效范围', value: `${from || '未知章节'} 起${to === '' ? '' : `，到 ${to} 前（不含）`}` })
    add('备注', payload.notes)
  } else if (proposal.kind === 'timeline') {
    add('事件标题', payload.title)
    add('故事时间', payload.timeLabel)
    add('事件描述', payload.description)
    const chapterIds = Array.isArray(payload.chapterIds) ? payload.chapterIds : []
    if (chapterIds.length > 0) add('关联章节', chapterIds.map((id) => proposalChapterName(lookups, id)).filter(Boolean).join('、'))
  } else if (proposal.kind === 'commitment') {
    const threadId = proposalText(proposal.targetId) || proposalText(payload.threadId)
    if (threadId !== '') add('目标', lookups.threads[threadId] ?? '已删除或未知的情节线/伏笔')
    add('追踪状态', MEMORY_TRACKING_LABEL[proposalText(payload.trackingState)] ?? payload.trackingState)
    add('预期回收起始章', proposalChapterName(lookups, payload.expectedFromChapterId))
    add('预期回收截止章', proposalChapterName(lookups, payload.expectedToChapterId))
    add('最近推进章', proposalChapterName(lookups, payload.lastProgressChapterId))
    add('回收章', proposalChapterName(lookups, payload.resolvedChapterId))
    add('说明', payload.reason)
  }
  return <div className="cc-proposal-view" style={{ display: 'grid', gap: 5, marginTop: 4 }}>
    {rows.length === 0 ? <p className="cc-muted">此提案没有可预览的中文字段。</p> : rows.map((row, index) => (
      <div key={row.label + index} style={{ display: 'grid', gridTemplateColumns: 'minmax(96px, 136px) minmax(0, 1fr)', gap: 10, fontSize: 13, lineHeight: 1.75 }}>
        <span style={{ color: 'var(--color-text-secondary)' }}>{row.label}</span>
        <span style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{row.value}</span>
      </div>
    ))}
    {proposal.evidence.length > 0 ? <div style={{ marginTop: 8 }}>
      <div className="cc-muted">原文依据</div>
      {proposal.evidence.map((evidence, index) => (
        <blockquote key={evidence.chapterId + index} className="sb-quote">
          {evidence.quote}
          <small> · {proposalChapterName(lookups, evidence.chapterId)}</small>
        </blockquote>
      ))}
    </div> : null}
  </div>
}

async function unwrap<T>(promise: Promise<ResultLike<T>>): Promise<T> {
  const result = await promise
  if (!result.ok) throw new Error(result.error.message)
  return result.data
}

function textLines(value: string): string[] {
  return value.split(/\r?\n/).map((item) => item.trim()).filter(Boolean)
}

function threadsToText(threads: Array<{ threadId: string; intent: 'advance' | 'resolve'; note?: string }>): string {
  return threads.map((item) => `${item.threadId}${item.intent === 'resolve' ? '|resolve' : ''}${item.note ? `|${item.note}` : ''}`).join('\n')
}

function parseThreadsText(value: string): Array<{ threadId: string; intent: 'advance' | 'resolve'; note?: string }> {
  return textLines(value).map((line) => {
    const [threadId = '', intent = 'advance', ...rest] = line.split('|')
    const note = rest.join('|').trim()
    return { threadId: threadId.trim(), intent: intent.trim() === 'resolve' ? 'resolve' : 'advance' as 'advance' | 'resolve', ...(note ? { note } : {}) }
  }).filter((item) => item.threadId !== '')
}

function parseOptionalWords(value: string): number | null {
  if (value.trim() === '') return null
  const parsed = Number(value)
  if (!Number.isInteger(parsed) || parsed < 0) throw new Error('预计字数必须是 0 或正整数，或留空。')
  return parsed
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : '操作失败，请重试。'
}

function CcError({ error }: { error: string | null }): React.JSX.Element | null {
  const ref = useRef<HTMLParagraphElement | null>(null)
  useEffect(() => {
    if (error !== null) ref.current?.scrollIntoView({ block: 'center', behavior: 'auto' })
  }, [error])
  return error === null ? null : <p ref={ref} className="inline-error cc-error-flash" role="alert">{error}</p>
}

function ThreadPickerField({ label, value, threads, disabled, onChange }: { label: string; value: string; threads: PlotThreadSummary[]; disabled?: boolean; onChange: (value: string) => void }) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({})
  const selected = parseThreadsText(value)
  const threadById = new Map(threads.map((thread) => [thread.id, thread]))
  const nameOf = (threadId: string): string => threadById.get(threadId)?.name ?? `已删除 / 未知条目（${threadId.slice(0, 8)}…）`
  const close = (): void => { setOpen(false); setQuery('') }
  const commit = (next: Array<{ threadId: string; intent: 'advance' | 'resolve'; note?: string }>): void => onChange(threadsToText(next))
  const toggle = (threadId: string): void => {
    if (selected.some((item) => item.threadId === threadId)) commit(selected.filter((item) => item.threadId !== threadId))
    else commit([...selected, { threadId, intent: 'advance' }])
  }
  const setIntent = (threadId: string, intent: 'advance' | 'resolve'): void => commit(selected.map((item) => item.threadId === threadId ? { ...item, intent } : item))
  const normalized = query.trim().toLowerCase()
  const threadTypeLabel = (thread: PlotThreadSummary): string => thread.type === 'foreshadowing' ? '伏笔' : '情节线'
  const filtered = threads.filter((thread) => normalized === '' || thread.name.toLowerCase().includes(normalized) || threadTypeLabel(thread).includes(normalized))
  const groups = (['plot_thread', 'foreshadowing'] as const).map((type) => ({
    type, label: type === 'foreshadowing' ? '伏笔' : '情节线', items: filtered.filter((thread) => thread.type === type),
  })).filter((group) => group.items.length > 0)
  return (
    <div className="threads-form-field cc-association-field">
      <div className="threads-field-label-row">
        <span className="field-label">{label}</span>
        <button type="button" className="btn btn-secondary btn-small" disabled={disabled} aria-expanded={open} onClick={() => { setOpen((current) => !current); setQuery(''); setCollapsedGroups({}) }}>选择情节线与伏笔（已选 {selected.length}）</button>
      </div>
      {selected.length === 0 ? <p className="cc-muted">尚未选择情节线与伏笔。</p> : (
        <div className="cc-association-selected">
          {selected.map((item) => (
            <div key={item.threadId} className="cc-association-row">
              <span className="thread-chip">{nameOf(item.threadId)}</span>
              <select className="select" aria-label={label + '：' + nameOf(item.threadId) + ' 的处理方式'} value={item.intent} disabled={disabled} onChange={(event) => setIntent(item.threadId, event.target.value as 'advance' | 'resolve')}>
                <option value="advance">推进</option>
                <option value="resolve">回收</option>
              </select>
              <button type="button" className="btn btn-ghost btn-small" disabled={disabled} onClick={() => toggle(item.threadId)}>移除</button>
            </div>
          ))}
        </div>
      )}
      {open ? (
        <div className="cc-association-picker" role="dialog" aria-label={label + '选择器'}>
          <div className="cc-association-toolbar">
            <input className="input cc-association-search" type="search" aria-label={'筛选' + label} placeholder="搜索名称，或按情节线 / 伏笔筛选…" value={query} onChange={(event) => setQuery(event.target.value)} disabled={disabled} />
            <span className="cc-muted">匹配 {filtered.length} / {threads.length}</span>
          </div>
          <div className="cc-association-options">
            {threads.length === 0 ? <p className="cc-muted">还没有情节线或伏笔，请先到「情节线与伏笔」创建。</p> : groups.length === 0 ? <p className="cc-muted">没有匹配的情节线或伏笔。</p> : groups.map((group) => (
              <div key={group.type} className="cc-association-group" role="group" aria-label={group.label + '分组'}>
                <button type="button" className="cc-association-group-head" aria-expanded={!collapsedGroups[group.type]} onClick={() => setCollapsedGroups((previous) => ({ ...previous, [group.type]: !previous[group.type] }))}><span className="cc-association-caret" aria-hidden="true">{collapsedGroups[group.type] ? '▸' : '▾'}</span><span className="cc-association-group-title">{group.label}</span><span className="cc-muted">{group.items.length} 项</span></button>
                {!collapsedGroups[group.type] ? <div className="cc-association-group-items">
                  {group.items.map((thread) => {
                    const current = selected.find((item) => item.threadId === thread.id)
                    return (
                      <div key={thread.id} className="cc-association-option">
                        <label className="cc-check-label">
                          <input type="checkbox" checked={current !== undefined} disabled={disabled} onChange={() => toggle(thread.id)} />
                          <span>{thread.name}</span>
                        </label>
                        {current !== undefined ? <select className="select" aria-label={thread.name + ' 的处理方式'} value={current.intent} disabled={disabled} onChange={(event) => setIntent(thread.id, event.target.value as 'advance' | 'resolve')}><option value="advance">推进</option><option value="resolve">回收</option></select> : null}
                      </div>
                    )
                  })}
                </div> : null}
              </div>
            ))}
          </div>
          <div className="sb-row"><span className="cc-muted">选中后可在每项旁选择推进或回收。</span><button type="button" className="btn btn-secondary btn-small" onClick={close}>完成</button></div>
        </div>
      ) : null}
    </div>
  )
}

function EntityPickerField({ label, value, entities, disabled, onChange }: { label: string; value: string; entities: SettingEntitySummary[]; disabled?: boolean; onChange: (value: string) => void }) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({})
  const selected = value.split(',').map((item) => item.trim()).filter((item) => item.length > 0)
  const entityById = new Map(entities.map((entity) => [entity.id, entity]))
  const nameOf = (entityId: string): string => entityById.get(entityId)?.name ?? `已删除 / 未知实体（${entityId.slice(0, 8)}…）`
  const close = (): void => { setOpen(false); setQuery('') }
  const toggle = (entityId: string): void => {
    const next = selected.includes(entityId) ? selected.filter((id) => id !== entityId) : [...selected, entityId]
    onChange(next.join(','))
  }
  const normalized = query.trim().toLowerCase()
  const matches = (entity: SettingEntitySummary): boolean => normalized === '' || entity.name.toLowerCase().includes(normalized) ||
    settingTypeLabel(entity.type).toLowerCase().includes(normalized) ||
    entity.aliases.some((alias) => alias.toLowerCase().includes(normalized)) ||
    entity.tags.some((tag) => tag.toLowerCase().includes(normalized))
  const groups = SETTING_TYPE_ORDER.map((type) => ({ type, label: settingTypeLabel(type), items: entities.filter((entity) => entity.type === type && matches(entity)) })).filter((group) => group.items.length > 0)
  const matchedCount = entities.filter(matches).length
  return (
    <div className="threads-form-field cc-association-field">
      <div className="threads-field-label-row">
        <span className="field-label">{label}</span>
        <button type="button" className="btn btn-secondary btn-small" disabled={disabled} aria-expanded={open} onClick={() => { setOpen((current) => !current); setQuery(''); setCollapsedGroups({}) }}>选择设定实体（已选 {selected.length}）</button>
      </div>
      {selected.length === 0 ? <p className="cc-muted">尚未关联设定实体。</p> : (
        <div className="cc-association-selected">
          {selected.map((entityId) => (
            <span key={entityId} className="thread-chip">{nameOf(entityId)}<button type="button" className="thread-chip-remove" aria-label={'移除设定实体：' + nameOf(entityId)} disabled={disabled} onClick={() => toggle(entityId)}><X size={12} /></button></span>
          ))}
        </div>
      )}
      {open ? (
        <div className="cc-association-picker" role="dialog" aria-label={label + '选择器'}>
          <div className="cc-association-toolbar">
            <input className="input cc-association-search" type="search" aria-label={'筛选' + label} placeholder="搜索名称、别名、标签或类型…" value={query} onChange={(event) => setQuery(event.target.value)} disabled={disabled} />
            <span className="cc-muted">匹配 {matchedCount} / {entities.length}</span>
          </div>
          <div className="cc-association-options">
            {entities.length === 0 ? <p className="cc-muted">还没有设定实体，请先到「设定」创建。</p> : groups.length === 0 ? <p className="cc-muted">没有匹配的设定实体。</p> : groups.map((group) => (
              <div key={group.type} className="cc-association-group" role="group" aria-label={group.label + '分组'}>
                <button type="button" className="cc-association-group-head" aria-expanded={!collapsedGroups[group.type]} onClick={() => setCollapsedGroups((previous) => ({ ...previous, [group.type]: !previous[group.type] }))}><span className="cc-association-caret" aria-hidden="true">{collapsedGroups[group.type] ? '▸' : '▾'}</span><span className="cc-association-group-title">{group.label}</span><span className="cc-muted">{group.items.length} 项</span></button>
                {!collapsedGroups[group.type] ? <div className="cc-association-group-items">
                  {group.items.map((entity) => (
                    <label key={entity.id} className="cc-check-label cc-association-option">
                      <input type="checkbox" checked={selected.includes(entity.id)} disabled={disabled} onChange={() => toggle(entity.id)} />
                      <span>{entity.name}</span>
                    </label>
                  ))}
                </div> : null}
              </div>
            ))}
          </div>
          <div className="sb-row"><span className="cc-muted">选中后保存蓝图，AI 写场景时会参考这些实体。</span><button type="button" className="btn btn-secondary btn-small" onClick={close}>完成</button></div>
        </div>
      ) : null}
    </div>
  )
}

const PLAN_PROPOSAL_FIELD_LABELS: Record<'arc' | 'chapter', Record<string, string>> = {
  arc: { goal: '弧线目标', conflict: '主要冲突', turns: '关键转折', threads: '需推进 / 回收的情节线与伏笔', taboos: '禁忌 / 不做什么' },
  chapter: {
    goal: '章节目标', pov: '视角', timeLabel: '故事时间', place: '地点', entryState: '进入状态', targetWords: '预计字数',
    mustHappen: '必须发生', mustNotHappen: '禁止发生', threads: '需推进 / 回收的情节线与伏笔', endHook: '结尾钩子', scenes: '场景计划',
  },
}

function planProposalFieldLabel(targetKind: 'arc' | 'chapter', field: string): string {
  return PLAN_PROPOSAL_FIELD_LABELS[targetKind][field] ?? field
}

function proposalThreadSummary(value: unknown, threads: PlotThreadSummary[]): string {
  if (!Array.isArray(value) || value.length === 0) return '无'
  const names = new Map(threads.map((thread) => [thread.id, thread.name]))
  return value.map((item) => {
    if (item === null || typeof item !== 'object') return '未知情节线'
    const record = item as Record<string, unknown>
    const threadId = typeof record.threadId === 'string' ? record.threadId : ''
    const name = names.get(threadId) ?? (threadId === '' ? '未知情节线' : '未知情节线（' + threadId.slice(0, 8) + '…）')
    const intent = record.intent === 'resolve' ? '回收' : '推进'
    const note = typeof record.note === 'string' && record.note.trim() !== '' ? '：' + record.note.trim() : ''
    return name + '（' + intent + note + '）'
  }).join('；')
}

function proposalEntitySummary(value: unknown, entities: SettingEntitySummary[]): string {
  if (!Array.isArray(value) || value.length === 0) return '无'
  const names = new Map(entities.map((entity) => [entity.id, entity.name]))
  return value.map((item) => typeof item === 'string' ? (names.get(item) ?? '未知实体（' + item.slice(0, 8) + '…）') : '未知实体').join('、')
}

function PlanProposalValue({ proposal, threads, entities }: { proposal: CreationPlanProposalView; threads: PlotThreadSummary[]; entities: SettingEntitySummary[] }): React.JSX.Element {
  const value = proposal.value
  if (proposal.field === 'threads') return <p className="cc-proposal-value">{proposalThreadSummary(value, threads)}</p>
  if (proposal.field === 'scenes' && Array.isArray(value)) {
    return (
      <div className="cc-proposal-scenes">
        {value.map((rawScene, index) => {
          const scene = rawScene !== null && typeof rawScene === 'object' ? rawScene as Record<string, unknown> : {}
          const text = (key: string): string => typeof scene[key] === 'string' && String(scene[key]).trim() !== '' ? String(scene[key]) : '未填写'
          const targetWords = typeof scene.targetWords === 'number' ? String(scene.targetWords) + ' 字' : '未指定'
          return (
            <section key={index} className="cc-proposal-scene">
              <h3>场景 {index + 1}：{text('title')}</h3>
              <p><strong>场景目标：</strong>{text('goal')}</p>
              <p><strong>阻力：</strong>{text('obstacle')}</p>
              <p><strong>转折：</strong>{text('turn')}</p>
              <p><strong>结果：</strong>{text('result')}</p>
              <p><strong>预计字数：</strong>{targetWords}</p>
              <p><strong>涉及设定实体：</strong>{proposalEntitySummary(scene.entityIds, entities)}</p>
              <p><strong>需推进 / 回收的情节线与伏笔：</strong>{proposalThreadSummary(scene.threads, threads)}</p>
            </section>
          )
        })}
      </div>
    )
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return <p className="cc-proposal-value cc-muted">无</p>
    return <ul className="cc-proposal-list">{value.map((item, index) => <li key={index}>{typeof item === 'string' ? item : JSON.stringify(item)}</li>)}</ul>
  }
  if (value === null || value === undefined) return <p className="cc-proposal-value cc-muted">未指定</p>
  if (typeof value === 'object') return <pre className="cc-pre">{JSON.stringify(value, null, 2)}</pre>
  const text = String(value)
  return <p className="cc-proposal-value">{text.trim() === '' ? '未填写' : text}</p>
}

async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text)
    return
  } catch { /* fall through to the legacy path */ }
  const area = document.createElement('textarea')
  area.value = text
  area.style.position = 'fixed'
  area.style.opacity = '0'
  document.body.appendChild(area)
  area.select()
  const ok = document.execCommand('copy')
  document.body.removeChild(area)
  if (!ok) throw new Error('复制失败，请手动选中文本复制。')
}

function PromptPreviewDialog({ request, onClose }: { request: CreationPrepareRequest; onClose: () => void }): React.JSX.Element {
  const [preview, setPreview] = useState<CreationPromptPreview | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [status, setStatus] = useState<string | null>(null)
  useEffect(() => {
    let alive = true
    void window.stardraft.coCreation.prompt.preview(request).then((result) => {
      if (!alive) return
      if (result.ok) setPreview(result.data)
      else setError(result.error.message)
    }).catch((reason: unknown) => { if (alive) setError(errorMessage(reason)) })
    return () => { alive = false }
  }, [request])
  const copy = (text: string, label: string): void => {
    void copyText(text).then(() => { setStatus(`已复制${label}`); setTimeout(() => setStatus(null), 2000) }).catch((reason: unknown) => setStatus(errorMessage(reason)))
  }
  const allText = preview === null ? '' : preview.parts.map((part) => `【${part.label}】\n${part.text}`).join('\n\n')
  return (
    <div className="cc-modal-overlay" role="presentation">
      <div className="cc-modal cc-modal-wide" role="dialog" aria-modal="true" aria-labelledby="cc-prompt-dialog-title">
        <div className="sb-row"><h2 id="cc-prompt-dialog-title">本次将发送的提示词</h2><button type="button" className="icon-button" aria-label="关闭" onClick={onClose}><X size={16} /></button></div>
        <p className="cc-muted">这里的内容与实际发送完全一致。可以整段复制到任意免费网页版模型里使用，再回到「候选稿 → 粘贴外部正文」形成闭环。</p>
        {error !== null ? <p className="inline-error" role="alert">{error}</p> : null}
        {preview === null ? (error === null ? <p className="cc-muted">正在生成预览…</p> : null) : (
          <>
            <ul className="cc-detail-list">
              <li>服务商 / 模型：{preview.providerName} / {preview.model}</li>
              <li>上下文：{preview.contextChars} 字（预算 {preview.budgetChars} 字）</li>
              <li>请求数：{preview.requestCount} 个；指纹 {preview.contextFingerprint.slice(0, 10)}…</li>
            </ul>
            {preview.notes.map((note) => <p key={note} className="cc-muted">ⓘ {note}</p>)}
            <div className="sb-row cc-dialog-actions">
              <button type="button" className="btn btn-secondary" onClick={() => copy(allText, '全部提示词')}>复制全部</button>
              {status !== null ? <span className="cc-muted" role="status">{status}</span> : null}
            </div>
            {preview.parts.map((part, index) => (
              <details key={`${part.label}-${index}`} className="cc-details" open={index === 0}>
                <summary>{part.label} · {part.text.length} 字</summary>
                <div className="sb-row cc-dialog-actions"><button type="button" className="btn btn-ghost btn-small" onClick={() => copy(part.text, `「${part.label}」`)}>复制这一段</button></div>
                <pre className="cc-pre cc-prompt-pre">{part.text}</pre>
              </details>
            ))}
          </>
        )}
        <div className="sb-row cc-dialog-actions"><button type="button" className="btn btn-secondary" onClick={onClose}>关闭</button></div>
      </div>
    </div>
  )
}

function RunDialog({ prepared, request, onCancel, onStart }: { prepared: CreationRunPrepared; request: CreationPrepareRequest; onCancel: () => void; onStart: () => void }): React.JSX.Element {
  const [previewOpen, setPreviewOpen] = useState(false)
  return (
    <div className="cc-modal-overlay" role="presentation">
      <div className="cc-modal" role="dialog" aria-modal="true" aria-labelledby="cc-run-dialog-title">
        <h2 id="cc-run-dialog-title">确认本次 AI 运行</h2>
        {/* <p className="cc-muted">AI 只返回候选、待核对线索或待确认提案，不会自动写正文或正史。</p> */}
        <ul className="cc-detail-list">
          <li>目标：{prepared.targetLabel}</li>
          <li>服务商 / 模型：{prepared.providerName} / {prepared.model}</li>
          <li>上下文：{prepared.contextChars} 字（预算 {prepared.budgetChars} 字）</li>
          <li>预计请求数：{prepared.requestCount} 个</li>
          <li>费用：由你配置的模型服务商计费，以服务商账单为准。</li>
        </ul>
        {prepared.notes.map((note) => <p key={note} className="cc-muted">ⓘ {note}</p>)}
        <div className="sb-row cc-dialog-actions">
          <button type="button" className="btn btn-secondary" onClick={() => setPreviewOpen(true)}>查看/复制提示词</button>
          <button type="button" className="btn btn-secondary" onClick={onCancel}>取消</button>
          <button type="button" className="btn btn-primary" onClick={onStart}>确认开始</button>
        </div>
      </div>
      {previewOpen ? <PromptPreviewDialog request={request} onClose={() => setPreviewOpen(false)} /> : null}
    </div>
  )
}

export const ChapterCreationView = forwardRef<ChapterCreationViewHandle, Props>(function ChapterCreationView({ workId, tree, activeChapterId, onDataChanged }, ref): React.JSX.Element {
  const chapters = useMemo(() => tree.volumes.flatMap((volume) => volume.chapters.map((chapter) => ({
    id: chapter.id, title: chapter.title, volumeId: volume.id, volumeTitle: volume.title, wordCount: chapter.wordCount,
  }))), [tree])
  const initialChapter = activeChapterId !== null && chapters.some((item) => item.id === activeChapterId) ? activeChapterId : chapters[0]?.id ?? ''
  const [chapterId, setChapterId] = useState(initialChapter)
  const [tab, setTab] = useState<Tab>('plan')
  const [refreshKey, setRefreshKey] = useState(0)
  const [selectedCandidateId, setSelectedCandidateId] = useState<string | null>(null)
  const [prepared, setPrepared] = useState<{ run: CreationRunPrepared; request: CreationPrepareRequest } | null>(null)
  const [run, setRun] = useState<CreationRunView | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pendingGuard, setPendingGuard] = useState<{ kind: 'tab'; next: Tab } | { kind: 'chapter'; next: string } | null>(null)
  const dirtyRef = useRef(false)
  const topRef = useRef<HTMLDivElement | null>(null)
  const [dirtyState, setDirtyState] = useState(false)
  const current = chapters.find((item) => item.id === chapterId) ?? null
  const markDirty = useCallback((value: boolean): void => {
    dirtyRef.current = value
    setDirtyState(value)
  }, [])
  void dirtyState
  useImperativeHandle(ref, () => ({
    hasDirty: () => dirtyRef.current,
    discardDirty: () => markDirty(false),
  }), [markDirty])

  const changeTab = (next: Tab): void => {
    if (next === tab) return
    if (dirtyRef.current) { setPendingGuard({ kind: 'tab', next }); return }
    markDirty(false)
    setTab(next)
  }

  const changeChapter = (next: string): void => {
    if (next === chapterId) return
    if (dirtyRef.current) { setPendingGuard({ kind: 'chapter', next }); return }
    markDirty(false)
    setChapterId(next)
    setTab('plan')
  }

  const confirmGuard = (): void => {
    if (pendingGuard === null) return
    markDirty(false)
    if (pendingGuard.kind === 'tab') setTab(pendingGuard.next)
    else { setChapterId(pendingGuard.next); setTab('plan') }
    setPendingGuard(null)
  }

  useEffect(() => {
    if (run?.status !== 'running') return
    const root = topRef.current
    if (root === null) return
    root.scrollTop = 0
    root.querySelector<HTMLElement>('.cc-run-status')?.focus({ preventScroll: true })
  }, [run?.id, run?.status])

  useEffect(() => {
    if (current === null) {
      const next = activeChapterId !== null && chapters.some((item) => item.id === activeChapterId) ? activeChapterId : chapters[0]?.id ?? ''
      if (next !== chapterId) setChapterId(next)
    }
  }, [activeChapterId, chapterId, chapters, current])

  useEffect(() => {
    markDirty(false)
    setSelectedCandidateId(null)
    setPrepared(null)
    setRun(null)
    setMessage(null)
    setError(null)
  }, [chapterId, markDirty])

  useEffect(() => window.stardraft.coCreation.runs.onEvent((event) => {
    if (event.workId !== workId) return
    setRun(event)
    if (event.status !== 'running') {
      setRefreshKey((key) => key + 1)
      if (event.status === 'failed') setError(event.errorMessage ?? 'AI 任务失败，本次未保存任何内容。')
      if (event.status === 'cancelled') setMessage('任务已取消，本次没有保存任何候选、线索或提案。')
      if (event.status === 'completed') {
        setMessage('AI 任务完成，请查看本次生成的候选或提案。')
        if (event.skill === 'scene-drafter') setTab('candidates')
        if (event.skill === 'targeted-reviser') {
          void window.stardraft.coCreation.candidates.list(chapterId).then((result) => {
            if (!result.ok) return
            const revised = result.data.filter((candidate) => candidate.runId === event.id).sort((a, b) => b.createdAt - a.createdAt)[0]
            if (revised === undefined) return
            setSelectedCandidateId(revised.id)
            setMessage(`已生成修订候选 V${revised.version}，并切换为当前审校对象；请重新运行审校确认问题是否消失。`)
          }).catch(() => undefined)
        }
      }
    }
  }), [workId, chapterId])

  const prepareRun = useCallback(async (request: CreationPrepareRequest): Promise<void> => {
    setError(null)
    setMessage(null)
    try {
      const next = await unwrap(window.stardraft.coCreation.runs.prepare(request))
      setPrepared({ run: next, request })
    } catch (reason) { setError(errorMessage(reason)) }
  }, [])

  const startRun = useCallback(async (): Promise<void> => {
    if (prepared === null) return
    const token = prepared.run.token
    setPrepared(null)
    setError(null)
    try {
      const started = await unwrap(window.stardraft.coCreation.runs.start(token))
      setRun(started)
      setMessage('AI 任务正在运行，可随时取消；候选/提案只会在全部成功后出现。')
    } catch (reason) { setError(errorMessage(reason)) }
  }, [prepared])

  const cancelRun = useCallback(async (): Promise<void> => {
    if (run === null || run.status !== 'running') return
    try { await unwrap(window.stardraft.coCreation.runs.cancel(run.id)) } catch (reason) { setError(errorMessage(reason)) }
  }, [run])

  const [providerConfig, setProviderConfig] = useState<CreationProviderConfig | null>(null)
  const [usage, setUsage] = useState<CreationTokenUsage | null>(null)
  const providerOptions = providerConfig?.options ?? []
  const globalProviderOption = providerOptions.find((option) => option.id === providerConfig?.globalProviderId) ?? null
  const loadProvider = useCallback(async (): Promise<void> => {
    try { setProviderConfig(await unwrap(window.stardraft.coCreation.providers.get())) } catch { /* 服务商列表不可用时保持静默，运行时仍会给出明确错误 */ }
    try { setUsage(await unwrap(window.stardraft.coCreation.stats.tokens(workId))) } catch { /* 用量统计失败不影响创作流程 */ }
  }, [workId])
  useEffect(() => { void loadProvider() }, [loadProvider, refreshKey])
  const switchProvider = useCallback(async (value: string): Promise<void> => {
    setError(null)
    try {
      const next = await unwrap(window.stardraft.coCreation.providers.setTask(value === '' ? null : value))
      setMessage(next.taskProviderId === null ? '章节共创已改为跟随全局默认服务商。' : '已切换章节共创使用的服务商；之后每次运行都用它，成功完成后会写回这一配置。')
      await loadProvider()
    } catch (reason) { setError(errorMessage(reason)) }
  }, [loadProvider])

  const handleTabKeyDown = (event: React.KeyboardEvent<HTMLDivElement>): void => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
    event.preventDefault()
    const index = TABS.findIndex((item) => item.id === tab)
    const nextIndex = event.key === 'Home' ? 0 : event.key === 'End' ? TABS.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + TABS.length) % TABS.length
    changeTab(TABS[nextIndex]!.id)
  }

  return (
    <div className="story-bible-page cc-view" ref={topRef}>
      <div className="sb-head">
        <div>
          <h1>章节共创</h1>
          <p>先规划并锁定蓝图，再让 AI 一次写完本章或按场景打磨。候选不会自动成为正文或正史。</p>
        </div>
        <div className="sb-head-actions">
          {providerConfig !== null && providerConfig.options.length > 0 ? (
            <span className="cc-provider-picker">
              <select
                id="cc-provider-select"
                className="select"
                value={providerConfig.taskProviderId ?? ''}
                onChange={(event) => void switchProvider(event.target.value)}
              >
                <option value="">跟随全局默认{globalProviderOption !== null ? `（${globalProviderOption.name} · ${globalProviderOption.model}）` : ''}</option>
                {providerConfig.options.map((option) => (
                  <option key={option.id} value={option.id}>{option.name} · {option.model}</option>
                ))}
              </select>
            </span>
          ) : null}
          {usage !== null && usage.runs > 0 ? <span className="sb-badge">本书 AI 用量 {usage.totalTokens.toLocaleString()} tokens / {usage.runs} 次</span> : null}
        </div>
      </div>
      {chapters.length === 0 ? (
        <div className="sb-card"><h2>还没有章节</h2><p>先写一章或导入正文，再开始章节共创。</p></div>
      ) : (
        <>
          <div className="cc-chapter-row">
            <label className="field-label" htmlFor="cc-chapter-select">当前章节</label>
            <select id="cc-chapter-select" className="select" value={chapterId} onChange={(event) => changeChapter(event.target.value)}>
              {chapters.map((chapter) => <option key={chapter.id} value={chapter.id}>{chapter.volumeTitle} / {chapter.title}</option>)}
            </select>
            {current !== null ? <span className="cc-muted">本章 {current.wordCount} 字</span> : null}
          </div>
          {run !== null ? (
            <div className={`cc-run-status${run.status === 'failed' ? ' cc-run-failed' : ''}`} role={run.status === 'failed' ? 'alert' : 'status'} tabIndex={-1}>
              <span>{run.status === 'running' ? `正在运行：${run.stage || '准备中'}（${run.processed}/${run.total}）` : run.status === 'completed' ? '最近一次运行：已完成' : run.status === 'cancelled' ? '最近一次运行：已取消' : `最近一次运行失败：${run.errorMessage ?? '未知错误'}`}</span>
              {run.status === 'running' ? <button type="button" className="btn btn-secondary btn-small" onClick={() => void cancelRun()}>取消任务</button> : null}
            </div>
          ) : null}
          <CcError error={error} />
          {message !== null ? <p className="cc-notice" role="status">{message}</p> : null}
          <div className="sb-tabs" role="tablist" aria-label="章节共创步骤" onKeyDown={handleTabKeyDown}>
            {TABS.map((item) => (
              <button key={item.id} id={`cc-tab-${item.id}`} type="button" role="tab" aria-selected={tab === item.id} aria-controls={`cc-panel-${item.id}`} tabIndex={tab === item.id ? 0 : -1} className={`sb-tab${tab === item.id ? ' is-active' : ''}`} onClick={() => changeTab(item.id)}>
                {item.label}
              </button>
            ))}
          </div>
          <div id={`cc-panel-${tab}`} role="tabpanel" aria-labelledby={`cc-tab-${tab}`}>
            {current !== null && tab === 'plan' ? <PlanTab key={`plan-${chapterId}`} workId={workId} chapterId={chapterId} volumeId={current.volumeId} refreshKey={refreshKey} onPrepare={prepareRun} onDirtyChange={markDirty} onTab={changeTab} /> : null}
            {current !== null && tab === 'context' ? <ContextTab key={`context-${chapterId}`} workId={workId} chapterId={chapterId} refreshKey={refreshKey} onPrepare={prepareRun} onTab={changeTab} /> : null}
            {current !== null && tab === 'candidates' ? <CandidatesTab key={`candidates-${chapterId}`} workId={workId} chapterId={chapterId} refreshKey={refreshKey} selectedCandidateId={selectedCandidateId} onSelectCandidate={setSelectedCandidateId} onPrepare={prepareRun} onTab={changeTab} /> : null}
            {current !== null && tab === 'review' ? <ReviewTab key={`review-${chapterId}`} workId={workId} chapterId={chapterId} refreshKey={refreshKey} selectedCandidateId={selectedCandidateId} onSelectCandidate={setSelectedCandidateId} onPrepare={prepareRun} run={run} /> : null}
            {current !== null && tab === 'finalize' ? <FinalizeTab key={`finalize-${chapterId}`} workId={workId} chapterId={chapterId} refreshKey={refreshKey} onPrepare={prepareRun} onRefresh={() => setRefreshKey((key) => key + 1)} onDataChanged={onDataChanged} onDirtyChange={markDirty} /> : null}
          </div>
        </>
      )}
      {prepared !== null ? <RunDialog prepared={prepared.run} request={prepared.request} onCancel={() => setPrepared(null)} onStart={() => void startRun()} /> : null}
      <ConfirmDialog
        open={pendingGuard !== null}
        title="放弃未保存的修改？"
        confirmLabel="继续切换"
        cancelLabel="取消"
        onCancel={() => setPendingGuard(null)}
        onConfirm={() => confirmGuard()}
      >
        {pendingGuard?.kind === 'chapter' ? '当前章节有未保存的修改，切换后会丢失，继续吗？' : '当前页有未保存的修改，切换后会丢失，继续吗？'}
      </ConfirmDialog>
    </div>
  )
})

interface ArcDraft { goal: string; conflict: string; turns: string; threads: string; taboos: string }
interface SceneDraft { id?: string; title: string; goal: string; obstacle: string; turn: string; result: string; targetWords: string; entityIds: string; threads: string }
interface ChapterDraft { goal: string; pov: string; timeLabel: string; place: string; entryState: string; targetWords: string; mustHappen: string; mustNotHappen: string; threads: string; endHook: string; scenes: SceneDraft[] }

const EMPTY_SCENE: SceneDraft = { title: '', goal: '', obstacle: '', turn: '', result: '', targetWords: '', entityIds: '', threads: '' }

function PlanTab({ workId, chapterId, volumeId, refreshKey, onPrepare, onDirtyChange, onTab }: { workId: string; chapterId: string; volumeId: string; refreshKey: number; onPrepare: PrepareFn; onDirtyChange?: (dirty: boolean) => void; onTab: (tab: Tab) => void }): React.JSX.Element {
  const [arcView, setArcView] = useState<CreationArcPlanGetView | null>(null)
  const [chapterView, setChapterView] = useState<CreationChapterPlanGetView | null>(null)
  const [proposals, setProposals] = useState<CreationPlanProposalView[]>([])
  const [threadChoices, setThreadChoices] = useState<PlotThreadSummary[]>([])
  const [entityChoices, setEntityChoices] = useState<SettingEntitySummary[]>([])
  const [arcDraft, setArcDraft] = useState<ArcDraft>({ goal: '', conflict: '', turns: '', threads: '', taboos: '' })
  const [draft, setDraft] = useState<ChapterDraft>({ goal: '', pov: '', timeLabel: '', place: '', entryState: '', targetWords: '', mustHappen: '', mustNotHappen: '', threads: '', endHook: '', scenes: [] })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const load = useCallback(async (): Promise<void> => {
    if (volumeId === '') return
    const [arc, chapter, pending, threadList, entityList] = await Promise.all([
      unwrap(window.stardraft.coCreation.plans.arcGet(workId, volumeId)),
      unwrap(window.stardraft.coCreation.plans.chapterGet(workId, chapterId)),
      unwrap(window.stardraft.coCreation.planProposals.list(workId, 'pending')),
      unwrap(window.stardraft.plotThreads.list({ workId })),
      unwrap(window.stardraft.settingLibrary.listEntities(workId)),
    ])
    setArcView(arc); setChapterView(chapter); setProposals(pending); setThreadChoices(threadList); setEntityChoices(entityList)
    setArcDraft(arc.plan === null ? { goal: '', conflict: '', turns: '', threads: '', taboos: '' } : { goal: arc.plan.goal, conflict: arc.plan.conflict, turns: arc.plan.turns.join('\n'), threads: threadsToText(arc.plan.threads), taboos: arc.plan.taboos.join('\n') })
    setDraft(chapter.plan === null ? { goal: '', pov: '', timeLabel: '', place: '', entryState: '', targetWords: '', mustHappen: '', mustNotHappen: '', threads: '', endHook: '', scenes: [] } : {
      goal: chapter.plan.goal, pov: chapter.plan.pov, timeLabel: chapter.plan.timeLabel, place: chapter.plan.place, entryState: chapter.plan.entryState,
      targetWords: chapter.plan.targetWords === null ? '' : String(chapter.plan.targetWords), mustHappen: chapter.plan.mustHappen.join('\n'), mustNotHappen: chapter.plan.mustNotHappen.join('\n'),
      threads: threadsToText(chapter.plan.threads), endHook: chapter.plan.endHook,
      scenes: chapter.scenes.map((scene) => ({ id: scene.id, title: scene.title, goal: scene.goal, obstacle: scene.obstacle, turn: scene.turn, result: scene.result, targetWords: scene.targetWords === null ? '' : String(scene.targetWords), entityIds: scene.entityIds.join(','), threads: threadsToText(scene.threads) })),
    })
    onDirtyChange?.(false)
  }, [chapterId, volumeId, workId, onDirtyChange])
  useEffect(() => { void load().catch((reason) => setError(errorMessage(reason))) }, [load, refreshKey])
  const arcLocked = arcView?.plan?.status === 'locked'
  const chapterLocked = chapterView?.plan?.status === 'locked'
  const run = async (task: () => Promise<void>): Promise<void> => {
    setBusy(true); setError(null)
    try { await task() } catch (reason) { setError(errorMessage(reason)) } finally { setBusy(false) }
  }
  const saveArc = (): Promise<void> => run(async () => {
    if (arcView === null) return
    await unwrap(window.stardraft.coCreation.plans.arcSave({ workId, volumeId, expectedVersion: arcView.plan?.version ?? null, goal: arcDraft.goal, conflict: arcDraft.conflict, turns: textLines(arcDraft.turns), threads: parseThreadsText(arcDraft.threads), taboos: textLines(arcDraft.taboos) }))
    await load()
  })
  const saveChapter = (): Promise<void> => run(async () => {
    if (chapterView === null) return
    await unwrap(window.stardraft.coCreation.plans.chapterSave({
      workId, chapterId, expectedVersion: chapterView.plan?.version ?? null, goal: draft.goal, pov: draft.pov, timeLabel: draft.timeLabel, place: draft.place, entryState: draft.entryState,
      targetWords: parseOptionalWords(draft.targetWords), mustHappen: textLines(draft.mustHappen), mustNotHappen: textLines(draft.mustNotHappen), threads: parseThreadsText(draft.threads), endHook: draft.endHook,
      scenes: draft.scenes.map((scene) => ({ ...(scene.id === undefined ? {} : { id: scene.id }), title: scene.title, goal: scene.goal, obstacle: scene.obstacle, turn: scene.turn, result: scene.result, targetWords: parseOptionalWords(scene.targetWords), entityIds: scene.entityIds.split(',').map((id) => id.trim()).filter(Boolean), threads: parseThreadsText(scene.threads) })),
    }))
    await load()
  })
  const toggleArcLock = (locked: boolean): Promise<void> => run(async () => { if (arcView?.plan) { await unwrap(window.stardraft.coCreation.plans.arcSetLock(workId, volumeId, locked, arcView.plan.version)); await load() } })
  const toggleChapterLock = (locked: boolean): Promise<void> => run(async () => { if (chapterView?.plan) { await unwrap(window.stardraft.coCreation.plans.chapterSetLock(workId, chapterId, locked, chapterView.plan.version)); await load(); if (locked) onTab('context') } })
  const resolveProposal = (id: string, decision: 'accept' | 'reject'): Promise<void> => run(async () => { await unwrap(window.stardraft.coCreation.planProposals.resolve([id], decision)); await load() })
  const editable = busy ? false : true
  const currentProposals = proposals.filter((proposal) => (proposal.targetKind === 'arc' && proposal.targetId === volumeId) || (proposal.targetKind === 'chapter' && proposal.targetId === chapterId))
  const setScene = (index: number, patch: Partial<SceneDraft>): void => setDraft((value) => ({ ...value, scenes: value.scenes.map((scene, itemIndex) => itemIndex === index ? { ...scene, ...patch } : scene) }))
  const moveScene = (index: number, direction: -1 | 1): void => setDraft((value) => {
    const target = index + direction
    if (target < 0 || target >= value.scenes.length) return value
    const scenes = [...value.scenes]
    const [item] = scenes.splice(index, 1)
    scenes.splice(target, 0, item!)
    return { ...value, scenes }
  })
  const sceneListRef = useRef<HTMLDivElement | null>(null)
  const pendingAddSceneRef = useRef(false)
  const addScene = (): void => {
    pendingAddSceneRef.current = true
    setDraft((value) => ({ ...value, scenes: [...value.scenes, { ...EMPTY_SCENE }] }))
  }
  useEffect(() => {
    if (!pendingAddSceneRef.current) return
    pendingAddSceneRef.current = false
    const cards = sceneListRef.current?.querySelectorAll('.cc-scene')
    const last = cards?.[cards.length - 1]
    if (last) {
      last.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
      last.querySelector<HTMLInputElement>('input[id^="cc-scene-title-"]')?.focus()
    }
  })
  return (
    <div className="cc-plan" onChangeCapture={() => onDirtyChange?.(true)}>
      <CcError error={error} />
      {currentProposals.length > 0 ? (
        <section className="sb-card">
          <h2>AI 规划候选 · {currentProposals.length}</h2>
          <p className="cc-muted">AI 只提出建议；逐项采用后才写入蓝图草稿，锁定蓝图需先解锁。</p>
          {currentProposals.map((proposal) => (
            <div key={proposal.id} className="sb-item">
              <div className="sb-row"><span className="sb-badge">{proposal.targetKind === 'arc' ? '弧线规划' : '本章蓝图'} · {planProposalFieldLabel(proposal.targetKind, proposal.field)}</span><span className="cc-muted">待确认</span></div>
              <PlanProposalValue proposal={proposal} threads={threadChoices} entities={entityChoices} />
              {proposal.rationale ? <p className="cc-muted">理由：{proposal.rationale}</p> : null}
              <div className="sb-row">
                <button type="button" className="btn btn-primary btn-small" disabled={busy || (proposal.targetKind === 'arc' ? arcLocked : chapterLocked)} onClick={() => void resolveProposal(proposal.id, 'accept')}>采用这一项</button>
                <button type="button" className="btn btn-secondary btn-small" disabled={busy} onClick={() => void resolveProposal(proposal.id, 'reject')}>拒绝</button>
              </div>
            </div>
          ))}
        </section>
      ) : null}
      <section className="sb-card">
        <div className="sb-row"><h2>卷 / 弧线规划 · {arcView?.volumeTitle ?? '读取中'}</h2><span className={`sb-badge ${arcLocked ? 'sb-locked' : ''}`}>{arcView?.plan === null ? '未规划' : arcLocked ? '已锁定' : '草稿'}</span></div>
        {arcView === null ? <p className="cc-muted">正在读取弧线规划…</p> : (
          <div className="sb-form">
            <label className="field-label" htmlFor="cc-arc-goal">弧线目标</label>
            <textarea id="cc-arc-goal" className="textarea" rows={2} value={arcDraft.goal} readOnly={arcLocked || !editable} onChange={(event) => setArcDraft({ ...arcDraft, goal: event.target.value })} />
            <label className="field-label" htmlFor="cc-arc-conflict">主要冲突</label>
            <textarea id="cc-arc-conflict" className="textarea" rows={2} value={arcDraft.conflict} readOnly={arcLocked || !editable} onChange={(event) => setArcDraft({ ...arcDraft, conflict: event.target.value })} />
            <label className="field-label" htmlFor="cc-arc-turns">关键转折（每行一项）</label>
            <textarea id="cc-arc-turns" className="textarea" rows={2} value={arcDraft.turns} readOnly={arcLocked || !editable} onChange={(event) => setArcDraft({ ...arcDraft, turns: event.target.value })} />
            <ThreadPickerField label="需推进 / 回收的情节线与伏笔" value={arcDraft.threads} threads={threadChoices} disabled={arcLocked || !editable} onChange={(threads) => setArcDraft({ ...arcDraft, threads })} />
            <label className="field-label" htmlFor="cc-arc-taboos">禁忌 / 不做什么（每行一项）</label>
            <textarea id="cc-arc-taboos" className="textarea" rows={2} value={arcDraft.taboos} readOnly={arcLocked || !editable} onChange={(event) => setArcDraft({ ...arcDraft, taboos: event.target.value })} />
            <div className="sb-row cc-action-row">
              <button type="button" className="btn btn-primary" disabled={busy || arcLocked || !editable} onClick={() => void saveArc()}>保存弧线规划</button>
              {arcView.plan !== null && arcView.plan.status === 'draft' ? <button type="button" className="btn btn-secondary" disabled={busy || !editable} onClick={() => void toggleArcLock(true)}>锁定规划</button> : null}
              {arcView.plan !== null && arcView.plan.status === 'locked' ? <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void toggleArcLock(false)}>解锁</button> : null}
              <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void onPrepare({ kind: 'arc-planner', workId, volumeId })}>AI 建议弧线</button>
            </div>
          </div>
        )}
      </section>
      <section className="sb-card">
        <div className="sb-row"><h2>本章蓝图 · {chapterView?.chapterTitle ?? chapterId}</h2><span className={`sb-badge ${chapterLocked ? 'sb-locked' : ''}`}>{chapterView?.plan === null ? '未规划' : chapterLocked ? '已锁定' : '草稿'}</span></div>
        {chapterView === null ? <p className="cc-muted">正在读取章节蓝图…</p> : (
          <div className="sb-form">
            {chapterView.referenceOutline ? <details className="cc-details"><summary>参考：既有章节大纲（只读，不会覆盖蓝图）</summary><p className="cc-pre">{chapterView.referenceOutline}</p></details> : null}
            <label className="field-label" htmlFor="cc-ch-goal">章节目标</label>
            <textarea id="cc-ch-goal" className="textarea" rows={2} value={draft.goal} readOnly={chapterLocked} onChange={(event) => setDraft({ ...draft, goal: event.target.value })} />
            <div className="cc-grid">
              <div><label className="field-label" htmlFor="cc-ch-pov">视角</label><input id="cc-ch-pov" className="input" value={draft.pov} readOnly={chapterLocked} onChange={(event) => setDraft({ ...draft, pov: event.target.value })} /></div>
              <div><label className="field-label" htmlFor="cc-ch-time">故事时间</label><input id="cc-ch-time" className="input" value={draft.timeLabel} readOnly={chapterLocked} onChange={(event) => setDraft({ ...draft, timeLabel: event.target.value })} /></div>
              <div><label className="field-label" htmlFor="cc-ch-place">地点</label><input id="cc-ch-place" className="input" value={draft.place} readOnly={chapterLocked} onChange={(event) => setDraft({ ...draft, place: event.target.value })} /></div>
              <div><label className="field-label" htmlFor="cc-ch-words">预计字数</label><input id="cc-ch-words" className="input" inputMode="numeric" value={draft.targetWords} readOnly={chapterLocked} onChange={(event) => setDraft({ ...draft, targetWords: event.target.value })} /></div>
            </div>
            <label className="field-label" htmlFor="cc-ch-entry">进入状态</label>
            <textarea id="cc-ch-entry" className="textarea" rows={2} value={draft.entryState} readOnly={chapterLocked} onChange={(event) => setDraft({ ...draft, entryState: event.target.value })} />
            <label className="field-label" htmlFor="cc-ch-must">必须发生（每行一项）</label>
            <textarea id="cc-ch-must" className="textarea" rows={2} value={draft.mustHappen} readOnly={chapterLocked} onChange={(event) => setDraft({ ...draft, mustHappen: event.target.value })} />
            <label className="field-label" htmlFor="cc-ch-not">禁止发生（每行一项）</label>
            <textarea id="cc-ch-not" className="textarea" rows={2} value={draft.mustNotHappen} readOnly={chapterLocked} onChange={(event) => setDraft({ ...draft, mustNotHappen: event.target.value })} />
            <ThreadPickerField label="需推进 / 回收的情节线与伏笔" value={draft.threads} threads={threadChoices} disabled={chapterLocked} onChange={(threads) => setDraft({ ...draft, threads })} />
            <label className="field-label" htmlFor="cc-ch-hook">结尾钩子</label>
            <textarea id="cc-ch-hook" className="textarea" rows={2} value={draft.endHook} readOnly={chapterLocked} onChange={(event) => setDraft({ ...draft, endHook: event.target.value })} />
            <div className="cc-section-head"><h2>场景计划</h2><button type="button" className="btn btn-secondary btn-small" disabled={chapterLocked || busy} onClick={addScene}>添加场景</button></div>
            <div ref={sceneListRef}>
            {draft.scenes.length === 0 ? <p className="cc-muted">还没有场景计划。添加一个场景，或让 AI 建议蓝图后再修改。</p> : null}
            {draft.scenes.map((scene, index) => (
              <div className="cc-scene" key={scene.id ?? `new-${index}`}>
                <div className="sb-row"><strong>场景 {index + 1}</strong><span className="sb-row"><button type="button" className="btn btn-ghost btn-small" disabled={chapterLocked || index === 0} onClick={() => moveScene(index, -1)}>上移</button><button type="button" className="btn btn-ghost btn-small" disabled={chapterLocked || index === draft.scenes.length - 1} onClick={() => moveScene(index, 1)}>下移</button><button type="button" className="btn btn-ghost btn-small btn-text-danger" disabled={chapterLocked || busy} onClick={() => setDraft({ ...draft, scenes: draft.scenes.filter((_, itemIndex) => itemIndex !== index) })}>删除</button></span></div>
                <div className="cc-grid"><div><label className="field-label" htmlFor={`cc-scene-title-${index}`}>场景标题</label><input id={`cc-scene-title-${index}`} className="input" value={scene.title} readOnly={chapterLocked} onChange={(event) => setScene(index, { title: event.target.value })} /></div><div><label className="field-label" htmlFor={`cc-scene-words-${index}`}>预计字数</label><input id={`cc-scene-words-${index}`} className="input" inputMode="numeric" value={scene.targetWords} readOnly={chapterLocked} onChange={(event) => setScene(index, { targetWords: event.target.value })} /></div></div>
                <SceneMarkdownFields index={index} scene={scene} disabled={chapterLocked} onChange={(patch) => setScene(index, patch)} />
                <EntityPickerField label="涉及设定实体" value={scene.entityIds} entities={entityChoices} disabled={chapterLocked} onChange={(entityIds) => setScene(index, { entityIds })} />
                <ThreadPickerField label="需推进 / 回收的情节线与伏笔" value={scene.threads} threads={threadChoices} disabled={chapterLocked} onChange={(threads) => setScene(index, { threads })} />
              </div>
            ))}
            </div>
            <div className="sb-row cc-action-row">
              <button type="button" className="btn btn-primary" disabled={busy || chapterLocked} onClick={() => void saveChapter()}>保存蓝图草稿</button>
              {chapterView.plan !== null && chapterView.plan.status === 'draft' ? <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void toggleChapterLock(true)}>锁定蓝图</button> : null}
              {chapterView.plan !== null && chapterView.plan.status === 'locked' ? <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void toggleChapterLock(false)}>解锁</button> : null}
              <button type="button" className="btn btn-secondary" disabled={busy || chapterLocked} onClick={addScene}>添加场景</button>
              <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void onPrepare({ kind: 'chapter-planner', workId, chapterId })}>AI 建议蓝图</button>
            </div>
          </div>
        )}
      </section>
    </div>
  )
}

function SceneMarkdownFields({ index, scene, disabled, onChange }: {
  index: number
  scene: SceneDraft
  disabled: boolean
  onChange: (patch: Partial<SceneDraft>) => void
}): React.JSX.Element {
  const actions = (source: string, title: string): React.JSX.Element => (
    <div className="field-actions cc-field-actions">
      <MarkdownPreviewButton source={source} title={title} />
    </div>
  )

  return (
    <>
      <label className="field-label" htmlFor={`cc-scene-goal-${index}`}>场景目标</label>
      <textarea id={`cc-scene-goal-${index}`} className="textarea" rows={2} value={scene.goal} readOnly={disabled} onChange={(event) => onChange({ goal: event.target.value })} />
      {actions(scene.goal, '场景目标')}
      <div className="cc-grid">
        <div>
          <label className="field-label" htmlFor={`cc-scene-obstacle-${index}`}>阻力</label>
          <textarea id={`cc-scene-obstacle-${index}`} className="textarea" rows={2} value={scene.obstacle} readOnly={disabled} onChange={(event) => onChange({ obstacle: event.target.value })} />
          {actions(scene.obstacle, '场景阻力')}
        </div>
        <div>
          <label className="field-label" htmlFor={`cc-scene-turn-${index}`}>转折</label>
          <textarea id={`cc-scene-turn-${index}`} className="textarea" rows={2} value={scene.turn} readOnly={disabled} onChange={(event) => onChange({ turn: event.target.value })} />
          {actions(scene.turn, '场景转折')}
        </div>
        <div>
          <label className="field-label" htmlFor={`cc-scene-result-${index}`}>结果</label>
          <textarea id={`cc-scene-result-${index}`} className="textarea" rows={2} value={scene.result} readOnly={disabled} onChange={(event) => onChange({ result: event.target.value })} />
          {actions(scene.result, '场景结果')}
        </div>
      </div>
    </>
  )
}

function ContextTab({ workId, chapterId, refreshKey, onPrepare, onTab }: { workId: string; chapterId: string; refreshKey: number; onPrepare: PrepareFn; onTab: (tab: Tab) => void }): React.JSX.Element {
  const [budget, setBudget] = useState(String(DEFAULT_BUDGET))
  const [selected, setSelected] = useState<string[] | null>(null)
  const [manifest, setManifest] = useState<CreationContextManifest | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [planScenes, setPlanScenes] = useState<string[]>([])
  // A3: 整章一次直出是默认路径；逐场景打磨作为可选项保留。
  const [mode, setMode] = useState<'chapter' | 'scene'>('chapter')
  const compile = useCallback(async (nextBudget = budget, keys = selected): Promise<void> => {
    setError(null)
    try {
      const parsedBudget = Number(nextBudget)
      if (!Number.isInteger(parsedBudget)) throw new Error('预算必须是整数。')
      const result = await unwrap(window.stardraft.coCreation.context.preview({ workId, chapterId, budgetChars: parsedBudget, ...(keys === null ? {} : { selectedOptionalKeys: keys }) }))
      setManifest(result)
      if (keys === null) setSelected(result.selectedOptionalKeys)
      const plan = await unwrap(window.stardraft.coCreation.plans.chapterGet(workId, chapterId))
      setPlanScenes(plan.scenes.map((scene) => scene.id))
    } catch (reason) { setError(errorMessage(reason)) }
  }, [budget, chapterId, selected, workId])
  // Initial compile and refresh from completed runs; compile itself is invoked explicitly on edits.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void compile(budget, selected) }, [chapterId, refreshKey])
  const toggle = (key: string): void => {
    if (manifest === null) return
    const base = selected ?? manifest.selectedOptionalKeys
    const next = base.includes(key) ? base.filter((item) => item !== key) : [...base, key]
    setSelected(next)
    void compile(budget, next)
  }
  const runGeneration = async (): Promise<void> => {
    if (manifest === null) return
    if (mode === 'scene' && planScenes.length === 0) return
    setBusy(true); setError(null)
    try {
      if (mode === 'chapter') {
        await onPrepare({ kind: 'chapter-drafter', workId, chapterId, budgetChars: manifest.budgetChars, selectedOptionalKeys: manifest.selectedOptionalKeys })
      } else {
        await onPrepare({ kind: 'scene-drafter', workId, chapterId, sceneIds: planScenes, budgetChars: manifest.budgetChars, selectedOptionalKeys: manifest.selectedOptionalKeys })
      }
    } finally { setBusy(false) }
  }
  const ready = manifest !== null && manifest.blockers.length === 0 && manifest.overBudget.length === 0
  const canGenerate = ready && (mode === 'chapter' || planScenes.length > 0)
  return (
    <section className="sb-card">
      <h2>上下文编译</h2>
      <p className="cc-muted">这里显示将给模型的全部来源；必选锁定内容不会被悄悄截掉。编译只读本地数据，不发送请求。</p>
      <CcError error={error} />
      <div className="cc-context-toolbar">
        <label className="field-label" htmlFor="cc-budget">上下文预算（字）</label>
        <input id="cc-budget" className="input" inputMode="numeric" value={budget} onChange={(event) => setBudget(event.target.value)} />
        <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => { setSelected(null); void compile(budget, null) }}>重新编译</button>
        <label className="field-label" htmlFor="cc-mode">生成方式</label>
        <select id="cc-mode" className="select" value={mode} onChange={(event) => setMode(event.target.value === 'scene' ? 'scene' : 'chapter')}>
          <option value="chapter">整章一次直出（推荐，1 次请求）</option>
          <option value="scene">逐场景打磨（每场景 1 次请求）</option>
        </select>
        <button type="button" className="btn btn-primary" disabled={busy || !canGenerate} onClick={() => void runGeneration()}>确认本次生成</button>
      </div>
      <p className="cc-muted">{mode === 'chapter' ? '整章直出：一次请求写完本章，场景之间由模型连续过渡，最容易避免“硬拼”和重复。' : '逐场景打磨：每个场景单独请求，后一场景会收到前一场景结尾原文与已完成场景落点。'}</p>
      {mode === 'scene' && planScenes.length === 0 ? <p className="cc-muted">还没有场景计划，或蓝图尚未锁定。请先在「规划」页补全并锁定蓝图。</p> : null}
      {manifest === null ? <p className="cc-muted">正在编译上下文…</p> : (
        <>
          <div className="cc-context-summary">
            <span className="sb-badge">{manifest.totalChars} 字</span><span className="sb-badge">{manifest.sources.length} 个来源</span>
            <span className="sb-badge">预算 {manifest.budgetChars} 字</span><span className="sb-badge">指纹 {manifest.fingerprint.slice(0, 10)}…</span>
            <span className="cc-muted">必选 {manifest.sources.filter((source) => source.required).length} 项</span>
          </div>
          {manifest.blockers.map((blocker) => <p key={blocker.code} className="inline-error" role="alert">{blocker.message} <button type="button" className="btn btn-ghost btn-small" onClick={() => onTab('plan')}>去规划</button></p>)}
          {(manifest.notes ?? []).map((note) => <p key={note} className="cc-muted">ⓘ {note}</p>)}
          {manifest.overBudget.length > 0 ? <div className="inline-error" role="alert">{manifest.overBudget[0]!.message}</div> : null}
          {manifest.groups.map((group) => (
            <details key={group.group} className="cc-details" open>
              <summary>{group.label} · {group.sources.filter((source) => source.included).length}/{group.sources.length}</summary>
              {group.sources.map((source) => <SourceRow key={source.key} source={source} checked={source.included} onToggle={() => toggle(source.key)} />)}
            </details>
          ))}
        </>
      )}
    </section>
  )
}

function SourceRow({ source, checked, onToggle }: { source: CreationContextSourceView; checked: boolean; onToggle: () => void }): React.JSX.Element {
  return (
    <div className="cc-source">
      <div className="sb-row cc-source-head">
        <label className="cc-check-label"><input type="checkbox" checked={checked} disabled={source.required} onChange={onToggle} aria-label={`${source.required ? '必选' : '选择'}来源：${source.title}`} /> <span>{source.title}</span></label>
        <span className="cc-muted">{source.chars} 字{source.required ? ' · 必选' : ' · 可选'}{source.truncated ? ` · 已节选（原 ${source.originalChars ?? '?'} 字）` : ''}</span>
      </div>
      <details><summary>查看来源内容</summary><pre className="cc-pre">{source.text}</pre></details>
    </div>
  )
}

function CandidatesTab({ workId, chapterId, refreshKey, selectedCandidateId, onSelectCandidate, onPrepare, onTab, onDirtyChange }: { workId: string; chapterId: string; refreshKey: number; selectedCandidateId: string | null; onSelectCandidate: (id: string | null) => void; onPrepare: PrepareFn; onTab: (tab: Tab) => void; onDirtyChange?: (dirty: boolean) => void }): React.JSX.Element {
  const [candidates, setCandidates] = useState<CreationCandidateView[]>([])
  const [scenes, setScenes] = useState<Array<{ id: string; title: string }>>([])
  const [picks, setPicks] = useState<Record<string, string>>({})
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null)
  const [pendingDelete, setPendingDelete] = useState<CreationCandidateView | null>(null)
  const [pasteOpen, setPasteOpen] = useState(false)
  const [pasteTitle, setPasteTitle] = useState('')
  const [pasteText, setPasteText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const load = useCallback(async (): Promise<void> => {
    const [list, plan] = await Promise.all([unwrap(window.stardraft.coCreation.candidates.list(chapterId)), unwrap(window.stardraft.coCreation.plans.chapterGet(workId, chapterId))])
    setCandidates(list); setScenes(plan.scenes.map((scene) => ({ id: scene.id, title: scene.title })))
    setPicks((old) => {
      const next: Record<string, string> = { ...old }
      for (const scene of plan.scenes) {
        const valid = list.filter((candidate) => candidate.kind === 'scene' && candidate.sceneId === scene.id && candidate.status === 'active')
        if (next[scene.id] === undefined || !valid.some((candidate) => candidate.id === next[scene.id])) next[scene.id] = valid[0]?.id ?? ''
      }
      return next
    })
  }, [chapterId, workId])
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { onDirtyChange?.(false) }, [chapterId])
  useEffect(() => { void load().catch((reason) => setError(errorMessage(reason))) }, [load, refreshKey])
  const run = async (task: () => Promise<void>): Promise<void> => { setBusy(true); setError(null); setMessage(null); try { await task() } catch (reason) { setError(errorMessage(reason)) } finally { setBusy(false) } }
  const sceneCandidates = candidates.filter((candidate) => candidate.kind === 'scene')
  const chapterCandidates = candidates.filter((candidate) => candidate.kind === 'chapter')
  const assemble = (): Promise<void> => run(async () => {
    if (scenes.some((scene) => !picks[scene.id])) throw new Error('请为每个场景选择一个候选稿版本。')
    const created = await unwrap(window.stardraft.coCreation.candidates.assemble(chapterId, scenes.map((scene) => ({ sceneId: scene.id, sceneCandidateId: picks[scene.id]! }))))
    onSelectCandidate(created.id)
    setMessage(`已组装章节候选 V${created.version}；它仍是候选，不会自动写正文。`)
    await load()
  })
  const generateAll = (): Promise<void> => run(async () => { if (scenes.length === 0) throw new Error('还没有场景计划。'); await onPrepare({ kind: 'scene-drafter', workId, chapterId, sceneIds: scenes.map((scene) => scene.id), budgetChars: DEFAULT_BUDGET }) })
  const saveEdit = (): Promise<void> => run(async () => {
    if (editing === null) return
    const old = candidates.find((candidate) => candidate.id === editing.id)
    if (old === undefined) return
    const created = await unwrap(window.stardraft.coCreation.candidates.edit(editing.id, old.updatedAt, editing.text))
    setEditing(null); onDirtyChange?.(false); onSelectCandidate(created.id); setMessage(`已保存为新候选版本 V${created.version}，旧版本保留。`); await load()
  })
  const remove = (candidate: CreationCandidateView): void => { setPendingDelete(candidate) }
  const savePasted = (): Promise<void> => run(async () => {
    const text = pasteText.trim()
    if (text.length === 0) throw new Error('请先粘贴正文内容。')
    const created = await unwrap(window.stardraft.coCreation.candidates.createManual(chapterId, pasteTitle.trim(), text))
    setPasteOpen(false); setPasteTitle(''); setPasteText(''); onSelectCandidate(created.id)
    setMessage(`已作为章节候选 V${created.version} 收入；并发起「生成记忆提案」所需的前置步骤在你到「定稿」页完成。`)
    await load()
  })
  const doRemove = (): Promise<void> => run(async () => {
    if (pendingDelete === null) return
    await unwrap(window.stardraft.coCreation.candidates.delete(pendingDelete.id)); if (selectedCandidateId === pendingDelete.id) onSelectCandidate(null); setPendingDelete(null); await load()
  })
  return (
    <>
      <CcError error={error} />
      {message !== null ? <p className="cc-notice" role="status">{message}</p> : null}
      <section className="sb-card">
        <div className="sb-row"><h2>场景候选</h2><div className="sb-row"><button type="button" className="btn btn-secondary" disabled={busy} onClick={() => setPasteOpen(true)}>粘贴外部正文…</button><button type="button" className="btn btn-primary" disabled={busy || scenes.length === 0} onClick={() => void generateAll()}>生成全部场景候选</button><button type="button" className="btn btn-ghost" onClick={() => onTab('context')}>去上下文</button></div></div>
        <p className="cc-muted">候选稿与正文/正史隔离，不计字数、不进入搜索或快照；只有作者定稿才写正文。用网页版模型写好的整章正文可以「粘贴外部正文」收进来，再照常审校、定稿并生成记忆提案。</p>
        {scenes.length === 0 ? <p className="cc-muted">还没有已锁定的场景计划，请先到「规划」页补全并锁定蓝图。</p> : null}
        {scenes.map((scene) => {
          const list = sceneCandidates.filter((candidate) => candidate.sceneId === scene.id)
          return (
            <div key={scene.id} className="sb-item">
              <div className="sb-row"><strong>{scene.title || '未命名场景'}</strong><span className="cc-muted">{list.length} 个候选版本</span></div>
              {list.length === 0 ? <p className="cc-muted">还没有场景候选。可以点上方「生成全部场景候选」，或回上下文页确认生成。</p> : null}
              {list.map((candidate) => (
                <div key={candidate.id} className={`cc-candidate${selectedCandidateId === candidate.id ? ' cc-current' : ''}`}>
                  <div className="sb-row"><span><span className="sb-badge">候选 V{candidate.version}</span> <span className="cc-muted">{CANDIDATE_ORIGIN_LABEL[candidate.originSkill]} · {candidate.model ?? '本地'} · {new Date(candidate.createdAt).toLocaleString()}</span></span><span className="sb-badge">候选稿（未定稿）</span></div>
                  <details><summary>查看候选正文（{candidate.contentText.length} 字符）</summary><pre className="cc-pre cc-candidate-text">{candidate.contentText}</pre></details>
                  <div className="sb-row">
                    <button type="button" className="btn btn-secondary btn-small" onClick={() => { onSelectCandidate(candidate.id); setEditing({ id: candidate.id, text: candidate.contentText }) }}>编辑候选</button>
                    <button type="button" className="btn btn-ghost btn-small" onClick={() => { onSelectCandidate(candidate.id); onTab('review') }}>送去审校</button>
                    <button type="button" className="btn btn-ghost btn-small btn-text-danger" disabled={busy} onClick={() => remove(candidate)}>删除…</button>
                  </div>
                  {editing?.id === candidate.id ? <div className="cc-edit-panel"><label className="field-label" htmlFor={`cc-edit-${candidate.id}`}>编辑候选（保存为新版本，不影响正文）</label><textarea id={`cc-edit-${candidate.id}`} className="textarea" rows={8} value={editing.text} onChange={(event) => { setEditing({ id: candidate.id, text: event.target.value }); onDirtyChange?.(true) }} /><div className="sb-row"><button type="button" className="btn btn-primary btn-small" disabled={busy} onClick={() => void saveEdit()}>保存为新版本</button><button type="button" className="btn btn-secondary btn-small" onClick={() => { setEditing(null); onDirtyChange?.(false) }}>取消</button></div></div> : null}
                </div>
              ))}
            </div>
          )
        })}
      </section>
      <section className="sb-card">
        <div className="sb-row"><h2>组装章节候选</h2><button type="button" className="btn btn-primary" disabled={busy || scenes.length === 0 || scenes.some((scene) => !picks[scene.id])} onClick={() => void assemble()}>组装所选场景</button></div>
        <p className="cc-muted">为每个场景选择一个候选版本，按场景顺序组装为章节候选（仍不会写正文）。</p>
        {scenes.map((scene) => (
          <div key={scene.id} className="cc-grid cc-scene-pick">
            <label className="field-label" htmlFor={`cc-pick-${scene.id}`}>{scene.title || '未命名场景'}</label>
            <select id={`cc-pick-${scene.id}`} className="select" value={picks[scene.id] ?? ''} onChange={(event) => setPicks({ ...picks, [scene.id]: event.target.value })}>
              <option value="">请选择候选版本…</option>
              {sceneCandidates.filter((candidate) => candidate.sceneId === scene.id).map((candidate) => <option key={candidate.id} value={candidate.id}>V{candidate.version} · {CANDIDATE_ORIGIN_LABEL[candidate.originSkill]} · {new Date(candidate.createdAt).toLocaleString()}</option>)}
            </select>
          </div>
        ))}
        {chapterCandidates.length > 0 ? <>
          <h2>章节候选</h2>
          {chapterCandidates.map((candidate) => (
            <div key={candidate.id} className={`cc-candidate${selectedCandidateId === candidate.id ? ' cc-current' : ''}`}>
              <div className="sb-row"><span><span className="sb-badge">章节候选 V{candidate.version}</span> <span className="cc-muted">{CANDIDATE_ORIGIN_LABEL[candidate.originSkill]} · {new Date(candidate.createdAt).toLocaleString()}</span></span><span className="sb-badge">候选稿（未定稿）</span></div>
              <pre className="cc-pre cc-candidate-text">{candidate.contentText}</pre>
              <div className="sb-row">
                <button type="button" className="btn btn-secondary btn-small" onClick={() => { onSelectCandidate(candidate.id); setEditing({ id: candidate.id, text: candidate.contentText }) }}>编辑候选</button>
                <button type="button" className="btn btn-ghost btn-small" onClick={() => { onSelectCandidate(candidate.id); onTab('review') }}>送去审校</button>
                <button type="button" className="btn btn-primary btn-small" onClick={() => { onSelectCandidate(candidate.id); onTab('finalize') }}>去定稿</button>
                <button type="button" className="btn btn-ghost btn-small btn-text-danger" disabled={busy} onClick={() => remove(candidate)}>删除…</button>
              </div>
              {editing?.id === candidate.id ? <div className="cc-edit-panel"><label className="field-label" htmlFor={`cc-edit-${candidate.id}`}>编辑候选（保存为新版本，不影响正文）</label><textarea id={`cc-edit-${candidate.id}`} className="textarea" rows={8} value={editing.text} onChange={(event) => { setEditing({ id: candidate.id, text: event.target.value }); onDirtyChange?.(true) }} /><div className="sb-row"><button type="button" className="btn btn-primary btn-small" disabled={busy} onClick={() => void saveEdit()}>保存为新版本</button><button type="button" className="btn btn-secondary btn-small" onClick={() => { setEditing(null); onDirtyChange?.(false) }}>取消</button></div></div> : null}
            </div>
          ))}
        </> : <p className="cc-muted">还没有章节候选。选择各场景候选版本后点击「组装所选场景」。</p>}
      </section>
      <ConfirmDialog
        open={pendingDelete !== null}
        title="删除候选稿"
        confirmLabel="删除"
        cancelLabel="取消"
        busy={busy}
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => void doRemove()}
      >
        {pendingDelete !== null ? `删除候选稿 V${pendingDelete.version}？只删除这份候选，不改正文或正史。` : ''}
      </ConfirmDialog>
      {pasteOpen ? (
        <div className="cc-modal-overlay" role="presentation">
          <div className="cc-modal" role="dialog" aria-modal="true" aria-labelledby="cc-paste-title">
            <h2 id="cc-paste-title">粘贴外部正文</h2>
            <p className="cc-muted">把在其它模型里写好的本章正文粘贴进来，存为一份章节候选。仍不计入字数、不写正文，需要你到「定稿」页确认。</p>
            <label className="field-label" htmlFor="cc-paste-name">版本备注（可选）</label>
            <input id="cc-paste-name" className="input" value={pasteTitle} maxLength={120} onChange={(event) => setPasteTitle(event.target.value)} placeholder="例如：网页版 GPT 直出第 1 稿" />
            <label className="field-label" htmlFor="cc-paste-text">正文内容</label>
            <textarea id="cc-paste-text" className="textarea" rows={10} value={pasteText} onChange={(event) => setPasteText(event.target.value)} placeholder="粘贴整章正文…" />
            <p className="cc-muted">当前 {pasteText.length} 字（上限 200000）。</p>
            <div className="sb-row cc-dialog-actions">
              <button type="button" className="btn btn-secondary" onClick={() => { setPasteOpen(false); setPasteTitle(''); setPasteText('') }}>取消</button>
              <button type="button" className="btn btn-primary" disabled={busy || pasteText.trim().length === 0} onClick={() => void savePasted()}>存为章节候选</button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  )
}

function ReviewTab({ workId, chapterId, refreshKey, selectedCandidateId, onSelectCandidate, onPrepare, run: activeRun }: { workId: string; chapterId: string; refreshKey: number; selectedCandidateId: string | null; onSelectCandidate: (id: string | null) => void; onPrepare: PrepareFn; run: CreationRunView | null }): React.JSX.Element {
  const [candidates, setCandidates] = useState<CreationCandidateView[]>([])
  const [findings, setFindings] = useState<CreationReviewFindingView[]>([])
  const [start, setStart] = useState('0')
  const [end, setEnd] = useState('0')
  const [instruction, setInstruction] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [selectionHint, setSelectionHint] = useState<string | null>(null)
  const revisionCardRef = useRef<HTMLElement | null>(null)
  const runningRevision = activeRun?.skill === 'targeted-reviser' && activeRun.status === 'running'
  const load = useCallback(async (): Promise<void> => {
    const list = await unwrap(window.stardraft.coCreation.candidates.list(chapterId))
    setCandidates(list)
    const valid = selectedCandidateId !== null && list.some((candidate) => candidate.id === selectedCandidateId) ? selectedCandidateId : (list.find((candidate) => candidate.kind === 'chapter')?.id ?? list[0]?.id ?? null)
    if (valid !== selectedCandidateId) onSelectCandidate(valid)
    if (valid !== null) setFindings(await unwrap(window.stardraft.coCreation.review.findings.list(valid)))
    else setFindings([])
  }, [chapterId, onSelectCandidate, selectedCandidateId])
  useEffect(() => { void load().catch((reason) => setError(errorMessage(reason))) }, [load, refreshKey])
  const selected = candidates.find((candidate) => candidate.id === selectedCandidateId) ?? null
  const run = async (task: () => Promise<void>): Promise<void> => { setBusy(true); setError(null); setMessage(null); try { await task() } catch (reason) { setError(errorMessage(reason)) } finally { setBusy(false) } }
  const refreshFindings = async (): Promise<void> => { if (selectedCandidateId !== null) setFindings(await unwrap(window.stardraft.coCreation.review.findings.list(selectedCandidateId))) }
  const setStatus = (id: string, status: CreationReviewFindingView['status']): Promise<void> => run(async () => { await unwrap(window.stardraft.coCreation.review.findings.updateStatus(id, status)); await refreshFindings() })
  useEffect(() => { setStart('0'); setEnd('0'); setSelectionHint(null) }, [selectedCandidateId])
  const applyFindingSelection = (finding: CreationReviewFindingView): void => {
    const located = finding.quoteStart !== null && finding.quoteEnd !== null
    if (located) {
      setStart(String(finding.quoteStart))
      setEnd(String(finding.quoteEnd))
      setSelectionHint(`已将「${finding.title}」的引句设为选区（字符 ${finding.quoteStart}–${finding.quoteEnd}）。请在下方填写修改要求后生成修订候选。`)
    } else {
      setSelectionHint('这条线索没有可定位的引句位置，请手动填写选区起点和终点。')
    }
    requestAnimationFrame(() => {
      revisionCardRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' })
      if (located) revisionCardRef.current?.querySelector<HTMLElement>('#cc-rev-start')?.focus({ preventScroll: true })
    })
  }
  const revise = (): Promise<void> => run(async () => {
    if (selectedCandidateId === null) throw new Error('请先选择候选稿。')
    const s = Number(start); const e = Number(end)
    if (!Number.isInteger(s) || !Number.isInteger(e)) throw new Error('选区起点和终点必须是整数。')
    await onPrepare({ kind: 'targeted-reviser', workId, candidateId: selectedCandidateId, selection: { start: s, end: e }, ...(instruction.trim() === '' ? {} : { instruction: instruction.trim() }) })
  })
  const startReview = (): Promise<void> => run(async () => { if (selectedCandidateId === null) throw new Error('请先选择候选稿。'); await onPrepare({ kind: 'review', workId, candidateId: selectedCandidateId }) })
  return (
    <>
      <CcError error={error} />
      {message !== null ? <p className="cc-notice" role="status">{message}</p> : null}
      <section className="sb-card">
        <div className="sb-row"><h2>候选稿审校</h2><span className="sb-badge">待核对（AI 线索）</span></div>
        <p className="cc-muted">AI 审校只产生待核对线索，不是本地规则判定的硬矛盾或风险结论，也不会自动改稿。</p>
        <div className="cc-grid">
          <div><label className="field-label" htmlFor="cc-review-candidate">审校对象</label><select id="cc-review-candidate" className="select" value={selectedCandidateId ?? ''} onChange={(event) => { onSelectCandidate(event.target.value || null); setStart('0'); setEnd('0') }}><option value="">请选择候选稿…</option>{candidates.map((candidate) => <option key={candidate.id} value={candidate.id}>{candidate.kind === 'chapter' ? '章节候选' : `场景 ${candidate.sceneTitleSnapshot}`} V{candidate.version} · {CANDIDATE_ORIGIN_LABEL[candidate.originSkill]} · {new Date(candidate.createdAt).toLocaleString()}</option>)}</select></div>
        </div>
        <div className="sb-row cc-action-row"><button type="button" className="btn btn-primary" disabled={busy || selectedCandidateId === null} onClick={() => void startReview()}>运行审校</button>{selected !== null ? <span className="cc-muted">对象：{selected.kind === 'chapter' ? '章节候选' : '场景候选'} V{selected.version}</span> : <span className="cc-muted">先到「候选稿」页生成或组装候选。</span>}</div>
      </section>
      <section className="sb-card">
        <h2>待核对线索 · {findings.length}</h2>
        {findings.length === 0 ? <p className="cc-muted">还没有审校线索。选择候选稿并运行审校；本次没有发现问题不代表文本正确。</p> : null}
        {findings.map((finding) => (
          <div key={finding.id} className="sb-item cc-finding">
            <div className="sb-row"><strong>{finding.title}</strong><span className="sb-badge">{finding.skill === 'voice-guardian' ? '口吻校验' : '去 AI 腔'} · {REVIEW_FINDING_STATUS_LABEL[finding.status] ?? finding.status}</span></div>
            <p>{finding.explanation}</p>
            {finding.suggestion ? <p className="cc-muted">建议：{finding.suggestion}</p> : null}
            <div className="sb-quote">证据（当前候选 V{finding.candidateId === selectedCandidateId ? selected?.version ?? '?' : '?'}）：「{finding.quoteText}」{finding.quoteStart !== null ? <small> · 字符 {finding.quoteStart}–{finding.quoteEnd}</small> : null}</div>
            <div className="sb-row">
              <button type="button" className="btn btn-secondary btn-small" onClick={() => applyFindingSelection(finding)}>用此引句作为选区</button>
              {finding.status !== 'ignored' ? <button type="button" className="btn btn-ghost btn-small" disabled={busy} onClick={() => void setStatus(finding.id, 'ignored')}>忽略</button> : null}
              {finding.status !== 'false_positive' ? <button type="button" className="btn btn-ghost btn-small" disabled={busy} onClick={() => void setStatus(finding.id, 'false_positive')}>标误报</button> : null}
              {finding.status !== 'handled' ? <button type="button" className="btn btn-ghost btn-small" disabled={busy} onClick={() => void setStatus(finding.id, 'handled')}>标记已处理</button> : null}
              {finding.status !== 'open' ? <button type="button" className="btn btn-ghost btn-small" disabled={busy} onClick={() => void setStatus(finding.id, 'open')}>重新打开</button> : null}
            </div>
          </div>
        ))}
      </section>
      <section className="sb-card" ref={revisionCardRef}>
        <h2>定向修订</h2>
        <p className="cc-muted">只替换当前候选的一个选区（字符偏移），其他文本保持原样；产生新的修订候选，不会自动写正文。</p>
        {selectionHint !== null ? <p className="cc-notice" role="status">{selectionHint}</p> : null}
        <div className="cc-grid">
          <div><label className="field-label" htmlFor="cc-rev-start">选区起点（包含）</label><input id="cc-rev-start" className="input" inputMode="numeric" value={start} onChange={(event) => setStart(event.target.value)} /></div>
          <div><label className="field-label" htmlFor="cc-rev-end">选区终点（不包含）</label><input id="cc-rev-end" className="input" inputMode="numeric" value={end} onChange={(event) => setEnd(event.target.value)} /></div>
        </div>
        <label className="field-label" htmlFor="cc-rev-instruction">修改要求（可选，最多 1000 字）</label>
        <textarea id="cc-rev-instruction" className="textarea" rows={2} value={instruction} onChange={(event) => setInstruction(event.target.value)} />
        <div className="sb-row cc-action-row"><button type="button" className="btn btn-primary" disabled={busy || runningRevision || selectedCandidateId === null} onClick={() => void revise()}>{busy ? '正在准备修订…' : runningRevision ? '正在生成修订候选…' : '确认并生成修订候选'}</button></div>
        {activeRun !== null && activeRun.skill === 'targeted-reviser' ? (
          <p className={activeRun.status === 'failed' ? 'inline-error cc-revision-status' : 'cc-notice cc-revision-status'} role={activeRun.status === 'failed' ? 'alert' : 'status'}>
            {activeRun.status === 'running' ? `正在生成修订候选…（${activeRun.processed}/${activeRun.total}）`
              : activeRun.status === 'completed' ? selected?.runId === activeRun.id ? `已生成修订候选 V${selected.version}，并自动切换为当前审校对象。请点击上方「运行审校」重新检查。` : '修订候选已生成。'
              : activeRun.status === 'cancelled' ? '修订已取消。' : `修订失败：${activeRun.errorMessage ?? '未知错误'}`}
          </p>
        ) : null}
      </section>
    </>
  )
}

function FinalizeTab({ workId, chapterId, refreshKey, onPrepare, onRefresh, onDataChanged, onDirtyChange }: { workId: string; chapterId: string; refreshKey: number; onPrepare: PrepareFn; onRefresh: () => void; onDataChanged?: () => void; onDirtyChange?: (dirty: boolean) => void }): React.JSX.Element {
  const [candidates, setCandidates] = useState<CreationCandidateView[]>([])
  const [candidateId, setCandidateId] = useState('')
  const [preview, setPreview] = useState<CreationFinalizePreview | null>(null)
  const [proposals, setProposals] = useState<CreationMemoryProposalView[]>([])
  const [carry, setCarry] = useState<CreationCarryView | null>(null)
  const [carryItems, setCarryItems] = useState<CreationCarryItem[]>([])
  const [selected, setSelected] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [lookups, setLookups] = useState<MemoryProposalLookups>(EMPTY_MEMORY_LOOKUPS)
  const [proposalNotice, setProposalNotice] = useState<string | null>(null)
  const [proposalAction, setProposalAction] = useState<'accept' | 'reject' | null>(null)
  const [carryNotice, setCarryNotice] = useState<string | null>(null)
  const [carrySaving, setCarrySaving] = useState(false)
  const load = useCallback(async (): Promise<void> => {
    const [list, memories, carryView, entityResult, threadResult, workspaceResult] = await Promise.all([
      unwrap(window.stardraft.coCreation.candidates.list(chapterId)),
      unwrap(window.stardraft.coCreation.memory.proposals.list(chapterId)),
      unwrap(window.stardraft.coCreation.carry.get(chapterId)),
      window.stardraft.settingLibrary.listEntities(workId),
      window.stardraft.plotThreads.list({ workId }),
      window.stardraft.workspace.get(workId),
    ])
    setCandidates(list); setProposals(memories); setCarry(carryView); setCarryItems(carryView?.items.map((item) => ({ ...item, sourceRefs: [...item.sourceRefs] })) ?? [])
    setLookups({
      entities: Object.fromEntries(entityResult.ok ? entityResult.data.map((entity) => [entity.id, entity.name] as const) : []),
      threads: Object.fromEntries(threadResult.ok ? threadResult.data.map((thread) => [thread.id, thread.name] as const) : []),
      chapters: Object.fromEntries(workspaceResult.ok ? workspaceResult.data.volumes.flatMap((volume) => volume.chapters.map((chapter) => [chapter.id, chapter.title] as const)) : []),
    })
    setCandidateId((old) => list.some((candidate) => candidate.kind === 'chapter' && candidate.id === old) ? old : (list.find((candidate) => candidate.kind === 'chapter')?.id ?? ''))
  }, [chapterId, workId])
  useEffect(() => { setPreview(null); onDirtyChange?.(false); void load().catch((reason) => setError(errorMessage(reason))) }, [load, refreshKey, onDirtyChange])
  const run = async (task: () => Promise<void>): Promise<void> => { setBusy(true); setError(null); setMessage(null); try { await task() } catch (reason) { setError(errorMessage(reason)) } finally { setBusy(false) } }
  const loadPreview = (): Promise<void> => run(async () => {
    if (candidateId === '') throw new Error('请先选择章节候选稿。')
    const next = await unwrap(window.stardraft.coCreation.finalize.preview(candidateId))
    setPreview(next)
  })
  const commit = (): void => { if (preview === null) return; setConfirmOpen(true) }
  const doCommit = (): Promise<void> => run(async () => {
    if (preview === null) return
    const saved = await unwrap(window.stardraft.coCreation.finalize.commit(preview.candidateId, preview.baseChapterHash, preview.baseChapterUpdatedAt, preview.candidateHash))
    setPreview(null); setConfirmOpen(false); setMessage(`已定稿：《${preview.chapterTitle}》正文已更新（${saved.wordCount} 字），定稿前快照已保存；已关联 ${saved.linkedEntityIds.length} 个设定实体、${saved.linkedThreadIds.length} 条情节线与伏笔。`); onRefresh(); onDataChanged?.()
  })
  const finalizeLinkNote = preview === null ? '' : preview.links.entityNames.length + preview.links.threadNames.length > 0 ? `并自动关联 ${preview.links.entityNames.length} 个设定实体、${preview.links.threadNames.length} 条情节线与伏笔。` : '本次没有需要自动关联的设定实体或情节线。'
  const generateMemory = (): Promise<void> => { setProposalNotice(null); return run(async () => { await onPrepare({ kind: 'memory-steward', workId, chapterId }) }) }
  const resolveProposals = async (decision: 'accept' | 'reject'): Promise<void> => {
    setProposalNotice(null); setProposalAction(decision)
    try {
      await run(async () => {
        if (selected.length === 0) throw new Error('请先勾选待确认的记忆提案。')
        const result = await unwrap(window.stardraft.coCreation.memory.proposals.resolve(selected, decision))
        const skippedNote = result.skipped.length > 0 ? `，${result.skipped.length} 项因冲突跳过` : ''
        const notice = decision === 'accept'
          ? result.accepted > 0 ? `已接受 ${result.accepted} 项${skippedNote}，已写入故事圣经，下方状态已更新。` : `没有接受任何提案${skippedNote}。`
          : `已拒绝 ${result.rejected} 项，提案不再可接受。`
        setSelected([]); setProposalNotice(notice)
        onRefresh(); await load()
      })
    } finally { setProposalAction(null) }
  }
  const saveCarry = async (): Promise<void> => {
    setCarryNotice(null); setCarrySaving(true)
    try {
      await run(async () => {
        const saved = await unwrap(window.stardraft.coCreation.carry.save(chapterId, carryItems, carry?.version ?? null))
        setCarry(saved); setCarryItems(saved.items); onDirtyChange?.(false)
        setCarryNotice(`承接包已保存。共 ${saved.items.length} 项承接内容，修改已生效。`)
        onRefresh()
      })
    } finally { setCarrySaving(false) }
  }
  const chapterCandidates = candidates.filter((candidate) => candidate.kind === 'chapter')
  const pendingProposals = proposals.filter((proposal) => proposal.status === 'pending')
  return (
    <>
      <CcError error={error} />
      {message !== null ? <p className="cc-notice" role="status">{message}</p> : null}
      <section className="sb-card">
        <h2>作者定稿</h2>
        <p className="cc-muted">只有你明确确认后，候选稿才会通过既有保存路径写成正文并留下定稿前快照；不会自动接受记忆提案。</p>
        <div className="cc-grid"><div><label className="field-label" htmlFor="cc-final-candidate">定稿来源（章节候选）</label><select id="cc-final-candidate" className="select" value={candidateId} onChange={(event) => { setCandidateId(event.target.value); setPreview(null) }}><option value="">请选择章节候选…</option>{chapterCandidates.map((candidate) => <option key={candidate.id} value={candidate.id}>章节候选 V{candidate.version} · {CANDIDATE_ORIGIN_LABEL[candidate.originSkill]} · {new Date(candidate.createdAt).toLocaleString()}</option>)}</select></div></div>
        {chapterCandidates.length === 0 ? <p className="cc-muted">还没有章节候选。请先在「候选稿」页完成场景候选并组装章节候选。</p> : null}
        <div className="sb-row cc-action-row"><button type="button" className="btn btn-secondary" disabled={busy || candidateId === ''} onClick={() => void loadPreview()}>预览定稿差异</button><button type="button" className="btn btn-primary" disabled={busy || preview === null} onClick={() => commit()}>定稿并写入正文</button></div>
        {preview !== null ? <FinalizePreviewPanel preview={preview} /> : null}
      </section>
      <section className="sb-card">
        <div className="sb-row"><h2>定稿后的记忆提案 · {pendingProposals.length} 项待确认</h2><button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void generateMemory()}>生成记忆提案</button></div>
        <p className="cc-muted">AI 提案仅为待确认；接受才经故事圣经规则入账。与锁定/已变化目标冲突的提案会被跳过，需到故事圣经处理。</p>
        {proposals.length === 0 ? <p className="cc-muted">还没有记忆提案。定稿后点击「生成记忆提案」。</p> : null}
        {proposals.map((proposal) => (
          <div key={proposal.id} className="sb-item">
            <div className="sb-row"><label className="cc-check-label"><input type="checkbox" checked={selected.includes(proposal.id)} disabled={proposal.status !== 'pending' || proposal.conflictCode !== null} onChange={(event) => setSelected(event.target.checked ? [...selected, proposal.id] : selected.filter((id) => id !== proposal.id))} aria-label={`选择记忆提案：${MEMORY_PROPOSAL_KIND_LABEL[proposal.kind] ?? proposal.kind} · ${MEMORY_PROPOSAL_OPERATION_LABEL[proposal.operation] ?? proposal.operation}`} /> <strong>{MEMORY_PROPOSAL_KIND_LABEL[proposal.kind] ?? proposal.kind} · {MEMORY_PROPOSAL_OPERATION_LABEL[proposal.operation] ?? proposal.operation}</strong></label><span className="sb-badge">{proposal.status === 'pending' ? (proposal.conflictCode !== null || proposal.stale ? `冲突：${MEMORY_CONFLICT_LABEL[proposal.conflictCode ?? 'STALE_SOURCE'] ?? '目标已变化'}` : '待确认') : proposal.status === 'accepted' ? '已接受' : '已拒绝'}</span></div>
            {proposal.rationale ? <p className="cc-muted">理由：{proposal.rationale}</p> : null}
            <details><summary>查看提案内容</summary><MemoryProposalDetails proposal={proposal} lookups={lookups} /></details>
            {proposal.conflictCode !== null || proposal.stale ? <p className="inline-error">此提案与锁定或已变化的目标/来源冲突，不能直接接受；请重新生成或在故事圣经中处理。</p> : null}
          </div>
        ))}
        {proposalNotice !== null ? <p className="cc-notice" role="status" aria-live="polite" style={{ marginTop: 10 }}>{proposalNotice}</p> : null}
        <div className="sb-row cc-action-row"><button type="button" className="btn btn-primary" disabled={busy || selected.length === 0} onClick={() => void resolveProposals('accept')}>{proposalAction === 'accept' ? '正在接受…' : '接受所选'}</button><button type="button" className="btn btn-secondary" disabled={busy || selected.length === 0} onClick={() => void resolveProposals('reject')}>{proposalAction === 'reject' ? '正在拒绝…' : '拒绝所选'}</button></div>
      </section>
      <section className="sb-card">
        <h2>下一章承接</h2>
        <p className="cc-muted">承接项来自定稿与记忆提案，作者可编辑或排除；不会自动写正文或锁定下一章蓝图。</p>
        {carry === null ? <p className="cc-muted">还没有承接包。定稿后生成记忆提案时会一起产出初稿。</p> : (
          <>
            {carry.stale ? <p className="inline-error">来源章节已变化，承接包可能已过期，请重新生成或确认。</p> : null}
            {carryItems.map((item, index) => (
              <div key={item.id} className="sb-item" style={{ display: 'grid', gap: 8 }}>
                <div className="sb-row"><label className="cc-check-label"><input type="checkbox" checked={item.include} onChange={(event) => { setCarryItems(carryItems.map((entry, itemIndex) => itemIndex === index ? { ...entry, include: event.target.checked, edited: true } : entry)); setCarryNotice(null); onDirtyChange?.(true) }} aria-label={`包含承接项：${item.text.slice(0, 30)}`} /> <span className="sb-badge">{CARRY_KIND_LABEL[item.kind] ?? item.kind}</span></label>{item.edited ? <span className="cc-muted">已编辑</span> : null}</div>
                <label className="field-label" htmlFor={`cc-carry-text-${item.id}`}>承接内容</label>
                <textarea id={`cc-carry-text-${item.id}`} className="textarea" aria-label={`承接内容 ${index + 1}`} rows={2} value={item.text} onChange={(event) => { setCarryItems(carryItems.map((entry, itemIndex) => itemIndex === index ? { ...entry, text: event.target.value, edited: true } : entry)); setCarryNotice(null); onDirtyChange?.(true) }} />
              </div>
            ))}
            <div className="sb-row cc-action-row"><button type="button" className="btn btn-primary" disabled={busy} aria-busy={carrySaving} onClick={() => void saveCarry()}>{carrySaving ? '正在保存承接包…' : '保存承接包'}</button></div>
            {carryNotice !== null ? <p className="cc-notice" role="status" aria-live="polite" style={{ marginTop: 8 }}>{carryNotice}</p> : null}
          </>
        )}
      </section>
      <ConfirmDialog
        open={confirmOpen && preview !== null}
        title="确认定稿并写入正文"
        tone="primary"
        confirmLabel="确认定稿"
        cancelLabel="取消"
        busy={busy}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => void doCommit()}
      >
        {`将把此候选写入本章正文并创建定稿前快照；${finalizeLinkNote}候选是纯文本，正文现有的加粗/斜体等富文本格式不会保留（旧稿可从快照恢复）。`}
      </ConfirmDialog>
    </>
  )
}

function FinalizePreviewPanel({ preview }: { preview: CreationFinalizePreview }): React.JSX.Element {
  const diff = diffAiText(preview.beforeText, preview.afterText)
  const segmentClass = (kind: 'equal' | 'added' | 'removed'): string => kind === 'added' ? 'cc-diff-added' : kind === 'removed' ? 'cc-diff-removed' : ''
  return (
    <div className="cc-finalize-preview">
      <div className="cc-context-summary"><span className="sb-badge">候选 V{preview.candidateVersion}</span><span className="sb-badge">{preview.wordDelta >= 0 ? '+' : ''}{preview.wordDelta} 字</span><span className="cc-muted">当前 {preview.beforeWordCount} 字 → 定稿后 {preview.afterWordCount} 字</span></div>
      <p className="cc-muted">定稿会用候选的纯文本段落替换正文；现有加粗/斜体等富文本格式不会保留（旧稿在快照可恢复）。</p>
      <div className="cc-finalize-links" aria-label="定稿自动关联预览">
        <p className="field-help">定稿时会按已锁定的弧线、蓝图和场景计划，自动把以下关联追加到对应章节（已有则忽略）；请在此确认。</p>
        <div className="cc-context-summary">
          <span className="sb-badge">设定实体 {preview.links.entityNames.length}</span><span className="sb-badge">情节线与伏笔 {preview.links.threadNames.length}</span>
        </div>
        {preview.links.entityNames.length > 0 ? <p className="cc-muted">设定实体：{preview.links.entityNames.join('、')}</p> : null}
        {preview.links.threadNames.length > 0 ? <p className="cc-muted">情节线与伏笔：{preview.links.threadNames.join('、')}</p> : null}
        {preview.links.entityNames.length === 0 && preview.links.threadNames.length === 0 ? <p className="cc-muted">本次没有需要自动关联的设定实体或情节线。</p> : null}
      </div>
      <div className="cc-diff-grid">
        <div><h3>当前正文</h3><pre className="cc-pre cc-diff-pane">{diff.original.map((segment, index) => <span key={index} className={segmentClass(segment.kind)}>{segment.kind === 'removed' ? '- ' : ''}{segment.text}</span>)}</pre></div>
        <div><h3>定稿后候选</h3><pre className="cc-pre cc-diff-pane">{diff.revised.map((segment, index) => <span key={index} className={segmentClass(segment.kind)}>{segment.kind === 'added' ? '+ ' : ''}{segment.text}</span>)}</pre></div>
      </div>
    </div>
  )
}
