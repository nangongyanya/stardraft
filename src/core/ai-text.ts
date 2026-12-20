export function normalizeAiOutput(raw: string): string {
  return raw.replace(/\r\n?/gu, '\n')
}

export interface AiDiffSegment {
  kind: 'equal' | 'added' | 'removed'
  text: string
}

export interface AiTextDiff {
  original: AiDiffSegment[]
  revised: AiDiffSegment[]
}

function commonPrefixLength(a: string, b: string): number {
  const max = Math.min(a.length, b.length)
  let index = 0
  while (index < max && a.charCodeAt(index) === b.charCodeAt(index)) index += 1
  if (index > 0 && /[\uD800-\uDBFF]/u.test(a[index - 1] ?? '') && /[\uDC00-\uDFFF]/u.test(a[index] ?? '')) index -= 1
  return index
}

function commonSuffixLength(a: string, b: string, prefix: number): number {
  const max = Math.min(a.length - prefix, b.length - prefix)
  let count = 0
  while (
    count < max &&
    a.charCodeAt(a.length - 1 - count) === b.charCodeAt(b.length - 1 - count)
  ) {
    count += 1
  }
  if (
    count > 0 &&
    /[\uDC00-\uDFFF]/u.test(a[a.length - count] ?? '') &&
    /[\uD800-\uDBFF]/u.test(a[a.length - count - 1] ?? '')
  ) {
    count -= 1
  }
  return count
}

/**
 * Bounded plain-text difference for the two-pane preview. It keeps complete
 * equal prefix/suffix and marks the changed middle removed/added. It never
 * renders HTML and never changes the input strings.
 */
export function diffAiText(before: string, after: string): AiTextDiff {
  if (before === after) {
    return {
      original: before.length === 0 ? [] : [{ kind: 'equal', text: before }],
      revised: after.length === 0 ? [] : [{ kind: 'equal', text: after }],
    }
  }
  const prefixLength = commonPrefixLength(before, after)
  const suffixLength = commonSuffixLength(before, after, prefixLength)
  const beforeMiddle = before.slice(prefixLength, before.length - suffixLength)
  const afterMiddle = after.slice(prefixLength, after.length - suffixLength)
  const prefix = before.slice(0, prefixLength)
  const suffix = suffixLength > 0 ? before.slice(before.length - suffixLength) : ''
  const original: AiDiffSegment[] = []
  const revised: AiDiffSegment[] = []
  if (prefix.length > 0) {
    original.push({ kind: 'equal', text: prefix })
    revised.push({ kind: 'equal', text: prefix })
  }
  if (beforeMiddle.length > 0) original.push({ kind: 'removed', text: beforeMiddle })
  if (afterMiddle.length > 0) revised.push({ kind: 'added', text: afterMiddle })
  if (suffix.length > 0) {
    original.push({ kind: 'equal', text: suffix })
    revised.push({ kind: 'equal', text: suffix })
  }
  return { original, revised }
}
