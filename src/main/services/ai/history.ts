import { and, desc, eq, isNull, ne } from 'drizzle-orm'
import type {
  AiApplicationState,
  AiContextSourceSummary,
  AiGenerationStatus,
  AiGenerationTarget,
  AiHistoryDetail,
  AiHistorySummary,
  AiUsage,
} from '@shared/types'
import { pmDocSchema } from '@shared/schemas'
import { docTextBetween } from '@core/ai-target'
import * as schema from '../../db/schema'
import type { Db } from '../../db/repositories'
import { asPersistence, conflict, notFound } from '../../errors'

function bucketCondition(workId: string | null) {
  return workId === null ? isNull(schema.aiGenerations.workId) : eq(schema.aiGenerations.workId, workId)
}

function outputPreview(text: string): string {
  return Array.from(text.replace(/\s+/gu, ' ').trim()).slice(0, 100).join('')
}

function parseSources(contextJson: string): AiContextSourceSummary[] {
  try {
    const value = JSON.parse(contextJson) as unknown
    return Array.isArray(value) ? (value as AiContextSourceSummary[]) : []
  } catch {
    return []
  }
}

function parseTarget(targetJson: string | null): AiGenerationTarget | null {
  if (targetJson === null) return null
  try {
    return JSON.parse(targetJson) as AiGenerationTarget
  } catch {
    return null
  }
}

function applicationState(app: schema.AiGenerationApplicationRow | undefined): AiApplicationState {
  if (app === undefined) return 'none'
  return app.revertedAt === null ? 'applied' : 'reverted'
}

function errorMessage(row: schema.AiGenerationRow): string | null {
  return row.errorMessage
}

export function isApplicationRevertable(
  db: Db,
  row: schema.AiGenerationRow,
  app: schema.AiGenerationApplicationRow,
): boolean {
  if (app.revertedAt !== null) return false
  if (app.workId !== row.workId || app.chapterId !== row.chapterId) return false
  const chapter = db.select().from(schema.chapters).where(eq(schema.chapters.id, app.chapterId)).get()
  if (chapter === undefined || chapter.deletedAt !== null) return false
  if (app.targetKind === 'outline') return chapter.outline === app.afterText
  if (app.afterFrom === null || app.afterTo === null) return false
  try {
    const parsed = pmDocSchema.safeParse(JSON.parse(chapter.contentJson) as unknown)
    if (!parsed.success) return false
    return docTextBetween(parsed.data, app.afterFrom, app.afterTo) === app.afterText
  } catch {
    return false
  }
}

function toSummary(
  db: Db,
  row: schema.AiGenerationRow,
  app: schema.AiGenerationApplicationRow | undefined,
): AiHistorySummary {
  const state = applicationState(app)
  return {
    id: row.id,
    workId: row.workId,
    chapterId: row.chapterId,
    chapterTitle: row.chapterTitle,
    capability: row.capability as AiHistorySummary['capability'],
    providerName: row.providerName,
    model: row.model,
    status: row.status as AiGenerationStatus,
    outputPreview: outputPreview(row.outputText),
    outputChars: Array.from(row.outputText).length,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    completedAt: row.completedAt,
    errorMessage: errorMessage(row),
    applicationState: state,
    canRevert: app !== undefined && isApplicationRevertable(db, row, app),
  }
}

function applicationFor(db: Db, generationId: string): schema.AiGenerationApplicationRow | undefined {
  return db
    .select()
    .from(schema.aiGenerationApplications)
    .where(eq(schema.aiGenerationApplications.generationId, generationId))
    .get()
}

function usageOf(row: schema.AiGenerationRow): AiUsage {
  return {
    promptTokens: row.usagePromptTokens,
    completionTokens: row.usageCompletionTokens,
    totalTokens: row.usageTotalTokens,
  }
}

function rowOrThrow(db: Db, id: string): schema.AiGenerationRow {
  const row = db.select().from(schema.aiGenerations).where(eq(schema.aiGenerations.id, id)).get()
  if (row === undefined) throw notFound('生成记录不存在或已清理。')
  return row
}

