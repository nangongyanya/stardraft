import { useState, type KeyboardEvent } from 'react'
import * as DropdownMenu from '@radix-ui/react-dropdown-menu'
import { Feather, MoreHorizontal, Plus, Settings, Sparkles, TriangleAlert, X } from 'lucide-react'
import type { WorkSummary } from '@shared/types'
import { progressPercent } from '@core/progress'
import { useAppStore } from '../stores/appStore'
import type { SettingsTab } from './SettingsDialog'
import { ConfirmDialog } from './ConfirmDialog'
import { ExportDialog } from './ExportDialog'
import { WorkFormDialog } from './WorkFormDialog'
import { formatNumber, formatRelativeTime } from '../lib/format'

interface LibraryPageProps {
  onOpenWork: (workId: string, options?: { focusTitle?: boolean }) => void
  onOpenSettings: (tab?: SettingsTab) => void
}

type FormState = { mode: 'create' } | { mode: 'edit'; work: WorkSummary } | null

interface DeleteTarget {
  work: WorkSummary
  volumeCount: number
  chapterCount: number
}

export function LibraryPage({ onOpenWork, onOpenSettings }: LibraryPageProps) {
  const works = useAppStore((state) => state.works)
  const worksError = useAppStore((state) => state.worksError)
  const refreshWorks = useAppStore((state) => state.refreshWorks)

  const [formState, setFormState] = useState<FormState>(null)
  const [exportWorkId, setExportWorkId] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)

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
      setDeleteTarget({ work, volumeCount: result.data.volumes.length, chapterCount })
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
    } catch {
      setDeleteTarget(null)
      setActionError('删除作品失败，请重试。')
    } finally {
      setDeleting(false)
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
        <button
          type="button"
          className="btn btn-ghost topbar-action"
          onClick={() => onOpenSettings('typography')}
        >
          <Settings size={16} strokeWidth={1.5} />
          设置
        </button>
      </header>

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
              <button type="button" className="btn btn-primary" onClick={openCreate}>
                <Plus size={16} strokeWidth={1.75} />
                新建作品
              </button>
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
              <button type="button" className="btn btn-primary" onClick={openCreate}>
                <Plus size={16} strokeWidth={1.75} />
                新建作品
              </button>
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
                            导出 TXT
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
        </div>
      </main>

      <WorkFormDialog
        open={formState !== null}
        mode={formState?.mode ?? 'create'}
        work={formState?.mode === 'edit' ? formState.work : null}
        onClose={() => setFormState(null)}
        onCreated={(tree) => {
          setFormState(null)
          onOpenWork(tree.work.id, { focusTitle: true })
        }}
        onUpdated={() => {
          setFormState(null)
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
        confirmLabel="删除作品"
        busy={deleting}
        onCancel={() => {
          if (!deleting) setDeleteTarget(null)
        }}
        onConfirm={() => void confirmDelete()}
      >
        {deleteTarget !== null ? (
          <>
            <p className="confirm-name">{deleteTarget.work.title}</p>
            <p>
              将同时删除 {deleteTarget.volumeCount} 卷 · {deleteTarget.chapterCount} 章。
            </p>
            <p>v0.1 没有回收站，删除后不可恢复。</p>
          </>
        ) : null}
      </ConfirmDialog>
    </div>
  )
}
