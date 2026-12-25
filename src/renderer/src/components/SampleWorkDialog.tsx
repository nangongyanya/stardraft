import { useEffect, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { BookOpen, CopyPlus, X } from 'lucide-react'
import type { SampleWork } from '@core/sample-work'
import type { SettingEntityType } from '@shared/types'
import { useAppStore } from '../stores/appStore'

interface SampleWorkDialogProps {
  open: boolean
  onClose: () => void
  onCreated: (workId: string) => void
}

const SETTING_LABELS: Record<SettingEntityType, string> = { character: '人物', creature: '生物', location: '地点', faction: '势力', item: '物品', world_rule: '规则' }

function SampleDoc({ content }: { content: SampleWork['chapters'][number]['content'] }) {
  return <div className="sample-prose">{(content.content ?? []).map((paragraph, index) => <p key={index}>{(paragraph.content ?? []).map((node) => node.text).join('')}</p>)}</div>
}

export function SampleWorkDialog({ open, onClose, onCreated }: SampleWorkDialogProps) {
  const refreshWorks = useAppStore((state) => state.refreshWorks)
  const refreshToday = useAppStore((state) => state.refreshToday)
  const [sample, setSample] = useState<SampleWork | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!open) return
    setError(null)
    let active = true
    void window.stardraft.sample.get().then((result) => {
      if (!active) return
      if (result.ok) setSample(result.data)
      else setError(result.error.message)
    }).catch(() => { if (active) setError('无法读取内置示例，请重试。') })
    return () => { active = false }
  }, [open])

  async function copySample(): Promise<void> {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      const result = await window.stardraft.sample.create()
      if (!result.ok) {
        setError(result.error.message)
        return
      }
      await refreshWorks()
      await refreshToday()
      onCreated(result.data.work.id)
    } catch {
      setError('复制示例失败，请重试；没有创建不完整的作品。')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog.Root open={open} onOpenChange={(next) => { if (!next && !busy) onClose() }}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className="dialog-content sample-work-dialog" aria-describedby="sample-work-description">
          <div className="dialog-header">
            <div>
              <Dialog.Title className="dialog-title"><BookOpen size={20} strokeWidth={1.6} aria-hidden="true" style={{ verticalAlign: 'text-bottom', marginRight: 8 }} />示例作品 · 只读</Dialog.Title>
              <Dialog.Description id="sample-work-description" className="field-help">这是随应用附带的只读示例，不会占用你的作品、备份或写作统计；只有点「复制为我的作品」后才会进入作品列表。</Dialog.Description>
            </div>
            <Dialog.Close asChild><button type="button" className="icon-button" aria-label="关闭示例作品" disabled={busy}><X size={18} /></button></Dialog.Close>
          </div>
          {error !== null ? <p className="inline-error" role="alert">{error}</p> : null}
          {sample === null ? <div className="sample-loading" role="status">正在翻开示例…</div> : (
            <div className="sample-work-scroll">
              <div className="sample-cover">
                <span className="sample-badge">示例 · 只读</span>
                <h2>{sample.title}</h2>
                <p>{sample.synopsis}</p>
                <small>{sample.genre} · {sample.volumeTitle} · {sample.chapters.length} 章</small>
              </div>
              <section className="sample-section"><h3>作品大纲</h3><p className="sample-pre">{sample.workOutline}</p></section>
              <section className="sample-section"><h3>设定示例</h3><div className="sample-settings">{sample.settings.map((setting) => <div key={setting.name}><strong>{SETTING_LABELS[setting.type]} · {setting.name}</strong><p>{setting.summary}</p></div>)}</div></section>
              {sample.chapters.map((chapter) => (
                <article className="sample-chapter" key={chapter.title}>
                  <h3>{chapter.title}</h3>
                  <p className="sample-outline"><strong>章节大纲</strong>{' '}{chapter.outline}</p>
                  <SampleDoc content={chapter.content} />
                </article>
              ))}
            </div>
          )}
          <div className="sample-actions">
            <button type="button" className="btn btn-primary" disabled={busy || sample === null} onClick={() => void copySample()}><CopyPlus size={16} strokeWidth={1.6} aria-hidden="true" />{busy ? '正在复制…' : '复制为我的作品'}</button>
            <Dialog.Close asChild><button type="button" className="btn btn-secondary" disabled={busy}>关闭</button></Dialog.Close>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
