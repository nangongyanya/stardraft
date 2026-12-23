import { useEffect, useRef, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { CheckCircle2, FolderOpen, TriangleAlert, X } from 'lucide-react'
import type { ExportFormat, ExportProgress, TitleFormat, WorkTree } from '@shared/types'
import { buildChapterExportFileName } from '@core/export-file-names'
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
  const [mode, setMode] = useState<'single' | 'perChapter'>('single')
  const [seqWidth, setSeqWidth] = useState<4 | 2 | 0>(4)
  const [nameIncludeTitle, setNameIncludeTitle] = useState(true)
  const [volumeFolders, setVolumeFolders] = useState(false)
  const [conflictMode, setConflictMode] = useState<'addSuffix' | 'skip'>('addSuffix')
  const [progress, setProgress] = useState<ExportProgress | null>(null)
  const [filesResult, setFilesResult] = useState<{
    directory: string
    written: number
    failures: { fileName: string; reason: string }[]
  } | null>(null)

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
    setMode('single')
    setSeqWidth(4)
    setNameIncludeTitle(true)
    setVolumeFolders(false)
    setConflictMode('addSuffix')
    setProgress(null)
    setFilesResult(null)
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

  useEffect(() => {
    if (!open) return
    const unsubscribe = window.stardraft.exports.onProgress((next) => setProgress(next))
    return unsubscribe
  }, [open])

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
      if (mode === 'perChapter') {
        const result = await window.stardraft.exports.runFiles({
          workId,
          format,
          selectedChapterIds: selectedInTreeOrder,
          nameOptions: { seqWidth, includeTitle: nameIncludeTitle, volumeFolders },
          conflict: conflictMode,
          includeVolumeTitles,
          titleFormat,
          includeWorkInfo,
        })
        if (!result.ok) {
          setError(`${result.error.message}`)
          return
        }
        if (result.data.canceled) return
        setFilesResult({
          directory: result.data.directory,
          written: result.data.written.length,
          failures: result.data.failures,
        })
        return
      }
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
      setProgress(null)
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
  const extension =
    format === 'markdown' ? 'md' : format === 'docx' ? 'docx' : format === 'epub' ? 'epub' : 'txt'
  const exampleNames = chapters
    .filter((chapter) => selectedIds.has(chapter.id))
    .slice(0, 3)
    .map((chapter, index) =>
      buildChapterExportFileName(index + 1, chapter.title, extension, {
        seqWidth,
        includeTitle: nameIncludeTitle,
      }),
    )
  const examplePrefix = volumeFolders ? `${tree?.volumes[0]?.title ?? '第一卷'}\\` : ''
  const canExport = selectedChapters.length > 0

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

          {filesResult !== null && filesResult.written === 0 && filesResult.failures.length > 0 ? (
            <div className="export-success export-failure">
              <div className="export-success-icon export-failure-icon">
                <TriangleAlert size={32} strokeWidth={1.5} />
              </div>
              <h3>导出失败</h3>
              <code className="export-success-path">{filesResult.directory}</code>
              <p className="export-summary">
                {filesResult.failures.length} 个文件都没有写出来。常见原因：目标文件夹没有写入权限、磁盘空间不足，或同名文件被其他程序占用。
              </p>
              <div className="export-failure-list">
                <h4>未能写入的文件</h4>
                {filesResult.failures.slice(0, 20).map((failure) => (
                  <p key={failure.fileName}>
                    <code>{failure.fileName}</code> — {failure.reason}
                  </p>
                ))}
                {filesResult.failures.length > 20 ? (
                  <p>其余 {filesResult.failures.length - 20} 条未列出。</p>
                ) : null}
              </div>
              <div className="dialog-actions-centered">
                <button type="button" className="btn btn-secondary" onClick={onClose}>
                  关闭
                </button>
              </div>
            </div>
          ) : filesResult !== null ? (
            <div className="export-success">
              <div className="export-success-icon">
                <CheckCircle2 size={32} strokeWidth={1.5} />
              </div>
              <h3>导出完成</h3>
              <code className="export-success-path">{filesResult.directory}</code>
              <p className="export-summary">
                成功 {filesResult.written} 个 · 失败 {filesResult.failures.length} 个
              </p>
              {filesResult.failures.length > 0 ? (
                <div className="export-failure-list">
                  <h4>未能写入的文件</h4>
                  {filesResult.failures.slice(0, 20).map((failure) => (
                    <p key={failure.fileName}>
                      <code>{failure.fileName}</code> — {failure.reason}
                    </p>
                  ))}
                  {filesResult.failures.length > 20 ? (
                    <p>其余 {filesResult.failures.length - 20} 条见目标文件夹。</p>
                  ) : null}
                </div>
              ) : null}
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
                <button type="button" className="btn btn-secondary" onClick={onClose}>
                  完成
                </button>
              </div>
            </div>
          ) : success ? (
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
                <button type="button" className="btn btn-secondary" onClick={onClose}>
                  完成
                </button>
              </div>
            </div>
          ) : busy && progress !== null ? (
            <div className="export-progress" role="status" aria-live="polite">
              <p>
                正在导出 {progress.done} / {progress.total}
              </p>
              <div className="progress-track">
                <span
                  style={{
                    width: `${progress.total === 0 ? 0 : Math.round((progress.done / progress.total) * 100)}%`,
                  }}
                />
              </div>
              <p className="export-progress-title">{progress.currentTitle}</p>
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

                  <section aria-label="导出方式">
                    <h3 className="export-section-title">导出方式</h3>
                    <fieldset className="export-radio-group export-mode-group" disabled={busy}>
                      <label className="export-radio-row">
                        <input
                          type="radio"
                          name="export-mode"
                          value="single"
                          checked={mode === 'single'}
                          onChange={() => setMode('single')}
                        />
                        <span>
                          单个文件
                          <small>把所选章节合成一个文件（现有行为）</small>
                        </span>
                      </label>
                      <label className="export-radio-row">
                        <input
                          type="radio"
                          name="export-mode"
                          value="perChapter"
                          checked={mode === 'perChapter'}
                          onChange={() => setMode('perChapter')}
                        />
                        <span>
                          每章一个文件
                          <small>每章写成独立文件，保存到指定文件夹</small>
                        </span>
                      </label>
                    </fieldset>

                    {mode === 'perChapter' ? (
                      <div className="export-files-options">
                        <label className="export-checkbox-row">
                          <input
                            type="checkbox"
                            className="checkbox-input"
                            checked={seqWidth !== 0}
                            disabled={busy}
                            onChange={(event) => setSeqWidth(event.target.checked ? 4 : 0)}
                          />
                          <span>
                            序号
                            <small>按本次导出顺序连号</small>
                          </span>
                        </label>
                        {seqWidth !== 0 ? (
                          <label className="export-checkbox-row">
                            <input
                              type="checkbox"
                              className="checkbox-input"
                              checked={seqWidth === 2}
                              disabled={busy}
                              onChange={(event) => setSeqWidth(event.target.checked ? 2 : 4)}
                            />
                            <span>
                              序号用 2 位
                              <small>默认 4 位；2 位适合不足百章的作品</small>
                            </span>
                          </label>
                        ) : null}
                        <label className="export-checkbox-row">
                          <input
                            type="checkbox"
                            className="checkbox-input"
                            checked={nameIncludeTitle}
                            disabled={busy}
                            onChange={(event) => setNameIncludeTitle(event.target.checked)}
                          />
                          <span>
                            章节标题
                            <small>文件名里带章节标题</small>
                          </span>
                        </label>
                        <label className="export-checkbox-row">
                          <input
                            type="checkbox"
                            className="checkbox-input"
                            checked={volumeFolders}
                            disabled={busy}
                            onChange={(event) => setVolumeFolders(event.target.checked)}
                          />
                          <span>
                            按卷建子文件夹
                            <small>每个卷一个子文件夹</small>
                          </span>
                        </label>
                        <fieldset className="export-radio-group" disabled={busy}>
                          <legend className="export-section-title">重名处理</legend>
                          <label className="export-radio-row">
                            <input
                              type="radio"
                              name="export-conflict"
                              value="addSuffix"
                              checked={conflictMode === 'addSuffix'}
                              onChange={() => setConflictMode('addSuffix')}
                            />
                            <span>自动加序号</span>
                          </label>
                          <label className="export-radio-row">
                            <input
                              type="radio"
                              name="export-conflict"
                              value="skip"
                              checked={conflictMode === 'skip'}
                              onChange={() => setConflictMode('skip')}
                            />
                            <span>跳过同名文件</span>
                          </label>
                        </fieldset>
                        <p className="field-help">
                          示例：
                          {exampleNames.map((name) => `${examplePrefix}${name}`).join(' / ')}
                        </p>
                        <p className="field-help">非法字符（\ / : * ? " &lt; &gt; |）会被替换为短横线</p>
                        {format === 'epub' ? (
                          <p className="field-help">
                            EPUB 会为每章生成一个独立电子书文件（每本只含该章）。
                          </p>
                        ) : null}
                      </div>
                    ) : null}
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

                  {/* 操作行与提示固定在底部：报错时视线就在「导出」按钮旁，不用回顶部找，也不用再往下滚。 */}
                  <div className="export-footer">
                    {error !== null ? (
                      <div className="inline-error export-inline-error" role="alert" aria-live="assertive">
                        {error}
                      </div>
                    ) : null}
                    <div className="dialog-actions">
                      <button type="button" className="btn btn-secondary" disabled={busy} onClick={onClose}>
                        取消
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={busy || !canExport}
                        onClick={() => void handleExport()}
                      >
                        {busy ? '正在导出' : '导出'}
                      </button>
                    </div>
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
