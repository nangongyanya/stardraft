import { z } from 'zod'

const id = z.string().min(1).max(100)
const nullableId = id.nullable()
export const storyEvidenceInputSchema = z.object({ chapterId: id, quoteText: z.string().trim().min(1).max(2000) }).strict()
export const storyEntryInputSchema = z.object({
  workId: id, kind: z.enum(['fact','state','rule','knowledge','observation']), subjectEntityId: nullableId,
  predicateKey: z.string().trim().min(1).max(80), valueText: z.string().max(500), payload: z.record(z.string(), z.unknown()),
  statement: z.string().trim().min(1).max(2000), scopeFromChapterId: nullableId, scopeToChapterId: nullableId,
  storyTimeText: z.string().max(200), notes: z.string().max(1000), evidence: z.array(storyEvidenceInputSchema).max(20),
}).strict()
export const storyEntryUpdateSchema = z.object({ id, expectedVersion: z.number().int().positive(), input: storyEntryInputSchema }).strict()
export const storyEntryStatusSchema = z.object({ id, expectedVersion: z.number().int().positive(), action: z.enum(['lock','unlock','void','restore']) }).strict()
export const storyProposalResolveSchema = z.object({ ids: z.array(id).min(1).max(200), decision: z.enum(['accept','reject']) }).strict()
export const storyFindingStatusSchema = z.object({ id, status: z.enum(['open','handled','ignored','false_positive']), note: z.string().max(500).default('') }).strict()
export const storySummarySaveSchema = z.object({ id: id.optional(), workId: id, targetKind: z.enum(['chapter','volume']), targetId: id, content: z.string().trim().min(1).max(4000) }).strict()
export const storyVoiceSaveSchema = z.object({ id: nullableId, workId: id, scope: z.enum(['narrative','character']), entityId: nullableId, name: z.string().max(80), pov: z.string().max(80), tense: z.string().max(80), styleNotes: z.string().max(4000), forbiddenPhrases: z.array(z.string().max(80)).max(100) }).strict()
export const storyVoiceSampleAddSchema = z.object({ profileId: id, chapterId: id, quoteText: z.string().trim().min(1).max(2000), note: z.string().max(500) }).strict()
export const storyVoiceSampleRemoveSchema = z.object({ id }).strict()
export const storyRunRequestSchema = z.object({ workId: id, skill: z.enum(['canon-extractor','continuity-auditor','thread-auditor','memory-steward']), chapterIds: z.array(id).min(1).max(500), useAi: z.boolean() }).strict()
export const storyRunStartSchema = z.object({ token: z.string().min(1).max(200) }).strict()
export const storyIdSchema = z.object({ id }).strict()
export const storyRunIdSchema = z.object({ runId: id }).strict()
export const storyWorkIdSchema = z.object({ workId: id }).strict()
export const storyProposalsListSchema = z.object({ workId: id, status: z.enum(['pending','accepted','rejected','stale','all']).optional() }).strict()
export const storyAuditRunSchema = z.object({ workId: id, chapterIds: z.array(id).min(1).nullable(), skill: z.enum(['continuity-auditor','thread-auditor']).default('continuity-auditor') }).strict()
export const storyEntryRevisionListSchema = z.object({ entryId: id }).strict()
export const storyCommitmentSaveSchema = z.object({
  threadId: id, trackingState: z.enum(['tracking','resolved','abandoned']),
  expectedFromChapterId: nullableId, expectedToChapterId: nullableId, lastProgressChapterId: nullableId,
  resolvedChapterId: nullableId, reason: z.string().max(1000),
}).strict()
export const storyCommitmentEvidenceAddSchema = z.object({
  threadId: id, chapterId: id, quoteText: z.string().trim().min(1).max(2000), kind: z.enum(['progress','resolved']),
}).strict()
export const storyCommitmentEvidenceRemoveSchema = z.object({ id }).strict()
export const storyTaskProviderSchema = z.object({ providerId: nullableId }).strict()
