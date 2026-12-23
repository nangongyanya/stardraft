import type { Result } from './types'

export type CreationPlanStatus = 'draft' | 'locked'
export type CreationThreadIntent = 'advance' | 'resolve'

export interface CreationThreadRef {
  threadId: string
  intent: CreationThreadIntent
  note?: string
}

export interface CreationArcPlanFields {
  goal: string
  conflict: string
  turns: string[]
  threads: CreationThreadRef[]
  taboos: string[]
}

export interface CreationArcPlanView extends CreationArcPlanFields {
  id: string
  workId: string
  volumeId: string
  status: CreationPlanStatus
  version: number
  createdAt: number
  updatedAt: number
  lockedAt: number | null
}

export interface CreationSceneFields {
  title: string
  goal: string
  obstacle: string
  turn: string
  result: string
  targetWords: number | null
  entityIds: string[]
  threads: CreationThreadRef[]
}

export interface CreationSceneView extends CreationSceneFields {
  id: string
  chapterPlanId: string
  workId: string
  chapterId: string
  sortOrder: number
  createdAt: number
  updatedAt: number
  deletedAt: number | null
}

export interface CreationChapterPlanFields {
  goal: string
  pov: string
  timeLabel: string
  place: string
  entryState: string
  targetWords: number | null
  mustHappen: string[]
  mustNotHappen: string[]
  threads: CreationThreadRef[]
  endHook: string
}

export interface CreationChapterPlanView extends CreationChapterPlanFields {
  id: string
  workId: string
  chapterId: string
  status: CreationPlanStatus
  version: number
  createdAt: number
  updatedAt: number
  lockedAt: number | null
}

export interface CreationChapterPlanGetView {
  plan: CreationChapterPlanView | null
  scenes: CreationSceneView[]
  referenceOutline: string
  volumeTitle: string
  chapterTitle: string
  sourceCarry: CreationCarryView | null
}

export interface CreationArcPlanGetView {
  plan: CreationArcPlanView | null
  volumeTitle: string
  chapters: Array<{ id: string; title: string; hasPlan: boolean; planStatus: CreationPlanStatus | null }>
}

export type CreationPlanProposalStatus = 'pending' | 'accepted' | 'rejected'
export type CreationPlanTargetKind = 'arc' | 'chapter'

export interface CreationPlanProposalView {
  id: string
  workId: string
  runId: string
  targetKind: CreationPlanTargetKind
  targetId: string
  field: string
  value: unknown
  rationale: string
  status: CreationPlanProposalStatus
  createdAt: number
  decidedAt: number | null
}

export type CreationContextGroupKey = 'plan' | 'canon' | 'worldThreads' | 'prevEnding' | 'summaries' | 'voice' | 'carry'

export interface CreationContextSourceRef {
  kind: string
  id: string
  chapterId?: string
  revision?: number | string
  updatedAt?: number
}

export interface CreationContextSourceView {
  key: string
  group: CreationContextGroupKey
  title: string
  text: string
  chars: number
  required: boolean
  truncated: boolean
  included: boolean
  originalChars?: number
  sourceRef: CreationContextSourceRef
}

export interface CreationContextGroupView {
  group: CreationContextGroupKey
  label: string
  sources: CreationContextSourceView[]
}

export interface CreationContextOverBudget {
  group: CreationContextGroupKey
  requiredChars: number
  extraChars: number
  message: string
}

export interface CreationContextBlocker {
  code: string
  message: string
}

export interface CreationContextManifest {
  version: 1
  budgetChars: number
  totalChars: number
  requiredChars: number
  includedChars: number
  groups: CreationContextGroupView[]
  sources: CreationContextSourceView[]
  selectedOptionalKeys: string[]
  defaultSelectedKeys: string[]
  overBudget: CreationContextOverBudget[]
  blockers: CreationContextBlocker[]
  fingerprint: string
  /** Human-readable notes about what was deliberately left out (A6 memory Top-N). */
  notes?: string[]
}

