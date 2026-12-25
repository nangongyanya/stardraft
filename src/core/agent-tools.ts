import { z } from 'zod'
import { agentIdOrRefSchema, type AgentPlan, type AgentToolLevel } from './agent-protocol'

/**
 * v2.0 星尘助手的工具白名单（tech §五）。
 *
 * 三条硬规则：
 * 1. 注册表是唯一真相：未登记的 tool 名一律拒绝，模型声明的 risk 无效。
 * 2. 参数在这里就定死（uuid 或 `$step:N` 引用），执行器执行前还要再校验一次。
 * 3. `describe` / `impact` 只做「人话」展示，不做业务判断；业务校验在 service 里。
 */

export interface AgentImpactItem {
  kind: 'work' | 'volume' | 'chapter' | 'setting' | 'text'
  label: string
}

export interface AgentToolCallContext {
  /** 已有对象的可读名字（由 planner/executor 查库后注入；缺省时显示短 id）。 */
  labels: {
    work?: string
    volume?: string
    chapter?: string
    setting?: string
  }
}

export interface AgentToolSpec {
  name: string
  /** 一行参数摘要，只用于拼系统提示（tech §十四 第 3 步），不参与校验。 */
  argsHint: string
  level: AgentToolLevel
  argsSchema: z.ZodType<Record<string, unknown>>
  describe: (args: Record<string, unknown>, ctx: AgentToolCallContext) => string
  impact: (args: Record<string, unknown>, ctx: AgentToolCallContext) => AgentImpactItem[]
}

const trimmed = (min: number, max: number) => z.string().trim().min(min).max(max)

const settingTypeSchema = z.enum(['character', 'creature', 'location', 'faction', 'item', 'rule'])

const settingTypeLabels: Record<string, string> = {
  character: '人物',
  creature: '生物',
  location: '地点',
  faction: '势力',
  item: '物品',
  rule: '规则',
}

const shortLabel = (value: unknown, fallback: string): string => {
  if (typeof value === 'string' && value.trim().length > 0) return value.trim()
  return fallback
}

const workTreeArgs = z.object({}).strict()

const outlineGetArgs = z
  .object({
    target: z.enum(['work', 'chapter']),
    chapterId: agentIdOrRefSchema.optional(),
  })
  .strict()
  .refine((value) => value.target === 'work' || value.chapterId !== undefined, {
    message: '读取章节大纲必须给 chapterId',
    path: ['chapterId'],
  })

const chapterGetArgs = z.object({ chapterId: agentIdOrRefSchema }).strict()

const settingListArgs = z.object({ type: settingTypeSchema.optional() }).strict()

const storyListArgs = z
  .object({
    kind: z.enum(['fact', 'state', 'rule', 'knowledge', 'observation']).optional(),
    status: z.enum(['confirmed', 'locked', 'void']).optional(),
  })
  .strict()

const storyAuditArgs = z.object({}).strict()

const workCreateArgs = z
  .object({
    title: trimmed(1, 60),
    genre: trimmed(1, 20).optional(),
    synopsis: z.string().max(500).optional(),
    targetWords: z.number().int().min(1).max(10_000_000).optional(),
    outline: z.string().max(20_000).optional(),
  })
  .strict()

const volumeCreateArgs = z.object({ title: trimmed(1, 40) }).strict()

const chapterCreateArgs = z
  .object({
    volumeId: agentIdOrRefSchema,
    title: trimmed(1, 60),
    outline: z.string().max(20_000).optional(),
  })
  .strict()

const outlineSaveArgs = z
  .object({
    target: z.enum(['work', 'chapter']),
    chapterId: agentIdOrRefSchema.optional(),
    text: z.string().max(20_000),
  })
  .strict()
  .refine((value) => value.target === 'work' || value.chapterId !== undefined, {
    message: '写章节大纲必须给 chapterId',
    path: ['chapterId'],
  })

const settingCreateArgs = z
  .object({
    type: settingTypeSchema,
    name: trimmed(1, 40),
    summary: z.string().max(200).optional(),
    details: z.string().max(4000).optional(),
  })
  .strict()

const candidateCreateArgs = z
  .object({
    chapterId: agentIdOrRefSchema,
    instruction: z.string().max(2000).optional(),
  })
  .strict()

const settingUpdateArgs = z
  .object({
    entityId: agentIdOrRefSchema,
    type: settingTypeSchema.optional(),
    name: trimmed(1, 40).optional(),
    summary: z.string().max(200).optional(),
    details: z.string().max(4000).optional(),
  })
  .strict()
  .refine(
    (value) =>
      value.type !== undefined ||
      value.name !== undefined ||
      value.summary !== undefined ||
      value.details !== undefined,
    { message: '至少要改一处：type / name / summary / details' },
  )

/** 采用候选稿：把候选正文写回章节（走共创的定稿通道，带乐观并发校验）。 */
const candidateFinalizeArgs = z.object({ candidateId: agentIdOrRefSchema }).strict()

const chapterOverwriteArgs = z
  .object({
    chapterId: agentIdOrRefSchema,
    text: z.string().min(1).max(200_000),
    expectedHash: z.string().max(64).optional(),
  })
  .strict()

