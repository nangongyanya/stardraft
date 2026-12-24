import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, ChevronUp } from 'lucide-react'
import type { RhythmSnapshot, WritingRhythmSettings } from '@shared/types'
import { formatClock } from '@core/pomodoro'
import { formatDuration, formatRate } from '@core/writing-time'
import { useAppStore } from '../stores/appStore'

function pomodoroPhaseLabel(pomodoro: RhythmSnapshot['pomodoro'] | null): string {
  if (pomodoro === null || pomodoro.phase === 'idle') return '番茄钟'
  if (pomodoro.phase === 'focusing') return pomodoro.running ? '专注' : '专注已暂停'
  return pomodoro.running ? '休息' : '休息已暂停'
}

interface WritingHudProps {
  workId: string
  chapterId: string | null
  /** 编辑器里是否有焦点；`false` 时不显示「正在写」。 */
  focused: boolean
}

/**
 * 正文上方的写作悬浮条（v1.6 P-10 / design §7）。
 *
 * 计时真相在主进程（tech §4）：这里只订阅 `rhythm:tick`，不做本地累加，
 * 因此切章、切视图、重开面板都不会让数字跳变。
 */
export function WritingHud({ workId, chapterId, focused }: WritingHudProps) {
  const rhythmSettings = useAppStore((state) => state.writingRhythm)
  const setWritingRhythm = useAppStore((state) => state.setWritingRhythm)
  const [snapshot, setSnapshot] = useState<RhythmSnapshot | null>(null)
  const [busy, setBusy] = useState(false)
  const lastWorkRef = useRef<string | null>(null)

  useEffect(() => {
    const unsubscribe = window.stardraft.writing.onTick((next) => setSnapshot(next))
    return unsubscribe
  }, [])

  useEffect(() => {
    // 悬浮条只是显示层：关掉它也要照常计时（tech §8.2），所以这里不看 hud.enabled。
    if (lastWorkRef.current === workId) {
      void window.stardraft.writing.heartbeat(workId, chapterId)
      return
    }
    lastWorkRef.current = workId
    void window.stardraft.writing
      .beginSession(workId)
      .then((result) => {
        if (!result.ok) return
        setSnapshot(result.data)
        // 进正文就落一个活动段，避免「第一次保存的净增」落不到任何段上。
        return window.stardraft.writing.heartbeat(workId, chapterId)
      })
      .catch(() => undefined)
    return () => {
      lastWorkRef.current = null
      void window.stardraft.writing.endSession().catch(() => undefined)
    }
  }, [workId, chapterId])

  const hud = snapshot?.hud ?? null
  const pomodoro = snapshot?.pomodoro ?? null

  const toggleCollapsed = useMemo(
    () => (collapsed: boolean) => {
      const next: WritingRhythmSettings = { ...rhythmSettings, hud: { ...rhythmSettings.hud, collapsed } }
      setWritingRhythm(next)
      void window.stardraft.settings.setWritingRhythm(next).catch(() => undefined)
    },
    [rhythmSettings, setWritingRhythm],
  )

  if (!rhythmSettings.hud.enabled) return null

  async function pomodoroAction(action: 'start' | 'pause' | 'resume' | 'skip' | 'stop'): Promise<void> {
    if (busy) return
    setBusy(true)
    try {
      const result = await window.stardraft.writing.pomodoro(action)
      if (result.ok) setSnapshot(result.data)
    } catch {
      // 主进程不可达时下一次 tick 会带回真实状态。
    } finally {
      setBusy(false)
    }
  }

  const collapsed = rhythmSettings.hud.collapsed
  const seconds = hud?.effectiveSeconds ?? 0
  const rate = hud?.rate ?? null

  return (
    <div className={`writing-hud${collapsed ? ' writing-hud-collapsed' : ''}`} data-tour="writing-hud">
      <div className="writing-hud-main">
        <span className="writing-hud-item">
          <span className="writing-hud-label">本次</span>
          <strong className="writing-hud-value">{formatDuration(seconds)}</strong>
        </span>
        <span className="writing-hud-item">
          <span className="writing-hud-label">速率</span>
          <strong className="writing-hud-value">{formatRate(rate)}</strong>
        </span>
        <span className="writing-hud-item">
          <span className="writing-hud-label">净增</span>
          <strong className="writing-hud-value">{hud === null ? '—' : `${hud.netChars} 字`}</strong>
        </span>
        {!collapsed ? (
          <span className="writing-hud-state">{focused ? '正在计时' : '离开正文时不计时'}</span>
        ) : null}
      </div>

      <div className="writing-hud-pomodoro">
        <span className="writing-hud-label">{pomodoroPhaseLabel(pomodoro)}</span>
        <strong className="writing-hud-value">
          {pomodoro === null || pomodoro.phase === 'idle'
            ? '未开始'
            : formatClock(pomodoro.remainingSeconds * 1000)}
        </strong>
        {!collapsed ? (
          <div className="writing-hud-actions">
            {pomodoro === null || pomodoro.phase === 'idle' ? (
              <button type="button" className="btn btn-ghost btn-small" disabled={busy} onClick={() => void pomodoroAction('start')}>
                开始
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className="btn btn-ghost btn-small"
                  disabled={busy}
                  onClick={() => void pomodoroAction(pomodoro.running ? 'pause' : 'resume')}
                >
                  {pomodoro.running ? '暂停' : '继续'}
                </button>
                <button type="button" className="btn btn-ghost btn-small" disabled={busy} onClick={() => void pomodoroAction('skip')}>
                  跳过
                </button>
                <button type="button" className="btn btn-ghost btn-small" disabled={busy} onClick={() => void pomodoroAction('stop')}>
                  结束
                </button>
              </>
            )}
          </div>
        ) : null}
      </div>

      <button
        type="button"
        className="icon-button-sm writing-hud-toggle"
        aria-label={collapsed ? '展开写作悬浮条' : '收起写作悬浮条'}
        aria-expanded={!collapsed}
        onClick={() => toggleCollapsed(!collapsed)}
      >
        {collapsed ? <ChevronDown size={14} strokeWidth={1.5} /> : <ChevronUp size={14} strokeWidth={1.5} />}
      </button>
    </div>
  )
}
