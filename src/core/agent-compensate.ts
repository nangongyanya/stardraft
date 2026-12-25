import type { AgentStepStatus } from './agent-protocol'

/**
 * v2.0 补偿回滚（tech §六「回滚」）。
 *
 * 与 design 里「整库快照回滚」的偏差已在 tech §6.5 申报并被接受：
 * 这里走**逐条补偿**——按执行逆序，把每一步的副作用反向撤销，只处理成功过的步骤。
 * 纯函数，不碰数据库：好处是「会撤什么」可以在确认前先算出来、也能直接单测。
 *
 * 三条原则：
 * 1. 只撤 `succeeded`；失败/跳过/取消的步骤本来就没留数据。
 * 2. 撤不掉就明说：缺前置快照、正文被用户改过 → 产出 `manual`，交给 UI 提示，不静默跳过。
 * 3. 逆序：先撤后面依赖前面的步骤（先删章，再删卷，最后删作品）。
 */

export type AgentCompensationKind =
  | 'delete_work'
  | 'delete_volume'
  | 'delete_chapter'
  | 'restore_outline'
  | 'delete_setting'
  | 'restore_setting'
  | 'delete_candidate'
  | 'restore_chapter_text'
  | 'undo_candidate_finalize'
  | 'recreate_chapter'
  | 'undo_batch_replace'

/** `setting.update` 的旧值快照（全字段，更新是整条覆盖）。 */
export interface AgentSettingSnapshot {
  entityId: string
  type: string
  name: string
  summary: string
  details: string
  aliases: string[]
  tags: string[]
  chapterIds: string[]
}

export interface AgentRecreatedChapter {
  chapterId: string
  volumeId: string
  title: string
  contentJson: string
  wordCount: number
  sortOrder: number
  status: string
  outline: string
}

export type AgentCompensationAction =
  | { seq: number; kind: 'delete_work'; workId: string; label: string }
  | { seq: number; kind: 'delete_volume'; volumeId: string; label: string }
  | { seq: number; kind: 'delete_chapter'; chapterId: string; label: string }
  | {
      seq: number
      kind: 'restore_outline'
      target: 'work' | 'chapter'
      workId: string | null
      chapterId: string | null
      text: string
      label: string
    }
  | { seq: number; kind: 'delete_setting'; entityId: string; label: string }
  | { seq: number; kind: 'restore_setting'; snapshot: AgentSettingSnapshot; label: string }
  | { seq: number; kind: 'delete_candidate'; candidateId: string; label: string }
  | {
      seq: number
      kind: 'restore_chapter_text'
      chapterId: string
      title: string
      text: string
      appliedHash: string | null
      label: string
    }
  | {
      seq: number
      kind: 'undo_candidate_finalize'
      candidateId: string
      chapterId: string
      title: string
      text: string
      appliedHash: string | null
      label: string
    }
  | { seq: number; kind: 'recreate_chapter'; chapter: AgentRecreatedChapter; label: string }
  | { seq: number; kind: 'undo_batch_replace'; batchId: string; label: string }
  | { seq: number; kind: 'manual'; tool: string; reason: string; label: string }

export interface CompensableStep {
  seq: number
  tool: string
  status: AgentStepStatus
  before: Record<string, unknown> | null
  result: Record<string, unknown> | null
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null
}

