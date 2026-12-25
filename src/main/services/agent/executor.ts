import { and, eq, isNull } from 'drizzle-orm'
import type { SettingEntityType } from '@shared/types'
import type { AgentImpactItem, ValidatedAgentPlanStep } from '../../../core/agent-tools'
import { commitFinalize, hashCreationText, previewFinalize } from '../creation'
import { plainTextToPmDoc } from '../../../core/creation-text'
import { docToText } from '../../../core/document'
import * as schema from '../../db/schema'
import type { Db } from '../../db/repositories'
import { getChapterContent, getWorkTree } from '../../db/repositories'
import { AppError, notFound, validation } from '../../errors'
import {
  applyBatchReplaceChunk,
  prepareBatchReplace,
  previewBatchReplace,
  undoBatchReplace,
} from '../batchReplace'
import { createChapter, deleteChapter, renameChapter, saveDraft } from '../chapters'
import { saveChapterOutline, saveWorkOutline } from '../outlines'
import { createSettingEntity, getSettingEntity, listSettingEntities, updateSettingEntity } from '../settingLibrary'
import { listStoryEntries, runLocalStoryAudit } from '../story'
import { createVolume, renameVolume } from '../volumes'
import { createWork } from '../works'

/**
 * v2.0 执行器（tech §六 / §十四 第 4 步）：把一步校验过的计划真正落到库里。
 *
 * 三条铁律：
 * 1. **一步一事务**：同步工具全部在 `db.transaction` 里执行，步与步之间不共享事务；
 *    单步内任何异常都回滚整步，不会留半截数据。
 * 2. **参数里的 workId 一律丢弃**：作用域来自 run，杜绝跨作品写（tech §5.2）。
 * 3. **执行前先记账**：写类工具在动手前把「旧值」写进 before，删章连整行一起留，
 *    供第 5 步的逐条补偿使用。
 *
 * 需要调模型的两个工具（`candidate.create`、`batchReplace.run`）由调用方注入/异步执行，
 * 不裹在同步事务里。
 */

export interface AgentGeneratedCandidate {
  candidateId: string
  chapterId: string
  wordCount: number
  title: string
}

export interface AgentGenerateCandidateRequest {
  runId: string
  workId: string
  chapterId: string
  instruction: string
}

export interface AgentExecutorDeps {
  db: Db
  /** 批量替换的 sidecar 目录（备份/撤销靠它）。 */
  dataDir: string
  now: () => number
  /** 注入生成通道（runtime 提供，含 delta 事件）。缺省时 candidate.create 直接失败。 */
  generateCandidate?: (request: AgentGenerateCandidateRequest) => Promise<AgentGeneratedCandidate>
}

export interface AgentStepScope {
  runId: string
  /** run 的作用域作品；null 表示「当前没有打开的作品」（只允许 work.create）。 */
  workId: string | null
}

export interface AgentStepSuccess {
  ok: true
  /** 供 `$step:N` 引用的产出；约定 `id` 必填。 */
  result: Record<string, unknown>
  impact: AgentImpactItem[]
  /** 补偿所需的前置快照（无副作用时为空对象）。 */
  before: Record<string, unknown>
  /**
   * 本步把作用域切到新作品（只有 `work.create` 会带）：
   * PRD P-7 —— 建作品属于创建动作，创建后自动把作用域切到新作品，
   * 后续「建卷 / 建章 / 写大纲」才落在新书上，而不是串到用户当前打开的作品。
   */
  nextWorkId?: string
}

export interface AgentStepFailure {
  ok: false
  code: string
  message: string
}

export type AgentStepOutcome = AgentStepSuccess | AgentStepFailure

function failure(code: string, message: string): AgentStepFailure {
  return { ok: false, code, message }
}

function requireWorkId(scope: AgentStepScope): string {
  if (scope.workId === null) throw validation('当前没有打开的作品，这个操作需要先选中一部作品。')
  return scope.workId
}

function requireString(args: Record<string, unknown>, key: string): string {
  const value = args[key]
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw validation(`缺少参数 ${key}。`)
  }
  return value.trim()
}

