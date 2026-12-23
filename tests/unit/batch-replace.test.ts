import { describe, expect, it } from 'vitest'
import type { PmDoc } from '@shared/types'
import { buildMatcher, queryValidationError, replaceInDoc, replaceInText } from '@core/batch-replace'

const literal = { caseSensitive: false, regex: false }

function doc(paragraphs: PmDoc['content']): PmDoc {
  return { type: 'doc', content: paragraphs }
}

function plain(...texts: string[]): PmDoc {
  return doc(texts.map((text) => ({ type: 'paragraph', content: [{ type: 'text', text }] })))
}

describe('replaceInText', () => {
  it('replaces every literal occurrence and counts them', () => {
    const result = replaceInText('石牙与石牙子', '石牙', '石牙子', literal)
    expect(result.text).toBe('石牙子与石牙子子')
    expect(result.hits).toBe(2)
  })

  it('is case-insensitive by default and exact when asked', () => {
    expect(replaceInText('Alpha alpha', 'alpha', 'x', literal)).toEqual({ text: 'x x', hits: 2 })
    expect(replaceInText('Alpha alpha', 'alpha', 'x', { caseSensitive: true, regex: false })).toEqual({
      text: 'Alpha x',
      hits: 1,
    })
  })

  it('treats the replacement as a literal string', () => {
    expect(replaceInText('a', 'a', '$&$1', literal).text).toBe('$&$1')
  })

  it('supports regular expressions', () => {
    expect(replaceInText('第12章', '第\\d+章', '第X章', { caseSensitive: true, regex: true })).toEqual({
      text: '第X章',
      hits: 1,
    })
  })

  it('returns the input untouched when nothing matches', () => {
    const text = '没有目标'
    expect(replaceInText(text, '石牙', '石牙子', literal)).toEqual({ text, hits: 0 })
  })

  it('reports invalid regex instead of throwing', () => {
    expect(queryValidationError('(', { caseSensitive: true, regex: true })).toBe('正则表达式无效，请检查语法。')
    expect(queryValidationError('', literal)).toBe('查找内容不能为空。')
    expect(queryValidationError('石牙', literal)).toBeNull()
  })
})

describe('buildMatcher', () => {
  it('counts occurrences with the same options', () => {
    const count = buildMatcher('石牙', literal)
    expect(count('石牙石牙')).toBe(2)
    expect(count('无关')).toBe(0)
    expect(count('')).toBe(0)
  })

  it('counts zero-length regex safely', () => {
    const count = buildMatcher('x*', { caseSensitive: true, regex: true })
    expect(count('abc')).toBeGreaterThan(0)
  })
})

describe('replaceInDoc', () => {
  it('rewrites a paragraph into one node and keeps leading marks', () => {
    const input = doc([
      { type: 'paragraph', content: [{ type: 'text', text: '石牙', marks: [{ type: 'bold' }] }, { type: 'text', text: '的传说' }] },
    ])
    const result = replaceInDoc(input, '石牙', '石牙子', literal)
    expect(result.hits).toBe(1)
    expect(result.doc.content).toEqual([
      { type: 'paragraph', content: [{ type: 'text', text: '石牙子的传说', marks: [{ type: 'bold' }] }] },
    ])
  })

  it('leaves untouched paragraphs by reference', () => {
    const untouched = { type: 'paragraph' as const, content: [{ type: 'text' as const, text: '无关段落' }] }
    const result = replaceInDoc(doc([untouched, { type: 'paragraph', content: [{ type: 'text', text: '石牙' }] }]), '石牙', '石牙子', literal)
    expect(result.doc.content?.[0]).toBe(untouched)
  })

  it('counts a hit split across paragraphs as skipped and keeps content', () => {
    const input = plain('前文石牙', '子后文')
    const result = replaceInDoc(input, '石牙子', '石牙子子', literal)
    expect(result.hits).toBe(0)
    expect(result.skippedCrossParagraph).toBe(1)
    expect(result.doc).toBe(input)
  })

  it('returns zero counts for empty docs', () => {
    const result = replaceInDoc({ type: 'doc', content: [] }, '石牙', 'x', literal)
    expect(result).toEqual({ doc: { type: 'doc', content: [] }, hits: 0, skippedCrossParagraph: 0 })
  })
})
