import { describe, expect, it } from 'vitest'
import {
  findTextMatches,
  isFtsEligible,
  makeSearchSnippet,
  proseMirrorRangeForTextOffset,
} from '../../src/core/search'

describe('v0.3 search core', () => {
  it('finds literal case-insensitive matches and escapes regex syntax', () => {
    expect(findTextMatches('雪落雪落，ABC abc', '雪落')).toEqual([
      { offset: 0, length: 2 },
      { offset: 2, length: 2 },
    ])
    expect(findTextMatches('ABC abc', 'abc')).toHaveLength(2)
    expect(findTextMatches('a+b a+b', 'a+b')).toHaveLength(2)
    expect(findTextMatches('雪落', '雪')).toEqual([{ offset: 0, length: 1 }])
    expect(findTextMatches('雪落', '')).toEqual([])
  })

  it('uses FTS only for 3+ Unicode letter/digit queries', () => {
    expect(isFtsEligible('雪落无')).toBe(true)
    expect(isFtsEligible('雪落')).toBe(false)
    expect(isFtsEligible('ab c')).toBe(false)
    expect(isFtsEligible('a-bc')).toBe(false)
    expect(isFtsEligible('abc123')).toBe(true)
  })

  it('builds a snippet around the exact original-case match', () => {
    const text = '第一段很长很长的前文，雪落无声，后面也有很长的文字。'
    const offset = text.indexOf('雪落无声')
    expect(makeSearchSnippet(text, offset, 4, 3)).toEqual({
      before: '前文，',
      match: '雪落无声',
      after: '，后面',
    })
  })

  it('maps flattened doc text offsets to ProseMirror selections across paragraphs and marks', () => {
    const doc = {
      type: 'doc' as const,
      content: [
        { type: 'paragraph' as const, content: [{ type: 'text' as const, text: 'abc' }] },
        {
          type: 'paragraph' as const,
          content: [
            { type: 'text' as const, text: 'de', marks: [{ type: 'bold' as const }] },
            { type: 'text' as const, text: 'fgh' },
          ],
        },
      ],
    }
    expect(proseMirrorRangeForTextOffset(doc, 0, 2)).toEqual({ from: 1, to: 3 })
    expect(proseMirrorRangeForTextOffset(doc, 4, 2)).toEqual({ from: 6, to: 8 })
    expect(proseMirrorRangeForTextOffset(doc, 7, 2)).toEqual({ from: 9, to: 11 })
    expect(proseMirrorRangeForTextOffset(doc, 3, 1)).toBeNull()
    expect(proseMirrorRangeForTextOffset(doc, 4, 99)).toBeNull()
  })
})
