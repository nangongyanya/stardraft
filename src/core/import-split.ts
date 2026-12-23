import { countText } from './word-count'

export type HeadingPattern = 'di-nzhang' | 'chapter-n' | 'markdown-h2' | 'bracket' | 'custom'

export interface SplitRules {
  heading: { pattern: HeadingPattern; custom: string } | null
  separator: { tokens: string[] } | null
}

export type CandidateFlag = 'no_title' | 'title_too_long' | 'duplicate' | 'exists'

export interface SplitCandidate {
  index: number
  title: string
  text: string
  wordCount: number
  flags: CandidateFlag[]
}

export interface SplitIgnored {
  line: number
  text: string
}

export interface SplitResult {
  candidates: SplitCandidate[]
  ignored: SplitIgnored[]
}

export const SPLIT_MAX_PATTERN_LENGTH = 200
export const SPLIT_MAX_LINES = 200_000
export const SPLIT_MAX_TITLE_LENGTH = 120

export const BUILTIN_HEADING_PATTERNS = ['di-nzhang', 'chapter-n', 'markdown-h2', 'bracket'] as const

export type ImportSplitErrorCode = 'regex_invalid' | 'pattern_too_long' | 'too_many_lines'

export class ImportSplitError extends Error {
  readonly code: ImportSplitErrorCode

  constructor(code: ImportSplitErrorCode, message: string) {
    super(message)
    this.name = 'ImportSplitError'
    this.code = code
  }
}

const BUILTIN_REGEX: Record<(typeof BUILTIN_HEADING_PATTERNS)[number], RegExp> = {
  'di-nzhang': /^\s*第\s*[0-9零一二三四五六七八九十百千两]+\s*[章回节卷](?:\s|$|[^\s]).*$/u,
  'chapter-n': /^\s*chapter\s+\d+\b.*$/iu,
  'markdown-h2': /^\s*#{1,3}\s+\S.*$/u,
  bracket: /^\s*【[^】]{1,80}】\s*$/u,
}

function buildHeadingMatcher(heading: SplitRules['heading']): ((line: string) => boolean) | null {
  if (heading === null) return null
  if (heading.pattern === 'custom') {
    const source = heading.custom.trim()
    if (source.length === 0) return null
    if (source.length > SPLIT_MAX_PATTERN_LENGTH) {
      throw new ImportSplitError(
        'pattern_too_long',
        `正则过长：最多 ${SPLIT_MAX_PATTERN_LENGTH} 个字符。`,
      )
    }
    let regex: RegExp
    try {
      regex = new RegExp(source, 'u')
    } catch {
      throw new ImportSplitError('regex_invalid', '正则无效，请检查括号与转义。')
    }
    return (line: string) => {
      regex.lastIndex = 0
      return regex.test(line)
    }
  }
  const regex = BUILTIN_REGEX[heading.pattern]
  return (line: string) => {
    regex.lastIndex = 0
    return regex.test(line)
  }
}