export interface CreationContextPreviewRequest {
  workId: string
  chapterId: string
  budgetChars?: number
  selectedOptionalKeys?: string[]
}

export interface CreationSourceSelection {
  budgetChars?: number
  selectedOptionalKeys?: string[]
}

export type CreationRunKind = 'arc-planner' | 'chapter-planner' | 'chapter-drafter' | 'scene-drafter' | 'review' | 'targeted-reviser' | 'memory-steward'
export type CreationRunStatus = 'running' | 'completed' | 'cancelled' | 'failed'

export interface CreationSelection {
  start: number
  end: number
}

export interface CreationPrepareRequest extends CreationSourceSelection {
  kind: CreationRunKind
  workId: string
  volumeId?: string
  chapterId?: string
  sceneIds?: string[]
  candidateId?: string
  selection?: CreationSelection
  instruction?: string
  /** A9: temporary provider chosen inline for this run; written back to the feature setting on success. */
  providerId?: string
}

export interface CreationRunPrepared {
  token: string
  kind: CreationRunKind
  workId: string
  providerId: string
  providerName: string
  model: string
  requestCount: number
  contextChars: number
  budgetChars: number
  contextFingerprint: string
  targetLabel: string
  expiresAt: number
  notes: string[]
}

export interface CreationPromptPreviewPart {
  label: string
  text: string
}

export interface CreationPromptPreview {
  kind: CreationRunKind
  providerId: string
  providerName: string
  model: string
  requestCount: number
  contextChars: number
  budgetChars: number
  contextFingerprint: string
  parts: CreationPromptPreviewPart[]
  notes: string[]
}

export interface CreationProviderOption {
  id: string
  name: string
  model: string
}

export interface CreationProviderConfig {
  options: CreationProviderOption[]
  globalProviderId: string | null
  taskProviderId: string | null
  effectiveProviderId: string | null
}

export interface CreationTokenUsage {
  runs: number
  promptTokens: number
  completionTokens: number
  totalTokens: number
  lastRunAt: number | null
}

export interface CreationRunView {
  id: string
  workId: string
  skill: CreationRunKind
  status: CreationRunStatus
  stage: string
  processed: number
  total: number
  providerName: string | null
  model: string | null
  errorCode: string | null
  errorMessage: string | null
  interrupted: boolean
  createdAt: number
  updatedAt: number
  finishedAt: number | null
}

export type CreationCandidateKind = 'scene' | 'chapter'
export type CreationCandidateStatus = 'active' | 'applied' | 'deleted'
export type CreationCandidateOrigin = 'scene-drafter' | 'chapter-drafter' | 'targeted-reviser' | 'manual' | 'assemble'

export interface CreationCandidateView {
  id: string
  workId: string
  chapterId: string
  kind: CreationCandidateKind
  sceneId: string | null
  sceneTitleSnapshot: string
  version: number
  contentText: string
  originSkill: CreationCandidateOrigin
  status: CreationCandidateStatus
  runId: string | null
  parentCandidateId: string | null
  planVersion: number | null
  contextFingerprint: string | null
  providerName: string | null
  model: string | null
  createdAt: number
  updatedAt: number
  appliedAt: number | null
}

export interface CreationCandidateSourceView {
  sceneId: string
  sceneTitleSnapshot: string
  sceneCandidateId: string
  version: number | null
  status: string
  sortOrder: number
}

export interface CreationCandidateDetailView {
  candidate: CreationCandidateView
  sources: CreationCandidateSourceView[]
}

export interface CreationAssemblePick {
  sceneId: string
  sceneCandidateId: string
}

export type CreationReviewStatus = 'open' | 'handled' | 'ignored' | 'false_positive'
export type CreationReviewSkill = 'voice-guardian' | 'de-ai-prose-editor'