function optionalString(args: Record<string, unknown>, key: string): string | undefined {
  const value = args[key]
  return typeof value === 'string' ? value : undefined
}

function assertChapterInWork(db: Db, workId: string, chapterId: string): void {
  const row = db
    .select({ id: schema.chapters.id })
    .from(schema.chapters)
    .innerJoin(schema.volumes, eq(schema.volumes.id, schema.chapters.volumeId))
    .where(
      and(
        eq(schema.chapters.id, chapterId),
        eq(schema.volumes.workId, workId),
        isNull(schema.chapters.deletedAt),
        isNull(schema.volumes.deletedAt),
      ),
    )
    .get()
  if (row === undefined) throw notFound('这个章节不在当前作品里，或者已经被删除了。')
}

function assertVolumeInWork(db: Db, workId: string, volumeId: string): void {
  const row = db
    .select({ id: schema.volumes.id })
    .from(schema.volumes)
    .where(
      and(eq(schema.volumes.id, volumeId), eq(schema.volumes.workId, workId), isNull(schema.volumes.deletedAt)),
    )
    .get()
  if (row === undefined) throw notFound('这个卷不在当前作品里，或者已经被删除了。')
}

function newChapterId(before: Set<string>, tree: ReturnType<typeof getWorkTree>): string {
  if (tree === null) throw notFound('作品不存在或已被删除。')
  for (const volume of tree.volumes) {
    for (const chapter of volume.chapters) {
      if (!before.has(chapter.id)) return chapter.id
    }
  }
  throw notFound('新建章节没有成功写入。')
}

function allChapterIds(tree: NonNullable<ReturnType<typeof getWorkTree>>): Set<string> {
  const ids = new Set<string>()
  for (const volume of tree.volumes) for (const chapter of volume.chapters) ids.add(chapter.id)
  return ids
}

function allVolumeIds(tree: NonNullable<ReturnType<typeof getWorkTree>>): Set<string> {
  return new Set(tree.volumes.map((volume) => volume.id))
}

function chapterText(db: Db, chapterId: string): { text: string; title: string; updatedAt: number; hash: string } {
  const content = getChapterContent(db, chapterId)
  if (content === null) throw notFound('章节不存在或已被删除。')
  const text = docToText(content.content)
  return { text, title: content.title, updatedAt: content.updatedAt, hash: hashCreationText(text) }
}