/** Cleans a heading line into a chapter title (design §3.3). */
export function cleanImportedTitle(line: string): string {
  let title = line.trim()
  title = title.replace(/^#{1,6}\s*/, '')
  title = title.replace(/^\*\*(.*)\*\*$/u, '$1')
  title = title.replace(/^【(.*)】$/u, '$1')
  title = title.replace(/^\[(.*)\]$/u, '$1')
  title = title.replace(/^（(.*)）$/u, '$1')
  title = title.replace(/^\((.*)\)$/u, '$1')
  title = title.replace(/\s+/gu, ' ').trim()
  const characters = Array.from(title)
  if (characters.length > SPLIT_MAX_TITLE_LENGTH) {
    title = characters.slice(0, SPLIT_MAX_TITLE_LENGTH).join('')
  }
  return title
}

interface RawCandidate {
  title: string
  lines: string[]
}

function normalizeText(text: string): string {
  return text.replace(/^\ufeff/u, '').replace(/\r\n?/g, '\n')
}

function bodyText(lines: string[]): string {
  const trimmed = [...lines]
  while (trimmed.length > 0 && trimmed[0] !== undefined && trimmed[0].trim().length === 0) {
    trimmed.shift()
  }
  while (trimmed.length > 0 && trimmed[trimmed.length - 1] !== undefined) {
    const last = trimmed[trimmed.length - 1]
    if (last === undefined || last.trim().length > 0) break
    trimmed.pop()
  }
  return trimmed.join('\n')
}

function splitByHeading(
  lines: string[],
  matches: (line: string) => boolean,
): { segments: RawCandidate[]; ignored: SplitIgnored[] } {
  const segments: RawCandidate[] = []
  const ignored: SplitIgnored[] = []
  let current: RawCandidate | null = null
  let preamble: string[] | null = null
  let preambleLine = 0

  for (const [offset, line] of lines.entries()) {
    const lineNumber = offset + 1
    if (matches(line)) {
      if (current !== null) segments.push(current)
      current = { title: cleanImportedTitle(line), lines: [] }
      continue
    }
    if (current === null) {
      if (line.trim().length > 0) {
        if (preamble === null) {
          preamble = []
          preambleLine = lineNumber
        }
        preamble.push(line)
      }
      continue
    }
    current.lines.push(line)
  }
  if (current !== null) segments.push(current)
  if (preamble !== null) {
    ignored.push({ line: preambleLine, text: preamble.join('\n') })
  }
  return { segments, ignored }
}

const CN_ORDINALS = ['', '二', '三', '四', '五', '六', '七', '八', '九', '十']

function ordinalSuffix(position: number): string {
  if (position <= 10) return `（${CN_ORDINALS[position - 1] ?? String(position)}）`
  return `（${position}）`
}

function splitBySeparator(
  segment: RawCandidate,
  tokens: ReadonlySet<string>,
): { pieces: RawCandidate[]; dropped: SplitIgnored[] } {
  const groups: string[][] = [[]]
  for (const line of segment.lines) {
    if (tokens.has(line.trim())) {
      groups.push([])
      continue
    }
    groups[groups.length - 1]?.push(line)
  }
  const pieces: RawCandidate[] = []
  const dropped: SplitIgnored[] = []
  for (const [offset, group] of groups.entries()) {
    const text = bodyText(group)
    if (text.length === 0) {
      dropped.push({ line: 0, text: group.join('\n') })
      continue
    }
    const title =
      offset === 0
        ? segment.title
        : segment.title.length > 0
          ? `${segment.title}${ordinalSuffix(offset + 1)}`
          : ''
    pieces.push({ title, lines: group })
  }
  return { pieces, dropped }
}

function withFlags(
  candidates: Array<{ title: string; text: string }>,
  existingTitles: ReadonlySet<string>,
): SplitCandidate[] {
  const seen = new Set<string>()
  return candidates.map((candidate, offset) => {
    const flags: CandidateFlag[] = []
    const title = candidate.title.trim()
    if (title.length === 0) {
      flags.push('no_title')
    } else {
      if (Array.from(title).length >= SPLIT_MAX_TITLE_LENGTH) flags.push('title_too_long')
      const key = title.normalize('NFC')
      if (seen.has(key)) flags.push('duplicate')
      seen.add(key)
      if (existingTitles.has(key)) flags.push('exists')
    }
    return {
      index: offset + 1,
      title,
      text: candidate.text,
      wordCount: countText(candidate.text),
      flags,
    }
  })
}

const EMPTY_TITLES: ReadonlySet<string> = new Set<string>()

/**
 * Splits one decoded text file into chapter candidates (tech §3).
 * Pure function: no IO, no Node API, safe to unit test directly.
 */
export function splitImportText(
  text: string,
  rules: SplitRules,
  existingTitles: ReadonlySet<string> = EMPTY_TITLES,
): SplitResult {
  const lines = normalizeText(text).split('\n')
  if (lines.length > SPLIT_MAX_LINES) {
    throw new ImportSplitError(
      'too_many_lines',
      `文件超过 ${SPLIT_MAX_LINES.toLocaleString('en-US')} 行，请先拆分后再导入。`,
    )
  }

  const matches = buildHeadingMatcher(rules.heading)
  const tokens = new Set(
    (rules.separator?.tokens ?? []).map((token) => token.trim()).filter((token) => token.length > 0),
  )

  if (matches === null && tokens.size === 0) {
    const wholeText = bodyText(lines)
    return {
      candidates: withFlags([{ title: '', text: wholeText }], existingTitles),
      ignored: [],
    }
  }

  let segments: RawCandidate[]
  let ignored: SplitIgnored[]
  if (matches !== null) {
    const headingResult = splitByHeading(lines, matches)
    segments = headingResult.segments
    ignored = headingResult.ignored
  } else {
    segments = [{ title: '', lines }]
    ignored = []
  }

  if (tokens.size > 0) {
    const expanded: RawCandidate[] = []
    for (const segment of segments) {
      const result = splitBySeparator(segment, tokens)
      for (const dropped of result.dropped) ignored.push(dropped)
      if (result.pieces.length === 0) continue
      for (const piece of result.pieces) expanded.push(piece)
    }
    segments = expanded
  }

  return {
    candidates: withFlags(
      segments.map((segment) => ({ title: segment.title, text: bodyText(segment.lines) })),
      existingTitles,
    ),
    ignored,
  }
}

/** Splits one candidate body at a paragraph boundary (preview 「在此处拆分」). */
export function splitParagraphs(text: string): string[] {
  const paragraphs: string[] = []
  let current: string[] = []
  for (const line of normalizeText(text).split('\n')) {
    if (line.trim().length === 0) {
      if (current.length > 0) {
        paragraphs.push(current.join('\n'))
        current = []
      }
      continue
    }
    current.push(line)
  }
  if (current.length > 0) paragraphs.push(current.join('\n'))
  return paragraphs
}

/** Splits a candidate into two at the given paragraph index (1-based boundary). */
export function splitCandidateAtParagraph(
  candidate: { title: string; text: string },
  paragraphIndex: number,
): { first: { title: string; text: string }; second: { title: string; text: string } } | null {
  const paragraphs = splitParagraphs(candidate.text)
  if (paragraphIndex <= 0 || paragraphIndex >= paragraphs.length) return null
  return {
    first: { title: `${candidate.title || '本章'}（上）`, text: paragraphs.slice(0, paragraphIndex).join('\n\n') },
    second: { title: `${candidate.title || '本章'}（下）`, text: paragraphs.slice(paragraphIndex).join('\n\n') },
  }
}
