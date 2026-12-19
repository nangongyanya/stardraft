import { randomUUID } from 'node:crypto'
import { strToU8, zipSync, type Zippable } from 'fflate'
import type { PmText } from '@shared/types'
import { formattedChapterTitle, type ExportChapter, type ExportOptions, type ExportWorkInfo } from './export-common'

function xml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function inlineXml(nodes: PmText[] | undefined): string {
  if (nodes === undefined) return ''
  return nodes
    .map((node) => {
      let html = xml(node.text).replace(/\n/g, '<br />')
      if (node.marks?.some((mark) => mark.type === 'italic')) html = `<em>${html}</em>`
      if (node.marks?.some((mark) => mark.type === 'bold')) html = `<strong>${html}</strong>`
      return html
    })
    .join('')
}

function bodyParagraphs(content: ExportChapter['content']): string[] {
  const paragraphs: string[] = []
  for (const paragraph of content.content ?? []) {
    const inline = inlineXml(paragraph.content)
    if (inline.length > 0) paragraphs.push(`<p>${inline}</p>`)
  }
  return paragraphs
}

function xhtmlDocument(title: string, body: string, cssHref = '../style.css'): string {
  return [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<!DOCTYPE html>',
    '<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="zh-CN" lang="zh-CN">',
    '<head>',
    `<meta charset="utf-8" />`,
    `<title>${xml(title)}</title>`,
    `<link rel="stylesheet" type="text/css" href="${cssHref}" />`,
    '</head>',
    '<body>',
    body,
    '</body>',
    '</html>',
    '',
  ].join('\n')
}

interface ManifestItem {
  id: string
  href: string
  mediaType: string
  properties?: string
}

export function buildEpubExport(
  chapters: ExportChapter[],
  options: ExportOptions,
  work: ExportWorkInfo,
  nowMs: number,
): Uint8Array {
  const entries: Zippable = {}
  entries['mimetype'] = [strToU8('application/epub+zip'), { level: 0 }]
  entries['META-INF/container.xml'] = strToU8(
    [
      '<?xml version="1.0" encoding="utf-8"?>',
      '<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">',
      '  <rootfiles>',
      '    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml" />',
      '  </rootfiles>',
      '</container>',
      '',
    ].join('\n'),
  )

  const items: ManifestItem[] = [
    { id: 'nav', href: 'nav.xhtml', mediaType: 'application/xhtml+xml', properties: 'nav' },
    { id: 'style', href: 'style.css', mediaType: 'text/css' },
  ]
  const spineIds: string[] = []
  entries['OEBPS/style.css'] = strToU8(
    'body{font-family:serif;line-height:1.8;margin:1em;}h1,h2{line-height:1.4;}p{text-indent:2em;margin:0 0 0.8em;}\n',
  )

  if (options.includeWorkInfo) {
    const body = [
      `<h1>${xml(work.title)}</h1>`,
      work.genre !== null && work.genre.trim().length > 0 ? `<p>类型：${xml(work.genre)}</p>` : '',
      ...work.synopsis
        .trim()
        .split(/\r?\n/)
        .filter((line) => line.trim().length > 0)
        .map((line) => `<p>${xml(line)}</p>`),
    ]
      .filter((line) => line.length > 0)
      .join('\n')
    entries['OEBPS/title.xhtml'] = strToU8(xhtmlDocument(work.title, body, 'style.css'))
    items.push({ id: 'title', href: 'title.xhtml', mediaType: 'application/xhtml+xml' })
    spineIds.push('title')
  }

  const volumeFiles: { key: string; title: string; chapterKeys: string[] }[] = []
  const chapterFiles: { id: string; href: string; title: string; volumeKey: string | null }[] = []
  let currentVolumeId: string | null = null
  let ordinal = 0

  for (const chapter of chapters) {
    if (chapter.volumeId !== currentVolumeId) {
      currentVolumeId = chapter.volumeId
      volumeFiles.push({ key: `vol-${String(volumeFiles.length + 1).padStart(3, '0')}`, title: chapter.volumeTitle, chapterKeys: [] })
    }
    ordinal += 1
    const title = formattedChapterTitle(chapter.title, ordinal, options.titleFormat)
    const id = `chap-${String(ordinal).padStart(3, '0')}`
    const href = `text/chapter-${String(ordinal).padStart(3, '0')}.xhtml`
    const fileTitle = title
    const body = [`<h1>${xml(fileTitle)}</h1>`, ...bodyParagraphs(chapter.content)].join('\n')
    entries[`OEBPS/${href}`] = strToU8(xhtmlDocument(fileTitle, body))
    items.push({ id, href, mediaType: 'application/xhtml+xml' })
    chapterFiles.push({ id, href, title: fileTitle, volumeKey: volumeFiles.at(-1)?.key ?? null })
    spineIds.push(id)

    // Volume title pages are placed immediately before the first chapter of a volume.
    const volume = volumeFiles.at(-1)
    const needVolumePage = options.includeVolumeTitles && volume !== undefined && volume.chapterKeys.length === 0
    if (needVolumePage) {
      const vid = volume.key
      const vhref = `text/${vid}.xhtml`
      entries[`OEBPS/${vhref}`] = strToU8(xhtmlDocument(volume.title, `<h1>${xml(volume.title)}</h1>`))
      items.push({ id: vid, href: vhref, mediaType: 'application/xhtml+xml' })
      // Insert the volume page just before this chapter in the spine.
      const chapterSpineIndex = spineIds.lastIndexOf(id)
      spineIds.splice(chapterSpineIndex, 0, vid)
    }
    volumeFiles.at(-1)?.chapterKeys.push(id)
  }

  const navItems = options.includeVolumeTitles
    ? volumeFiles
        .map((volume) => {
          const childLinks = chapterFiles
            .filter((chapter) => chapter.volumeKey === volume.key)
            .map((chapter) => `<li><a href="${chapter.href}">${xml(chapter.title)}</a></li>`)
            .join('')
          return `<li><a href="text/${volume.key}.xhtml">${xml(volume.title)}</a><ol>${childLinks}</ol></li>`
        })
        .join('')
    : chapterFiles
        .map((chapter) => `<li><a href="${chapter.href}">${xml(chapter.title)}</a></li>`)
        .join('')
  const navBody = `<h1>目录</h1>\n<nav epub:type="toc" id="toc"><ol>${navItems}</ol></nav>`
  entries['OEBPS/nav.xhtml'] = strToU8(xhtmlDocument('目录', navBody, 'style.css'))

  const manifest = items
    .map(
      (item) =>
        `<item id="${item.id}" href="${item.href}" media-type="${item.mediaType}"${
          item.properties === undefined ? '' : ` properties="${item.properties}"`
        } />`,
    )
    .join('\n    ')
  const spine = spineIds.map((id) => `<itemref idref="${id}" />`).join('\n    ')
  const modified = new Date(nowMs).toISOString().replace(/\.\d{3}Z$/, 'Z')
  const opf = [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="book-id" xml:lang="zh-CN">',
    '  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">',
    `    <dc:identifier id="book-id">urn:uuid:${randomUUID()}</dc:identifier>`,
    `    <dc:title>${xml(work.title)}</dc:title>`,
    '    <dc:language>zh-CN</dc:language>',
    `    <meta property="dcterms:modified">${modified}</meta>`,
    '  </metadata>',
    '  <manifest>',
    `    ${manifest}`,
    '  </manifest>',
    '  <spine>',
    `    ${spine}`,
    '  </spine>',
    '</package>',
    '',
  ].join('\n')
  entries['OEBPS/content.opf'] = strToU8(opf)
  return zipSync(entries, { level: 6 })
}
