import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react'
import * as DropdownMenu from '@radix-ui/react-dropdown-menu'
import {
  Feather,
  Library,
  MoreHorizontal,
  Plus,
  Search,
  Settings,
  Sparkles,
  Trash2,
  TriangleAlert,
  Upload,
  X,
} from 'lucide-react'
import type { WorkPackagePreview, WorkSummary } from '@shared/types'
import { progressPercent } from '@core/progress'
import { TOGGLE_ASSISTANT_EVENT } from '@core/shortcuts'
import { useAppStore } from '../stores/appStore'
import type { SettingsTab } from './SettingsDialog'
import { ConfirmDialog } from './ConfirmDialog'
import { ExportDialog } from './ExportDialog'
import { WorkFormDialog, type WorkFormPrefill } from './WorkFormDialog'
import { TOUR_WORK_PREFILL } from '../lib/tour-fill'
import { CreativeCenterDialog } from './CreativeCenterDialog'
import { AiAssistantDialog } from './AiAssistantDialog'
import { AssistantPane } from './AssistantPane'
import { AssistantBall } from './AssistantBall'
import type { AgentRunView } from '@shared/agent'
import { HomeFooter } from './HomeFooter'
import { RecycleBinDialog } from './RecycleBinDialog'
import { WorkPackageImportDialog } from './WorkPackageImportDialog'
import { formatNumber, formatRelativeTime } from '../lib/format'
import { setCloseHandler } from '../lib/closeBridge'

interface LibraryPageProps {
  onOpenWork: (workId: string, options?: { focusTitle?: boolean }) => void
  onOpenSettings: (tab?: SettingsTab) => void
  onOpenSearch: () => void
  createSignal?: number
  /** 新手引导推进到下一步时由上层递增，用来关掉仍开着的新建表单。 */
  closeFormSignal?: number
  /** 新手引导「帮我填好」：由上层递增 token 触发。 */
  tourFill?: { step: string; token: number } | null
}

type FormState = { mode: 'create' } | { mode: 'edit'; work: WorkSummary } | null

const LIBRARY_ASSISTANT_KEY = 'stardraft.assistant.libraryCollapsed'

interface DeleteTarget {
  work: WorkSummary
  volumeCount: number
  chapterCount: number
  wordCount: number
}

