import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { TourProgressDto } from '@shared/types'
import {
  nextStepIndex,
  prevStepIndex,
  progressLabel,
  tourSteps,
  type TourAction,
  type TourId,
} from '@core/tour-steps'

interface Rect {
  top: number
  left: number
  width: number
  height: number
}

interface TourOverlayProps {
  tour: TourId
  progress: TourProgressDto
  /** 推进 / 回退 / 关闭时把完整进度交回上层落库。 */
  onProgress: (progress: TourProgressDto) => void
  /** 本次引导走到头（走完 / 跳过）才关闭；推进不关闭，重看时也能继续。 */
  onFinish: () => void
  /** 执行本步动作；返回错误文案表示失败（可重试）。 */
  onAction: (action: TourAction) => Promise<string | null>
}

const BUBBLE_WIDTH = 340
const BUBBLE_GAP = 12

/**
 * 新手引导浮层（v1.6 design §8 / §9）。
 *
 * 只挡屏幕边缘的点击，锚点元素本身保持可操作 —— 「帮我填好」之后用户要能
 * 直接改表单。锚点缺失时退化成屏幕居中的卡片，**不铺遮罩**：有的步骤要用户
 * 先切到目标面板（大纲、设定）锚点才会出现，铺满遮罩会把引导锁死在自己身上。
 */
