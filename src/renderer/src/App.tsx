import { useEffect, useState } from 'react'
import { Sparkles } from 'lucide-react'
import type { SearchHit } from '@shared/types'
import { useAppStore } from './stores/appStore'
import { handleCloseRequested } from './lib/closeBridge'
import { applyTypographyToDocument } from './lib/typography'
import { LibraryPage } from './components/LibraryPage'
import { WorkspacePage } from './components/WorkspacePage'
import { SettingsDialog, type SettingsTab } from './components/SettingsDialog'
import { StartupErrorScreen } from './components/StartupErrorScreen'
import { SearchDialog } from './components/SearchDialog'
import { BatchReplaceDialog } from './components/BatchReplaceDialog'
import { OnboardingDialog } from './components/OnboardingDialog'
import { ShortcutHelpDialog } from './components/ShortcutHelpDialog'
import { SampleWorkDialog } from './components/SampleWorkDialog'

type Page = 'library' | 'workspace'

export function App() {
  const status = useAppStore((state) => state.status)
  const settings = useAppStore((state) => state.settings)
  const bootstrap = useAppStore((state) => state.bootstrap)

  const [page, setPage] = useState<Page>('library')
  const [currentWorkId, setCurrentWorkId] = useState<string | null>(null)
  const [focusTitleOnOpen, setFocusTitleOnOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('typography')
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchInitialWorkId, setSearchInitialWorkId] = useState<string | null>(null)
  const [pendingSearchHit, setPendingSearchHit] = useState<SearchHit | null>(null)
  const [onboardingOpen, setOnboardingOpen] = useState(false)
  const [sampleOpen, setSampleOpen] = useState(false)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const [batchReplaceOpen, setBatchReplaceOpen] = useState(false)
  const [batchReplaceWorkId, setBatchReplaceWorkId] = useState<string | null>(null)
  const [batchReplaceQuery, setBatchReplaceQuery] = useState('')
  const [externalChangeSignal, setExternalChangeSignal] = useState(0)
  const [createSignal, setCreateSignal] = useState(0)

  useEffect(() => {
    void bootstrap()
  }, [bootstrap])

  useEffect(() => {
    applyTypographyToDocument(settings.typography)
  }, [settings.typography])

  useEffect(() => {
    return window.stardraft.app.onCloseRequested(() => {
      void handleCloseRequested()
    })
  }, [])

  useEffect(() => {
    if (status === 'ready' && page === 'library' && !settings.onboardingSeen) setOnboardingOpen(true)
  }, [status, page, settings.onboardingSeen])

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent): void {
      if (event.key === 'F1' && !event.isComposing) {
        event.preventDefault()
        setShortcutsOpen(true)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  async function finishOnboarding(): Promise<void> {
    setOnboardingOpen(false)
    try {
      const result = await window.stardraft.settings.markOnboardingSeen()
      if (result.ok) useAppStore.getState().setSettings({ ...useAppStore.getState().settings, onboardingSeen: true })
    } catch {
      // Closing still dismisses for this session. A later launch may retry the write.
    }
  }

  function openSettings(tab: SettingsTab = 'typography'): void {
    setSettingsTab(tab)
    setSettingsOpen(true)
  }

  function openWork(workId: string, options?: { focusTitle?: boolean }): void {
    setPendingSearchHit(null)
    setCreateSignal(0)
    setCurrentWorkId(workId)
    setFocusTitleOnOpen(options?.focusTitle === true)
    setPage('workspace')
  }

  function backToLibrary(): void {
    setPage('library')
    setCurrentWorkId(null)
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

  return (
    <>
      {page === 'library' ? (
        <LibraryPage
          onOpenWork={openWork}
          onOpenSettings={openSettings}
          onOpenSearch={() => openSearch(null)}
          createSignal={createSignal}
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
          externalChangeSignal={externalChangeSignal}
        />
      ) : null}
      <SearchDialog
        open={searchOpen}
        initialWorkId={searchInitialWorkId}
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
          initialQuery={batchReplaceQuery}
          onClose={() => setBatchReplaceOpen(false)}
          onApplied={() => setExternalChangeSignal((value) => value + 1)}
        />
      ) : null}
      <SettingsDialog
        open={settingsOpen}
        initialTab={settingsTab}
        onClose={() => setSettingsOpen(false)}
        onOpenOnboarding={() => { setSettingsOpen(false); setOnboardingOpen(true) }}
        onOpenSample={() => { setSettingsOpen(false); setSampleOpen(true) }}
        onOpenShortcuts={() => setShortcutsOpen(true)}
      />
      <OnboardingDialog
        open={onboardingOpen}
        onSkip={() => void finishOnboarding()}
        onNewWork={() => { void finishOnboarding(); setCreateSignal((value) => value + 1) }}
        onSample={() => { void finishOnboarding(); setSampleOpen(true) }}
        onShortcuts={() => setShortcutsOpen(true)}
      />
      <SampleWorkDialog
        open={sampleOpen}
        onClose={() => setSampleOpen(false)}
        onCreated={(workId) => { setSampleOpen(false); openWork(workId) }}
      />
      <ShortcutHelpDialog open={shortcutsOpen} onOpenChange={setShortcutsOpen} />
    </>
  )
}
