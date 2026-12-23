import { useEffect, useMemo, useRef, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import type {
  AiBodyTarget,
  AiCapability,
  AiContextSourceKey,
  AiHistoryDetail,
  AiHistorySummary,
  AiOutlineTarget,
  AiPreparedGeneration,
  AiProviderSaveRequest,
  AiProviderSummary,
  AiProviderTestRequest,
  AiRevertPlan,
  AiStreamEvent,
  AiTemplate,
  AiTemplateInput,
  AiUsage,
} from '@shared/types'
import { inspectAiReasoning } from '@core/ai-reasoning'
import {
  AI_ASSISTANT_CAPABILITIES,
  AI_CAPABILITY_LABELS,
  AI_PROMPT_VARIABLES,
  AI_PROMPT_VARIABLE_LABELS,
  isAiAssistantCapability,
} from '@core/ai-templates'
import {
  AI_PROVIDER_PRESETS,
  findAiProviderPresetByBaseUrl,
  getAiProviderPreset,
} from '@core/ai-provider-presets'
import { diffAiText } from '@core/ai-text'
import { formatNumber } from '../lib/format'
import { copyText } from '../lib/clipboard'
import { ConfirmDialog } from './ConfirmDialog'

export type AiAssistantTab = 'generate' | 'history' | 'settings'

export interface AiAssistantContext {
  workId: string | null
  workTitle: string
  chapterId: string | null
  chapterTitle: string
  view: string
  captureSelection: () => { from: number; to: number } | null
  flush: () => Promise<boolean>
  canApplyBody: (target: AiBodyTarget) => boolean
  applyBody?: (target: AiBodyTarget, text: string, generationId: string) => Promise<{ ok: true } | { ok: false; error: string }>
  applyOutline?: (target: AiOutlineTarget, text: string, generationId: string) => Promise<{ ok: true } | { ok: false; error: string }>
  revert?: (plan: AiRevertPlan) => Promise<{ ok: true } | { ok: false; error: string }>
  openChapterCreation?: () => void
}

interface AiAssistantDialogProps {
  open: boolean
  context: AiAssistantContext | null
  onClose: () => void
  onDirtyChange?: (dirty: boolean) => void
}

const SOURCE_ORDER: AiContextSourceKey[] = ['chapter', 'selection', 'cursor', 'chapter_outline', 'titles']
const SOURCE_LABELS: Record<AiContextSourceKey, string> = {
  chapter: '当前章节正文', selection: '当前选区', cursor: '光标前后文', chapter_outline: '当前章节大纲',
  work_outline: '作品大纲', linked: '关联设定与线索', titles: '作品与章节标题', previous_tail: '上一章结尾',
}
const EMPTY_USAGE: AiUsage = { promptTokens: null, completionTokens: null, totalTokens: null }

function emptyProviderDraft(): AiProviderSaveRequest {
  return { name: '', baseUrl: '', model: '', apiKey: '', reasoningEnabled: true }
}
function emptyTemplateDraft(capability: AiCapability = 'continue'): AiTemplateInput {
  return { name: '', capability, promptText: '' }
}
function defaultSources(capability: AiCapability): AiContextSourceKey[] {
  if (capability === 'names') return ['chapter_outline', 'titles']
  if (capability === 'expand' || capability === 'condense' || capability === 'polish') return ['selection', 'chapter_outline']
  return ['cursor', 'titles', 'chapter_outline']
}
function errMessage(value: unknown, fallback = '操作失败，请重试。'): string {
  return value instanceof Error ? value.message : fallback
}
function aiCapabilityLabel(capability: AiCapability): string {
  return isAiAssistantCapability(capability) ? AI_CAPABILITY_LABELS[capability] : `${AI_CAPABILITY_LABELS[capability]}（旧版）`
}
interface ResultState {
  requestId: string
  status: 'streaming' | 'cancelling' | 'completed' | 'cancelled' | 'failed'
  text: string
  usage: AiUsage
  error: { code: string; message: string } | null
  applied: boolean
}

export function AiAssistantDialog({ open, context, onClose, onDirtyChange }: AiAssistantDialogProps) {
  const [tab, setTab] = useState<AiAssistantTab>('generate')
  const [providers, setProviders] = useState<AiProviderSummary[]>([])
  const [templates, setTemplates] = useState<AiTemplate[]>([])
  const [settingsTab, setSettingsTab] = useState<'providers' | 'templates'>('providers')
  const [localError, setLocalError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [promptPreviewOpen, setPromptPreviewOpen] = useState(false)
  const [promptCopied, setPromptCopied] = useState(false)
  const dirtyRef = useRef(false)
  const pendingAction = useRef<(() => void) | null>(null)
  const [confirmMode, setConfirmMode] = useState<'dirty' | 'stream' | 'delete-provider' | 'delete-template' | 'delete-history' | 'clear-history' | 'replace-outline' | 'replace-chapter' | null>(null)
  const contextRef = useRef(context)
  contextRef.current = context
  const activeResultRef = useRef<ResultState | null>(null)
  const [result, setResult] = useState<ResultState | null>(null)
  const resultSync = (next: ResultState | null): void => {
    activeResultRef.current = next
    setResult(next)
  }
  const reportDirty = (dirty: boolean): void => {
    dirtyRef.current = dirty
    onDirtyChange?.(dirty)
  }
  function guarded(action: () => void): void {
    if (dirtyRef.current) {
      pendingAction.current = action
      setConfirmMode('dirty')
      return
    }
    if (activeResultRef.current?.status === 'streaming' || activeResultRef.current?.status === 'cancelling') {
      pendingAction.current = () => {
        const id = activeResultRef.current?.requestId
        if (id !== undefined) void window.stardraft.ai.cancel(id)
        action()
      }
      setConfirmMode('stream')
      return
    }
    action()
  }
  function requestClose(): void {
    guarded(onClose)
  }
  function goToChapterCreation(): void {
    const opener = contextRef.current?.openChapterCreation
    if (opener === undefined) return
    guarded(() => {
      onClose()
      opener()
    })
  }
  async function reloadMeta(): Promise<void> {
    try {
      const [p, t] = await Promise.all([window.stardraft.ai.providers.list(), window.stardraft.ai.templates.list()])
      if (p.ok) setProviders(p.data)
      else setLocalError(p.error.message)
      if (t.ok) setTemplates(t.data)
      else setLocalError(t.error.message)
    } catch (error) {
      setLocalError(errMessage(error, 'AI 配置加载失败，请重试。'))
    }
  }
  useEffect(() => {
    if (!open) {
      reportDirty(false)
      activeResultRef.current = null
      setResult(null)
      setPrepared(null)
      setPrepError(null)
      setPrepBusy(false)
      setStarting(false)
      setApplyMessage(null)
      setApplyBusy(false)
      setNotice(null)
      setPromptPreviewOpen(false)
      setPromptCopied(false)
      return
    }
    setNotice(null)
    setLocalError(null)
    void reloadMeta()
    // Opening loads local AI metadata only; it never triggers a network request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])
  useEffect(() => {
    if (!open) return
    const off = window.stardraft.ai.onEvent((event: AiStreamEvent) => {
      const active = activeResultRef.current
      if (active === null || active.requestId !== event.requestId) return
      if (event.type === 'delta') {
        const next = { ...active, text: active.text + event.text }
        resultSync(next)
      } else if (event.type === 'completed') {
        resultSync({ ...active, status: 'completed', text: event.outputText, usage: event.usage })
        setPrepCycle((value) => value + 1)
      } else if (event.type === 'cancelled') {
        resultSync({ ...active, status: 'cancelled', text: event.outputText, usage: event.usage })
        setPrepCycle((value) => value + 1)
      } else {
        resultSync({ ...active, status: 'failed', text: event.outputText, error: event.error })
        setPrepCycle((value) => value + 1)
      }
    })
    return off
  }, [open])

  function switchTab(next: AiAssistantTab): void {
    if (next === tab) return
    guarded(() => {
      setTab(next)
      setSettingsTab('providers')
      setNotice(null)
      setLocalError(null)
    })
  }
  function requestCloseConfirm(): void {
    if (confirmMode === 'dirty' || confirmMode === 'stream') {
      pendingAction.current = null
      setConfirmMode(null)
      if (confirmMode === 'stream') setNotice('已请求取消当前生成。')
    } else {
      setConfirmMode(null)
    }
  }
  async function confirmDanger(): Promise<void> {
    const action = pendingAction.current
    if (confirmMode === 'dirty' && action !== null) {
      pendingAction.current = null
      setConfirmMode(null)
      reportDirty(false)
      action()
    } else if (confirmMode === 'stream' && action !== null) {
      pendingAction.current = null
      setConfirmMode(null)
      action()
    } else if (confirmMode === 'replace-outline' || confirmMode === 'replace-chapter') {
      setConfirmMode(null)
      await doApply()
    } else {
      setConfirmMode(null)
    }
  }

  const [providerDraft, setProviderDraft] = useState<AiProviderSaveRequest>(emptyProviderDraft())
  const [editingProviderId, setEditingProviderId] = useState<string | null>(null)
  const [providerPresetId, setProviderPresetId] = useState('')
  const [providerBusy, setProviderBusy] = useState(false)
  const [providerMessage, setProviderMessage] = useState<string | null>(null)
  const [templateDraft, setTemplateDraft] = useState<AiTemplateInput>(emptyTemplateDraft())
  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(null)
  const [viewingTemplateId, setViewingTemplateId] = useState<string | null>(null)
  const [templateBusy, setTemplateBusy] = useState(false)
  const [templateMessage, setTemplateMessage] = useState<string | null>(null)

  function editProvider(row: AiProviderSummary | null): void {
    if (dirtyRef.current) {
      pendingAction.current = () => {
        reportDirty(false)
        setProviderMessage(null)
        if (row === null) {
          setEditingProviderId(null)
          setProviderPresetId('')
          setProviderDraft(emptyProviderDraft())
        } else {
          setEditingProviderId(row.id)
          setProviderPresetId(findAiProviderPresetByBaseUrl(row.baseUrl)?.id ?? '')
          setProviderDraft({ id: row.id, name: row.name, baseUrl: row.baseUrl, model: row.model, apiKey: '', reasoningEnabled: row.reasoningEnabled })
        }
      }
      setConfirmMode('dirty')
      return
    }
    setProviderMessage(null)
    if (row === null) {
      setEditingProviderId(null)
      setProviderPresetId('')
      setProviderDraft(emptyProviderDraft())
    } else {
      setEditingProviderId(row.id)
      setProviderPresetId(findAiProviderPresetByBaseUrl(row.baseUrl)?.id ?? '')
      setProviderDraft({ id: row.id, name: row.name, baseUrl: row.baseUrl, model: row.model, apiKey: '', reasoningEnabled: row.reasoningEnabled })
    }
  }
  function editProviderDraft(next: AiProviderSaveRequest): void {
    setProviderDraft(next)
    reportDirty(true)
    setProviderMessage(null)
  }
  async function saveProvider(): Promise<void> {
    if (providerBusy) return
    setProviderBusy(true)
    setProviderMessage(null)
    try {
      const input: AiProviderSaveRequest = { ...providerDraft }
      if (input.id !== undefined && (input.apiKey ?? '').trim() === '') delete input.apiKey
      const saved = await window.stardraft.ai.providers.save(input)
      if (!saved.ok) {
        setProviderMessage(saved.error.fieldErrors?.apiKey ?? saved.error.message)
        return
      }
      reportDirty(false)
      setEditingProviderId(saved.data.id)
      setProviderPresetId(findAiProviderPresetByBaseUrl(saved.data.baseUrl)?.id ?? '')
      setProviderDraft({ id: saved.data.id, name: saved.data.name, baseUrl: saved.data.baseUrl, model: saved.data.model, apiKey: '', reasoningEnabled: saved.data.reasoningEnabled })
      setProviderMessage('配置已保存。API Key 不会再次显示。')
      await reloadMeta()
    } catch (error) {
      setProviderMessage(errMessage(error))
    } finally {
      setProviderBusy(false)
    }
  }
  async function testProvider(): Promise<void> {
    if (providerBusy) return
    setProviderBusy(true)
    setProviderMessage(null)
    try {
      const input: AiProviderTestRequest = { ...providerDraft }
      if (input.id !== undefined && (input.apiKey ?? '').trim() === '') delete input.apiKey
      const tested = await window.stardraft.ai.providers.test(input)
      if (tested.ok) setProviderMessage(`连接成功 · ${tested.data.model} · ${tested.data.latencyMs} ms。测试请求可能计入服务商用量。`)
      else setProviderMessage(`连接失败：${tested.error.message}`)
    } catch (error) {
      setProviderMessage(`连接失败：${errMessage(error)}`)
    } finally {
      setProviderBusy(false)
    }
  }
  function selectProviderPreset(id: string): void {
    setProviderPresetId(id)
    const preset = getAiProviderPreset(id)
    if (preset !== undefined) {
      editProviderDraft({ ...providerDraft, name: preset.label, baseUrl: preset.baseUrl })
    }
  }
  async function setActiveProvider(id: string): Promise<void> {
    setProviderMessage(null)
    const res = await window.stardraft.ai.providers.setActive(id)
    if (!res.ok) setProviderMessage(res.error.message)
    else {
      await reloadMeta()
      setProviderMessage('已切换当前服务商。')
    }
  }
  function askDeleteProvider(): void {
    pendingAction.current = () => {
      void (async () => {
        if (editingProviderId === null) return
        const res = await window.stardraft.ai.providers.remove(editingProviderId)
        if (!res.ok) setProviderMessage(res.error.message)
        else {
          reportDirty(false)
          setEditingProviderId(null)
          setProviderDraft(emptyProviderDraft())
          setProviderMessage('配置已删除，密钥也已移除。历史记录保留。')
          await reloadMeta()
        }
      })()
    }
    setConfirmMode('delete-provider')
  }
  function editTemplate(template: AiTemplate | null, copy = false): void {
    if (dirtyRef.current && !copy) {
      pendingAction.current = () => editTemplate(template, copy)
      setConfirmMode('dirty')
      return
    }
    if (template === null) {
      setEditingTemplateId(null)
      setViewingTemplateId(null)
      setTemplateDraft(emptyTemplateDraft())
      setTemplateMessage(null)
    } else if (copy) {
      setEditingTemplateId(null)
      setViewingTemplateId(null)
      setTemplateDraft({ name: template.builtin ? `副本：${template.name}` : template.name, capability: template.capability, promptText: template.promptText })
      reportDirty(true)
      setTemplateMessage(null)
    } else if (template.builtin) {
      setEditingTemplateId(null)
      setViewingTemplateId(template.id)
      setTemplateMessage('内置模板只读；可复制为自定义模板后编辑。')
    } else {
      setEditingTemplateId(template.id)
      setViewingTemplateId(template.id)
      setTemplateDraft({ name: template.name, capability: template.capability, promptText: template.promptText })
      setTemplateMessage(null)
    }
  }
  async function saveTemplate(): Promise<void> {
    if (templateBusy) return
    setTemplateBusy(true)
    setTemplateMessage(null)
    try {
      const res = editingTemplateId === null
        ? await window.stardraft.ai.templates.create(templateDraft)
        : await window.stardraft.ai.templates.update(editingTemplateId, templateDraft)
      if (!res.ok) setTemplateMessage(res.error.fieldErrors?.promptText ?? res.error.message)
      else {
        reportDirty(false)
        setEditingTemplateId(res.data.id)
        setViewingTemplateId(res.data.id)
        setTemplateDraft({ name: res.data.name, capability: res.data.capability, promptText: res.data.promptText })
        setTemplateMessage('模板已保存。')
        await reloadMeta()
      }
    } catch (error) {
      setTemplateMessage(errMessage(error))
    } finally {
      setTemplateBusy(false)
    }
  }
  async function deleteTemplate(): Promise<void> {
    if (editingTemplateId === null) return
    const res = await window.stardraft.ai.templates.remove(editingTemplateId)
    if (!res.ok) setTemplateMessage(res.error.message)
    else {
      reportDirty(false)
      setEditingTemplateId(null)
      setViewingTemplateId(null)
      setTemplateDraft(emptyTemplateDraft())
      setTemplateMessage('模板已删除。历史快照保留。')
      await reloadMeta()
    }
  }
  function insertVariable(variable: string): void {
    setTemplateDraft((draft) => ({ ...draft, promptText: `${draft.promptText}{{${variable}}}` }))
    reportDirty(true)
  }

  const activeProvider = providers.find((item) => item.isActive) ?? null
  const [capability, setCapability] = useState<AiCapability>('continue')
  const [templateId, setTemplateId] = useState('')
  const [sourceKeys, setSourceKeys] = useState<AiContextSourceKey[]>(defaultSources('continue'))
  const [limitChars, setLimitChars] = useState(20000)
  const [instruction, setInstruction] = useState('')
  const [truncate, setTruncate] = useState<'none' | 'cursor-window'>('none')
  const [prepared, setPrepared] = useState<AiPreparedGeneration | null>(null)
  const [prepError, setPrepError] = useState<string | null>(null)
  const [prepBusy, setPrepBusy] = useState(false)
  const [prepCycle, setPrepCycle] = useState(0)
  const [starting, setStarting] = useState(false)
  const [applyBusy, setApplyBusy] = useState(false)
  const [applyMessage, setApplyMessage] = useState<string | null>(null)
  const [history, setHistory] = useState<AiHistorySummary[]>([])
  const [historyDetail, setHistoryDetail] = useState<AiHistoryDetail | null>(null)
  const [historyMessage, setHistoryMessage] = useState<string | null>(null)
  const [historySelectionId, setHistorySelectionId] = useState<string | null>(null)
  const prepSeq = useRef(0)
  const canUse: Record<AiCapability, boolean> = {
    continue: context?.chapterId != null && context.view === 'write',
    expand: context?.chapterId != null && context.view === 'write',
    condense: context?.chapterId != null && context.view === 'write',
    polish: context?.chapterId != null && context.view === 'write',
    names: true,
    chapter_outline: context?.chapterId != null,
    chapter_body: context?.chapterId != null && context.view === 'write',
  }
  useEffect(() => {
    if (capability !== 'names' && !canUse[capability]) {
      setCapability('names')
      setSourceKeys(defaultSources('names'))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [context?.chapterId, context?.view])
  useEffect(() => {
    if (open && providers.length > 0 && !providers.some((p) => p.isActive)) setTab('settings')
  }, [open, providers])
  useEffect(() => {
    if (!open || activeProvider === null) return
    if (templates.length === 0) return
    const current = templates.find((t) => t.id === templateId)
    if (current === undefined || current.capability !== capability) {
      const builtin = templates.find((t) => t.builtin && t.capability === capability)
      if (builtin !== undefined) setTemplateId(builtin.id)
    }
  }, [open, templates, capability, templateId, activeProvider])
  useEffect(() => {
    if (!open || tab !== 'generate' || activeProvider === null || prepared?.capability !== capability) return
    // Default sources are reset explicitly elsewhere; this only prevents stale template ids.
  }, [open, tab, activeProvider, prepared?.capability, capability])
  function requestForGeneration(): Parameters<typeof window.stardraft.ai.prepare>[0] | null {
    if (activeProvider === null || templateId === '') return null
    const ctx = contextRef.current
    let selection: { from: number; to: number } | null = null
    if (capability === 'continue' || capability === 'expand' || capability === 'condense' || capability === 'polish') {
      selection = ctx?.captureSelection() ?? null
      if (selection === null) return null
    }
    return {
      capability, templateId,
      workId: ctx?.workId ?? null,
      chapterId: ctx?.chapterId ?? null,
      selection, instruction,
      sourceKeys: sourceKeys.length > 0 ? sourceKeys : [],
      limitChars, truncate,
    }
  }
  async function prepareNow(retainNotice = false): Promise<AiPreparedGeneration | null> {
    const request = requestForGeneration()
    const seq = ++prepSeq.current
    if (request === null) {
      setPrepared(null)
      setPrepError(activeProvider === null ? '尚未配置可用的模型服务。请先在「服务与模板」添加配置。' : '请先打开章节并在正文放置光标或选择文字。')
      return null
    }
    setPrepBusy(true)
    try {
      const res = await window.stardraft.ai.prepare(request)
      if (seq !== prepSeq.current) return null
      if (!res.ok) {
        setPrepared(null)
        setPrepError(res.error.message)
        return null
      }
      setPrepared(res.data)
      setPrepError(null)
      void retainNotice
      return res.data
    } catch (error) {
      if (seq === prepSeq.current) setPrepError(errMessage(error, '准备发送摘要失败，请重试。'))
      return null
    } finally {
      if (seq === prepSeq.current) setPrepBusy(false)
    }
  }
  useEffect(() => {
    if (!open || tab !== 'generate' || result?.status === 'streaming' || result?.status === 'cancelling') return
    const timer = window.setTimeout(() => void prepareNow(), 120)
    return () => window.clearTimeout(timer)
    // deliberately depends only on user-facing generation controls + cycle
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, tab, capability, templateId, sourceKeys.join(','), limitChars, instruction, truncate, activeProvider?.id, context?.chapterId, context?.chapterTitle, prepCycle])

  function setCapabilityAndSources(next: AiCapability): void {
    if (next === capability) return
    setCapability(next)
    setSourceKeys(defaultSources(next))
    setTruncate('none')
    setResult(null)
    activeResultRef.current = null
    setPrepared(null)
    setPrepError(null)
    setNotice(null)
    setApplyMessage(null)
  }
  function toggleSource(key: AiContextSourceKey): void {
    setSourceKeys((current) => current.includes(key) ? current.filter((item) => item !== key) : [...current, key])
    setResult(null)
    setTruncate('none')
  }
  async function startGeneration(): Promise<void> {
    if (starting || prepBusy || activeProvider === null) return
    setStarting(true)
    setApplyMessage(null)
    setNotice(null)
    try {
      const ctx = contextRef.current
      if (ctx !== null && capability !== 'names' && (activeProvider.hasKey || ctx !== null)) {
        const flushed = await ctx.flush()
        if (!flushed) {
          setApplyMessage('当前正文保存失败，未发送生成请求。请先处理保存错误。')
          return
        }
      }
      const fresh = await prepareNow(true)
      if (fresh === null) return
      if (result?.status === 'streaming' || result?.status === 'cancelling') return
      if (prepared !== null && (prepared.contextChars !== fresh.contextChars || prepared.target !== null && JSON.stringify(prepared.target) !== JSON.stringify(fresh.target) || prepared.renderedPrompt !== fresh.renderedPrompt)) {
        setNotice('已按保存后的内容更新发送摘要，请核对后再次点击开始生成。')
        return
      }
      if (!fresh.canStart) return
      const requestId = crypto.randomUUID()
      const active: ResultState = { requestId, status: 'streaming', text: '', usage: EMPTY_USAGE, error: null, applied: false }
      resultSync(active)
      const started = await window.stardraft.ai.start({ requestId, preparationId: fresh.preparationId })
      if (!started.ok) {
        resultSync(null)
        setApplyMessage(started.error.message)
        if (started.error.code === 'AI_PREPARATION_STALE') { setPrepared(null); setNotice(started.error.message) }
      }
    } catch (error) {
      resultSync(null)
      setApplyMessage(errMessage(error, '生成失败，请重试。'))
    } finally {
      setStarting(false)
      setPrepCycle((value) => value + 1)
    }
  }
  async function cancelGeneration(): Promise<void> {
    const active = activeResultRef.current
    if (active === null || active.status !== 'streaming') return
    resultSync({ ...active, status: 'cancelling' })
    await window.stardraft.ai.cancel(active.requestId)
  }
  async function doApply(): Promise<void> {
    const active = activeResultRef.current
    const target = prepared?.target
    const ctx = contextRef.current
    if (active === null || active.status !== 'completed' || target === null || target === undefined || ctx === null) return
    if (applyBusy) return
    setApplyBusy(true)
    setApplyMessage(null)
    try {
      let res: { ok: true } | { ok: false; error: string }
      if (target.kind === 'outline') {
        if (ctx.applyOutline === undefined) return setApplyMessage('当前上下文无法写入章节大纲。')
        res = await ctx.applyOutline(target, active.text, active.requestId)
      } else {
        if (ctx.applyBody === undefined) return setApplyMessage('当前上下文无法写入正文。')
        res = await ctx.applyBody(target, active.text, active.requestId)
      }
      if (!res.ok) {
        setApplyMessage(res.error)
        return
      }
      resultSync({ ...active, applied: true })
      setNotice('已应用 AI 结果，可用 Ctrl+Z 撤销。')
      onClose()
    } catch (error) {
      setApplyMessage(errMessage(error, '应用失败，原稿保持不变。'))
    } finally {
      setApplyBusy(false)
    }
  }
  function clickApply(): void {
    const target = prepared?.target
    if (target?.kind === 'outline' && target.expectedOutline.trim().length > 0) setConfirmMode('replace-outline')
    else if (target?.kind === 'body' && target.mode === 'replace_all' && target.expectedText.trim().length > 0) setConfirmMode('replace-chapter')
    else void doApply()
  }
  async function copyResult(text: string, message = '已复制结果。'): Promise<void> {
    if (await copyText(text)) {
      setNotice(message)
    } else {
      setApplyMessage('复制失败，请重新选择文本复制。')
    }
  }
  async function loadHistory(): Promise<void> {
    if (context?.workId === undefined) { setHistory([]); return }
    try {
      const res = await window.stardraft.ai.history.list(context.workId)
      if (res.ok) setHistory(res.data)
      else setHistoryMessage(res.error.message)
    } catch (error) {
      setHistoryMessage(errMessage(error, '历史记录加载失败，请重试。'))
    }
  }
  useEffect(() => {
    if (!open || tab !== 'history') return
    setHistoryMessage(null)
    void loadHistory()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, tab, context?.workId])
  async function chooseHistory(id: string): Promise<void> {
    setHistorySelectionId(id)
    setHistoryMessage(null)
    try {
      const res = await window.stardraft.ai.history.get(id)
      if (res.ok) setHistoryDetail(res.data)
      else setHistoryMessage(res.error.message)
    } catch (error) {
      setHistoryMessage(errMessage(error, '历史详情加载失败。'))
    }
  }
  function askDeleteHistory(id: string): void {
    pendingAction.current = () => { void (async () => {
      const res = await window.stardraft.ai.history.delete(id)
      if (res.ok) { if (historySelectionId === id) { setHistorySelectionId(null); setHistoryDetail(null) }; await loadHistory() }
      else setHistoryMessage(res.error.message)
    })() }
    setConfirmMode('delete-history')
  }
  function askClearHistory(): void {
    if (context === undefined || context === null) return
    pendingAction.current = () => { void (async () => {
      const res = await window.stardraft.ai.history.clear(context.workId)
      if (res.ok) { setHistorySelectionId(null); setHistoryDetail(null); setHistoryMessage(`已清空 ${res.data.deleted} 条生成记录。`); await loadHistory() }
      else setHistoryMessage(res.error.message)
    })() }
    setConfirmMode('clear-history')
  }
  async function revertCurrent(): Promise<void> {
    const detail = historyDetail
    const ctx = contextRef.current
    if (detail === null || ctx?.revert === undefined) return
    setHistoryMessage(null)
    try {
      const plan = await window.stardraft.ai.apply.prepareRevert(detail.id)
      if (!plan.ok) { setHistoryMessage(plan.error.message); return }
      const res = await ctx.revert(plan.data)
      if (!res.ok) { setHistoryMessage(res.error); return }
      setHistoryMessage('已撤销本次应用。')
      const refreshed = await window.stardraft.ai.history.get(detail.id)
      if (refreshed.ok) setHistoryDetail(refreshed.data)
      await loadHistory()
    } catch (error) {
      setHistoryMessage(errMessage(error, '回退失败，未修改正文。'))
    }
  }

  const confirmText: Record<NonNullable<typeof confirmMode>, { title: string; label: string; body: string }> = {
    dirty: { title: '放弃未保存的 AI 设置修改？', label: '放弃修改', body: '尚未保存的服务商配置或模板修改将丢失。' },
    stream: { title: '取消正在进行的生成并离开？', label: '取消生成并离开', body: '已接收的部分不完整，只能查看或复制，不会写入正文。' },
    'delete-provider': { title: '删除服务商配置？', label: '删除配置', body: '已保存的密钥也会移除；历史记录保留，但不再可用该配置。' },
    'delete-template': { title: '删除自定义模板？', label: '删除模板', body: '已有生成历史中的模板快照保留，不受影响。' },
    'delete-history': { title: '删除这条生成记录？', label: '删除记录', body: '不会影响已写入的正文和当前草稿。' },
    'clear-history': { title: '清空当前范围的生成历史？', label: '清空历史', body: '将移除当前范围的全部生成记录，不会改正文、模板或服务商配置。' },
    'replace-outline': { title: '替换当前章节大纲？', label: '替换章节大纲', body: '当前章节的大纲将被 AI 建议替换；生成历史保留前后快照，可在历史中回退。' },
    'replace-chapter': { title: '替换当前章节全部正文？', label: '替换整章正文', body: '当前章节已有的全部正文将被 AI 生成的章节正文替换；原内容会保存为历史回退快照，应用后也可用 Ctrl+Z 撤销。' },
  }
  const c = confirmMode === null ? null : confirmText[confirmMode]
  const activeTemplate = templates.find((t) => t.id === viewingTemplateId) ?? null
  const selectedTemplateList = useMemo(() => templates.filter((t) => t.capability === capability), [templates, capability])
  const generated = result?.status === 'completed'
  const isTransform = capability === 'expand' || capability === 'condense' || capability === 'polish' || capability === 'chapter_body'
  const originalForDiff = prepared?.target?.kind === 'body' ? prepared.target.expectedText : ''
  const diff = isTransform && generated && result !== null ? diffAiText(originalForDiff, result.text) : null
  const target = prepared?.target ?? null
  const targetValid = target === null ? capability === 'names' : target.kind === 'outline' ? true : context !== null && context.canApplyBody(target)
  const previewPrompt = prepared?.renderedPrompt ?? ''
  const templateCapabilityRetired = !isAiAssistantCapability(templateDraft.capability)
  const reasoningControl = inspectAiReasoning(providerDraft.baseUrl ?? '', providerDraft.model ?? '')

  return (
    <>
      <Dialog.Root open={open} onOpenChange={(next) => { if (!next) requestClose() }}>
        <Dialog.Portal>
          <Dialog.Overlay className="dialog-overlay" />
          <Dialog.Content className="dialog-content ai-assistant-dialog" onInteractOutside={(e) => e.preventDefault()}>
            <div className="ai-assistant-head">
              <Dialog.Title className="dialog-title">AI 助手</Dialog.Title>
              <Dialog.Description className="sr-only">AI 助手用于局部快捷写作。配置模型服务、生成、预览并确认应用；整章请使用章节共创。未确认不会写入正文。</Dialog.Description>
              <button type="button" className="icon-button" aria-label="关闭 AI 助手" onClick={requestClose}><X size={18} /></button>
            </div>
            <div className="ai-tabs" role="tablist" aria-label="AI 助手标签">
              {(['generate', 'history', 'settings'] as const).map((value) => (
                <button key={value} type="button" role="tab" aria-selected={tab === value} className={`creative-center-tab${tab === value ? ' is-active' : ''}`} onClick={() => switchTab(value)}>
                  {value === 'generate' ? '写作辅助' : value === 'history' ? '生成历史' : '服务与模板'}
                </button>
              ))}
            </div>
            <div className="ai-dialog-body">
              {localError !== null ? <p className="inline-error" role="alert">{localError}</p> : null}
              {notice !== null ? <p className="inline-notice" role="status">{notice}</p> : null}
              {tab === 'settings' ? (
                <div className="ai-settings">
                  <div className="ai-subtabs" role="tablist" aria-label="服务与模板">
                    <button type="button" role="tab" aria-selected={settingsTab === 'providers'} className={settingsTab === 'providers' ? 'is-active' : ''} onClick={() => setSettingsTab('providers')}>服务商配置</button>
                    <button type="button" role="tab" aria-selected={settingsTab === 'templates'} className={settingsTab === 'templates' ? 'is-active' : ''} onClick={() => setSettingsTab('templates')}>Prompt 模板</button>
                  </div>
                  {settingsTab === 'providers' ? (
                    <div className="ai-provider-layout">
                      <div className="ai-provider-list">
                        <button type="button" className="btn btn-secondary btn-small" onClick={() => editProvider(null)}>＋ 新建配置</button>
                        {providers.map((p) => (
                          <button key={p.id} type="button" className={`ai-provider-item${editingProviderId === p.id ? ' is-selected' : ''}`} onClick={() => editProvider(p)}>
                            <strong>{p.name}</strong><small>{p.model}{p.isActive ? ' · 当前使用' : ''}{p.reasoningEnabled ? '' : ' · 对话推理关闭'}</small>
                          </button>
                        ))}
                      </div>
                      <div className="ai-form">
                        <h3>{editingProviderId === null ? '新建配置' : '编辑配置'}</h3>
                        {providerMessage !== null ? <p className="inline-notice" role="status">{providerMessage}</p> : null}
                        <label className="field-label" htmlFor="ai-provider-preset">服务商预设</label>
                        <select id="ai-provider-preset" className="select" value={providerPresetId} onChange={(e) => selectProviderPreset(e.target.value)}>
                          <option value="">自定义（手动填写）</option>
                          {AI_PROVIDER_PRESETS.map((preset) => <option key={preset.id} value={preset.id}>{preset.label}</option>)}
                        </select>
                        <p className="field-help">
                          {getAiProviderPreset(providerPresetId)?.note ?? '选择后自动补全配置名和 Base URL；仍可修改为其他 OpenAI 兼容地址，不包含账号或密钥。'}
                        </p>
                        <label className="field-label" htmlFor="ai-provider-name">配置名称</label>
                        <input id="ai-provider-name" className="input" value={providerDraft.name} onChange={(e) => editProviderDraft({ ...providerDraft, name: e.target.value })} />
                        <label className="field-label" htmlFor="ai-provider-url">Base URL</label>
                        <input id="ai-provider-url" className="input" placeholder="https://api.example.com/v1" value={providerDraft.baseUrl} onChange={(e) => { setProviderPresetId(findAiProviderPresetByBaseUrl(e.target.value)?.id ?? ''); editProviderDraft({ ...providerDraft, baseUrl: e.target.value }) }} />
                        <p className="field-help">远程地址需 HTTPS；仅本机 localhost / 127.0.0.1 / [::1] 可用 http。</p>
                        <label className="field-label" htmlFor="ai-provider-model">模型名称</label>
                        <input id="ai-provider-model" className="input" placeholder={getAiProviderPreset(providerPresetId)?.modelHint ?? '填写服务商提供的模型名'} value={providerDraft.model} onChange={(e) => editProviderDraft({ ...providerDraft, model: e.target.value })} />
                        <label className="field-label" htmlFor="ai-provider-key">API Key</label>
                        <input id="ai-provider-key" type="password" autoComplete="off" className="input" placeholder={editingProviderId === null ? '远程服务必填；本机回环可留空' : '已保存，留空则保留原密钥'} value={providerDraft.apiKey ?? ''} onChange={(e) => editProviderDraft({ ...providerDraft, apiKey: e.target.value })} />
                        <p className="field-help">只写不读；仅用系统安全存储加密保存，不会明文落盘或回显。</p>
                        <label className="cc-check-label ai-provider-reasoning" htmlFor="ai-provider-reasoning">
                          <input id="ai-provider-reasoning" type="checkbox" checked={reasoningControl.mode === 'forced' ? true : providerDraft.reasoningEnabled !== false} disabled={providerBusy || reasoningControl.mode === 'forced'} onChange={(e) => editProviderDraft({ ...providerDraft, reasoningEnabled: e.target.checked })} />
                          <span>开启对话推理</span>
                        </label>
                        <p className="field-help">
                          {reasoningControl.mode === 'supported' ? `已识别：${reasoningControl.hint}。开启后模型先思考再回答，关闭后直接回答。`
                            : reasoningControl.mode === 'forced' ? `${reasoningControl.hint}，开关无法关闭。`
                            : reasoningControl.mode === 'none' ? '当前模型不是思考模型，这个开关不会影响请求。'
                            : '暂未收录当前服务商或模型的思考开关，切换可能不生效。'}
                        </p>
                        <p className="field-help">
                          复杂任务开着更稳，但更慢、更费 token；关闭更快更省，但章节规划、一致性审查和长文质量可能下降。建议规划与审查保持开启，润色、起名等轻任务再关。
                        </p>
                        <div className="ai-form-actions">
                          <button type="button" className="btn btn-primary" disabled={providerBusy} onClick={() => void saveProvider()}>保存配置</button>
                          <button type="button" className="btn btn-secondary" disabled={providerBusy} onClick={() => void testProvider()}>{providerBusy ? '处理中…' : '测试连接'}</button>
                          {editingProviderId !== null && providers.find((p) => p.id === editingProviderId)?.isActive !== true ? <button type="button" className="btn btn-secondary" disabled={providerBusy} onClick={() => { if (editingProviderId !== null) void setActiveProvider(editingProviderId) }}>设为当前</button> : null}
                          {editingProviderId !== null ? <button type="button" className="btn btn-ghost btn-text-danger" disabled={providerBusy} onClick={askDeleteProvider}>删除配置</button> : null}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="ai-template-layout">
                      <div className="ai-template-list">
                        <button type="button" className="btn btn-secondary btn-small" onClick={() => editTemplate(null)}>＋ 新建模板</button>
                        {templates.map((t) => (
                          <button key={t.id} type="button" className={`ai-template-item${(editingTemplateId ?? viewingTemplateId) === t.id ? ' is-selected' : ''}`} onClick={() => editTemplate(t)}>
                            <strong>{t.name}</strong><small>{aiCapabilityLabel(t.capability)} · {t.builtin ? '内置只读' : '自定义'}</small>
                          </button>
                        ))}
                      </div>
                      <div className="ai-form">
                        <h3>{activeTemplate?.name ?? '新建自定义模板'}</h3>
                        {templateMessage !== null ? <p className="inline-notice" role="status">{templateMessage}</p> : null}
                        {activeTemplate?.builtin && editingTemplateId === null ? <button type="button" className="btn btn-primary" onClick={() => editTemplate(activeTemplate, true)}>复制为自定义</button> : null}
                        {editingTemplateId !== null || activeTemplate === null ? (
                          <>
                            <label className="field-label" htmlFor="ai-template-name">模板名称</label>
                            <input id="ai-template-name" className="input" value={templateDraft.name} onChange={(e) => { setTemplateDraft({ ...templateDraft, name: e.target.value }); reportDirty(true) }} />
                            <label className="field-label" htmlFor="ai-template-capability">适用能力</label>
                            <select id="ai-template-capability" className="select" value={templateDraft.capability} onChange={(e) => { setTemplateDraft({ ...templateDraft, capability: e.target.value as AiCapability }); reportDirty(true) }}>
                              {templateCapabilityRetired ? <option value={templateDraft.capability} disabled>{AI_CAPABILITY_LABELS[templateDraft.capability]}（旧版，已停用）</option> : null}
                              {AI_ASSISTANT_CAPABILITIES.map((item) => <option key={item} value={item}>{AI_CAPABILITY_LABELS[item]}</option>)}
                            </select>
                            {templateCapabilityRetired ? <p className="inline-error">“{AI_CAPABILITY_LABELS[templateDraft.capability]}”已停用：AI 助手只保留续写、扩写、缩写、润色、起名；旧模板不能再保存，请改选能力或删除。</p> : null}
                            <label className="field-label" htmlFor="ai-template-prompt">提示词</label>
                            <textarea id="ai-template-prompt" className="textarea" rows={10} value={templateDraft.promptText} onChange={(e) => { setTemplateDraft({ ...templateDraft, promptText: e.target.value }); reportDirty(true) }} />
                            <div className="ai-variable-chips">{AI_PROMPT_VARIABLES.map((variable) => <button key={variable} type="button" className="chip ai-variable-chip" title={AI_PROMPT_VARIABLE_LABELS[variable]} onClick={() => insertVariable(variable)}>{`{{${variable}}}`}</button>)}</div>
                            <div className="ai-form-actions">
                              <button type="button" className="btn btn-primary" disabled={templateBusy || templateCapabilityRetired} onClick={() => void saveTemplate()}>保存模板</button>
                              {editingTemplateId !== null ? <button type="button" className="btn btn-ghost btn-text-danger" onClick={() => { pendingAction.current = () => { void deleteTemplate() }; setConfirmMode('delete-template') }}>删除模板</button> : null}
                            </div>
                          </>
                        ) : <pre className="ai-template-readonly">{activeTemplate.promptText}</pre>}
                      </div>
                    </div>
                  )}
                </div>
              ) : null}
              {tab === 'generate' ? (
                <div className="ai-generate-layout">
                  <div className="ai-control-panel">
                    <div className="ai-current-provider">
                      {activeProvider !== null ? <>{!activeProvider.keyAvailable ? <span className="field-error">密钥不可用，请重新输入。</span> : null}</> : <><strong>尚未配置可用的模型服务</strong><span className="field-help">只在你点击测试或开始生成时才联网。</span></>}
                      {providers.length > 1 ? (
                        <select
                          className="select ai-provider-switch"
                          aria-label="临时切换本次使用的模型服务"
                          value={activeProvider?.id ?? ''}
                          disabled={starting}
                          onChange={(event) => { void setActiveProvider(event.target.value) }}
                        >
                          {providers.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.model}</option>)}
                        </select>
                      ) : null}
                      <button type="button" className="btn btn-ghost btn-small" onClick={() => setTab('settings')}>管理</button>
                    </div>
                    {/* <p className="field-help">当前服务与「章节共创」共用；这里的调用记在「生成历史」，章节共创的候选与运行记录留在共创视图。</p> */}
                    <div className="ai-scope-note" role="note" aria-label="AI 助手功能定位">
                      <strong>局部即用，整章请走「章节共创」</strong>
                      <p>AI 助手仅提供续写、扩写、缩写、润色、起名五种局部写作辅助，整章请到章节共创。</p>
                      {context?.openChapterCreation !== undefined ? <button type="button" className="btn btn-secondary btn-small" onClick={goToChapterCreation}>去章节共创写整章 →</button> : <p className="ai-scope-hint">打开作品后，从顶部「章节共创」进入完整整章流程。</p>}
                    </div>
                    <div className="ai-capability-grid" role="tablist" aria-label="生成能力">
                      {AI_ASSISTANT_CAPABILITIES.map((item) => (
                        <button key={item} type="button" role="tab" aria-selected={capability === item} disabled={!canUse[item]} className={`ai-capability-button${capability === item ? ' is-active' : ''}`} onClick={() => setCapabilityAndSources(item)}>
                          {AI_CAPABILITY_LABELS[item]}
                        </button>
                      ))}
                    </div>
                    <p className="field-help">{capability === 'names' ? '只生成候选名称；复制不会写入正文或设定。' : canUse[capability] ? (capability === 'continue' ? '结果插入到发起时的光标/选区之后，不删除原文。' : '结果只替换发起时选中的正文范围。') : '请打开作品/章节或在正文选中文字后使用。'}</p>
                    <label className="field-label" htmlFor="ai-template-select">Prompt 模板</label>
                    <div className="ai-template-select-row">
                      <select id="ai-template-select" className="select" value={templateId} onChange={(e) => { setTemplateId(e.target.value); setResult(null); activeResultRef.current = null }}>
                        {selectedTemplateList.map((t) => <option key={t.id} value={t.id}>{t.builtin ? '内置' : '自定义'} · {t.name}</option>)}
                      </select>
                      <button type="button" className="btn btn-ghost btn-small" onClick={() => { setTab('settings'); setSettingsTab('templates') }}>编辑模板</button>
                    </div>
                    <label className="field-label" htmlFor="ai-instruction">补充要求</label>
                    <textarea id="ai-instruction" className="textarea" rows={3} value={instruction} onChange={(e) => { setInstruction(e.target.value); setResult(null) }} placeholder={capability === 'names' ? '人物或地点、题材、性别/风格、避开哪些字…' : '本次想写什么？可留空。'} />
                    <fieldset className="ai-context-picker">
                      <legend>发送给模型的上下文</legend>
                      <p className="field-help">只发送下方勾选的内容；当前章节大纲（细纲）默认已勾选，可取消。不会自动读取作品大纲或全书设定，其他章节、其他作品与未关联设定也不会发送。扩写、缩写、润色会固定读取当前选区作为改写目标，不能取消。</p>
                      {SOURCE_ORDER.map((key) => {
                        const selectionRequired = capability === 'expand' || capability === 'condense' || capability === 'polish'
                        const disabled = (key === 'selection' && (selectionRequired || (!canUse[capability] && context?.view !== 'write') || capability === 'names')) || (key === 'cursor' && context?.view !== 'write') || (key === 'chapter_outline' && context?.chapterId == null)
                        const checked = sourceKeys.includes(key)
                        return (
                          <label key={key} className={`ai-context-row${disabled ? ' is-disabled' : ''}`}>
                            <input type="checkbox" checked={checked} disabled={disabled} onChange={() => toggleSource(key)} />
                            <span>{SOURCE_LABELS[key]}</span>
                            <small>{prepared?.sources.find((s) => s.key === key) ? `${prepared.sources.find((s) => s.key === key)?.includedChars ?? 0} 字` : ''}</small>
                          </label>
                        )
                      })}
                      <label className="field-label" htmlFor="ai-context-limit">上下文上限（字）</label>
                      <input id="ai-context-limit" className="input" type="number" min={1000} max={50000} value={limitChars} onChange={(e) => { const n = Number(e.target.value); setLimitChars(Number.isFinite(n) ? Math.max(1000, Math.min(50000, Math.trunc(n))) : 20000); setTruncate('none'); setResult(null) }} />
                    </fieldset>
                    {prepBusy ? <p className="field-help" role="status">正在准备发送摘要…</p> : null}
                    {prepError !== null ? <p className="inline-error" role="alert">{prepError}</p> : null}
                    {prepared !== null ? (
                      <div className="ai-preflight">
                        <p><strong>本次将发送：{prepared.provider.name} · {prepared.provider.model}</strong></p>
                        <p>上下文 {formatNumber(prepared.contextChars)} / {formatNumber(prepared.contextLimit)} 字{prepared.truncated ? '（已截取）' : ''}；模板 {formatNumber(prepared.templateChars)} 字、补充说明 {formatNumber(prepared.instructionChars)} 字另计。</p>
                        {prepared.sources.length > 0 ? <ul>{prepared.sources.map((s) => <li key={s.key}>{s.label}：{formatNumber(s.includedChars)} 字{s.truncated ? '（截取）' : ''}</li>)}</ul> : null}
                        {prepared.overLimit ? <p className="inline-error" role="alert">{prepared.blockers[0]}</p> : null}
                        {prepared.overLimit && prepared.target !== null && capability !== 'names' ? <button type="button" className="btn btn-secondary btn-small" onClick={() => setTruncate('cursor-window')}>仅保留光标附近</button> : null}
                        <button type="button" className="btn btn-secondary btn-small ai-open-prompt" aria-haspopup="dialog" onClick={() => { setPromptCopied(false); setPromptPreviewOpen(true) }}>放大查看实际发送内容（{formatNumber(prepared.promptChars)} 字）</button>
                      </div>
                    ) : null}
                    {applyMessage !== null ? <p className="inline-error" role="alert">{applyMessage}</p> : null}
                    {result?.status === 'streaming' || result?.status === 'cancelling' ? (
                      <button type="button" className="btn btn-ghost ai-generate-button" disabled={result.status === 'cancelling'} onClick={() => void cancelGeneration()}>{result.status === 'cancelling' ? '正在取消…' : '取消生成'}</button>
                    ) : (
                      <button type="button" className="btn btn-primary ai-generate-button" disabled={starting || prepBusy || prepared === null || !prepared.canStart} onClick={() => void startGeneration()}>{starting ? '正在准备…' : '开始生成'}</button>
                    )}
                  </div>
                  <div className="ai-result-panel">
                    {result === null ? <div className="panel-empty"><p>准备好后，在左侧点击生成</p><p className="field-help">结果会先显示在这里，不会自动写入正文。你可以检查、复制，或明确点击插入/替换。</p></div> : (
                      <>
                        <div className="ai-result-head"><strong>{result.status === 'completed' ? '生成结果' : result.status === 'streaming' || result.status === 'cancelling' ? '正在生成' : result.status === 'cancelled' ? '已取消 · 不完整' : '生成失败'}</strong><span>{result.status === 'streaming' ? `已接收 ${formatNumber(Array.from(result.text).length)} 字` : ''}</span></div>
                        {result.status === 'failed' ? <p className="inline-error" role="alert">{result.error?.message ?? '生成失败，原稿未改变。'}</p> : null}
                        {result.status === 'cancelled' ? <p className="inline-notice">已接收的部分不完整，不能写入正文；可复制或重新生成。</p> : null}
                        {diff !== null ? (
                          <div className="ai-diff-grid">
                            <div><h4>原文</h4><pre className="ai-result-text">{diff.original.map((seg, i) => <span key={i} className={`diff-${seg.kind}`}>{seg.text}</span>)}</pre></div>
                            <div><h4>AI 建议</h4><pre className="ai-result-text">{diff.revised.map((seg, i) => <span key={i} className={`diff-${seg.kind}`}>{seg.text}</span>)}</pre></div>
                          </div>
                        ) : <pre className="ai-result-text" aria-label="AI 生成结果">{result.text}</pre>}
                        {result.status === 'completed' ? (
                          <div className="ai-result-actions">
                            {capability === 'names' ? null : targetValid ? <button type="button" className="btn btn-primary" disabled={applyBusy || result.applied} onClick={clickApply}>{applyBusy ? '正在写入…' : capability === 'continue' ? '插入到光标处' : capability === 'chapter_outline' ? '替换章节大纲' : capability === 'chapter_body' ? (target?.kind === 'body' && target.expectedText.trim().length > 0 ? '替换整章正文' : '写入整章正文') : '替换原选区'}</button> : <p className="inline-error">原文已变化，请复制结果或重新生成。</p>}
                            <button type="button" className="btn btn-secondary" onClick={() => void copyResult(result.text)}>复制结果</button>
                            <button type="button" className="btn btn-ghost" onClick={() => { setResult(null); activeResultRef.current = null; setPrepCycle((v) => v + 1) }}>重新生成</button>
                          </div>
                        ) : result.status !== 'streaming' && result.status !== 'cancelling' && result.text.length > 0 ? <button type="button" className="btn btn-secondary" onClick={() => void copyResult(result.text, '已复制已接收的部分。')}>复制已接收部分</button> : null}
                        {result.usage.totalTokens !== null ? <p className="field-help">用量：输入 {result.usage.promptTokens ?? '—'} / 输出 {result.usage.completionTokens ?? '—'} / 合计 {result.usage.totalTokens}</p> : result.status === 'completed' ? <p className="field-help">用量未返回</p> : null}
                      </>
                    )}
                  </div>
                </div>
              ) : null}
              {tab === 'history' ? (
                <div className="ai-history-layout">
                  <div className="ai-history-list">
                    <div className="ai-history-top"><strong>{context?.workId !== null && context?.workId !== undefined ? `生成历史 · ${context.workTitle}` : '生成历史 · 未关联作品'}</strong><button type="button" className="btn btn-ghost btn-small btn-text-danger" disabled={history.length === 0} onClick={askClearHistory}>清空历史</button></div>
                    <p className="field-help">保留最近 200 条，仅本机保存。</p>
                    {historyMessage !== null ? <p className="inline-notice" role="status">{historyMessage}</p> : null}
                    {history.length === 0 ? <div className="panel-empty"><p>还没有生成记录</p><p className="field-help">每次点击开始生成后，结果会保存在这里，方便回看或复制。</p></div> : history.map((item) => (
                      <button key={item.id} type="button" className={`ai-history-item${historySelectionId === item.id ? ' is-selected' : ''}`} onClick={() => void chooseHistory(item.id)}>
                        <strong>{aiCapabilityLabel(item.capability)} · {item.status === 'completed' ? (item.applicationState === 'applied' ? '已应用' : item.applicationState === 'reverted' ? '已回退' : '已完成') : item.status === 'cancelled' ? '已取消' : '失败'}</strong>
                        <span>{item.chapterTitle || (item.workId === null ? '未关联作品' : '')} · {item.model}</span>
                        <small>{item.outputPreview || item.errorMessage || '没有可用结果'}</small>
                      </button>
                    ))}
                  </div>
                  <div className="ai-history-detail">
                    {historyDetail === null ? <div className="panel-empty"><p>选择一条历史记录查看详情</p></div> : (
                      <>
                        <h3>{aiCapabilityLabel(historyDetail.capability)} · {historyDetail.chapterTitle || '未关联作品'}</h3>
                        <p className="field-help">{new Date(historyDetail.createdAt).toLocaleString('zh-CN')} · {historyDetail.providerName} / {historyDetail.model}</p>
                        {historyDetail.errorMessage !== null ? <p className="inline-error" role="alert">{historyDetail.errorMessage}</p> : null}
                        <pre className="ai-result-text">{historyDetail.outputText || '没有可用结果'}</pre>
                        <p className="field-help">上下文 {historyDetail.contextChars}/{historyDetail.contextLimit} 字 · 模板 {historyDetail.templateChars} 字 · 说明 {historyDetail.instructionChars} 字 · 用量 {historyDetail.usage.totalTokens === null ? '未返回' : historyDetail.usage.totalTokens}</p>
                        <p className="field-help">模板快照：{historyDetail.templateName} · 来源 {historyDetail.sources.map((s) => `${s.label}(${s.includedChars})`).join('、') || '无'}</p>
                        {historyDetail.target !== null && historyDetail.status === 'completed' ? <div className="ai-result-actions">
                          {historyDetail.applicationState === 'none' && context?.applyBody !== undefined ? <p className="field-help">历史中的未应用结果仅供复制，避免旧目标误写；需要写入请重新生成。</p> : null}
                          {historyDetail.application?.canRevert ? <button type="button" className="btn btn-secondary" onClick={() => void revertCurrent()}>撤销本次应用</button> : historyDetail.applicationState === 'applied' ? <p className="field-help">应用后内容又被修改，无法安全回退。你仍可复制这里的结果和原文。</p> : null}
                        </div> : null}
                        <div className="ai-result-actions">
                          {historyDetail.outputText.length > 0 ? <button type="button" className="btn btn-secondary" onClick={() => void copyResult(historyDetail.outputText)}>复制结果</button> : null}
                          <button type="button" className="btn btn-ghost btn-text-danger" onClick={() => askDeleteHistory(historyDetail.id)}>删除记录</button>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              ) : null}
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      <Dialog.Root open={promptPreviewOpen} onOpenChange={(next) => { setPromptPreviewOpen(next); if (!next) setPromptCopied(false) }}>
        <Dialog.Portal>
          <Dialog.Overlay className="dialog-overlay ai-preview-overlay" />
          <Dialog.Content className="dialog-content ai-preview-dialog" aria-describedby="ai-preview-description">
            <div className="ai-preview-head">
              <div>
                <Dialog.Title className="dialog-title">实际发送给模型的内容</Dialog.Title>
                <Dialog.Description id="ai-preview-description" className="field-help">只读预览。这里就是点击“开始生成”时将发送的完整 Prompt，包含系统模板、所选上下文与补充要求；凭据不会出现在其中。</Dialog.Description>
              </div>
              <Dialog.Close asChild><button type="button" className="icon-button" aria-label="关闭发送内容预览"><X size={18} /></button></Dialog.Close>
            </div>
            {prepared !== null ? (
              <div className="ai-preview-meta">
                <span>{AI_CAPABILITY_LABELS[prepared.capability]} · {prepared.provider.name} / {prepared.provider.model}</span>
                <span>{formatNumber(prepared.promptChars)} 字 · 上下文 {formatNumber(prepared.contextChars)} / {formatNumber(prepared.contextLimit)} 字</span>
              </div>
            ) : null}
            <pre className="ai-full-prompt" tabIndex={0} aria-label="完整发送内容">{previewPrompt}</pre>
            <div className="ai-preview-actions">
              <button type="button" className="btn btn-secondary" onClick={() => { void copyText(previewPrompt).then((copied) => setPromptCopied(copied)) }}>{promptCopied ? '已复制完整内容' : '复制完整内容'}</button>
              <Dialog.Close asChild><button type="button" className="btn btn-secondary">关闭预览</button></Dialog.Close>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      <ConfirmDialog open={confirmMode !== null} title={c?.title ?? ''} confirmLabel={c?.label ?? '确认'} cancelLabel="取消" tone="danger" onCancel={requestCloseConfirm} onConfirm={() => { if (confirmMode === 'delete-provider' || confirmMode === 'delete-template' || confirmMode === 'delete-history' || confirmMode === 'clear-history') { const action = pendingAction.current; pendingAction.current = null; setConfirmMode(null); action?.() } else { void confirmDanger() } }}>
        <p>{c?.body ?? ''}</p>
      </ConfirmDialog>
    </>
  )
}