export function listAiHistory(db: Db, workId: string | null): AiHistorySummary[] {
  return asPersistence(() => {
    const rows = db
      .select()
      .from(schema.aiGenerations)
      .where(and(bucketCondition(workId), ne(schema.aiGenerations.status, 'running')))
      .orderBy(desc(schema.aiGenerations.createdAt), desc(schema.aiGenerations.id))
      .limit(200)
      .all()
    return rows.map((row) => toSummary(db, row, applicationFor(db, row.id)))
  })
}

export function getAiHistoryDetail(db: Db, id: string): AiHistoryDetail {
  return asPersistence(() => {
    const row = rowOrThrow(db, id)
    const app = applicationFor(db, id)
    return {
      ...toSummary(db, row, app),
      templateId: row.templateId,
      templateName: row.templateName,
      templateText: row.templateText,
      instruction: row.instruction,
      contextLimit: row.contextLimit,
      contextChars: row.contextChars,
      templateChars: row.templateChars,
      instructionChars: row.instructionChars,
      sources: parseSources(row.contextJson),
      usage: usageOf(row),
      outputText: row.outputText,
      renderedPrompt: row.renderedPrompt,
      target: parseTarget(row.targetJson),
      errorCode: row.errorCode,
      errorMessage: row.errorMessage,
      application:
        app === undefined
          ? null
          : {
              kind: app.targetKind as 'body' | 'outline',
              beforeText: app.beforeText,
              afterText: app.afterText,
              appliedAt: app.appliedAt,
              revertedAt: app.revertedAt,
              canRevert: isApplicationRevertable(db, row, app),
            },
    }
  })
}

export function deleteAiHistory(db: Db, id: string): null {
  asPersistence(() => {
    db.transaction((tx) => {
      const row = rowOrThrow(tx, id)
      if (row.status === 'running') throw conflict('生成仍在进行，请先取消后再删除记录。')
      tx.delete(schema.aiGenerations).where(eq(schema.aiGenerations.id, id)).run()
    })
  })
  return null
}

export function clearAiHistory(db: Db, workId: string | null): { deleted: number } {
  return asPersistence(() =>
    db.transaction((tx) => {
      const running = tx
        .select({ id: schema.aiGenerations.id })
        .from(schema.aiGenerations)
        .where(and(bucketCondition(workId), eq(schema.aiGenerations.status, 'running')))
        .get()
      if (running !== undefined) throw conflict('仍有生成在进行，请先取消后再清空历史。')
      const result = tx
        .delete(schema.aiGenerations)
        .where(and(bucketCondition(workId), ne(schema.aiGenerations.status, 'running')))
        .run()
      return { deleted: result.changes }
    }),
  )
}

/** Keeps the most recent 200 terminal records in one bucket; running rows are never deleted. */
export function trimAiHistory(db: Db, workId: string | null): void {
  const rows = db
    .select({ id: schema.aiGenerations.id })
    .from(schema.aiGenerations)
    .where(and(bucketCondition(workId), ne(schema.aiGenerations.status, 'running')))
    .orderBy(desc(schema.aiGenerations.createdAt), desc(schema.aiGenerations.id))
    .all()
  for (const row of rows.slice(200)) {
    db.delete(schema.aiGenerations).where(eq(schema.aiGenerations.id, row.id)).run()
  }
}

export function recoverInterruptedAiGenerations(db: Db, nowMs: number): void {
  asPersistence(() => {
    db.update(schema.aiGenerations)
      .set({
        status: 'failed',
        errorCode: 'interrupted',
        errorMessage: '应用上次退出，生成已中断。',
        completedAt: nowMs,
        updatedAt: nowMs,
      })
      .where(eq(schema.aiGenerations.status, 'running'))
      .run()
  })
}

export function hasRunningGenerations(db: Db): boolean {
  return (
    db
      .select({ id: schema.aiGenerations.id })
      .from(schema.aiGenerations)
      .where(eq(schema.aiGenerations.status, 'running'))
      .get() !== undefined
  )
}