export function TourOverlay({
  tour,
  progress,
  onProgress,
  onFinish,
  onAction,
}: TourOverlayProps) {
  const steps = useMemo(() => tourSteps(tour), [tour])
  const index = Math.min(progress.stepIndex, steps.length - 1)
  const step = steps[index]
  const [rect, setRect] = useState<Rect | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [host, setHost] = useState<HTMLElement | null>(null)
  const bubbleRef = useRef<HTMLDivElement | null>(null)

  // 有模态框打开时把气泡挂进对话框内部（紧跟标题栏）：Radix 会给对话框以外的
  // 节点打 aria-hidden，挂在 body 或遮罩上都会被读屏吞掉；挂在内部则既能读、
  // 又不会被 focus trap 挡住，且不覆盖表单字段。
  useEffect(() => {
    const find = (): void => {
      setHost(document.querySelector<HTMLElement>('.dialog-content[data-state="open"], .dialog-content'))
    }
    find()
    const observer = new MutationObserver(find)
    observer.observe(document.body, { childList: true, subtree: true })
    return () => observer.disconnect()
  }, [])

  const dockRef = useRef<HTMLDivElement | null>(null)
  // portal 只能追加到容器末尾，这里把它挪到对话框标题栏下面，贴近表单。
  useLayoutEffect(() => {
    const node = dockRef.current
    const parent = node?.parentElement ?? null
    if (node === null || parent === null) return
    const header = parent.querySelector('.dialog-header')
    if (header !== null && header.nextSibling !== node) {
      parent.insertBefore(node, header.nextSibling)
    }
  }, [host, index])

  const measure = useCallback(() => {
    if (step.anchor === null) {
      setRect(null)
      return
    }
    const target = document.querySelector(`[data-tour="${step.anchor}"]`)
    if (target === null) {
      setRect(null)
      return
    }
    const box = target.getBoundingClientRect()
    setRect({ top: box.top, left: box.left, width: box.width, height: box.height })
  }, [step.anchor])

  useEffect(() => {
    // 切步瞬间锚点可能还没渲染出来（第 3/4/5 步要先切面板）：先按 100ms 密集重测，
    // 1.6 秒后回到 400ms 常规轮询，避免气泡在中间先停一下再跳过去。
    measure()
    const fast = window.setInterval(measure, 100)
    const settle = window.setTimeout(() => window.clearInterval(fast), 1600)
    const slow = window.setInterval(measure, 400)
    window.addEventListener('resize', measure)
    window.addEventListener('scroll', measure, true)
    return () => {
      window.clearInterval(fast)
      window.clearTimeout(settle)
      window.clearInterval(slow)
      window.removeEventListener('resize', measure)
      window.removeEventListener('scroll', measure, true)
    }
  }, [measure, index])

  useEffect(() => {
    setError(null)
    bubbleRef.current?.focus()
  }, [index])

  const isLast = nextStepIndex(tour, index) === null

  async function runAction(action: TourAction): Promise<boolean> {
    if (busy) return false
    setBusy(true)
    setError(null)
    try {
      const message = await onAction(action)
      if (message !== null) {
        setError(message)
        return false
      }
      return true
    } catch {
      setError('这一步没能完成，可以点「重试」。')
      return false
    } finally {
      setBusy(false)
    }
  }

  function advance(): void {
    if (isLast) {
      onProgress({ completed: true, stepIndex: index })
      onFinish()
      return
    }
    // 推进不清 completed：重看时浮层里点下一步不能把「已看完」写回未看完，
    // 否则关掉浮层后首启逻辑会当成没走过又自动弹一次。
    onProgress({ completed: progress.completed, stepIndex: nextStepIndex(tour, index) ?? index })
  }

  function goBack(): void {
    onProgress({ completed: progress.completed, stepIndex: prevStepIndex(index) })
  }

  const position = bubblePosition(rect)
  const docked = host !== null

  // 没有模态框：整层挂到 body，靠 spotlight 指出锚点；
  // 有模态框（第 2 步的新建作品）：气泡停靠在对话框右下角，跟着对话框走。
  return createPortal(
    <div className={docked ? 'tour-dock' : 'tour-layer'} role="presentation" ref={docked ? dockRef : undefined}>
      {docked || rect === null ? null : (
        <div
          className="tour-spotlight"
          aria-hidden="true"
          style={{
            top: rect.top - 6,
            left: rect.left - 6,
            width: rect.width + 12,
            height: rect.height + 12,
          }}
        />
      )}

      <div
        ref={bubbleRef}
        className={`tour-bubble${docked ? ' tour-bubble-docked' : rect === null ? ' tour-bubble-centered' : ''}`}
        style={docked || rect === null ? undefined : position}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-title"
        aria-describedby="tour-body"
        tabIndex={-1}
        onKeyDown={(event) => {
          // design §8.7：Esc = 跳过，焦点在气泡本身时 Enter = 主按钮。
          if (event.key === 'Escape') {
            event.preventDefault()
            onProgress({ completed: true, stepIndex: index })
            onFinish()
            return
          }
          if (event.key === 'Enter' && event.target === bubbleRef.current) {
            event.preventDefault()
            advance()
          }
        }}
      >
        <div className="tour-bubble-head">
          <span className="tour-progress" aria-hidden="true">
            {progressLabel(tour, index)}
          </span>
          <span className="sr-only" aria-live="polite">
            {`第 ${index + 1} 步，共 ${steps.length} 步`}
          </span>
          <button
            type="button"
            className="tour-skip"
            onClick={() => {
              onProgress({ completed: true, stepIndex: index })
              onFinish()
            }}
          >
            跳过引导
          </button>
        </div>
        <h2 id="tour-title" className="tour-title">
          {step.title}
        </h2>
        <p id="tour-body" className="tour-body">
          {step.body}
        </p>

        {error !== null ? (
          <p className="field-error" role="alert">
            {error}
          </p>
        ) : null}

        <div className="tour-actions">
          {index > 0 ? (
            <button type="button" className="btn btn-ghost btn-small" onClick={goBack}>
              上一步
            </button>
          ) : null}
          {step.secondary !== null && step.action !== null ? (
            <button
              type="button"
              className="btn btn-secondary btn-small"
              disabled={busy}
              onClick={() => void runAction(step.action as TourAction)}
            >
              {error === null ? step.secondary : '重试'}
            </button>
          ) : null}
          <button type="button" className="btn btn-primary btn-small" onClick={advance}>
            {step.primary}
          </button>
        </div>
      </div>
    </div>,
    docked && host !== null ? host : document.body,
  )
}

function bubblePosition(rect: Rect | null): React.CSSProperties {
  if (rect === null) {
    return {}
  }
  const viewportWidth = window.innerWidth
  const viewportHeight = window.innerHeight
  const left = Math.min(Math.max(BUBBLE_GAP, rect.left + rect.width / 2 - BUBBLE_WIDTH / 2), viewportWidth - BUBBLE_WIDTH - BUBBLE_GAP)
  const belowTop = rect.top + rect.height + BUBBLE_GAP
  const fitsBelow = belowTop + 240 < viewportHeight
  const top = fitsBelow ? belowTop : Math.max(BUBBLE_GAP, rect.top - 240)
  return { top, left, width: BUBBLE_WIDTH }
}
