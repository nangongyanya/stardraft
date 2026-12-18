import { useRef } from 'react'
import * as AlertDialog from '@radix-ui/react-alert-dialog'

interface CloseFailureDialogProps {
  open: boolean
  error: string | null
  busy: boolean
  onRetry: () => void
  onCancel: () => void
  onDiscard: () => void
}

function cleanReason(error: string | null): string {
  const reason = error?.trim() || '无法写入作品数据'
  return reason.replace(/[。.!！]+$/u, '')
}

export function CloseFailureDialog({
  open,
  error,
  busy,
  onRetry,
  onCancel,
  onDiscard,
}: CloseFailureDialogProps) {
  const retryRef = useRef<HTMLButtonElement>(null)

  return (
    <AlertDialog.Root
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !busy) onCancel()
      }}
    >
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="dialog-overlay" />
        <AlertDialog.Content
          className="dialog-content dialog-small"
          onOpenAutoFocus={(event) => {
            event.preventDefault()
            retryRef.current?.focus()
          }}
          onEscapeKeyDown={(event) => {
            event.preventDefault()
            if (!busy) onCancel()
          }}
        >
          <AlertDialog.Title className="dialog-title">无法保存修改</AlertDialog.Title>
          <AlertDialog.Description className="dialog-description">
            关闭前保存失败：{cleanReason(error)}。以下修改尚未保存。
          </AlertDialog.Description>
          <div className="dialog-actions close-failure-actions">
            <button
              type="button"
              className="btn btn-danger-text"
              disabled={busy}
              onClick={onDiscard}
            >
              放弃未保存修改并关闭
            </button>
            <div className="close-failure-safe">
              <button type="button" className="btn btn-secondary" disabled={busy} onClick={onCancel}>
                取消关闭
              </button>
              <button ref={retryRef} type="button" className="btn btn-primary" disabled={busy} onClick={onRetry}>
                {busy ? '正在重试…' : '重试'}
              </button>
            </div>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  )
}
