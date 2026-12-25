import { describe, expect, it } from 'vitest'
import {
  AGENT_MAX_STEPS,
  agentPlanSchema,
  deriveRunRisk,
  estimateAgentTokens,
  extractAgentPlanJson,
  planNeedsAnswers,
  resolveAgentStepRefs,
  type AgentPlan,
} from '../../src/core/agent-protocol'
import { AGENT_TOOLS, getAgentTool, validateAgentPlanSteps } from '../../src/core/agent-tools'

const minimalPlan = {
  reply: '好的，我来建这本书。',
  intent: 'build_work',
  assumptions: ['题材按玄幻处理'],
  blockers: [],
  steps: [{ tool: 'work.create', args: { title: '荒野回声' }, why: '先建作品' }],
}

describe('v2.0 计划协议：形状校验', () => {
  it('接受最小合法计划并给出默认值', () => {
    const parsed = agentPlanSchema.parse({ reply: '好', intent: 'chat' })
    expect(parsed.steps).toEqual([])
    expect(parsed.blockers).toEqual([])
    expect(parsed.assumptions).toEqual([])
  })

  it('模型自带 risk 字段会被整份拒绝，而不是被忽略', () => {
    const result = agentPlanSchema.safeParse({
      ...minimalPlan,
      steps: [{ tool: 'chapter.delete', args: { chapterId: 'x' }, why: '', risk: 'low' }],
    })
    expect(result.success).toBe(false)
  })

  it('超过 12 步被拒绝', () => {
    const steps = Array.from({ length: AGENT_MAX_STEPS + 1 }, () => ({
      tool: 'work.tree.get',
      args: {},
      why: '',
    }))
    expect(agentPlanSchema.safeParse({ ...minimalPlan, steps }).success).toBe(false)
  })

  it('blocker 超过 3 个被拒绝', () => {
    const blockers = Array.from({ length: 4 }, (_, index) => ({
      field: `f${index}`,
      question: '问？',
      options: [],
    }))
    expect(agentPlanSchema.safeParse({ ...minimalPlan, blockers }).success).toBe(false)
  })

  it('有 blocker 时不执行', () => {
    const plan = agentPlanSchema.parse({
      ...minimalPlan,
      blockers: [{ field: 'title', question: '书名用什么？', options: ['荒野回声'] }],
    })
    expect(planNeedsAnswers(plan)).toBe(true)
  })
})

describe('v2.0 计划协议：风险派生与白名单', () => {
  it('风险由 level 派生，不采信模型', () => {
    expect(deriveRunRisk(['read'])).toBe('low')
    expect(deriveRunRisk(['read', 'write'])).toBe('mid')
    expect(deriveRunRisk(['write', 'destructive'])).toBe('high')
  })

  it('未登记的工具被拒绝', () => {
    const plan = agentPlanSchema.parse({
      ...minimalPlan,
      steps: [{ tool: 'shell.exec', args: {}, why: '' }],
    })
    const validation = validateAgentPlanSteps(plan)
    expect(validation.ok).toBe(false)
    if (!validation.ok) {
      expect(validation.reason).toBe('unknown_tool')
      expect(validation.seq).toBe(1)
    }
  })

  it('参数不合法的计划被拒绝，并指出第几步', () => {
    const plan = agentPlanSchema.parse({
      ...minimalPlan,
      steps: [
        { tool: 'work.create', args: { title: '书' }, why: '' },
        { tool: 'chapter.create', args: { title: '第一章' }, why: '' },
      ],
    })
    const validation = validateAgentPlanSteps(plan)
    expect(validation.ok).toBe(false)
    if (!validation.ok) {
      expect(validation.reason).toBe('invalid_args')
      expect(validation.seq).toBe(2)
    }
  })

  it('15 个工具的 schema 都能拒绝空参数（除显式允许的只读工具）', () => {
    const noArgTools = new Set(['work.tree.get', 'story.audit', 'setting.list', 'story.list'])
    for (const [name, spec] of Object.entries(AGENT_TOOLS)) {
      if (noArgTools.has(name)) {
        expect(spec.argsSchema.safeParse({}).success).toBe(true)
        continue
      }
      expect(spec.argsSchema.safeParse({}).success, name).toBe(false)
    }
  })

  it('章节大纲必须带 chapterId', () => {
    expect(getAgentTool('outline.get')!.argsSchema.safeParse({ target: 'chapter' }).success).toBe(false)
    expect(getAgentTool('outline.get')!.argsSchema.safeParse({ target: 'work' }).success).toBe(true)
  })

  it('describe 给出人话，impact 给出影响对象', () => {
    const spec = getAgentTool('work.create')!
    expect(spec.describe({ title: '荒野回声' }, { labels: {} })).toContain('荒野回声')
    expect(spec.impact({ title: '荒野回声' }, { labels: {} })[0]!.kind).toBe('work')
  })
})

