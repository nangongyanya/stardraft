import * as Dialog from '@radix-ui/react-dialog'
import { Keyboard, X } from 'lucide-react'
import { SHORTCUT_HELP_ITEMS } from '@core/shortcuts'

interface ShortcutHelpDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function ShortcutHelpDialog({ open, onOpenChange }: ShortcutHelpDialogProps) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className="dialog-content shortcut-help-dialog" aria-describedby="shortcut-help-description">
          <div className="dialog-header">
            <div>
              <Dialog.Title className="dialog-title"><Keyboard size={20} strokeWidth={1.6} aria-hidden="true" style={{ verticalAlign: 'text-bottom', marginRight: 8 }} />快捷键帮助</Dialog.Title>
              <Dialog.Description id="shortcut-help-description" className="field-help">以下是当前版本实际可用的快捷键；输入法组合输入期间不会触发帮助键。</Dialog.Description>
            </div>
            <Dialog.Close asChild><button type="button" className="icon-button" aria-label="关闭快捷键帮助"><X size={18} /></button></Dialog.Close>
          </div>
          <div className="shortcut-help-table-wrap">
            <table className="shortcut-help-table">
              <thead><tr><th scope="col">动作</th><th scope="col">快捷键</th><th scope="col">适用位置</th><th scope="col">说明</th></tr></thead>
              <tbody>
                {SHORTCUT_HELP_ITEMS.map((item) => (
                  <tr key={item.id}>
                    <th scope="row">{item.action}</th>
                    <td><span className="shortcut-keys">{item.keys.map((key) => <kbd key={key}>{key}</kbd>)}</span></td>
                    <td>{item.scope}</td>
                    <td>{item.note ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
