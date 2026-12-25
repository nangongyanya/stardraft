import { useEffect, useState } from 'react'
import { Sparkles } from 'lucide-react'
import type { SearchHit, TourProgressDto } from '@shared/types'
import { ADVANCED_TOUR_STEPS, BASE_TOUR_STEPS, SAMPLE_WORK_TITLE, shouldPromptResume, type TourAction, type TourId, type TourStep } from '@core/tour-steps'
import { TOGGLE_ASSISTANT_EVENT } from '@core/shortcuts'
import { useAppStore } from './stores/appStore'
import { handleCloseRequested } from './lib/closeBridge'
import { applyTypographyToDocument, applyImportedFontFaces } from './lib/typography'
import { applyAppearanceToDocument } from './lib/appearance'
import { LibraryPage } from './components/LibraryPage'
import { WorkspacePage } from './components/WorkspacePage'
import { InviteGate } from './components/InviteGate'
import { SettingsDialog, type SettingsTab } from './components/SettingsDialog'
import { StartupErrorScreen } from './components/StartupErrorScreen'
import { SearchDialog } from './components/SearchDialog'
import { BatchReplaceDialog } from './components/BatchReplaceDialog'
import { TourOverlay } from './components/TourOverlay'
import { ShortcutHelpDialog } from './components/ShortcutHelpDialog'
import { SampleWorkDialog } from './components/SampleWorkDialog'

type Page = 'library' | 'workspace'

/**
 * 引导进度的落库串行化：基础引导收尾与高级指南开场会在同一帧里写两次，
 * 并发写会让主进程基于旧快照回写，把 base.completed 又写回 false，
 * 于是关掉浮层后首启逻辑立刻重开一次。
 */
let tourPersistChain: Promise<void> = Promise.resolve()

export interface TourFillSignal {
  step: string
  token: number
}

/** 引导的「把界面带到这一步该在的地方」信号（design §8.3：每步都应落在对应界面）。 */
export interface TourNavSignal {
  view: 'write' | 'outline' | 'settings'
  token: number
}

function stepsOf(tour: TourId): readonly TourStep[] {
  return tour === 'base' ? BASE_TOUR_STEPS : ADVANCED_TOUR_STEPS
}

