import { useEffect, useMemo, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { ArrowDown, ArrowUp, ChevronDown, FileText, Lightbulb, Upload, X } from 'lucide-react'
import type {
  ImportCandidateSummary,
  ImportCommitResult,
  ImportFilePreview,
  ImportHeadingPattern,
  ImportPreviewEditRequest,
  ImportPreviewEditOp,
  ImportSplitRules,
} from '@shared/types'
import { formatNumber } from '../lib/format'
import { ConfirmDialog } from './ConfirmDialog'

interface VolumeOption {
  id: string
  title: string
}

interface ImportChaptersDialogProps {
  open: boolean
  volumes: VolumeOption[]
  defaultVolumeId: string | null
  onClose: () => void
  onImported: (result: ImportCommitResult) => void | Promise<void>
}

type Stage = 'rules' | 'preview' | 'confirm'

const NO_RULES: ImportSplitRules = { heading: null, separator: null }
const PROBE_RULES: ImportSplitRules = { heading: { pattern: 'di-nzhang', custom: '' }, separator: null }

const HEADING_OPTIONS: { value: ImportHeadingPattern; label: string }[] = [
  { value: 'di-nzhang', label: '第N章（中文数字）' },
  { value: 'chapter-n', label: 'Chapter N' },
  { value: 'markdown-h2', label: '## 标题' },
  { value: 'bracket', label: '【标题】' },
]

const SEPARATOR_PRESETS = ['***', '---']

function roughCount(text: string): number {
  return text.replace(/\s+/g, '').length
}

function flagLabel(flag: ImportCandidateSummary['flags'][number]): string {
  switch (flag) {
    case 'no_title':
      return '无标题'
    case 'title_too_long':
      return '标题过长'
    case 'duplicate':
      return '疑似重复'
    case 'exists':
      return '同名已存在'
  }
}

function flagTone(flag: ImportCandidateSummary['flags'][number]): 'muted' | 'warn' | 'danger' {
  if (flag === 'exists') return 'danger'
  if (flag === 'no_title') return 'muted'
  return 'warn'
}

export function ImportChaptersDialog({
  open,
  volumes,
  defaultVolumeId,
  onClose,
  onImported,
}: ImportChaptersDialogProps) {
  const [stage, setStage] = useState<Stage>('rules')
  const [batchId, setBatchId] = useState<string | null>(null)
  const [paths, setPaths] = useState<string[]>([])
  const [files, setFiles] = useState<ImportFilePreview[]>([])
  const [targetVolumeId, setTargetVolumeId] = useState('')
  const [picking, setPicking] = useState(false)
  const [trialing, setTrialing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [headingEnabled, setHeadingEnabled] = useState(false)
  const [headingPattern, setHeadingPattern] = useState<ImportHeadingPattern>('di-nzhang')
  const [customEnabled, setCustomEnabled] = useState(false)
  const [customPattern, setCustomPattern] = useState('')
  const [separatorEnabled, setSeparatorEnabled] = useState(false)
  const [separatorText, setSeparatorText] = useState('***')
  const [suggestion, setSuggestion] = useState<{ count: number; firstTitle: string } | null>(null)

  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [ignoredOpen, setIgnoredOpen] = useState(false)
  const [splitFor, setSplitFor] = useState<string | null>(null)
  const [splitIndex, setSplitIndex] = useState(1)
  const [editing, setEditing] = useState<{ id: string; value: string } | null>(null)
  const [conflict, setConflict] = useState<'append' | 'skip'>('append')
  const [resetOpen, setResetOpen] = useState(false)

  useEffect(() => {
    if (!open) return
    setStage('rules')
    setBatchId(null)
    setPaths([])
    setFiles([])
    setTargetVolumeId(defaultVolumeId ?? volumes[0]?.id ?? '')
    setPicking(false)
    setTrialing(false)
    setBusy(false)
    setError(null)
    setHeadingEnabled(false)
    setHeadingPattern('di-nzhang')
    setCustomEnabled(false)
    setCustomPattern('')
    setSeparatorEnabled(false)
    setSeparatorText('***')
    setSuggestion(null)
    setSelected(new Set())
    setIgnoredOpen(false)
    setSplitFor(null)
    setEditing(null)
    setConflict('append')
    // Volumes are stable for the lifetime of one open workspace dialog.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, defaultVolumeId])

  const rules = useMemo<ImportSplitRules>(() => {
    const separator = separatorEnabled
      ? {
          tokens: separatorText
            .split(/[,，;；\s]+/)
            .map((token) => token.trim())
            .filter((token) => token.length > 0),
        }
      : null
    if (customEnabled && customPattern.trim().length > 0) {
      return { heading: { pattern: 'custom', custom: customPattern.trim() }, separator }
    }
    if (headingEnabled) {
      return { heading: { pattern: headingPattern, custom: '' }, separator }
    }
    return { heading: null, separator }
  }, [customEnabled, customPattern, headingEnabled, headingPattern, separatorEnabled, separatorText])

  const hasRules = rules.heading !== null || rules.separator !== null

  const rows = useMemo(
    () =>
      files.flatMap((file) => file.candidates.map((candidate) => ({ file, candidate }))),
    [files],
  )
  const importable = rows.filter((row) => !row.candidate.ignored)
  const totalWords = importable.reduce((sum, row) => sum + row.candidate.wordCount, 0)
  const ignoredEntries = files.flatMap((file) =>
    file.ignored.map((entry) => ({ file, entry })),
  )
  const ignoredWords = ignoredEntries.reduce((sum, item) => sum + roughCount(item.entry.text), 0)
  const conflictCount = importable.filter((row) => row.candidate.flags.includes('exists')).length
  const targetVolume = volumes.find((volume) => volume.id === targetVolumeId)

  async function cancelBatch(id: string | null): Promise<void> {
    if (id === null) return
    await window.stardraft.imports.cancel(id).catch(() => null)
  }

  async function runPreview(
    pathList: string[],
    nextRules: ImportSplitRules,
  ): Promise<{ batchId: string; files: ImportFilePreview[] } | null> {
    const result = await window.stardraft.imports.preview({
      paths: pathList,
      rules: nextRules,
      volumeId: targetVolumeId === '' ? null : targetVolumeId,
    })
    if (!result.ok) {
      setError(result.error.message)
      return null
    }
    return result.data
  }

  async function pickFiles(): Promise<void> {
    if (picking || busy) return
    setPicking(true)
    setError(null)
    try {
      await cancelBatch(batchId)
      setBatchId(null)
      const picked = await window.stardraft.imports.pickFiles()
      if (!picked.ok) {
        setError(picked.error.message)
        return
      }
      if (picked.data.canceled) return
      setPaths(picked.data.paths)
      setSelected(new Set())
      setSplitFor(null)
      setStage('rules')
      const base = await runPreview(picked.data.paths, NO_RULES)
      if (base === null) return
      setBatchId(base.batchId)
      setFiles(base.files)
      const probe = await window.stardraft.imports
        .preview({
          paths: picked.data.paths,
          rules: PROBE_RULES,
          volumeId: targetVolumeId === '' ? null : targetVolumeId,
        })
        .catch(() => null)
      if (probe !== null && probe.ok) {
        const ids = probe.data.files.flatMap((file) => file.candidates)
        const first = ids[0]
        if (ids.length >= 2 && first !== undefined) {
          setSuggestion({ count: ids.length, firstTitle: first.title })
        }
        await cancelBatch(probe.data.batchId)
      }
    } catch {
      setError('无法选择或读取文件，请重试。')
    } finally {
      setPicking(false)
    }
  }

  function moveFile(index: number, direction: -1 | 1): void {
    setFiles((previous) => {
      const target = index + direction
      if (target < 0 || target >= previous.length) return previous
      const next = [...previous]
      const current = next[index]
      const other = next[target]
      if (current === undefined || other === undefined) return previous
      next[index] = other
      next[target] = current
      return next
    })
  }

  function removeFile(clientId: string): void {
    setFiles((previous) => previous.filter((file) => file.clientId !== clientId))
    setPaths((previous) => {
      const file = files.find((entry) => entry.clientId === clientId)
      return file === undefined ? previous : previous.filter((path) => path !== file.path)
    })
  }

  async function closeDialog(): Promise<void> {
    if (busy) return
    await cancelBatch(batchId)
    onClose()
  }

  async function applyEdit(
    op: ImportPreviewEditOp,
    candidateIds: string[],
    extra: Partial<ImportPreviewEditRequest> = {},
  ): Promise<void> {
    if (batchId === null) return
    const result = await window.stardraft.imports.previewEdit({
      batchId,
      op,
      candidateIds,
      ...extra,
    })
    if (!result.ok) {
      setError(result.error.message)
      return
    }
    setError(null)
    setFiles(result.data.files)
    setSelected(new Set())
    setSplitFor(null)
  }

  async function goPreview(): Promise<void> {
    if (picking || trialing || busy) return
    setTrialing(true)
    setError(null)
    try {
      const next = await runPreview(paths, rules)
      if (next === null) return
      await cancelBatch(batchId)
      setBatchId(next.batchId)
      setFiles(next.files)
      setSelected(new Set())
      setEditing(null)
      setStage('preview')
    } catch {
      setError('拆章失败，请重试。')
    } finally {
      setTrialing(false)
    }
  }

  async function applyHeadingSplit(): Promise<void> {
    setHeadingEnabled(true)
    setCustomEnabled(false)
    setHeadingPattern('di-nzhang')
    if (trialing || busy) return
    setTrialing(true)
    setError(null)
    try {
      const nextRules: ImportSplitRules = { heading: { pattern: 'di-nzhang', custom: '' }, separator: null }
      const next = await window.stardraft.imports.preview({
        paths,
        rules: nextRules,
        volumeId: targetVolumeId === '' ? null : targetVolumeId,
      })
      if (!next.ok) {
        setError(next.error.message)
        return
      }
      await cancelBatch(batchId)
      setBatchId(next.data.batchId)
      setFiles(next.data.files)
      setSelected(new Set())
      setStage('preview')
    } catch {
      setError('拆章失败，请重试。')
    } finally {
      setTrialing(false)
    }
  }

  async function commit(): Promise<void> {
    if (batchId === null || busy || targetVolumeId === '') return
    if (importable.length === 0) return
    setBusy(true)
    setError(null)
    try {
      const result = await window.stardraft.imports.commit({
        batchId,
        volumeId: targetVolumeId,
        items: importable.map((row) => ({
          candidateId: row.candidate.candidateId,
          title: row.candidate.title,
        })),
        conflict,
      })
      if (!result.ok) {
        setError(result.error.message)
        return
      }
      setBatchId(null)
      await onImported(result.data)
      onClose()
    } catch {
      setError('导入失败，请重试。')
    } finally {
      setBusy(false)
    }
  }

  function toggleSelected(candidateId: string): void {
    setSelected((previous) => {
      const next = new Set(previous)
      if (next.has(candidateId)) next.delete(candidateId)
      else next.add(candidateId)
      return next
    })
  }

  function mergePrevious(candidateId: string): void {
    const ordered = importable.map((row) => row.candidate.candidateId)
    const index = ordered.indexOf(candidateId)
    const previous = index > 0 ? ordered[index - 1] : undefined
    if (previous === undefined) return
    void applyEdit('merge', [previous, candidateId])
  }

  async function commitTitle(value: string): Promise<void> {
    if (editing === null) return
    const target = editing
    setEditing(null)
    await applyEdit('rename', [target.id], { title: value })
  }

  const invalidFiles = files.filter((file) => file.error !== undefined)
  const canImport =
    batchId !== null && targetVolumeId !== '' && importable.length > 0 && invalidFiles.length === 0
  const firstFile = files[0]
  const stageIndex = stage === 'rules' ? 0 : stage === 'preview' ? 1 : 2

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !busy) void closeDialog()
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content
          className="dialog-content import-dialog"
          onInteractOutside={(event) => event.preventDefault()}
        >
          <div className="dialog-header">
            <Dialog.Title className="dialog-title">导入章节</Dialog.Title>
            <button
              type="button"
              className="icon-button"
              aria-label="关闭导入对话框"
              disabled={busy}
              onClick={() => void closeDialog()}
            >
              <X size={18} strokeWidth={1.5} />
            </button>
          </div>
          <Dialog.Description className="dialog-description">
            选择 .txt / .md 文件，可一次导入多个文件；整本稿可按规则拆成多章，先在预览里校正再写入。
          </Dialog.Description>

          <ol className="import-steps" aria-label="导入进度">
            {['规则', '预览', '确认'].map((label, index) => (
              <li
                key={label}
                className={`import-step${index === stageIndex ? ' is-current' : ''}${
                  index < stageIndex ? ' is-done' : ''
                }`}
              >
                <span>{index + 1}</span>
                {label}
              </li>
            ))}
          </ol>

          {error !== null ? (
            <div className="inline-error" role="alert">
              {error}
            </div>
          ) : null}

          {stage === 'rules' ? (
            <>
              <div className="import-toolbar">
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={picking || busy}
                  onClick={() => void pickFiles()}
                >
                  <Upload size={15} strokeWidth={1.5} />
                  {picking ? '正在读取…' : '选择文件…'}
                </button>
                <span className="import-count">
                  已选 {files.length} 个文件
                  {totalWords > 0 ? ` · ${formatNumber(totalWords)} 字` : ''}
                </span>
                <label className="import-target">
                  <span>目标卷</span>
                  <select
                    aria-label="目标卷"
                    value={targetVolumeId}
                    disabled={busy}
                    onChange={(event) => setTargetVolumeId(event.target.value)}
                  >
                    {volumes.map((volume) => (
                      <option key={volume.id} value={volume.id}>
                        {volume.title}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {suggestion !== null ? (
                <div className="import-suggestion" role="status">
                  <Lightbulb size={15} strokeWidth={1.5} />
                  <span>
                    这个文件里识别到 {suggestion.count} 个疑似章节（如「{suggestion.firstTitle}」），是否按标题拆分？
                  </span>
                  <button
                    type="button"
                    className="btn btn-secondary btn-small"
                    disabled={trialing || busy}
                    onClick={() => void applyHeadingSplit()}
                  >
                    按标题拆分
                  </button>
                </div>
              ) : null}

              <div className="import-rules">
                <div className="import-rules-head">拆章规则</div>
                <label className="import-rule-row">
                  <input
                    type="checkbox"
                    checked={headingEnabled}
                    disabled={busy || customEnabled}
                    onChange={(event) => setHeadingEnabled(event.target.checked)}
                  />
                  <span>按标题识别</span>
                  <select
                    aria-label="标题识别方式"
                    value={headingPattern}
                    disabled={!headingEnabled || customEnabled || busy}
                    onChange={(event) => setHeadingPattern(event.target.value as ImportHeadingPattern)}
                  >
                    {HEADING_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="import-rule-row">
                  <input
                    type="checkbox"
                    checked={separatorEnabled}
                    disabled={busy}
                    onChange={(event) => setSeparatorEnabled(event.target.checked)}
                  />
                  <span>按分隔符</span>
                  <input
                    type="text"
                    className="import-rule-input"
                    aria-label="分隔符"
                    value={separatorText}
                    disabled={!separatorEnabled || busy}
                    onChange={(event) => setSeparatorText(event.target.value)}
                  />
                  {SEPARATOR_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      className="btn btn-ghost btn-small"
                      disabled={busy}
                      onClick={() => {
                        setSeparatorEnabled(true)
                        setSeparatorText(preset)
                      }}
                    >
                      {preset}
                    </button>
                  ))}
                </label>
                <label className="import-rule-row">
                  <input
                    type="checkbox"
                    checked={customEnabled}
                    disabled={busy}
                    onChange={(event) => {
                      setCustomEnabled(event.target.checked)
                      if (event.target.checked) setHeadingEnabled(false)
                    }}
                  />
                  <span>自定义正则</span>
                  <input
                    type="text"
                    className="import-rule-input"
                    aria-label="自定义正则"
                    placeholder="^### (.+)$"
                    value={customPattern}
                    disabled={!customEnabled || busy}
                    onChange={(event) => setCustomPattern(event.target.value)}
                  />
                </label>
                <p className="import-rules-hint">
                  两类规则可同时启用；都不启用时按「一个文件 = 一章」导入。
                </p>
              </div>

              <div className="import-preview">
                {files.length === 0 ? (
                  <div className="import-empty">
                    <Upload size={30} strokeWidth={1.25} />
                    <strong>还没有选择文件</strong>
                    <p>选择 .txt 或 .md 文件后，这里会显示标题、字数和目标卷。</p>
                  </div>
                ) : (
                  files.map((file, index) => (
                    <div
                      key={file.clientId}
                      className={`import-file-row${file.error !== undefined ? ' has-error' : ''}`}
                    >
                      <div className="import-order">
                        <span>{index + 1}</span>
                        <button
                          type="button"
                          className="icon-button"
                          aria-label={`上移 ${file.fileName}`}
                          disabled={index === 0 || busy}
                          onClick={() => moveFile(index, -1)}
                        >
                          <ArrowUp size={14} strokeWidth={1.5} />
                        </button>
                        <button
                          type="button"
                          className="icon-button"
                          aria-label={`下移 ${file.fileName}`}
                          disabled={index === files.length - 1 || busy}
                          onClick={() => moveFile(index, 1)}
                        >
                          <ArrowDown size={14} strokeWidth={1.5} />
                        </button>
                      </div>
                      <FileText size={18} strokeWidth={1.5} />
                      <div className="import-file-main">
                        <strong title={file.path}>{file.fileName}</strong>
                        <small>
                          章节标题：
                          {file.candidates.length === 1
                            ? file.candidates[0]?.title.trim() ||
                              file.fileName.replace(/\.[^.]+$/, '')
                            : `${file.candidates.length} 章`}
                        </small>
                        {file.error !== undefined ? (
                          <small className="import-file-error">{file.error.message}</small>
                        ) : null}
                      </div>
                      <span className="import-file-words">
                        {file.error === undefined
                          ? `${formatNumber(file.candidates.reduce((sum, item) => sum + item.wordCount, 0))} 字`
                          : '—'}
                      </span>
                      <button
                        type="button"
                        className="icon-button"
                        aria-label={`移除 ${file.fileName}`}
                        disabled={busy}
                        onClick={() => removeFile(file.clientId)}
                      >
                        <X size={15} strokeWidth={1.5} />
                      </button>
                    </div>
                  ))
                )}
              </div>

              {files.length > 0 ? (
                <p className="import-summary">
                  {invalidFiles.length > 0
                    ? '先移除有问题的文件。'
                    : hasRules
                      ? '下一步会按当前规则先试跑一次，确认章节切分后再写入。'
                      : `将新增 ${importable.length} 章 · 约 ${formatNumber(totalWords)} 字到《${targetVolume?.title ?? '未选择'}》`}
                </p>
              ) : null}

              <div className="dialog-actions">
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={busy}
                  onClick={() => void closeDialog()}
                >
                  取消
                </button>
                {hasRules ? (
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={!canImport || busy || trialing}
                    onClick={() => void goPreview()}
                  >
                    {trialing ? '正在拆章…' : '下一步：预览'}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={!canImport || busy}
                    onClick={() => void commit()}
                    title={canImport ? undefined : '先选择文件'}
                  >
                    {busy ? '正在导入…' : `导入 ${importable.length} 章`}
                  </button>
                )}
              </div>
            </>
          ) : null}

          {stage === 'preview' ? (
            <>
              <div className="import-preview-toolbar">
                <button
                  type="button"
                  className="btn btn-link"
                  onClick={() => setSelected(new Set(importable.map((row) => row.candidate.candidateId)))}
                >
                  全选
                </button>
                <button type="button" className="btn btn-link" onClick={() => setSelected(new Set())}>
                  全不选
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-small"
                  disabled={trialing || selected.size < 2}
                  onClick={() => void applyEdit('merge', [...selected])}
                >
                  合并所选
                </button>
                <button
                  type="button"
                  className="btn btn-link"
                  disabled={trialing}
                  onClick={() => setResetOpen(true)}
                >
                  重置预览
                </button>
              </div>

              {trialing ? (
                <div className="dialog-loading">正在拆章…</div>
              ) : rows.length === 0 ? (
                <div className="import-empty">
                  <FileText size={30} strokeWidth={1.25} />
                  <strong>未识别到章节</strong>
                  <p>这份稿子里没有匹配当前规则的标题行。可以换一种规则再试，或整篇作为一章导入。</p>
                  <div className="import-empty-actions">
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => setStage('rules')}
                    >
                      改规则
                    </button>
                  </div>
                </div>
              ) : (
                <div className="preview-table" role="grid" aria-label="章节预览">
                  <div className="preview-row preview-head" role="row">
                    <span />
                    <span>序号</span>
                    <span>标题</span>
                    <span>首段</span>
                    <span className="preview-num">字数</span>
                    <span>标记</span>
                    <span>操作</span>
                  </div>
                  {rows.map((row, index) => {
                    const candidate = row.candidate
                    const isEditing = editing?.id === candidate.candidateId
                    return (
                      <div
                        key={candidate.candidateId}
                        className={`preview-row${candidate.ignored ? ' is-ignored' : ''}`}
                        role="row"
                      >
                        <input
                          type="checkbox"
                          aria-label={`选择第 ${index + 1} 章`}
                          checked={selected.has(candidate.candidateId)}
                          disabled={candidate.ignored}
                          onChange={() => toggleSelected(candidate.candidateId)}
                        />
                        <span className="preview-index">{index + 1}</span>
                        <span className="preview-title">
                          {isEditing ? (
                            <input
                              type="text"
                              aria-label={`第 ${index + 1} 章标题`}
                              autoFocus
                              value={editing.value}
                              onChange={(event) => setEditing({ id: candidate.candidateId, value: event.target.value })}
                              onBlur={() => void commitTitle(editing.value)}
                              onKeyDown={(event) => {
                                if (event.key === 'Enter') void commitTitle(editing.value)
                                if (event.key === 'Escape') setEditing(null)
                              }}
                            />
                          ) : (
                            <button
                              type="button"
                              className="preview-title-button"
                              onClick={() =>
                                setEditing({ id: candidate.candidateId, value: candidate.title })
                              }
                            >
                              {candidate.title.trim().length > 0
                                ? candidate.title
                                : `第 ${index + 1} 章`}
                            </button>
                          )}
                        </span>
                        <span className="preview-head-text" title={candidate.head}>
                          {candidate.head}
                        </span>
                        <span className="preview-num">{formatNumber(candidate.wordCount)}</span>
                        <span className="preview-flags">
                          {candidate.flags.map((flag) => (
                            <span key={flag} className={`flag flag-${flagTone(flag)}`}>
                              {flagLabel(flag)}
                            </span>
                          ))}
                        </span>
                        <span className="preview-actions">
                          <button
                            type="button"
                            className="btn btn-ghost btn-small"
                            aria-label={`合并上一条第 ${index + 1} 章`}
                            title="合并上一条"
                            disabled={index === 0 || candidate.ignored}
                            onClick={() => mergePrevious(candidate.candidateId)}
                          >
                            合并上一条
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-small"
                            aria-label={`在第 ${index + 1} 章内拆分`}
                            title="在此处拆分"
                            disabled={(candidate.paragraphCount ?? 0) < 2}
                            onClick={() => {
                              setSplitFor(candidate.candidateId)
                              setSplitIndex(1)
                            }}
                          >
                            拆分
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-small"
                            aria-label={candidate.ignored ? `恢复第 ${index + 1} 章` : `忽略第 ${index + 1} 章`}
                            title={candidate.ignored ? '恢复' : '忽略'}
                            onClick={() =>
                              void applyEdit(candidate.ignored ? 'restore' : 'ignore', [
                                candidate.candidateId,
                              ])
                            }
                          >
                            {candidate.ignored ? '恢复' : '忽略'}
                          </button>
                        </span>
                        {splitFor === candidate.candidateId ? (
                          <div className="split-panel">
                            <span>在第几段之前拆分（共 {candidate.paragraphCount} 段）</span>
                            <select
                              aria-label="拆分点"
                              value={splitIndex}
                              onChange={(event) => setSplitIndex(Number(event.target.value))}
                            >
                              {Array.from(
                                { length: Math.max(0, candidate.paragraphCount - 1) },
                                (_, step) => (
                                  <option key={step} value={step + 1}>
                                    第 {step + 1} 段
                                  </option>
                                ),
                              )}
                            </select>
                            <button
                              type="button"
                              className="btn btn-secondary btn-small"
                              onClick={() =>
                                void applyEdit('split', [candidate.candidateId], {
                                  paragraphIndex: splitIndex,
                                })
                              }
                            >
                              确认拆分
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost btn-small"
                              onClick={() => setSplitFor(null)}
                            >
                              取消
                            </button>
                          </div>
                        ) : null}
                      </div>
                    )
                  })}
                </div>
              )}

              <div className="import-summary">
                识别到 {importable.length} 章 · 合计 {formatNumber(totalWords)} 字 · 忽略{' '}
                {ignoredEntries.length} 段（{formatNumber(ignoredWords)} 字）{' '}
                {ignoredEntries.length > 0 ? (
                  <button
                    type="button"
                    className="btn btn-link"
                    onClick={() => setIgnoredOpen((previous) => !previous)}
                  >
                    查看被忽略内容
                    <ChevronDown
                      size={13}
                      strokeWidth={1.5}
                      style={{ transform: ignoredOpen ? 'rotate(180deg)' : undefined }}
                    />
                  </button>
                ) : null}
              </div>

              {ignoredOpen && ignoredEntries.length > 0 ? (
                <div className="ignored-panel">
                  {ignoredEntries.slice(0, 50).map((item) => (
                    <div key={`${item.file.clientId}-${item.entry.line}`} className="ignored-row">
                      <span className="ignored-line">原文第 {item.entry.line} 行</span>
                      <span className="ignored-text">{item.entry.text.slice(0, 200)}</span>
                      <button
                        type="button"
                        className="btn btn-ghost btn-small"
                        onClick={() =>
                          void applyEdit('setIgnoreTarget', [], {
                            ignoredLine: item.entry.line,
                            target: 'prev',
                          })
                        }
                      >
                        并入上一章
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-small"
                        onClick={() =>
                          void applyEdit('setIgnoreTarget', [], {
                            ignoredLine: item.entry.line,
                            target: 'next',
                          })
                        }
                      >
                        并入下一章
                      </button>
                      <span className="ignored-hint">忽略</span>
                    </div>
                  ))}
                </div>
              ) : null}

              <div className="dialog-actions">
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={busy || trialing}
                  onClick={() => setStage('rules')}
                >
                  上一步
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={trialing}
                  onClick={() => void goPreview()}
                >
                  试跑
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={!canImport || busy || trialing}
                  onClick={() => setStage('confirm')}
                >
                  下一步：确认
                </button>
              </div>
            </>
          ) : null}

          {stage === 'confirm' ? (
            <>
              <div className="import-confirm">
                <div className="import-rules-head">将写入</div>
                <p>
                  《{firstFile?.fileName ?? '所选文件'}》→《{targetVolume?.title ?? '未选择'}》 · 新增{' '}
                  {importable.length} 章 · 合计 {formatNumber(totalWords)} 字
                </p>
                {ignoredEntries.length > 0 ? (
                  <p>
                    丢弃内容：{ignoredEntries.length} 段 / {formatNumber(ignoredWords)} 字
                  </p>
                ) : null}
                {conflictCount > 0 ? (
                  <div className="import-conflict">
                    <div className="import-rules-head">章节标题冲突</div>
                    <p>
                      本章新增章节中有 {conflictCount} 个标题与《{targetVolume?.title ?? ''}》已有章节同名：
                    </p>
                    <label className="import-rule-row">
                      <input
                        type="radio"
                        name="import-conflict"
                        checked={conflict === 'append'}
                        onChange={() => setConflict('append')}
                      />
                      <span>作为新章节追加（保留同名）</span>
                    </label>
                    <label className="import-rule-row">
                      <input
                        type="radio"
                        name="import-conflict"
                        checked={conflict === 'skip'}
                        onChange={() => setConflict('skip')}
                      />
                      <span>跳过同名章节（不写入这 {conflictCount} 章）</span>
                    </label>
                    <p className="import-rules-hint">
                      重名候选之间自动加序号（「第二章」「第二章（二）」），不覆盖任何已有正文。
                    </p>
                  </div>
                ) : null}
              </div>

              <div className="dialog-actions">
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={busy}
                  onClick={() => setStage('preview')}
                >
                  上一步
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={!canImport || busy}
                  onClick={() => void commit()}
                >
                  {busy ? '正在导入…' : `导入 ${importable.length} 章`}
                </button>
              </div>
            </>
          ) : null}
        </Dialog.Content>
      </Dialog.Portal>
      <ConfirmDialog
        open={resetOpen}
        title="重置预览"
        confirmLabel="丢弃编辑"
        tone="danger"
        onConfirm={() => {
          setResetOpen(false)
          void applyEdit('reset', [])
        }}
        onCancel={() => setResetOpen(false)}
      >
        这会丢弃你在预览里做的改名、合并与拆分，恢复成按规则重新拆出的结果。
      </ConfirmDialog>
    </Dialog.Root>
  )
}
