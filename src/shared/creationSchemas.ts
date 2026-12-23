import { z } from 'zod'

const id = z.string().trim().min(1).max(100)
const stringList = z.array(z.string().trim().min(1).max(2000)).max(100)
const targetWords = z.number().int().min(0).max(200000).nullable()

export const creationThreadRefSchema = z.object({
  threadId: id,
  intent: z.enum(['advance', 'resolve']),
  note: z.string().max(500).optional(),
}).strict()
export const creationThreadListSchema = z.array(creationThreadRefSchema).max(100)

export const creationArcFieldsSchema = z.object({
  goal: z.string().max(4000),
  conflict: z.string().max(4000),
  turns: stringList,
  threads: creationThreadListSchema,
  taboos: stringList,
}).strict()

export const creationArcSaveSchema = creationArcFieldsSchema.extend({
  workId: id,
  volumeId: id,
  expectedVersion: z.number().int().positive().nullable(),
}).strict()

export const creationSceneFieldsSchema = z.object({
  title: z.string().max(120),
  goal: z.string().max(2000),
  obstacle: z.string().max(2000),
  turn: z.string().max(2000),
  result: z.string().max(2000),
  targetWords,
  entityIds: z.array(id).max(100),
  threads: creationThreadListSchema,
}).strict()

export const creationChapterFieldsSchema = z.object({
  goal: z.string().max(4000),
  pov: z.string().max(500),
  timeLabel: z.string().max(500),
  place: z.string().max(500),
  entryState: z.string().max(4000),
  targetWords,
  mustHappen: stringList,
  mustNotHappen: stringList,
  threads: creationThreadListSchema,
  endHook: z.string().max(4000),
}).strict()

export const creationChapterSaveSchema = creationChapterFieldsSchema.extend({
  workId: id,
  chapterId: id,
  expectedVersion: z.number().int().positive().nullable(),
  scenes: z.array(creationSceneFieldsSchema.extend({ id: id.optional() }).strict()).max(60),
}).strict()

export const creationArcLockSchema = z.object({ workId: id, volumeId: id, locked: z.boolean(), expectedVersion: z.number().int().positive() }).strict()
export const creationChapterLockSchema = z.object({ workId: id, chapterId: id, locked: z.boolean(), expectedVersion: z.number().int().positive() }).strict()

export const creationPlanProposalListSchema = z.object({ workId: id, status: z.enum(['pending', 'accepted', 'rejected', 'all']).optional() }).strict()
export const creationPlanProposalResolveSchema = z.object({ ids: z.array(id).min(1).max(200), decision: z.enum(['accept', 'reject']) }).strict()

export const creationContextPreviewSchema = z.object({
  workId: id,
  chapterId: id,
  budgetChars: z.number().int().min(2000).max(50000).optional(),
  selectedOptionalKeys: z.array(z.string().min(1).max(300)).max(200).optional(),
}).strict()

const selectionSchema = z.object({ start: z.number().int().min(0).max(200000), end: z.number().int().min(0).max(200000) }).strict()

const sourceSelection = {
  budgetChars: z.number().int().min(2000).max(50000).optional(),
  selectedOptionalKeys: z.array(z.string().min(1).max(300)).max(200).optional(),
}

const providerSelection = { providerId: id.optional() }

export const creationPrepareSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('arc-planner'), workId: id, volumeId: id, ...providerSelection }).strict(),
  z.object({ kind: z.literal('chapter-planner'), workId: id, chapterId: id, ...providerSelection }).strict(),
  z.object({ kind: z.literal('chapter-drafter'), workId: id, chapterId: id, ...sourceSelection, ...providerSelection }).strict(),
  z.object({ kind: z.literal('scene-drafter'), workId: id, chapterId: id, sceneIds: z.array(id).min(1).max(30), ...sourceSelection, ...providerSelection }).strict(),
  z.object({ kind: z.literal('review'), workId: id, candidateId: id, ...providerSelection }).strict(),
  z.object({ kind: z.literal('targeted-reviser'), workId: id, candidateId: id, selection: selectionSchema, instruction: z.string().max(1000).optional(), ...providerSelection }).strict(),
  z.object({ kind: z.literal('memory-steward'), workId: id, chapterId: id, ...sourceSelection, ...providerSelection }).strict(),
])

export const creationRunStartSchema = z.object({ token: z.string().min(1).max(300) }).strict()
export const creationRunIdSchema = z.object({ runId: id }).strict()
export const creationRunListSchema = z.object({ workId: id }).strict()

