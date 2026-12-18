import { describe, expect, it } from 'vitest'
import { countDoc, countText } from '@core/word-count'
import { createEmptyDoc, docToText, extractParagraphs } from '@core/document'
import { dailyProgressPercent, progressPercent } from '@core/progress'
import { localDayKey } from '@core/local-day'
import { sanitizeWindowsFilename } from '@core/filename'
import { buildTxtExport, type TxtExportChapter } from '@core/txt-export'
import type { PmDoc } from '@shared/types'

const doc = (...paragraphs: string[]): PmDoc => ({
  type: 'doc',
  content: paragraphs.map((text) => ({
    type: 'paragraph' as const,
    content: text.length === 0 ? undefined : [{ type: 'text' as const, text }],
  })),
})

describe('word count', () => {
  it('counts punctuation but not whitespace', () => {
    expect(countText('你好，world！ 123\n')).toBe(12)
  })

  it('ignores full-width spaces, zero-width characters, format characters and controls', () => {
    expect(countText('甲\u3000乙\u200b丙\uFEFF丁\u200D戊\u0007己')).toBe(6)
  })

  it('counts each Unicode code point once, including emoji', () => {
    expect(countText('😀字')).toBe(2)
  })

  it('extracts only text nodes, ignoring bold and italic marks', () => {
    const formatted: PmDoc = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: '你好', marks: [{ type: 'bold' }] },
            { type: 'text', text: '，', marks: [{ type: 'italic' }] },
            { type: 'text', text: '世界！' },
          ],
        },
      ],
    }
    expect(countDoc(formatted)).toBe(6)
  })

  it('sums paragraphs and returns zero for an empty document', () => {
    expect(countDoc(doc('Hello 世界', '第二段'))).toBe(10)
    expect(countDoc(createEmptyDoc())).toBe(0)
    expect(countDoc({ type: 'doc' })).toBe(0)
  })
})

describe('document helpers', () => {
  it('creates the canonical empty document', () => {
    expect(createEmptyDoc()).toEqual({ type: 'doc', content: [{ type: 'paragraph' }] })
  })

  it('keeps empty paragraphs when extracting text', () => {
    expect(extractParagraphs(doc('甲', '', '乙'))).toEqual(['甲', '', '乙'])
    expect(docToText(doc('甲', '乙'))).toBe('甲\n乙')
  })
})

describe('progress percent', () => {
  it('rounds and caps progress while keeping zero for missing targets', () => {
    expect(progressPercent(2_500, 10_000)).toBe(25)
    expect(progressPercent(1, 3)).toBe(33)
    expect(progressPercent(120_000, 100_000)).toBe(100)
    expect(progressPercent(10, 0)).toBe(0)
    expect(progressPercent(-5, 100)).toBe(0)
    expect(progressPercent(Number.NaN, 100)).toBe(0)
  })

  it('treats negative daily net as 0% for the progress bar', () => {
    expect(dailyProgressPercent(-30, 2_000)).toBe(0)
    expect(dailyProgressPercent(250, 500)).toBe(50)
    expect(dailyProgressPercent(900, null)).toBe(0)
  })
})

describe('local day key', () => {
  it('formats local date parts with zero padding', () => {
    const date = new Date(2026, 0, 2, 23, 59, 59)
    expect(localDayKey(date.getTime())).toBe('2026-01-02')
    const next = new Date(2026, 0, 3, 0, 0, 0)
    expect(localDayKey(next.getTime())).toBe('2026-01-03')
  })
})

describe('Windows filename sanitizer', () => {
  it('replaces invalid characters and trims trailing dots and spaces', () => {
    expect(sanitizeWindowsFilename(' 长夜:行?  ')).toBe('长夜_行_')
  })

  it('prefixes Windows reserved device names', () => {
    expect(sanitizeWindowsFilename('CON')).toBe('_CON')
    expect(sanitizeWindowsFilename('nul')).toBe('_nul')
    expect(sanitizeWindowsFilename('COM7')).toBe('_COM7')
    expect(sanitizeWindowsFilename('CONSOLE')).toBe('CONSOLE')
  })

  it('falls back for blank names and truncates very long names', () => {
    expect(sanitizeWindowsFilename('  ... ')).toBe('未命名作品')
    const long = '天'.repeat(100)
    expect(Array.from(sanitizeWindowsFilename(long))).toHaveLength(80)
  })

  it('strips control characters', () => {
    expect(sanitizeWindowsFilename('甲\u0000乙\u001F丙')).toBe('甲_乙_丙')
  })
})

describe('TXT export builder', () => {
  const chapters: TxtExportChapter[] = [
    {
      id: 'a',
      title: '第一章',
      volumeId: 'v1',
      volumeTitle: '第一卷',
      content: doc('第一段', '第二段'),
    },
    {
      id: 'b',
      title: '第二章',
      volumeId: 'v1',
      volumeTitle: '第一卷',
      content: doc(''),
    },
    {
      id: 'c',
      title: '第三章',
      volumeId: 'v2',
      volumeTitle: '第二卷',
      content: doc('尾段'),
    },
  ]

  it('joins volume, chapter and paragraph blocks with one blank line and a trailing newline', () => {
    expect(
      buildTxtExport(chapters, { includeVolumeTitles: true, titleFormat: 'original' }),
    ).toBe('第一卷\n\n第一章\n\n第一段\n\n第二段\n\n第二章\n\n第二卷\n\n第三章\n\n尾段\n')
  })

  it('numbers titles across volume boundaries and can omit volume titles', () => {
    expect(
      buildTxtExport(chapters, { includeVolumeTitles: false, titleFormat: 'numbered' }),
    ).toBe('第1章 第一章\n\n第一段\n\n第二段\n\n第2章 第二章\n\n第3章 第三章\n\n尾段\n')
  })

  it('numbers in selection order supplied by the caller and returns empty for no chapters', () => {
    const reversed = [chapters[2]!, chapters[0]!]
    expect(
      buildTxtExport(reversed, { includeVolumeTitles: false, titleFormat: 'numbered' }),
    ).toBe('第1章 第三章\n\n尾段\n\n第2章 第一章\n\n第一段\n\n第二段\n')
    expect(buildTxtExport([], { includeVolumeTitles: true, titleFormat: 'original' })).toBe('')
  })
})
