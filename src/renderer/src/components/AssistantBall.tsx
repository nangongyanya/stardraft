import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Sparkles } from 'lucide-react'

/**
 * 星尘助手的收起态入口：可拖动的悬浮球（v2.0）。
 *
 * 不占布局宽度，所以收起时正文 / 书库都是整幅；点开才把侧栏插到右侧一列。
 * 层级取 `--z-popover`，窄窗抽屉的遮罩（`--z-scrim`）盖在它上面。
 *
 * 拖过的位置只存本机（localStorage），属界面偏好、没有作品语义，不入库；
 * 换窗口大小后按 8px 边距夹回可视区，免得球被留在屏幕外找不回来。
 */
const POSITION_KEY = 'stardraft.assistant.ballPosition'
const BALL_SIZE = 48
const EDGE_MARGIN = 8
const DRAG_THRESHOLD = 4

interface BallPosition {
  right: number
  bottom: number
}

function readStoredPosition(): BallPosition | null {
  try {
    const raw = window.localStorage.getItem(POSITION_KEY)
    if (raw === null) return null
    const parsed = JSON.parse(raw) as { right?: unknown; bottom?: unknown }
    if (typeof parsed.right !== 'number' || typeof parsed.bottom !== 'number') return null
    if (!Number.isFinite(parsed.right) || !Number.isFinite(parsed.bottom)) return null
    return { right: parsed.right, bottom: parsed.bottom }
  } catch {
    return null
  }
}

function clampPosition(position: BallPosition): BallPosition {
  const maxRight = Math.max(EDGE_MARGIN, window.innerWidth - BALL_SIZE - EDGE_MARGIN)
  const maxBottom = Math.max(EDGE_MARGIN, window.innerHeight - BALL_SIZE - EDGE_MARGIN)
  return {
    right: Math.min(Math.max(position.right, EDGE_MARGIN), maxRight),
    bottom: Math.min(Math.max(position.bottom, EDGE_MARGIN), maxBottom),
  }
}

export function AssistantBall({ onOpen }: { onOpen: () => void }): React.JSX.Element {
  const [position, setPosition] = useState<BallPosition | null>(null)
  const [dragging, setDragging] = useState(false)
  const positionRef = useRef<BallPosition | null>(null)
  const dragRef = useRef<{
    pointerId: number
    startX: number
    startY: number
    startRight: number
    startBottom: number
    moved: boolean
  } | null>(null)
  // 拖完浏览器还会补一次 click：按时间戳吃掉紧跟其后的那一次，避免松手就弹侧栏。
  const lastDragEndRef = useRef(0)

  // pointerup 要拿最新落点，不能等渲染后的闭包。
  useLayoutEffect(() => {
    positionRef.current = position
  }, [position])

  // 按存档落位；窗口缩小后夹回可视区。
  useEffect(() => {
    const stored = readStoredPosition()
    if (stored !== null) setPosition(clampPosition(stored))
    const handleResize = (): void => {
      setPosition((current) => (current === null ? current : clampPosition(current)))
    }
    window.addEventListener('resize', handleResize)
    return () => window.removeEventListener('resize', handleResize)
  }, [])

  function handlePointerDown(event: React.PointerEvent<HTMLButtonElement>): void {
    if (event.button !== 0) return
    const rect = event.currentTarget.getBoundingClientRect()
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startRight: window.innerWidth - rect.right,
      startBottom: window.innerHeight - rect.bottom,
      moved: false,
    }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function handlePointerMove(event: React.PointerEvent<HTMLButtonElement>): void {
    const drag = dragRef.current
    if (drag === null || drag.pointerId !== event.pointerId) return
    const deltaX = event.clientX - drag.startX
    const deltaY = event.clientY - drag.startY
    if (!drag.moved && Math.hypot(deltaX, deltaY) < DRAG_THRESHOLD) return
    if (!drag.moved) {
      drag.moved = true
      setDragging(true)
    }
    setPosition(
      clampPosition({
        right: drag.startRight - deltaX,
        bottom: drag.startBottom - deltaY,
      }),
    )
  }

  function endDrag(event: React.PointerEvent<HTMLButtonElement>, cancelled: boolean): void {
    const drag = dragRef.current
    dragRef.current = null
    if (drag === null || drag.pointerId !== event.pointerId) return
    setDragging(false)
    if (!drag.moved) return
    lastDragEndRef.current = performance.now()
    const latest = positionRef.current
    if (cancelled || latest === null) return
    try {
      window.localStorage.setItem(POSITION_KEY, JSON.stringify(latest))
    } catch {
      // 存不进去就只在本次会话里生效，不影响打开助手。
    }
  }

  function handleClick(): void {
    if (performance.now() - lastDragEndRef.current < 300) return
    onOpen()
  }

  return (
    <button
      type="button"
      className={`agent-ball${dragging ? ' is-dragging' : ''}`}
      aria-label="打开星尘助手"
      title="星尘助手：说一句话就能建作品、写章节（可拖动）"
      style={position === null ? undefined : { right: `${position.right}px`, bottom: `${position.bottom}px` }}
      onClick={handleClick}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={(event) => endDrag(event, false)}
      onPointerCancel={(event) => endDrag(event, true)}
    >
      <Sparkles size={20} strokeWidth={1.6} aria-hidden="true" />
    </button>
  )
}
