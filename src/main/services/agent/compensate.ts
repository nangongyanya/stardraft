import { eq } from 'drizzle-orm'
import type { AgentCompensationAction } from '../../../core/agent-compensate'
import type { SettingEntityType } from '@shared/types'
import { hashCreationText } from '../creation'
import { docToText } from '../../../core/document'
import { plainTextToPmDoc } from '../../../core/creation-text'
import * as schema from '../../db/schema'
import type { Db } from '../../db/repositories'
import { getChapterContent } from '../../db/repositories'
import { deleteCandidate } from '../creation'
import { undoBatchReplace } from '../batchReplace'
import { deleteChapter, saveDraft } from '../chapters'
import { saveChapterOutline, saveWorkOutline } from '../outlines'
import { deleteSettingEntity, updateSettingEntity } from '../settingLibrary'
import { deleteVolume } from '../volumes'
import { deleteWork } from '../works'

/**
 * 补偿回滚的执行端（tech §十四 第 5 步）。
 *
 * 与 `core/agent-compensate.ts` 分工：那边只算「该撤什么」（纯函数、可先看后执行），
 * 这里负责真的撤。单条失败不打断整批——能撤多少撤多少，撤不掉的逐条报给作者，
 * 避免出现「回滚到一半停住、界面还显示成功」这种最难排查的状态。
 */

export interface AgentCompensatorDeps {
  db: Db
  dataDir: string
  now: () => number
}

export interface AgentCompensationSkip {
  seq: number
  label: string
  reason: string
}

export interface AgentCompensationOutcome {
  applied: number
  skipped: AgentCompensationSkip[]
  manual: number
}

export async function applyCompensation(
  deps: AgentCompensatorDeps,
  actions: AgentCompensationAction[],
): Promise<AgentCompensationOutcome> {
  let applied = 0
  let manual = 0
  const skipped: AgentCompensationSkip[] = []

  for (const action of actions) {
    try {
      const skipReason = await applyOne(deps, action)
      if (skipReason === null) applied += 1
      else skipped.push({ seq: action.seq, label: action.label, reason: skipReason })
    } catch (error) {
      if (action.kind === 'manual') manual += 1
      skipped.push({
        seq: action.seq,
        label: action.label,
        reason: error instanceof Error ? error.message : '撤销时出现未知错误。',
      })
    }
  }

  return { applied, skipped, manual }
}

