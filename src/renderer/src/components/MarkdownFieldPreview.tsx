import { useState, type ReactNode } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { Eye, EyeOff, X } from 'lucide-react'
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

/** 「预览」按钮 + 只读弹窗：窄表单字段用。 */
export function MarkdownPreviewButton({
  source,
  title,
  disabled = false,
  className = 'btn btn-ghost btn-small',
}: MarkdownPreviewButtonProps) {
  const [open, setOpen] = useState(false)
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
          <Dialog.Content className="dialog-content dialog-medium md-preview-dialog" aria-label={`预览：${title}`}>
            <div className="dialog-header">
              <div>
                <Dialog.Title className="dialog-title">预览 · {title}</Dialog.Title>
                <p className="dialog-description">按 Markdown 渲染当前内容，只读，不改动字段里的原文。</p>
              </div>
              <Dialog.Close asChild>
                <button type="button" className="icon-button" aria-label="关闭预览">
                  <X size={18} strokeWidth={1.6} />
                </button>
              </Dialog.Close>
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
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  )
}
