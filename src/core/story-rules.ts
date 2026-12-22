import type { StoryEntryKind } from '@shared/story'

export const STORY_RULE_SET_VERSION = 'story-rules-1'

/** A commitment that has been waiting this many chapters without a progress marker is a suggestion. */
export const STORY_THREAD_STALE_CHAPTERS = 10
/** A tracking commitment whose expected window ends within this many chapters is "due soon". */
export const STORY_THREAD_DUE_SOON_CHAPTERS = 1

export interface RuleEntrySnapshot {
  id: string
  kind: StoryEntryKind
  subjectEntityId: string | null
  predicateKey: string
  valueText: string
  payload: Record<string, unknown>
  statement: string
  scopeFromChapterId: string | null
  scopeToChapterId: string | null
  status: 'confirmed' | 'locked'
  evidenceCurrent: boolean
}

export type StoryTimelineTimeKind = 'ordered' | 'relative' | 'unknown'
export type StoryNarrativeRole = 'present' | 'flashback' | 'mentioned'

export interface RuleTimelineEventLink {
  chapterId: string
  narrativeRole: StoryNarrativeRole
}

export interface RuleTimelineEventSnapshot {
  id: string
  title: string
  timeKind: StoryTimelineTimeKind
  sortOrder: number
  links: RuleTimelineEventLink[]
}

export interface RuleCommitmentEvidenceSnapshot {
  id: string
  chapterId: string | null
  quoteText: string
  kind: 'progress' | 'resolved'
  evidenceCurrent: boolean
}

export interface RuleCommitmentSnapshot {
  threadId: string
  name: string
  trackingState: 'tracking' | 'resolved' | 'abandoned'
  expectedFromChapterId: string | null
  expectedToChapterId: string | null
  lastProgressChapterId: string | null
  resolvedChapterId: string | null
  reason: string
  evidence: RuleCommitmentEvidenceSnapshot[]
}

export interface StoryRuleInput {
  chapterOrder: string[]
  focusChapterIds: string[]
  entries: RuleEntrySnapshot[]
  timelineEvents?: RuleTimelineEventSnapshot[]
  commitments?: RuleCommitmentSnapshot[]
}

export interface RuleFindingDraft {
  ruleId: string
  severity: 'hard' | 'risk' | 'suggestion'
  category: string
  title: string
  explanation: string
  suggestion: string
  dedupeKey: string
  /** Entries whose current-chapter evidence supports the "current" side of the finding. */
  evidenceEntryIds: string[]
  /** Canon entries that establish the rule/state premise. */
  basisEntryIds: string[]
  /** Commitment/thread basis for thread-auditor findings. */
  basisThreadIds?: string[]
  /** Timeline-event basis for timeline-order findings. */
  basisTimelineEventIds?: string[]
  /** Chapters used as position evidence when there is no entry quote (thread/timeline rules). */
  evidenceChapterIds?: string[]
}

const THREAD_RULE_PREFIXES = ['thread-overdue/', 'thread-resolved-no-evidence/', 'thread-due-soon/', 'thread-stale/']

export function isThreadRuleId(ruleId: string): boolean {
  return THREAD_RULE_PREFIXES.some((prefix) => ruleId.startsWith(prefix))
}

const EXCLUSIVE_STATE_VALUES: Record<string, string[][]> = {
  life_status: [['alive'], ['dead']],
  possession: [['held'], ['lost', 'destroyed']],
}

const SEVERITY_RANK: Record<RuleFindingDraft['severity'], number> = { hard: 3, risk: 2, suggestion: 1 }

function isActive(entry: RuleEntrySnapshot): boolean {
  return (entry.status === 'confirmed' || entry.status === 'locked') && entry.evidenceCurrent
}

/**
 * Range semantics: a missing "from" chapter means the author did not pin the fact to a boundary.
 * Such an entry stays readable and manually useful but never proves a hard/risk conclusion.
 * An observation belongs to the chapter where the author recorded it.
 */
