import { describe, expect, it } from 'vitest'
import {
  buildLexiconMatcher,
  normalizeTermKey,
  scanPunctuation,
  scanSensitive,
} from '@core/preflight'
import { BUILTIN_SENSITIVE_TERMS } from '@core/builtin-sensitive-words'
import { generateNames } from '@core/name-generator'
import { WORK_TEMPLATES } from '@core/work-templates'
import { plainTextToParagraphs } from '@core/material-insert'
import { proseMirrorRangeForTextOffset } from '@core/search'
import type { PmDoc } from '@shared/types'

describe('v0.5 preflight core', () => {
  it('normalizes and matches terms literally, including overlapping prefixes', () => {
    expect(normalizeTermKey('  AbC ')).toBe('abc')
    const matcher = buildLexiconMatcher([
      { term: 'bad', source: 'builtin' },
      { term: 'BAD', source: 'custom' },
      { term: 'badge' },
      { term: '测试' },
    ])
    const got = scanSensitive('A BaD badge 测试', matcher)
    expect(got.map((item) => [item.offset, item.length, item.term])).toEqual([
      [2, 3, 'BAD'],
      [6, 5, 'badge'],
      [6, 3, 'BAD'],
      [12, 2, '测试'],
    ])
  })

  it('includes a small builtin baseline and returns nothing for empty text', () => {
    expect(BUILTIN_SENSITIVE_TERMS.length).toBeGreaterThanOrEqual(30)
    const matcher = buildLexiconMatcher(BUILTIN_SENSITIVE_TERMS.map((term) => ({ term, source: 'builtin' })))
    expect(scanSensitive('', matcher)).toEqual([])
  })

  it('checks repeated Chinese punctuation without flagging ellipsis, dash or repeated ?!', () => {
    expect(scanPunctuation('好。。真的，，走！！！为什么？？等等……好——')).toEqual([
      { offset: 1, length: 2, rule: 'duplicate-punctuation' },
      { offset: 5, length: 2, rule: 'duplicate-punctuation' },
    ])
  })

  it('flags halfwidth punctuation adjacent to Han but not decimals or English', () => {
    expect(scanPunctuation('你好,世界. 3.14 Hello, world')).toEqual([
      { offset: 2, length: 1, rule: 'halfwidth-punctuation' },
      { offset: 5, length: 1, rule: 'halfwidth-punctuation' },
    ])
  })

  it('maps a sensitive match back to a ProseMirror text selection', () => {
    const doc: PmDoc = {
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: '第一段测试。' }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'abc 敏感文字 end' }] },
      ],
    }
    const text = '第一段测试。\nabc 敏感文字 end'
    const offset = text.indexOf('敏感')
    const range = proseMirrorRangeForTextOffset(doc, offset, 4)
    expect(range).not.toBeNull()
    expect((range?.to ?? 0) - (range?.from ?? 0)).toBe(4)
  })
})

describe('v0.5 name generator', () => {
  it.each([
    ['any', 'any'],
    ['male', 'any'],
    ['female', 'ancient'],
    ['male', 'modern'],
    ['any', 'modern'],
  ] as const)('returns ten distinct full names for %s/%s', (gender, style) => {
    const names = generateNames({ gender, style, randomInt: () => 0 })
    expect(names).toHaveLength(10)
    expect(new Set(names.map((item) => item.name)).size).toBe(10)
    expect(names.every((item) => item.name.length >= 2 && item.givenName.length <= 2)).toBe(true)
  })

  it('honours the injected random source and rejects invalid results', () => {
    const a = generateNames({ gender: 'female', style: 'ancient', randomInt: () => 1 })
    const b = generateNames({ gender: 'female', style: 'ancient', randomInt: () => 2 })
    expect(a.map((item) => item.name)).not.toEqual(b.map((item) => item.name))
    expect(() => generateNames({ randomInt: () => -1 })).toThrow(/随机数/)
  })
})

describe('v0.5 built-in work templates', () => {
  it('provides three complete editable skeletons with five setting types each', () => {
    expect(WORK_TEMPLATES.map((item) => item.id)).toEqual(['eastern-fantasy', 'urban-mystery', 'western-fantasy'])
    for (const template of WORK_TEMPLATES) {
      expect(template.name).toContain('·')
      expect(template.volumes).toHaveLength(2)
      expect(template.volumes.every((volume) => volume.chapters.length === 3)).toBe(true)
      expect(template.workOutline.length).toBeGreaterThan(20)
      expect(template.settingSeeds).toHaveLength(5)
      expect(new Set(template.settingSeeds.map((seed) => seed.type)).size).toBe(5)
      expect(template.settingSeeds.every((seed) => seed.name.trim().length > 0 && seed.summary.length <= 500)).toBe(true)
    }
  })
})

describe('v0.5 material insertion core', () => {
  it('turns plain text into paragraphs, normalizes line endings and keeps blank lines', () => {
    expect(plainTextToParagraphs('第一段\r\n\r\n第二段')).toEqual([
      { type: 'paragraph', content: [{ type: 'text', text: '第一段' }] },
      { type: 'paragraph' },
      { type: 'paragraph', content: [{ type: 'text', text: '第二段' }] },
    ])
  })
})
