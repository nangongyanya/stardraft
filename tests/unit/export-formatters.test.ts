import { describe, expect, it } from 'vitest'
import { strFromU8, unzipSync } from 'fflate'
import type { PmDoc } from '@shared/types'
import { buildDocxExport } from '../../src/core/docx-export'
import { buildEpubExport } from '../../src/core/epub-export'
import { buildMarkdownExport } from '../../src/core/markdown-export'
import { buildTxtExportWithInfo } from '../../src/core/txt-export'
import type { ExportChapter, ExportWorkInfo } from '../../src/core/export-common'

function paragraph(text: string, marks: ('bold' | 'italic')[] = []) {
  return {
    type: 'paragraph' as const,
    content: [{ type: 'text' as const, text, ...(marks.length > 0 ? { marks: marks.map((type) => ({ type })) } : {}) }],
  }
}

const work: ExportWorkInfo = { title: '长夜行', genre: '玄幻', synopsis: '一句简介' }
const chapters: ExportChapter[] = [
  {
    id: 'c1',
    title: '雪落',
    volumeId: 'v1',
    volumeTitle: '第一卷',
    content: {
      type: 'doc',
      content: [
        paragraph('普通正文 A*B'),
        paragraph('加粗', ['bold']),
        paragraph('斜体', ['italic']),
        paragraph('都要', ['bold', 'italic']),
        paragraph(''),
      ],
    },
  },
  {
    id: 'c2',
    title: '归人',
    volumeId: 'v2',
    volumeTitle: '第二卷',
    content: { type: 'doc', content: [paragraph('尾段 <tag> & more')] },
  },
]
const options = { includeVolumeTitles: true, titleFormat: 'numbered' as const, includeWorkInfo: true }

describe('Markdown export', () => {
  it('writes work info, volume/chapter headings, emphasis and escaped text', () => {
    const md = buildMarkdownExport(chapters, options, work)
    expect(md).toContain('# 长夜行\n\n类型：玄幻\n\n一句简介')
    expect(md).toContain('## 第一卷')
    expect(md).toContain('### 第1章 雪落')
    expect(md).toContain('### 第2章 归人')
    expect(md).toContain('**加粗**')
    expect(md).toContain('*斜体*')
    expect(md).toContain('***都要***')
    expect(md).toContain('A\\*B')
    expect(md).toContain('尾段 \\<tag\\> & more')
    expect(md.endsWith('\n')).toBe(true)
  })

  it('omits work info and volume headings on request while keeping chapter headings', () => {
    const md = buildMarkdownExport(
      chapters,
      { includeVolumeTitles: false, titleFormat: 'original', includeWorkInfo: false },
      work,
    )
    expect(md).not.toContain('# 长夜行')
    expect(md).not.toContain('## 第一卷')
    expect(md).toContain('### 雪落')
  })
})

describe('TXT work info option', () => {
  it('prepends info only when enabled and keeps v0.1 output otherwise', () => {
    const off = buildTxtExportWithInfo(
      chapters,
      { includeVolumeTitles: true, titleFormat: 'original' },
      work,
      false,
    )
    expect(off).toBe('第一卷\n\n雪落\n\n普通正文 A*B\n\n加粗\n\n斜体\n\n都要\n\n第二卷\n\n归人\n\n尾段 <tag> & more\n')
    const on = buildTxtExportWithInfo(
      chapters,
      { includeVolumeTitles: true, titleFormat: 'original' },
      work,
      true,
    )
    expect(on.startsWith('长夜行\n\n类型：玄幻\n\n简介：一句简介\n\n')).toBe(true)
  })
})

