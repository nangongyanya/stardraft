import { useState } from 'react'
import { Check, Copy } from 'lucide-react'
import type { AgentMessageView } from '@shared/agent'
import { MarkdownPreview } from '../lib/markdown/tokens'

/**
 * 一条消息（design §4.1）。
 *
 * 不用头像：用户消息右对齐、助手消息左侧 3px 竖线 + 角色小字。
 * 助手正文走轻量 Markdown（只渲染段落/列表/行内代码/粗体，沿用预览管的词法器）。
 */
export function AssistantMessage({ message }: { message: AgentMessageView }): React.JSX.Element {
  const [copied, setCopied] = useState(false)
  const mine = message.role === 'user'

  const copy = async (): Promise<void> => {
    try {
      const result = await window.stardraft.app.copyText(message.content)
      setCopied(result.ok)
      window.setTimeout(() => setCopied(false), 1200)
    } catch {
      setCopied(false)
    }
  }

  return (
    <div className={`agent-msg${mine ? ' agent-msg-user' : ' agent-msg-assistant'}`}>
      <div className="agent-msg-role">{mine ? '你' : '助手'}</div>
      <div className="agent-msg-body">
        {mine ? <p className="agent-msg-text">{message.content}</p> : <MarkdownPreview source={message.content} />}
        {message.degraded ? <p className="agent-msg-degraded">这次没能拆成可执行步骤，可以换个说法。</p> : null}
      </div>
      <button
        type="button"
        className="agent-msg-copy"
        aria-label={copied ? '已复制' : '复制这条消息'}
        title={copied ? '已复制' : '复制'}
        onClick={() => void copy()}
      >
        {copied ? <Check size={12} strokeWidth={1.8} /> : <Copy size={12} strokeWidth={1.6} />}
      </button>
    </div>
  )
}
