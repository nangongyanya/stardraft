import { Document, HeadingLevel, Packer, Paragraph, TextRun } from 'docx'
import type { PmText } from '@shared/types'
import { formattedChapterTitle, type ExportChapter, type ExportOptions, type ExportWorkInfo } from './export-common'

const BODY_FONT = '宋体'
const HEADING_FONT = '微软雅黑'
const A4_WIDTH = 11906
const A4_HEIGHT = 16838
const CM_2_5 = 1417

function textRuns(nodes: PmText[] | undefined): TextRun[] {
  if (nodes === undefined) return []
  return nodes.map(
    (node) =>
      new TextRun({
        text: node.text,
        bold: node.marks?.some((mark) => mark.type === 'bold') ?? false,
        italics: node.marks?.some((mark) => mark.type === 'italic') ?? false,
      }),
  )
}

function heading(text: string, level: (typeof HeadingLevel)[keyof typeof HeadingLevel]): Paragraph {
  return new Paragraph({
    heading: level,
    children: [new TextRun({ text, font: HEADING_FONT })],
  })
}

export async function buildDocxExport(
  chapters: ExportChapter[],
  options: ExportOptions,
  work: ExportWorkInfo,
): Promise<Uint8Array> {
  const children: Paragraph[] = []
  if (options.includeWorkInfo) {
    children.push(heading(work.title, HeadingLevel.TITLE))
    if (work.genre !== null && work.genre.trim().length > 0) {
      children.push(new Paragraph({ children: [new TextRun({ text: `类型：${work.genre}`, font: BODY_FONT })] }))
    }
    const synopsis = work.synopsis.trim()
    if (synopsis.length > 0) {
      for (const line of synopsis.split(/\r?\n/)) {
        if (line.trim().length > 0) {
          children.push(new Paragraph({ children: [new TextRun({ text: line, font: BODY_FONT })] }))
        }
      }
    }
  }

  let currentVolumeId: string | null = null
  let ordinal = 0
  for (const chapter of chapters) {
    if (options.includeVolumeTitles && chapter.volumeId !== currentVolumeId) {
      children.push(heading(chapter.volumeTitle, HeadingLevel.HEADING_1))
    }
    currentVolumeId = chapter.volumeId
    ordinal += 1
    children.push(
      heading(
        formattedChapterTitle(chapter.title, ordinal, options.titleFormat),
        HeadingLevel.HEADING_2,
      ),
    )
    for (const paragraph of chapter.content.content ?? []) {
      const runs = textRuns(paragraph.content)
      if (runs.length === 0) continue
      children.push(
        new Paragraph({
          children: runs,
          indent: { firstLine: 480 },
        }),
      )
    }
  }

  const document = new Document({
    title: work.title,
    description: work.synopsis,
    creator: 'Stardraft',
    styles: {
      default: {
        document: {
          run: { font: BODY_FONT, size: 24 },
        },
      },
    },
    sections: [
      {
        properties: {
          page: {
            size: { width: A4_WIDTH, height: A4_HEIGHT },
            margin: { top: CM_2_5, right: CM_2_5, bottom: CM_2_5, left: CM_2_5 },
          },
        },
        children,
      },
    ],
  })
  return Packer.toBuffer(document)
}
