import type { PmDoc } from '@shared/types'

export interface TextMatch {
  offset: number
  length: number
}

export interface SearchSnippet {
  before: string
  match: string
  after: string
}

export interface ProseMirrorSelection {
  from: number
  to: number
}

export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export function isFtsEligible(query: string): boolean {
  return Array.from(query).length >= 3 && /^[\p{L}\p{N}]+$/u.test(query)
}

/** All non-overlapping literal matches, case-insensitive with Unicode handling. */
export function findTextMatches(text: string, query: string): TextMatch[] {
  if (query.length === 0) return []
  const expression = new RegExp(escapeRegExp(query), 'giu')
  const matches: TextMatch[] = []
  let match: RegExpExecArray | null
  while ((match = expression.exec(text)) !== null) {
    if (match[0].length === 0) {
      expression.lastIndex += 1
      continue
    }
    matches.push({ offset: match.index, length: match[0].length })
  }
  return matches
}

export function makeSearchSnippet(
  text: string,
  offset: number,
  length: number,
  context = 24,
): SearchSnippet {
  const beforeStart = Math.max(0, offset - context)
  const afterStart = Math.min(text.length, offset + length)
  return {
    before: text.slice(beforeStart, offset).replace(/\s+/g, ' '),
    match: text.slice(offset, afterStart).replace(/\s+/g, ' '),
    after: text.slice(afterStart, Math.min(text.length, afterStart + context)).replace(/\s+/g, ' '),
  }
}

/**
 * Maps an offset in docToText(doc) (paragraphs joined by '\n') to a
 * ProseMirror selection range. A match crossing a paragraph boundary is not
 * representable as one text selection and returns null.
 */
export function proseMirrorRangeForTextOffset(
  doc: PmDoc,
  offset: number,
  length: number,
): ProseMirrorSelection | null {
  let flatStart = 0
  let docPos = 0
  for (const paragraph of doc.content ?? []) {
    const textLength = (paragraph.content ?? []).reduce((sum, node) => sum + node.text.length, 0)
    if (offset >= flatStart && offset + length <= flatStart + textLength) {
      const from = docPos + 1 + (offset - flatStart)
      return { from, to: from + length }
    }
    flatStart += textLength + 1
    docPos += textLength + 2
  }
  return null
}
