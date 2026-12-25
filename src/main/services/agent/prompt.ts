import { AGENT_MAX_STEPS } from '../../../core/agent-protocol'
import { AGENT_TOOLS } from '../../../core/agent-tools'
import { clipOutline, type AgentPlanningSnapshot } from './context'

/**
 * v2.0 规划提示（tech §十四 第 3 步）。
 *
 * 设计要点：
 * - 一遍成型：**一份** system + 最近若干轮对话 + 本轮指令，不做多轮自治循环。
 * - 严格 JSON：字段名与层级在提示里逐字写死，schema 侧 `.strict()` 会丢掉多余字段
 *   （包括模型自作主张加的 `risk`），所以提示必须明确告诉它别写。
 * - 不暴露内部实现：只讲工具与产出的 id 怎么引用，不讲数据库表名。
 */

export const AGENT_SYSTEM_PROMPT_HEADER = `你是「星尘助手」，运行在本地写作工具 Stardraft 里，帮作者把一句话变成可执行的操作。

只输出一个 JSON 对象，不要输出解释、不要 Markdown 代码块、不要前后缀。结构固定为：

{
  "reply": "给作者看的一两句回执",
  "intent": "build_work | write_chapters | rewrite_chapter | diagnose | chat",
  "assumptions": ["你替作者做的假设"],
  "blockers": [{ "field": "title", "question": "书名用什么？", "options": ["候选一", "候选二"] }],
  "steps": [{ "tool": "work.tree.get", "args": {}, "why": "一句话理由" }]
}

硬规则（违反任何一条，整份计划会被丢弃并让你重写）：
1. 每个对象只允许出现上面列出的键。不要写 risk、level、id、title 之外的任何自定义字段。
2. steps 里只能用「工具目录」列出的 tool 名，不要发明工具。
3. 需要对象 id 时，先用只读工具查出真实 id，或引用更早步骤的产出：写 "$step:2" 表示第 2 步的产出 id，
   写 "$step:2.chapterId" 表示取第 2 步产出里的 chapterId 字段。序号从 1 开始，只能引用前面的步骤，不能编造 uuid。
4. 信息不足时不要猜：把问题放进 blockers（最多 3 条，每条给 1–3 个候选 options），此时 steps 必须是空数组。
5. 最多 ${AGENT_MAX_STEPS} 步。只做作者明确要的事，不要顺手扩展（不要自动改名、不要自动删章）。
6. 写正文用 candidate.create 进候选稿，由作者确认后才落稿。只有作者明确说「直接覆盖」才用 chapter.overwrite。
7. 只能操作当前作品；只有作者明确要建新作品时才用 work.create。
8. 全中文，直接、简短，不堆敬语，不用感叹号；解释留给 reply，理由留给 why。`

/** 工具目录：一行一个，够模型选对工具即可。 */
export function formatAgentToolCatalog(): string {
  return Object.values(AGENT_TOOLS).map((tool) => {
    const level = tool.level === 'read' ? '只读' : tool.level === 'write' ? '写入' : '破坏性'
    return `- ${tool.name}（${level}）：${tool.argsHint}`
  }).join('\n')
}

export function buildAgentSystemPrompt(): string {
  return `${AGENT_SYSTEM_PROMPT_HEADER}\n\n工具目录：\n${formatAgentToolCatalog()}`
}

export interface AgentUserPromptInput {
  snapshot: AgentPlanningSnapshot
  userText: string
  outlineBudgetChars?: number
  /** 最近若干轮的文本摘要（history 已在 messages 里逐条给出时为 null）。 */
  historyHint?: string | null
}

/** 本轮 user 消息：现状 + 作者这句话。 */
export function buildAgentUserPrompt(input: AgentUserPromptInput): string {
  const { snapshot } = input
  const outlineBudget = input.outlineBudgetChars ?? 1200
  const blocks: string[] = []

  blocks.push(`当前时间：${snapshot.nowIso}`)

  if (snapshot.work === null) {
    blocks.push('当前没有打开的作品（作者在作品库或首页）。')
  } else {
    const work = snapshot.work
    const meta: string[] = [`《${work.title}》`]
    if (work.genre !== null && work.genre.trim().length > 0) meta.push(`题材：${work.genre.trim()}`)
    if (work.targetWords !== null) meta.push(`目标 ${work.targetWords} 字`)
    blocks.push(`当前作品：${meta.join('，')}`)
    if (snapshot.viewLabel !== null) blocks.push(`当前视图：${snapshot.viewLabel}`)
    blocks.push(
      snapshot.treeText.length > 0
        ? `作品结构：\n${snapshot.treeText}${snapshot.truncated ? '\n（结构较长，后面省略了）' : ''}`
        : '作品结构：还没有卷和章。',
    )
    const outline = clipOutline(work.outlineText, outlineBudget)
    blocks.push(outline.length > 0 ? `作品大纲（节选）：\n${outline}` : '作品大纲：还没写。')
  }

  if (input.historyHint !== undefined && input.historyHint !== null && input.historyHint.trim().length > 0) {
    blocks.push(`之前的对话：\n${input.historyHint.trim()}`)
  }

  blocks.push(`作者说：${input.userText.trim()}`)
  return blocks.join('\n\n')
}