export const creationCandidateListSchema = z.object({ chapterId: id }).strict()
export const creationCandidateGetSchema = z.object({ id }).strict()
export const creationCandidateEditSchema = z.object({ candidateId: id, expectedUpdatedAt: z.number().int().nonnegative(), text: z.string().min(1).max(200000) }).strict()
export const creationCandidateDeleteSchema = z.object({ candidateId: id }).strict()
export const creationAssembleSchema = z.object({
  chapterId: id,
  picks: z.array(z.object({ sceneId: id, sceneCandidateId: id }).strict()).min(1).max(60),
}).strict()

export const creationFindingListSchema = z.object({ candidateId: id, status: z.enum(['open', 'handled', 'ignored', 'false_positive', 'all']).optional() }).strict()
export const creationFindingStatusSchema = z.object({ id, status: z.enum(['open', 'handled', 'ignored', 'false_positive']), note: z.string().max(500).optional() }).strict()

export const creationMemoryListSchema = z.object({ chapterId: id, status: z.enum(['pending', 'accepted', 'rejected', 'all']).optional() }).strict()
export const creationMemoryResolveSchema = z.object({ ids: z.array(id).min(1).max(200), decision: z.enum(['accept', 'reject']) }).strict()

export const creationCarryGetSchema = z.object({ chapterId: id }).strict()
export const creationCarryItemSchema = z.object({
  id: id,
  kind: z.enum(['ending', 'state', 'fact', 'thread', 'hook', 'open']),
  text: z.string().trim().min(1).max(4000),
  sourceRefs: z.array(z.string().max(500)).max(30),
  include: z.boolean(),
  edited: z.boolean(),
}).strict()
export const creationCarrySaveSchema = z.object({
  chapterId: id,
  items: z.array(creationCarryItemSchema).max(80),
  expectedVersion: z.number().int().positive().nullable(),
}).strict()

export const creationFinalizePreviewSchema = z.object({ candidateId: id }).strict()
export const creationFinalizeCommitSchema = z.object({
  candidateId: id,
  expectedChapterHash: z.string().length(64),
  expectedChapterUpdatedAt: z.number().int().nonnegative(),
  expectedCandidateHash: z.string().length(64),
}).strict()

export const creationInvokeRequestSchema = z.discriminatedUnion('op', [
  z.object({ op: z.literal('plans.arcGet'), workId: id, volumeId: id }).strict(),
  z.object({ op: z.literal('plans.arcSave'), input: creationArcSaveSchema }).strict(),
  z.object({ op: z.literal('plans.arcSetLock'), workId: id, volumeId: id, locked: z.boolean(), expectedVersion: z.number().int().positive() }).strict(),
  z.object({ op: z.literal('plans.chapterGet'), workId: id, chapterId: id }).strict(),
  z.object({ op: z.literal('plans.chapterSave'), input: creationChapterSaveSchema }).strict(),
  z.object({ op: z.literal('plans.chapterSetLock'), workId: id, chapterId: id, locked: z.boolean(), expectedVersion: z.number().int().positive() }).strict(),
  z.object({ op: z.literal('planProposals.list'), workId: id, status: z.enum(['pending', 'accepted', 'rejected', 'all']).optional() }).strict(),
  z.object({ op: z.literal('planProposals.resolve'), ids: z.array(id).min(1).max(200), decision: z.enum(['accept', 'reject']) }).strict(),
  z.object({ op: z.literal('context.preview'), request: creationContextPreviewSchema }).strict(),
  z.object({ op: z.literal('prompt.preview'), request: creationPrepareSchema }).strict(),
  z.object({ op: z.literal('providers.get') }).strict(),
  z.object({ op: z.literal('providers.setTask'), providerId: id.nullable() }).strict(),
  z.object({ op: z.literal('runs.prepare'), request: creationPrepareSchema }).strict(),
  z.object({ op: z.literal('runs.start'), token: z.string().min(1).max(300) }).strict(),
  z.object({ op: z.literal('runs.cancel'), runId: id }).strict(),
  z.object({ op: z.literal('runs.get'), runId: id }).strict(),
  z.object({ op: z.literal('runs.list'), workId: id }).strict(),
  z.object({ op: z.literal('candidates.list'), chapterId: id }).strict(),
  z.object({ op: z.literal('candidates.get'), id }).strict(),
  z.object({ op: z.literal('candidates.edit'), candidateId: id, expectedUpdatedAt: z.number().int().nonnegative(), text: z.string().min(1).max(200000) }).strict(),
  z.object({ op: z.literal('candidates.createManual'), chapterId: id, title: z.string().trim().max(120), text: z.string().min(1).max(200000) }).strict(),
  z.object({ op: z.literal('stats.tokens'), workId: id }).strict(),
  z.object({ op: z.literal('candidates.delete'), candidateId: id }).strict(),
  z.object({ op: z.literal('candidates.assemble'), chapterId: id, picks: z.array(z.object({ sceneId: id, sceneCandidateId: id }).strict()).min(1).max(60) }).strict(),
  z.object({ op: z.literal('review.findings.list'), candidateId: id, status: z.enum(['open', 'handled', 'ignored', 'false_positive', 'all']).optional() }).strict(),
  z.object({ op: z.literal('review.findings.updateStatus'), id, status: z.enum(['open', 'handled', 'ignored', 'false_positive']), note: z.string().max(500).optional() }).strict(),
  z.object({ op: z.literal('memory.proposals.list'), chapterId: id, status: z.enum(['pending', 'accepted', 'rejected', 'all']).optional() }).strict(),
  z.object({ op: z.literal('memory.proposals.resolve'), ids: z.array(id).min(1).max(200), decision: z.enum(['accept', 'reject']) }).strict(),
  z.object({ op: z.literal('carry.get'), chapterId: id }).strict(),
  z.object({ op: z.literal('carry.save'), chapterId: id, items: z.array(creationCarryItemSchema).max(80), expectedVersion: z.number().int().positive().nullable() }).strict(),
  z.object({ op: z.literal('finalize.preview'), candidateId: id }).strict(),
  z.object({ op: z.literal('finalize.commit'), candidateId: id, expectedChapterHash: z.string().length(64), expectedChapterUpdatedAt: z.number().int().nonnegative(), expectedCandidateHash: z.string().length(64) }).strict(),
])

