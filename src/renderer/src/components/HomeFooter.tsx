import { useState } from 'react'
import { Check, Coffee, Copy, ExternalLink, GitBranch } from 'lucide-react'
import {
  OPEN_SOURCE_REPOSITORIES,
  OPEN_SOURCE_REPOSITORY_DESCRIPTION,
  SPONSOR_ALIPAY_ALT,
  SPONSOR_ALIPAY_CAPTION,
  SPONSOR_ALIPAY_LABEL,
  SPONSOR_BODY_LINES,
  SPONSOR_DISCLOSURE,
  SPONSOR_SUMMARY,
  SPONSOR_TITLE,
  SPONSOR_WECHAT_ALT,
  SPONSOR_WECHAT_CAPTION,
  SPONSOR_WECHAT_LABEL,
} from '@core/home-content'
import type { RepositoryChannel } from '@core/home-content'
import { copyText } from '../lib/clipboard'
import alipayImage from '../assets/sponsor/sponsor-alipay.jpg'
import wechatImage from '../assets/sponsor/sponsor-wechat.png'

export function HomeFooter() {
  const [copiedChannel, setCopiedChannel] = useState<RepositoryChannel | null>(null)
  const [sponsorOpen, setSponsorOpen] = useState(true)
  const [openError, setOpenError] = useState<string | null>(null)
  const [openNotice, setOpenNotice] = useState<string | null>(null)

  async function openRepository(channel: RepositoryChannel, url: string): Promise<void> {
    setOpenError(null)
    setOpenNotice(null)
    try {
      const result = await window.stardraft.app.openRepository(channel)
      if (!result.ok) setOpenError(`${result.error.message} 请手动复制地址：${url}`)
      else setOpenNotice('已请求系统默认浏览器打开仓库。若浏览器没有弹出，请点击「复制地址」后粘贴到浏览器。')
    } catch {
      setOpenError(`无法打开浏览器，请手动复制地址：${url}`)
    }
  }

  async function copyRepository(channel: RepositoryChannel, url: string): Promise<void> {
    const ok = await copyText(url)
    setCopiedChannel(ok ? channel : null)
    if (ok) {
      setOpenError(null)
      setOpenNotice(null)
    }
  }

  return (
    <footer className="home-footer" aria-label="开源与赞助">
      <div className="repo-list">
        <div className="repo-row-head">
          <span className="repo-row-icon" aria-hidden="true"><GitBranch size={18} strokeWidth={1.5} /></span>
          <strong>{OPEN_SOURCE_REPOSITORY_DESCRIPTION}</strong>
        </div>
        {OPEN_SOURCE_REPOSITORIES.map((repo) => (
          <div className="repo-row" key={repo.channel}>
            <div className="repo-row-copy">
              <div>
                <strong>{repo.platform}</strong>
                <p className="repo-row-url"><span className="repo-row-label">源码仓库</span> <code>{repo.shortLabel}</code></p>
              </div>
            </div>
            <div className="repo-row-actions">
              <button type="button" className="btn btn-secondary btn-small" aria-label={`在浏览器打开 ${repo.platform}`} onClick={() => void openRepository(repo.channel, repo.url)}><ExternalLink size={15} strokeWidth={1.5} aria-hidden="true" />在浏览器打开</button>
              <button type="button" className="btn btn-ghost btn-small" aria-label={`${copiedChannel === repo.channel ? '已复制' : '复制'} ${repo.platform} 地址`} onClick={() => void copyRepository(repo.channel, repo.url)}>{copiedChannel === repo.channel ? <Check size={15} strokeWidth={1.5} aria-hidden="true" /> : <Copy size={15} strokeWidth={1.5} aria-hidden="true" />}{copiedChannel === repo.channel ? '已复制地址' : '复制地址'}</button>
            </div>
          </div>
        ))}
      </div>
      <span className="sr-only" role="status" aria-live="polite">{copiedChannel !== null ? '已复制仓库地址' : ''}</span>
      {openError !== null ? <p className="inline-error" role="alert">{openError}</p> : null}
      {openNotice !== null ? <p className="inline-notice repo-open-notice" role="status">{openNotice}</p> : null}

      <details className="sponsor-panel" open={sponsorOpen} onToggle={(event) => setSponsorOpen(event.currentTarget.open)}>
        <summary>
          <span className="sponsor-summary-icon" aria-hidden="true"><Coffee size={18} strokeWidth={1.5} /></span>
          <span className="sponsor-summary-copy"><strong>{SPONSOR_TITLE}</strong><small>{SPONSOR_SUMMARY}</small></span>
          <span className="sponsor-summary-hint">{sponsorOpen ? '收起' : '展开看看'}</span>
        </summary>
        <div className="sponsor-panel-body">
          <div className="sponsor-lead">{SPONSOR_BODY_LINES.map((line) => <p key={line}>{line}</p>)}</div>
          <div className="sponsor-qr-grid">
            <figure className="sponsor-qr-card">
              <img src={alipayImage} alt={SPONSOR_ALIPAY_ALT} draggable={false} />
              <figcaption><strong>{SPONSOR_ALIPAY_LABEL}</strong><span>{SPONSOR_ALIPAY_CAPTION}</span></figcaption>
            </figure>
            <figure className="sponsor-qr-card">
              <img src={wechatImage} alt={SPONSOR_WECHAT_ALT} draggable={false} />
              <figcaption><strong>{SPONSOR_WECHAT_LABEL}</strong><span>{SPONSOR_WECHAT_CAPTION}</span></figcaption>
            </figure>
          </div>
          <p className="sponsor-disclosure">{SPONSOR_DISCLOSURE}</p>
        </div>
      </details>
    </footer>
  )
}
