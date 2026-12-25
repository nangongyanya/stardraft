import { useEffect, useRef, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import type { BatchReplacePreviewResult, BatchReplaceScope } from '@shared/types'
import { formatNumber } from '../lib/format'
import { ConfirmDialog } from './ConfirmDialog'

const CHUNK_SIZE = 40

const EMPTY_GROUP_LABEL: Record<string, string> = {
  work_outline: '作品大纲',
  chapter_outline: '章节大纲',
  chapter_body: '章节正文',
  setting_summary: '设定摘要',
  setting_detail: '设定详细描述',
  setting_relationship: '关系说明',
  setting_timeline: '事件描述',
  story_readable: '可读陈述',
  story_summary: '摘要',
  story_voice: '文风说明',
  material_body: '素材正文',
}

interface BatchReplaceDialogProps {
  open: boolean
  workId: string
  /** 当前正在写的章节；有值时范围可以收窄到「当前章」。 */
  currentChapterId?: string | null
  bulkChapterBody?: boolean
  initialQuery?: string
  onClose: () => void
  onApplied?: () => void
}

type Step = 1 | 2 | 3 | 4

/** 范围位置：整个作品（默认）或当前章。 */
type Position = 'work' | 'currentChapter'

const STEP_LABELS = ['范围与选项', '试运行结果', '执行', '结果'] as const

export function BatchReplaceDialog({
  open,
  workId,
  currentChapterId = null,
  bulkChapterBody = true,
  initialQuery = '',
  onClose,
  onApplied,
}: BatchReplaceDialogProps): React.JSX.Element {
  const [step, setStep] = useState<Step>(1)
  const [position, setPosition] = useState<Position>('work')
  const [query, setQuery] = useState(initialQuery)
  const [replacement, setReplacement] = useState('')
  const [caseSensitive, setCaseSensitive] = useState(false)
  const [regex, setRegex] = useState(false)
  const [includeWorkOutline, setIncludeWorkOutline] = useState(true)
  const [includeChapterOutlines, setIncludeChapterOutlines] = useState(true)
  const [includeSettings, setIncludeSettings] = useState(true)
  const [includeStory, setIncludeStory] = useState(true)
  const [includeMaterials, setIncludeMaterials] = useState(true)
  const [includeBody, setIncludeBody] = useState(bulkChapterBody)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [preview, setPreview] = useState<BatchReplacePreviewResult | null>(null)
  const [progress, setProgress] = useState({ done: 0, total: 0, hits: 0 })
  const [stopRequested, setStopRequested] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [undoOpen, setUndoOpen] = useState(false)
  const [batchId, setBatchId] = useState<string | null>(null)
  const [resultText, setResultText] = useState<string | null>(null)
  const [undoText, setUndoText] = useState<string | null>(null)
  const stopRef = useRef(false)

  useEffect(() => {
    if (!open) return
    setStep(1)
    setPosition('work')
    setQuery(initialQuery)
    setReplacement('')
    setCaseSensitive(false)
    setRegex(false)
    setError(null)
    setPreview(null)
    setProgress({ done: 0, total: 0, hits: 0 })
    setStopRequested(false)
    setBatchId(null)
    setResultText(null)
    setUndoText(null)
  }, [open, initialQuery])

  function buildScope(): BatchReplaceScope {
    if (position === 'currentChapter' && currentChapterId !== null) {
      // 当前章：只碰这一章的正文与章节大纲；作品大纲、设定库、故事圣经、素材都不属于章，不参与。
      return {
        workOutline: false,
        chapterOutlines: true,
        settingLibrary: null,
        storyBible: null,
        materials: false,
        chapterBody: 'selected',
        chapterIds: [currentChapterId],
      }
    }
    return {
      workOutline: includeWorkOutline,
      chapterOutlines: includeChapterOutlines,
      settingLibrary: includeSettings
        ? { summary: true, detail: true, relationship: true, timeline: true }
        : null,
      storyBible: includeStory ? { readable: true, summaryDraft: true, voiceNote: true } : null,
      materials: includeMaterials,
      chapterBody: includeBody ? 'all' : 'none',
    }
  }

  async function runPreview(): Promise<void> {
    if (busy) return
    if (query.trim() === '') {
      setError('查找内容不能为空。')
      return
    }
    if (position === 'currentChapter' && currentChapterId === null) {
      setError('当前没有打开的章节，请先选中一章再按「当前章」替换。')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const result = await window.stardraft.batchReplace.preview({
        workId,
        query,
        replacement,
        options: { caseSensitive, regex },
        scope: buildScope(),
      })
      if (!result.ok) {
        setError(result.error.message)
        return
      }
      setPreview(result.data)
      setStep(2)
    } catch {
      setError('试运行失败，请重试。')
    } finally {
      setBusy(false)
    }
  }

  async function runApply(): Promise<void> {
    if (preview === null) return
    setConfirmOpen(false)
    setStep(3)
    setBusy(true)
    setError(null)
    setStopRequested(false)
    stopRef.current = false
    const totalChapters = preview.chapterIds.length
    const totalBatches = Math.max(1, Math.ceil(totalChapters / CHUNK_SIZE))
    setProgress({ done: 0, total: totalChapters, hits: 0 })

    try {
      const prepared = await window.stardraft.batchReplace.prepare(workId)
      if (!prepared.ok) {
        setError(prepared.error.message)
        setStep(2)
        return
      }
      const activeBatchId = prepared.data.batchId
      setBatchId(activeBatchId)

      let appliedHits = 0
      let chaptersDone = 0
      let batches = 0
      let failure: string | null = null

      for (let batch = 0; batch < totalBatches; batch += 1) {
        if (stopRef.current) break
        const chunk = preview.chapterIds.slice(batch * CHUNK_SIZE, (batch + 1) * CHUNK_SIZE)
        // 只有文本字段命中（正文没命中任何一章）时 chapterIds 为空，也要提交一次，否则文本字段永远写不进去。
        const isFirst = batch === 0
        const request = {
          workId,
          batchId: activeBatchId,
          query,
          replacement,
          options: { caseSensitive, regex },
          chapterIds: chunk,
          ...(isFirst ? { textTargets: preview.textTargets } : {}),
        }
        const applied = await window.stardraft.batchReplace.applyChunk(request)
        if (!applied.ok) {
          failure = applied.error.message
          break
        }
        appliedHits += applied.data.hits
        chaptersDone += applied.data.chaptersDone
        batches += 1
        setProgress({ done: chaptersDone, total: totalChapters, hits: appliedHits })
      }

      setResultText(
        failure === null
          ? `已替换 ${formatNumber(appliedHits)} 处，涉及 ${formatNumber(chaptersDone)} 章与 ${formatNumber(preview.textTargets.length)} 个文本字段。已为每处建立快照，整库备份已完成。`
          : `已完成 ${batches} / ${totalBatches} 批（${formatNumber(appliedHits)} 处），第 ${batches + 1} 批失败：${failure}。已完成的批次保留，可重试剩余批次或撤销本批次。`,
      )
      setStep(4)
      onApplied?.()
    } catch {
      setError('替换执行失败，请重试。')
      setStep(2)
    } finally {
      setBusy(false)
    }
  }

  async function runUndo(): Promise<void> {
    if (batchId === null) return
    setUndoOpen(false)
    setBusy(true)
    setError(null)
    try {
      const result = await window.stardraft.batchReplace.undo(batchId)
      if (!result.ok) {
        setError(result.error.message)
        return
      }
      setUndoText(
        `已恢复 ${formatNumber(result.data.chaptersRestored)} 章与 ${formatNumber(result.data.textFieldsRestored)} 个文本字段。`,
      )
      onApplied?.()
    } catch {
      setError('撤销失败，请重试。')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog.Root open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className="dialog-content dialog-medium batch-replace-dialog" aria-label="批量替换">
          <div className="dialog-header">
            <div>
              <Dialog.Title className="dialog-title">批量替换</Dialog.Title>
              <ol className="batch-steps" aria-label="批量替换步骤">
                {STEP_LABELS.map((label, index) => {
                  const position = index + 1
                  return (
                    <li
                      key={label}
                      className={
                        position === step ? 'batch-step-current' : position < step ? 'batch-step-done' : undefined
                      }
                      aria-current={position === step ? 'step' : undefined}
                    >
                      {label}
                    </li>
                  )
                })}
              </ol>
            </div>
            <Dialog.Close asChild>
              <button type="button" className="icon-button" aria-label="关闭批量替换">
                <X size={18} strokeWidth={1.6} />
              </button>
            </Dialog.Close>
          </div>

          {step === 1 ? (
            <div className="batch-step-body">
              <label className="field-label" htmlFor="batch-query">查找内容</label>
              <input
                id="batch-query"
                className="text-input"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="要查找的文本"
              />
              <label className="field-label" htmlFor="batch-replacement">替换为</label>
              <input
                id="batch-replacement"
                className="text-input"
                value={replacement}
                onChange={(event) => setReplacement(event.target.value)}
                placeholder="留空表示删除"
              />
              <label className="export-checkbox-row">
                <input type="checkbox" className="checkbox-input" checked={caseSensitive} onChange={(event) => setCaseSensitive(event.currentTarget.checked)} />
                <span>区分大小写</span>
              </label>
              <label className="export-checkbox-row">
                <input type="checkbox" className="checkbox-input" checked={regex} onChange={(event) => setRegex(event.currentTarget.checked)} />
                <span>使用正则表达式</span>
              </label>
              {regex ? <p className="batch-hint">正则语法错误会导致试运行失败，不会写入任何数据。</p> : null}

              <h3 className="settings-section-title">范围</h3>
              <fieldset className="export-radio-group">
                <legend className="export-section-title">替换位置</legend>
                <label className="export-radio-row">
                  <input
                    type="radio"
                    name="batch-position"
                    checked={position === 'work'}
                    onChange={() => setPosition('work')}
                  />
                  <span>
                    整个作品
                    <small>按下面勾选的项替换全书，包括所有卷的章节正文。</small>
                  </span>
                </label>
                <label className="export-radio-row">
                  <input
                    type="radio"
                    name="batch-position"
                    checked={position === 'currentChapter'}
                    disabled={currentChapterId === null}
                    onChange={() => setPosition('currentChapter')}
                  />
                  <span>
                    当前章
                    <small>
                      {currentChapterId === null
                        ? '先打开一章才能按当前章替换。'
                        : '只替换当前这一章的正文与章节大纲，其他项不参与。'}
                    </small>
                  </span>
                </label>
              </fieldset>
              {position === 'currentChapter' ? (
                <>
                  <label className="export-checkbox-row">
                    <input type="checkbox" className="checkbox-input" checked disabled />
                    <span>章节正文 + 章节大纲（仅当前章）</span>
                  </label>
                  <p className="batch-hint">作品大纲、设定库、故事圣经、素材不在章节内，按当前章替换时不会改动。</p>
                </>
              ) : (
                <>
                  <label className="export-checkbox-row">
                    <input type="checkbox" className="checkbox-input" checked={includeWorkOutline} onChange={(event) => setIncludeWorkOutline(event.currentTarget.checked)} />
                    <span>作品大纲</span>
                  </label>
                  <label className="export-checkbox-row">
                    <input type="checkbox" className="checkbox-input" checked={includeChapterOutlines} onChange={(event) => setIncludeChapterOutlines(event.currentTarget.checked)} />
                    <span>章节大纲</span>
                  </label>
                  <label className="export-checkbox-row">
                    <input type="checkbox" className="checkbox-input" checked={includeSettings} onChange={(event) => setIncludeSettings(event.currentTarget.checked)} />
                    <span>设定库（摘要 / 详细描述 / 关系说明 / 事件描述）</span>
                  </label>
                  <label className="export-checkbox-row">
                    <input type="checkbox" className="checkbox-input" checked={includeStory} onChange={(event) => setIncludeStory(event.currentTarget.checked)} />
                    <span>故事圣经（可读陈述 / 摘要 / 文风说明）</span>
                  </label>
                  <label className="export-checkbox-row">
                    <input type="checkbox" className="checkbox-input" checked={includeMaterials} onChange={(event) => setIncludeMaterials(event.currentTarget.checked)} />
                    <span>素材正文</span>
                  </label>
                  {bulkChapterBody ? (
                    <label className="export-checkbox-row">
                      <input type="checkbox" className="checkbox-input" checked={includeBody} onChange={(event) => setIncludeBody(event.currentTarget.checked)} />
                      <span>
                        章节正文（全部卷）
                        <small>数量大时按每 40 章一批提交，中途停止不会留下半章修改。</small>
                      </span>
                    </label>
                  ) : null}
                </>
              )}

              {error !== null ? <p className="inline-error" role="alert">{error}</p> : null}
              <div className="dialog-actions">
                <button type="button" className="btn btn-secondary" onClick={onClose}>取消</button>
                <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void runPreview()}>
                  {busy ? '扫描中…' : '试运行'}
                </button>
              </div>
            </div>
          ) : null}

          {step === 2 && preview !== null ? (
            <div className="batch-step-body">
              <p className="batch-summary">
                命中 {formatNumber(preview.totalHits)} 处 · 涉及 {formatNumber(preview.chapterCount)} 章 · 约 {formatNumber(preview.estimatedChars)} 字
                {preview.skippedCrossParagraph > 0 ? ` · 跨段落跳过 ${formatNumber(preview.skippedCrossParagraph)} 处` : ''}
                {preview.quoteHits > 0 ? ` · 命中故事引句 ${formatNumber(preview.quoteHits)} 处` : ''}
              </p>
              {preview.groups.length > 0 ? (
                <ul className="batch-groups">
                  {preview.groups.map((group) => (
                    <li key={group.kind}>
                      {EMPTY_GROUP_LABEL[group.kind] ?? group.kind} · {formatNumber(group.hits)} 处 / {formatNumber(group.items)} 项
                    </li>
                  ))}
                </ul>
              ) : null}
              {preview.warnings.map((warning) => (
                <p key={warning} className="batch-hint">{warning}</p>
              ))}
              <div className="batch-hit-list">
                {preview.hits.slice(0, 20).map((hit, index) => (
                  <div className="batch-hit" key={`${hit.kind}-${hit.targetId ?? 'work'}-${index}`}>
                    <strong>{hit.title}</strong>
                    <span>{hit.excerpt}</span>
                  </div>
                ))}
                {preview.more > 0 ? <p className="batch-hint">还有 {formatNumber(preview.more)} 行未列出。</p> : null}
              </div>
              {error !== null ? <p className="inline-error" role="alert">{error}</p> : null}
              <div className="dialog-actions">
                <button type="button" className="btn btn-secondary" onClick={() => setStep(1)}>返回</button>
                <button type="button" className="btn btn-primary" disabled={preview.totalHits === 0} onClick={() => setConfirmOpen(true)}>
                  应用替换
                </button>
              </div>
            </div>
          ) : null}

          {step === 3 ? (
            <div className="batch-step-body">
              <p className="batch-summary" role="status">
                正在替换… {formatNumber(progress.done)} / {formatNumber(progress.total)} 章
              </p>
              <p className="batch-hint">每 40 章提交一次，中途停止不会留下半章修改。</p>
              <div className="batch-progress" role="progressbar" aria-valuenow={progress.done} aria-valuemin={0} aria-valuemax={Math.max(1, progress.total)}>
                <span style={{ width: `${progress.total === 0 ? 0 : Math.round((progress.done / progress.total) * 100)}%` }} />
              </div>
              <div className="dialog-actions">
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={stopRequested}
                  onClick={() => { stopRef.current = true; setStopRequested(true) }}
                >
                  {stopRequested ? '已请求停止，正在收尾当前批…' : '停止'}
                </button>
              </div>
            </div>
          ) : null}

          {step === 4 ? (
            <div className="batch-step-body">
              <p className="batch-summary" role="status">{resultText}</p>
              {undoText !== null ? <p className="batch-summary" role="status">{undoText}</p> : null}
              {error !== null ? <p className="inline-error" role="alert">{error}</p> : null}
              <div className="dialog-actions">
                {batchId !== null && undoText === null ? (
                  <button type="button" className="btn btn-ghost btn-text-danger" disabled={busy} onClick={() => setUndoOpen(true)}>
                    撤销本批次
                  </button>
                ) : null}
                <button type="button" className="btn btn-primary" onClick={onClose}>关闭</button>
              </div>
            </div>
          ) : null}
        </Dialog.Content>
      </Dialog.Portal>

      <ConfirmDialog
        open={confirmOpen}
        title="确认批量替换？"
        confirmLabel="开始替换"
        cancelLabel="取消"
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => void runApply()}
      >
        <p>
          将修改 {formatNumber(preview?.totalHits ?? 0)} 处（{formatNumber(preview?.chapterCount ?? 0)} 章、
          {formatNumber(preview?.textTargets.length ?? 0)} 个文本字段）。执行前会自动为每处建快照并备份整库，完成后可「撤销本批次」。
        </p>
      </ConfirmDialog>

      <ConfirmDialog
        open={undoOpen}
        title="撤销本批次？"
        confirmLabel="撤销并恢复"
        cancelLabel="取消"
        tone="danger"
        onCancel={() => setUndoOpen(false)}
        onConfirm={() => void runUndo()}
      >
        <p>将把本次替换涉及的章节与文本字段恢复到替换前。恢复前会再为它们各建一条快照。</p>
      </ConfirmDialog>
    </Dialog.Root>
  )
}
