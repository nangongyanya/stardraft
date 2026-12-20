export type StoryEntryKind = 'fact' | 'state' | 'rule' | 'knowledge' | 'observation'
export type StoryEntryStatus = 'confirmed' | 'locked' | 'void'
export type StorySeverity = 'hard' | 'risk' | 'suggestion' | 'unverified'

export interface StoryEvidenceInput {
  chapterId: string
  quoteText: string
}

export interface StoryEvidenceView extends StoryEvidenceInput {
  id: string
  chapterTitle: string
  quoteStart: number | null
  quoteEnd: number | null
  evidenceCurrent: boolean
}

export interface StoryEntryInput {
  workId: string
  kind: StoryEntryKind
  subjectEntityId: string | null
  predicateKey: string
  valueText: string
  payload: Record<string, unknown>
  statement: string
  scopeFromChapterId: string | null
  scopeToChapterId: string | null
  storyTimeText: string
  notes: string
  evidence: StoryEvidenceInput[]
}

export interface StoryEntryView {
  id: string
  workId: string
  kind: StoryEntryKind
  subjectEntityId: string | null
  subjectName: string | null
  predicateKey: string
  valueText: string
  payload: Record<string, unknown>
  statement: string
  scopeFromChapterId: string | null
  scopeToChapterId: string | null
  scopeFromTitle: string | null
  scopeToTitle: string | null
  storyTimeText: string
  status: StoryEntryStatus
  origin: 'manual' | 'ai_confirmed'
  notes: string
  version: number
  createdAt: number
  updatedAt: number
  evidence: StoryEvidenceView[]
}

export type StoryProposalKind = 'entity' | 'fact' | 'state' | 'rule' | 'knowledge' | 'observation' | 'timeline' | 'commitment' | 'voice'

export interface StoryProposalView {
  id: string
  workId: string
  runId: string | null
  kind: StoryProposalKind
  operation: 'create' | 'update'
  targetId: string | null
  targetVersion: number | null
  payload: Record<string, unknown>
  evidence: StoryEvidenceInput[]
  rationale: string
  status: 'pending' | 'accepted' | 'rejected' | 'stale'
  conflict: string | null
  createdAt: number
}

export interface StoryFindingEvidence {
  chapterId: string | null
  chapterTitle: string
  quoteText: string
  available: boolean
}

export interface StoryFindingBasis {
  entryId?: string
  threadId?: string
  timelineEventId?: string
  label: string
  statement: string
  evidence?: StoryFindingEvidence[]
}

export interface StoryFindingView {
  id: string
  reportId: string
  kind: 'deterministic' | 'ai_tip'
  severity: StorySeverity
  ruleId: string | null
  category: string
  title: string
  explanation: string
  suggestion: string
  status: 'open' | 'handled' | 'ignored' | 'false_positive'
  note: string
  evidence: StoryFindingEvidence[]
  basis: StoryFindingBasis[]
  createdAt: number
  updatedAt: number
}

export interface StoryReportView {
  id: string
  workId: string
  parentReportId: string | null
  skill: 'continuity-auditor' | 'thread-auditor'
  mode: 'local' | 'ai_tips'
  ruleSetVersion: string
  storyRevision: number
  providerName: string | null
  model: string | null
  createdAt: number
  completedAt: number
  stale: boolean
  staleReason: string | null
  findings: StoryFindingView[]
}

export interface StoryRunView {
  id: string
  workId: string
  skill: 'canon-extractor' | 'continuity-auditor' | 'thread-auditor' | 'memory-steward'
  mode: 'local' | 'ai'
  status: 'running' | 'completed' | 'cancelled' | 'failed'
  stage: string
  processed: number
  total: number
  providerName: string | null
  model: string | null
  errorMessage: string | null
  interrupted: boolean
  createdAt: number
  finishedAt: number | null
}

export type StoryRunEvent = StoryRunView

export interface StoryOverview {
  workId: string
  confirmed: number
  locked: number
  pending: number
  hardOpen: number
  riskOpen: number
  summaryConfirmed: number
  summaryDraft: number
  summaryStale: number
  totalChapters: number
  revision: number
  provider: { name: string; model: string } | null
  latestReportId: string | null
}

export interface StorySummaryView {
  id: string
  workId: string
  targetKind: 'chapter' | 'volume'
  targetId: string
  targetTitle: string
  content: string
  status: 'draft' | 'confirmed' | 'superseded'
  origin: 'manual' | 'ai'
  providerName: string | null
  model: string | null
  sourceHash: string
  stale: boolean
  updatedAt: number
  version: number
}

export interface StoryVoiceProfileView {
  id: string
  workId: string
  scope: 'narrative' | 'character'
  entityId: string | null
  name: string
  pov: string
  tense: string
  styleNotes: string
  forbiddenPhrases: string[]
  samples: Array<{ id: string; chapterId: string | null; chapterTitle: string; quoteText: string; note: string }>
  updatedAt: number
  version: number
}

export interface StoryRunRequest {
  workId: string
  skill: 'canon-extractor' | 'continuity-auditor' | 'thread-auditor' | 'memory-steward'
  chapterIds: string[]
  useAi: boolean
}

export interface StoryRunPrepareView {
  token: string
  workId: string
  skill: StoryRunRequest['skill']
  chapterIds: string[]
  chapterCount: number
  totalChars: number
  estimatedRequests: number
  providerName: string
  model: string
  expiresAt: number
}

export interface StoryRunStartRequest {
  token: string
}

export type StoryRevisionActor = 'author_manual' | 'author_proposal_accept' | 'author_conflict_resolve'

export interface StoryEntryRevisionView {
  id: string
  entryId: string
  version: number
  changedAt: number
  changedFields: Record<string, unknown>
  actorKind: StoryRevisionActor
  proposalId: string | null
}

export interface StoryCommitmentEvidenceView {
  id: string
  chapterId: string | null
  chapterTitle: string
  quoteText: string
  kind: 'progress' | 'resolved'
  createdAt: number
  evidenceCurrent: boolean
}

export interface StoryCommitmentView {
  threadId: string
  workId: string
  name: string
  type: 'plot_thread' | 'foreshadowing'
  legacyStatus: string
  chapterCount: number
  trackingState: 'tracking' | 'resolved' | 'abandoned'
  expectedFromChapterId: string | null
  expectedToChapterId: string | null
  lastProgressChapterId: string | null
  resolvedChapterId: string | null
  reason: string
  updatedAt: number
  hasExtension: boolean
  evidence: StoryCommitmentEvidenceView[]
}
