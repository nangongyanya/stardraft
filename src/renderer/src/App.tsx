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

  function openSettings(tab: SettingsTab = 'typography'): void {
    setSettingsTab(tab)
    setSettingsOpen(true)
  }

  function openWork(workId: string, options?: { focusTitle?: boolean }): void {
    setPendingSearchHit(null)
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
        />
      ) : currentWorkId !== null ? (
        <WorkspacePage
          workId={currentWorkId}
          autoFocusTitle={focusTitleOnOpen}
          onBack={backToLibrary}
          onOpenSettings={openSettings}
          onOpenSearch={() => openSearch(currentWorkId)}
          pendingSearchHit={pendingSearchHit}
          onSearchHitHandled={() => setPendingSearchHit(null)}
        />
      ) : null}
      <SearchDialog
        open={searchOpen}
        initialWorkId={searchInitialWorkId}
        onClose={() => setSearchOpen(false)}
        onSelectHit={selectSearchHit}
      />
      <SettingsDialog
        open={settingsOpen}
        initialTab={settingsTab}
        onClose={() => setSettingsOpen(false)}
      />
    </>
  )
}
