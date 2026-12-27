import type { PmDoc, PmParagraph, PmText } from '@shared/types'
import { formattedChapterTitle, type ExportChapter, type ExportOptions, type ExportWorkInfo } from './export-common'

function escapeMarkdown(text: string): string {
  let escaped = text.replace(/\\/g, '\\\\').replace(/([*_`[\]<>#])/g, '\\$1')
  if (/^\s*(?:[-+]|\d+\.)\s/.test(escaped)) escaped = `\\${escaped}`
  return escaped
}

function renderInline(nodes: PmText[] | undefined): string {
  if (nodes === undefined) return ''
  return nodes
    .map((node) => {
      const text = escapeMarkdown(node.text)
      const bold = node.marks?.some((mark) => mark.type === 'bold') ?? false
      const italic = node.marks?.some((mark) => mark.type === 'italic') ?? false
      if (bold && italic) return `***${text}***`
      if (bold) return `**${text}**`
      if (italic) return `*${text}*`
      return text
    })
    .join('')
}

function renderParagraph(paragraph: PmParagraph): string {
  return renderInline(paragraph.content)
}

/** 把一个章节正文文档渲染成 Markdown 正文（不含标题），供可读包与单章导出复用。 */
export function renderDocMarkdown(content: PmDoc): string {
  const blocks: string[] = []
  for (const paragraph of content.content ?? []) {
    const line = renderParagraph(paragraph)
    if (line.length > 0) blocks.push(line)
  }
  return blocks.join('\n\n')
}

export function buildMarkdownExport(
  chapters: ExportChapter[],
  options: ExportOptions,
  work: ExportWorkInfo,
): string {
  const blocks: string[] = []
  if (options.includeWorkInfo) {
    blocks.push(`# ${escapeMarkdown(work.title)}`)
    if (work.genre !== null && work.genre.trim().length > 0) {
      blocks.push(`类型：${escapeMarkdown(work.genre)}`)
    }
    const synopsis = work.synopsis.trim()
    if (synopsis.length > 0) {
      for (const paragraph of synopsis.split(/\r?\n/)) {
        if (paragraph.trim().length > 0) blocks.push(escapeMarkdown(paragraph))
      }
    }
  }

  let currentVolumeId: string | null = null
  let ordinal = 0
  for (const chapter of chapters) {
    if (options.includeVolumeTitles && chapter.volumeId !== currentVolumeId) {
      blocks.push(`## ${escapeMarkdown(chapter.volumeTitle)}`)
    }
    currentVolumeId = chapter.volumeId
    ordinal += 1
    blocks.push(`### ${escapeMarkdown(formattedChapterTitle(chapter.title, ordinal, options.titleFormat))}`)
    const body = renderDocMarkdown(chapter.content)
    if (body.length > 0) blocks.push(body)
  }

  return blocks.length === 0 ? '' : `${blocks.join('\n\n')}\n`
}