const chapterDeleteArgs = z.object({ chapterId: agentIdOrRefSchema }).strict()

const batchReplaceArgs = z
  .object({
    find: trimmed(1, 200),
    replace: z.string().max(200),
    scope: z.enum(['work', 'volume', 'chapter']),
    volumeId: agentIdOrRefSchema.optional(),
    chapterId: agentIdOrRefSchema.optional(),
  })
  .strict()
  .refine((value) => value.scope !== 'volume' || value.volumeId !== undefined, {
    message: '按卷替换必须给 volumeId',
    path: ['volumeId'],
  })
  .refine((value) => value.scope !== 'chapter' || value.chapterId !== undefined, {
    message: '按章替换必须给 chapterId',
    path: ['chapterId'],
  })

const readOnly = (text: string): AgentToolSpec['impact'] => () => [{ kind: 'text', label: text }]

export const AGENT_TOOLS: Record<string, AgentToolSpec> = {
  'work.tree.get': {
    name: 'work.tree.get',
    argsHint: '无参数',
    level: 'read',
    argsSchema: workTreeArgs,
    describe: () => '读取作品树（卷与章）',
    impact: readOnly('只读'),
  },
  'outline.get': {
    name: 'outline.get',
    argsHint: 'target="work"|"chapter"; 读章节大纲时必给 chapterId',
    level: 'read',
    argsSchema: outlineGetArgs,
    describe: (args) => (args['target'] === 'work' ? '读取作品大纲' : '读取章节大纲'),
    impact: readOnly('只读'),
  },
  'chapter.get': {
    name: 'chapter.get',
    argsHint: 'chapterId',
    level: 'read',
    argsSchema: chapterGetArgs,
    describe: () => '读取章节正文',
    impact: readOnly('只读'),
  },
  'setting.list': {
    name: 'setting.list',
    argsHint: 'type?（character/creature/location/faction/item/rule）',
    level: 'read',
    argsSchema: settingListArgs,
    describe: (args) => {
      const type = args['type']
      return typeof type === 'string' && type in settingTypeLabels
        ? `读取${settingTypeLabels[type]}类设定`
        : '读取设定库'
    },
    impact: readOnly('只读'),
  },
  'story.list': {
    name: 'story.list',
    argsHint: 'kind?（fact/state/rule/knowledge/observation）; status?（confirmed/locked/void）',
    level: 'read',
    argsSchema: storyListArgs,
    describe: () => '读取故事圣经条目',
    impact: readOnly('只读'),
  },
  'story.audit': {
    name: 'story.audit',
    argsHint: '无参数',
    level: 'read',
    argsSchema: storyAuditArgs,
    describe: () => '运行本地连续性与伏笔审计',
    impact: readOnly('只读'),
  },
  'work.create': {
    name: 'work.create',
    argsHint: 'title(1–60); genre?; synopsis?; targetWords?; outline?',
    level: 'write',
    argsSchema: workCreateArgs,
    describe: (args) => `建作品「${shortLabel(args['title'], '未命名作品')}」`,
    impact: (args) => [
      { kind: 'work', label: `新作品「${shortLabel(args['title'], '未命名作品')}」` },
    ],
  },
  'volume.create': {
    name: 'volume.create',
    argsHint: 'title(1–40)',
    level: 'write',
    argsSchema: volumeCreateArgs,
    describe: (args) => `建 1 卷「${shortLabel(args['title'], '未命名卷')}」`,
    impact: (args) => [{ kind: 'volume', label: `新卷「${shortLabel(args['title'], '未命名卷')}」` }],
  },
  'chapter.create': {
    name: 'chapter.create',
    argsHint: 'volumeId; title(1–60); outline?',
    level: 'write',
    argsSchema: chapterCreateArgs,
    describe: (args) => `建章「${shortLabel(args['title'], '未命名章')}」`,
    impact: (args) => [
      { kind: 'chapter', label: `新章「${shortLabel(args['title'], '未命名章')}」` },
    ],
  },
  'outline.save': {
    name: 'outline.save',
    argsHint: 'target="work"|"chapter"; 写章节大纲时必给 chapterId; text',
    level: 'write',
    argsSchema: outlineSaveArgs,
    describe: (args) => (args['target'] === 'work' ? '写作品大纲' : '写章节大纲'),
    impact: (args, ctx) => [
      {
        kind: 'text',
        label:
          args['target'] === 'work'
            ? `作品大纲${ctx.labels.work ? `（${ctx.labels.work}）` : ''}`
            : `章节大纲${ctx.labels.chapter ? `（${ctx.labels.chapter}）` : ''}`,
      },
    ],
  },
  'setting.create': {
    name: 'setting.create',
    argsHint: 'type; name(1–40); summary?; details?',
    level: 'write',
    argsSchema: settingCreateArgs,
    describe: (args) => {
      const type = args['type']
      const label = typeof type === 'string' && type in settingTypeLabels ? settingTypeLabels[type] : '设定'
      return `新建${label}「${shortLabel(args['name'], '未命名')}」`
    },
    impact: (args) => [
      {
        kind: 'setting',
        label: `新设定「${shortLabel(args['name'], '未命名')}」`,
      },
    ],
  },
  'candidate.create': {
    name: 'candidate.create',
    argsHint: 'chapterId; instruction?',
    level: 'write',
    argsSchema: candidateCreateArgs,
    describe: (_args, ctx) => `为「${ctx.labels.chapter ?? '指定章节'}」生成候选稿`,
    impact: (_args, ctx) => [
      { kind: 'chapter', label: `候选稿：${ctx.labels.chapter ?? '指定章节'}（不写入正文）` },
    ],
  },
  'candidate.finalize': {
    name: 'candidate.finalize',
    argsHint: 'candidateId',
    level: 'destructive',
    argsSchema: candidateFinalizeArgs,
    describe: (_args, ctx) => `采用候选稿写入「${ctx.labels.chapter ?? '指定章节'}」`,
    impact: (_args, ctx) => [
      { kind: 'chapter', label: `采用候选稿：${ctx.labels.chapter ?? '指定章节'}（覆盖正文）` },
    ],
  },
  'setting.update': {
    name: 'setting.update',
    argsHint: 'entityId; type?; name?; summary?; details?',
    level: 'write',
    argsSchema: settingUpdateArgs,
    describe: (args) =>
      args['name'] === undefined ? '改一条已有设定' : `改设定「${shortLabel(args['name'], '未命名')}」`,
    impact: (args) => [
      { kind: 'setting', label: `更新设定「${shortLabel(args['name'], '已有条目')}」` },
    ],
  },
  'chapter.overwrite': {
    name: 'chapter.overwrite',
    argsHint: 'chapterId; text; expectedHash?',
    level: 'destructive',
    argsSchema: chapterOverwriteArgs,
    describe: (_args, ctx) => `覆盖「${ctx.labels.chapter ?? '指定章节'}」正文`,
    impact: (_args, ctx) => [
      { kind: 'chapter', label: `覆盖正文：${ctx.labels.chapter ?? '指定章节'}` },
    ],
  },
  'chapter.delete': {
    name: 'chapter.delete',
    argsHint: 'chapterId',
    level: 'destructive',
    argsSchema: chapterDeleteArgs,
    describe: (_args, ctx) => `删除章节「${ctx.labels.chapter ?? '指定章节'}」`,
    impact: (_args, ctx) => [
      { kind: 'chapter', label: `删除章节：${ctx.labels.chapter ?? '指定章节'}` },
    ],
  },
  'batchReplace.run': {
    name: 'batchReplace.run',
    argsHint: 'find; replace; scope="work"|"volume"|"chapter"; 按卷/章时给 volumeId/chapterId',
    level: 'destructive',
    argsSchema: batchReplaceArgs,
    describe: (args) => `批量替换「${shortLabel(args['find'], '')}」→「${shortLabel(args['replace'], '')}」`,
    impact: (args) => [
      {
        kind: 'text',
        label:
          args['scope'] === 'work'
            ? '范围：整部作品'
            : args['scope'] === 'volume'
              ? '范围：一个卷'
              : '范围：一章',
      },
    ],
  },
}

