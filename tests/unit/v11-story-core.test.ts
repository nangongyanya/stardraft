import { describe, expect, it } from 'vitest'
import { evaluateStoryRules, type RuleEntrySnapshot } from '@core/story-rules'
import { findStoryQuote, normalizeStoryText, plainTextFromPm } from '@core/story-evidence'

const base: RuleEntrySnapshot = { id: 'death', kind: 'state', subjectEntityId: 'lin', predicateKey: 'life_status', valueText: 'dead', payload: {}, statement: '林昭在第1章死亡', scopeFromChapterId: 'c1', scopeToChapterId: null, status: 'locked', evidenceCurrent: true }
const action: RuleEntrySnapshot = { id: 'act', kind: 'observation', subjectEntityId: 'lin', predicateKey: 'acts', valueText: 'present', payload: { exempt: false }, statement: '林昭在第2章推门行动', scopeFromChapterId: 'c2', scopeToChapterId: null, status: 'confirmed', evidenceCurrent: true }

describe('v1.1 deterministic Story Bible rules', () => {
  it('reports a hard contradiction only from confirmed evidence with scope', () => {
    const findings = evaluateStoryRules({ chapterOrder: ['c1','c2'], focusChapterIds: ['c2'], entries: [base, action] })
    expect(findings).toHaveLength(1)
    expect(findings[0]).toMatchObject({ ruleId: 'life-status-acts/v1', severity: 'hard', evidenceEntryIds: ['act'], basisEntryIds: ['death'] })
  })

  it('never emits hard/risk from unverified, stale or out-of-scope premises', () => {
    for (const entries of [
      [{ ...base, evidenceCurrent: false }, action],
      [{ ...base, status: 'void' as never }, action],
      [{ ...base, scopeToChapterId: 'c1' }, action],
      [base, { ...action, payload: { exempt: true } }],
    ]) {
      const findings = evaluateStoryRules({ chapterOrder: ['c1','c2'], focusChapterIds: ['c2'], entries: entries as RuleEntrySnapshot[] })
      expect(findings.filter((f) => f.severity === 'hard' || f.severity === 'risk')).toEqual([])
    }
  })

  it('checks knowledge boundaries, item possession and explicit ability limits', () => {
    const common = { evidenceCurrent: true, scopeFromChapterId: 'c1', scopeToChapterId: null, status: 'confirmed' as const, subjectEntityId: 'hero' }
    const entries: RuleEntrySnapshot[] = [
      { ...common, id: 'k', kind: 'knowledge', predicateKey: 'knows', valueText: 'secret', payload: { mode: 'unaware', proposition: 'secret' }, statement: '主角不知道密室口令' },
      { ...common, id: 'o', kind: 'observation', predicateKey: 'applies_knowledge', valueText: 'secret', payload: {}, statement: '主角使用了密室口令', scopeFromChapterId: 'c2' },
      { ...common, id: 'p', kind: 'state', predicateKey: 'possession', valueText: 'destroyed', payload: {}, statement: '钥匙已毁', scopeFromChapterId: 'c1', subjectEntityId: 'key' },
      { ...common, id: 'u', kind: 'observation', predicateKey: 'uses_item', valueText: '', payload: {}, statement: '使用钥匙', scopeFromChapterId: 'c3', subjectEntityId: 'key' },
      { ...common, id: 'r', kind: 'rule', predicateKey: 'ability_max', valueText: '3', payload: {}, statement: '上限三级', status: 'locked' },
      { ...common, id: 'a', kind: 'observation', predicateKey: 'ability_used', valueText: '5', payload: {}, statement: '使用了五级力量', scopeFromChapterId: 'c4' },
    ]
    const result = evaluateStoryRules({ chapterOrder: ['c1','c2','c3','c4'], focusChapterIds: ['c2','c3','c4'], entries })
    expect(result.map((f) => f.ruleId).sort()).toEqual(['ability-rule-violation/v1','knowledge-boundary/v1','possession-use/v1'])
  })

  it('locates exact normalized quotes and extracts plain text from PM documents', () => {
    expect(normalizeStoryText('a\r\nb')).toBe('a\nb')
    expect(findStoryQuote('雪落无声。\n她停下。', '雪落无声。\n她停下。')).toEqual({ start: 0, end: 10 })
    expect(findStoryQuote('雪落无声。', '不存在')).toBeNull()
    expect(plainTextFromPm({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: '第一段' }] }, { type: 'paragraph', content: [{ type: 'text', text: '第二段' }] }] })).toBe('第一段\n第二段')
  })
})
