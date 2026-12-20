import * as Dialog from '@radix-ui/react-dialog'
import { BookOpen, Feather, HardDrive, Keyboard, ShieldCheck, X } from 'lucide-react'

interface OnboardingDialogProps {
  open: boolean
  onSkip: () => void
  onNewWork: () => void
  onSample: () => void
  onShortcuts: () => void
}

const STEPS = [
  { icon: HardDrive, title: '本地优先', body: '稿件保存在这台电脑，不需要账号，默认不上传。可在设置查看数据目录与备份。' },
  { icon: Feather, title: '开始写', body: '新建作品，或用只读示例看看一本书如何组织；示例不会占用你的作品与统计。' },
  { icon: ShieldCheck, title: '不怕写坏', body: '自动保存、快照、回收站与备份能帮你找回；退出前仍会保护未保存内容。' },
  { icon: BookOpen, title: '按自己的节奏', body: '引导可跳过，不采集遥测；之后可在「设置 → 帮助与更新」重新打开。' },
]

export function OnboardingDialog({ open, onSkip, onNewWork, onSample, onShortcuts }: OnboardingDialogProps) {
  return (
    <Dialog.Root open={open} onOpenChange={(next) => { if (!next) onSkip() }}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className="dialog-content onboarding-dialog" aria-describedby="onboarding-description">
          <div className="dialog-header">
            <div>
              <Dialog.Title className="dialog-title">欢迎来到星尘手稿</Dialog.Title>
              <Dialog.Description id="onboarding-description" className="onboarding-description">一张不长的小地图：本地写作、找得回、按你的节奏开始。</Dialog.Description>
            </div>
            <Dialog.Close asChild><button type="button" className="icon-button" aria-label="关闭欢迎引导"><X size={18} /></button></Dialog.Close>
          </div>
          <div className="onboarding-steps">
            {STEPS.map(({ icon: Icon, title, body }) => (
              <section className="onboarding-step" key={title}>
                <span className="onboarding-step-icon" aria-hidden="true"><Icon size={21} strokeWidth={1.5} /></span>
                <div><h3>{title}</h3><p>{body}</p></div>
              </section>
            ))}
          </div>
          <div className="onboarding-actions">
            <button type="button" className="btn btn-primary" onClick={onNewWork}><Feather size={16} strokeWidth={1.6} aria-hidden="true" />新建作品</button>
            <button type="button" className="btn btn-secondary" onClick={onSample}><BookOpen size={16} strokeWidth={1.6} aria-hidden="true" />查看只读示例</button>
            <button type="button" className="btn btn-secondary" onClick={onShortcuts}><Keyboard size={16} strokeWidth={1.6} aria-hidden="true" />查看快捷键</button>
            <button type="button" className="btn btn-ghost onboarding-skip" onClick={onSkip}>先随便逛逛</button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
