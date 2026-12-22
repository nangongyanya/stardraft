/**
 * Static AI capability/variable vocabulary and the read-only built-in
 * prompt templates (v0.6 tech §4.1). Zero dependencies; safe in main and
 * renderer bundles.
 */

export const AI_CAPABILITIES = [
  'continue',
  'expand',
  'condense',
  'polish',
  'names',
  'chapter_outline',
  'chapter_body',
] as const

export type AiCapability = (typeof AI_CAPABILITIES)[number]

/**
 * Capabilities offered by the AI assistant as lightweight, in-place writing
 * aids. `chapter_outline` and `chapter_body` stay in the persisted vocabulary
 * so old history, custom templates and revert snapshots remain readable, but
 * whole-chapter planning/drafting now belongs to Chapter Co-creation.
 */
export const AI_ASSISTANT_CAPABILITIES = [
  'continue',
  'expand',
  'condense',
  'polish',
  'names',
] as const

export type AiAssistantCapability = (typeof AI_ASSISTANT_CAPABILITIES)[number]

export function isAiAssistantCapability(capability: AiCapability): capability is AiAssistantCapability {
  return (AI_ASSISTANT_CAPABILITIES as readonly AiCapability[]).includes(capability)
}

export const AI_CAPABILITY_LABELS: Readonly<Record<AiCapability, string>> = Object.freeze({
  continue: '续写',
  expand: '扩写',
  condense: '缩写',
  polish: '润色',
  names: '起名',
  chapter_outline: '章节大纲',
  chapter_body: '章节正文',
})

export const AI_PROMPT_VARIABLES = [
  'selection',
  'before_cursor',
  'after_cursor',
  'context',
  'instruction',
  'chapter_title',
  'work_title',
] as const

export type AiPromptVariable = (typeof AI_PROMPT_VARIABLES)[number]

export const AI_PROMPT_VARIABLE_LABELS: Readonly<Record<AiPromptVariable, string>> = Object.freeze({
  selection: '当前选区',
  before_cursor: '光标前文',
  after_cursor: '光标后文',
  context: '上下文',
  instruction: '补充要求',
  chapter_title: '章节标题',
  work_title: '作品标题',
})

/** A built-in template: never stored in the database and never writable. */
export interface BuiltinAiTemplate {
  readonly id: string
  readonly name: string
  readonly capability: AiCapability
  readonly promptText: string
  readonly builtin: true
}