/** 同步工具：全部在一个事务里跑完，失败整步回滚。 */
function runSyncTool(
  db: Db,
  scope: AgentStepScope,
  step: ValidatedAgentPlanStep,
  now: number,
): AgentStepSuccess {
  const args = step.args

  switch (step.tool) {
    case 'work.tree.get': {
      const workId = requireWorkId(scope)
      const tree = getWorkTree(db, workId)
      if (tree === null) throw notFound('作品不存在或已被删除。')
      return {
        ok: true,
        result: {
          id: workId,
          workId,
          title: tree.work.title,
          outline: tree.workOutline,
          volumes: tree.volumes.map((volume) => ({
            id: volume.id,
            volumeId: volume.id,
            title: volume.title,
            chapters: volume.chapters.map((chapter) => ({
              id: chapter.id,
              chapterId: chapter.id,
              title: chapter.title,
              wordCount: chapter.wordCount,
              status: chapter.status,
            })),
          })),
        },
        impact: [],
        before: {},
      }
    }

    case 'outline.get': {
      const workId = requireWorkId(scope)
      const target = args.target === 'chapter' ? 'chapter' : 'work'
      if (target === 'chapter') {
        const chapterId = requireString(args, 'chapterId')
        assertChapterInWork(db, workId, chapterId)
        const row = db
          .select({ outline: schema.chapters.outline })
          .from(schema.chapters)
          .where(eq(schema.chapters.id, chapterId))
          .get()
        return {
          ok: true,
          result: { id: chapterId, target, chapterId, text: row?.outline ?? '' },
          impact: [],
          before: {},
        }
      }
      const tree = getWorkTree(db, workId)
      if (tree === null) throw notFound('作品不存在或已被删除。')
      return {
        ok: true,
        result: { id: workId, target, workId, text: tree.workOutline },
        impact: [],
        before: {},
      }
    }

    case 'chapter.get': {
      const workId = requireWorkId(scope)
      const chapterId = requireString(args, 'chapterId')
      assertChapterInWork(db, workId, chapterId)
      const content = getChapterContent(db, chapterId)
      if (content === null) throw notFound('章节不存在或已被删除。')
      return {
        ok: true,
        result: {
          id: chapterId,
          chapterId,
          title: content.title,
          wordCount: content.wordCount,
          text: docToText(content.content),
        },
        impact: [],
        before: {},
      }
    }

    case 'setting.list': {
      const workId = requireWorkId(scope)
      const type = optionalString(args, 'type')
      const items = listSettingEntities(db, workId)
        .filter((item) => type === undefined || item.type === type)
        .map((item) => ({ id: item.id, type: item.type, name: item.name, summary: item.summary }))
      return { ok: true, result: { workId, items, count: items.length }, impact: [], before: {} }
    }

    case 'story.list': {
      const workId = requireWorkId(scope)
      const kind = optionalString(args, 'kind')
      const status = optionalString(args, 'status')
      const items = listStoryEntries(db, workId)
        .filter((entry) => kind === undefined || entry.kind === kind)
        .filter((entry) => status === undefined || entry.status === status)
        .map((entry) => ({ id: entry.id, kind: entry.kind, status: entry.status, statement: entry.statement }))
      return { ok: true, result: { workId, items, count: items.length }, impact: [], before: {} }
    }

    case 'story.audit': {
      const workId = requireWorkId(scope)
      const report = runLocalStoryAudit(db, workId, null, now)
      return {
        ok: true,
        result: {
          id: report.id,
          reportId: report.id,
          findings: report.findings.length,
          skill: report.skill,
        },
        impact: [],
        before: {},
      }
    }

    case 'work.create': {
      const title = requireString(args, 'title')
      const targetWords = args.targetWords
      const tree = createWork(
        db,
        {
          title,
          genre: optionalString(args, 'genre') ?? null,
          synopsis: optionalString(args, 'synopsis') ?? '',
          targetWords: typeof targetWords === 'number' ? targetWords : null,
        },
        now,
      )
      const outline = optionalString(args, 'outline')
      if (outline !== undefined && outline.length > 0) {
        saveWorkOutline(db, tree.work.id, outline, now)
      }
      return {
        ok: true,
        result: { id: tree.work.id, workId: tree.work.id, title: tree.work.title },
        impact: [{ kind: 'work', label: `新建作品《${tree.work.title}》` }],
        before: {},
        nextWorkId: tree.work.id,
      }
    }

    case 'volume.create': {
      const workId = requireWorkId(scope)
      const title = requireString(args, 'title')
      const before = getWorkTree(db, workId)
      if (before === null) throw notFound('作品不存在或已被删除。')
      const known = allVolumeIds(before)
      const after = createVolume(db, workId, now)
      const created = after.volumes.find((volume) => !known.has(volume.id))
      if (created === undefined) throw notFound('新建卷没有成功写入。')
      renameVolume(db, created.id, title, now)
      return {
        ok: true,
        result: { id: created.id, volumeId: created.id, title },
        impact: [{ kind: 'volume', label: `新建卷《${title}》` }],
        before: {},
      }
    }

    case 'chapter.create': {
      const workId = requireWorkId(scope)
      const volumeId = requireString(args, 'volumeId')
      const title = requireString(args, 'title')
      assertVolumeInWork(db, workId, volumeId)
      const before = getWorkTree(db, workId)
      if (before === null) throw notFound('作品不存在或已被删除。')
      const known = allChapterIds(before)
      const after = createChapter(db, volumeId, now)
      const chapterId = newChapterId(known, after)
      renameChapter(db, chapterId, title, now)
      const outline = optionalString(args, 'outline')
      if (outline !== undefined && outline.length > 0) {
        saveChapterOutline(db, chapterId, outline, now)
      }
      return {
        ok: true,
        result: { id: chapterId, chapterId, volumeId, title },
        impact: [{ kind: 'chapter', label: `新建章节《${title}》` }],
        before: {},
      }
    }

    case 'outline.save': {
      const workId = requireWorkId(scope)
      const target = args.target === 'chapter' ? 'chapter' : 'work'
      const text = typeof args.text === 'string' ? args.text : requireString(args, 'text')
      if (target === 'chapter') {
        const chapterId = requireString(args, 'chapterId')
        assertChapterInWork(db, workId, chapterId)
        const row = db
          .select({ outline: schema.chapters.outline })
          .from(schema.chapters)
          .where(eq(schema.chapters.id, chapterId))
          .get()
        saveChapterOutline(db, chapterId, text, now)
        return {
          ok: true,
          result: { id: chapterId, target, chapterId, chars: text.length },
          impact: [{ kind: 'chapter', label: '改写章节大纲' }],
          before: { target, chapterId, text: row?.outline ?? '' },
        }
      }
      const tree = getWorkTree(db, workId)
      if (tree === null) throw notFound('作品不存在或已被删除。')
      saveWorkOutline(db, workId, text, now)
      return {
        ok: true,
        result: { id: workId, target, workId, chars: text.length },
        impact: [{ kind: 'work', label: '改写作品大纲' }],
        before: { target, workId, text: tree.workOutline },
      }
    }

    case 'setting.create': {
      const workId = requireWorkId(scope)
      const type = requireString(args, 'type')
      const name = requireString(args, 'name')
      const created = createSettingEntity(
        db,
        {
          workId,
          type: type as SettingEntityType,
          name,
          aliases: [],
          tags: [],
          summary: optionalString(args, 'summary') ?? '',
          details: optionalString(args, 'details') ?? '',
          chapterIds: [],
        },
        now,
      )
      return {
        ok: true,
        result: { id: created.id, entityId: created.id, name: created.name, type: created.type },
        impact: [{ kind: 'setting', label: `新增设定「${created.name}」` }],
        before: {},
      }
    }

    case 'setting.update': {
      const workId = requireWorkId(scope)
      const entityId = requireString(args, 'entityId')
      const existing = getSettingEntity(db, entityId)
      if (existing.workId !== workId) throw notFound('这条设定不在当前作品里。')
      const nextType = optionalString(args, 'type') ?? existing.type
      const nextName = optionalString(args, 'name') ?? existing.name
      const nextSummary = typeof args.summary === 'string' ? args.summary : existing.summary
      const nextDetails = typeof args.details === 'string' ? args.details : existing.details
      const updated = updateSettingEntity(
        db,
        {
          entityId,
          type: nextType as SettingEntityType,
          name: nextName,
          aliases: existing.aliases,
          tags: existing.tags,
          summary: nextSummary,
          details: nextDetails,
          chapterIds: existing.chapterIds,
        },
        now,
      )
      return {
        ok: true,
        result: { id: updated.id, entityId: updated.id, name: updated.name, type: updated.type },
        impact: [{ kind: 'setting', label: `更新设定「${updated.name}」` }],
        before: {
          entityId: existing.id,
          type: existing.type,
          name: existing.name,
          summary: existing.summary,
          details: existing.details,
          aliases: existing.aliases,
          tags: existing.tags,
          chapterIds: existing.chapterIds,
        },
      }
    }

    case 'chapter.overwrite': {
      const workId = requireWorkId(scope)
      const chapterId = requireString(args, 'chapterId')
      assertChapterInWork(db, workId, chapterId)
      const text = typeof args.text === 'string' ? args.text : ''
      if (text.trim().length === 0) throw validation('要写入的正文是空的，这一步没有执行。')
      const current = chapterText(db, chapterId)
      const expectedHash = optionalString(args, 'expectedHash')
      if (expectedHash !== undefined && expectedHash !== current.hash) {
        throw notFound('这一章的正文在你确认之后又被改过，为避免覆盖，这一步没有执行。')
      }
      const saved = saveDraft(
        db,
        { chapterId, title: current.title, content: plainTextToPmDoc(text) },
        now,
        { recordSessionChars: () => {} },
      )
      return {
        ok: true,
        result: {
          id: chapterId,
          chapterId,
          wordCount: saved.wordCount,
          appliedHash: hashCreationText(text),
        },
        impact: [{ kind: 'chapter', label: `覆盖《${current.title}》正文（${saved.wordCount} 字）` }],
        before: { chapterId, text: current.text, title: current.title, updatedAt: current.updatedAt },
      }
    }

    case 'chapter.delete': {
      const workId = requireWorkId(scope)
      const chapterId = requireString(args, 'chapterId')
      assertChapterInWork(db, workId, chapterId)
      const row = db.select().from(schema.chapters).where(eq(schema.chapters.id, chapterId)).get()
      if (row === undefined) throw notFound('章节不存在或已被删除。')
      deleteChapter(db, chapterId, now)
      return {
        ok: true,
        result: { id: chapterId, chapterId, title: row.title, deleted: true },
        impact: [{ kind: 'chapter', label: `删除章节《${row.title}》` }],
        before: {
          chapterId,
          volumeId: row.volumeId,
          title: row.title,
          contentJson: row.contentJson,
          wordCount: row.wordCount,
          sortOrder: row.sortOrder,
          status: row.status,
          outline: row.outline,
        },
      }
    }

    default:
      throw validation(`这一步需要异步执行，不能走同步通道：${step.tool}`)
  }
}

