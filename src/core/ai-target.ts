import type { PmDoc } from '@shared/types'
import { extractParagraphs, docToText } from './document'

export function proseMirrorContentSize(doc: PmDoc): number {
  return (doc.content ?? []).reduce((size, paragraph) => {
    const textLength = (paragraph.content ?? []).reduce((sum, node) => sum + node.text.length, 0)
    return size + textLength + 2
  }, 0)
}

/** Maps a ProseMirror document position to a UTF-16 offset in docToText(doc). */
export function flatOffsetForDocPosition(doc: PmDoc, position: number): number | null {
  const paragraphs = doc.content ?? []
  if (position === 0) return 0
  let flat = 0
  let docPos = 0
  for (const paragraph of paragraphs) {
    const textLength = (paragraph.content ?? []).reduce((sum, node) => sum + node.text.length, 0)
    const contentStart = docPos + 1
    const contentEnd = contentStart + textLength
    if (position >= contentStart && position <= contentEnd) {
      return flat + (position - contentStart)
    }
    if (position === contentEnd + 1) {
      return flat + textLength
    }
    flat += textLength + 1
    docPos += textLength + 2
  }
  if (paragraphs.length > 0 && position === docPos) return Math.max(0, flat - 1)
  return null
}

/** Same visible text as TipTap `doc.textBetween(from,to,'\n')` for paragraph docs. */
export function docTextBetween(doc: PmDoc, from: number, to: number): string {
  if (from > to || from < 0 || to > proseMirrorContentSize(doc)) return ''
  if (from === to) return ''
  const start = flatOffsetForDocPosition(doc, from)
  const end = flatOffsetForDocPosition(doc, to)
  if (start === null || end === null || end < start) {
    const text = docToText(doc)
    return text.slice(Math.max(0, start ?? 0), Math.min(text.length, end ?? (start ?? 0)))
  }
  return docToText(doc).slice(start, end)
}

export function extractParagraphsForDoc(doc: PmDoc): string[] {
  return extractParagraphs(doc)
}

export interface CursorWindow {
  before: string
  after: string
  truncated: boolean
}

/**
 * Takes at most `budgetChars` code points around a flat anchor, preferring an
 * equal number before and after. The required selection is not included in
 * this raw window; callers add it separately.
 */
export function buildCursorWindow(text: string, anchorFrom: number, anchorTo: number, budgetChars: number): CursorWindow {
  if (budgetChars <= 0) return { before: '', after: '', truncated: anchorFrom > 0 || anchorTo < text.length }
  const chars = Array.from(text)
  // Convert UTF-16 offsets to code-point offsets.
  const cpFrom = Array.from(text.slice(0, anchorFrom)).length
  const cpTo = Array.from(text.slice(0, anchorTo)).length
  const left = Math.min(Math.floor(budgetChars / 2), cpFrom)
  const right = Math.min(budgetChars - left, chars.length - cpTo)
  const extraLeft = Math.min(budgetChars - left - right, cpFrom - left)
  const start = cpFrom - left - extraLeft
  const end = cpTo + right
  const before = chars.slice(start, cpFrom).join('')
  const after = chars.slice(cpTo, end).join('')
  return { before, after, truncated: start > 0 || end < chars.length }
}