const BUILTIN_TEMPLATE_SEEDS: readonly BuiltinAiTemplate[] = [
  {
    id: 'builtin:continue',
    name: '续写正文',
    capability: 'continue',
    builtin: true,
    promptText: [
      '你是一位中文小说写作助手，请接着已有正文继续写下去。',
      '',
      '写作要求：',
      '1. 只输出续写的正文，不要标题、解释、注释或 Markdown 代码块。',
      '2. 保持人物性格、称呼、语气、视角和既有事实一致，不复述已有段落。',
      '3. 情节自然承接上下文，不要添加与上下文矛盾的信息。',
      '4. 如“补充要求”为空，按上下文自然推进。',
      '',
      '【上下文】',
      '{{context}}',
      '',
      '【补充要求】',
      '{{instruction}}',
    ].join('\n'),
  },
  {
    id: 'builtin:expand',
    name: '扩写选区',
    capability: 'expand',
    builtin: true,
    promptText: [
      '你是一位中文小说写作助手，请扩写给定的原文选区。',
      '',
      '写作要求：',
      '1. 只输出扩写后的完整替换文本（包含改写后的选区内容），不要只写新增部分，不要标题、解释或 Markdown 包装。',
      '2. 保留原文的事实、人物、视角、语气与情节走向，不改变原意。',
      '3. 可在细节、动作、感官、心理和环境描写上丰富，不要添加与上下文矛盾的信息。',
      '4. 若“补充要求”为空，按上下文自然扩写。',
      '',
      '【上下文】',
      '{{context}}',
      '',
      '【补充要求】',
      '{{instruction}}',
    ].join('\n'),
  },
  {
    id: 'builtin:condense',
    name: '缩写选区',
    capability: 'condense',
    builtin: true,
    promptText: [
      '你是一位中文小说写作助手，请缩写给定的原文选区。',
      '',
      '写作要求：',
      '1. 只输出缩写后的完整替换文本，不要标题、解释或 Markdown 包装。',
      '2. 保留核心事实、人物动作、关键对白与情节推进，删去重复和枝蔓，不新增事实。',
      '3. 保持人物口吻、视角与原文一致，不要与上下文矛盾。',
      '4. 若“补充要求”为空，按上下文自然缩写。',
      '',
      '【上下文】',
      '{{context}}',
      '',
      '【补充要求】',
      '{{instruction}}',
    ].join('\n'),
  },
  {
    id: 'builtin:polish',
    name: '润色选区',
    capability: 'polish',
    builtin: true,
    promptText: [
      '你是一位中文小说写作助手，请润色给定的原文选区。',
      '',
      '写作要求：',
      '1. 只输出润色后的完整替换文本，不要标题、解释或 Markdown 包装。',
      '2. 保持事实、人物口吻、视角、时态和段落信息不变，不改动人名、地名和专有名词。',
      '3. 改善措辞、节奏、标点与可读性，不增删重要情节，不添加与上下文矛盾的信息。',
      '4. 若“补充要求”为空，按上下文自然润色。',
      '',
      '【上下文】',
      '{{context}}',
      '',
      '【补充要求】',
      '{{instruction}}',
    ].join('\n'),
  },
  {
    id: 'builtin:names',
    name: '逐行起名',
    capability: 'names',
    builtin: true,
    promptText: [
      '你是一位中文小说起名助手，请根据补充要求与上下文，给出可直接选用的名称候选（人物、地点、组织、功法、物品等）。',
      '',
      '输出要求：',
      '1. 每行只写一个候选名，不要编号、引号、解释或 Markdown 列表、代码块。',
      '2. 不要写入正文、设定或任何文件，只返回候选名文本。',
      '3. 名称应贴合题材、时代感与人物或地点的设定，避免生僻字和与已有名称混淆。',
      '4. 若补充要求没有指定数量，给出 10 个候选；若指定了风格、性别、字数或禁忌，请遵守。',
      '',
      '【上下文】',
      '{{context}}',
      '',
      '【补充要求】',
      '{{instruction}}',
    ].join('\n'),
  },
  {
    id: 'builtin:chapter_outline',
    name: '章节大纲（事件清单）',
    capability: 'chapter_outline',
    builtin: true,
    promptText: [
      '你是一位中文小说大纲助手，请为当前章节生成章节大纲。',
      '',
      '写作要求：',
      '1. 只输出大纲正文，不要标题、解释或 Markdown 包装。',
      '2. 按事件顺序每行写一个情节点，以「1. 」「2. 」……编号，形成可执行的事件清单。',
      '3. 写清事件起因、关键动作与结果或悬念，紧扣补充要求，优先完成指定的本章事件。',
      '4. 保持人物、设定与既有大纲一致，不重复前文，不写与上下文矛盾的内容，不要直接写成正文。',
      '5. 若“补充要求”为空，根据上下文合理安排本章事件。',
      '',
      '【上下文】',
      '{{context}}',
      '',
      '【补充要求】',
      '{{instruction}}',
    ].join('\n'),
  },
  {
    id: 'builtin:chapter_body',
    name: '章节正文（大纲成文）',
    capability: 'chapter_body',
    builtin: true,
    promptText: [
      '你是一位中文小说写作助手。请根据给出的章节大纲，将本章写成可直接阅读的完整正文。',
      '',
      '写作要求：',
      '1. 只输出本章正文，不要标题、大纲编号、解释、致谢或 Markdown 代码块。',
      '2. 逐项落实章节大纲中的关键事件、人物行动、因果与结尾钩子；不得遗漏核心情节。',
      '3. 保持人物性格、称呼、叙事视角、世界设定和已给事实一致，不引入矛盾设定。',
      '4. 用场景、动作、对白与必要的心理描写把大纲展开成连贯的叙事，不要逐条复述大纲。',
      '5. 若上下文含「上一章结尾」，必须承接上一章最后的时间、地点、人物处境、动作与悬念，自然过渡到本章大纲事件；不要重复上一章已完成的收尾，也不要凭空跳转。若上一章结尾与本章大纲有冲突，以本章大纲为本章事件依据，并在正文中平滑处理过渡。',
      '6. 若补充要求指定字数、节奏、视角或细节，请优先遵守。',
      '',
      '【上下文】',
      '{{context}}',
      '',
      '【补充要求】',
      '{{instruction}}',
    ].join('\n'),
  },
]

/** Stable id convention for built-ins: `builtin:<capability>`. */
export function builtinAiTemplateId(capability: AiCapability): `builtin:${AiCapability}` {
  return `builtin:${capability}`
}

export const BUILTIN_AI_TEMPLATE_IDS: Readonly<Partial<Record<AiCapability, string>>> = Object.freeze(
  Object.fromEntries(BUILTIN_TEMPLATE_SEEDS.map((template) => [template.capability, template.id])) as Partial<
    Record<AiCapability, string>
  >,
)

/** All seven built-ins retained for pinned legacy runtime/history; the template list hides retired ones. */
export const BUILTIN_AI_TEMPLATES: readonly BuiltinAiTemplate[] = Object.freeze(
  BUILTIN_TEMPLATE_SEEDS.map((template) => Object.freeze({ ...template })),
)

const TEMPLATE_BY_CAPABILITY: Readonly<Partial<Record<AiCapability, BuiltinAiTemplate>>> = Object.freeze(
  Object.fromEntries(BUILTIN_AI_TEMPLATES.map((template) => [template.capability, template])) as Partial<
    Record<AiCapability, BuiltinAiTemplate>
  >,
)

export function getBuiltinAiTemplate(capability: AiCapability): BuiltinAiTemplate | undefined {
  return TEMPLATE_BY_CAPABILITY[capability]
}