function num(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function strArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

function manual(seq: number, tool: string, reason: string): AgentCompensationAction {
  return { seq, kind: 'manual', tool, reason, label: `第 ${seq} 步需要你手动处理：${reason}` }
}

function compensateOne(step: CompensableStep): AgentCompensationAction | null {
  const before = step.before ?? {}
  const result = step.result ?? {}

  switch (step.tool) {
    case 'work.create': {
      const workId = text(result.workId) ?? text(result.id)
      if (workId === null) return manual(step.seq, step.tool, '没记住新建作品的 id。')
      return { seq: step.seq, kind: 'delete_work', workId, label: '撤销新建作品' }
    }
    case 'volume.create': {
      const volumeId = text(result.volumeId) ?? text(result.id)
      if (volumeId === null) return manual(step.seq, step.tool, '没记住新建卷的 id。')
      return { seq: step.seq, kind: 'delete_volume', volumeId, label: '撤销新建卷' }
    }
    case 'chapter.create': {
      const chapterId = text(result.chapterId) ?? text(result.id)
      if (chapterId === null) return manual(step.seq, step.tool, '没记住新建章节的 id。')
      return { seq: step.seq, kind: 'delete_chapter', chapterId, label: '撤销新建章节' }
    }
    case 'outline.save': {
      const target = before.target === 'chapter' ? 'chapter' : 'work'
      return {
        seq: step.seq,
        kind: 'restore_outline',
        target,
        workId: text(before.workId) ?? text(result.workId),
        chapterId: text(before.chapterId) ?? text(result.chapterId),
        text: typeof before.text === 'string' ? before.text : '',
        label: target === 'chapter' ? '恢复章节大纲' : '恢复作品大纲',
      }
    }
    case 'setting.create': {
      const entityId = text(result.entityId) ?? text(result.id)
      if (entityId === null) return manual(step.seq, step.tool, '没记住新建设定的 id。')
      return { seq: step.seq, kind: 'delete_setting', entityId, label: '撤销新增设定' }
    }
    case 'setting.update': {
      const entityId = text(before.entityId) ?? text(result.entityId) ?? text(result.id)
      if (entityId === null) return manual(step.seq, step.tool, '没记住这条设定的 id，无法恢复旧内容。')
      const snapshot: AgentSettingSnapshot = {
        entityId,
        type: text(before.type) ?? 'character',
        name: text(before.name) ?? '未命名',
        summary: typeof before.summary === 'string' ? before.summary : '',
        details: typeof before.details === 'string' ? before.details : '',
        aliases: strArray(before.aliases),
        tags: strArray(before.tags),
        chapterIds: strArray(before.chapterIds),
      }
      return { seq: step.seq, kind: 'restore_setting', snapshot, label: '恢复设定旧内容' }
    }
    case 'candidate.finalize': {
      const candidateId = text(before.candidateId) ?? text(result.candidateId) ?? text(result.id)
      const chapterId = text(before.chapterId) ?? text(result.chapterId)
      if (candidateId === null || chapterId === null) {
        return manual(step.seq, step.tool, '没记住候选稿或章节 id，无法撤销采用。')
      }
      return {
        seq: step.seq,
        kind: 'undo_candidate_finalize',
        candidateId,
        chapterId,
        title: text(before.title) ?? '',
        text: typeof before.text === 'string' ? before.text : '',
        appliedHash: text(result.appliedHash),
        label: '撤销采用候选稿',
      }
    }
    case 'candidate.create': {
      const candidateId = text(result.candidateId) ?? text(result.id)
      if (candidateId === null) return manual(step.seq, step.tool, '没记住候选稿的 id。')
      return { seq: step.seq, kind: 'delete_candidate', candidateId, label: '撤销候选稿' }
    }
    case 'chapter.overwrite': {
      const chapterId = text(before.chapterId) ?? text(result.chapterId)
      if (chapterId === null) return manual(step.seq, step.tool, '没记住章节 id。')
      return {
        seq: step.seq,
        kind: 'restore_chapter_text',
        chapterId,
        title: typeof before.title === 'string' ? before.title : '',
        text: typeof before.text === 'string' ? before.text : '',
        appliedHash: text(result.appliedHash),
        label: '恢复覆盖前的正文',
      }
    }
    case 'chapter.delete': {
      const chapterId = text(before.chapterId)
      const volumeId = text(before.volumeId)
      const contentJson = text(before.contentJson)
      if (chapterId === null || volumeId === null || contentJson === null) {
        return manual(step.seq, step.tool, '删章前的整行快照不完整，无法自动重建。')
      }
      return {
        seq: step.seq,
        kind: 'recreate_chapter',
        chapter: {
          chapterId,
          volumeId,
          title: typeof before.title === 'string' ? before.title : '未命名',
          contentJson,
          wordCount: num(before.wordCount),
          sortOrder: num(before.sortOrder),
          status: typeof before.status === 'string' ? before.status : 'draft',
          outline: typeof before.outline === 'string' ? before.outline : '',
        },
        label: '恢复被删除的章节',
      }
    }
    case 'batchReplace.run': {
      const batchId = text(before.batchId) ?? text(result.batchId)
      if (batchId === null) return manual(step.seq, step.tool, '没记住批量替换批次号，无法撤销。')
      return { seq: step.seq, kind: 'undo_batch_replace', batchId, label: '撤销批量替换' }
    }
    default:
      return manual(step.seq, step.tool, '这个操作没有自动撤销方式。')
  }
}

/** 逆序算出补偿动作；只处理成功过的步骤。 */
export function planCompensation(steps: CompensableStep[]): AgentCompensationAction[] {
  const actions: AgentCompensationAction[] = []
  const ordered = [...steps].sort((left, right) => right.seq - left.seq)
  for (const step of ordered) {
    if (step.status !== 'succeeded') continue
    const action = compensateOne(step)
    if (action !== null) actions.push(action)
  }
  return actions
}

/** 给作者看的回滚摘要（诊断卡与历史里显示）。 */
export function describeCompensation(actions: AgentCompensationAction[]): string[] {
  return actions.map((action) => action.label)
}

export function hasManualCompensation(actions: AgentCompensationAction[]): boolean {
  return actions.some((action) => action.kind === 'manual')
}