/** 执行一步：同步工具走单步事务；异步工具单独处理。 */
export async function executeAgentStep(
  deps: AgentExecutorDeps,
  scope: AgentStepScope,
  step: ValidatedAgentPlanStep,
  nowMs: number,
): Promise<AgentStepOutcome> {
  try {
    if (step.tool === 'candidate.create') return await runCandidateCreate(deps, scope, step)
    if (step.tool === 'candidate.finalize') return runCandidateFinalize(deps, scope, step)
    if (step.tool === 'batchReplace.run') return await runBatchReplace(deps, scope, step)
    return deps.db.transaction((tx) => runSyncTool(tx, scope, step, nowMs))
  } catch (error) {
    if (error instanceof AppError) return failure(error.code, error.message)
    return failure('unexpected', error instanceof Error ? error.message : '这一步执行时出现未知错误。')
  }
}

async function runCandidateCreate(
  deps: AgentExecutorDeps,
  scope: AgentStepScope,
  step: ValidatedAgentPlanStep,
): Promise<AgentStepOutcome> {
  const workId = requireWorkId(scope)
  const chapterId = requireString(step.args, 'chapterId')
  assertChapterInWork(deps.db, workId, chapterId)
  if (deps.generateCandidate === undefined) {
    return failure('generation_unavailable', '这部作品还没有可用的生成通道，暂时不能自动写正文。')
  }
  const generated = await deps.generateCandidate({
    runId: scope.runId,
    workId,
    chapterId,
    instruction: optionalString(step.args, 'instruction') ?? '',
  })
  return {
    ok: true,
    result: {
      id: generated.candidateId,
      candidateId: generated.candidateId,
      chapterId: generated.chapterId,
      wordCount: generated.wordCount,
      title: generated.title,
    },
    impact: [{ kind: 'chapter', label: `生成候选稿《${generated.title}》（${generated.wordCount} 字）` }],
    before: {},
  }
}

