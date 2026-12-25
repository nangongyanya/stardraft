import { describe, expect, it } from 'vitest'
import { agentInvokeRequestSchema } from '@shared/agentSchemas'

describe('agent:invoke 请求协议', () => {
  it('会话类 op 正常解析', () => {
    expect(agentInvokeRequestSchema.parse({ op: 'sessions.create', workId: null })).toEqual({ op: 'sessions.create', workId: null })
    expect(agentInvokeRequestSchema.parse({ op: 'sessions.rename', sessionId: 's1', title: '写作会话' }).op).toBe('sessions.rename')
  })

  it('messages.send 允许带 viewLabel，也允许不带', () => {
    const withLabel = agentInvokeRequestSchema.parse({ op: 'messages.send', sessionId: 's1', text: '加一章', viewLabel: '写作' })
    expect(withLabel).toEqual({ op: 'messages.send', sessionId: 's1', text: '加一章', viewLabel: '写作' })
    const without = agentInvokeRequestSchema.parse({ op: 'messages.send', sessionId: 's1', text: '加一章' })
    expect(without).toEqual({ op: 'messages.send', sessionId: 's1', text: '加一章' })
  })

  it('runs 类 op 正常解析', () => {
    expect(agentInvokeRequestSchema.parse({ op: 'runs.confirmStep', runId: 'r1', stepId: 'p1', approve: false }).op).toBe('runs.confirmStep')
    expect(agentInvokeRequestSchema.parse({ op: 'providers.status' }).op).toBe('providers.status')
  })

  it('多余字段、未知 op、空文本一律拒绝', () => {
    expect(agentInvokeRequestSchema.safeParse({ op: 'sessions.list', workId: null, extra: 1 }).success).toBe(false)
    expect(agentInvokeRequestSchema.safeParse({ op: 'runs.unknown', runId: 'r1' }).success).toBe(false)
    expect(agentInvokeRequestSchema.safeParse({ op: 'messages.send', sessionId: 's1', text: '   ' }).success).toBe(false)
    expect(agentInvokeRequestSchema.safeParse({ op: 'sessions.rename', sessionId: 's1', title: '' }).success).toBe(false)
  })
})
