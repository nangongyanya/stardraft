import { useEffect, useRef, useState } from 'react'
import { Clock3, Download, RefreshCw, Trash2 } from 'lucide-react'
import type { WritingTimeStatsView } from '@shared/types'
import { formatDuration } from '@core/writing-time'
import { formatNumber } from '../lib/format'
import { ConfirmDialog } from './ConfirmDialog'

/**
 * 写作时长（v1.6 P-9 / P-10）。
 *
 * 与「写作统计」的字数口径**并列**：同一页签、两套分段，不混算。
 * 时长只来自主进程封好的写作段，渲染层不做加法。
 */
export function WritingTimePanel() {
  const [view, setView] = useState<WritingTimeStatsView | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [refreshToken, setRefreshToken] = useState(0)
  const [confirmClear, setConfirmClear] = useState(false)
  const [busy, setBusy] = useState(false)
  const token = useRef(0)

  useEffect(() => {
    const current = ++token.current
    setLoading(true)
    setError(null)
    void window.stardraft.stats
      .getWritingTime(null)
      .then((result) => {
        if (current !== token.current) return
        if (!result.ok) setError(result.error.message)
        else setView(result.data)
        setLoading(false)
      })
      .catch(() => {
        if (current !== token.current) return
        setError('写作时长加载失败，请重试。')
        setLoading(false)
      })
  }, [refreshToken])

  async function exportCsv(): Promise<void> {
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const result = await window.stardraft.stats.exportWritingTime()
      if (!result.ok) {
        setError(result.error.message)
        return
      }
      setNotice(
        result.data.path === null
          ? '已取消导出。'
          : `已导出 ${formatNumber(result.data.rows)} 条记录到 ${result.data.path}`,
      )
    } catch {
      setError('导出失败，请重试。')
    } finally {
      setBusy(false)
    }
  }

  async function clearAll(): Promise<void> {
    setBusy(true)
    setError(null)
    setConfirmClear(false)
    try {
      const result = await window.stardraft.stats.clearWritingTime()
      if (!result.ok) {
        setError(result.error.message)
        return
      }
      setNotice(`已清空 ${formatNumber(result.data.deleted)} 条写作时长记录（字数统计不受影响）。`)
      setRefreshToken((value) => value + 1)
    } catch {
      setError('清空失败，请重试。')
    } finally {
      setBusy(false)
    }
  }

  if (view === null) {
    return (
      <div className="stats-panel">
        <div className="panel-empty">
          {error === null ? (
            <>
              <RefreshCw size={24} className="spin" />
              <p role="status">正在读取写作时长…</p>
            </>
          ) : (
            <>
              <Clock3 size={30} strokeWidth={1.25} />
              <p>写作时长加载失败</p>
              <p className="field-error" role="alert">
                {error}
              </p>
              <button type="button" className="btn btn-secondary" onClick={() => setRefreshToken((v) => v + 1)}>
                重试
              </button>
            </>
          )}
        </div>
      </div>
    )
  }

  const hasAny = view.totalSegments > 0

  return (
    <div className="stats-panel">
      <div className="stats-heading">
        <div>
          <h2>写作时长</h2>
          <p className="field-help">
            停手满 60 秒停表；按作品跨章累计，离开正文不计时。与字数口径分开计算。
          </p>
        </div>
        <div className="stats-heading-actions">
          <button type="button" className="btn btn-ghost btn-small" disabled={busy} onClick={() => void exportCsv()}>
            <Download size={14} /> 导出 CSV
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-small"
            disabled={busy || !hasAny}
            onClick={() => setConfirmClear(true)}
          >
            <Trash2 size={14} /> 清空时长
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-small"
            onClick={() => setRefreshToken((v) => v + 1)}
            disabled={loading}
          >
            <RefreshCw size={14} className={loading ? 'spin' : ''} /> 刷新
          </button>
        </div>
      </div>

      {error !== null && view !== null ? (
        <p className="inline-error" role="alert">
          {error}
        </p>
      ) : null}
      {notice !== null ? (
        <p className="inline-notice" role="status">
          {notice}
        </p>
      ) : null}

      <div className="stats-cards">
        <div className="stats-card">
          <span>今日写作</span>
          <strong>{formatDuration(view.todaySeconds)}</strong>
          <small>{formatNumber(view.todayNetChars)} 字</small>
        </div>
        <div className="stats-card">
          <span>本周写作</span>
          <strong>{formatDuration(view.weekSeconds)}</strong>
          <small>{view.activeDays} 个活跃天</small>
        </div>
        <div className="stats-card">
          <span>本月写作</span>
          <strong>{formatDuration(view.monthSeconds)}</strong>
          <small>共 {view.totalSegments} 段</small>
        </div>
        <div className="stats-card">
          <span>单次最长</span>
          <strong>{formatDuration(view.longestSeconds)}</strong>
          <small>平均 {formatDuration(view.averageSeconds)}</small>
        </div>
      </div>

      {!hasAny ? (
        <p className="inline-notice" role="status">
          还没有写作时长记录。在正文里连续写上一会儿，这里就会出现数据。
        </p>
      ) : null}

      <div className="stats-main-grid">
        <section className="stats-detail-card" aria-label="最近写作日">
          <h3>最近 14 天</h3>
          <ul className="time-day-list">
            {view.byDay.slice(-14).reverse().map((day) => (
              <li key={day.day} className="time-day-row">
                <span className="time-day-label">{day.day}</span>
                <span className="time-day-bar" aria-hidden="true">
                  <span
                    style={{
                      width: `${Math.min(100, Math.round((day.seconds / Math.max(1, view.longestSeconds)) * 100))}%`,
                    }}
                  />
                </span>
                <span className="time-day-value">{formatDuration(day.seconds)}</span>
              </li>
            ))}
          </ul>
          {view.firstDay !== null ? <p className="field-help">最早记录：{view.firstDay}</p> : null}
        </section>

        <section className="stats-detail-card" aria-label="按作品统计">
          <h3>按作品</h3>
          {view.byWork.length === 0 ? (
            <p className="field-help">还没有按作品的数据。</p>
          ) : (
            <ul className="time-work-list">
              {view.byWork.map((work) => (
                <li key={work.workId} className="time-work-row">
                  <span className="time-work-title">{work.title}</span>
                  <span className="time-work-meta">
                    {formatDuration(work.seconds)} · {work.segments} 段
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <ConfirmDialog
        open={confirmClear}
        title="清空写作时长？"
        confirmLabel="清空时长"
        busy={busy}
        tone="danger"
        onCancel={() => setConfirmClear(false)}
        onConfirm={() => void clearAll()}
      >
        <p>只删除写作时长记录；字数统计、正文与备份都不受影响。此操作无法撤销。</p>
      </ConfirmDialog>
    </div>
  )
}