/**
 * 采用候选稿：复用章节共创的定稿通道（`previewFinalize` + `commitFinalize`）。
 *
 * 走同步外通道的原因与 `candidate.create` 一样：`commitFinalize` 自己开事务，
 * 不能套在外层单步事务里。它不重新生成正文，只把候选正文写回章节，
 * 因此照样带乐观并发校验——正文或候选在你确认后被改过就拒绝写入。
 */
function runCandidateFinalize(
  deps: AgentExecutorDeps,
  scope: AgentStepScope,
  step: ValidatedAgentPlanStep,
): AgentStepOutcome {
  const workId = requireWorkId(scope)
  const candidateId = requireString(step.args, 'candidateId')
  const row = deps.db
    .select({ id: schema.creationCandidates.id, chapterId: schema.creationCandidates.chapterId })
    .from(schema.creationCandidates)
    .where(eq(schema.creationCandidates.id, candidateId))
    .get()
  if (row === undefined) return failure('target_missing', '这份候选稿不存在，可能已经被删掉了。')
  assertChapterInWork(deps.db, workId, row.chapterId)
  const preview = previewFinalize(deps.db, candidateId)
  const committed = commitFinalize(
    deps.db,
    candidateId,
    preview.baseChapterHash,
    preview.baseChapterUpdatedAt,
    preview.candidateHash,
    deps.now(),
  )
  const after = getChapterContent(deps.db, committed.chapterId)
  return {
    ok: true,
    result: {
      id: candidateId,
      candidateId,
      chapterId: committed.chapterId,
      wordCount: committed.wordCount,
      appliedHash: after === null ? null : hashCreationText(docToText(after.content)),
    },
    impact: [
      {
        kind: 'chapter',
        label: `采用候选稿写入《${preview.chapterTitle}》（${committed.wordCount} 字）`,
      },
    ],
    before: {
      candidateId,
      chapterId: preview.chapterId,
      title: preview.chapterTitle,
      text: preview.beforeText,
      updatedAt: preview.baseChapterUpdatedAt,
    },
  }
}

