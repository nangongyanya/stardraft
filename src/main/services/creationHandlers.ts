import type { Db } from '../db/repositories'
import { AppError } from '../errors'
import type {
  CreationInvokeRequest, CreationResultMap, CreationRunPrepared, CreationRunView,
} from '@shared/creation'
import {
  assembleCandidate, commitFinalize, createManualCandidate, deleteCandidate, editCandidate, getArcPlanView, getCandidateDetail, getCarry,
  getChapterPlanView, listCandidates, listFindings, listPlanProposals, previewFinalize, resolvePlanProposals,
  saveArcPlan, saveCarry, saveChapterPlan, setArcPlanLock, setChapterPlanLock, updateFindingStatus,
} from './creation'
import { buildCreationContext } from './creationContext'
import { listMemoryProposals, resolveMemoryProposals } from './creationMemory'
import type { CreationRuntime } from './creationRuntime'

function runtimeOrThrow(runtime: CreationRuntime | undefined): CreationRuntime {
  if (runtime === undefined) throw new AppError('AI_NOT_CONFIGURED', '章节共创 AI 运行时暂不可用。')
  return runtime
}

type CreationOp = CreationInvokeRequest['op']
function result<K extends CreationOp>(value: CreationResultMap[K]): CreationResultMap[K] { return value }

export function handleCreationRequest(db: Db, request: CreationInvokeRequest, now: number, runtime: CreationRuntime | undefined): unknown {
  switch (request.op) {
    case 'plans.arcGet': return result<'plans.arcGet'>(getArcPlanView(db, request.workId, request.volumeId))
    case 'plans.arcSave': return saveArcPlan(db, request.input, now)
    case 'plans.arcSetLock': return setArcPlanLock(db, request.workId, request.volumeId, request.locked, request.expectedVersion, now)
    case 'plans.chapterGet': return getChapterPlanView(db, request.workId, request.chapterId)
    case 'plans.chapterSave': return saveChapterPlan(db, request.input, now)
    case 'plans.chapterSetLock': return setChapterPlanLock(db, request.workId, request.chapterId, request.locked, request.expectedVersion, now)
    case 'planProposals.list': return listPlanProposals(db, request.workId, request.status)
    case 'planProposals.resolve': return resolvePlanProposals(db, request.ids, request.decision, now)
    case 'context.preview': return buildCreationContext(db, request.request)
    case 'prompt.preview': return runtimeOrThrow(runtime).previewPrompt(request.request)
    case 'providers.get': return runtimeOrThrow(runtime).providerConfig()
    case 'providers.setTask': return runtimeOrThrow(runtime).setTaskProvider(request.providerId)
    case 'runs.prepare': return runtimeOrThrow(runtime).prepare(request.request)
    case 'runs.start': return runtimeOrThrow(runtime).start(request.token)
    case 'runs.cancel': return runtimeOrThrow(runtime).cancel(request.runId)
    case 'runs.get': return runtimeOrThrow(runtime).getRun(request.runId)
    case 'runs.list': return runtimeOrThrow(runtime).listRuns(request.workId)
    case 'candidates.list': return listCandidates(db, request.chapterId)
    case 'candidates.get': return getCandidateDetail(db, request.id)
    case 'candidates.edit': return editCandidate(db, request.candidateId, request.expectedUpdatedAt, request.text, now)
    case 'candidates.createManual': return createManualCandidate(db, request.chapterId, request.title, request.text, now)
    case 'stats.tokens': return runtimeOrThrow(runtime).tokenUsage(request.workId)
    case 'candidates.delete': return deleteCandidate(db, request.candidateId, now)
    case 'candidates.assemble': return assembleCandidate(db, request.chapterId, request.picks, now)
    case 'review.findings.list': return listFindings(db, request.candidateId, request.status)
    case 'review.findings.updateStatus': return updateFindingStatus(db, request.id, request.status, request.note, now)
    case 'memory.proposals.list': return listMemoryProposals(db, request.chapterId, request.status)
    case 'memory.proposals.resolve': return resolveMemoryProposals(db, request.ids, request.decision, now)
    case 'carry.get': return getCarry(db, request.chapterId)
    case 'carry.save': return saveCarry(db, request.chapterId, request.items, request.expectedVersion, now)
    case 'finalize.preview': return previewFinalize(db, request.candidateId)
    case 'finalize.commit': return commitFinalize(db, request.candidateId, request.expectedChapterHash, request.expectedChapterUpdatedAt, request.expectedCandidateHash, now)
  }
}

export type CreationPreparedOrView = CreationRunPrepared | CreationRunView