describe('DOCX export', () => {
  it('generates a readable OOXML archive with headings, marks and document metadata', async () => {
    const bytes = await buildDocxExport(chapters, options, work)
    const archive = unzipSync(bytes)
    const documentXml = strFromU8(archive['word/document.xml']!)
    const coreXml = strFromU8(archive['docProps/core.xml']!)
    expect(documentXml).toContain('<w:pStyle w:val="Title"/>')
    expect(documentXml).toContain('长夜行')
    expect(documentXml).toContain('<w:pStyle w:val="Heading1"/>')
    expect(documentXml).toContain('第一卷')
    expect(documentXml).toContain('<w:pStyle w:val="Heading2"/>')
    expect(documentXml).toContain('第1章 雪落')
    expect(documentXml).toContain('<w:b/>')
    expect(documentXml).toContain('<w:i/>')
    expect(documentXml).toContain('&lt;tag&gt; &amp; more'.replace('&amp;', '&amp;'))
    expect(coreXml).toContain('<dc:title>长夜行</dc:title>')
    expect(coreXml).toContain('<dc:description>一句简介</dc:description>')
  })

  it('always writes metadata title even when visible work info is disabled', async () => {
    const bytes = await buildDocxExport(
      chapters,
      { includeVolumeTitles: false, titleFormat: 'original', includeWorkInfo: false },
      work,
    )
    const archive = unzipSync(bytes)
    const documentXml = strFromU8(archive['word/document.xml']!)
    expect(strFromU8(archive['docProps/core.xml']!)).toContain('<dc:title>长夜行</dc:title>')
    expect(documentXml).not.toContain('<w:pStyle w:val="Title"/>')
    expect(documentXml).not.toContain('第一卷')
    expect(documentXml).not.toContain('第1章')
  })
})

describe('EPUB export', () => {
  it('builds an EPUB 3 container with an uncompressed first mimetype entry', () => {
    const bytes = buildEpubExport(chapters, options, work, Date.UTC(2026, 11, 19, 4, 0))
    const archive = unzipSync(bytes)
    const keys = Object.keys(archive)
    expect(keys[0]).toBe('mimetype')
    expect((bytes[8] ?? 0) | ((bytes[9] ?? 0) << 8)).toBe(0)
    expect(strFromU8(archive['mimetype']!)).toBe('application/epub+zip')
    const opf = strFromU8(archive['OEBPS/content.opf']!)
    expect(opf).toContain('version="3.0"')
    expect(opf).toContain('<dc:title>长夜行</dc:title>')
    expect(opf).toContain('<dc:language>zh-CN</dc:language>')
    expect(opf).toContain('<itemref idref="title" />')
    expect(opf).toContain('<itemref idref="vol-001" />')
    expect(opf).toContain('<itemref idref="chap-001" />')
    const nav = strFromU8(archive['OEBPS/nav.xhtml']!)
    expect(nav).toContain('epub:type="toc"')
    expect(nav).toContain('第一卷')
    expect(nav).toContain('第1章 雪落')
    const chapter = strFromU8(archive['OEBPS/text/chapter-001.xhtml']!)
    expect(chapter).toContain('<strong>加粗</strong>')
    expect(chapter).toContain('<em>斜体</em>')
    expect(chapter).toContain('<strong><em>都要</em></strong>')
    expect(strFromU8(archive['OEBPS/text/chapter-002.xhtml']!)).toContain('&lt;tag&gt; &amp; more')
  })

  it('omits optional work info and volume pages when disabled', () => {
    const bytes = buildEpubExport(
      chapters,
      { includeVolumeTitles: false, titleFormat: 'original', includeWorkInfo: false },
      work,
      0,
    )
    const archive = unzipSync(bytes)
    expect(archive['OEBPS/title.xhtml']).toBeUndefined()
    expect(archive['OEBPS/text/vol-001.xhtml']).toBeUndefined()
    const opf = strFromU8(archive['OEBPS/content.opf']!)
    expect(opf).not.toContain('title.xhtml')
    expect(opf).not.toContain('vol-001')
    expect(opf).toContain('<itemref idref="chap-001" />')
  })
})

// Keep the fixture type honest: export chapters use the same ProseMirror document.
const _docTypeCheck: PmDoc = chapters[0]!.content
void _docTypeCheck
