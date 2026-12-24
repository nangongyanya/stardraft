import { describe, expect, it } from 'vitest'
import {
  chapterTitleSchema,
  dailyGoalSchema,
  pmDocSchema,
  typographySettingsSchema,
  workInputSchema,
  workTitleSchema,
  zodFieldErrors,
} from '@shared/schemas'

describe('work input validation', () => {
  it('trims inputs and normalizes an empty genre to null', () => {
    expect(
      workInputSchema.parse({
        title: '  长夜行  ',
        genre: '  ',
        synopsis: '  一段简介  ',
        targetWords: 100_000,
      }),
    ).toEqual({ title: '长夜行', genre: null, synopsis: '一段简介', targetWords: 100_000 })
  })

  it('rejects empty / overlong titles and non-positive target words', () => {
    expect(workTitleSchema.safeParse('   ').success).toBe(false)
    expect(workInputSchema.safeParse({ title: '天'.repeat(101), genre: null, synopsis: '', targetWords: null }).success).toBe(false)
    expect(workInputSchema.safeParse({ title: '书', genre: null, synopsis: '', targetWords: 0 }).success).toBe(false)
    expect(workInputSchema.safeParse({ title: '书', genre: 'x'.repeat(31), synopsis: '', targetWords: null }).success).toBe(false)
    expect(workInputSchema.safeParse({ title: '书', genre: null, synopsis: 'x'.repeat(2001), targetWords: null }).success).toBe(false)
  })

  it('counts title length by Unicode code point rather than UTF-16 units', () => {
    expect(workTitleSchema.safeParse('😀'.repeat(100)).success).toBe(true)
    expect(workTitleSchema.safeParse('😀'.repeat(101)).success).toBe(false)
    expect(chapterTitleSchema.safeParse('新章节').success).toBe(true)
  })

  it('allows clearing the daily goal and rejects zero', () => {
    expect(dailyGoalSchema.safeParse(null).success).toBe(true)
    expect(dailyGoalSchema.safeParse(2_000).success).toBe(true)
    expect(dailyGoalSchema.safeParse(0).success).toBe(false)
    expect(dailyGoalSchema.safeParse(-1).success).toBe(false)
  })

  it('maps Zod issues to first field errors', () => {
    const result = workInputSchema.safeParse({ title: ' ', genre: null, synopsis: '' })
    expect(result.success).toBe(false)
    if (result.success) return
    const errors = zodFieldErrors(result.error)
    expect(errors.title).toBe('请输入书名')
    expect(Object.keys(errors)).toContain('targetWords')
  })
})

describe('ProseMirror document schema', () => {
  it('accepts paragraphs, text, bold and italic', () => {
    expect(
      pmDocSchema.safeParse({
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [
              { type: 'text', text: '正文', marks: [{ type: 'bold' }, { type: 'italic' }] },
            ],
          },
          { type: 'paragraph' },
        ],
      }).success,
    ).toBe(true)
    expect(pmDocSchema.safeParse({ type: 'doc' }).success).toBe(true)
  })

  it('rejects headings, unknown marks, empty text and unknown fields', () => {
    expect(pmDocSchema.safeParse({ type: 'doc', content: [{ type: 'heading', content: [] }] }).success).toBe(false)
    expect(
      pmDocSchema.safeParse({
        type: 'doc',
        content: [{ type: 'paragraph', content: [{ type: 'text', text: 'x', marks: [{ type: 'underline' }] }] }],
      }).success,
    ).toBe(false)
    expect(
      pmDocSchema.safeParse({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: '' }] }] }).success,
    ).toBe(false)
    expect(
      pmDocSchema.safeParse({ type: 'doc', content: [{ type: 'paragraph', attrs: { x: 1 } }] }).success,
    ).toBe(false)
  })
})

describe('typography validation', () => {
  const valid = {
    fontFamily: 'system',
    fontSizePx: 18,
    lineHeight: 1.8,
    paragraphSpacingPx: 12,
    firstLineIndentChars: 2,
    pageWidthPx: 720,
  }

  it('accepts the defaults and range edges', () => {
    expect(typographySettingsSchema.safeParse(valid).success).toBe(true)
    expect(
      typographySettingsSchema.safeParse({
        ...valid,
        fontFamily: 'kaiti',
        fontSizePx: 28,
        lineHeight: 1.4,
        paragraphSpacingPx: 0,
        firstLineIndentChars: 4,
        pageWidthPx: 560,
      }).success,
    ).toBe(true)
  })

  it('rejects out-of-range and unknown values', () => {
    expect(typographySettingsSchema.safeParse({ ...valid, fontSizePx: 29 }).success).toBe(false)
    expect(typographySettingsSchema.safeParse({ ...valid, lineHeight: 1.3 }).success).toBe(false)
    expect(typographySettingsSchema.safeParse({ ...valid, pageWidthPx: 961 }).success).toBe(false)
    // v1.6 起字体名是自由字符串（本机枚举 / 导入 / 手输三形态），空串仍然不合法。
    expect(typographySettingsSchema.safeParse({ ...valid, fontFamily: 'arial' }).success).toBe(true)
    expect(typographySettingsSchema.safeParse({ ...valid, fontFamily: '   ' }).success).toBe(false)
    expect(typographySettingsSchema.safeParse({ ...valid, extra: true }).success).toBe(false)
  })
})
