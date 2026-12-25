import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { Eye, EyeOff, Maximize2, Minimize2, X } from 'lucide-react'
import { MarkdownPreview } from '../lib/markdown/tokens'

interface MarkdownSplitToggleProps {
  open: boolean
  onToggle: () => void
  disabled?: boolean
}

/** 「预览」开关：宽字段用，就地展开右侧渲染栏。 */
export function MarkdownSplitToggle({ open, onToggle, disabled = false }: MarkdownSplitToggleProps) {
  return (
    <button
      type="button"
      className="btn btn-ghost btn-small"
      aria-pressed={open}
      disabled={disabled}
      onClick={onToggle}
    >
      {open ? <EyeOff size={14} strokeWidth={1.6} aria-hidden="true" /> : <Eye size={14} strokeWidth={1.6} aria-hidden="true" />}
      {open ? '收起预览' : '预览'}
    </button>
  )
}

interface MarkdownSplitPaneProps {
  open: boolean
  source: string
  label: string
}

/** 分屏右栏：只读渲染 Markdown，不改写字段内容。 */
export function MarkdownSplitPane({ open, source, label }: MarkdownSplitPaneProps): ReactNode {
  if (!open) return null
  return (
    <div className="md-split-pane" role="region" aria-label={label}>
      <MarkdownPreview source={source} />
    </div>
  )
}

interface MarkdownPreviewButtonProps {
  source: string
  title: string
  disabled?: boolean
  className?: string
}

/** 预览框的最小尺寸，再小就没法读了。 */
const PREVIEW_MIN_WIDTH = 480
const PREVIEW_MIN_HEIGHT = 360

function clampPreviewSize(width: number, height: number): { width: number; height: number } {
  const maxWidth = Math.max(PREVIEW_MIN_WIDTH, window.innerWidth - 32)
  const maxHeight = Math.max(PREVIEW_MIN_HEIGHT, window.innerHeight - 64)
  return {
    width: Math.round(Math.min(Math.max(width, PREVIEW_MIN_WIDTH), maxWidth)),
    height: Math.round(Math.min(Math.max(height, PREVIEW_MIN_HEIGHT), maxHeight)),
  }
}

/**
 * 「预览」按钮 + 只读弹窗：窄表单字段用。
 *
 * 弹窗可以拖右下角改大小，也可以一键全屏：长摘要/详细描述在默认尺寸里读不全。
 * 尺寸只作用于本次打开，不落库——下次打开回到默认大小。
 */
export function MarkdownPreviewButton({
  source,
  title,
  disabled = false,
  className = 'btn btn-ghost btn-small',
}: MarkdownPreviewButtonProps) {
  const [open, setOpen] = useState(false)
  const [size, setSize] = useState<{ width: number; height: number } | null>(null)
  const [expanded, setExpanded] = useState(false)
  const contentRef = useRef<HTMLDivElement | null>(null)
  const dragRef = useRef<{ startX: number; startY: number; width: number; height: number } | null>(null)

  useEffect(() => {
    if (open) return
    // 关掉就复位，避免下次打开还停在上一份内容调过的大小。
    setSize(null)
    setExpanded(false)
    dragRef.current = null
  }, [open])

  function onResizeStart(event: ReactPointerEvent<HTMLButtonElement>): void {
    const rect = contentRef.current?.getBoundingClientRect()
    if (rect === undefined) return
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    dragRef.current = { startX: event.clientX, startY: event.clientY, width: rect.width, height: rect.height }
  }

  function onResizeMove(event: ReactPointerEvent<HTMLButtonElement>): void {
    const drag = dragRef.current
    if (drag === null) return
    // 弹窗是居中的：宽度每加 1px，右边缘只外扩 0.5px，所以按 2 倍跟随指针。
    setSize(
      clampPreviewSize(
        drag.width + (event.clientX - drag.startX) * 2,
        drag.height + (event.clientY - drag.startY) * 2,
      ),
    )
  }

  function onResizeEnd(event: ReactPointerEvent<HTMLButtonElement>): void {
    if (dragRef.current === null) return
    dragRef.current = null
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
  }

  const dimensionStyle = expanded
    ? { width: 'calc(100vw - 24px)', height: 'calc(100vh - 48px)' }
    : size === null
      ? undefined
      : { width: `${size.width}px`, height: `${size.height}px` }

  return (
    <>
      <button
        type="button"
        className={className}
        aria-haspopup="dialog"
        disabled={disabled}
        onClick={() => setOpen(true)}
      >
        <Eye size={14} strokeWidth={1.6} aria-hidden="true" />
        预览
      </button>
      <Dialog.Root open={open} onOpenChange={(next) => (next ? undefined : setOpen(false))}>
        <Dialog.Portal>
          <Dialog.Overlay className="dialog-overlay" />
          <Dialog.Content
            ref={contentRef}
            className={`dialog-content dialog-medium md-preview-dialog${expanded ? ' is-expanded' : ''}`}
            style={dimensionStyle}
            aria-label={`预览：${title}`}
          >
            <div className="dialog-header">
              <div>
                <Dialog.Title className="dialog-title">预览 · {title}</Dialog.Title>
                <p className="dialog-description">按 Markdown 渲染当前内容，只读，不改动字段里的原文。</p>
              </div>
              <div className="md-preview-actions">
                <button
                  type="button"
                  className="icon-button-sm"
                  aria-label={expanded ? '退出全屏预览' : '全屏预览'}
                  onClick={() => setExpanded((next) => !next)}
                >
                  {expanded ? <Minimize2 size={15} strokeWidth={1.6} /> : <Maximize2 size={15} strokeWidth={1.6} />}
                </button>
                <Dialog.Close asChild>
                  <button type="button" className="icon-button" aria-label="关闭预览">
                    <X size={18} strokeWidth={1.6} />
                  </button>
                </Dialog.Close>
              </div>
            </div>
            <div className="md-preview-dialog-body">
              {source.trim() === '' ? <p className="md-preview-empty">这个字段还没有内容。</p> : <MarkdownPreview source={source} />}
            </div>
            <div className="dialog-actions">
              <Dialog.Close asChild>
                <button type="button" className="btn btn-primary btn-small">
                  关闭
                </button>
              </Dialog.Close>
            </div>
            {expanded ? null : (
              <button
                type="button"
                className="md-preview-resize"
                aria-label="拖动调整预览大小"
                onPointerDown={onResizeStart}
                onPointerMove={onResizeMove}
                onPointerUp={onResizeEnd}
                onPointerCancel={onResizeEnd}
              />
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  )
}
