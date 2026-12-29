import { useCallback, useEffect, useRef, useState, type DragEvent as ReactDragEvent } from 'react'
import * as DropdownMenu from '@radix-ui/react-dropdown-menu'
import {
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  Download,
  FileText,
  GripVertical,
  Library,
  LoaderCircle,
  MoreHorizontal,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Settings,
  Sparkles,
  Trash2,
  TriangleAlert,
  Upload,
  X,
} from 'lucide-react'
import type {
  ChapterContent,
  ChapterMeta,
  ChapterMoveResult,
  ImportCommitResult,
  PlotThreadDetail,
  PreflightIssue,
  AiBodyTarget,
  AiOutlineTarget,
  AiRevertPlan,
  PmDoc,
  SaveDraftResult,
  SearchHit,
  SnapshotRestoreResult,
  VolumeNode,
  WorkSummary,
  WorkTree,
} from '@shared/types'
import { chapterTitleSchema, volumeTitleSchema } from '@shared/schemas'
import { TOGGLE_ASSISTANT_EVENT } from '@core/shortcuts'
import { countDoc } from '@core/word-count'
import { dailyProgressPercent, progressPercent } from '@core/progress'
import { proseMirrorRangeForTextOffset } from '@core/search'
import { useAppStore } from '../stores/appStore'
import { SaveController, type SaveSnapshot } from '../lib/saveController'
import { setCloseHandler } from '../lib/closeBridge'
import { registerActiveDraftFlush } from '../lib/activeDraftFlush'
import {
  formatClockTime,
  formatNumber,
  formatSignedNumber,
} from '../lib/format'
import { ChapterEditor, type ChapterEditorHandle } from './ChapterEditor'
import { WorkFormDialog } from './WorkFormDialog'
import { ExportDialog } from './ExportDialog'
import { ConfirmDialog } from './ConfirmDialog'
import { CloseFailureDialog } from './CloseFailureDialog'
import { HistoryDialog } from './HistoryDialog'
import { RecycleBinDialog } from './RecycleBinDialog'
import { ImportChaptersDialog } from './ImportChaptersDialog'
import { ChapterMoveDialog } from './ChapterMoveDialog'
import type { SettingsTab } from './SettingsDialog'
import { OutlineView, type OutlineViewHandle } from './OutlineView'
import { ChapterCardsView } from './ChapterCardsView'
import {
  PlotThreadsView,
  type PlotThreadsViewHandle,
} from './PlotThreadsView'
import { ChapterCluesPopover } from './ChapterCluesPopover'
import { WorkspaceViewBar, type WorkspaceView } from './WorkspaceViewBar'
import { SettingLibraryView, type SettingLibraryViewHandle } from './SettingLibraryView'
import { StoryBibleView } from './StoryBibleView'
import { ChapterCreationView, type ChapterCreationViewHandle } from './ChapterCreationView'
import { SettingQuickLookup } from './SettingQuickLookup'
import {
  CreativeCenterDialog,
  type CreativeCenterTab,
} from './CreativeCenterDialog'
import { PreflightDialog } from './PreflightDialog'
import { AiAssistantDialog, type AiAssistantContext } from './AiAssistantDialog'
import { AssistantPane } from './AssistantPane'
import { AssistantBall } from './AssistantBall'
import type { AgentRunView } from '@shared/agent'
import { WritingHud } from './WritingHud'
import { fillDemoPeople, fillWorkOutline } from '../lib/tour-fill'
import { useRhythmHeartbeat } from '../lib/use-rhythm-heartbeat'

interface WorkspacePageProps {
  workId: string
  autoFocusTitle?: boolean
  onBack: () => void
  onSwitchWork: (workId: string) => void
  onOpenSettings: (tab?: SettingsTab) => void
  onOpenSearch?: () => void
  pendingSearchHit?: SearchHit | null
  onSearchHitHandled?: () => void
  /** 上报当前编辑的章节，供外壳的搜索面板默认选中「这一章」。 */
  onActiveChapterChange?: (chapterId: string | null) => void
  /** Incremented by the shell after an outside write (e.g. batch replace) that should reload the open chapter. */
  externalChangeSignal?: number
  /** 新手引导「帮我填好」：由上层递增 token 触发。 */
  tourFill?: { step: string; token: number } | null
  /** 新手引导进入第 3/4/5 步时由上层下发：把工作区切到指定面板。 */
  tourNav?: { view: 'write' | 'outline' | 'settings'; token: number } | null
}

type Editing =
  | { kind: 'volume' | 'chapter'; id: string; value: string; isNew: boolean }
  | null

type ConfirmTarget =
  | { kind: 'chapter'; chapter: ChapterMeta }
  | { kind: 'volume'; volume: VolumeNode }
  | null

type DragState = { type: 'volume' | 'chapter'; id: string; volumeId?: string }

const IDLE_SNAPSHOT: SaveSnapshot = { status: 'saved', lastSavedAt: null, error: null }

function moveId(ids: string[], sourceId: string, targetId: string): string[] | null {
  const from = ids.indexOf(sourceId)
  const to = ids.indexOf(targetId)
  if (from < 0 || to < 0 || from === to) return null
  const next = [...ids]
  const moved = next[from]
  if (moved === undefined) return null
  next.splice(from, 1)
  next.splice(to, 0, moved)
  return next
}

function cleanReason(error: string | null): string {
  const reason = error?.trim() || '无法写入作品数据'
  return reason.replace(/[。.!！]+$/u, '')
}

function SaveStatusPill({
  snapshot,
  onRetry,
}: {
  snapshot: SaveSnapshot
  onRetry: () => void
}) {
  if (snapshot.status === 'error') {
    return (
      <button
        type="button"
        className="save-status save-status-error"
        data-save-status="error"
        title="点击重试保存"
        onClick={onRetry}
      >
        <TriangleAlert size={15} strokeWidth={1.75} />
        <span>保存失败</span>
      </button>
    )
  }

  let label = '已保存'
  if (snapshot.status === 'saved') {
    label = snapshot.lastSavedAt === null ? '已保存' : `已保存 · ${formatClockTime(snapshot.lastSavedAt)}`
  } else if (snapshot.status === 'saving') {
    label = '保存中'
  } else if (snapshot.status === 'dirty') {
    label = '有未保存修改'
  }

  return (
    <div
      className={`save-status save-status-${snapshot.status}`}
      data-save-status={snapshot.status}
      aria-live="polite"
    >
      {snapshot.status === 'saving' ? (
        <LoaderCircle size={15} strokeWidth={1.75} className="spin" />
      ) : (
        <span className={`save-dot save-dot-${snapshot.status}`} aria-hidden="true" />
      )}
      <span>{label}</span>
    </div>
  )
}

