import { useState } from 'react'
import type { AgentAskView } from '@shared/agent'

/**
 * 问询卡（design §五）：一次一张，答完折叠成「已答 · 字段=值」。
 *
 * 选项走 `.btn-secondary .btn-small`；「我来填…」展开行内输入 + 确定。
 */
export function AskCard({
  questions,
  busy,
  onAnswer,
}: {
  questions: AgentAskView[]
  busy: boolean
  onAnswer: (field: string, value: string) => void
}): React.JSX.Element | null {
  const [draft, setDraft] = useState('')
  const [typing, setTyping] = useState(false)
  const question = questions[0]
  if (question === undefined) return null

  const submit = (value: string): void => {
    const trimmed = value.trim()
    if (trimmed === '') return
    onAnswer(question.field, trimmed)
    setTyping(false)
    setDraft('')
  }

  return (
    <section className="agent-ask" aria-label="还差一点信息">
      <header className="agent-ask-head">还差一点信息</header>
      <p className="agent-ask-question">{question.question}</p>
      <div className="agent-ask-options">
        {question.options.map((option) => (
          <button key={option} type="button" className="btn btn-secondary btn-small" disabled={busy} onClick={() => submit(option)}>
            {option}
          </button>
        ))}
        <button type="button" className="btn btn-ghost btn-small" disabled={busy} onClick={() => setTyping((value) => !value)}>
          我来填…
        </button>
      </div>
      {typing ? (
        <div className="agent-ask-input">
          <input
            className="input"
            value={draft}
            maxLength={2000}
            placeholder={`回答「${question.question}」`}
            aria-label={`回答：${question.question}`}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                event.preventDefault()
                submit(draft)
              }
            }}
          />
          <button type="button" className="btn btn-primary btn-small" disabled={busy || draft.trim() === ''} onClick={() => submit(draft)}>
            确定
          </button>
        </div>
      ) : null}
    </section>
  )
}