/** 返回 null 表示撤掉了；返回字符串表示跳过及原因。 */
async function applyOne(deps: AgentCompensatorDeps, action: AgentCompensationAction): Promise<string | null> {
  const { db } = deps
  const now = deps.now()

  switch (action.kind) {
    case 'delete_work': {
      const row = db.select({ id: schema.works.id }).from(schema.works).where(eq(schema.works.id, action.workId)).get()
      if (row === undefined) return '作品已经不在了。'
      deleteWork(db, action.workId, now)
      return null
    }

    case 'delete_volume': {
      const row = db.select({ id: schema.volumes.id }).from(schema.volumes).where(eq(schema.volumes.id, action.volumeId)).get()
      if (row === undefined) return '这个卷已经不在了。'
      deleteVolume(db, action.volumeId, now)
      return null
    }

    case 'delete_chapter': {
      const row = db.select({ id: schema.chapters.id }).from(schema.chapters).where(eq(schema.chapters.id, action.chapterId)).get()
      if (row === undefined) return '这一章已经不在了。'
      deleteChapter(db, action.chapterId, now)
      return null
    }

    case 'restore_outline': {
      if (action.target === 'chapter') {
        if (action.chapterId === null) return '没记住章节 id。'
        const row = db.select({ id: schema.chapters.id }).from(schema.chapters).where(eq(schema.chapters.id, action.chapterId)).get()
        if (row === undefined) return '这一章已经被删掉了，大纲无法恢复。'
        saveChapterOutline(db, action.chapterId, action.text, now)
        return null
      }
      if (action.workId === null) return '没记住作品 id。'
      const row = db.select({ id: schema.works.id }).from(schema.works).where(eq(schema.works.id, action.workId)).get()
      if (row === undefined) return '这部作品已经不在了。'
      saveWorkOutline(db, action.workId, action.text, now)
      return null
    }

    case 'delete_setting': {
      const row = db
        .select({ id: schema.settingEntities.id })
        .from(schema.settingEntities)
        .where(eq(schema.settingEntities.id, action.entityId))
        .get()
      if (row === undefined) return '这条设定已经不在了。'
      deleteSettingEntity(db, action.entityId)
      return null
    }

    case 'delete_candidate': {
      const row = db
        .select({ id: schema.creationCandidates.id })
        .from(schema.creationCandidates)
        .where(eq(schema.creationCandidates.id, action.candidateId))
        .get()
      if (row === undefined) return '这份候选稿已经不在了。'
      deleteCandidate(db, action.candidateId, now)
      return null
    }

    case 'restore_chapter_text': {
      const content = getChapterContent(db, action.chapterId)
      if (content === null) return '这一章已经被删掉了，正文无法恢复。'
      const currentHash = hashCreationText(docToText(content.content))
      if (action.appliedHash !== null && currentHash !== action.appliedHash) {
        return '这一章的正文在你确认之后又被改过，没有覆盖回去。'
      }
      saveDraft(
        db,
        { chapterId: action.chapterId, title: content.title, content: plainTextToPmDoc(action.text) },
        now,
        { recordSessionChars: () => {} },
      )
      return null
    }

    case 'restore_setting': {
      const snapshot = action.snapshot
      const row = db
        .select({ id: schema.settingEntities.id })
        .from(schema.settingEntities)
        .where(eq(schema.settingEntities.id, snapshot.entityId))
        .get()
      if (row === undefined) return '这条设定已经被删掉了，旧内容无法恢复。'
      updateSettingEntity(
        db,
        {
          entityId: snapshot.entityId,
          type: snapshot.type as SettingEntityType,
          name: snapshot.name,
          aliases: snapshot.aliases,
          tags: snapshot.tags,
          summary: snapshot.summary,
          details: snapshot.details,
          chapterIds: snapshot.chapterIds,
        },
        now,
      )
      return null
    }

    case 'undo_candidate_finalize': {
      const content = getChapterContent(db, action.chapterId)
      if (content === null) return '这一章已经被删掉了，正文无法恢复。'
      const currentHash = hashCreationText(docToText(content.content))
      if (action.appliedHash !== null && currentHash !== action.appliedHash) {
        return '这一章的正文在采用之后又被改过，没有覆盖回去。'
      }
      saveDraft(
        db,
        { chapterId: action.chapterId, title: content.title, content: plainTextToPmDoc(action.text) },
        now,
        { recordSessionChars: () => {} },
      )
      // 候选稿回到可再次采用的状态，否则回滚后这份稿子就废了。
      db.update(schema.creationCandidates)
        .set({ status: 'active', appliedAt: null, updatedAt: now })
        .where(eq(schema.creationCandidates.id, action.candidateId))
        .run()
      return null
    }

    case 'recreate_chapter': {
      const chapter = action.chapter
      const existing = db
        .select({ id: schema.chapters.id, deletedAt: schema.chapters.deletedAt })
        .from(schema.chapters)
        .where(eq(schema.chapters.id, chapter.chapterId))
        .get()
      // 项目的删除是软删：行还在，把 deletedAt 清掉并按快照还原字段即可。
      if (existing !== undefined && existing.deletedAt === null) return '这一章已经存在了。'
      const volume = db
        .select({ id: schema.volumes.id })
        .from(schema.volumes)
        .where(eq(schema.volumes.id, chapter.volumeId))
        .get()
      if (volume === undefined) return '这一章所属的卷已经被删掉了。'
      const values = {
        volumeId: chapter.volumeId,
        title: chapter.title,
        contentJson: chapter.contentJson,
        wordCount: chapter.wordCount,
        sortOrder: chapter.sortOrder,
        status: chapter.status as typeof schema.chapters.$inferInsert.status,
        outline: chapter.outline,
        deletedAt: null,
        updatedAt: now,
      }
      if (existing === undefined) {
        db.insert(schema.chapters).values({ id: chapter.chapterId, ...values, createdAt: now }).run()
      } else {
        db.update(schema.chapters).set(values).where(eq(schema.chapters.id, chapter.chapterId)).run()
      }
      return null
    }

    case 'undo_batch_replace': {
      await undoBatchReplace(db, deps.dataDir, action.batchId, now)
      return null
    }

    case 'manual':
      return action.reason
  }
}
