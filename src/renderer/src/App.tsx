import { useEffect, useState } from 'react'
import { Sparkles, TriangleAlert } from 'lucide-react'
import { useAppStore } from './stores/appStore'
import { handleCloseRequested } from './lib/closeBridge'
import { applyTypographyToDocument } from './lib/typography'
import { LibraryPage } from './components/LibraryPage'
import { WorkspacePage } from './components/WorkspacePage'
import { SettingsDialog, type SettingsTab } from './components/SettingsDialog'

type Page = 'library' | 'workspace'

export function App() {
  const status = useAppStore((state) => state.status)
  const errorMessage = useAppStore((state) => state.errorMessage)
  const settings = useAppStore((state) => state.settings)
  const bootstrap = useAppStore((state) => state.bootstrap)

  const [page, setPage] = useState<Page>('library')
  const [currentWorkId, setCurrentWorkId] = useState<string | null>(null)
  const [focusTitleOnOpen, setFocusTitleOnOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('typography')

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
    setCurrentWorkId(workId)
    setFocusTitleOnOpen(options?.focusTitle === true)
    setPage('workspace')
  }

  function backToLibrary(): void {
    setPage('library')
    setCurrentWorkId(null)
    setFocusTitleOnOpen(false)
    void useAppStore.getState().refreshWorks()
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
    return (
      <div className="boot-screen boot-error" role="alert">
        <div className="boot-error-icon">
          <TriangleAlert size={28} strokeWidth={1.5} />
        </div>
        <h1>暂时无法打开书库</h1>
        <p>{errorMessage ?? '请检查数据目录后重试。'}</p>
        <div className="dialog-actions-centered">
          <button type="button" className="btn btn-secondary" onClick={() => window.stardraft.app.quit()}>
            退出
          </button>
          <button type="button" className="btn btn-primary" onClick={() => void bootstrap()}>
            重试
          </button>
        </div>
      </div>
    )
  }

  return (
    <>
      {page === 'library' ? (
        <LibraryPage onOpenWork={openWork} onOpenSettings={openSettings} />
      ) : currentWorkId !== null ? (
        <WorkspacePage
          workId={currentWorkId}
          autoFocusTitle={focusTitleOnOpen}
          onBack={backToLibrary}
          onOpenSettings={openSettings}
        />
      ) : null}
      <SettingsDialog
        open={settingsOpen}
        initialTab={settingsTab}
        onClose={() => setSettingsOpen(false)}
      />
    </>
  )
}
