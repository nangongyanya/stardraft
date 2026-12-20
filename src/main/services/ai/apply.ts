import { eq } from 'drizzle-orm'
import type { AiApplyCommitRequest, AiCommitRevertRequest, AiGenerationTarget, AiHistoryDetail, AiRevertPlan } from '@shared/types'
import { pmDocSchema } from '@shared/schemas'
import { docTextBetween } from '@core/ai-target'
import * as schema from '../../db/schema'
import type { Db } from '../../db/repositories'
import { asPersistence, conflict, notFound } from '../../errors'
import { getAiHistoryDetail, isApplicationRevertable } from './history'

function parseTarget(json: string | null): AiGenerationTarget | null {
  if (json === null) return null
  try {
    return JSON.parse(json) as AiGenerationTarget
  } catch {
    return null
  }
}

function loadChapter(db: Db, chapterId: string | null) {
  if (chapterId === null) return undefined
  return db.select().from(schema.chapters).where(eq(schema.chapters.id, chapterId)).get()
}

function currentBodyText(contentJson: string, from: number, to: number): string | null {
  try {
    const parsed = pmDocSchema.safeParse(JSON.parse(contentJson) as unknown)
    if (!parsed.success) return null
    return docTextBetween(parsed.data, from, to)
  } catch {
    return null
  }
}

export function commitAiApplication(db: Db, request: AiApplyCommitRequest, nowMs: number): AiHistoryDetail {
  asPersistence(() => {
    db.transaction((tx) => {
      const row = tx.select().from(schema.aiGenerations).where(eq(schema.aiGenerations.id, request.generationId)).get()
      if (row === undefined) throw notFound('生成记录不存在或已清理。')
      if (row.status !== 'completed') throw conflict('这条生成尚未完整完成，不能应用。')
      const existing = tx
        .select()
        .from(schema.aiGenerationApplications)
        .where(eq(schema.aiGenerationApplications.generationId, row.id))
        .get()
      if (existing !== undefined) throw conflict('这次生成已经应用过，不会重复写入。')
      const target = parseTarget(row.targetJson)
      if (target === null) throw conflict('这条生成没有可应用的正文或大纲目标。')
      const chapter = loadChapter(tx, target.chapterId)
      if (chapter === undefined || chapter.deletedAt !== null) throw conflict('目标章节已不存在或被删除，无法应用。')
      if (target.kind === 'outline') {
        if (chapter.outline !== row.outputText) throw conflict('当前章节大纲已变化，请复制结果或重新生成。')
        tx.insert(schema.aiGenerationApplications)
          .values({
            generationId: row.id,
            workId: target.workId,
            chapterId: target.chapterId,
            targetKind: 'outline',
            beforeText: target.expectedOutline,
            afterText: row.outputText,
            afterFrom: null,
            afterTo: null,
            appliedAt: nowMs,
            revertedAt: null,
          })
          .run()
      } else {
        if (request.afterFrom === null || request.afterTo === null) throw conflict('正文应用缺少实际写入范围。')
        const expectedStart = target.mode === 'replace_all' ? 1 : target.from
        if (request.afterFrom !== expectedStart || request.afterTo <= request.afterFrom) throw conflict('正文定位与生成目标不一致，未记录应用。')
        const actual = currentBodyText(chapter.contentJson, request.afterFrom, request.afterTo)
        if (actual !== row.outputText) throw conflict('已保存的正文与生成结果不一致，无法确认应用。请检查文本或重试保存，可用 Ctrl+Z 撤销。')
        tx.insert(schema.aiGenerationApplications)
          .values({
            generationId: row.id,
            workId: target.workId,
            chapterId: target.chapterId,
            targetKind: 'body',
            beforeText: target.expectedText,
            afterText: row.outputText,
            afterFrom: request.afterFrom,
            afterTo: request.afterTo,
            appliedAt: nowMs,
            revertedAt: null,
          })
          .run()
      }
      tx.update(schema.aiGenerations)
        .set({ updatedAt: nowMs })
        .where(eq(schema.aiGenerations.id, row.id))
        .run()
    })
  })
  return getAiHistoryDetail(db, request.generationId)
}

export function prepareAiRevert(db: Db, generationId: string): AiRevertPlan {
  const row = asPersistence(() => db.select().from(schema.aiGenerations).where(eq(schema.aiGenerations.id, generationId)).get())
  if (row === undefined) throw notFound('生成记录不存在或已清理。')
  const app = asPersistence(() =>
    db.select().from(schema.aiGenerationApplications).where(eq(schema.aiGenerationApplications.generationId, generationId)).get(),
  )
  if (app === undefined) throw conflict('这条生成尚未应用，不能回退。')
  if (app.revertedAt !== null) throw conflict('这次应用已经回退，不会重复恢复。')
  if (!isApplicationRevertable(db, row, app)) throw conflict('应用后内容又被修改，无法安全回退。你仍可复制这里的结果和原文。')
  return {
    generationId,
    kind: app.targetKind as 'body' | 'outline',
    workId: app.workId,
    chapterId: app.chapterId,
    from: app.afterFrom,
    to: app.afterTo,
    beforeText: app.beforeText,
    ...(parseTarget(row.targetJson)?.kind === 'body'
      ? { mode: (parseTarget(row.targetJson) as Extract<AiGenerationTarget, { kind: 'body' }>).mode }
      : {}),
  }
}

export function commitAiRevert(db: Db, request: AiCommitRevertRequest, nowMs: number): AiHistoryDetail {
  asPersistence(() => {
    db.transaction((tx) => {
      const row = tx.select().from(schema.aiGenerations).where(eq(schema.aiGenerations.id, request.generationId)).get()
      if (row === undefined) throw notFound('生成记录不存在或已清理。')
      const app = tx
        .select()
        .from(schema.aiGenerationApplications)
        .where(eq(schema.aiGenerationApplications.generationId, request.generationId))
        .get()
      if (app === undefined) throw conflict('这条生成尚未应用，不能回退。')
      if (app.revertedAt !== null) throw conflict('这次应用已经回退，不会重复恢复。')
      const chapter = loadChapter(tx, app.chapterId)
      if (chapter === undefined || chapter.deletedAt !== null) throw conflict('目标章节已不存在或被删除，无法回退。')
      if (app.targetKind === 'outline') {
        if (chapter.outline !== app.beforeText) throw conflict('当前章节大纲与回退目标不一致，未标记回退。')
      } else {
        if (request.restoredFrom === null || request.restoredTo === null) throw conflict('回退缺少实际恢复范围。')
        if (request.restoredTo < request.restoredFrom) throw conflict('回退范围无效。')
        const actual = request.restoredTo === request.restoredFrom ? '' : currentBodyText(chapter.contentJson, request.restoredFrom, request.restoredTo)
        if (actual !== app.beforeText) throw conflict('当前正文与回退目标不一致，未标记回退。')
      }
      tx.update(schema.aiGenerationApplications)
        .set({ revertedAt: nowMs })
        .where(eq(schema.aiGenerationApplications.generationId, request.generationId))
        .run()
      tx.update(schema.aiGenerations)
        .set({ updatedAt: nowMs })
        .where(eq(schema.aiGenerations.id, request.generationId))
        .run()
    })
  })
  return getAiHistoryDetail(db, request.generationId)
}