describe('v2.0 计划协议：$step 引用', () => {
  const bySeq = new Map([
    [1, { seq: 1, result: { id: '11111111-1111-4111-8111-111111111111', title: '第一卷' } }],
    [2, { seq: 2, result: null }],
  ])

  it('把 $step:N 解析成上一步产出的 id', () => {
    const resolved = resolveAgentStepRefs(
      3,
      { volumeId: '$step:1', title: '第一章' },
      bySeq as Map<number, { seq: number; result: Record<string, unknown> | null }>,
    )
    expect(resolved.args['volumeId']).toBe('11111111-1111-4111-8111-111111111111')
    expect(resolved.refs).toEqual([1])
  })

  it('支持取指定字段', () => {
    const resolved = resolveAgentStepRefs(
      3,
      { volumeId: '$step:1.title' },
      bySeq as Map<number, { seq: number; result: Record<string, unknown> | null }>,
    )
    expect(resolved.args['volumeId']).toBe('第一卷')
  })

  it('拒绝前向引用', () => {
    expect(() => resolveAgentStepRefs(2, { volumeId: '$step:5' }, bySeq as Map<number, { seq: number; result: Record<string, unknown> | null }>)).toThrow(/更早/)
  })

  it('拒绝引用没有产出的步骤', () => {
    expect(() => resolveAgentStepRefs(3, { volumeId: '$step:2' }, bySeq as Map<number, { seq: number; result: Record<string, unknown> | null }>)).toThrow(/没有产出/)
  })
})

describe('v2.0 计划协议：JSON 抽取与 token 估算', () => {
  it('从带前后缀的文本里抽出计划 JSON', () => {
    const raw = '好的，这是计划：{"reply":"嗯","intent":"chat"} 就这些。'
    expect(extractAgentPlanJson(raw)).toEqual({ reply: '嗯', intent: 'chat' })
    expect(() => extractAgentPlanJson('没有 JSON')).toThrow()
  })

  it('中文 token 估算按字数折算', () => {
    expect(estimateAgentTokens('')).toBe(1)
    const approx = estimateAgentTokens('江辰是被一股腥味顶醒的')
    expect(approx).toBeGreaterThanOrEqual(6)
    expect(approx).toBeLessThanOrEqual(12)
  })
})

describe('v2.0 计划协议：多步计划示例', () => {
  it('建作品 + 建卷 + 建章的计划能通过两层校验', () => {
    const plan: AgentPlan = agentPlanSchema.parse({
      reply: '建好了。',
      intent: 'build_work',
      steps: [
        { tool: 'work.create', args: { title: '荒野回声', genre: '玄幻' }, why: '' },
        { tool: 'volume.create', args: { title: '第一卷' }, why: '' },
        { tool: 'chapter.create', args: { volumeId: '$step:2', title: '第一章' }, why: '' },
        { tool: 'outline.save', args: { target: 'work', text: '- 第一卷\n  - 第一章' }, why: '' },
      ],
    })
    const validation = validateAgentPlanSteps(plan)
    expect(validation.ok).toBe(true)
    if (validation.ok) {
      expect(validation.steps.map((step) => step.level)).toEqual(['write', 'write', 'write', 'write'])
      expect(deriveRunRisk(validation.steps.map((step) => step.level))).toBe('mid')
    }
  })
})