async function runBatchReplace(
  deps: AgentExecutorDeps,
  scope: AgentStepScope,
  step: ValidatedAgentPlanStep,
): Promise<AgentStepOutcome> {
  const workId = requireWorkId(scope)
  const find = requireString(step.args, 'find')
  const replace = typeof step.args.replace === 'string' ? step.args.replace : ''
  if (find.trim().length === 0) throw validation('要替换的内容是空的。')
  const scopeKind = step.args.scope === 'volume' || step.args.scope === 'chapter' ? step.args.scope : 'work'
  let volumeId: string | undefined
  let chapterIds: string[] | undefined
  if (scopeKind === 'volume') {
    volumeId = requireString(step.args, 'volumeId')
    assertVolumeInWork(deps.db, workId, volumeId)
  } else if (scopeKind === 'chapter') {
    const chapterId = requireString(step.args, 'chapterId')
    assertChapterInWork(deps.db, workId, chapterId)
    chapterIds = [chapterId]
  }

  // 只替换正文：作品大纲 / 章节大纲 / 设定 / 故事圣经 / 素材一律不碰（可解释、可回滚）。
  const preview = previewBatchReplace(deps.db, {
    workId,
    query: find,
    replacement: replace,
    options: { caseSensitive: true, regex: false },
    scope: {
      workOutline: false,
      chapterOutlines: false,
      settingLibrary: null,
      storyBible: null,
      materials: false,
      chapterBody: scopeKind === 'work' ? 'all' : scopeKind === 'volume' ? 'volume' : 'selected',
      ...(volumeId === undefined ? {} : { volumeId }),
      ...(chapterIds === undefined ? {} : { chapterIds }),
    },
  })
  if (preview.totalHits === 0) {
    return failure('no_hits', '没有找到要替换的内容，这一步没有改动任何东西。')
  }

  const now = deps.now()
  const batch = await prepareBatchReplace(deps.dataDir, now)
  const applied = await applyBatchReplaceChunk(
    deps.db,
    deps.dataDir,
    {
      workId,
      batchId: batch.batchId,
      query: find,
      replacement: replace,
      options: { caseSensitive: true, regex: false },
      chapterIds: preview.chapterIds,
      textTargets: preview.textTargets,
    },
    now,
  )

  return {
    ok: true,
    result: {
      id: batch.batchId,
      batchId: batch.batchId,
      hits: applied.hits,
      chapters: applied.chaptersDone,
    },
    impact: [
      {
        kind: 'text',
        label: `把「${find}」替换成「${replace}」：${applied.chaptersDone} 章、${applied.hits} 处`,
      },
    ],
    before: { batchId: batch.batchId, undoable: true },
  }
}

/** 回滚一步（第 5 步会按逆序调用；这里只暴露单步补偿所需的最小动作）。 */
export async function undoBatchReplaceStep(deps: AgentExecutorDeps, batchId: string): Promise<void> {
  await undoBatchReplace(deps.db, deps.dataDir, batchId, deps.now())
}


