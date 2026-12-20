import { useEffect, useState } from 'react'
import { BookOpen, GraduationCap, Keyboard, RefreshCw, ShieldCheck } from 'lucide-react'
import type { UpdateStatus } from '@shared/types'

interface HelpUpdateSettingsProps {
  version: string
  onOpenOnboarding: () => void
  onOpenSample: () => void
  onOpenShortcuts: () => void
}

function formatBytes(value: number | null): string | null {
  if (value === null) return null
  if (value < 1024 * 1024) return `${Math.max(1, Math.round(value / 1024))} KB`
  return `${(value / 1024 / 1024).toFixed(1)} MB`
}

export function HelpUpdateSettings({ version, onOpenOnboarding, onOpenSample, onOpenShortcuts }: HelpUpdateSettingsProps) {
  const [status, setStatus] = useState<UpdateStatus | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [localError, setLocalError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    const apply = (next: UpdateStatus): void => { if (active) setStatus(next) }
    const off = window.stardraft.updates.onEvent(apply)
    void window.stardraft.updates.status().then((result) => { if (active && result.ok) setStatus(result.data) }).catch(() => { if (active) setLocalError('无法读取更新状态，请重试。') })
    return () => { active = false; off() }
  }, [])

  async function action(kind: 'check' | 'download' | 'cancel' | 'install'): Promise<void> {
    if (busy !== null) return
    setBusy(kind)
    setLocalError(null)
    try {
      const call = kind === 'check' ? window.stardraft.updates.check() : kind === 'download' ? window.stardraft.updates.download() : kind === 'cancel' ? window.stardraft.updates.cancelDownload() : window.stardraft.updates.install()
      const result = await call
      if (result.ok) setStatus(result.data)
      else setLocalError(result.error.message)
    } catch {
      setLocalError('更新操作失败，请重试。')
    } finally {
      setBusy(null)
    }
  }

  const state = status?.state ?? 'idle'
  // Before status resolves, never claim an enabled build: default to a neutral
  // loading line instead of firing any IPC check automatically.
  return (
    <div className="help-update-settings">
      <section className="settings-section help-links-section">
        <h3 className="settings-section-title">帮助与示例</h3>
        <p className="settings-note">随时可以重新查看欢迎引导、只读示例和当前快捷键；这些内容都在本地，不会联网。</p>
        <div className="help-link-grid">
          <button type="button" className="help-link-card" onClick={onOpenOnboarding}><GraduationCap size={20} strokeWidth={1.5} aria-hidden="true" /><span><strong>欢迎引导</strong><small>本地优先、开始写、备份与按自己的节奏</small></span></button>
          <button type="button" className="help-link-card" onClick={onOpenSample}><BookOpen size={20} strokeWidth={1.5} aria-hidden="true" /><span><strong>查看示例作品</strong><small>只读预览《雪落之夜》，不会写入作品列表或统计</small></span></button>
          <button type="button" className="help-link-card" onClick={onOpenShortcuts}><Keyboard size={20} strokeWidth={1.5} aria-hidden="true" /><span><strong>快捷键帮助 · F1</strong><small>保存、搜索、专注写作、关闭最上层弹窗与撤销</small></span></button>
        </div>
      </section>

      <section className="settings-section update-section">
        <div className="update-heading">
          <div><h3 className="settings-section-title">版本与更新</h3><p className="settings-note">当前版本 <strong>{status?.currentVersion ?? version}</strong> · Windows x64</p></div>
          {state === 'idle' || state === 'latest' || state === 'available' || state === 'error' ? <button type="button" className="btn btn-secondary btn-small" disabled={busy !== null} onClick={() => void action('check')}><RefreshCw size={15} strokeWidth={1.6} aria-hidden="true" />{state === 'error' && status?.availableVersion === null ? '重试检查' : '检查更新'}</button> : null}
        </div>
        {status === null ? <p className="field-help" role="status">正在读取更新状态…</p> : state === 'disabled' ? (
          <div className="update-state update-disabled"><ShieldCheck size={18} strokeWidth={1.5} aria-hidden="true" /><p>此构建未启用应用内自动更新，不会发出更新请求。如需新版安装包，请从开源仓库的发布渠道手动获取。</p></div>
        ) : state === 'checking' ? <p className="update-state" role="status">正在检查更新…</p> : state === 'latest' ? <p className="update-state" role="status">已是最新版本，可以安心继续写。</p> : state === 'available' && status?.availableVersion ? (
          <div className="update-state update-available">
            <div><strong>发现新版本 {status.availableVersion}</strong><p className="field-help">下载前不会自动安装，也不会打断写作。</p></div>
            {status.releaseNotes ? <pre className="update-notes">{status.releaseNotes}</pre> : null}
            <div className="update-meta">{status.releaseDate ? <span>发布日期：{status.releaseDate}</span> : null}{formatBytes(status.sizeBytes) ? <span>更新包约 {formatBytes(status.sizeBytes)}</span> : null}</div>
            <div className="update-actions"><button type="button" className="btn btn-primary" disabled={busy !== null} onClick={() => void action('download')}>{busy === 'download' ? '正在开始…' : '下载更新'}</button><span className="field-help">只有点击下载才会获取更新包。</span></div>
          </div>
        ) : state === 'downloading' ? (
          <div className="update-state update-downloading"><strong>正在下载更新 {status?.availableVersion}</strong><div className="update-progress" role="progressbar" aria-label="更新下载进度" aria-valuemin={0} aria-valuemax={100} aria-valuenow={status?.progress ?? 0}><div className="update-progress-fill" style={{ width: `${status?.progress ?? 0}%` }} /></div><p className="field-help">{status?.progress ?? 0}% · 可继续写作或稍后回来查看。</p><button type="button" className="btn btn-secondary btn-small" disabled={busy !== null} onClick={() => void action('cancel')}>{busy === 'cancel' ? '正在取消…' : '取消下载'}</button></div>
        ) : state === 'downloaded' ? (
          <div className="update-state update-downloaded"><strong>更新 {status?.availableVersion} 已下载完成</strong><p className="field-help">重启前会先按现有保存保护处理未保存内容；保存失败或取消确认时不会退出。也可以稍后从本页再安装。</p><div className="update-actions"><button type="button" className="btn btn-primary" disabled={busy !== null} onClick={() => void action('install')}>{busy === 'install' ? '正在准备重启…' : '重启并安装'}</button><button type="button" className="btn btn-secondary" disabled={busy !== null} onClick={() => { setLocalError(null) }}>稍后</button></div></div>
        ) : (
          <div className="update-state update-error"><strong>更新未完成</strong><p role="alert">{status?.error?.message ?? localError ?? '检查或下载更新失败，请重试。'}</p>{status?.availableVersion ? <button type="button" className="btn btn-secondary btn-small" disabled={busy !== null} onClick={() => void action('download')}>重试下载</button> : null}</div>
        )}
        {localError !== null && state !== 'error' ? <p className="inline-error" role="alert">{localError}</p> : null}
      </section>
    </div>
  )
}
