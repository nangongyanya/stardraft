import { sanitizeWindowsFilename } from './filename'

export type SeqWidth = 4 | 2 | 0

export interface ChapterFileNameOptions {
  seqWidth: SeqWidth
  includeTitle: boolean
}

export const EXPORT_PATH_BUDGET = 240

export function isValidFileNameOptions(options: ChapterFileNameOptions): boolean {
  return options.seqWidth !== 0 || options.includeTitle
}

function fallbackTitle(index: number): string {
  return `第 ${index} 章`
}

/** Base name (no extension) for one chapter file. */
export function chapterExportBaseName(
  index: number,
  title: string,
  options: ChapterFileNameOptions,
): string {
  const rawTitle = title.trim().length > 0 ? title.trim() : fallbackTitle(index)
  const safeTitle = sanitizeWindowsFilename(rawTitle, fallbackTitle(index))
  const parts: string[] = []
  if (options.seqWidth !== 0) parts.push(String(index).padStart(options.seqWidth, '0'))
  if (options.includeTitle) parts.push(safeTitle)
  return parts.length > 0 ? parts.join(' ') : sanitizeWindowsFilename(fallbackTitle(index))
}

function truncateBaseName(baseName: string, extension: string, maxLength: number): string {
  const budget = maxLength - extension.length - 1
  if (budget <= 0) return baseName
  const characters = Array.from(baseName)
  if (characters.length <= budget) return baseName
  return `${characters.slice(0, Math.max(1, budget - 1)).join('')}…`
}

/**
 * File name for one chapter file. `maxBaseLength` lets the caller keep the full
 * path inside the Windows friendly budget (tech §5.3).
 */
export function buildChapterExportFileName(
  index: number,
  title: string,
  extension: string,
  options: ChapterFileNameOptions,
  maxBaseLength = Number.POSITIVE_INFINITY,
): string {
  const ext = extension.replace(/^\./, '')
  const baseName = chapterExportBaseName(index, title, options)
  const bounded = truncateBaseName(baseName, ext, maxBaseLength)
  return `${bounded}.${ext}`
}

/** Returns `名称 (2).ext` style names that do not collide with `taken`. */
export function withUniqueSuffix(
  fileName: string,
  taken: ReadonlySet<string>,
  limit = 9999,
): string | null {
  const dot = fileName.lastIndexOf('.')
  const base = dot > 0 ? fileName.slice(0, dot) : fileName
  const ext = dot > 0 ? fileName.slice(dot) : ''
  if (!taken.has(fileName.toLowerCase())) return fileName
  for (let n = 2; n <= limit; n += 1) {
    const candidate = `${base} (${n})${ext}`
    if (!taken.has(candidate.toLowerCase())) return candidate
  }
  return null
}

/** Maximum base-name length that still keeps `directory + name + ext` under budget. */
export function maxBaseLengthForDirectory(directory: string, extension: string): number {
  const ext = extension.replace(/^\./, '')
  const overhead = Array.from(directory).length + 1 + ext.length + 1
  return Math.max(12, EXPORT_PATH_BUDGET - overhead)
}
