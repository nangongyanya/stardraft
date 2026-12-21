import { describe, expect, it } from 'vitest'
import { compileCreationContext, CREATION_CONTEXT_BUDGET_DEFAULT } from '../../src/core/creation-context'
import { applySelectionRevision, countCreationChars, normalizeCreationText, plainTextToPmDoc } from '../../src/core/creation-text'
import { docToText } from '../../src/core/document'
import type { CreationContextSourceView } from '@shared/creation'

function source(key: string, group: CreationContextSourceView['group'], text: string, required = false, extra: Partial<CreationContextSourceView> = {}): CreationContextSourceView {
  return { key, group, title: key, text, chars: 0, required, truncated: false, included: false, sourceRef: { kind: group, id: key }, ...extra }
}

describe('v1.2 creation core context/text primitives', () => {
  it('compiles deterministically in fixed group order and hashes only selected text', () => {
    const sources = [
      source('carry:1', 'carry', '承接内容'),
      source('voice:1', 'voice', '文风样段'),
      source('canon:1', 'canon', '林晚已经死亡。', true),
      source('plan:1', 'plan', '章节目标：她打开门。', true),
      source('ending:1', 'prevEnding', '上一章结尾'),
    ]
    const a = compileCreationContext(sources, CREATION_CONTEXT_BUDGET_DEFAULT)
    const b = compileCreationContext([...sources].reverse().map((item) => ({ ...item })), CREATION_CONTEXT_BUDGET_DEFAULT)
    expect(a.manifest.groups.map((group) => group.group)).toEqual(['plan', 'canon', 'prevEnding', 'voice', 'carry'])
    expect(a.fingerprintPreimage).toBe(b.fingerprintPreimage)
    expect(a.manifest.totalChars).toBe(a.manifest.sources.filter((item) => item.included).reduce((sum, item) => sum + item.chars, 0))
    expect(a.manifest.sources.find((item) => item.key === 'plan:1')).toMatchObject({ required: true, included: true })
  })

  it('never silently drops required sources; reports over-budget and lets optional keys be chosen', () => {
    const required = source('canon:big', 'canon', '重'.repeat(4100), true)
    const optionalA = source('summary:a', 'summaries', '摘'.repeat(500))
    const optionalB = source('summary:b', 'summaries', '要'.repeat(50))
    const over = compileCreationContext([required, optionalA], 2000)
    expect(over.manifest.overBudget.length).toBeGreaterThan(0)
    expect(over.manifest.sources.find((item) => item.key === 'canon:big')?.chars).toBe(4100)
    const selected = compileCreationContext([required, optionalA, optionalB], 50000, ['summary:b'])
    expect(selected.manifest.sources.find((item) => item.key === 'summary:a')?.included).toBe(false)
    expect(selected.manifest.sources.find((item) => item.key === 'summary:b')?.included).toBe(true)
    expect(selected.manifest.selectedOptionalKeys).toEqual(['summary:b'])
  })

  it('counts code points and replaces only the selected code-unit range; other text is unchanged', () => {
    const text = '开头\n林晚推门。\n结尾'
    const start = text.indexOf('林晚推门')
    const end = start + '林晚推门'.length
    expect(countCreationChars('林晚😀')).toBe(3)
    expect(applySelectionRevision(text, { start, end }, '她轻轻推开门')).toBe('开头\n她轻轻推开门。\n结尾')
    expect(() => applySelectionRevision(text, { start: -1, end: 3 }, 'x')).toThrow(/选区无效/)
    expect(() => applySelectionRevision(text, { start: end, end: start }, 'x')).toThrow(/选区无效/)
    expect(() => applySelectionRevision(text, { start, end }, '   ')).toThrow(/没有返回可用/)
  })

  it('round-trips plain paragraphs and normalizes CRLF without trimming meaningful inner lines', () => {
    const text = '第一段\n\n第二段😀'
    const doc = plainTextToPmDoc(text)
    expect(docToText(doc)).toBe(text)
    expect(normalizeCreationText('a\r\nb\rc')).toBe('a\nb\nc')
    expect(() => applySelectionRevision('一二三', { start: 1, end: 2 }, '重'.repeat(50001))).toThrow(/超过长度/)
  })
})
