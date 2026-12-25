import { and, asc, eq, inArray, isNull } from 'drizzle-orm'
import type { Db } from '../../db/repositories'
import * as schema from '../../db/schema'
import { AGENT_CONTEXT_BUDGET_CHARS } from '../../../core/agent-protocol'

/**
 * v2.0 星尘助手的「规划上下文快照」（tech §十四 第 3 步）。
 *
 * 只做读：把当前作品的骨架（书名 / 题材 / 卷章树 / 大纲节选）压到预算以内，
 * 拼成一段给模型看的纯文本。这里不做任何业务判断，也不缓存——每次规划现查，
 * 保证模型看到的是用户此刻的真实结构（而不是几轮之前的旧结构）。
 */

export interface AgentPlanningWork {
  id: string
  title: string
  genre: string | null
  targetWords: number | null
  outlineText: string
}

export interface AgentPlanningSnapshot {
  nowIso: string
  work: AgentPlanningWork | null
  /** 卷章树纯文本（已按预算截断）；无作品时为空串。 */
  treeText: string
  /** 供 prompt 展示的「当前视图」，例如「章节正文 · 第 3 章 浅洞」。 */
  viewLabel: string | null
  /** 是否有内容因为预算被截断（planner 会把这事写进 prompt 让模型知道结构不全）。 */
  truncated: boolean
}

export interface BuildAgentSnapshotOptions {
  nowMs: number
  viewLabel?: string | null
  /** 卷章树的字符预算，默认取 AGENT_CONTEXT_BUDGET_CHARS 的一半。 */
  treeBudgetChars?: number
  maxVolumes?: number
  maxChaptersPerVolume?: number
}

const TREE_MAX_VOLUMES = 20
const TREE_MAX_CHAPTERS = 30

export function buildAgentSnapshot(
  db: Db,
  workId: string | null,
  options: BuildAgentSnapshotOptions,
): AgentPlanningSnapshot {
  const budget = Math.max(200, options.treeBudgetChars ?? Math.floor(AGENT_CONTEXT_BUDGET_CHARS / 2))
  const maxVolumes = options.maxVolumes ?? TREE_MAX_VOLUMES
  const maxChapters = options.maxChaptersPerVolume ?? TREE_MAX_CHAPTERS

  const workRow =
    workId === null
      ? undefined
      : db
          .select()
          .from(schema.works)
          .where(and(eq(schema.works.id, workId), isNull(schema.works.deletedAt)))
          .get()

  if (workRow === undefined) {
    return {
      nowIso: new Date(options.nowMs).toISOString(),
      work: null,
      treeText: '',
      viewLabel: options.viewLabel ?? null,
      truncated: false,
    }
  }

  const volumeRows = db
    .select({ id: schema.volumes.id, title: schema.volumes.title })
    .from(schema.volumes)
    .where(and(eq(schema.volumes.workId, workRow.id), isNull(schema.volumes.deletedAt)))
    .orderBy(asc(schema.volumes.sortOrder))
    .all()

  const chapterRows = db
    .select({
      volumeId: schema.chapters.volumeId,
      title: schema.chapters.title,
      wordCount: schema.chapters.wordCount,
    })
    .from(schema.chapters)
    .where(
      and(
        inArray(
          schema.chapters.volumeId,
          volumeRows.map((volume) => volume.id),
        ),
        isNull(schema.chapters.deletedAt),
      ),
    )
    .orderBy(asc(schema.chapters.sortOrder))
    .all()

  const lines: string[] = []
  let truncated = false
  let used = 0

  for (let i = 0; i < volumeRows.length; i += 1) {
    if (i >= maxVolumes) {
      truncated = true
      break
    }
    const volume = volumeRows[i]
    const chapters = chapterRows.filter((chapter) => chapter.volumeId === volume.id)
    const head = `${volume.title}（${chapters.length} 章）`
    if (used + head.length > budget) {
      truncated = true
      break
    }
    lines.push(head)
    used += head.length
    for (let j = 0; j < chapters.length; j += 1) {
      if (j >= maxChapters) {
        truncated = true
        break
      }
      const line = `- 第 ${j + 1} 章 ${chapters[j].title}（${chapters[j].wordCount} 字）`
      if (used + line.length > budget) {
        truncated = true
        break
      }
      lines.push(line)
      used += line.length
    }
    if (truncated) break
  }

  return {
    nowIso: new Date(options.nowMs).toISOString(),
    work: {
      id: workRow.id,
      title: workRow.title,
      genre: workRow.genre,
      targetWords: workRow.targetWords,
      outlineText: workRow.outline,
    },
    treeText: lines.join('\n'),
    viewLabel: options.viewLabel ?? null,
    truncated,
  }
}

/** 把作品大纲压到预算以内（保留开头，末尾加省略标记）。 */
export function clipOutline(text: string, budgetChars: number): string {
  const trimmed = text.trim()
  if (trimmed.length <= budgetChars) return trimmed
  return `${trimmed.slice(0, Math.max(0, budgetChars - 12)).trimEnd()}\n……（大纲后略）`
}