export function LibraryPage({
  onOpenWork,
  onOpenSettings,
  onOpenSearch,
  createSignal = 0,
  closeFormSignal = 0,
  tourFill = null,
}: LibraryPageProps) {
  const works = useAppStore((state) => state.works)
  const worksError = useAppStore((state) => state.worksError)
  const refreshWorks = useAppStore((state) => state.refreshWorks)
  const recoveryNotice = useAppStore((state) => state.recoveryNotice)
  const dismissRecoveryNotice = useAppStore((state) => state.dismissRecoveryNotice)

  const [formState, setFormState] = useState<FormState>(null)
  const [tourPrefill, setTourPrefill] = useState<WorkFormPrefill | null>(null)
  const [exportWorkId, setExportWorkId] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [actionNotice, setActionNotice] = useState<string | null>(null)
  /**
   * 书库里的星尘助手（v2.0）：没有作品作用域时只能新建作品，进作品后才能改稿。
   * 第一次进来（本机没记过收起）默认展开，否则新用户根本不知道有这个功能。
   */
  const [assistantOpen, setAssistantOpen] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(LIBRARY_ASSISTANT_KEY) !== '1'
    } catch {
      return true
    }
  })
  const toggleAssistant = useCallback((next: boolean) => {
    setAssistantOpen(next)
    try {
      window.localStorage.setItem(LIBRARY_ASSISTANT_KEY, next ? '0' : '1')
    } catch {
      /* 存不了就只用本次会话的展开态 */
    }
  }, [])
  // Ctrl+J（App 层收键后广播）：书库页同样能翻转助手列。
  useEffect(() => {
    function onToggleAssistant(): void {
      if (document.querySelector('[role="dialog"], [role="alertdialog"]') !== null) return
      toggleAssistant(!assistantOpen)
    }
    window.addEventListener(TOGGLE_ASSISTANT_EVENT, onToggleAssistant)
    return () => window.removeEventListener(TOGGLE_ASSISTANT_EVENT, onToggleAssistant)
  }, [assistantOpen, toggleAssistant])
  const handleAgentSettled = (run: AgentRunView): void => {
    if (run.intent !== 'build_work' || run.workId === null) return
    const target = run.workId
    void (async () => {
      await refreshWorks()
      onOpenWork(target)
    })()
  }
  useEffect(() => {
    if (createSignal <= 0) return
    setActionError(null)
    setFormState({ mode: 'create' })
  }, [createSignal])

  // 引导走到下一步时收起还开着的新建表单，避免挡住工作区。
  useEffect(() => {
    if (closeFormSignal <= 0) return
    setFormState(null)
    setTourPrefill(null)
  }, [closeFormSignal])

  // 引导第 2 步「帮我填好」：打开新建表单并把示例内容填进去（不落库，用户可改）。
  useEffect(() => {
    if (tourFill === null || tourFill.step !== 'base-2') return
    setActionError(null)
    setTourPrefill({ ...TOUR_WORK_PREFILL })
    setFormState({ mode: 'create' })
  }, [tourFill])
  const [recycleOpen, setRecycleOpen] = useState(false)
  const [packagePending, setPackagePending] = useState<{
    batchId: string
    preview: WorkPackagePreview
  } | null>(null)
  const [packageBusy, setPackageBusy] = useState(false)
  const [creatorOpen, setCreatorOpen] = useState(false)
  const [aiOpen, setAiOpen] = useState(false)
  const creatorDirtyRef = useRef(false)
  const aiDirtyRef = useRef(false)
  const [closeCreatorGuard, setCloseCreatorGuard] = useState(false)
  const [closeAiGuard, setCloseAiGuard] = useState(false)
  const handleCreatorDirty = useCallback((dirty: boolean) => {
    creatorDirtyRef.current = dirty
  }, [])
  const handleAiDirty = useCallback((dirty: boolean) => {
    aiDirtyRef.current = dirty
  }, [])

  useEffect(() => {
    setCloseHandler(() => {
      if (aiDirtyRef.current) {
        setCloseAiGuard(true)
        return
      }
      if (creatorDirtyRef.current) {
        setCloseCreatorGuard(true)
        return
      }
      window.stardraft.app.allowClose()
    })
    return () => setCloseHandler(null)
  }, [])

  function openCreate(): void {
    setActionError(null)
    setFormState({ mode: 'create' })
  }

  async function requestExport(workId: string): Promise<void> {
    setActionError(null)
    try {
      const result = await window.stardraft.workspace.get(workId)
      if (!result.ok) {
        setActionError(result.error.message)
        return
      }
      const chapterCount = result.data.volumes.reduce((count, volume) => count + volume.chapters.length, 0)
      if (chapterCount === 0) {
        setActionError('暂无章节可导出')
        return
      }
      setExportWorkId(workId)
    } catch {
      setActionError('暂时无法读取作品目录，请重试。')
    }
  }

  async function requestDelete(work: WorkSummary): Promise<void> {
    setActionError(null)
    try {
      const result = await window.stardraft.workspace.get(work.id)
      if (!result.ok) {
        setActionError(result.error.message)
        return
      }
      const chapterCount = result.data.volumes.reduce((count, volume) => count + volume.chapters.length, 0)
      setDeleteTarget({
        work,
        volumeCount: result.data.volumes.length,
        chapterCount,
        wordCount: result.data.work.wordCount,
      })
    } catch {
      setActionError('暂时无法读取作品信息，请重试。')
    }
  }

  async function confirmDelete(): Promise<void> {
    if (deleteTarget === null || deleting) return
    setDeleting(true)
    try {
      const result = await window.stardraft.works.delete(deleteTarget.work.id)
      if (!result.ok) {
        setDeleteTarget(null)
        setActionError(result.error.message)
        return
      }
      setDeleteTarget(null)
      await refreshWorks()
      await useAppStore.getState().refreshToday()
      setActionNotice('已移入回收站')
    } catch {
      setDeleteTarget(null)
      setActionError('删除作品失败，请重试。')
    } finally {
      setDeleting(false)
    }
  }

  async function requestImportPackage(): Promise<void> {
    if (packageBusy) return
    setActionError(null)
    setActionNotice(null)
    setPackageBusy(true)
    try {
      const result = await window.stardraft.workPackages.pick()
      if (!result.ok) {
        setActionError(result.error.message)
        return
      }
      if (!result.data.canceled) {
        setPackagePending({ batchId: result.data.batchId, preview: result.data.preview })
      }
    } catch {
      setActionError('无法选择作品包，请重试。')
    } finally {
      setPackageBusy(false)
    }
  }

  async function requestExportPackage(workId: string): Promise<void> {
    setActionError(null)
    setActionNotice(null)
    try {
      const result = await window.stardraft.workPackages.export(workId)
      if (!result.ok) {
        setActionError(result.error.message)
        return
      }
      if (!result.data.canceled) setActionNotice(`作品包已导出：${result.data.path}`)
    } catch {
      setActionError('导出作品包失败，请重试。')
    }
  }

  /** 可读包：解压后是按卷分目录的 Markdown 正文与大纲、设定等文本，不能再用 Stardraft 导入。 */
  async function requestExportReadable(workId: string): Promise<void> {
    setActionError(null)
    setActionNotice(null)
    try {
      const result = await window.stardraft.workPackages.export(workId, 'readable')
      if (!result.ok) {
        setActionError(result.error.message)
        return
      }
      if (!result.data.canceled) setActionNotice(`可读包已导出：${result.data.path}`)
    } catch {
      setActionError('导出可读包失败，请重试。')
    }
  }

  function openFromKeyboard(event: KeyboardEvent<HTMLDivElement>, workId: string): void {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      onOpenWork(workId)
    }
  }

  const empty = works.length === 0 && worksError === null

  return (
    <div className="app-page library-page">
      <header className="topbar">
        <div className="brand">
          <Sparkles size={16} strokeWidth={1.5} aria-hidden="true" />
          <span>星尘手稿</span>
        </div>
        <div className="topbar-actions">
          <button
            type="button"
            className="btn btn-ghost topbar-action"
            aria-label="创作中心"
            onClick={() => setCreatorOpen(true)}
          >
            <Library size={16} strokeWidth={1.5} />
            创作中心
          </button>
          <button
            type="button"
            className="btn btn-ghost topbar-action"
            aria-label="AI 助手"
            onClick={() => setAiOpen(true)}
          >
            <Sparkles size={16} strokeWidth={1.5} />
            AI 助手
          </button>
          <button
            type="button"
            className="btn btn-ghost topbar-action"
            onClick={onOpenSearch}
          >
            <Search size={16} strokeWidth={1.5} />
            搜索
          </button>
          <button
            type="button"
            className="btn btn-ghost topbar-action"
            onClick={() => setRecycleOpen(true)}
          >
            <Trash2 size={16} strokeWidth={1.5} />
            回收站
          </button>
          <button
            type="button"
            className="btn btn-ghost topbar-action"
            onClick={() => onOpenSettings('appearance')}
          >
            <Settings size={16} strokeWidth={1.5} />
            设置
          </button>
        </div>
      </header>

      {recoveryNotice === 'unclean-exit' ? (
        <div className="recovery-banner" role="status">
          <TriangleAlert size={16} strokeWidth={1.5} />
          <span>
            检测到上次未正常退出。已保留最近自动保存的内容，可回到作品中查看章节历史，或在数据安全中查看备份。
          </span>
          <button type="button" className="btn btn-secondary btn-small" onClick={() => onOpenSettings('safety')}>
            查看备份
          </button>
          <button type="button" className="btn btn-ghost btn-small" onClick={dismissRecoveryNotice}>
            知道了
          </button>
        </div>
      ) : null}

      <div className="library-body">
        <main className="library-main">
        <div className="library-content">
          <div className="library-heading">
            <div>
              <h1>我的作品</h1>
              {!empty ? (
                <p className="library-count">共 {formatNumber(works.length)} 部作品</p>
              ) : null}
            </div>
            {!empty ? (
              <div className="library-actions">
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={packageBusy}
                  onClick={() => void requestImportPackage()}
                >
                  <Upload size={16} strokeWidth={1.5} />
                  导入作品包
                </button>
                <button type="button" className="btn btn-primary" data-tour="home-new-work" onClick={openCreate}>
                  <Plus size={16} strokeWidth={1.75} />
                  新建作品
                </button>
              </div>
            ) : null}
          </div>

          {actionError !== null ? (
            <div className="inline-error error-with-dismiss" role="alert">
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
            <p className="inline-notice" role="status">
              {actionNotice}
            </p>
          ) : null}

          {worksError !== null ? (
            <div className="inline-error library-error" role="alert">
              <TriangleAlert size={16} strokeWidth={1.5} />
              <span>{worksError}</span>
              <button type="button" className="btn btn-secondary btn-small" onClick={() => void refreshWorks()}>
                重试
              </button>
            </div>
          ) : null}

          {empty ? (
            <div className="library-empty">
              <div className="library-empty-icon">
                <Feather size={36} strokeWidth={1.25} />
              </div>
              <h2>还没有作品</h2>
              <p>新建一部作品，从第一章开始。</p>
              <div className="library-actions library-actions-empty">
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={packageBusy}
                  onClick={() => void requestImportPackage()}
                >
                  <Upload size={16} strokeWidth={1.5} />
                  导入作品包
                </button>
                <button type="button" className="btn btn-primary" data-tour="home-new-work" onClick={openCreate}>
                  <Plus size={16} strokeWidth={1.75} />
                  新建作品
                </button>
              </div>
            </div>
          ) : works.length > 0 ? (
            <div className="work-grid">
              {works.map((work) => {
                const target = work.targetWords
                const percent = target === null ? 0 : progressPercent(work.wordCount, target)
                return (
                  <article className="work-card" key={work.id}>
                    <div
                      className="work-card-open"
                      role="button"
                      tabIndex={0}
                      aria-label={`打开作品：${work.title}`}
                      onClick={() => onOpenWork(work.id)}
                      onKeyDown={(event) => openFromKeyboard(event, work.id)}
                    >
                      <h2 className="work-card-title" title={work.title}>
                        {work.title}
                      </h2>
                      <p className="work-card-meta">
                        {work.genre ?? '未分类'} <span aria-hidden="true">·</span>{' '}
                        {formatRelativeTime(work.updatedAt)}
                      </p>
                      <p className="work-card-words">{formatNumber(work.wordCount)} 字</p>
                      {target !== null ? (
                        <div className="work-card-progress">
                          <div className="progress-row">
                            <div
                              className="progress-track work-card-progress-track"
                              role="progressbar"
                              aria-label={`《${work.title}》写作进度`}
                              aria-valuemin={0}
                              aria-valuemax={100}
                              aria-valuenow={percent}
                            >
                              <div className="progress-fill" style={{ width: `${percent}%` }} />
                            </div>
                            <span className="work-card-percent">{percent}%</span>
                            <span className="work-card-target">目标 {formatNumber(target)} 字</span>
                          </div>
                        </div>
                      ) : (
                        <p className="work-card-no-target">未设目标</p>
                      )}
                    </div>

                    <DropdownMenu.Root>
                      <DropdownMenu.Trigger asChild>
                        <button
                          type="button"
                          className="icon-button card-menu-button"
                          aria-label={`作品操作：${work.title}`}
                        >
                          <MoreHorizontal size={18} strokeWidth={1.5} />
                        </button>
                      </DropdownMenu.Trigger>
                      <DropdownMenu.Portal>
                        <DropdownMenu.Content className="menu-content" sideOffset={4} align="end">
                          <DropdownMenu.Item
                            className="menu-item"
                            onSelect={() => setFormState({ mode: 'edit', work })}
                          >
                            编辑作品信息
                          </DropdownMenu.Item>
                          <DropdownMenu.Item className="menu-item" onSelect={() => void requestExport(work.id)}>
                            导出
                          </DropdownMenu.Item>
                          <DropdownMenu.Item className="menu-item" onSelect={() => void requestExportPackage(work.id)}>
                            导出作品包
                          </DropdownMenu.Item>
                          <DropdownMenu.Item className="menu-item" onSelect={() => void requestExportReadable(work.id)}>
                            导出可读包
                          </DropdownMenu.Item>
                          <DropdownMenu.Separator className="menu-separator" />
                          <DropdownMenu.Item
                            className="menu-item menu-item-danger"
                            onSelect={() => void requestDelete(work)}
                          >
                            删除作品
                          </DropdownMenu.Item>
                        </DropdownMenu.Content>
                      </DropdownMenu.Portal>
                    </DropdownMenu.Root>
                  </article>
                )
              })}
            </div>
          ) : null}
          <HomeFooter />
        </div>
        </main>

        {assistantOpen ? (
          <AssistantPane
            workId={null}
            workTitle={null}
            onCollapse={() => toggleAssistant(false)}
            onOpenAiSettings={() => setAiOpen(true)}
            onSettled={handleAgentSettled}
          />
        ) : (
          <AssistantBall onOpen={() => toggleAssistant(true)} />
        )}
      </div>

      <WorkFormDialog
        open={formState !== null}
        mode={formState?.mode ?? 'create'}
        work={formState?.mode === 'edit' ? formState.work : null}
        prefill={formState?.mode === 'create' ? tourPrefill : null}
        onClose={() => {
          setFormState(null)
          setTourPrefill(null)
        }}
        onCreated={(tree) => {
          setFormState(null)
          setTourPrefill(null)
          onOpenWork(tree.work.id, { focusTitle: true })
        }}
        onUpdated={() => {
          setFormState(null)
          setTourPrefill(null)
          void refreshWorks()
        }}
      />

      <ExportDialog
        open={exportWorkId !== null}
        workId={exportWorkId}
        onClose={() => setExportWorkId(null)}
      />

      <ConfirmDialog
        open={deleteTarget !== null}
        title="删除作品？"
        confirmLabel="移入回收站"
        busy={deleting}
        tone="primary"
        onCancel={() => {
          if (!deleting) setDeleteTarget(null)
        }}
        onConfirm={() => void confirmDelete()}
      >
        {deleteTarget !== null ? (
          <>
            <p className="confirm-name">{deleteTarget.work.title}</p>
            <p>
              将同时移入回收站：{deleteTarget.volumeCount} 卷 · {deleteTarget.chapterCount} 章。
            </p>
            <p>可在回收站中恢复；今日新增会扣除这些章节已保存的 {formatNumber(deleteTarget.wordCount)} 字。</p>
          </>
        ) : null}
      </ConfirmDialog>

      <RecycleBinDialog
        open={recycleOpen}
        onClose={() => setRecycleOpen(false)}
        onChanged={async () => {
          await refreshWorks()
          await useAppStore.getState().refreshToday()
        }}
      />
      <WorkPackageImportDialog
        pending={packagePending}
        onClose={() => setPackagePending(null)}
        onImported={async (work) => {
          setActionNotice(`已导入《${work.title}》`)
          await refreshWorks()
          await useAppStore.getState().refreshToday()
        }}
      />
      <CreativeCenterDialog
        open={creatorOpen}
        onClose={() => setCreatorOpen(false)}
        onDirtyChange={handleCreatorDirty}
      />
      <ConfirmDialog
        open={closeCreatorGuard}
        title="放弃未保存的素材修改并关闭？"
        confirmLabel="放弃并关闭"
        onCancel={() => {
          setCloseCreatorGuard(false)
          window.stardraft.app.cancelClose()
        }}
        onConfirm={() => {
          setCloseCreatorGuard(false)
          creatorDirtyRef.current = false
          setCreatorOpen(false)
          window.stardraft.app.allowClose()
        }}
      >
        <p>创作中心里正在编辑的素材尚未保存。关闭后这次修改将丢失。</p>
      </ConfirmDialog>
      <AiAssistantDialog open={aiOpen} context={null} onClose={() => setAiOpen(false)} onDirtyChange={handleAiDirty} />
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
          window.stardraft.app.allowClose()
        }}
      >
        <p>AI 服务商配置或模板有未保存的修改。关闭后这次修改将丢失。</p>
      </ConfirmDialog>
    </div>
  )
}
