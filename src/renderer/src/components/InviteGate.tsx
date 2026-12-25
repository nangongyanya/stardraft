import { useState } from 'react'
import { KeyRound, Sparkles } from 'lucide-react'
import inviteQr from '../assets/sponsor/invite-qrcode.png'

/**
 * 邀请码激活窗口（所有者定案：没输对就进不到书库）。
 *
 * 校验在主进程做（`app.redeemInvite`），这里只管收码、报错和给「怎么拿码」的去处。
 * 不提供关闭按钮：要么输对，要么关掉应用。
 */
export function InviteGate({
  onSubmit,
}: {
  /** 返回错误文案；通过时返回 null（上层会切换成书库）。 */
  onSubmit: (code: string) => Promise<string | null>
}): React.JSX.Element {
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (): Promise<void> => {
    if (busy) return
    const value = code.trim()
    if (value === '') {
      setError('请先填邀请码。')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const failure = await onSubmit(value)
      if (failure !== null) setError(failure)
    } catch {
      setError('激活没有成功，请重试。')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="app-page invite-page" role="dialog" aria-modal="true" aria-label="输入邀请码">
      <div className="invite-card">
        <div className="invite-head">
          <span className="invite-mark" aria-hidden="true">
            <Sparkles size={18} strokeWidth={1.6} />
          </span>
          <div>
            <h1 className="invite-title">欢迎使用星尘手稿</h1>
            <p className="invite-sub">这是内测版本，第一次打开要先输入邀请码。</p>
          </div>
        </div>

        <label className="invite-field">
          <span className="invite-label">邀请码</span>
          <input
            className="input"
            type="text"
            value={code}
            autoFocus
            autoComplete="off"
            spellCheck={false}
            placeholder="填你拿到的邀请码"
            maxLength={64}
            aria-invalid={error !== null}
            onChange={(event) => {
              setCode(event.target.value)
              if (error !== null) setError(null)
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                event.preventDefault()
                void submit()
              }
            }}
          />
        </label>

        {error === null ? null : (
          <p className="invite-error" role="alert">
            {error}
          </p>
        )}

        <button type="button" className="btn btn-primary invite-submit" disabled={busy} onClick={() => void submit()}>
          <KeyRound size={16} strokeWidth={1.6} />
          {busy ? '正在核对…' : '进入'}
        </button>

        <div className="invite-help">
          <p className="invite-help-title">还没有邀请码？</p>
          <p className="invite-help-text">
            关注「星尘手稿」公众号，发送「邀请码」即可获取。
          </p>
          <img className="invite-qr" src={inviteQr} alt="「星尘手稿」公众号二维码，扫码关注后发送「邀请码」" />
        </div>
      </div>
    </div>
  )
}