export interface CreationReviewFindingView {
  id: string
  workId: string
  chapterId: string
  candidateId: string
  runId: string
  skill: CreationReviewSkill
  category: string
  title: string
  explanation: string
  suggestion: string
  quoteText: string
  quoteStart: number | null
  quoteEnd: number | null
  status: CreationReviewStatus
  note: string
  createdAt: number
  updatedAt: number
}

export type CreationMemoryProposalKind = 'summary' | 'entry' | 'timeline' | 'commitment'
export type CreationMemoryProposalOperation = 'create' | 'update'
export type CreationMemoryProposalStatus = 'pending' | 'accepted' | 'rejected'

export interface CreationMemoryEvidence {
  chapterId: string
  quote: string
  quoteDigest?: string
}

export interface CreationMemoryProposalView {
  id: string
  workId: string
  chapterId: string
  runId: string
  kind: CreationMemoryProposalKind
  operation: CreationMemoryProposalOperation
  targetId: string | null
  payload: unknown
  rationale: string
  evidence: CreationMemoryEvidence[]
  sourceChapterUpdatedAt: number
  status: CreationMemoryProposalStatus
  acceptedTargetId: string | null
  conflictCode: string | null
  stale: boolean
  createdAt: number
  decidedAt: number | null
}

export type CreationCarryItemKind = 'ending' | 'state' | 'fact' | 'thread' | 'hook' | 'open'

export interface CreationCarryItem {
  id: string
  kind: CreationCarryItemKind
  text: string
  sourceRefs: string[]
  include: boolean
  edited: boolean
}

export interface CreationCarryView {
  id: string
  workId: string
  sourceChapterId: string
  runId: string | null
  items: CreationCarryItem[]
  version: number
  sourceChapterUpdatedAt: number
  stale: boolean
  createdAt: number
  updatedAt: number
}

export interface CreationFinalizeLinkPreview {
  entityIds: string[]
  entityNames: string[]
  threadIds: string[]
  threadNames: string[]
}

export interface CreationFinalizePreview {
  candidateId: string
  candidateVersion: number
  chapterId: string
  chapterTitle: string
  baseChapterHash: string
  baseChapterUpdatedAt: number
  candidateHash: string
  beforeText: string
  afterText: string
  beforeWordCount: number
  afterWordCount: number
  wordDelta: number
  blockers: CreationContextBlocker[]
  /** 按已锁定的弧线/蓝图/场景计划自动关联到本章的设定实体与情节线/伏笔。 */
  links: CreationFinalizeLinkPreview
}

export interface CreationFinalizeCommitResult {
  candidateId: string
  chapterId: string
  updatedAt: number
  wordCount: number
  snapshotId: string
  linkedEntityIds: string[]
  linkedThreadIds: string[]
}

export interface CreationMemoryProposalPayloadEntry {
  // entry payloads follow StoryEntryInput; kept as unknown until validated in the main process.
  [key: string]: unknown
}