export const AGENT_TOOL_NAMES = Object.keys(AGENT_TOOLS)

export function getAgentTool(name: string): AgentToolSpec | null {
  return Object.prototype.hasOwnProperty.call(AGENT_TOOLS, name) ? AGENT_TOOLS[name]! : null
}

/** 校验通过的一步：level 由注册表给出（模型无权声明风险等级）。 */
export interface ValidatedAgentPlanStep {
  seq: number
  tool: string
  level: AgentToolLevel
  args: Record<string, unknown>
  why: string
}

export type AgentPlanValidation =
  | {
      ok: true
      steps: ValidatedAgentPlanStep[]
    }
  | { ok: false; reason: 'unknown_tool' | 'invalid_args'; seq: number; message: string }

/**
 * 计划层校验：工具必须已登记，参数必须过该工具的 schema。
 * 任一步不合格 → 整份计划拒绝（不执行任何一步）。
 */
export function validateAgentPlanSteps(plan: AgentPlan): AgentPlanValidation {
  const steps: Array<{
    seq: number
    tool: string
    level: AgentToolLevel
    args: Record<string, unknown>
    why: string
  }> = []
  for (let index = 0; index < plan.steps.length; index += 1) {
    const step = plan.steps[index]!
    const spec = getAgentTool(step.tool)
    if (spec === null) {
      return {
        ok: false,
        reason: 'unknown_tool',
        seq: index + 1,
        message: `工具「${step.tool}」不在白名单里`,
      }
    }
    const parsed = spec.argsSchema.safeParse(step.args)
    if (!parsed.success) {
      const first = parsed.error.issues[0]
      return {
        ok: false,
        reason: 'invalid_args',
        seq: index + 1,
        message: `${spec.name} 的参数不合法${first ? `：${first.path.join('.') || first.message}` : ''}`,
      }
    }
    steps.push({ seq: index + 1, tool: spec.name, level: spec.level, args: parsed.data, why: step.why })
  }
  return { ok: true, steps }
}