export function appliesAt(entry: Pick<RuleEntrySnapshot, 'kind' | 'scopeFromChapterId' | 'scopeToChapterId'>, chapterId: string, order: Map<string, number>): boolean {
  const current = order.get(chapterId)
  if (current === undefined) return false
  if (entry.kind === 'observation') {
    if (entry.scopeFromChapterId !== chapterId) return false
  } else if (entry.scopeFromChapterId === null) {
    return false
  }
  if (entry.scopeFromChapterId !== null) {
    const from = order.get(entry.scopeFromChapterId)
    if (from === undefined || current < from) return false
  }
  if (entry.scopeToChapterId !== null) {
    const to = order.get(entry.scopeToChapterId)
    if (to === undefined || current >= to) return false
  }
  return true
}

function observationExempt(payload: Record<string, unknown>): boolean {
  if (payload.exempt === true || payload.memory === true || payload.dream === true || payload.illusion === true || payload.impersonation === true) return true
  const mode = payload.narrativeMode
  return typeof mode === 'string' && ['flashback', 'memory', 'dream', 'illusion', 'impersonation', 'recap'].includes(mode)
}

function propositionOf(entry: RuleEntrySnapshot): string {
  const raw = entry.payload.proposition
  if (typeof raw === 'string' && raw.trim() !== '') return raw.trim()
  return entry.valueText.trim()
}

function abilityExceptionMatches(rule: RuleEntrySnapshot, observation: RuleEntrySnapshot): boolean {
  const list = rule.payload.exceptions
  if (!Array.isArray(list)) return false
  const used = Number(observation.valueText)
  for (const item of list) {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) continue
    const exception = item as Record<string, unknown>
    let matched = false
    if (typeof exception.entityId === 'string') {
      if (exception.entityId !== observation.subjectEntityId) continue
      matched = true
    }
    if (typeof exception.equals === 'string') {
      if (exception.equals !== observation.valueText) continue
      matched = true
    }
    if (typeof exception.min === 'number') {
      if (!Number.isFinite(used) || used < exception.min) continue
      matched = true
    }
    if (typeof exception.max === 'number') {
      if (!Number.isFinite(used) || used > exception.max) continue
      matched = true
    }
    // An exception needs at least one concrete condition. `{ note: '...' }` alone never exempts anything.
    if (matched) return true
  }
  return false
}