export function App() {
  const status = useAppStore((state) => state.status)
  const settings = useAppStore((state) => state.settings)
  const appearance = useAppStore((state) => state.appearance)
  const tour = useAppStore((state) => state.tour)
  const bootstrap = useAppStore((state) => state.bootstrap)

  const [page, setPage] = useState<Page>('library')
  const [currentWorkId, setCurrentWorkId] = useState<string | null>(null)
  const [focusTitleOnOpen, setFocusTitleOnOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('appearance')
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchInitialWorkId, setSearchInitialWorkId] = useState<string | null>(null)
  const [currentChapterId, setCurrentChapterId] = useState<string | null>(null)
  const [pendingSearchHit, setPendingSearchHit] = useState<SearchHit | null>(null)
  const [tourRun, setTourRun] = useState<TourId | null>(null)
  const [resumeAsk, setResumeAsk] = useState(false)
  const [sampleOpen, setSampleOpen] = useState(false)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const [batchReplaceOpen, setBatchReplaceOpen] = useState(false)
  const [batchReplaceWorkId, setBatchReplaceWorkId] = useState<string | null>(null)
  const [batchReplaceQuery, setBatchReplaceQuery] = useState('')
  const [externalChangeSignal, setExternalChangeSignal] = useState(0)
  const [createSignal, setCreateSignal] = useState(0)
  const [tourFormClose, setTourFormClose] = useState(0)
  const [tourNav, setTourNav] = useState<TourNavSignal | null>(null)
  const [tourFill, setTourFill] = useState<TourFillSignal | null>(null)
  /**
   * 邀请码激活（所有者定案：没输对就进不到书库）。
   * `checked` 为 false 时先不画书库，避免闪一下内容再被挡住。
   */
  const [invite, setInvite] = useState<{ checked: boolean; activated: boolean }>({
    checked: false,
    activated: false,
  })

  useEffect(() => {
    let alive = true
    void (async () => {
      try {
        const result = await window.stardraft.app.inviteStatus()
        if (!alive) return
        setInvite({ checked: true, activated: result.ok ? result.data.activated : false })
      } catch {
        if (alive) setInvite({ checked: true, activated: false })
      }
    })()
    return () => {
      alive = false
    }
  }, [])

  async function redeemInvite(code: string): Promise<string | null> {
    const result = await window.stardraft.app.redeemInvite(code)
    if (!result.ok) return result.error.message
    setInvite({ checked: true, activated: true })
    return null
  }

  useEffect(() => {
    void bootstrap()
  }, [bootstrap])

  useEffect(() => {
    applyImportedFontFaces(appearance.fonts)
    applyTypographyToDocument(settings.typography, appearance.fonts)
  }, [settings.typography, appearance.fonts])

  useEffect(() => {
    applyAppearanceToDocument(appearance)
  }, [appearance])

  useEffect(() => {
    return window.stardraft.app.onCloseRequested(() => {
      void handleCloseRequested()
    })
  }, [])

  // 首次启动自动走基础引导；设置里的「欢迎引导」可以重放（v1.6 P-7）。
  useEffect(() => {
    if (status !== 'ready' || tourRun !== null || resumeAsk) return
    if (tour.base.completed) return
    // 上次没走完先问一句，不直接把人拖回引导（design §8.6）。
    if (shouldPromptResume(tour.base)) {
      setResumeAsk(true)
      return
    }
    setTourRun('base')
  }, [status, tour.base, tourRun, resumeAsk])

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent): void {
      if (event.key === 'F1' && !event.isComposing) {
        event.preventDefault()
        setShortcutsOpen(true)
        return
      }
      // Ctrl+R：直接打开批量替换（Electron 默认菜单已移除，不会触发重载）。
      if (
        (event.ctrlKey || event.metaKey) &&
        !event.shiftKey &&
        !event.altKey &&
        event.key.toLowerCase() === 'r' &&
        !event.isComposing
      ) {
        if (currentWorkId === null || batchReplaceOpen || settingsOpen || searchOpen) return
        event.preventDefault()
        setBatchReplaceQuery('')
        setBatchReplaceWorkId(currentWorkId)
        setBatchReplaceOpen(true)
        return
      }
      // Ctrl+J：打开 / 收起星尘助手；页面各自监听信号，这里只管收键和挡弹窗。
      if (
        (event.ctrlKey || event.metaKey) &&
        !event.shiftKey &&
        !event.altKey &&
        event.key.toLowerCase() === 'j' &&
        !event.isComposing
      ) {
        if (settingsOpen || searchOpen || shortcutsOpen || batchReplaceOpen) return
        event.preventDefault()
        window.dispatchEvent(new Event(TOGGLE_ASSISTANT_EVENT))
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [currentWorkId, batchReplaceOpen, settingsOpen, searchOpen, shortcutsOpen])

  function openSettings(tab: SettingsTab = 'appearance'): void {
    setSettingsTab(tab)
    setSettingsOpen(true)
  }

  function openWork(workId: string, options?: { focusTitle?: boolean }): void {
    setPendingSearchHit(null)
    setCreateSignal(0)
    setTourNav(null)
    setCurrentWorkId(workId)
    setCurrentChapterId(null)
    setFocusTitleOnOpen(options?.focusTitle === true)
    setPage('workspace')
  }

  function backToLibrary(): void {
    setPage('library')
    setCurrentWorkId(null)
    setCurrentChapterId(null)
    setFocusTitleOnOpen(false)
    setPendingSearchHit(null)
    void useAppStore.getState().refreshWorks()
  }

  function openSearch(initialWorkId: string | null): void {
    setSearchInitialWorkId(initialWorkId)
    setSearchOpen(true)
  }

  function selectSearchHit(hit: SearchHit): void {
    setSearchOpen(false)
    setPendingSearchHit(hit)
    if (page !== 'workspace' || currentWorkId !== hit.workId) {
      setCurrentWorkId(hit.workId)
      setFocusTitleOnOpen(false)
      setPage('workspace')
    }
  }

  async function persistTourProgress(id: TourId, progress: TourProgressDto): Promise<void> {
    const store = useAppStore.getState()
    store.setTour({ ...store.tour, [id]: progress })
    const run = tourPersistChain.then(async () => {
      try {
        const result = await window.stardraft.settings.setTourProgress(id, progress)
        if (result.ok) useAppStore.getState().setTour(result.data)
      } catch {
        // 进度写失败只影响下次从哪继续，不阻断引导本身。
      }
    })
    tourPersistChain = run
    await run
  }

  async function handleTourAction(action: TourAction, stepId: string): Promise<string | null> {
    if (action === 'fill') {
      if (stepId === 'base-2') {
        if (page !== 'library') return '回到书库再试这一步。'
        setTourFill({ step: stepId, token: Date.now() })
        return null
      }
      if (stepId === 'base-4' || stepId === 'base-5') {
        if (page !== 'workspace') return '先在书库里打开一部作品，再点「帮我填好」。'
        setTourFill({ step: stepId, token: Date.now() })
        return null
      }
      return null
    }
    return null
  }

  function startTour(id: TourId): void {
    setSettingsOpen(false)
    // 设置入口撞上「上次没走完」时，同样先给 继续 / 从头开始（design §8.6）。
    if (id === 'base' && shouldPromptResume(tour.base)) {
      setResumeAsk(true)
      return
    }
    setTourRun(id)
    // 从设置里重看：进度归零但保持「已看完」，否则关掉浮层后首启逻辑
    // 会把它当成没走完又自动弹一次。
    void persistTourProgress(id, { completed: true, stepIndex: 0 })
  }

  /** 确认条：接着上次的步骤走。 */
  function resumeTour(): void {
    setResumeAsk(false)
    setTourRun('base')
  }

  /** 确认条：从第 1 步重来，仍算「没走完」。 */
  function restartTour(): void {
    setResumeAsk(false)
    setTourRun('base')
    void persistTourProgress('base', { completed: false, stepIndex: 0 })
  }

  /** 确认条：不再提示，等同于放弃这次引导。 */
  function dismissResume(): void {
    setResumeAsk(false)
    void persistTourProgress('base', { completed: true, stepIndex: 0 })
  }

  const currentTourProgress = tourRun === null ? null : tour[tourRun]
  const currentTourStep =
    tourRun === null
      ? null
      : (stepsOf(tourRun)[Math.min(currentTourProgress?.stepIndex ?? 0, stepsOf(tourRun).length - 1)] ?? null)
  const currentTourStepId = currentTourStep?.id ?? null

  // 进入某一步就先把界面带到该在的地方：第 2 步开新建表单、第 3 步进作品、
  // 第 4/5 步切大纲与设定（design §8.3）。只在步号变化时执行一次，
  // 用户手动切走后不再抢回控制权。
  useEffect(() => {
    if (currentTourStep === null || currentTourStep.enter === null) return
    const enter = currentTourStep.enter
    if (enter === 'library') {
      setTourFormClose((value) => value + 1)
      if (page !== 'library') backToLibrary()
      return
    }
    if (enter === 'create-work') {
      if (page !== 'library') backToLibrary()
      setCreateSignal((value) => value + 1)
      return
    }
    const works = useAppStore.getState().works
    const target = works.find((work) => work.title === SAMPLE_WORK_TITLE) ?? works[0]
    if (enter === 'open-work' || enter === 'view-write') {
      setTourFormClose((value) => value + 1)
      if (target !== undefined && (page !== 'workspace' || currentWorkId !== target.id)) {
        openWork(target.id)
      }
      // 回退到第 3 步时可能正停在大纲 / 设定上，要切回正文这一屏。
      if (enter === 'view-write' && (page === 'workspace' || target !== undefined)) {
        setTourNav({ view: 'write', token: Date.now() })
      }
      return
    }
    // view-outline / view-settings：要先进作品，才谈得上切面板。
    setTourFormClose((value) => value + 1)
    if (page !== 'workspace') {
      if (target === undefined) return
      openWork(target.id)
    }
    setTourNav({ view: enter === 'view-outline' ? 'outline' : 'settings', token: Date.now() })
    // stepsOf/page/currentWorkId 只在步号变化时取当次渲染的快照，故意不进依赖。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentTourStepId])

  if (status === 'loading') {
    return (
      <div className="boot-screen" role="status">
        <div className="boot-mark">
          <Sparkles size={24} strokeWidth={1.5} />
        </div>
        <p>正在打开你的书库…</p>
      </div>
    )
  }

  if (status === 'error') {
    return <StartupErrorScreen onRetry={() => void bootstrap()} />
  }

  // 还没查到激活状态：继续显示启动屏，别让书库先闪一下。
  if (!invite.checked) {
    return (
      <div className="boot-screen" role="status">
        <div className="boot-mark">
          <Sparkles size={24} strokeWidth={1.5} />
        </div>
        <p>正在准备你的书库…</p>
      </div>
    )
  }

  if (!invite.activated) {
    return <InviteGate onSubmit={redeemInvite} />
  }

  return (
    <>
      {resumeAsk ? (
        <div className="tour-resume" role="region" aria-label="新手引导未走完">
          <span className="tour-resume-text">上次的新手引导没走完，继续吗？</span>
          <div className="tour-resume-actions">
            <button type="button" className="btn btn-primary btn-small" onClick={resumeTour}>
              继续
            </button>
            <button type="button" className="btn btn-secondary btn-small" onClick={restartTour}>
              从头开始
            </button>
            <button type="button" className="btn btn-link btn-small" onClick={dismissResume}>
              不再提示
            </button>
          </div>
        </div>
      ) : null}
      {page === 'library' ? (
        <LibraryPage
          onOpenWork={openWork}
          onOpenSettings={openSettings}
          onOpenSearch={() => openSearch(null)}
          createSignal={createSignal}
          closeFormSignal={tourFormClose}
          tourFill={tourFill}
        />
      ) : currentWorkId !== null ? (
        <WorkspacePage
          key={currentWorkId}
          workId={currentWorkId}
          autoFocusTitle={focusTitleOnOpen}
          onBack={backToLibrary}
          onSwitchWork={(nextWorkId) => openWork(nextWorkId)}
          onOpenSettings={openSettings}
          onOpenSearch={() => openSearch(currentWorkId)}
          pendingSearchHit={pendingSearchHit}
          onSearchHitHandled={() => setPendingSearchHit(null)}
          onActiveChapterChange={setCurrentChapterId}
          externalChangeSignal={externalChangeSignal}
          tourFill={tourFill}
          tourNav={tourNav}
        />
      ) : null}
      <SearchDialog
        open={searchOpen}
        initialWorkId={searchInitialWorkId}
        initialChapterId={searchInitialWorkId !== null ? currentChapterId : null}
        onClose={() => setSearchOpen(false)}
        onSelectHit={selectSearchHit}
        onOpenBatchReplace={(query, workId) => {
          setSearchOpen(false)
          setBatchReplaceQuery(query)
          setBatchReplaceWorkId(workId ?? currentWorkId)
          setBatchReplaceOpen(true)
        }}
      />
      {batchReplaceWorkId !== null ? (
        <BatchReplaceDialog
          open={batchReplaceOpen}
          workId={batchReplaceWorkId}
          currentChapterId={batchReplaceWorkId === currentWorkId ? currentChapterId : null}
          initialQuery={batchReplaceQuery}
          onClose={() => setBatchReplaceOpen(false)}
          onApplied={() => setExternalChangeSignal((value) => value + 1)}
        />
      ) : null}
      <SettingsDialog
        open={settingsOpen}
        initialTab={settingsTab}
        onClose={() => setSettingsOpen(false)}
        onOpenOnboarding={() => startTour('base')}
        onOpenSample={() => { setSettingsOpen(false); setSampleOpen(true) }}
        onOpenShortcuts={() => setShortcutsOpen(true)}
      />
      <SampleWorkDialog
        open={sampleOpen}
        onClose={() => setSampleOpen(false)}
        onCreated={(workId) => { setSampleOpen(false); openWork(workId) }}
      />
      <ShortcutHelpDialog open={shortcutsOpen} onOpenChange={setShortcutsOpen} />
      {tourRun !== null && currentTourProgress !== null ? (
        <TourOverlay
          tour={tourRun}
          progress={currentTourProgress}
          onProgress={(progress) => {
            void persistTourProgress(tourRun, progress)
          }}
          onFinish={() => {
            // 走完或跳过都回首页，并把引导期间用过的信号清干净，
            // 否则书库重新挂载时会照着旧信号再弹一次新建表单。
            setTourRun(null)
            setCreateSignal(0)
            setTourFormClose(0)
            setTourNav(null)
            setTourFill(null)
            if (page !== 'library') backToLibrary()
          }}
          onAction={(action) => handleTourAction(action, currentStepId(tourRun, currentTourProgress.stepIndex))}
        />
      ) : null}
    </>
  )
}

function currentStepId(tour: TourId, index: number): string {
  const steps = tour === 'base' ? BASE_IDS : ADVANCED_IDS
  return steps[Math.min(index, steps.length - 1)] ?? ''
}

const BASE_IDS = ['base-1', 'base-2', 'base-3', 'base-4', 'base-5', 'base-6']
const ADVANCED_IDS = ['advanced-1', 'advanced-2', 'advanced-3']
