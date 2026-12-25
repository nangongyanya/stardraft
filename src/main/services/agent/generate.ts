import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import type { Db } from '../../db/repositories'
import * as schema from '../../db/schema'
import { validation } from '../../errors'
import { AiClientError, streamAiChat, type AiFetch } from '../ai/client'
import type { SecretCipher } from '../ai/cipher'
import { buildCreationContext } from '../creationContext'
import { countCreationChars } from '../../../core/creation-text'
import { nextCandidateVersion } from '../creation'
import { resolveAgentProvider } from './planner'
import type { AgentGenerateCandidateRequest, AgentGeneratedCandidate } from './executor'

/**
 * v2.0 生成通道（tech §5.1）：`candidate.create` 的实际产出方。
 *
 * 复用章节共创的上下文编译（设定 / 故事圣经 / 前文结尾 / 章节计划），
 * 生成结果**只进候选稿表**，不直接改正文——采用与否由作者在本篇里点。
 */

export interface AgentGeneratorDeps {
  db: Db
  fetchImpl: AiFetch
  cipher?: SecretCipher
  now: () => number
  providerId?: string | null
}

export interface AgentGenerateHooks {
  signal: AbortSignal
  onDelta: (text: string) => void
}

const GENERATION_CONTEXT_BUDGET = 6000

export async function createAgentChapterCandidate(
  deps: AgentGeneratorDeps,
  request: AgentGenerateCandidateRequest,
  hooks: AgentGenerateHooks,
): Promise<AgentGeneratedCandidate> {
  const chapter = deps.db
    .select({
      id: schema.chapters.id,
      title: schema.chapters.title,
      outline: schema.chapters.outline,
    })
    .from(schema.chapters)
    .where(eq(schema.chapters.id, request.chapterId))
    .get()
  if (chapter === undefined) throw validation('这一章不存在，没法生成正文。')

  const provider = resolveAgentProvider({
    db: deps.db,
    fetchImpl: deps.fetchImpl,
    cipher: deps.cipher,
    now: deps.now,
    providerId: deps.providerId,
  })

  const manifest = buildCreationContext(deps.db, {
    workId: request.workId,
    chapterId: request.chapterId,
    budgetChars: GENERATION_CONTEXT_BUDGET,
  })
  const contextText = manifest.sources
    .filter((source) => source.included)
    .map((source) => `【${source.title}】\n${source.text}`)
    .join('\n\n')

  const prompt = [
    '你在帮一位网文作者写章节正文。只输出正文本身：不要章节标题、不要大纲、不要解释、不要 Markdown 标记。',
    '要求：第三人称，贴着主角视角写；用短句、多空行；把设定藏在动作与物件里，不要写成说明；结尾留一个小钩子。',
    chapter.outline.trim().length > 0 ? `本章大纲：\n${chapter.outline.trim()}` : '本章还没有大纲，按上下文合理推进。',
    request.instruction.trim().length > 0 ? `作者这一章的额外要求：\n${request.instruction.trim()}` : '',
    contextText.length > 0 ? `可用上下文：\n${contextText}` : '',
    `章节标题：《${chapter.title}》`,
  ]
    .filter((part) => part.length > 0)
    .join('\n\n')

  const response = await streamAiChat(deps.fetchImpl, provider, prompt, {
    signal: hooks.signal,
    onDelta: hooks.onDelta,
    responseFormat: 'text',
  })

  const text = response.outputText.trim()
  if (text.length === 0) throw new AiClientError('empty', '这次没有生成出正文。')
  const now = deps.now()
  const candidateId = randomUUID()
  const version = nextCandidateVersion(deps.db, request.chapterId, 'chapter', null)

  deps.db
    .insert(schema.creationCandidates)
    .values({
      id: candidateId,
      workId: request.workId,
      chapterId: request.chapterId,
      kind: 'chapter',
      sceneId: null,
      sceneTitleSnapshot: '',
      version,
      contentText: text,
      originSkill: 'chapter-drafter',
      status: 'active',
      runId: null,
      agentRunId: request.runId,
      parentCandidateId: null,
      planVersion: null,
      contextFingerprint: manifest.fingerprint,
      providerName: provider.name,
      model: provider.model,
      createdAt: now,
      updatedAt: now,
      appliedAt: null,
    })
    .run()

  return {
    candidateId,
    chapterId: request.chapterId,
    wordCount: countCreationChars(text),
    title: chapter.title,
  }
}