export function WorkspacePage({
  workId,
  autoFocusTitle = false,
  onBack,
  onSwitchWork,
  onOpenSettings,
  onOpenSearch,
  pendingSearchHit = null,
  externalChangeSignal,
  onSearchHitHandled,
  onActiveChapterChange,
  tourFill = null,
  tourNav = null,
}: WorkspacePageProps) {
  const settings = useAppStore((state) => state.settings)
  const today = useAppStore((state) => state.today)
  const works = useAppStore((state) => state.works)

  const [tree, setTree] = useState<WorkTree | null>(null)
  const treeRef = useRef<WorkTree | null>(null)
  const [writingFocused, setWritingFocused] = useState(() => !document.hidden)
  const [chapter, setChapter] = useState<ChapterContent | null>(null)
  const [editorRevision, setEditorRevision] = useState(0)
  const [activeChapterId, setActiveChapterId] = useState<string | null>(null)
  const activeIdRef = useRef<string | null>(null)
  const [title, setTitle] = useState('')
  const [wordCount, setWordCount] = useState(0)
  const [saveSnapshot, setSaveSnapshot] = useState<SaveSnapshot>(IDLE_SNAPSHOT)
  const [focusMode, setFocusMode] = useState(false)
  const [assistantOpen, setAssistantOpen] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('stardraft.assistant.collapsed') !== '1'
    } catch {
      return true
    }
  })
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [loadToken, setLoadToken] = useState(0)
  const [structureBusy, setStructureBusy] = useState(false)
  const structureLock = useRef(false)
  /**
   * 助手任务结案后的视图刷新信号（v2.0）：
   * 大纲要同步被改过的已保存文本，故事圣经 / 共创要重拉数据。
   */
  const [outlineExternalRevision, setOutlineExternalRevision] = useState(0)
  const [storyRefreshToken, setStoryRefreshToken] = useState(0)
  const [creationReloadKey, setCreationReloadKey] = useState(0)
  const saveStatusRef = useRef<SaveSnapshot['status']>('saved')
  saveStatusRef.current = saveSnapshot.status
  const [actionError, setActionError] = useState<string | null>(null)
  const [workFormOpen, setWorkFormOpen] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)
  const [historyState, setHistoryState] = useState<{
    chapterId: string
    title: string
    content: PmDoc
  } | null>(null)
  const [recycleOpen, setRecycleOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [selectionMode, setSelectionMode] = useState(false)
  const [selectedChapters, setSelectedChapters] = useState<Set<string>>(() => new Set())
  const [moveTarget, setMoveTarget] = useState<string[] | null>(null)
  const [flashChapterId, setFlashChapterId] = useState<string | null>(null)
  const [actionNotice, setActionNotice] = useState<string | null>(null)
  const [confirmTarget, setConfirmTarget] = useState<ConfirmTarget>(null)
  const [editing, setEditingState] = useState<Editing>(null)
  const editingRef = useRef<Editing>(null)
  const [editError, setEditError] = useState<string | null>(null)
  const editInputRef = useRef<HTMLInputElement>(null)
  const renameMenuOpenedRef = useRef(false)
  const [closeDialogOpen, setCloseDialogOpen] = useState(false)
  const [closeBusy, setCloseBusy] = useState(false)
  const pendingTitleFocus = useRef(autoFocusTitle)
  const editorHandleRef = useRef<ChapterEditorHandle | null>(null)
  const reportWritingInput = useRhythmHeartbeat(workId, activeChapterId)
  /** 助手侧栏的收起态只记本机（与悬浮条同口径），不入库。 */
  const toggleAssistant = useCallback((next: boolean) => {
    setAssistantOpen(next)
    try {
      window.localStorage.setItem('stardraft.assistant.collapsed', next ? '0' : '1')
    } catch {
      /* 存不了就只用本次会话的展开态 */
    }
  }, [])
  // Ctrl+J（App 层收键后广播）：翻转右侧助手列；专注模式没有助手列，弹窗打开时不抢键。
  useEffect(() => {
    function onToggleAssistant(): void {
      if (focusMode) return
      if (document.querySelector('[role="dialog"], [role="alertdialog"]') !== null) return
      toggleAssistant(!assistantOpen)
    }
    window.addEventListener(TOGGLE_ASSISTANT_EVENT, onToggleAssistant)
    return () => window.removeEventListener(TOGGLE_ASSISTANT_EVENT, onToggleAssistant)
  }, [assistantOpen, focusMode, toggleAssistant])
  const [dragState, setDragState] = useState<DragState | null>(null)
  const [dropKey, setDropKey] = useState<string | null>(null)
  const [view, setView] = useState<WorkspaceView>('write')
  const viewRef = useRef<WorkspaceView>('write')
  viewRef.current = view
  const [threadDetails, setThreadDetails] = useState<PlotThreadDetail[]>([])
  const [cluesTarget, setCluesTarget] = useState<{ chapterId: string; chapterTitle: string } | null>(null)
  const [threadsInitialId, setThreadsInitialId] = useState<string | null>(null)
  const [pendingLeave, setPendingLeave] = useState<WorkspaceView | 'back' | 'search' | null>(null)
  const [collapsedVolumes, setCollapsedVolumes] = useState<Set<string>>(() => new Set())
  const [pendingSwitchWork, setPendingSwitchWork] = useState<string | null>(null)
  useEffect(() => {
    if (activeChapterId === null) return
    const activeVolume = treeRef.current?.volumes.find((volume) => volume.chapters.some((chapter) => chapter.id === activeChapterId))
    if (activeVolume === undefined) return
    setCollapsedVolumes((current) => { if (!current.has(activeVolume.id)) return current; const next = new Set(current); next.delete(activeVolume.id); return next })
  }, [activeChapterId])
  useEffect(() => {
    onActiveChapterChange?.(activeChapterId)
  }, [activeChapterId, onActiveChapterChange])
  const [closeThreadGuard, setCloseThreadGuard] = useState(false)
  const outlineRef = useRef<OutlineViewHandle | null>(null)
  const [outlinePane, setOutlinePane] = useState<'chapter' | 'work'>('work')
  const threadsRef = useRef<PlotThreadsViewHandle | null>(null)
  const settingsRef = useRef<SettingLibraryViewHandle | null>(null)
  const creationRef = useRef<ChapterCreationViewHandle | null>(null)
  const [quickLookupOpen, setQuickLookupOpen] = useState(false)
  /** 写作页左侧目录栏是否收起：只记在本机，换作品/重启都沿用上次的选择。 */
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('stardraft.workspace.sidebarCollapsed') === '1'
    } catch {
      return false
    }
  })

  function applySidebarCollapsed(next: boolean): void {
    setSidebarCollapsed(next)
    if (next) setQuickLookupOpen(false)
    try {
      window.localStorage.setItem('stardraft.workspace.sidebarCollapsed', next ? '1' : '0')
    } catch {
      // 本机偏好写不进去不影响本次使用
    }
  }

  function toggleSidebar(): void {
    applySidebarCollapsed(!sidebarCollapsed)
  }

  const [creatorCenter, setCreatorCenter] = useState<{
    open: boolean
    tab: CreativeCenterTab
  }>({ open: false, tab: 'materials' })
  const [aiOpen, setAiOpen] = useState(false)
  const aiDirtyRef = useRef(false)
  const handleAiDirty = useCallback((dirty: boolean) => {
    aiDirtyRef.current = dirty
  }, [])
  const [closeAiGuard, setCloseAiGuard] = useState(false)
  const materialDirtyRef = useRef(false)
  const materialInsertTargetRef = useRef<{
    chapterId: string
    range: { from: number; to: number }
  } | null>(null)
  const [closeMaterialGuard, setCloseMaterialGuard] = useState(false)
  const [preflightOpen, setPreflightOpen] = useState(false)
  const pendingPreflightSelectionRef = useRef<{
    chapterId: string
    from: number
    to: number
  } | null>(null)
  const searchHandlingRef = useRef<SearchHit | null>(null)
  const flushCurrentContentRef = useRef<() => Promise<boolean>>(async () => true)
  const openSearchRef = useRef<() => void>(() => undefined)
  const handleMaterialDirty = useCallback((dirty: boolean) => {
    materialDirtyRef.current = dirty
  }, [])

  function openCreativeCenter(tab: CreativeCenterTab = 'materials'): void {
    if (viewRef.current === 'write' && chapter !== null) {
      const range = editorHandleRef.current?.captureBodySelection() ?? null
      materialInsertTargetRef.current =
        range === null ? null : { chapterId: chapter.id, range }
    } else {
      materialInsertTargetRef.current = null
    }
    setCreatorCenter({ open: true, tab })
  }

  function closeCreativeCenter(): void {
    setCreatorCenter((previous) => ({ ...previous, open: false }))
    materialInsertTargetRef.current = null
  }

  function handleInsertMaterial(body: string): { ok: true } | { ok: false; error: string } {
    const target = materialInsertTargetRef.current
    if (target === null || chapter === null || target.chapterId !== chapter.id) {
      return { ok: false, error: '当前章节或光标位置已变化，请关闭素材库后重新打开并插入。' }
    }
    const result = editorHandleRef.current?.insertMaterialText(target.range, body)
    if (result === undefined || !result.ok) {
      return result ?? { ok: false, error: '当前没有可插入的正文编辑器。' }
    }
    materialInsertTargetRef.current = null
    setActionNotice('已插入素材，可在正文中按 Ctrl+Z 撤销')
    return { ok: true }
  }

  async function handleOpenPreflight(): Promise<void> {
    if (viewRef.current === 'write') {
      const saved = await controller.flush()
      if (!saved) return
    }
    setPreflightOpen(true)
  }

  function handleOpenPreflightLocation(issue: PreflightIssue): void {
    setPreflightOpen(false)
    if (issue.type === 'empty_chapter' || issue.type === 'duplicate_title') {
      if (issue.chapterId !== chapter?.id) void selectChapter(issue.chapterId)
      return
    }
    if (issue.from === null || issue.to === null) {
      if (issue.chapterId !== chapter?.id) void selectChapter(issue.chapterId)
      return
    }
    if (issue.chapterId === chapter?.id) {
      editorHandleRef.current?.selectRange(issue.from, issue.to)
    } else {
      pendingPreflightSelectionRef.current = {
        chapterId: issue.chapterId,
        from: issue.from,
        to: issue.to,
      }
      void selectChapter(issue.chapterId)
    }
  }

  async function waitForUi(): Promise<void> {
    await new Promise<void>((resolve) => window.setTimeout(resolve, 30))
  }

  function aiContext(): AiAssistantContext {
    const work = treeRef.current
    const currentChapter = work?.volumes.flatMap((volume) => volume.chapters).find((item) => item.id === activeIdRef.current)
    const contextWorkId = work?.work.id ?? workId
    const applyBody = async (
      target: AiBodyTarget,
      text: string,
      generationId: string,
    ): Promise<{ ok: true } | { ok: false; error: string }> => {
      if (viewRef.current !== 'write' || activeIdRef.current !== target.chapterId) {
        return { ok: false, error: '当前章节已变化，请复制结果或重新生成。' }
      }
      const handle = editorHandleRef.current
      if (handle === null || (target.mode !== 'replace_all' && !handle.matchesAiTarget(target))) {
        return { ok: false, error: '原文已变化，无法按原选区应用。请复制结果或重新生成。' }
      }
      const applied =
        target.mode === 'replace_all'
          ? handle.replaceAiChapter(text)
          : handle.applyAiText({ from: target.from, to: target.to }, text)
      if (!applied.ok) return applied
      if (applied.appliedText !== text) {
        return { ok: false, error: `正文已写入编辑器，但写入范围校验不一致（${applied.afterFrom}-${applied.afterTo}：${JSON.stringify(applied.appliedText)}）。可用 Ctrl+Z 撤销。` }
      }
      const saved = await controller.flush()
      if (!saved) return { ok: false, error: '已写入编辑器，但当前正文保存失败。内容仍保留，可重试保存或按 Ctrl+Z 撤销。' }
      const committed = await window.stardraft.ai.apply.commit({
        generationId,
        afterFrom: applied.afterFrom,
        afterTo: applied.afterTo,
      })
      if (!committed.ok) {
        return { ok: false, error: `已写入编辑器，但历史状态未能确认：${committed.error.message} 可用 Ctrl+Z 撤销。` }
      }
      setActionNotice('已应用 AI 结果，可用 Ctrl+Z 撤销')
      return { ok: true }
    }
    const applyOutline = async (
      target: AiOutlineTarget,
      text: string,
      generationId: string,
    ): Promise<{ ok: true } | { ok: false; error: string }> => {
      if (activeIdRef.current !== target.chapterId) return { ok: false, error: '当前章节已变化，请重新生成。' }
      if (viewRef.current !== 'outline') {
        const switched = await attemptViewChange('outline')
        if (!switched) return { ok: false, error: '无法切换到大纲视图，请先处理当前视图的未保存修改。' }
        await waitForUi()
      }
      const current = treeRef.current?.volumes
        .flatMap((volume) => volume.chapters)
        .find((item) => item.id === target.chapterId)
      if (current === undefined || current.outline !== target.expectedOutline) {
        return { ok: false, error: '当前章节大纲已变化，请复制结果或重新生成。' }
      }
      const handle = outlineRef.current
      if (handle === null) return { ok: false, error: '大纲编辑器尚未准备好，请重试。' }
      const applied = handle.applyAiOutline(target.chapterId, text)
      if (!applied.ok) return applied
      const saved = await handle.flush()
      if (!saved) return { ok: false, error: '已写入大纲编辑器，但保存失败；内容仍在，可重试保存或按 Ctrl+Z 撤销。' }
      const committed = await window.stardraft.ai.apply.commit({
        generationId,
        afterFrom: null,
        afterTo: null,
      })
      if (!committed.ok) return { ok: false, error: `已写入大纲，但历史状态未能确认：${committed.error.message}` }
      setActionNotice('已应用 AI 大纲，可用 Ctrl+Z 撤销或从历史回退')
      return { ok: true }
    }
    const revert = async (plan: AiRevertPlan): Promise<{ ok: true } | { ok: false; error: string }> => {
      if (plan.kind === 'body') {
        if (plan.from === null || plan.to === null) return { ok: false, error: '回退范围无效。' }
        if (viewRef.current !== 'write') {
          const switched = await attemptViewChange('write')
          if (!switched) return { ok: false, error: '无法切换到写作视图，请先处理当前未保存修改。' }
          await waitForUi()
        }
        if (activeIdRef.current !== plan.chapterId) {
          await selectChapter(plan.chapterId)
          await waitForUi()
        }
        if (activeIdRef.current !== plan.chapterId) return { ok: false, error: '无法打开目标章节，回退未执行。' }
        const handle = editorHandleRef.current
        if (handle === null) return { ok: false, error: '目标章节编辑器尚未准备好，请重试。' }
        const applied =
          plan.mode === 'replace_all'
            ? handle.replaceAiChapter(plan.beforeText)
            : handle.applyAiText({ from: plan.from, to: plan.to }, plan.beforeText)
        if (!applied.ok) return applied
        const saved = await controller.flush()
        if (!saved) return { ok: false, error: '已恢复到编辑器，但保存失败；内容仍在，可重试保存或按 Ctrl+Z。' }
        const committed = await window.stardraft.ai.apply.commitRevert({
          generationId: plan.generationId,
          restoredFrom: applied.afterFrom,
          restoredTo: applied.afterTo,
        })
        if (!committed.ok) return { ok: false, error: `已恢复到编辑器，但历史状态未能确认：${committed.error.message}` }
        setActionNotice('已撤销本次 AI 应用')
        return { ok: true }
      }
      if (viewRef.current !== 'outline') {
        const switched = await attemptViewChange('outline')
        if (!switched) return { ok: false, error: '无法切换到大纲视图，请先处理当前未保存修改。' }
        await waitForUi()
      }
      if (activeIdRef.current !== plan.chapterId) {
        await selectChapter(plan.chapterId)
        await waitForUi()
      }
      if (activeIdRef.current !== plan.chapterId) return { ok: false, error: '无法打开目标章节，回退未执行。' }
      const handle = outlineRef.current
      if (handle === null) return { ok: false, error: '大纲编辑器尚未准备好，请重试。' }
      const applied = handle.applyAiOutline(plan.chapterId, plan.beforeText)
      if (!applied.ok) return applied
      const saved = await handle.flush()
      if (!saved) return { ok: false, error: '已将大纲恢复到编辑器，但保存失败。' }
      const committed = await window.stardraft.ai.apply.commitRevert({
        generationId: plan.generationId,
        restoredFrom: null,
        restoredTo: null,
      })
      if (!committed.ok) return { ok: false, error: `已恢复大纲，但历史状态未能确认：${committed.error.message}` }
      setActionNotice('已撤销本次 AI 应用')
      return { ok: true }
    }
    return {
      workId: contextWorkId,
      workTitle: work?.work.title ?? '',
      chapterId: activeIdRef.current,
      chapterTitle: currentChapter?.title ?? '',
      view: viewRef.current,
      captureSelection: () => editorHandleRef.current?.captureBodySelection() ?? null,
      flush: async () => {
        if (viewRef.current === 'write') return controller.flush()
        if (viewRef.current === 'outline') return outlineRef.current?.flush() ?? true
        return flushCurrentContentRef.current()
      },
      canApplyBody: (target: AiBodyTarget) =>
        viewRef.current === 'write' &&
        activeIdRef.current === target.chapterId &&
        (target.mode === 'replace_all' ? editorHandleRef.current !== null : (editorHandleRef.current?.matchesAiTarget(target) ?? false)),
      applyBody,
      applyOutline,
      revert,
      openChapterCreation: () => {
        void attemptViewChange('coCreation')
      },
    }
  }

  function updateEditing(next: Editing): void {
    editingRef.current = next
    setEditingState(next)
  }

  function applyTree(next: WorkTree): void {
    treeRef.current = next
    setTree(next)
  }

  useEffect(() => {
    const onVisibility = (): void => setWritingFocused(!document.hidden)
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [])

  // 写作会话只在「离开这部作品」时结束（回书架 / 换作品 / 关窗口）：
  // 切章节、切视图、进专注模式、切到别的应用查资料都不该把本次时长与速率清零。
  useEffect(() => {
    return () => {
      void window.stardraft.writing.endSession().catch(() => undefined)
    }
  }, [workId])

  // 新手引导「帮我填好」第 4 / 5 步：只在内容为空时写入示例，已有内容一律不动。
  useEffect(() => {
    if (tourFill === null) return
    if (tourFill.step === 'base-4') {
      const current = treeRef.current
      if (current === null) return
      void fillWorkOutline(workId, current)
        .then((next) => {
          if (next !== null) applyTree(next)
        })
        .then(() => attemptViewChange('outline'))
        .then((switched) => {
          if (switched) setOutlinePane('work')
        })
        .catch(() => setActionError('示例大纲没有写进去，可以点「重试」。'))
      return
    }
    if (tourFill.step === 'base-5') {
      void fillDemoPeople(workId)
        .then((message) => {
          if (message !== null) setActionError(message)
          // 设定库已经挂着的时候，外部写库不会自己刷新，这里补一次。
          settingsRef.current?.reload()
        })
        .then(() => attemptViewChange('settings'))
        .catch(() => setActionError('示例人物没有写进去，可以点「重试」。'))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 只响应 token 变化
  }, [tourFill, workId])

  // 新手引导进入第 3 / 4 / 5 步：自动切回正文 / 大纲 / 设定面板（design §8.3）。
  useEffect(() => {
    if (tourNav === null) return
    void attemptViewChange(tourNav.view).then((switched) => {
      if (!switched) return
      if (tourNav.view === 'outline') setOutlinePane('work')
      if (tourNav.view === 'settings') settingsRef.current?.reload()
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 只响应 token 变化
  }, [tourNav, workId])

  async function refreshThreadDetails(): Promise<void> {
    try {
      const listed = await window.stardraft.plotThreads.list({ workId })
      if (!listed.ok) return
      const fetched = await Promise.all(listed.data.map((thread) => window.stardraft.plotThreads.get(thread.id)))
      setThreadDetails(
        fetched
          .flatMap((result) => (result.ok ? [result.data] : []))
          .sort((left, right) => right.updatedAt - left.updatedAt || right.id.localeCompare(left.id)),
      )
    } catch {
      // Counts/lookup are supplementary; a stale count must never block writing.
    }
  }

  async function flushCurrentContent(): Promise<boolean> {
    const currentView = viewRef.current
    if (currentView === 'outline') {
      const saved = (await outlineRef.current?.flush()) ?? true
      if (!saved) setActionError('大纲保存失败，无法继续。请重试后再离开。')
      return saved
    }
    if (currentView === 'threads') {
      if (threadsRef.current?.hasDirty()) {
        setActionError('当前条目有未保存的修改，请先保存或取消。')
        return false
      }
      return true
    }
    if (currentView === 'settings') {
      if (settingsRef.current?.hasDirty()) {
        setActionError('当前设定有未保存的修改，请先保存或取消。')
        return false
      }
      return true
    }
    return controller.flush()
  }

  async function attemptViewChange(next: WorkspaceView, initialThreadId: string | null = null): Promise<boolean> {
    if (structureLock.current) return false
    if (viewRef.current === next) return true
    if (
      (viewRef.current === 'threads' && threadsRef.current?.hasDirty()) ||
      (viewRef.current === 'settings' && settingsRef.current?.hasDirty()) || (viewRef.current === 'coCreation' && creationRef.current?.hasDirty())
    ) {
      setPendingLeave(next)
      return false
    }
    structureLock.current = true
    setStructureBusy(true)
    try {
      const saved = await flushCurrentContent()
      if (!saved) return false
      viewRef.current = next
      setView(next)
      setThreadsInitialId(next === 'threads' ? initialThreadId : null)
      setCluesTarget(null)
      setQuickLookupOpen(false)
      setFocusMode(false)
      return true
    } finally {
      structureLock.current = false
      setStructureBusy(false)
    }
  }

  function completePendingLeave(): void {
    const target = pendingLeave
    setPendingLeave(null)
    creationRef.current?.discardDirty()
    if (target === null) return
    if (target === 'back') {
      onBack()
      return
    }
    if (target === 'search') {
      settingsRef.current?.discardCurrent()
      onOpenSearch?.()
      return
    }
    viewRef.current = target
    setView(target)
    setThreadsInitialId(null)
    setCluesTarget(null)
    setFocusMode(false)
  }

  function applySaveResult(result: SaveDraftResult): void {
    const previous = treeRef.current
    if (previous !== null) {
      const next: WorkTree = {
        ...previous,
        work: {
          ...previous.work,
          wordCount: result.workWordCount,
          updatedAt: result.workUpdatedAt,
        },
        volumes: previous.volumes.map((volume) => {
          if (!volume.chapters.some((item) => item.id === result.chapterId)) return volume
          return {
            ...volume,
            wordCount: result.volumeWordCount,
            chapters: volume.chapters.map((item) =>
              item.id === result.chapterId
                ? { ...item, title: result.title, wordCount: result.wordCount, updatedAt: result.updatedAt }
                : item,
            ),
          }
        }),
      }
      applyTree(next)
    }

    setChapter((previous) =>
      previous !== null && previous.id === result.chapterId
        ? {
            ...previous,
            title: result.title,
            wordCount: result.wordCount,
            updatedAt: result.updatedAt,
          }
        : previous,
    )
    useAppStore.getState().setToday(result.today)
    if (result.autoSnapshot.warning !== null) setActionNotice(result.autoSnapshot.warning)
  }

  const [controller] = useState(
    () =>
      new SaveController({
        save: (request) => window.stardraft.chapters.saveDraft(request),
        onChange: (snapshot) => setSaveSnapshot(snapshot),
        onSaved: (result) => applySaveResult(result),
      }),
  )

  useEffect(() => registerActiveDraftFlush(() => flushCurrentContentRef.current()), [controller])

  useEffect(() => {
    void refreshThreadDetails()
    // Refresh clue counts and reverse lookups when entering another work.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workId])

  function markOpened(chapterId: string): void {
    void window.stardraft.workspace
      .markChapterOpened(workId, chapterId)
      .catch(() => undefined)
  }

  function clearActiveChapter(): void {
    activeIdRef.current = null
    setActiveChapterId(null)
    setChapter(null)
    setTitle('')
    setWordCount(0)
    updateEditing(null)
    setEditError(null)
    pendingTitleFocus.current = false
    setFocusMode(false)
    controller.clear()
  }

  function applyLoadedChapter(data: ChapterContent, mark: boolean): void {
    activeIdRef.current = data.id
    setActiveChapterId(data.id)
    setChapter(data)
    setTitle(data.title)
    setWordCount(data.wordCount)
    updateEditing(null)
    setEditError(null)
    controller.loadChapter(data)
    if (mark) markOpened(data.id)
  }

  async function syncAfterTree(next: WorkTree): Promise<void> {
    const previousActive = activeIdRef.current
    const nextActive = next.activeChapterId
    if (nextActive === null) {
      applyTree(next)
      clearActiveChapter()
      return
    }
    if (nextActive === previousActive) {
      applyTree(next)
      return
    }
    try {
      const result = await window.stardraft.chapters.get(nextActive)
      if (!result.ok) {
        applyTree(next)
        setActionError(result.error.message)
        return
      }
      applyTree({ ...next, activeChapterId: nextActive })
      applyLoadedChapter(result.data, false)
      markOpened(nextActive)
    } catch {
      applyTree(next)
      setActionError('读取新的当前章节失败，请重试。')
    }
  }

  async function reloadAfterCreationChange(): Promise<void> {
    try {
      const treeResult = await window.stardraft.workspace.get(workId)
      if (!treeResult.ok) { setActionError(treeResult.error.message); return }
      const loadedTree = treeResult.data
      applyTree(loadedTree)
      if (loadedTree.activeChapterId === null) { clearActiveChapter(); return }
      const chapterResult = await window.stardraft.chapters.get(loadedTree.activeChapterId)
      if (!chapterResult.ok) { setActionError(chapterResult.error.message); return }
      applyLoadedChapter(chapterResult.data, false)
    } catch {
      setActionError('正文已定稿，但重新读取工作区失败；请切换到写作视图后重试。')
    }
  }

  useEffect(() => {
    if (externalChangeSignal === undefined || externalChangeSignal === 0) return
    void (async () => {
      await reloadAfterCreationChange()
      setEditorRevision((value) => value + 1)
    })()
    // The signal is the trigger; reloadAfterCreationChange is recreated each render by design.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalChangeSignal])

  useEffect(() => {
    let cancelled = false

    async function load(): Promise<void> {
      setLoading(true)
      setLoadError(null)
      try {
        const treeResult = await window.stardraft.workspace.get(workId)
        if (cancelled) return
        if (!treeResult.ok) {
          setLoadError(treeResult.error.message)
          return
        }
        const loadedTree = treeResult.data
        if (loadedTree.activeChapterId === null) {
          applyTree(loadedTree)
          clearActiveChapter()
          return
        }

        const chapterResult = await window.stardraft.chapters.get(loadedTree.activeChapterId)
        if (cancelled) return
        if (!chapterResult.ok) {
          applyTree(loadedTree)
          setLoadError(chapterResult.error.message)
          return
        }
        applyTree({ ...loadedTree, activeChapterId: chapterResult.data.id })
        applyLoadedChapter(chapterResult.data, false)
        if (autoFocusTitle) pendingTitleFocus.current = true
        markOpened(chapterResult.data.id)
      } catch {
        if (!cancelled) setLoadError('暂时无法打开作品，请重试。')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    void load()
    return () => {
      cancelled = true
    }
    // The loader is intentionally tied to the work/retry token, not to transient callbacks.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workId, loadToken, autoFocusTitle])

  useEffect(() => {
    if (chapter === null || !pendingTitleFocus.current) return
    pendingTitleFocus.current = false
    const timer = window.setTimeout(() => editorHandleRef.current?.focusTitle(), 0)
    return () => window.clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chapter?.id])

  const editingId = editing?.id ?? null

  useEffect(() => {
    if (editingId === null) return
    const frame = window.requestAnimationFrame(() => {
      editInputRef.current?.focus()
      editInputRef.current?.select()
    })
    return () => window.cancelAnimationFrame(frame)
  }, [editingId])

  useEffect(() => {
    setCloseHandler(async () => {
      if (aiDirtyRef.current) {
        setCloseAiGuard(true)
        return
      }
      if (materialDirtyRef.current) {
        setCloseMaterialGuard(true)
        return
      }
      const currentView = viewRef.current
      if (
        (currentView === 'threads' && threadsRef.current?.hasDirty()) ||
        (currentView === 'settings' && settingsRef.current?.hasDirty()) || (currentView === 'coCreation' && creationRef.current?.hasDirty())
      ) {
        setCloseThreadGuard(true)
        return
      }
      const saved = await flushCurrentContentRef.current()
      if (saved) {
        window.stardraft.app.allowClose()
      } else if (currentView === 'outline') {
        window.stardraft.app.cancelClose()
      } else {
        setCloseDialogOpen(true)
      }
    })
    return () => {
      setCloseHandler(null)
      controller.dispose()
    }
  }, [controller])

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent): void {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault()
        if (viewRef.current === 'outline') void outlineRef.current?.flush()
        else if (viewRef.current === 'write') void controller.flush()
        else if (viewRef.current === 'settings') void settingsRef.current?.saveCurrent()
        return
      }
      if (
        (event.ctrlKey || event.metaKey) &&
        !event.shiftKey &&
        event.key.toLowerCase() === 'f' &&
        !event.isComposing
      ) {
        if (document.querySelector('[role="dialog"], [role="alertdialog"]') !== null) return
        if (focusMode) return
        event.preventDefault()
        openSearchRef.current()
        return
      }
      if (event.ctrlKey && event.shiftKey && event.key.toLowerCase() === 'f') {
        if (event.isComposing) return
        if (document.querySelector('[role="dialog"], [role="alertdialog"]') !== null) return
        if (viewRef.current !== 'write') return
        event.preventDefault()
        setQuickLookupOpen(false)
        setFocusMode((value) => !value)
        return
      }
      if (event.key === 'Escape' && focusMode && !event.isComposing) {
        if (document.querySelector('[role="dialog"], [role="alertdialog"]') !== null) return
        const target = event.target
        if (target instanceof HTMLElement && target.classList.contains('chapter-title-input')) {
          return
        }
        setFocusMode(false)
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    const handleWindowBlur = (): void => {
      if (viewRef.current === 'write') void controller.flush()
      else if (viewRef.current === 'outline') void outlineRef.current?.flush()
    }
    window.addEventListener('blur', handleWindowBlur)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('blur', handleWindowBlur)
    }
  }, [controller, focusMode, view])

  useEffect(() => {
    let cancelled = false
    const refresh = (): void => {
      void window.stardraft.stats
        .getToday()
        .then((result) => {
          if (!cancelled && result.ok) useAppStore.getState().setToday(result.data)
        })
        .catch(() => undefined)
    }
    refresh()
    window.addEventListener('focus', refresh)
    return () => {
      cancelled = true
      window.removeEventListener('focus', refresh)
    }
  }, [])

  useEffect(() => {
    if (pendingSearchHit === null || tree === null || loading) return
    if (searchHandlingRef.current === pendingSearchHit) return
    const hit = pendingSearchHit
    searchHandlingRef.current = hit

    async function goToHit(): Promise<void> {
      try {
        if (hit.field === 'work_outline') {
          if (viewRef.current !== 'outline') await attemptViewChange('outline')
          await new Promise((resolve) => window.setTimeout(resolve, 80))
          outlineRef.current?.focusText('work_outline', hit.fieldOffset, hit.matchLength)
          return
        }
        const chapterId = hit.chapterId
        if (chapterId === null) return
        if (activeIdRef.current !== chapterId) await selectChapter(chapterId)
        if (activeIdRef.current !== chapterId) {
          setActionError('无法定位搜索结果：目标章节未能打开。')
          return
        }
        if (hit.field === 'chapter_outline') {
          if (viewRef.current !== 'outline') await attemptViewChange('outline')
          await new Promise((resolve) => window.setTimeout(resolve, 80))
          outlineRef.current?.focusText('chapter_outline', hit.fieldOffset, hit.matchLength)
          return
        }
        if (viewRef.current !== 'write') await attemptViewChange('write')
        await new Promise((resolve) => window.setTimeout(resolve, 80))
        if (hit.field === 'chapter_title') {
          editorHandleRef.current?.selectTitleRange(hit.fieldOffset, hit.matchLength)
        } else {
          const content = await window.stardraft.chapters.get(chapterId)
          if (!content.ok) {
            setActionError(content.error.message)
            return
          }
          const range = proseMirrorRangeForTextOffset(content.data.content, hit.fieldOffset, hit.matchLength)
          if (range === null) editorHandleRef.current?.focusBodyStart()
          else editorHandleRef.current?.selectRange(range.from, range.to)
        }
      } catch {
        setActionError('定位搜索结果失败，请重试。')
      } finally {
        if (searchHandlingRef.current === hit) searchHandlingRef.current = null
        onSearchHitHandled?.()
      }
    }

    void goToHit()
    // The handler is guarded by searchHandlingRef; tree updates during chapter loading must not restart it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingSearchHit, tree, loading])

  async function withStructure(action: () => Promise<void>): Promise<void> {
    if (structureLock.current) return
    structureLock.current = true
    setStructureBusy(true)
    try {
      const saved = await flushCurrentContent()
      if (!saved) return
      await action()
    } catch (error) {
      console.error('Workspace operation failed', error)
      setActionError('操作失败，请重试。')
    } finally {
      structureLock.current = false
      setStructureBusy(false)
    }
  }

  async function handleBack(): Promise<void> {
    if (structureLock.current) return
    structureLock.current = true
    setStructureBusy(true)
    try {
      if (
        (viewRef.current === 'threads' && threadsRef.current?.hasDirty()) ||
        (viewRef.current === 'settings' && settingsRef.current?.hasDirty()) || (viewRef.current === 'coCreation' && creationRef.current?.hasDirty())
      ) {
        setPendingLeave('back')
        return
      }
      const saved = await flushCurrentContent()
      if (!saved) return
      onBack()
    } finally {
      structureLock.current = false
      setStructureBusy(false)
    }
  }

  async function selectChapter(chapterId: string): Promise<void> {
    if (structureLock.current || chapterId === activeIdRef.current) return
    if (selectionMode) exitSelection()
    structureLock.current = true
    setStructureBusy(true)
    try {
      const saved = await flushCurrentContent()
      if (!saved) return
      const result = await window.stardraft.chapters.get(chapterId)
      if (!result.ok) {
        setActionError(result.error.message)
        return
      }
      const currentTree = treeRef.current
      if (currentTree !== null) applyTree({ ...currentTree, activeChapterId: chapterId })
      applyLoadedChapter(result.data, true)
    } catch {
      setActionError('切换章节失败，请重试。')
    } finally {
      structureLock.current = false
      setStructureBusy(false)
    }
  }

  async function openChapterFromCards(chapterId: string): Promise<void> {
    if (activeIdRef.current !== chapterId) await selectChapter(chapterId)
    await attemptViewChange('write')
  }

  async function openOutlineFromCards(chapterId: string): Promise<void> {
    if (activeIdRef.current !== chapterId) await selectChapter(chapterId)
    if (activeIdRef.current !== chapterId) return
    setOutlinePane('chapter')
    await attemptViewChange('outline')
  }

  function openCluesForChapter(chapterId: string): void {
    const target = treeRef.current?.volumes.flatMap((volume) => volume.chapters).find((item) => item.id === chapterId)
    if (target === undefined) return
    setCluesTarget({ chapterId, chapterTitle: target.title })
  }

  async function manageThreadsFromClues(threadId?: string): Promise<void> {
    setCluesTarget(null)
    await attemptViewChange('threads', threadId ?? null)
  }

  async function changeActiveChapterStatus(nextStatus: ChapterMeta['status']): Promise<void> {
    const chapterId = activeIdRef.current
    if (chapterId === null || structureLock.current) return
    structureLock.current = true
    setStructureBusy(true)
    try {
      const saved = await flushCurrentContent()
      if (!saved) return
      const result = await window.stardraft.chapters.setStatus(chapterId, nextStatus)
      if (result.ok) applyTree(result.data)
      else setActionError(result.error.message)
    } catch {
      setActionError('修改章节状态失败，已恢复原状态。')
    } finally {
      structureLock.current = false
      setStructureBusy(false)
    }
  }

  function handleTitleChange(value: string): void {
    setTitle(value)
    controller.updateTitle(value)
  }

  function handleContentChange(content: PmDoc): void {
    setWordCount(countDoc(content))
    setChapter((previous) => (previous === null ? previous : { ...previous, content }))
    controller.updateContent(content)
  }

  function handleTitleEnter(): void {
    void controller.flush().then((saved) => {
      if (saved) editorHandleRef.current?.focusBodyStart()
    })
  }

  function handleTitleEscape(): void {
    if (chapter === null) return
    setTitle(chapter.title)
    controller.updateTitle(chapter.title)
  }

  async function openExport(): Promise<void> {
    await withStructure(async () => {
      setExportOpen(true)
    })
  }

  async function openHistoryForChapter(targetChapterId: string): Promise<void> {
    if (activeIdRef.current !== targetChapterId) {
      await selectChapter(targetChapterId)
      if (activeIdRef.current !== targetChapterId) return
    }
    await withStructure(async () => {
      const result = await window.stardraft.chapters.get(targetChapterId)
      if (!result.ok) {
        setActionError(result.error.message)
        return
      }
      setHistoryState({
        chapterId: targetChapterId,
        title: result.data.title,
        content: result.data.content,
      })
    })
  }

  async function openRecycle(): Promise<void> {
    await withStructure(async () => {
      setRecycleOpen(true)
    })
  }

  async function openImport(): Promise<void> {
    await withStructure(async () => {
      setImportOpen(true)
    })
  }

  async function refreshAfterRecycle(): Promise<void> {
    try {
      const result = await window.stardraft.workspace.get(workId)
      if (!result.ok) {
        setActionError(result.error.message)
        return
      }
      await syncAfterTree(result.data)
      await useAppStore.getState().refreshToday()
      await refreshThreadDetails()
    } catch {
      setActionError('刷新作品目录失败，请重试。')
    }
  }

  async function applySnapshotRestore(result: SnapshotRestoreResult): Promise<void> {
    applyTree(result.tree)
    applyLoadedChapter(result.chapter, false)
    setEditorRevision((value) => value + 1)
    useAppStore.getState().setToday(result.today)
    setActionNotice('已恢复快照，可在历史中找回恢复前版本')
  }

  async function handleImported(result: ImportCommitResult): Promise<void> {
    applyTree(result.tree)
    useAppStore.getState().setToday(result.today)
    setActionNotice(`已导入 ${result.importedChapterIds.length} 章`)
  }

  function exitSelection(): void {
    setSelectionMode(false)
    setSelectedChapters(new Set())
  }

  function toggleSelection(chapterId: string): void {
    setSelectedChapters((previous) => {
      const next = new Set(previous)
      if (next.has(chapterId)) next.delete(chapterId)
      else next.add(chapterId)
      return next
    })
  }

  function selectedIdsInTreeOrder(): string[] {
    const treeNow = treeRef.current
    if (treeNow === null) return []
    const ids: string[] = []
    for (const volume of treeNow.volumes) {
      for (const chapterMeta of volume.chapters) {
        if (selectedChapters.has(chapterMeta.id)) ids.push(chapterMeta.id)
      }
    }
    return ids
  }

  function selectedWordCount(): number {
    const treeNow = treeRef.current
    if (treeNow === null) return 0
    let total = 0
    for (const volume of treeNow.volumes) {
      for (const chapterMeta of volume.chapters) {
        if (selectedChapters.has(chapterMeta.id)) total += chapterMeta.wordCount
      }
    }
    return total
  }

  async function openMoveForChapter(chapterId: string): Promise<void> {
    await withStructure(async () => {
      setMoveTarget([chapterId])
    })
  }

  async function openBatchMove(): Promise<void> {
    const ordered = selectedIdsInTreeOrder()
    if (ordered.length === 0) return
    await withStructure(async () => {
      setMoveTarget(ordered)
    })
  }

  async function handleMoved(result: ChapterMoveResult, movedIds: string[]): Promise<void> {
    applyTree(result.tree)
    exitSelection()
    const first = movedIds[0]
    if (first !== undefined) setFlashChapterId(first)
    setActionNotice(`已移动 ${result.movedCount} 章`)
  }

  useEffect(() => {
    if (flashChapterId === null) return
    const timer = window.setTimeout(() => setFlashChapterId(null), 1500)
    return () => window.clearTimeout(timer)
  }, [flashChapterId])

  async function openWorkForm(): Promise<void> {
    await withStructure(async () => {
      setWorkFormOpen(true)
    })
  }

  async function createNewVolume(): Promise<void> {
    // 刚建出、还在等命名的卷未提交标题时，重复触发（按钮仍持有焦点、Enter 又把它激活了一次）不再新建。
    if (editingRef.current?.kind === 'volume' && editingRef.current.isNew) return
    await withStructure(async () => {
      const previousIds = new Set(treeRef.current?.volumes.map((volume) => volume.id) ?? [])
      const result = await window.stardraft.volumes.create(workId)
      if (!result.ok) {
        setActionError(result.error.message)
        return
      }
      applyTree(result.data)
      const created = result.data.volumes.find((volume) => !previousIds.has(volume.id))
      if (created !== undefined) {
        updateEditing({ kind: 'volume', id: created.id, value: created.title, isNew: true })
      }
    })
  }

  async function switchWorkNow(nextWorkId: string): Promise<void> {
    if (nextWorkId === workId || structureLock.current) return
    structureLock.current = true
    setStructureBusy(true)
    try {
      const saved = await flushCurrentContent()
      if (saved) onSwitchWork(nextWorkId)
    } finally {
      structureLock.current = false
      setStructureBusy(false)
    }
  }

  function requestSwitchWork(nextWorkId: string): void {
    if (nextWorkId === workId) return
    const currentView = viewRef.current
    if (
      (currentView === 'threads' && threadsRef.current?.hasDirty()) ||
      (currentView === 'settings' && settingsRef.current?.hasDirty()) ||
      (currentView === 'coCreation' && creationRef.current?.hasDirty())
    ) {
      setPendingSwitchWork(nextWorkId)
      return
    }
    void switchWorkNow(nextWorkId)
  }

  /**
   * 助手任务结案：把库里的改动反映到当前视图。
   *
   * - 建了新作品 → 刷新作品列表并切过去（PRD P-7：建完自动切作用域）；
   * - 当前视图有未保存草稿 → 只提示，绝不覆盖用户正在写的东西；
   * - 其余情况 → 重读树，并让对应视图重新拉数据。
   */
  function handleAgentSettled(run: AgentRunView): void {
    if (run.intent === 'build_work' && run.workId !== null && run.workId !== workId) {
      const target = run.workId
      void (async () => {
        await useAppStore.getState().refreshWorks()
        requestSwitchWork(target)
      })()
      return
    }
    const currentView = viewRef.current
    if (currentView === 'outline') {
      void (async () => {
        const saved = await (outlineRef.current?.flush() ?? Promise.resolve(true))
        if (!saved) {
          setActionNotice('助手刚改过大纲；你这边还有没保存的改动，先保存一下再刷新。')
          return
        }
        setOutlineExternalRevision((value) => value + 1)
        setLoadToken((value) => value + 1)
      })()
      return
    }
    if (currentView === 'storyBible') {
      setStoryRefreshToken((value) => value + 1)
      setLoadToken((value) => value + 1)
      return
    }
    if (currentView === 'settings') {
      settingsRef.current?.reload()
      setLoadToken((value) => value + 1)
      return
    }
    if (currentView === 'coCreation') {
      if (creationRef.current?.hasDirty() === true) {
        setActionNotice('助手刚写过库；共创页还有没保存的改动，先处理一下再刷新。')
        return
      }
      setCreationReloadKey((value) => value + 1)
      setLoadToken((value) => value + 1)
      return
    }
    if (saveStatusRef.current === 'dirty' || saveStatusRef.current === 'saving') {
      setActionNotice('助手刚改过这部作品；本章还有没保存的改动，先把这一章存下来再刷新。')
      return
    }
    setLoadToken((value) => value + 1)
    setEditorRevision((value) => value + 1)
  }

  function completeWorkSwitch(): void {
    const target = pendingSwitchWork
    setPendingSwitchWork(null)
    if (target === null) return
    creationRef.current?.discardDirty()
    settingsRef.current?.discardCurrent()
    void (async () => {
      const saved = await controller.flush()
      if (saved) onSwitchWork(target)
    })()
  }

  async function createNewChapter(volumeId: string): Promise<void> {
    // 刚建出、还在等命名的章节未提交标题时，重复触发（按钮仍持有焦点、Enter 又把它激活了一次）不再新建。
    if (editingRef.current?.kind === 'chapter' && editingRef.current.isNew) return
    setCollapsedVolumes((current) => { if (!current.has(volumeId)) return current; const next = new Set(current); next.delete(volumeId); return next })
    await withStructure(async () => {
      const previousIds = new Set(
        treeRef.current?.volumes.flatMap((volume) => volume.chapters.map((item) => item.id)) ?? [],
      )
      const result = await window.stardraft.chapters.create(volumeId)
      if (!result.ok) {
        setActionError(result.error.message)
        return
      }
      const next = result.data
      const created = next.volumes
        .flatMap((volume) => volume.chapters)
        .find((item) => !previousIds.has(item.id))
      if (created === undefined) {
        applyTree(next)
        return
      }

      const contentResult = await window.stardraft.chapters.get(created.id)
      if (!contentResult.ok) {
        applyTree(next)
        setActionError(contentResult.error.message)
        return
      }
      applyTree({ ...next, activeChapterId: created.id })
      applyLoadedChapter(contentResult.data, false)
      updateEditing({ kind: 'chapter', id: created.id, value: created.title, isNew: true })
    })
  }

  async function commitEditing(fromBlur: boolean): Promise<void> {
    const current = editingRef.current
    if (current === null) return
    const schema = current.kind === 'volume' ? volumeTitleSchema : chapterTitleSchema
    const parsed = schema.safeParse(current.value)
    if (!parsed.success) {
      if (fromBlur) {
        updateEditing(null)
        setEditError(null)
      } else {
        setEditError(parsed.error.issues[0]?.message ?? '名称不合法')
      }
      return
    }

    const nextTitle = parsed.data
    updateEditing(null)
    setEditError(null)

    if (current.kind === 'chapter' && current.id === activeIdRef.current) {
      setTitle(nextTitle)
      controller.updateTitle(nextTitle)
      const saved = await controller.flush()
      if (saved && current.isNew) {
        window.setTimeout(() => editorHandleRef.current?.focusBodyStart(), 0)
      }
      return
    }

    await withStructure(async () => {
      if (current.kind === 'volume') {
        const result = await window.stardraft.volumes.rename(current.id, nextTitle)
        if (!result.ok) {
          setActionError(result.error.message)
          return
        }
        applyTree(result.data)
      } else {
        const result = await window.stardraft.chapters.rename(current.id, nextTitle)
        if (!result.ok) {
          setActionError(result.error.message)
          return
        }
        applyTree(result.data)
      }
    })
  }

  function startEditingChapter(chapterMeta: ChapterMeta, isNew = false): void {
    setEditError(null)
    updateEditing({ kind: 'chapter', id: chapterMeta.id, value: chapterMeta.title, isNew })
  }

  function startEditingVolume(volume: VolumeNode): void {
    setEditError(null)
    updateEditing({ kind: 'volume', id: volume.id, value: volume.title, isNew: false })
  }

  function cancelEditing(): void {
    updateEditing(null)
    setEditError(null)
  }

  function updateEditingValue(value: string): void {
    const current = editingRef.current
    if (current === null) return
    setEditError(null)
    updateEditing({ ...current, value })
  }

  function requestDeleteChapter(chapterMeta: ChapterMeta): void {
    setConfirmTarget({ kind: 'chapter', chapter: chapterMeta })
  }

  function requestDeleteVolume(volume: VolumeNode): void {
    setConfirmTarget({ kind: 'volume', volume })
  }

  async function confirmDelete(): Promise<void> {
    const target = confirmTarget
    if (target === null) return
    await withStructure(async () => {
      const result =
        target.kind === 'chapter'
          ? await window.stardraft.chapters.delete(target.chapter.id)
          : await window.stardraft.volumes.delete(target.volume.id)
      setConfirmTarget(null)
      if (!result.ok) {
        setActionError(result.error.message)
        return
      }
      await syncAfterTree(result.data)
      const todayResult = await window.stardraft.stats.getToday()
      if (todayResult.ok) useAppStore.getState().setToday(todayResult.data)
    })
  }

  async function reorderVolumesTo(orderedIds: string[]): Promise<void> {
    await withStructure(async () => {
      const result = await window.stardraft.volumes.reorder(workId, orderedIds)
      if (!result.ok) {
        setActionError(result.error.message)
        return
      }
      applyTree(result.data)
    })
  }

  async function reorderChaptersTo(volumeId: string, orderedIds: string[]): Promise<void> {
    await withStructure(async () => {
      const result = await window.stardraft.chapters.reorder(volumeId, orderedIds)
      if (!result.ok) {
        setActionError(result.error.message)
        return
      }
      applyTree(result.data)
    })
  }

  function handleVolumeDragStart(event: ReactDragEvent<HTMLSpanElement>, volumeId: string): void {
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', volumeId)
    setDragState({ type: 'volume', id: volumeId })
  }

  function handleChapterDragStart(
    event: ReactDragEvent<HTMLSpanElement>,
    chapterId: string,
    volumeId: string,
  ): void {
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', chapterId)
    setDragState({ type: 'chapter', id: chapterId, volumeId })
  }

  function endDrag(): void {
    setDragState(null)
    setDropKey(null)
  }

  function dragOverVolume(event: ReactDragEvent<HTMLDivElement>, volumeId: string): void {
    if (dragState?.type !== 'volume' || dragState.id === volumeId) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'move'
    setDropKey(`volume:${volumeId}`)
  }

  function dragOverChapter(event: ReactDragEvent<HTMLDivElement>, chapterId: string, volumeId: string): void {
    if (dragState?.type !== 'chapter' || dragState.volumeId !== volumeId || dragState.id === chapterId) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'move'
    setDropKey(`chapter:${chapterId}`)
  }

  function dropOnVolume(event: ReactDragEvent<HTMLDivElement>, targetId: string): void {
    if (dragState?.type !== 'volume') return
    event.preventDefault()
    const currentTree = treeRef.current
    if (currentTree === null) {
      endDrag()
      return
    }
    const next = moveId(
      currentTree.volumes.map((volume) => volume.id),
      dragState.id,
      targetId,
    )
    endDrag()
    if (next !== null) void reorderVolumesTo(next)
  }

  function dropOnChapter(event: ReactDragEvent<HTMLDivElement>, targetId: string, volumeId: string): void {
    if (dragState?.type !== 'chapter' || dragState.volumeId !== volumeId) return
    event.preventDefault()
    const currentTree = treeRef.current
    const volume = currentTree?.volumes.find((item) => item.id === volumeId)
    if (volume === undefined) {
      endDrag()
      return
    }
    const next = moveId(
      volume.chapters.map((item) => item.id),
      dragState.id,
      targetId,
    )
    endDrag()
    if (next !== null) void reorderChaptersTo(volumeId, next)
  }

  async function retryCloseSave(): Promise<void> {
    if (closeBusy) return
    setCloseBusy(true)
    try {
      const saved = await controller.flush()
      if (saved) {
        setCloseDialogOpen(false)
        window.stardraft.app.allowClose()
      }
    } finally {
      setCloseBusy(false)
    }
  }

  function cancelClose(): void {
    window.stardraft.app.cancelClose()
    setCloseDialogOpen(false)
  }

  function discardAndClose(): void {
    window.stardraft.app.allowClose()
    setCloseDialogOpen(false)
  }

  const titleValidation = chapter === null ? null : chapterTitleSchema.safeParse(title)
  const titleError =
    chapter !== null && titleValidation !== null && !titleValidation.success
      ? titleValidation.error.issues[0]?.message ?? '请输入章节标题'
      : null

  flushCurrentContentRef.current = flushCurrentContent
  openSearchRef.current = () => {
    if ((viewRef.current === 'settings' && settingsRef.current?.hasDirty()) || (viewRef.current === 'coCreation' && creationRef.current?.hasDirty())) {
      setPendingLeave('search')
      return
    }
    void withStructure(async () => {
      onOpenSearch?.()
    })
  }

  useEffect(() => {
    setQuickLookupOpen(false)
  }, [chapter?.id])

  useEffect(() => {
    const pending = pendingPreflightSelectionRef.current
    if (pending === null || chapter === null || pending.chapterId !== chapter.id) return
    pendingPreflightSelectionRef.current = null
    const timer = window.setTimeout(() => {
      editorHandleRef.current?.selectRange(pending.from, pending.to)
    }, 0)
    return () => window.clearTimeout(timer)
    // Selecting a chapter is the trigger; the editor handle is populated by the new editor instance.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chapter?.id, editorRevision])

  if (loadError !== null) {
    return (
      <div className="boot-screen boot-error" role="alert">
        <div className="boot-error-icon">
          <TriangleAlert size={28} strokeWidth={1.5} />
        </div>
        <h1>暂时无法打开作品</h1>
        <p>{loadError}</p>
        <div className="dialog-actions-centered">
          <button type="button" className="btn btn-ghost" onClick={onBack}>
            返回作品列表
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setLoadToken((value) => value + 1)}
          >
            重试
          </button>
        </div>
      </div>
    )
  }

  if (loading || tree === null) {
    return (
      <div className="boot-screen" role="status">
        <LoaderCircle size={24} strokeWidth={1.5} className="spin" />
        <p>正在打开作品…</p>
      </div>
    )
  }

  const currentTree = tree
  const dailyGoal = settings.dailyGoal
  const dailyPercent = dailyProgressPercent(today.words, dailyGoal)
  const workTarget = currentTree.work.targetWords
  const workPercent = workTarget === null ? 0 : progressPercent(currentTree.work.wordCount, workTarget)
  const saveErrorReason = cleanReason(saveSnapshot.error)
  const activeChapterMeta =
    chapter === null
      ? null
      : currentTree.volumes.flatMap((volume) => volume.chapters).find((item) => item.id === chapter.id) ?? null
  const activeClueCount =
    chapter === null ? 0 : threadDetails.filter((thread) => thread.chapterIds.includes(chapter.id)).length

  return (
    <div className={`app-page workspace-page${focusMode ? ' workspace-focus' : ''}`}>
      <header className={`topbar workspace-topbar${focusMode ? ' focus-hidden' : ''}`}>
        <div className="workspace-topbar-left">
          <button type="button" className="btn btn-ghost back-button" onClick={() => void handleBack()}>
            <ArrowLeft size={16} strokeWidth={1.5} />
            作品列表
          </button>
          <DropdownMenu.Root onOpenChange={(open) => { if (open) void useAppStore.getState().refreshWorks() }}>
            <DropdownMenu.Trigger asChild>
              <button type="button" className="work-title-button work-switcher-trigger" title="切换作品" aria-label={`切换作品：${currentTree.work.title}`}>
                <span className="work-switcher-title">{currentTree.work.title}</span>
                <ChevronDown size={14} strokeWidth={1.6} aria-hidden="true" />
              </button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content className="menu-content work-switcher-menu" sideOffset={4} align="start">
                <DropdownMenu.Label className="work-switcher-label">切换作品</DropdownMenu.Label>
                {works.filter((item) => item.id !== workId).map((item) => (
                  <DropdownMenu.Item key={item.id} className="menu-item" onSelect={() => requestSwitchWork(item.id)}>
                    {item.title}
                  </DropdownMenu.Item>
                ))}
                {works.filter((item) => item.id !== workId).length === 0 ? <DropdownMenu.Item className="menu-item" disabled>书库中还没有其他作品</DropdownMenu.Item> : null}
                <DropdownMenu.Separator className="menu-separator" />
                <DropdownMenu.Item className="menu-item" onSelect={() => void openWorkForm()}>
                  编辑当前作品信息
                </DropdownMenu.Item>
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
        </div>
        <div className="workspace-topbar-right">
          <SaveStatusPill snapshot={saveSnapshot} onRetry={() => void controller.flush()} />
          <button
            type="button"
            className="btn btn-ghost topbar-action"
            aria-label="创作中心"
            onClick={() => openCreativeCenter('materials')}
          >
            <Library size={16} strokeWidth={1.5} />
            创作中心
          </button>
          <button
            type="button"
            className="btn btn-ghost topbar-action"
            aria-label="AI 助手"
            data-tour="ai-assistant-entry"
            onClick={() => setAiOpen(true)}
          >
            <Sparkles size={16} strokeWidth={1.5} />
            AI 助手
          </button>
          <button
            type="button"
            className="btn btn-ghost typography-button"
            onClick={() => onOpenSettings('appearance')}
          >
            <span className="typography-mark" aria-hidden="true">
              Aa
            </span>
            排版
          </button>
          <button type="button" className="btn btn-ghost topbar-action" onClick={() => void openExport()}>
            <Download size={15} strokeWidth={1.5} />
            导出
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label="回收站"
            title="回收站"
            onClick={() => void openRecycle()}
          >
            <Trash2 size={18} strokeWidth={1.5} />
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label="打开设置"
            data-tour="settings-entry"
            onClick={() => onOpenSettings('appearance')}
          >
            <Settings size={18} strokeWidth={1.5} />
          </button>
        </div>
      </header>

      {!focusMode ? (
        <WorkspaceViewBar
          view={view}
          disabled={structureBusy}
          onSelect={(next) => {
            if (next === 'threads') setThreadsInitialId(null)
            // 工具栏的「作品大纲」直接落到作品大纲面板；章节大纲只从「本章大纲 / 编辑章节大纲」进入。
            if (next === 'outline') setOutlinePane('work')
            void attemptViewChange(next)
          }}
          onOpenSearch={() => openSearchRef.current()}
          onOpenPreflight={() => void handleOpenPreflight()}
        />
      ) : null}

      {actionError !== null ? (
        <div className={`inline-error error-with-dismiss workspace-action-error${focusMode ? ' focus-hidden' : ''}`} role="alert">
          <TriangleAlert size={16} strokeWidth={1.5} />
          <span>{actionError}</span>
          <button
            type="button"
            className="inline-dismiss"
            aria-label="关闭错误提示"
            onClick={() => setActionError(null)}
          >
            <X size={15} strokeWidth={1.5} />
          </button>
        </div>
      ) : null}

      {actionNotice !== null ? (
        <div className="inline-notice workspace-notice" role="status">
          <span>{actionNotice}</span>
          <button
            type="button"
            className="inline-dismiss"
            aria-label="关闭提示"
            onClick={() => setActionNotice(null)}
          >
            <X size={15} strokeWidth={1.5} />
          </button>
        </div>
      ) : null}

      {saveSnapshot.status === 'error' ? (
        <div className={`save-error-bar${focusMode ? ' save-error-bar-focus' : ''}`} role="alert">
          <TriangleAlert size={17} strokeWidth={1.6} />
          <span>保存失败：{saveErrorReason}。你的修改仍保留在编辑器中。</span>
          <button
            type="button"
            className="btn btn-secondary btn-small"
            onClick={() => void controller.flush()}
          >
            重试
          </button>
        </div>
      ) : null}

      <div className={`workspace-body${view !== 'write' ? ' workspace-body-wide' : ''}`}>
        {view === 'write' && !sidebarCollapsed ? (
        <aside className={`sidebar${focusMode ? ' focus-hidden' : ''}`} aria-label="目录">
          {quickLookupOpen ? (
            <SettingQuickLookup
              workId={workId}
              chapterId={chapter?.id ?? null}
              tree={currentTree}
              onClose={() => setQuickLookupOpen(false)}
            />
          ) : (
          <>
          <div className="sidebar-title-row">
            <span>目录</span>
            <div className="sidebar-title-actions">
              <button
                type="button"
                className="btn btn-ghost btn-small"
                aria-pressed={selectionMode}
                disabled={structureBusy}
                onClick={() => {
                  if (selectionMode) exitSelection()
                  else setSelectionMode(true)
                }}
              >
                {selectionMode ? '取消选择' : '选择'}
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-small"
                title="导入 TXT/Markdown"
                disabled={structureBusy}
                onClick={() => void openImport()}
              >
                <Upload size={14} strokeWidth={1.5} />
                导入
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-small"
                disabled={structureBusy}
                onClick={() => void createNewVolume()}
              >
                <Plus size={14} strokeWidth={1.75} />
                新建卷
              </button>
            </div>
          </div>
          {selectionMode ? (
            <div className="directory-selection-bar">
              <div className="directory-selection-text">
                <span aria-live="polite">
                  已选 {selectedChapters.size} 章
                  {selectedChapters.size > 0
                    ? ` · 约 ${formatNumber(selectedWordCount())} 字`
                    : ''}
                </span>
                <small>选择态下点击标题会勾选该章，不会打开章节。</small>
              </div>
              <button
                type="button"
                className="btn btn-primary btn-small"
                disabled={structureBusy || selectedChapters.size === 0}
                onClick={() => void openBatchMove()}
              >
                批量移动到…
              </button>
              <button type="button" className="btn btn-secondary btn-small" onClick={exitSelection}>
                取消选择
              </button>
            </div>
          ) : null}
          <div className="outline-list">
            {currentTree.volumes.map((volume) => {
              const editingVolume = editing?.kind === 'volume' && editing.id === volume.id ? editing : null
              const volumeCollapsed = collapsedVolumes.has(volume.id)
              return (
                <div className="outline-volume" key={volume.id}>
                  <div
                    className={`outline-row outline-volume-row${dropKey === `volume:${volume.id}` ? ' drag-over-top' : ''}`}
                    onDragOver={(event) => dragOverVolume(event, volume.id)}
                    onDrop={(event) => dropOnVolume(event, volume.id)}
                  >
                    <button
                      type="button"
                      className="icon-button row-icon-button"
                      aria-label={`${volumeCollapsed ? '展开' : '隐藏'}卷：${volume.title}`}
                      aria-expanded={!volumeCollapsed}
                      onClick={() => setCollapsedVolumes((current) => { const next = new Set(current); if (next.has(volume.id)) next.delete(volume.id); else next.add(volume.id); return next })}
                    >
                      {volumeCollapsed ? <ChevronRight size={14} strokeWidth={1.7} /> : <ChevronDown size={14} strokeWidth={1.7} />}
                    </button>
                    <span
                      className="drag-handle"
                      draggable
                      title="拖动排序"
                      aria-hidden="true"
                      onDragStart={(event) => handleVolumeDragStart(event, volume.id)}
                      onDragEnd={endDrag}
                    >
                      <GripVertical size={14} strokeWidth={1.5} />
                    </span>
                    {editingVolume !== null ? (
                      <div className="inline-edit-wrap">
                        <input
                          ref={editInputRef}
                          className={`inline-edit-input${editError !== null ? ' input-invalid' : ''}`}
                          aria-label="卷名"
                          value={editingVolume.value}
                          onChange={(event) => updateEditingValue(event.target.value)}
                          onBlur={() => void commitEditing(true)}
                          onKeyDown={(event) => {
                            if (event.nativeEvent.isComposing) return
                            if (event.key === 'Enter') {
                              event.preventDefault()
                              void commitEditing(false)
                            } else if (event.key === 'Escape') {
                              event.preventDefault()
                              cancelEditing()
                            }
                          }}
                        />
                        {editError !== null ? (
                          <span className="inline-edit-error" role="alert">
                            {editError}
                          </span>
                        ) : null}
                      </div>
                    ) : (
                      <span className="outline-volume-title" title={volume.title}>
                        {volume.title}
                      </span>
                    )}
                    <span className="outline-words">{formatNumber(volume.wordCount)} 字</span>
                    <button
                      type="button"
                      className="icon-button row-icon-button"
                      aria-label={`新建章节：${volume.title}`}
                      disabled={structureBusy}
                      onClick={() => void createNewChapter(volume.id)}
                    >
                      <Plus size={14} strokeWidth={1.75} />
                    </button>
                    <DropdownMenu.Root>
                      <DropdownMenu.Trigger asChild>
                        <button
                          type="button"
                          className="icon-button row-icon-button"
                          aria-label={`卷操作：${volume.title}`}
                        >
                          <MoreHorizontal size={16} strokeWidth={1.5} />
                        </button>
                      </DropdownMenu.Trigger>
                      <DropdownMenu.Portal>
                        <DropdownMenu.Content
                          className="menu-content"
                          sideOffset={4}
                          align="start"
                          onCloseAutoFocus={(event) => {
                            if (!renameMenuOpenedRef.current) return
                            renameMenuOpenedRef.current = false
                            event.preventDefault()
                          }}
                        >
                          <DropdownMenu.Item
                            className="menu-item"
                            disabled={structureBusy}
                            onSelect={() => void createNewChapter(volume.id)}
                          >
                            新建章节
                          </DropdownMenu.Item>
                          <DropdownMenu.Item
                            className="menu-item"
                            onSelect={() => {
                              renameMenuOpenedRef.current = true
                              startEditingVolume(volume)
                            }}
                          >
                            重命名
                          </DropdownMenu.Item>
                          <DropdownMenu.Separator className="menu-separator" />
                          <DropdownMenu.Item
                            className="menu-item menu-item-danger"
                            disabled={currentTree.volumes.length <= 1}
                            title={
                              currentTree.volumes.length <= 1
                                ? '作品至少需要一个卷，不能删除最后一个卷。'
                                : undefined
                            }
                            onSelect={() => requestDeleteVolume(volume)}
                          >
                            {currentTree.volumes.length <= 1
                              ? '删除卷（至少保留一个卷）'
                              : '删除卷'}
                          </DropdownMenu.Item>
                        </DropdownMenu.Content>
                      </DropdownMenu.Portal>
                    </DropdownMenu.Root>
                  </div>

                  {!volumeCollapsed && volume.chapters.map((chapterMeta) => {
                    const isActive = chapterMeta.id === activeChapterId
                    const editingChapter =
                      editing?.kind === 'chapter' && editing.id === chapterMeta.id ? editing : null
                    return (
                      <div
                        className={`outline-row outline-chapter-row${isActive ? ' chapter-active' : ''}${dropKey === `chapter:${chapterMeta.id}` ? ' drag-over-top' : ''}${flashChapterId === chapterMeta.id ? ' row-flash' : ''}`}
                        key={chapterMeta.id}
                        onDragOver={(event) => dragOverChapter(event, chapterMeta.id, volume.id)}
                        onDrop={(event) => dropOnChapter(event, chapterMeta.id, volume.id)}
                      >
                        {selectionMode ? (
                          <input
                            type="checkbox"
                            className="outline-select-checkbox"
                            aria-label={`选择章节：${chapterMeta.title}`}
                            checked={selectedChapters.has(chapterMeta.id)}
                            onChange={() => toggleSelection(chapterMeta.id)}
                          />
                        ) : (
                          <span
                            className="drag-handle"
                            draggable
                            title="拖动排序"
                            aria-hidden="true"
                            onDragStart={(event) => handleChapterDragStart(event, chapterMeta.id, volume.id)}
                            onDragEnd={endDrag}
                          >
                            <GripVertical size={14} strokeWidth={1.5} />
                          </span>
                        )}
                        {editingChapter !== null ? (
                          <div className="inline-edit-wrap">
                            <input
                              ref={editInputRef}
                              className={`inline-edit-input${editError !== null ? ' input-invalid' : ''}`}
                              aria-label="章节标题"
                              value={editingChapter.value}
                              onChange={(event) => updateEditingValue(event.target.value)}
                              onBlur={() => void commitEditing(true)}
                              onKeyDown={(event) => {
                                if (event.nativeEvent.isComposing) return
                                if (event.key === 'Enter') {
                                  event.preventDefault()
                                  void commitEditing(false)
                                } else if (event.key === 'Escape') {
                                  event.preventDefault()
                                  cancelEditing()
                                }
                              }}
                            />
                            {editError !== null ? (
                              <span className="inline-edit-error" role="alert">
                                {editError}
                              </span>
                            ) : null}
                          </div>
                        ) : (
                          <button
                            type="button"
                            className="outline-chapter-name"
                            title={chapterMeta.title}
                            aria-current={!selectionMode && isActive ? 'true' : undefined}
                            aria-pressed={selectionMode ? selectedChapters.has(chapterMeta.id) : undefined}
                            onClick={() => {
                              if (selectionMode) toggleSelection(chapterMeta.id)
                              else void selectChapter(chapterMeta.id)
                            }}
                            onDoubleClick={() => {
                              if (!selectionMode) startEditingChapter(chapterMeta)
                            }}
                          >
                            {chapterMeta.title}
                          </button>
                        )}
                        <span className="outline-words">{formatNumber(chapterMeta.wordCount)} 字</span>
                        {selectionMode ? null : (
                        <DropdownMenu.Root>
                          <DropdownMenu.Trigger asChild>
                            <button
                              type="button"
                              className="icon-button row-icon-button"
                              aria-label={`章节操作：${chapterMeta.title}`}
                            >
                              <MoreHorizontal size={16} strokeWidth={1.5} />
                            </button>
                          </DropdownMenu.Trigger>
                          <DropdownMenu.Portal>
                            <DropdownMenu.Content
                              className="menu-content"
                              sideOffset={4}
                              align="start"
                              onCloseAutoFocus={(event) => {
                                if (!renameMenuOpenedRef.current) return
                                renameMenuOpenedRef.current = false
                                event.preventDefault()
                              }}
                            >
                              <DropdownMenu.Item
                                className="menu-item"
                                onSelect={() => {
                                  renameMenuOpenedRef.current = true
                                  startEditingChapter(chapterMeta)
                                }}
                              >
                                重命名
                              </DropdownMenu.Item>
                              <DropdownMenu.Item
                                className="menu-item"
                                onSelect={() => void openMoveForChapter(chapterMeta.id)}
                              >
                                移动到…
                              </DropdownMenu.Item>
                              <DropdownMenu.Item
                                className="menu-item"
                                onSelect={() => void openHistoryForChapter(chapterMeta.id)}
                              >
                                历史快照…
                              </DropdownMenu.Item>
                              <DropdownMenu.Item
                                className="menu-item menu-item-danger"
                                onSelect={() => requestDeleteChapter(chapterMeta)}
                              >
                                删除章节
                              </DropdownMenu.Item>
                            </DropdownMenu.Content>
                          </DropdownMenu.Portal>
                        </DropdownMenu.Root>
                        )}
                      </div>
                    )
                  })}
                </div>
              )
            })}
          </div>
          </>
          )}
        </aside>
        ) : null}

        {view === 'write' ? (
          <button
            type="button"
            className={`sidebar-handle${sidebarCollapsed ? ' sidebar-handle-collapsed' : ''}${focusMode ? ' focus-hidden' : ''}`}
            title={sidebarCollapsed ? '显示目录栏' : '隐藏目录栏'}
            aria-label={sidebarCollapsed ? '显示目录栏' : '隐藏目录栏'}
            aria-pressed={!sidebarCollapsed}
            onClick={toggleSidebar}
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen size={13} strokeWidth={1.75} />
            ) : (
              <PanelLeftClose size={13} strokeWidth={1.75} />
            )}
          </button>
        ) : null}

        <main className={`workspace-main${view === 'write' ? '' : ' workspace-main-wide'}`}>
          {view === 'write' ? (
            <>
              <div className={`focus-capsule${focusMode ? '' : ' focus-hidden'}`}>
                <SaveStatusPill snapshot={saveSnapshot} onRetry={() => void controller.flush()} />
                <button type="button" className="focus-exit-button" onClick={() => setFocusMode(false)}>
                  退出专注 Esc
                </button>
              </div>

              {chapter !== null ? (
                <>
                {!focusMode ? (
                  <WritingHud
                    workId={workId}
                    chapterId={chapter.id}
                    focused={writingFocused}
                  />
                ) : null}
                <ChapterEditor
                  key={`${chapter.id}-${editorRevision}`}
                  chapterId={chapter.id}
                  title={title}
                  status={activeChapterMeta?.status ?? 'draft'}
                  clueCount={activeClueCount}
                  initialContent={chapter.content}
                  titleError={titleError}
                  focusMode={focusMode}
                  readOnly={structureBusy}
                  handleRef={editorHandleRef}
                  onTitleChange={handleTitleChange}
                  onTitleEnter={handleTitleEnter}
                  onTitleEscape={handleTitleEscape}
                  onContentChange={handleContentChange}
                  onBodyInput={reportWritingInput}
                  onCompositionChange={(composing) => controller.setComposing(composing)}
                  onOpenHistory={() => void openHistoryForChapter(chapter.id)}
                  onStatusChange={(next) => void changeActiveChapterStatus(next)}
                  onOpenOutline={() => {
                    setOutlinePane('chapter')
                    void attemptViewChange('outline')
                  }}
                  onOpenClues={() => openCluesForChapter(chapter.id)}
                  onOpenMaterialLibrary={() => openCreativeCenter('materials')}
                  onToggleSettingLookup={() => {
                    if (sidebarCollapsed) {
                      applySidebarCollapsed(false)
                      setQuickLookupOpen(true)
                      return
                    }
                    setQuickLookupOpen((value) => !value)
                  }}
                  settingLookupActive={quickLookupOpen}
                  onToggleFocusMode={() => { setQuickLookupOpen(false); setFocusMode(true) }}
                />
                </>
              ) : (
                <div className="workspace-empty">
                  <div className="workspace-empty-icon">
                    <FileText size={36} strokeWidth={1.25} />
                  </div>
                  <h2>这部作品还没有章节</h2>
                  <p>在左侧卷旁点击 ＋ 新建章节，或直接新建一章。</p>
                  {currentTree.volumes[0] !== undefined ? (
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={structureBusy}
                      onClick={() => void createNewChapter(currentTree.volumes[0]!.id)}
                    >
                      新建章节
                    </button>
                  ) : null}
                </div>
              )}
            </>
          ) : view === 'cards' ? (
            <ChapterCardsView
              tree={currentTree}
              busy={structureBusy}
              threadDetails={threadDetails}
              onTreeUpdated={applyTree}
              onOpenChapter={(chapterId) => void openChapterFromCards(chapterId)}
              onOpenOutline={(chapterId) => void openOutlineFromCards(chapterId)}
              onShowClues={openCluesForChapter}
            />
          ) : view === 'outline' ? (
            <OutlineView
              ref={outlineRef}
              tree={currentTree}
              activeChapterId={activeChapterId}
              readOnly={structureBusy}
              pane={outlinePane}
              onPaneChange={setOutlinePane}
              onTreeUpdated={applyTree}
              onSelectChapter={selectChapter}
              externalRevision={outlineExternalRevision}
            />
          ) : view === 'threads' ? (
            <PlotThreadsView
              ref={threadsRef}
              tree={currentTree}
              threads={threadDetails}
              initialThreadId={threadsInitialId}
              onThreadsChanged={refreshThreadDetails}
            />
          ) : (
            view === 'coCreation' ? (
              <ChapterCreationView key={`cc-${creationReloadKey}`} ref={creationRef} workId={workId} tree={currentTree} activeChapterId={activeChapterId} onDataChanged={() => void reloadAfterCreationChange()} />
            ) : view === 'storyBible' ? (
              <StoryBibleView workId={workId} tree={currentTree} activeChapterId={activeChapterId} refreshToken={storyRefreshToken} />
            ) : (
              <SettingLibraryView ref={settingsRef} workId={workId} tree={currentTree} />
            )
          )}
        </main>
        {!focusMode ? (
          assistantOpen ? (
            <AssistantPane
              workId={workId}
              workTitle={works.find((item) => item.id === workId)?.title ?? null}
              onCollapse={() => toggleAssistant(false)}
              onOpenAiSettings={() => setAiOpen(true)}
              onSettled={handleAgentSettled}
            />
          ) : (
            <AssistantBall onOpen={() => toggleAssistant(true)} />
          )
        ) : null}
      </div>

      <footer className={`statusbar${focusMode ? ' focus-hidden' : ''}`}>
        <span className="status-left">本章 {formatNumber(wordCount)} 字</span>
        <button
          type="button"
          className="status-today"
          title="今日新增按所有作品合计"
          onClick={() => onOpenSettings('daily')}
        >
          今日新增 {formatSignedNumber(today.words)} 字
          {dailyGoal !== null ? (
            <>
              {' '}
              / {formatNumber(dailyGoal)} 字 · {dailyPercent}%
              <span className="micro-progress" aria-hidden="true">
                <span className="micro-progress-fill" style={{ width: `${dailyPercent}%` }} />
              </span>
            </>
          ) : null}
        </button>
        <span className="status-right">
          全书 {formatNumber(currentTree.work.wordCount)} 字
          {workTarget !== null ? (
            <>
              {' '}
              / {formatNumber(workTarget)} 字 · {workPercent}%
              <span className="micro-progress" aria-hidden="true">
                <span className="micro-progress-fill" style={{ width: `${workPercent}%` }} />
              </span>
            </>
          ) : null}
        </span>
      </footer>

      <WorkFormDialog
        open={workFormOpen}
        mode="edit"
        work={currentTree.work}
        onClose={() => setWorkFormOpen(false)}
        onCreated={() => setWorkFormOpen(false)}
        onUpdated={(summary: WorkSummary) => {
          const latest = treeRef.current
          if (latest !== null) applyTree({ ...latest, work: summary })
          setWorkFormOpen(false)
        }}
      />

      <ExportDialog open={exportOpen} workId={workId} onClose={() => setExportOpen(false)} />

      <HistoryDialog
        open={historyState !== null}
        chapterId={historyState?.chapterId ?? null}
        chapterTitle={historyState?.title ?? ''}
        currentContent={historyState?.content ?? { type: 'doc', content: [] }}
        onClose={() => setHistoryState(null)}
        onRestored={applySnapshotRestore}
      />
      <RecycleBinDialog
        open={recycleOpen}
        onClose={() => setRecycleOpen(false)}
        onChanged={refreshAfterRecycle}
      />
      <ImportChaptersDialog
        open={importOpen}
        volumes={currentTree.volumes.map((volume) => ({ id: volume.id, title: volume.title }))}
        defaultVolumeId={
          currentTree.volumes.find((volume) =>
            volume.chapters.some((item) => item.id === activeChapterId),
          )?.id ??
          currentTree.volumes[0]?.id ??
          null
        }
        onClose={() => setImportOpen(false)}
        onImported={handleImported}
      />

      <ChapterMoveDialog
        open={moveTarget !== null}
        tree={currentTree}
        chapterIds={moveTarget ?? []}
        onClose={() => setMoveTarget(null)}
        onMoved={(result) => handleMoved(result, moveTarget ?? [])}
      />

      <ConfirmDialog
        open={confirmTarget !== null}
        title={
          confirmTarget?.kind === 'chapter'
            ? '删除章节？'
            : confirmTarget?.kind === 'volume'
              ? '删除卷？'
              : '删除'
        }
        confirmLabel="移入回收站"
        busy={structureBusy}
        tone="primary"
        onCancel={() => {
          if (!structureBusy) setConfirmTarget(null)
        }}
        onConfirm={() => void confirmDelete()}
      >
        {confirmTarget?.kind === 'chapter' ? (
          <>
            <p>删除《{confirmTarget.chapter.title}》后，本章会移入回收站，可在回收站中恢复。</p>
            <p>
              {confirmTarget.chapter.wordCount === 0
                ? '删除空章节不会改变今日新增；全书与卷字数会同步重算。'
                : `今日新增会扣除本章已保存的 ${formatNumber(confirmTarget.chapter.wordCount)} 字；全书与卷字数会同步重算。`}
            </p>
          </>
        ) : confirmTarget?.kind === 'volume' ? (
          <>
            <p className="confirm-name">{confirmTarget.volume.title}</p>
            <p>
              {confirmTarget.volume.chapters.length === 0
                ? '该卷下没有章节。'
                : `将同时移入回收站：该卷下的 ${confirmTarget.volume.chapters.length} 个章节（${formatNumber(confirmTarget.volume.wordCount)} 字）。`}
            </p>
            <p>
              {confirmTarget.volume.chapters.length === 0
                ? '没有正文字数需要扣除。'
                : '今日新增会扣除这些已保存的章节字数；可在回收站中恢复。'}
            </p>
          </>
        ) : null}
      </ConfirmDialog>

      {cluesTarget !== null ? (
        <ChapterCluesPopover
          chapterId={cluesTarget.chapterId}
          chapterTitle={cluesTarget.chapterTitle}
          threads={threadDetails}
          onClose={() => setCluesTarget(null)}
          onManage={(threadId) => void manageThreadsFromClues(threadId)}
        />
      ) : null}

      <ConfirmDialog
        open={pendingSwitchWork !== null}
        title="放弃未保存的修改并切换作品？"
        confirmLabel="放弃修改并切换"
        onConfirm={completeWorkSwitch}
        onCancel={() => setPendingSwitchWork(null)}
      >
        <p>当前表单的修改尚未保存。切换作品后这些修改不会写入，且无法恢复；当前正文会先尝试保存。</p>
      </ConfirmDialog>

      <ConfirmDialog
        open={pendingLeave !== null}
        title="放弃未保存的修改？"
        confirmLabel="放弃修改"
        onConfirm={completePendingLeave}
        onCancel={() => setPendingLeave(null)}
      >
        <p>当前条目的修改尚未保存。离开后这些修改不会写入，且无法恢复。</p>
      </ConfirmDialog>

      <ConfirmDialog
        open={closeMaterialGuard}
        title="放弃未保存的素材修改并关闭？"
        confirmLabel="放弃并关闭"
        onCancel={() => {
          setCloseMaterialGuard(false)
          window.stardraft.app.cancelClose()
        }}
        onConfirm={() => {
          setCloseMaterialGuard(false)
          materialDirtyRef.current = false
          closeCreativeCenter()
          const currentView = viewRef.current
          if (
            (currentView === 'threads' && threadsRef.current?.hasDirty()) ||
            (currentView === 'settings' && settingsRef.current?.hasDirty()) || (currentView === 'coCreation' && creationRef.current?.hasDirty())
          ) {
            setCloseThreadGuard(true)
            return
          }
          void (async () => {
            const saved = await flushCurrentContentRef.current()
            if (saved) window.stardraft.app.allowClose()
            else if (currentView === 'outline') window.stardraft.app.cancelClose()
            else setCloseDialogOpen(true)
          })()
        }}
      >
        <p>素材库中正在编辑的素材尚未保存。关闭后这次修改将丢失；当前章节正文仍会按原有保存流程处理。</p>
      </ConfirmDialog>

      <ConfirmDialog
        open={closeAiGuard}
        title="放弃未保存的 AI 设置修改并关闭？"
        confirmLabel="放弃并关闭"
        onCancel={() => {
          setCloseAiGuard(false)
          window.stardraft.app.cancelClose()
        }}
        onConfirm={() => {
          setCloseAiGuard(false)
          aiDirtyRef.current = false
          setAiOpen(false)
          const currentView = viewRef.current
          if (
            (currentView === 'threads' && threadsRef.current?.hasDirty()) ||
            (currentView === 'settings' && settingsRef.current?.hasDirty()) || (currentView === 'coCreation' && creationRef.current?.hasDirty())
          ) {
            setCloseThreadGuard(true)
            return
          }
          void (async () => {
            const saved = await flushCurrentContentRef.current()
            if (saved) window.stardraft.app.allowClose()
            else if (currentView === 'outline') window.stardraft.app.cancelClose()
            else setCloseDialogOpen(true)
          })()
        }}
      >
        <p>AI 服务商配置或模板有未保存的修改。关闭后这次修改将丢失；当前章节正文仍会按原有保存流程处理。</p>
      </ConfirmDialog>

      <ConfirmDialog
        open={closeThreadGuard}
        title="放弃未保存的修改并关闭？"
        confirmLabel="放弃并关闭"
        onConfirm={() => {
          setCloseThreadGuard(false)
          window.stardraft.app.allowClose()
        }}
        onCancel={() => {
          setCloseThreadGuard(false)
          window.stardraft.app.cancelClose()
        }}
      >
        <p>当前表单的修改尚未保存。关闭窗口后修改不会写入，且无法恢复。</p>
      </ConfirmDialog>

      <CloseFailureDialog
        open={closeDialogOpen}
        error={saveSnapshot.error}
        busy={closeBusy}
        onRetry={() => void retryCloseSave()}
        onCancel={cancelClose}
        onDiscard={discardAndClose}
      />
      <CreativeCenterDialog
        open={creatorCenter.open}
        initialTab={creatorCenter.tab}
        onClose={closeCreativeCenter}
        insertionEnabled={view === 'write' && chapter !== null}
        insertionLabel={chapter?.title ?? ''}
        onInsertMaterial={handleInsertMaterial}
        onDirtyChange={handleMaterialDirty}
      />
      <PreflightDialog
        open={preflightOpen}
        workId={workId}
        workTitle={currentTree.work.title}
        onClose={() => setPreflightOpen(false)}
        onOpenLocation={handleOpenPreflightLocation}
      />
      <AiAssistantDialog
        open={aiOpen}
        context={aiContext()}
        onClose={() => setAiOpen(false)}
        onDirtyChange={handleAiDirty}
      />
    </div>
  )
}
