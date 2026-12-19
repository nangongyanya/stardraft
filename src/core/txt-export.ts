import type { PmDoc, TitleFormat } from '@shared/types'
import { extractParagraphs } from './document'
import { formattedChapterTitle, type ExportWorkInfo } from './export-common'

export interface TxtExportChapter {
  id: string
  title: string
  volumeId: string
  volumeTitle: string
  content: PmDoc
}

export interface TxtExportOptions {
  includeVolumeTitles: boolean
  titleFormat: TitleFormat
}

/**
 * Build the complete TXT payload. The caller provides chapters already in
 * volume order then chapter order. Chapters are numbered 1..N across volume
 * boundaries when titleFormat is "numbered".
 */
export function buildTxtExport(chapters: TxtExportChapter[], options: TxtExportOptions): string {
  const blocks: string[] = []
  let currentVolumeId: string | null = null
  let chapterNumber = 0

  for (const chapter of chapters) {
    if (options.includeVolumeTitles && chapter.volumeId !== currentVolumeId) {
      blocks.push(chapter.volumeTitle)
    }
    currentVolumeId = chapter.volumeId

    chapterNumber += 1
    const title =
      options.titleFormat === 'numbered'
        ? `第${chapterNumber}章 ${chapter.title}`
        : chapter.title
    blocks.push(title)

    for (const paragraph of extractParagraphs(chapter.content)) {
      if (paragraph.length > 0) blocks.push(paragraph)
    }
  }

  return blocks.length === 0 ? '' : `${blocks.join('\n\n')}\n`
}

/** TXT export with the optional book-information block; disabled output matches v0.1. */
export function buildTxtExportWithInfo(
  chapters: TxtExportChapter[],
  options: TxtExportOptions,
  work: ExportWorkInfo,
  includeWorkInfo: boolean,
): string {
  const body = buildTxtExport(chapters, options)
  if (!includeWorkInfo) return body
  const header = [work.title]
  if (work.genre !== null && work.genre.trim().length > 0) header.push(`类型：${work.genre}`)
  const synopsis = work.synopsis.trim()
  if (synopsis.length > 0) header.push(`简介：${synopsis}`)
  return body.length === 0 ? `${header.join('\n\n')}\n` : `${header.join('\n\n')}\n\n${body}`
}

// Re-exporting keeps the shared title helper local to the core export modules.
export { formattedChapterTitle }