export type CreationInvokeRequest =
  | { op: 'plans.arcGet'; workId: string; volumeId: string }
  | { op: 'plans.arcSave'; input: CreationArcPlanSaveRequest }
  | { op: 'plans.arcSetLock'; workId: string; volumeId: string; locked: boolean; expectedVersion: number }
  | { op: 'plans.chapterGet'; workId: string; chapterId: string }
  | { op: 'plans.chapterSave'; input: CreationChapterPlanSaveRequest }
  | { op: 'plans.chapterSetLock'; workId: string; chapterId: string; locked: boolean; expectedVersion: number }
  | { op: 'planProposals.list'; workId: string; status?: CreationPlanProposalStatus | 'all' }
  | { op: 'planProposals.resolve'; ids: string[]; decision: 'accept' | 'reject' }
  | { op: 'context.preview'; request: CreationContextPreviewRequest }
  | { op: 'prompt.preview'; request: CreationPrepareRequest }
  | { op: 'providers.get' }
  | { op: 'providers.setTask'; providerId: string | null }
  | { op: 'runs.prepare'; request: CreationPrepareRequest }
  | { op: 'runs.start'; token: string }
  | { op: 'runs.cancel'; runId: string }
  | { op: 'runs.get'; runId: string }
  | { op: 'runs.list'; workId: string }
  | { op: 'candidates.list'; chapterId: string }
  | { op: 'candidates.get'; id: string }
  | { op: 'candidates.edit'; candidateId: string; expectedUpdatedAt: number; text: string }
  | { op: 'candidates.createManual'; chapterId: string; title: string; text: string }
  | { op: 'stats.tokens'; workId: string }
  | { op: 'candidates.delete'; candidateId: string }
  | { op: 'candidates.assemble'; chapterId: string; picks: CreationAssemblePick[] }
  | { op: 'review.findings.list'; candidateId: string; status?: CreationReviewStatus | 'all' }
  | { op: 'review.findings.updateStatus'; id: string; status: CreationReviewStatus; note?: string }
  | { op: 'memory.proposals.list'; chapterId: string; status?: CreationMemoryProposalStatus | 'all' }
  | { op: 'memory.proposals.resolve'; ids: string[]; decision: 'accept' | 'reject' }
  | { op: 'carry.get'; chapterId: string }
  | { op: 'carry.save'; chapterId: string; items: CreationCarryItem[]; expectedVersion: number | null }
  | { op: 'finalize.preview'; candidateId: string }
  | { op: 'finalize.commit'; candidateId: string; expectedChapterHash: string; expectedChapterUpdatedAt: number; expectedCandidateHash: string }

export interface CreationArcPlanSaveRequest extends CreationArcPlanFields {
  workId: string
  volumeId: string
  expectedVersion: number | null
}

export interface CreationChapterPlanSaveRequest extends CreationChapterPlanFields {
  workId: string
  chapterId: string
  expectedVersion: number | null
  scenes: Array<CreationSceneFields & { id?: string }>
}

export interface CreationState {
  arc: CreationArcPlanGetView | null
  chapter: CreationChapterPlanGetView | null
  context: CreationContextManifest | null
  candidates: CreationCandidateView[]
  planProposals: CreationPlanProposalView[]
  findings: CreationReviewFindingView[]
  memoryProposals: CreationMemoryProposalView[]
  carry: CreationCarryView | null
  run: CreationRunView | null
}

export type CreationResultMap = {
  'plans.arcGet': CreationArcPlanGetView
  'plans.arcSave': CreationArcPlanView
  'plans.arcSetLock': CreationArcPlanView
  'plans.chapterGet': CreationChapterPlanGetView
  'plans.chapterSave': CreationChapterPlanGetView
  'plans.chapterSetLock': CreationChapterPlanGetView
  'planProposals.list': CreationPlanProposalView[]
  'planProposals.resolve': { accepted: number; rejected: number }
  'context.preview': CreationContextManifest
  'prompt.preview': CreationPromptPreview
  'providers.get': CreationProviderConfig
  'providers.setTask': { taskProviderId: string | null }
  'runs.prepare': CreationRunPrepared
  'runs.start': CreationRunView
  'runs.cancel': boolean
  'runs.get': CreationRunView
  'runs.list': CreationRunView[]
  'candidates.list': CreationCandidateView[]
  'candidates.get': CreationCandidateDetailView
  'candidates.edit': CreationCandidateView
  'candidates.createManual': CreationCandidateView
  'stats.tokens': CreationTokenUsage
  'candidates.delete': null
  'candidates.assemble': CreationCandidateView
  'review.findings.list': CreationReviewFindingView[]
  'review.findings.updateStatus': CreationReviewFindingView
  'memory.proposals.list': CreationMemoryProposalView[]
  'memory.proposals.resolve': { accepted: number; rejected: number; skipped: Array<{ id: string; conflictCode: string }> }
  'carry.get': CreationCarryView | null
  'carry.save': CreationCarryView
  'finalize.preview': CreationFinalizePreview
  'finalize.commit': CreationFinalizeCommitResult
}