// ---- AI output schemas (all strictly validated in the main process) ----
const schemaVersion = z.literal(1)

export const creationPlanAiProposalSchema = z.object({
  field: z.string().min(1).max(40),
  value: z.unknown(),
  rationale: z.string().max(2000).optional(),
}).strict()
export const creationPlanAiResponseSchema = z.object({
  schemaVersion,
  proposals: z.array(creationPlanAiProposalSchema).max(50),
}).strict()

export const creationSceneAiResponseSchema = z.object({ schemaVersion, text: z.string().min(1).max(50000) }).strict()

const reviewFinding = z.object({
  category: z.enum(['voice', 'pov', 'tense', 'forbidden-phrase', 'cliche', 'repetition', 'summary-tone', 'over-explanation', 'metaphor', 'coincidence', 'character', 'continuity', 'transition', 'other']),
  title: z.string().trim().min(1).max(200),
  explanation: z.string().trim().min(1).max(2000),
  suggestion: z.string().max(2000).optional(),
  quote: z.string().trim().min(1).max(5000),
}).strict()
export const creationReviewAiResponseSchema = z.object({ schemaVersion, findings: z.array(reviewFinding).max(30) }).strict()

export const creationRevisionAiResponseSchema = z.object({
  schemaVersion,
  replacement: z.string().max(50000),
  rationale: z.string().max(1000).optional(),
}).strict()

export const creationSummaryAiResponseSchema = z.object({ schemaVersion, summary: z.string().trim().min(1).max(4000) }).strict()

export const creationMemoryAiProposalSchema = z.object({
  kind: z.enum(['entry', 'timeline', 'commitment']),
  operation: z.enum(['create', 'update']),
  targetId: z.string().max(100).optional(),
  payload: z.record(z.string(), z.unknown()),
  rationale: z.string().max(2000).optional(),
  quotes: z.array(z.string().trim().min(1).max(5000)).max(10).optional(),
}).strict()
export const creationCarryAiItemSchema = z.object({
  kind: z.enum(['ending', 'state', 'fact', 'thread', 'hook', 'open']),
  text: z.string().trim().min(1).max(4000),
  sourceRefs: z.array(z.string().max(500)).max(10).optional(),
}).strict()
export const creationMemoryAiResponseSchema = z.object({
  schemaVersion,
  proposals: z.array(creationMemoryAiProposalSchema).max(60),
  carry: z.array(creationCarryAiItemSchema).max(40),
}).strict()

export const creationReviewSkillList = ['voice-guardian', 'de-ai-prose-editor'] as const