export function evaluateStoryRules(input: StoryRuleInput): RuleFindingDraft[] {
  const order = new Map(input.chapterOrder.map((id, index) => [id, index]))
  const active = input.entries.filter(isActive)
  const focus = new Set(input.focusChapterIds)
  const findings = new Map<string, RuleFindingDraft>()
  const push = (finding: RuleFindingDraft): void => {
    const existing = findings.get(finding.dedupeKey)
    if (existing === undefined || SEVERITY_RANK[finding.severity] > SEVERITY_RANK[existing.severity]) {
      findings.set(finding.dedupeKey, finding)
    }
  }

  const states = active.filter((entry) => entry.kind === 'state')
  const observations = active.filter((entry) => entry.kind === 'observation')
  const knowledge = active.filter((entry) => entry.kind === 'knowledge')
  const rules = active.filter((entry) => entry.kind === 'rule')

  for (const chapterId of input.chapterOrder) {
    if (!focus.has(chapterId)) continue
    const applies = (entry: RuleEntrySnapshot): boolean => appliesAt(entry, chapterId, order)
    const chapterObservations = observations.filter((entry) => applies(entry) && !observationExempt(entry.payload))
    const activeStates = states.filter(applies)

    // 1. life-status-acts: confirmed/locked death + a present-tense action in this chapter, with no
    // active alive transition and no explicit recollection/illusion/impersonation flag.
    for (const dead of activeStates.filter((entry) => entry.predicateKey === 'life_status' && entry.valueText === 'dead')) {
      if (dead.subjectEntityId === null) continue
      // The chapter where death is first recorded may itself contain the fatal action; within-chapter order is unknown.
      if (dead.scopeFromChapterId === chapterId) continue
      const revived = activeStates.some((entry) => entry.predicateKey === 'life_status' && entry.subjectEntityId === dead.subjectEntityId && entry.valueText === 'alive')
      if (revived) continue
      for (const action of chapterObservations.filter((entry) => entry.predicateKey === 'acts' && entry.subjectEntityId === dead.subjectEntityId)) {
        push({
          ruleId: 'life-status-acts/v1',
          severity: 'hard',
          category: '人物生死',
          title: '已死亡角色在本章行动，但没有复活/例外依据',
          explanation: `已确认的死亡状态与本章「${action.statement}」冲突；该观察未标记回忆、梦境、幻象或冒充。`,
          suggestion: '核对原文与死亡状态；如为回忆/假死/复活，请先记录对应范围或例外并重新检查。',
          dedupeKey: `life-status-acts:${dead.id}:${action.id}:${chapterId}`,
          evidenceEntryIds: [action.id],
          basisEntryIds: [dead.id],
        })
      }
    }

    // 2. possession-use: an item stated lost/destroyed cannot be used while that state applies.
    for (const lost of activeStates.filter((entry) => entry.predicateKey === 'possession' && (entry.valueText === 'lost' || entry.valueText === 'destroyed'))) {
      if (lost.subjectEntityId === null) continue
      // Loss/destruction and its first use in the same chapter have unknown within-chapter order.
      if (lost.scopeFromChapterId === chapterId) continue
      const heldAgain = activeStates.some((entry) => entry.predicateKey === 'possession' && entry.subjectEntityId === lost.subjectEntityId && entry.valueText === 'held')
      if (heldAgain) continue
      for (const use of chapterObservations.filter((entry) => entry.predicateKey === 'uses_item' && entry.subjectEntityId === lost.subjectEntityId)) {
        push({
          ruleId: 'possession-use/v1',
          severity: 'hard',
          category: '物品状态',
          title: '已丢失或毁坏的物品在本章被使用',
          explanation: `已确认物品状态为「${lost.valueText}」，与本章「${use.statement}」冲突。`,
          suggestion: '核对物品归属/损毁经过，或确认这是回忆、复制品、替换物等例外。',
          dedupeKey: `possession-use:${lost.id}:${use.id}:${chapterId}`,
          evidenceEntryIds: [use.id],
          basisEntryIds: [lost.id],
        })
      }
    }

    // 3. knowledge-boundary: an explicit "unaware" state plus an observation that applies the very same
    // proposition. Naive guesses ("believes") and unknown propositions never produce a conclusion.
    const activeKnowledge = knowledge.filter(applies)
    for (const unaware of activeKnowledge.filter((entry) => entry.payload.mode === 'unaware')) {
      if (unaware.subjectEntityId === null) continue
      // Learning may happen later in the same chapter; only a later chapter is a provable conflict.
      if (unaware.scopeFromChapterId === chapterId) continue
      const proposition = propositionOf(unaware)
      if (proposition === '') continue
      const knowsSame = activeKnowledge.some((entry) => entry.subjectEntityId === unaware.subjectEntityId && entry.payload.mode === 'knows' && propositionOf(entry) === proposition)
      if (knowsSame) continue
      for (const use of chapterObservations.filter((entry) => entry.predicateKey === 'applies_knowledge' && entry.subjectEntityId === unaware.subjectEntityId && propositionOf(entry) === proposition)) {
        push({
          ruleId: 'knowledge-boundary/v1',
          severity: 'hard',
          category: '人物知识',
          title: '角色使用了此时明确不知道的信息',
          explanation: `已确认「${unaware.statement}」，但本章观察为「${use.statement}」，且未记录获知事件。`,
          suggestion: '核对谁何时得知该信息；补齐获知章节或确认此为误信、推测、巧合等例外。',
          dedupeKey: `knowledge-boundary:${unaware.id}:${use.id}:${chapterId}`,
          evidenceEntryIds: [use.id],
          basisEntryIds: [unaware.id],
        })
      }
    }
    for (const knows of activeKnowledge.filter((entry) => entry.payload.mode === 'knows')) {
      if (knows.subjectEntityId === null) continue
      const proposition = propositionOf(knows)
      if (proposition === '') continue
      for (const unaware of activeKnowledge.filter((entry) => entry.subjectEntityId === knows.subjectEntityId && entry.payload.mode === 'unaware' && propositionOf(entry) === proposition)) {
        push({
          ruleId: 'knowledge-boundary/v1',
          severity: 'hard',
          category: '人物知识',
          title: '同一角色在相同范围同时被确认为知道和不知道同一信息',
          explanation: `两条已确认知识边界在相同生效章节重叠：「${knows.statement}」与「${unaware.statement}」。`,
          suggestion: '确认这是误信、遗忘还是范围写错；用生效章节区分两条记录，或作废其中一条。',
          dedupeKey: `knowledge-conflict:${knows.id}:${unaware.id}:${chapterId}`,
          evidenceEntryIds: [knows.id],
          basisEntryIds: [unaware.id],
        })
      }
    }

    // 4. ability-rule-violation: only author-locked, numeric/forbidden rules with a comparable use.
    for (const rule of rules.filter((entry) => entry.status === 'locked' && applies(entry) && entry.subjectEntityId !== null)) {
      if (rule.predicateKey === 'ability_max') {
        const max = Number(rule.valueText)
        if (rule.valueText.trim() === '' || !Number.isFinite(max)) continue
        for (const use of chapterObservations.filter((entry) => entry.predicateKey === 'ability_used' && entry.subjectEntityId === rule.subjectEntityId)) {
          const used = Number(use.valueText)
          if (use.valueText.trim() === '' || !Number.isFinite(used) || used <= max) continue
          if (abilityExceptionMatches(rule, use)) continue
          push({
            ruleId: 'ability-rule-violation/v1',
            severity: 'hard',
            category: '能力规则',
            title: '本章能力使用超过已确认上限',
            explanation: `已锁定上限为 ${max}，本章观察使用值为 ${used}，且没有命中的已确认例外。`,
            suggestion: '核对该能力的等级、代价与例外；如规则有变，请更新规则并记录生效范围。',
            dedupeKey: `ability-rule-violation:${rule.id}:${use.id}:${chapterId}`,
            evidenceEntryIds: [use.id],
            basisEntryIds: [rule.id],
          })
        }
      } else if (rule.predicateKey === 'ability_forbidden' && rule.valueText.trim() !== '') {
        for (const use of chapterObservations.filter((entry) => entry.predicateKey === 'ability_used' && entry.subjectEntityId === rule.subjectEntityId)) {
          const abilityName = typeof use.payload.ability === 'string' ? use.payload.ability : use.valueText
          if (abilityName !== rule.valueText) continue
          if (abilityExceptionMatches(rule, use)) continue
          push({
            ruleId: 'ability-rule-violation/v1',
            severity: 'hard',
            category: '能力规则',
            title: '本章使用了被明确禁止的能力',
            explanation: `已锁定规则禁止「${rule.valueText}」，但本章观察为「${use.statement}」，且没有命中的已确认例外。`,
            suggestion: '核对禁用规则与例外；如为规则改变，请更新规则并记录生效范围。',
            dedupeKey: `ability-forbidden:${rule.id}:${use.id}:${chapterId}`,
            evidenceEntryIds: [use.id],
            basisEntryIds: [rule.id],
          })
        }
      }
    }

    // 5. overlapping-facts: only explicit, enumerated mutually exclusive values on the same subject and
    // predicate with both records scoped to this chapter. Free-text or unknown values never conclude.
    const comparable = activeStates.filter((entry) => entry.subjectEntityId !== null && applies(entry) && EXCLUSIVE_STATE_VALUES[entry.predicateKey] !== undefined)
    for (let i = 0; i < comparable.length; i += 1) {
      for (let j = i + 1; j < comparable.length; j += 1) {
        const a = comparable[i]!
        const b = comparable[j]!
        if (a.subjectEntityId !== b.subjectEntityId || a.predicateKey !== b.predicateKey) continue
        const groups = EXCLUSIVE_STATE_VALUES[a.predicateKey]!
        const groupA = groups.findIndex((values) => values.includes(a.valueText))
        const groupB = groups.findIndex((values) => values.includes(b.valueText))
        if (groupA < 0 || groupB < 0 || groupA === groupB) continue
        const sorted = [a.id, b.id].sort()
        // Each unordered pair is visited once; keep the lower id as the basis side for stable output.
        const [first, second] = a.id < b.id ? [a, b] : [b, a]
        push({
          ruleId: 'overlapping-facts/v1',
          severity: 'hard',
          category: '事实冲突',
          title: '同一对象在相同生效范围存在互斥确认值',
          explanation: `两条已确认记录分别写「${first.valueText}」与「${second.valueText}」，值互斥且生效范围在《${chapterId}》重叠。`,
          suggestion: '确认哪一条适用，作废/调整另一条的生效范围或补充状态变化；不要同时作为当前事实。',
          dedupeKey: `overlapping-facts:${a.predicateKey}:${a.subjectEntityId}:${sorted.join(':')}`,
          evidenceEntryIds: [first.id],
          basisEntryIds: [second.id],
        })
      }
    }
  }

  // 6. timeline-order: only explicit ordered events that are both marked "present" in chapters whose
  // narrative order contradicts the declared story order. Flashbacks/mentions/relative/unknown are exempt.
  const timeline = [...(input.timelineEvents ?? [])].filter((event) => event.timeKind === 'ordered').sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id))
  for (let i = 0; i < timeline.length; i += 1) {
    for (let j = i + 1; j < timeline.length; j += 1) {
      const earlier = timeline[i]!
      const later = timeline[j]!
      if (earlier.sortOrder === later.sortOrder) continue
      for (const earlierLink of earlier.links.filter((link) => link.narrativeRole === 'present')) {
        const earlierIndex = order.get(earlierLink.chapterId)
        if (earlierIndex === undefined) continue
        for (const laterLink of later.links.filter((link) => link.narrativeRole === 'present')) {
          const laterIndex = order.get(laterLink.chapterId)
          if (laterIndex === undefined || laterIndex >= earlierIndex) continue
          if (!focus.has(earlierLink.chapterId)) continue
          push({
            ruleId: 'timeline-order/v1',
            severity: 'hard',
            category: '故事时间线',
            title: '明确排序的时间线事件与叙述顺序矛盾',
            explanation: `时间线把「${earlier.title}」排在「${later.title}」之前，且两者都标记为当前发生；但后者已在第 ${laterIndex + 1} 章叙述，前者却在更晚的第 ${earlierIndex + 1} 章才作为当前发生出现。`,
            suggestion: '核对时间线顺序与章节叙述角色；若为倒叙/回忆，请把对应章节标记为 flashback，而不是 present。',
            dedupeKey: `timeline-order:${earlier.id}:${later.id}:${earlierLink.chapterId}:${laterLink.chapterId}`,
            evidenceEntryIds: [],
            basisEntryIds: [],
            basisTimelineEventIds: [earlier.id, later.id],
            evidenceChapterIds: [earlierLink.chapterId, laterLink.chapterId],
          })
        }
      }
    }
  }

  // 7. thread-auditor rules. All are anchored at the latest focused chapter so a whole-book run still
  // gives one action per commitment instead of one per chapter.
  const focusIndices = input.focusChapterIds.map((id) => order.get(id)).filter((index): index is number => index !== undefined)
  const maxFocus = focusIndices.length === 0 ? undefined : Math.max(...focusIndices)
  if (maxFocus !== undefined) {
    const focusChapter = input.chapterOrder[maxFocus]!
    for (const commitment of input.commitments ?? []) {
      if (commitment.trackingState === 'abandoned') continue
      if (commitment.trackingState === 'resolved') {
        const hasResolvedEvidence = commitment.evidence.some((item) => item.kind === 'resolved' && item.evidenceCurrent && item.chapterId !== null)
        if (!hasResolvedEvidence) {
          const anchor = commitment.resolvedChapterId !== null && order.has(commitment.resolvedChapterId) ? commitment.resolvedChapterId : focusChapter
          push({
            ruleId: 'thread-resolved-no-evidence/v1',
            severity: 'risk',
            category: '情节线与伏笔',
            title: '回收标记缺少可定位的原文证据',
            explanation: `「${commitment.name}」被作者标记为已回收，但没有当前有效且带原文引句的回收证据。`,
            suggestion: '补一条来自回收章节的原文证据，或把状态改回推进中/放弃并说明原因。',
            dedupeKey: `thread-resolved-no-evidence:${commitment.threadId}`,
            evidenceEntryIds: [],
            basisEntryIds: [],
            basisThreadIds: [commitment.threadId],
            evidenceChapterIds: [anchor],
          })
        }
        continue
      }
      let flaggedOverdue = false
      const expectedToIndex = commitment.expectedToChapterId === null ? undefined : order.get(commitment.expectedToChapterId)
      const expectedFromIndex = commitment.expectedFromChapterId === null ? undefined : order.get(commitment.expectedFromChapterId)
      if (expectedToIndex !== undefined) {
        if (maxFocus > expectedToIndex) {
          flaggedOverdue = true
          push({
            ruleId: 'thread-overdue/v1',
            severity: 'risk',
            category: '情节线与伏笔',
            title: '情节线/伏笔已超过作者设定的预期回收窗口',
            explanation: `「${commitment.name}」的预期截止章是第 ${expectedToIndex + 1} 章，本次审查的最新章是第 ${maxFocus + 1} 章，仍标记为推进中且没有放弃记录。`,
            suggestion: '确认是否已回收/延期/放弃并记录证据，或补充推进。未设定预期窗口的条目不会被判逾期。',
            dedupeKey: `thread-overdue:${commitment.threadId}:${focusChapter}`,
            evidenceEntryIds: [],
            basisEntryIds: [],
            basisThreadIds: [commitment.threadId],
            evidenceChapterIds: [focusChapter],
          })
        } else if (maxFocus >= (expectedFromIndex ?? Number.NEGATIVE_INFINITY) && expectedToIndex - maxFocus <= STORY_THREAD_DUE_SOON_CHAPTERS) {
          push({
            ruleId: 'thread-due-soon/v1',
            severity: 'suggestion',
            category: '情节线与伏笔',
            title: '情节线/伏笔临近作者设定的预期回收窗口',
            explanation: `「${commitment.name}」的预期截止章是第 ${expectedToIndex + 1} 章，本次审查的最新章是第 ${maxFocus + 1} 章。`,
            suggestion: '核对是否已回收或需要调整预期窗口。',
            dedupeKey: `thread-due-soon:${commitment.threadId}:${focusChapter}`,
            evidenceEntryIds: [],
            basisEntryIds: [],
            basisThreadIds: [commitment.threadId],
            evidenceChapterIds: [focusChapter],
          })
        }
      }
      if (!flaggedOverdue) {
        const anchorChapterId = commitment.lastProgressChapterId ?? commitment.expectedFromChapterId
        const anchorIndex = anchorChapterId === null ? undefined : order.get(anchorChapterId)
        if (anchorIndex !== undefined && maxFocus - anchorIndex >= STORY_THREAD_STALE_CHAPTERS) {
          push({
            ruleId: 'thread-stale/v1',
            severity: 'suggestion',
            category: '情节线与伏笔',
            title: '情节线/伏笔已很久没有推进记录',
            explanation: `「${commitment.name}」自第 ${anchorIndex + 1} 章后已连续 ${maxFocus - anchorIndex} 章没有推进记录，且仍在推进中。`,
            suggestion: '考虑补一次推进，或明确延长窗口/放弃。该建议不表示逾期。',
            dedupeKey: `thread-stale:${commitment.threadId}:${anchorChapterId ?? ''}:${focusChapter}`,
            evidenceEntryIds: [],
            basisEntryIds: [],
            basisThreadIds: [commitment.threadId],
            evidenceChapterIds: [focusChapter],
          })
        }
      }
    }
  }

  const ranked: Array<RuleFindingDraft['severity']> = ['hard', 'risk', 'suggestion']
  return [...findings.values()].sort((a, b) => ranked.indexOf(a.severity) - ranked.indexOf(b.severity) || a.dedupeKey.localeCompare(b.dedupeKey))
}
