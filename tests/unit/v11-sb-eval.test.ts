import { describe, expect, it } from 'vitest'
import { evaluateStoryRules, isThreadRuleId, type RuleFindingDraft, type RuleEntrySnapshot } from '@core/story-rules'
import { STORY_SB_EVAL_VERSION, storySbEvalCases } from '../fixtures/story-bible-eval/deterministic'

function isHardOrRisk(finding: RuleFindingDraft): boolean {
  return finding.severity === 'hard' || finding.severity === 'risk'
}

function entryActive(entries: RuleEntrySnapshot[], id: string): boolean {
  const entry = entries.find((item) => item.id === id)
  return entry !== undefined && (entry.status === 'confirmed' || entry.status === 'locked') && entry.evidenceCurrent
}

/** Two-sided evidence completeness: every hard/risk finding carries both sides as structured references. */
function evidenceComplete(finding: RuleFindingDraft, entries: RuleEntrySnapshot[]): boolean {
  if (finding.ruleId === 'timeline-order/v1') {
    return (finding.basisTimelineEventIds?.length ?? 0) >= 2 && (finding.evidenceChapterIds?.length ?? 0) >= 2
  }
  if (isThreadRuleId(finding.ruleId)) {
    return (finding.basisThreadIds?.length ?? 0) >= 1 && (finding.evidenceChapterIds?.length ?? 0) >= 1
  }
  if (finding.evidenceEntryIds.length === 0 || finding.basisEntryIds.length === 0) return false
  return [...finding.evidenceEntryIds, ...finding.basisEntryIds].every((id) => entryActive(entries, id))
}

describe(`SB-EVAL deterministic zero-false-positive gate (${STORY_SB_EVAL_VERSION})`, () => {
  it('covers all 8 closed rules, positives and ambiguity negative controls', () => {
    const positiveRules = new Set(storySbEvalCases.flatMap((item) => item.expectedRuleIds))
    expect([...positiveRules].sort()).toEqual([
      'ability-rule-violation/v1',
      'knowledge-boundary/v1',
      'life-status-acts/v1',
      'overlapping-facts/v1',
      'possession-use/v1',
      'thread-overdue/v1',
      'thread-resolved-no-evidence/v1',
      'timeline-order/v1',
    ])
    expect(storySbEvalCases.filter((item) => item.expectedRuleIds.length > 0)).toHaveLength(16)
    expect(storySbEvalCases.filter((item) => item.expectedRuleIds.length === 0).length).toBeGreaterThanOrEqual(16)
    expect(new Set(storySbEvalCases.map((item) => item.id)).size).toBe(storySbEvalCases.length)
  })

  it('has zero false positives, 100% precision, 100% evidence completeness and full per-class recall', () => {
    let truePositives = 0
    let falsePositives = 0
    let evidenceMissing = 0
    const missed: string[] = []
    const categories = new Map<string, { expected: number; found: number }>()

    for (const testCase of storySbEvalCases) {
      const findings = evaluateStoryRules(testCase.input)
      const actual = findings.filter(isHardOrRisk)
      const actualRuleIds = [...new Set(actual.map((finding) => finding.ruleId))].sort()
      const expectedRuleIds = [...testCase.expectedRuleIds].sort()
      expect(actualRuleIds, testCase.id).toEqual(expectedRuleIds)

      for (const finding of actual) {
        expect(finding.ruleId, testCase.id).toBeTruthy()
        if (!expectedRuleIds.includes(finding.ruleId)) falsePositives += 1
        else truePositives += 1
        if (!evidenceComplete(finding, testCase.input.entries)) evidenceMissing += 1
      }
      for (const expected of testCase.expectedRuleIds) {
        if (!actualRuleIds.includes(expected)) missed.push(`${testCase.id}:${expected}`)
      }
      const bucket = categories.get(testCase.category) ?? { expected: 0, found: 0 }
      bucket.expected += testCase.expectedRuleIds.length
      bucket.found += actual.filter((finding) => testCase.expectedRuleIds.includes(finding.ruleId)).length
      categories.set(testCase.category, bucket)
    }

    expect(falsePositives).toBe(0)
    expect(evidenceMissing).toBe(0)
    expect(missed).toEqual([])
    const precision = truePositives + falsePositives === 0 ? 1 : truePositives / (truePositives + falsePositives)
    expect(precision).toBe(1)
    for (const [category, bucket] of categories) {
      if (bucket.expected > 0) expect(bucket.found, category).toBe(bucket.expected)
    }
    // Every case with a risk finding still carries two-sided structured evidence; suggestions do not enter the gate.
    for (const testCase of storySbEvalCases) {
      for (const finding of evaluateStoryRules(testCase.input)) {
        expect(evidenceComplete(finding, testCase.input.entries), `${testCase.id}:${finding.dedupeKey}`).toBe(true)
      }
    }
  })
})
