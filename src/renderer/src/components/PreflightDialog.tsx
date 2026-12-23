import { useEffect, useRef, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { AlertTriangle, CheckCircle2, ListChecks, Upload, X } from 'lucide-react'
import type { CustomTerm, PreflightIssue, PreflightJobState, PreflightReport } from '@shared/types'
import { formatNumber } from '../lib/format'

interface PreflightDialogProps {
  open: boolean
  workId: string
  workTitle: string
  onClose: () => void
  onOpenLocation: (issue: PreflightIssue) => void
}

type Phase = 'running' | 'completed' | 'cancelled' | 'failed'
type Tab = 'results' | 'lexicon'

const TYPE_LABELS: Record<PreflightIssue['type'], string> = {
  sensitive: '敏感词',
  empty_chapter: '空章节',
  duplicate_title: '重复标题',
  punctuation: '异常标点',
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : '操作失败，请重试。'
}

export function PreflightDialog({
  open,
  workId,
  workTitle,
  onClose,
  onOpenLocation,
}: PreflightDialogProps) {
  const [tab, setTab] = useState<Tab>('results')
  const [phase, setPhase] = useState<Phase>('running')
  const [scanned, setScanned] = useState(0)
  const [totalChapters, setTotalChapters] = useState(0)
  const [report, setReport] = useState<PreflightReport | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [terms, setTerms] = useState<CustomTerm[]>([])
  const [termInput, setTermInput] = useState('')
  const [termError, setTermError] = useState<string | null>(null)
  const [lexiconNotice, setLexiconNotice] = useState<string | null>(null)
  const [lexiconError, setLexiconError] = useState<string | null>(null)
  const [lexiconBusy, setLexiconBusy] = useState(false)
  const jobIdRef = useRef<string | null>(null)
  const pollTimer = useRef<number | null>(null)
  const generation = useRef(0)
  const pollInFlight = useRef(false)

  function clearPoll(): void {
    if (pollTimer.current !== null) {
      window.clearTimeout(pollTimer.current)
      pollTimer.current = null
    }
  }

  function cancelRunning(): void {
    const jobId = jobIdRef.current
    jobIdRef.current = null
    if (jobId !== null) void window.stardraft.preflight.cancelCheck(jobId)
    clearPoll()
  }

  async function refreshTerms(): Promise<void> {
    try {
      const result = await window.stardraft.preflight.listCustomTerms()
      if (result.ok) setTerms(result.data)
      else setLexiconError(result.error.message)
    } catch {
      setLexiconError('自定义词库加载失败，请重试。')
    }
  }

  function schedulePoll(jobId: string, runId: number): void {
    pollTimer.current = window.setTimeout(() => {
      if (runId !== generation.current || jobIdRef.current !== jobId) return
      void (async () => {
        if (pollInFlight.current) return
        pollInFlight.current = true
        try {
          const result = await window.stardraft.preflight.getCheck(jobId)
          if (runId !== generation.current) return
          if (!result.ok) {
            setPhase('failed')
            setError(result.error.message)
            jobIdRef.current = null
            return
          }
          const state: PreflightJobState = result.data
          setScanned(state.scanned)
          setTotalChapters(state.totalChapters)
          if (state.status === 'completed') {
            setReport(state.report)
            setPhase('completed')
            jobIdRef.current = null
          } else if (state.status === 'cancelled') {
            setReport(null)
            setPhase('cancelled')
            jobIdRef.current = null
          } else if (state.status === 'failed') {
            setPhase('failed')
            setError(state.message)
            jobIdRef.current = null
          } else {
            schedulePoll(jobId, runId)
          }
        } catch (caught) {
          if (runId === generation.current) {
            setPhase('failed')
            setError(messageOf(caught))
            jobIdRef.current = null
          }
        } finally {
          pollInFlight.current = false
        }
      })()
    }, 50)
  }

  async function beginCheck(): Promise<void> {
    generation.current += 1
    const runId = generation.current
    cancelRunning()
    setPhase('running')
    setScanned(0)
    setTotalChapters(0)
    setReport(null)
    setError(null)
    try {
      const started = await window.stardraft.preflight.startCheck(workId)
      if (runId !== generation.current) {
        if (started.ok) void window.stardraft.preflight.cancelCheck(started.data.jobId)
        return
      }
      if (!started.ok) {
        setPhase('failed')
        setError(started.error.message)
        return
      }
      jobIdRef.current = started.data.jobId
      setTotalChapters(started.data.totalChapters)
      schedulePoll(started.data.jobId, runId)
    } catch (caught) {
      if (runId === generation.current) {
        setPhase('failed')
        setError(messageOf(caught))
      }
    }
  }

  useEffect(() => {
    if (!open) {
      generation.current += 1
      cancelRunning()
      return
    }
    setTab('results')
    setTermInput('')
    setTermError(null)
    setLexiconNotice(null)
    setLexiconError(null)
    void refreshTerms()
    void beginCheck()
    return () => {
      generation.current += 1
      cancelRunning()
    }
    // The dialog opens a single check for the current work; its callbacks are intentionally not dependencies.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, workId])

  function requestClose(): void {
    generation.current += 1
    cancelRunning()
    onClose()
  }

  async function addTerm(): Promise<void> {
    if (lexiconBusy) return
    setTermError(null)
    setLexiconNotice(null)
    if (termInput.trim() === '') {
      setTermError('请输入词条')
      return
    }
    setLexiconBusy(true)
    try {
      const result = await window.stardraft.preflight.addCustomTerm(termInput)
      if (!result.ok) {
        setTermError(result.error.fieldErrors?.term ?? result.error.message)
        return
      }
      setTermInput('')
      if (result.data.outcome === 'duplicate') setLexiconNotice('该词条已在自定义词库中')
      else setLexiconNotice('已添加词条')
      await refreshTerms()
      await beginCheck()
    } catch (caught) {
      setTermError(messageOf(caught))
    } finally {
      setLexiconBusy(false)
    }
  }

  async function removeTerm(termKey: string): Promise<void> {
    if (lexiconBusy) return
    setLexiconBusy(true)
    setLexiconError(null)
    try {
      const result = await window.stardraft.preflight.removeCustomTerm(termKey)
      if (!result.ok) setLexiconError(result.error.message)
      else {
        setLexiconNotice(result.data.removed ? '已移除词条' : '词条已不存在')
        await refreshTerms()
        await beginCheck()
      }
    } catch (caught) {
      setLexiconError(messageOf(caught))
    } finally {
      setLexiconBusy(false)
    }
  }

  async function importTerms(): Promise<void> {
    if (lexiconBusy) return
    setLexiconBusy(true)
    setLexiconError(null)
    setLexiconNotice(null)
    try {
      const result = await window.stardraft.preflight.importCustomTerms()
      if (!result.ok) {
        setLexiconError(result.error.message)
        return
      }
      if (result.data.canceled) return
      const summary = `导入完成：新增 ${result.data.added} 条，重复 ${result.data.duplicates} 条，跳过超长 ${result.data.skippedTooLong} 条。`
      setLexiconNotice(summary)
      await refreshTerms()
      await beginCheck()
    } catch (caught) {
      setLexiconError(messageOf(caught))
    } finally {
      setLexiconBusy(false)
    }
  }

  function issueText(issue: PreflightIssue): string {
    if (issue.type === 'empty_chapter') return '正文为空（0 字）'
    if (issue.type === 'duplicate_title') {
      return `标题与《${issue.otherChapterTitles.join('》《')}》等章节相同（共 ${issue.otherChapterTitles.length + 1} 章）`
    }
    if (issue.type === 'sensitive') return `命中「${issue.term}」`
    return '疑似异常标点'
  }

  const counts = report?.counts
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) requestClose()
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content
          className="dialog-content preflight-dialog"
          aria-label="发布前检查"
          onInteractOutside={(event) => event.preventDefault()}
        >
          <div className="preflight-head">
            <div>
              <Dialog.Title className="dialog-title">发布前检查</Dialog.Title>
              <Dialog.Description className="dialog-description">
                检查当前作品《{workTitle}》的已保存正文、目录与标题。只读，不修改稿件。
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <button type="button" className="icon-button" aria-label="关闭发布前检查"><X size={18} /></button>
            </Dialog.Close>
          </div>
          <div className="preflight-tabs" role="tablist" aria-label="发布前检查标签">
            <button type="button" role="tab" aria-selected={tab === 'results'} className={`creative-center-tab${tab === 'results' ? ' is-active' : ''}`} onClick={() => setTab('results')}>
              <ListChecks size={16} /> 检查结果{report !== null ? ` ${report.issues.length}` : ''}
            </button>
            <button type="button" role="tab" aria-selected={tab === 'lexicon'} className={`creative-center-tab${tab === 'lexicon' ? ' is-active' : ''}`} onClick={() => setTab('lexicon')}>
              自定义词库 {terms.length}
            </button>
          </div>
          <div className="preflight-body">
            {tab === 'results' ? (
              <>
                {phase === 'running' ? (
                  <div className="preflight-status" role="status">
                    <RefreshSpin />
                    <p>正在检查《{workTitle}》…</p>
                    <p className="field-help">{totalChapters > 0 ? `已检查 ${scanned} / ${totalChapters} 章` : '正在准备检查…'}</p>
                    <button type="button" className="btn btn-secondary" onClick={() => { generation.current += 1; cancelRunning(); setReport(null); setPhase('cancelled') }}>取消检查</button>
                  </div>
                ) : null}
                {phase === 'cancelled' ? (
                  <div className="panel-empty">
                    <p>检查已取消，未生成结果。</p>
                    <button type="button" className="btn btn-primary" onClick={() => void beginCheck()}>开始检查</button>
                  </div>
                ) : null}
                {phase === 'failed' ? (
                  <div className="panel-empty">
                    <AlertTriangle size={28} />
                    <p>发布前检查失败</p>
                    <p className="field-error" role="alert">{error ?? '请重试。'}</p>
                    <button type="button" className="btn btn-primary" onClick={() => void beginCheck()}>重试</button>
                  </div>
                ) : null}
                {phase === 'completed' && report !== null ? (
                  <>
                    <div className="preflight-summary">
                      <div><strong>检查完成 · 共 {formatNumber(report.issues.length)} 个问题</strong><span>共检查 {report.totalChapters} 章</span></div>
                      <button type="button" className="btn btn-primary btn-small" onClick={() => void beginCheck()}>重新检查</button>
                    </div>
                    <div className="preflight-counts">
                      <span>敏感词 {counts?.sensitive ?? 0}</span>
                      <span>空章节 {counts?.emptyChapter ?? 0}</span>
                      <span>重复标题 {counts?.duplicateTitle ?? 0}</span>
                      <span>异常标点 {counts?.punctuation ?? 0}</span>
                    </div>
                    {report.issues.length === 0 ? (
                      <div className="preflight-clean">
                        <CheckCircle2 size={36} />
                        <p>未发现敏感词或基础格式问题</p>
                        <p className="field-help">本结果仅依据当前内置/自定义词库与当前已保存内容，不代表平台审核通过；发布前请自行核对。</p>
                      </div>
                    ) : (
                      <div className="preflight-issues">
                        {report.issues.map((issue, index) => (
                          <button key={`${issue.chapterId}-${issue.type}-${'offset' in issue ? issue.offset : 0}-${index}`} type="button" className="preflight-issue" aria-label={`${TYPE_LABELS[issue.type]}，${issue.chapterTitle}，${issueText(issue)}，定位`} onClick={() => { cancelRunning(); onOpenLocation(issue) }}>
                            <span className={`issue-type issue-${issue.type}`}>{TYPE_LABELS[issue.type]}</span>
                            <span className="issue-main">
                              <span className="issue-location">{issue.volumeTitle} · {issue.chapterTitle}</span>
                              <span className="issue-snippet">
                                {issue.type === 'sensitive' || issue.type === 'punctuation' ? (
                                  <>{issue.snippet.before}<mark>{issue.snippet.match}</mark>{issue.snippet.after}</>
                                ) : issueText(issue)}
                              </span>
                            </span>
                            <span className="issue-action">定位</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </>
                ) : null}
              </>
            ) : (
              <div className="lexicon-panel">
                <p className="lexicon-intro"><strong>内置基础词库：已启用（只读）</strong><br />自定义词库全应用生效，仅按字面匹配；不做语义/谐音/AI 判断。</p>
                <div className="lexicon-add-row">
                  <input className="input" aria-label="添加自定义词条" placeholder="输入词条（1–32 个字符），按 Enter 添加" value={termInput} onChange={(event) => { setTermInput(event.target.value); setTermError(null) }} onKeyDown={(event) => { if (event.nativeEvent.isComposing) return; if (event.key === 'Enter') { event.preventDefault(); void addTerm() } }} />
                  <button type="button" className="btn btn-primary" disabled={lexiconBusy} onClick={() => void addTerm()}>添加</button>
                  <button type="button" className="btn btn-secondary" disabled={lexiconBusy} onClick={() => void importTerms()}><Upload size={14} /> 导入 TXT…</button>
                </div>
                {termError !== null ? <p className="field-error" role="alert">{termError}</p> : null}
                {lexiconError !== null ? <p className="inline-error" role="alert">{lexiconError}</p> : null}
                {lexiconNotice !== null ? <p className="inline-notice" role="status">{lexiconNotice}</p> : null}
                <p className="material-count">共 {terms.length} 条自定义词条</p>
                {terms.length === 0 ? (
                  <div className="panel-empty"><p>还没有自定义词条。可以逐条添加，或导入 UTF-8 TXT（一行一个词）。</p></div>
                ) : (
                  <ul className="lexicon-list">
                    {terms.map((term) => (
                      <li key={term.termKey}>
                        <span>{term.term}</span>
                        <button type="button" className="btn btn-ghost btn-small btn-text-danger" aria-label={`移除词条：${term.term}`} disabled={lexiconBusy} onClick={() => void removeTerm(term.termKey)}>移除</button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

function RefreshSpin() {
  return <RefreshIcon />
}

function RefreshIcon() {
  return <span className="preflight-spinner" aria-hidden="true">⟳</span>
}
