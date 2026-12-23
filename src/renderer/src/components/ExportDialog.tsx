import { useEffect, useRef, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { CheckCircle2, FolderOpen, TriangleAlert, X } from 'lucide-react'
import type { ExportFormat, TitleFormat, WorkTree } from '@shared/types'
import { formatNumber } from '../lib/format'

interface ExportDialogProps {
  open: boolean
  workId: string | null
  onClose: () => void
}

function IndeterminateCheckbox({
  checked,
  indeterminate,
  disabled,
  ariaLabel,
  onChange,
}: {
  checked: boolean
  indeterminate: boolean
  disabled?: boolean
  ariaLabel: string
  onChange: (checked: boolean) => void
}) {
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (ref.current !== null) ref.current.indeterminate = indeterminate
  }, [indeterminate])

  return (
    <input
      ref={ref}
      type="checkbox"
      className="checkbox-input"
      checked={checked}
      disabled={disabled}
      aria-label={ariaLabel}
      onChange={(event) => onChange(event.target.checked)}
    />
  )
}

function exportErrorMessage(message: string): string {
  return message.startsWith('导出失败') ? message : `导出失败：${message}`
}

const EXPORT_FORMATS: { value: ExportFormat; label: string; hint: string }[] = [
  { value: 'txt', label: 'TXT', hint: '纯文本' },
  { value: 'markdown', label: 'Markdown', hint: '带标题的文本' },
  { value: 'docx', label: 'DOCX', hint: 'Word 文档' },
  { value: 'epub', label: 'EPUB', hint: '电子书' },
]

