import { randomUUID } from 'node:crypto'
import { asc, eq } from 'drizzle-orm'
import type { AiCapability, AiTemplate, AiTemplateInput } from '@shared/types'
import { AI_CAPABILITIES, BUILTIN_AI_TEMPLATES, isAiAssistantCapability } from '@core/ai-templates'
import { countCodePoints, validateAiPromptTemplate } from '@core/ai-prompt'
import * as schema from '../../db/schema'
import type { Db } from '../../db/repositories'
import { asPersistence, notFound, validation } from '../../errors'

function validateTemplateInput(input: AiTemplateInput): AiTemplateInput {
  const name = input.name.trim()
  const promptText = input.promptText.trim()
  const fields: Record<string, string> = {}
  const nameLength = countCodePoints(name)
  if (nameLength < 1 || nameLength > 60) fields.name = '模板名称需为 1–60 个字符'
  if (!AI_CAPABILITIES.includes(input.capability)) fields.capability = '适用能力无效'
  const promptLength = countCodePoints(promptText)
  if (promptLength < 1 || promptLength > 8000) fields.promptText = '提示词需为 1–8000 个字符'
  else {
    const result = validateAiPromptTemplate(promptText)
    if (!result.valid) fields.promptText = result.message ?? '提示词变量不合法'
  }
  if (Object.keys(fields).length > 0) throw validation('模板校验失败。', fields)
  return { name, capability: input.capability, promptText }
}

function toDto(row: schema.AiPromptTemplateRow): AiTemplate {
  return {
    id: row.id,
    name: row.name,
    capability: row.capability as AiCapability,
    promptText: row.promptText,
    builtin: false,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

function builtinDto(template: (typeof BUILTIN_AI_TEMPLATES)[number]): AiTemplate {
  return {
    id: template.id,
    name: template.name,
    capability: template.capability,
    promptText: template.promptText,
    builtin: true,
  }
}

export function listAiTemplates(db: Db): AiTemplate[] {
  return asPersistence(() => {
    const custom = db
      .select()
      .from(schema.aiPromptTemplates)
      .orderBy(asc(schema.aiPromptTemplates.createdAt), asc(schema.aiPromptTemplates.id))
      .all()
      .map(toDto)
    const activeBuiltins = BUILTIN_AI_TEMPLATES.filter((template) => isAiAssistantCapability(template.capability))
    return [...activeBuiltins.map(builtinDto), ...custom]
  })
}

export function createAiTemplate(db: Db, input: AiTemplateInput, nowMs: number): AiTemplate {
  const value = validateTemplateInput(input)
  const id = randomUUID()
  asPersistence(() => {
    db.insert(schema.aiPromptTemplates)
      .values({ id, ...value, createdAt: nowMs, updatedAt: nowMs })
      .run()
  })
  return {
    id,
    name: value.name,
    capability: value.capability,
    promptText: value.promptText,
    builtin: false,
    createdAt: nowMs,
    updatedAt: nowMs,
  }
}

export function updateAiTemplate(db: Db, id: string, input: AiTemplateInput, nowMs: number): AiTemplate {
  if (BUILTIN_AI_TEMPLATES.some((template) => template.id === id)) throw validation('内置模板只读，请复制为自定义模板后再编辑。')
  const value = validateTemplateInput(input)
  asPersistence(() => {
    db.transaction((tx) => {
      const existing = tx.select().from(schema.aiPromptTemplates).where(eq(schema.aiPromptTemplates.id, id)).get()
      if (existing === undefined) throw notFound('模板不存在或已被删除。')
      tx.update(schema.aiPromptTemplates)
        .set({ ...value, updatedAt: nowMs })
        .where(eq(schema.aiPromptTemplates.id, id))
        .run()
    })
  })
  const row = db.select().from(schema.aiPromptTemplates).where(eq(schema.aiPromptTemplates.id, id)).get()
  if (row === undefined) throw notFound('模板不存在或已被删除。')
  return toDto(row)
}

export function removeAiTemplate(db: Db, id: string): null {
  if (BUILTIN_AI_TEMPLATES.some((template) => template.id === id)) throw validation('内置模板只读，不能删除。')
  asPersistence(() => {
    const result = db.delete(schema.aiPromptTemplates).where(eq(schema.aiPromptTemplates.id, id)).run()
    if (result.changes === 0) throw notFound('模板不存在或已被删除。')
  })
  return null
}

export function resolveAiTemplate(db: Db, id: string): AiTemplate {
  const builtin = BUILTIN_AI_TEMPLATES.find((template) => template.id === id)
  if (builtin !== undefined) return builtinDto(builtin)
  const row = db.select().from(schema.aiPromptTemplates).where(eq(schema.aiPromptTemplates.id, id)).get()
  if (row === undefined) throw validation('所选 Prompt 模板不存在或已被删除。')
  return toDto(row)
}
