import { describe, expect, it } from 'vitest'
import {
  ImportSplitError,
  cleanImportedTitle,
  splitCandidateAtParagraph,
  splitImportText,
  type SplitRules,
} from '@core/import-split'
import { countText } from '@core/word-count'

const headingRules = (pattern: SplitRules['heading'] extends null ? never : string): SplitRules => ({
  heading: { pattern: pattern as never, custom: '' },
  separator: null,
})

describe('splitImportText — built-in heading patterns', () => {
  it('splits 第N章 with Chinese numbers and keeps the title', () => {
    const text = '第一章 落水\n正文一\n\n第二章 夜行\n正文二'
    const result = splitImportText(text, headingRules('di-nzhang'))
    expect(result.candidates.map((c) => c.title)).toEqual(['第一章 落水', '第二章 夜行'])
    expect(result.candidates.map((c) => c.text)).toEqual(['正文一', '正文二'])
    expect(result.candidates.map((c) => c.index)).toEqual([1, 2])
    expect(result.ignored).toEqual([])
  })

  it('splits Chapter N headings', () => {
    const result = splitImportText('Chapter 1 One\na\nChapter 2 Two\nb', headingRules('chapter-n'))
    expect(result.candidates.map((c) => c.title)).toEqual(['Chapter 1 One', 'Chapter 2 Two'])
  })

  it('splits Markdown headings and strips the hashes', () => {
    const result = splitImportText('## 第一幕\na\n### 第二幕\nb', headingRules('markdown-h2'))
    expect(result.candidates.map((c) => c.title)).toEqual(['第一幕', '第二幕'])
  })

  it('splits bracket headings and strips the brackets', () => {
    const result = splitImportText('【开端】\na\n【转折】\nb', headingRules('bracket'))
    expect(result.candidates.map((c) => c.title)).toEqual(['开端', '转折'])
  })

  it('uses a custom regular expression', () => {
    const rules: SplitRules = {
      heading: { pattern: 'custom', custom: '^=== (.+) ===$' },
      separator: null,
    }
    const result = splitImportText('=== 甲 ===\na\n=== 乙 ===\nb', rules)
    expect(result.candidates.map((c) => c.title)).toEqual(['=== 甲 ===', '=== 乙 ==='])
  })
})

describe('splitImportText — separators, combinations and edge cases', () => {
  it('splits one chapter into numbered pieces by separator tokens', () => {
    const rules: SplitRules = { heading: null, separator: { tokens: ['***'] } }
    const result = splitImportText('甲段\n***\n乙段\n***\n丙段', rules)
    expect(result.candidates.map((c) => c.text)).toEqual(['甲段', '乙段', '丙段'])
    expect(result.candidates.map((c) => c.title)).toEqual(['', '', ''])
  })

  it('combines heading and separator rules, appending ordinal suffixes', () => {
    const rules: SplitRules = {
      heading: { pattern: 'di-nzhang', custom: '' },
      separator: { tokens: ['---'] },
    }
    const result = splitImportText('第一章 甲\n一\n---\n二\n第二章 乙\n三', rules)
    expect(result.candidates.map((c) => c.title)).toEqual(['第一章 甲', '第一章 甲（二）', '第二章 乙'])
    expect(result.candidates.map((c) => c.text)).toEqual(['一', '二', '三'])
  })

  it('returns zero candidates when a rule is enabled but nothing matches', () => {
    const result = splitImportText('没有任何标题的正文\n第二行', headingRules('di-nzhang'))
    expect(result.candidates).toEqual([])
  })

  it('treats the whole file as one untitled chapter when no rules are enabled', () => {
    const rules: SplitRules = { heading: null, separator: null }
    const result = splitImportText('第一行\n\n第二行', rules)
    expect(result.candidates).toHaveLength(1)
    expect(result.candidates[0]?.title).toBe('')
    expect(result.candidates[0]?.flags).toContain('no_title')
    expect(result.candidates[0]?.text).toBe('第一行\n\n第二行')
  })

  it('collects the preamble before the first heading as ignored', () => {
    const result = splitImportText('书名：星尘\n作者：某人\n第一章 甲\na', headingRules('di-nzhang'))
    expect(result.ignored).toEqual([{ line: 1, text: '书名：星尘\n作者：某人' }])
    expect(result.candidates).toHaveLength(1)
  })

  it('drops empty separator segments into ignored', () => {
    const rules: SplitRules = { heading: null, separator: { tokens: ['***'] } }
    const result = splitImportText('甲\n***\n***\n乙', rules)
    expect(result.candidates.map((c) => c.text)).toEqual(['甲', '乙'])
    expect(result.ignored.length).toBeGreaterThanOrEqual(1)
  })
})

describe('splitImportText — flags', () => {
  it('flags duplicate titles inside the batch and existing titles in the volume', () => {
    const result = splitImportText(
      '第一章 同名\na\n第一章 同名\nb\n第三章 已存在\nc',
      headingRules('di-nzhang'),
      new Set(['第三章 已存在']),
    )
    expect(result.candidates[0]?.flags).toEqual([])
    expect(result.candidates[1]?.flags).toContain('duplicate')
    expect(result.candidates[2]?.flags).toContain('exists')
  })

  it('flags over-long titles', () => {
    const long = '第1章 ' + '字'.repeat(130)
    const result = splitImportText(`${long}\na`, headingRules('di-nzhang'))
    expect(result.candidates[0]?.flags).toContain('title_too_long')
    expect(Array.from(result.candidates[0]?.title ?? '')).toHaveLength(120)
  })

  it('keeps word counts equal to countText so persisted chapters match the preview', () => {
    const result = splitImportText('第一章 甲\n你好，世界！ 123\n第二章 乙\nabc', headingRules('di-nzhang'))
    expect(result.candidates[0]?.wordCount).toBe(countText('你好，世界！ 123'))
    expect(result.candidates[1]?.wordCount).toBe(countText('abc'))
  })
})

describe('splitImportText — ReDoS guard', () => {
  it('rejects patterns longer than 200 characters', () => {
    const rules: SplitRules = { heading: { pattern: 'custom', custom: 'a'.repeat(201) }, separator: null }
    expect(() => splitImportText('正文', rules)).toThrow(ImportSplitError)
    try {
      splitImportText('正文', rules)
    } catch (error) {
      expect((error as ImportSplitError).code).toBe('pattern_too_long')
    }
  })

  it('reports invalid regular expressions instead of crashing', () => {
    const rules: SplitRules = { heading: { pattern: 'custom', custom: '([a-z' }, separator: null }
    try {
      splitImportText('正文', rules)
      throw new Error('should have thrown')
    } catch (error) {
      expect((error as ImportSplitError).code).toBe('regex_invalid')
    }
  })
})

describe('title cleaning and splitting at paragraph boundaries', () => {
  it('cleans markdown, wrappers and whitespace', () => {
    expect(cleanImportedTitle('##  【  第一   章 】  ')).toBe('第一 章')
    expect(cleanImportedTitle('**第二章**')).toBe('第二章')
  })

  it('splits a candidate into 上/下 halves', () => {
    const result = splitCandidateAtParagraph({ title: '第一章', text: '甲\n\n乙\n\n丙' }, 1)
    expect(result?.first).toEqual({ title: '第一章（上）', text: '甲' })
    expect(result?.second).toEqual({ title: '第一章（下）', text: '乙\n\n丙' })
  })

  it('rejects out-of-range split points', () => {
    expect(splitCandidateAtParagraph({ title: '甲', text: '一段' }, 1)).toBeNull()
  })
})
