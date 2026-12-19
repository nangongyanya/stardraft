import type { TitleFormat } from '@shared/types'
import type { TxtExportChapter } from './txt-export'

export type ExportChapter = TxtExportChapter

export interface ExportWorkInfo {
  title: string
  genre: string | null
  synopsis: string
}

export interface ExportOptions {
  includeVolumeTitles: boolean
  titleFormat: TitleFormat
  includeWorkInfo: boolean
}

export function formattedChapterTitle(
  title: string,
  ordinal: number,
  titleFormat: TitleFormat,
): string {
  return titleFormat === 'numbered' ? `第${ordinal}章 ${title}` : title
}
