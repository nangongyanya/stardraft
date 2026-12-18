import type { PmDoc } from '@shared/types'
import { docToText } from './document'

const IGNORED = /[\p{White_Space}\p{Cc}\p{Cf}]/u

/**
 * Base word count per PRD §2.2: every Unicode code point in the plain text
 * except whitespace, control characters and zero-width/format characters.
 */
export function countText(text: string): number {
  let count = 0
  for (const character of text) {
    if (!IGNORED.test(character)) count += 1
  }
  return count
}

export function countDoc(doc: PmDoc): number {
  return countText(docToText(doc))
}