export function ExportDialog({ open, workId, onClose }: ExportDialogProps) {
  const [tree, setTree] = useState<WorkTree | null>(null)
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [format, setFormat] = useState<ExportFormat>('txt')
  const [includeVolumeTitles, setIncludeVolumeTitles] = useState(true)
  const [titleFormat, setTitleFormat] = useState<TitleFormat>('original')
  const [includeWorkInfo, setIncludeWorkInfo] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [exportedPath, setExportedPath] = useState<string | null>(null)
  const [revealError, setRevealError] = useState<string | null>(null)
  const [reloadToken, setReloadToken] = useState(0)

  useEffect(() => {
    if (!open || workId === null) return
    let cancelled = false

    setTree(null)
    setLoadError(null)
    setError(null)
    setBusy(false)
    setExportedPath(null)
    setRevealError(null)
    setIncludeVolumeTitles(true)
    setTitleFormat('original')
    setFormat('txt')
    setIncludeWorkInfo(false)
    setSelectedIds(new Set())
    setLoading(true)

    void window.stardraft.workspace
      .get(workId)
      .then((result) => {
        if (cancelled) return
        if (!result.ok) {
          setLoadError(result.error.message)
          return
        }
        const loaded = result.data
        const all = new Set(
          loaded.volumes.flatMap((volume) => volume.chapters.map((chapter) => chapter.id)),
        )
        setTree(loaded)
        setSelectedIds(all)
      })
      .catch(() => {
        if (!cancelled) setLoadError('暂时无法读取作品目录，请重试。')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [open, workId, reloadToken])

  const chapters = tree?.volumes.flatMap((volume) => volume.chapters) ?? []
  const selectedChapters = chapters.filter((chapter) => selectedIds.has(chapter.id))
  const selectedWords = selectedChapters.reduce((total, chapter) => total + chapter.wordCount, 0)
  const selectedVolumeCount =
    tree?.volumes.filter((volume) => volume.chapters.some((chapter) => selectedIds.has(chapter.id))).length ?? 0

  function toggleChapter(chapterId: string, checked: boolean): void {
    setSelectedIds((previous) => {
      const next = new Set(previous)
      if (checked) next.add(chapterId)
      else next.delete(chapterId)
      return next
    })
    setError(null)
  }

  function toggleVolume(chapterIds: string[], checked: boolean): void {
    setSelectedIds((previous) => {
      const next = new Set(previous)
      for (const id of chapterIds) {
        if (checked) next.add(id)
        else next.delete(id)
      }
      return next
    })
    setError(null)
  }

  function selectAll(): void {
    setSelectedIds(new Set(chapters.map((chapter) => chapter.id)))
    setError(null)
  }

  function clearAll(): void {
    setSelectedIds(new Set())
    setError(null)
  }

  async function handleExport(): Promise<void> {
    if (busy || workId === null || selectedChapters.length === 0) return
    setBusy(true)
    setError(null)
    setRevealError(null)
    try {
      const selectedInTreeOrder = chapters
        .filter((chapter) => selectedIds.has(chapter.id))
        .map((chapter) => chapter.id)
      const result = await window.stardraft.exports.run({
        workId,
        format,
        selectedChapterIds: selectedInTreeOrder,
        includeVolumeTitles,
        titleFormat,
        includeWorkInfo,
      })
      if (!result.ok) {
        setError(exportErrorMessage(result.error.message))
        return
      }
      if (!result.data.canceled) {
        setExportedPath(result.data.path)
      }
    } catch {
      setError('导出失败：无法与主进程通信，请重试。')
    } finally {
      setBusy(false)
    }
  }

  async function revealExport(): Promise<void> {
    setRevealError(null)
    try {
      const result = await window.stardraft.exports.revealLast()
      if (!result.ok) setRevealError(result.error.message)
    } catch {
      setRevealError('无法打开所在文件夹，请手动到文件位置查看。')
    }
  }

  const canClose = !busy
  const success = exportedPath !== null

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && canClose) onClose()
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content
          className="dialog-content export-dialog"
          onInteractOutside={(event) => event.preventDefault()}
        >
          <div className="dialog-header">
            <Dialog.Title className="dialog-title">导出</Dialog.Title>
            <button
              type="button"
              className="icon-button"
              aria-label="关闭导出对话框"
              disabled={!canClose}
              onClick={() => {
                if (canClose) onClose()
              }}
            >
              <X size={18} strokeWidth={1.5} />
            </button>
          </div>
          <Dialog.Description className="sr-only">
            选择导出格式与要导出的卷、章节。
          </Dialog.Description>

          {success ? (
            <div className="export-success">
              <div className="export-success-icon">
                <CheckCircle2 size={32} strokeWidth={1.5} />
              </div>
              <h3>导出完成</h3>
              <code className="export-success-path">{exportedPath}</code>
              {revealError !== null ? (
                <p className="field-error" role="alert">
                  {revealError}
                </p>
              ) : null}
              <div className="dialog-actions-centered">
                <button type="button" className="btn btn-secondary" onClick={() => void revealExport()}>
                  <FolderOpen size={16} strokeWidth={1.5} />
                  打开所在文件夹
                </button>
                <button type="button" className="btn btn-primary" onClick={onClose}>
                  完成
                </button>
              </div>
            </div>
          ) : loading ? (
            <div className="dialog-loading" role="status">
              正在读取目录…
            </div>
          ) : loadError !== null ? (
            <div className="dialog-load-error" role="alert">
              <TriangleAlert size={18} strokeWidth={1.5} />
              <p>{loadError}</p>
              <div className="dialog-actions">
                <button type="button" className="btn btn-secondary" onClick={onClose}>
                  取消
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => setReloadToken((token) => token + 1)}
                >
                  重试
                </button>
              </div>
            </div>
          ) : tree === null ? null : (
            <>
              <p className="export-lead">选择导出格式与要导出的卷、章节。</p>

              {error !== null ? (
                <div className="inline-error export-inline-error" role="alert">
                  {error}
                </div>
              ) : null}

              {chapters.length === 0 ? (
                <div className="export-empty">
                  <p>这部作品还没有章节，暂无可导出的内容。</p>
                  <div className="dialog-actions">
                    <button type="button" className="btn btn-secondary" onClick={onClose}>
                      关闭
                    </button>
                  </div>
                </div>
              ) : (
                <div className="export-form">
                  <section aria-label="导出格式">
                    <h3 className="export-section-title">导出格式</h3>
                    <div className="export-format-options" role="radiogroup" aria-label="格式">
                      {EXPORT_FORMATS.map((item) => (
                        <label key={item.value} className="export-format-option">
                          <input
                            type="radio"
                            name="export-format"
                            value={item.value}
                            checked={format === item.value}
                            disabled={busy}
                            onChange={() => setFormat(item.value)}
                          />
                          <span>
                            {item.label}
                            <small>{item.hint}</small>
                          </span>
                        </label>
                      ))}
                    </div>
                  </section>
                  <section>
                    <div className="export-section-header">
                      <h3 className="export-section-title">导出范围</h3>
                      <div className="export-select-actions">
                        <button type="button" className="btn btn-link" onClick={selectAll} disabled={busy}>
                          全选
                        </button>
                        <button type="button" className="btn btn-link" onClick={clearAll} disabled={busy}>
                          清空
                        </button>
                      </div>
                    </div>
                    <div className="export-scope-list">
                      {tree.volumes.map((volume) => {
                        const ids = volume.chapters.map((chapter) => chapter.id)
                        const selectedCount = ids.filter((id) => selectedIds.has(id)).length
                        const allSelected = ids.length > 0 && selectedCount === ids.length
                        const someSelected = selectedCount > 0 && selectedCount < ids.length
                        return (
                          <div key={volume.id} className="export-volume">
                            <div className="export-row export-volume-row">
                              <IndeterminateCheckbox
                                checked={allSelected}
                                indeterminate={someSelected}
                                disabled={busy || ids.length === 0}
                                ariaLabel={`选择卷：${volume.title}`}
                                onChange={(checked) => toggleVolume(ids, checked)}
                              />
                              <span className="export-volume-title">{volume.title}</span>
                              <span className="export-row-words">{formatNumber(volume.wordCount)} 字</span>
                            </div>
                            {volume.chapters.map((chapter) => (
                              <div key={chapter.id} className="export-row export-chapter-row">
                                <input
                                  type="checkbox"
                                  className="checkbox-input"
                                  checked={selectedIds.has(chapter.id)}
                                  disabled={busy}
                                  aria-label={`选择章节：${chapter.title}`}
                                  onChange={(event) => toggleChapter(chapter.id, event.target.checked)}
                                />
                                <span className="export-chapter-title">{chapter.title}</span>
                                <span className="export-row-words">{formatNumber(chapter.wordCount)} 字</span>
                              </div>
                            ))}
                          </div>
                        )
                      })}
                    </div>
                    <p className="export-summary">
                      {selectedChapters.length === 0
                        ? '至少选择一章'
                        : `已选 ${selectedVolumeCount} 卷 · ${selectedChapters.length} 章 · 约 ${formatNumber(selectedWords)} 字`}
                    </p>
                  </section>

                  <section className="export-options">
                    <label className="export-checkbox-row">
                      <input
                        type="checkbox"
                        className="checkbox-input"
                        checked={includeVolumeTitles}
                        disabled={busy}
                        onChange={(event) => setIncludeVolumeTitles(event.target.checked)}
                      />
                      <span>
                        包含卷标题
                        <small>在每个卷的章节前输出卷标题</small>
                      </span>
                    </label>
                    <label className="export-checkbox-row">
                      <input
                        type="checkbox"
                        className="checkbox-input"
                        checked={includeWorkInfo}
                        disabled={busy}
                        onChange={(event) => setIncludeWorkInfo(event.target.checked)}
                      />
                      <span>
                        包含作品信息
                        <small>在正文前加入书名、类型与简介；DOCX/EPUB 始终写入书名等文档元数据</small>
                      </span>
                    </label>

                    <fieldset className="export-radio-group" disabled={busy}>
                      <legend className="export-section-title">章节标题格式</legend>
                      <label className="export-radio-row">
                        <input
                          type="radio"
                          name="export-title-format"
                          value="original"
                          checked={titleFormat === 'original'}
                          onChange={() => setTitleFormat('original')}
                        />
                        <span>原标题</span>
                      </label>
                      <label className="export-radio-row">
                        <input
                          type="radio"
                          name="export-title-format"
                          value="numbered"
                          checked={titleFormat === 'numbered'}
                          onChange={() => setTitleFormat('numbered')}
                        />
                        <span>第N章 原标题</span>
                      </label>
                      <p className="field-help">
                        示例：第1章 雪落。N 按导出顺序从 1 开始连续编号，跨卷不重置。
                      </p>
                    </fieldset>
                  </section>

                  <div className="dialog-actions">
                    <button type="button" className="btn btn-secondary" disabled={busy} onClick={onClose}>
                      取消
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={busy || selectedChapters.length === 0}
                      onClick={() => void handleExport()}
                    >
                      {busy ? '正在导出…' : '导出…'}
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
