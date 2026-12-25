import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { ChevronDown, ChevronUp, GripVertical } from 'lucide-react'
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
  /** 编辑器里是否有焦点；`false` 时不显示「正在计时」。 */
  focused: boolean
}

interface HudPosition {
  x: number
  y: number
}

/** 拖动位置是本机界面偏好，没有作品语义，因此只存 localStorage，不进数据库。 */
const HUD_POSITION_KEY = 'stardraft-writing-hud-position'
const HUD_MARGIN = 8

function clampPosition(position: HudPosition, width: number, height: number): HudPosition {
  const maxX = Math.max(HUD_MARGIN, window.innerWidth - width - HUD_MARGIN)
  const maxY = Math.max(HUD_MARGIN, window.innerHeight - height - HUD_MARGIN)
  return {
    x: Math.min(Math.max(position.x, HUD_MARGIN), maxX),
    y: Math.min(Math.max(position.y, HUD_MARGIN), maxY),
  }
}

function readStoredPosition(): HudPosition | null {
  try {
    const raw = window.localStorage.getItem(HUD_POSITION_KEY)
    if (raw === null) return null
    const parsed = JSON.parse(raw) as { x?: unknown; y?: unknown } | null
    if (parsed === null || typeof parsed.x !== 'number' || typeof parsed.y !== 'number') return null
    return { x: parsed.x, y: parsed.y }
  } catch {
    return null
  }
}

/** 默认落点：章节工具栏正下方左对齐（P-10 / design §7）。 */
function defaultPosition(element: HTMLElement): HudPosition {
  const anchor = document.querySelector('.editor-toolbar')
  const rect = anchor?.getBoundingClientRect()
  const top = rect === undefined ? 120 : rect.bottom + HUD_MARGIN
  const left = rect === undefined ? 24 : rect.left
  return clampPosition({ x: left, y: top }, element.offsetWidth, element.offsetHeight)
}

/**
 * 正文上方的写作悬浮条（v1.6 P-10 / design §7）。
 *
 * 浮层不参与正文排版：默认贴在章节工具栏下方，可拖动、可收起；
 * 计时真相在主进程（tech §4）：这里只订阅 `rhythm:tick`，不做本地累加，
 * 因此切章、切视图、重开面板都不会让数字跳变。
 */
export function WritingHud({ workId, chapterId, focused }: WritingHudProps) {
  const rhythmSettings = useAppStore((state) => state.writingRhythm)
  const setWritingRhythm = useAppStore((state) => state.setWritingRhythm)
  const [snapshot, setSnapshot] = useState<RhythmSnapshot | null>(null)
  const [busy, setBusy] = useState(false)
  const [position, setPosition] = useState<HudPosition | null>(null)
  const lastWorkRef = useRef<string | null>(null)
  const rootRef = useRef<HTMLDivElement | null>(null)
  const positionRef = useRef<HudPosition | null>(null)
  const dragRef = useRef<{ dx: number; dy: number } | null>(null)

  useEffect(() => {
    const unsubscribe = window.stardraft.writing.onTick((next) => setSnapshot(next))
    return unsubscribe
  }, [])

  useEffect(() => {
    // 悬浮条只是显示层：关掉它也要照常计时（tech §8.2），所以这里不看 hud.enabled。
    // 会话只跟「作品」绑定：切章、切视图、切专注模式都不结束会话（PRD §2.4）。
    if (lastWorkRef.current === workId) return
    lastWorkRef.current = workId
    void window.stardraft.writing
      .beginSession(workId)
      .then((result) => {
        if (result.ok) setSnapshot(result.data)
      })
      .catch(() => undefined)
    // 这里刻意不 endSession：结束会话只由「离开作品」触发（WorkspacePage），
    // 否则切到设定页查资料、进专注模式再回来都会从零计时。
  }, [workId])

  useEffect(() => {
    // 换章要给主进程一次心跳，后续净增才落在新段上；会话与已有数字都不重置。
    if (lastWorkRef.current !== workId) return
    void window.stardraft.writing.heartbeat(workId, chapterId).catch(() => undefined)
  }, [workId, chapterId])

  const applyPosition = useCallback((next: HudPosition) => {
    const element = rootRef.current
    const clamped =
      element === null
        ? next
        : clampPosition(next, element.offsetWidth, element.offsetHeight)
    positionRef.current = clamped
    setPosition(clamped)
  }, [])

  /** 首次挂载与窗口变化时确定落点：优先用上次拖到的位置，否则贴章节工具栏下方。 */
  useLayoutEffect(() => {
    const element = rootRef.current
    if (element === null) return
    const stored = readStoredPosition()
    applyPosition(stored ?? defaultPosition(element))
  }, [applyPosition, rhythmSettings.hud.collapsed])

  useEffect(() => {
    function onResize(): void {
      const current = positionRef.current
      if (current !== null) applyPosition(current)
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [applyPosition])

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

  function onGripPointerDown(event: ReactPointerEvent<HTMLButtonElement>): void {
    const current = positionRef.current
    if (current === null) return
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    dragRef.current = { dx: event.clientX - current.x, dy: event.clientY - current.y }
  }

  function onGripPointerMove(event: ReactPointerEvent<HTMLButtonElement>): void {
    const drag = dragRef.current
    if (drag === null) return
    applyPosition({ x: event.clientX - drag.dx, y: event.clientY - drag.dy })
  }

  function onGripPointerUp(event: ReactPointerEvent<HTMLButtonElement>): void {
    if (dragRef.current === null) return
    dragRef.current = null
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
    const settled = positionRef.current
    if (settled !== null) {
      try {
        window.localStorage.setItem(HUD_POSITION_KEY, JSON.stringify(settled))
      } catch {
        // 存不下位置不影响计时与显示
      }
    }
  }

  const collapsed = rhythmSettings.hud.collapsed
  const seconds = hud?.effectiveSeconds ?? 0
  const rate = hud?.rate ?? null

  return (
    <div
      ref={rootRef}
      className={`writing-hud${collapsed ? ' writing-hud-collapsed' : ''}`}
      data-tour="writing-hud"
      style={
        position === null
          ? { visibility: 'hidden' }
          : { left: `${position.x}px`, top: `${position.y}px` }
      }
    >
      <button
        type="button"
        className="writing-hud-grip"
        aria-label="拖动写作悬浮条"
        title="按住可拖动"
        onPointerDown={onGripPointerDown}
        onPointerMove={onGripPointerMove}
        onPointerUp={onGripPointerUp}
        onPointerCancel={onGripPointerUp}
      >
        <GripVertical size={13} strokeWidth={1.5} />
      </button>

      <div className="writing-hud-main">
        <span className="writing-hud-item">
          <span className="writing-hud-label">本次</span>
          <strong className="writing-hud-value">{formatDuration(seconds)}</strong>
        </span>
        {!collapsed ? (
          <>
            <span className="writing-hud-item">
              <span className="writing-hud-label">速率</span>
              <strong className="writing-hud-value">{formatRate(rate)}</strong>
            </span>
            <span className="writing-hud-item">
              <span className="writing-hud-label">净增</span>
              <strong className="writing-hud-value">{hud === null ? '—' : `${hud.netChars} 字`}</strong>
            </span>
            <span className="writing-hud-state">{focused ? '正在计时' : '离开正文时不计时'}</span>
          </>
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