export interface CreationApi {
  plans: {
    arcGet(workId: string, volumeId: string): Promise<Result<CreationArcPlanGetView>>
    arcSave(input: CreationArcPlanSaveRequest): Promise<Result<CreationArcPlanView>>
    arcSetLock(workId: string, volumeId: string, locked: boolean, expectedVersion: number): Promise<Result<CreationArcPlanView>>
    chapterGet(workId: string, chapterId: string): Promise<Result<CreationChapterPlanGetView>>
    chapterSave(input: CreationChapterPlanSaveRequest): Promise<Result<CreationChapterPlanGetView>>
    chapterSetLock(workId: string, chapterId: string, locked: boolean, expectedVersion: number): Promise<Result<CreationChapterPlanGetView>>
  }
  planProposals: {
    list(workId: string, status?: CreationPlanProposalStatus | 'all'): Promise<Result<CreationPlanProposalView[]>>
    resolve(ids: string[], decision: 'accept' | 'reject'): Promise<Result<{ accepted: number; rejected: number }>>
  }
  context: { preview(request: CreationContextPreviewRequest): Promise<Result<CreationContextManifest>> }
  prompt: { preview(request: CreationPrepareRequest): Promise<Result<CreationPromptPreview>> }
  providers: {
    get(): Promise<Result<CreationProviderConfig>>
    setTask(providerId: string | null): Promise<Result<{ taskProviderId: string | null }>>
  }
  runs: {
    prepare(request: CreationPrepareRequest): Promise<Result<CreationRunPrepared>>
    start(token: string): Promise<Result<CreationRunView>>
    cancel(runId: string): Promise<Result<boolean>>
    get(runId: string): Promise<Result<CreationRunView>>
    list(workId: string): Promise<Result<CreationRunView[]>>
    onEvent(listener: (event: CreationRunView) => void): () => void
  }
  candidates: {
    list(chapterId: string): Promise<Result<CreationCandidateView[]>>
    get(id: string): Promise<Result<CreationCandidateDetailView>>
    edit(candidateId: string, expectedUpdatedAt: number, text: string): Promise<Result<CreationCandidateView>>
    createManual(chapterId: string, title: string, text: string): Promise<Result<CreationCandidateView>>
    delete(candidateId: string): Promise<Result<null>>
    assemble(chapterId: string, picks: CreationAssemblePick[]): Promise<Result<CreationCandidateView>>
  }
  review: {
    findings: {
      list(candidateId: string, status?: CreationReviewStatus | 'all'): Promise<Result<CreationReviewFindingView[]>>
      updateStatus(id: string, status: CreationReviewStatus, note?: string): Promise<Result<CreationReviewFindingView>>
    }
  }
  memory: {
    proposals: {
      list(chapterId: string, status?: CreationMemoryProposalStatus | 'all'): Promise<Result<CreationMemoryProposalView[]>>
      resolve(ids: string[], decision: 'accept' | 'reject'): Promise<Result<{ accepted: number; rejected: number; skipped: Array<{ id: string; conflictCode: string }> }>>
    }
  }
  carry: {
    get(chapterId: string): Promise<Result<CreationCarryView | null>>
    save(chapterId: string, items: CreationCarryItem[], expectedVersion: number | null): Promise<Result<CreationCarryView>>
  }
  finalize: {
    preview(candidateId: string): Promise<Result<CreationFinalizePreview>>
    commit(candidateId: string, expectedChapterHash: string, expectedChapterUpdatedAt: number, expectedCandidateHash: string): Promise<Result<CreationFinalizeCommitResult>>
  }
  stats: { tokens(workId: string): Promise<Result<CreationTokenUsage>> }
}
