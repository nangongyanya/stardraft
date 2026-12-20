import { AI_PROMPT_VARIABLES, type AiPromptVariable } from './ai-templates'

export interface AiPromptIssue {
  index: number
  message: string
  variable?: string
}

export interface AiPromptInspection {
  variables: AiPromptVariable[]
  issues: AiPromptIssue[]
}

export function countCodePoints(text: string): number {
  return Array.from(text).length
}

function lineNumberAt(text: string, index: number): number {
  let line = 1
  for (let cursor = 0; cursor < index && cursor < text.length; cursor += 1) {
    if (text[cursor] === '\n') line += 1
  }
  return line
}

export function inspectAiPromptTemplate(text: string): AiPromptInspection {
  const issues: AiPromptIssue[] = []
  const variables = new Set<AiPromptVariable>()
  const allowed = new Set<string>(AI_PROMPT_VARIABLES)
  const expression = /\{\{([^{}]*)\}\}/gu
  let match: RegExpExecArray | null
  let lastEnd = 0
  while ((match = expression.exec(text)) !== null) {
    const between = text.slice(lastEnd, match.index)
    const malformedAt = between.indexOf('{{') >= 0 ? between.indexOf('{{') : between.indexOf('}}')
    if (malformedAt >= 0) {
      const index = lastEnd + malformedAt
      issues.push({ index, message: `第 ${lineNumberAt(text, index)} 行：变量格式不完整` })
    }
    const raw = match[1] ?? ''
    const name = raw.trim()
    if (!/^[a-z_]+$/u.test(name)) {
      issues.push({
        index: match.index,
        message: `第 ${lineNumberAt(text, match.index)} 行：{{${name}}} 变量格式不合法`,
        variable: name,
      })
    } else if (!allowed.has(name)) {
      issues.push({
        index: match.index,
        message: `第 ${lineNumberAt(text, match.index)} 行：{{${name}}} 不是可用变量`,
        variable: name,
      })
    } else {
      variables.add(name as AiPromptVariable)
    }
    lastEnd = match.index + match[0].length
  }
  const tail = text.slice(lastEnd)
  const tailBad = tail.indexOf('{{') >= 0 ? tail.indexOf('{{') : tail.indexOf('}}')
  if (tailBad >= 0) {
    const index = lastEnd + tailBad
    issues.push({ index, message: `第 ${lineNumberAt(text, index)} 行：变量格式不完整` })
  }
  return { variables: Array.from(variables), issues }
}

export function validateAiPromptTemplate(text: string): { valid: boolean; message: string | null; variables: AiPromptVariable[] } {
  const inspection = inspectAiPromptTemplate(text)
  return {
    valid: inspection.issues.length === 0,
    message: inspection.issues[0]?.message ?? null,
    variables: inspection.variables,
  }
}

export function renderAiPromptTemplate(
  template: string,
  values: Partial<Record<AiPromptVariable, string>>,
): string {
  const validation = validateAiPromptTemplate(template)
  if (!validation.valid) throw new Error(validation.message ?? 'Prompt 模板变量不合法')
  return template.replace(/\{\{([^{}]*)\}\}/gu, (_whole, raw: string) => {
    const name = raw.trim() as AiPromptVariable
    return values[name] ?? ''
  })
}

export interface ContextBlock {
  key: string
  label: string
  text: string
}

export function assembleContextBlocks(blocks: readonly ContextBlock[]): string {
  return blocks
    .filter((block) => block.text.trim().length > 0)
    .map((block) => `【${block.label}】\n${block.text}`)
    .join('\n\n')
}
