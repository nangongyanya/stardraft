export type LexiconTermSource = 'builtin' | 'custom'

export interface LexiconTerm {
  term: string
  source?: LexiconTermSource
}

export interface SensitiveMatch {
  offset: number
  length: number
  term: string
  source?: LexiconTermSource
}

export type PunctuationRule = 'duplicate-punctuation' | 'halfwidth-punctuation'

export interface PunctuationFinding {
  offset: number
  length: number
  rule: PunctuationRule
}

export interface LexiconMatcher {
  transitions: Array<Map<string, number>>
  failure: number[]
  outputs: Array<Array<{ length: number; term: string; source?: LexiconTermSource }>>
}

export function normalizeTermKey(term: string): string {
  return term.trim().toLowerCase()
}

/** Deterministic Aho-Corasick matcher, case-folded with Unicode lowercase. */
export function buildLexiconMatcher(terms: readonly LexiconTerm[]): LexiconMatcher {
  const byKey = new Map<string, { length: number; term: string; source?: LexiconTermSource }>()
  for (const item of terms) {
    const key = normalizeTermKey(item.term)
    if (key.length === 0) continue
    const previous = byKey.get(key)
    if (previous === undefined || item.source === 'custom') {
      byKey.set(key, {
        length: key.length,
        term: item.term.trim(),
        ...(item.source === undefined ? {} : { source: item.source }),
      })
    }
  }
  const transitions: Array<Map<string, number>> = [new Map()]
  const failure: number[] = [0]
  const outputs: Array<Array<{ length: number; term: string; source?: LexiconTermSource }>> = [[]]

  for (const [key, value] of byKey) {
    let state = 0
    for (let index = 0; index < key.length; index += 1) {
      const char = key[index]
      if (char === undefined) continue
      let next = transitions[state]?.get(char)
      if (next === undefined) {
        next = transitions.length
        transitions[state]?.set(char, next)
        transitions.push(new Map())
        failure.push(0)
        outputs.push([])
      }
      state = next
    }
    outputs[state]?.push(value)
  }

  const queue: number[] = []
  for (const next of transitions[0]?.values() ?? []) {
    failure[next] = 0
    queue.push(next)
  }
  for (let head = 0; head < queue.length; head += 1) {
    const state = queue[head]
    if (state === undefined) continue
    for (const [char, next] of transitions[state] ?? []) {
      queue.push(next)
      let fail = failure[state] ?? 0
      while (fail !== 0 && !transitions[fail]?.has(char)) fail = failure[fail] ?? 0
      const candidate = transitions[fail]?.get(char)
      failure[next] = candidate !== undefined && candidate !== next ? candidate : 0
      const inherited = outputs[failure[next] ?? 0]
      if (inherited !== undefined && inherited.length > 0) outputs[next]?.push(...inherited)
    }
  }
  return { transitions, failure, outputs }
}

export function scanSensitive(text: string, matcher: LexiconMatcher): SensitiveMatch[] {
  const folded = text.toLowerCase()
  const matches: SensitiveMatch[] = []
  let state = 0
  for (let index = 0; index < folded.length; index += 1) {
    const char = folded[index]
    if (char === undefined) continue
    while (state !== 0 && !matcher.transitions[state]?.has(char)) state = matcher.failure[state] ?? 0
    state = matcher.transitions[state]?.get(char) ?? 0
    for (const output of matcher.outputs[state] ?? []) {
      if (output.length > 0) {
        matches.push({
          offset: index - output.length + 1,
          length: output.length,
          term: output.term,
          ...(output.source === undefined ? {} : { source: output.source }),
        })
      }
    }
  }
  return matches.sort((left, right) => left.offset - right.offset || right.length - left.length)
}

const HAN = /\p{Script=Han}/u

export function scanPunctuation(text: string): PunctuationFinding[] {
  const findings: PunctuationFinding[] = []
  const duplicate = /([。，、；：])\1+/gu
  let match: RegExpExecArray | null
  while ((match = duplicate.exec(text)) !== null) {
    findings.push({ offset: match.index, length: match[0].length, rule: 'duplicate-punctuation' })
  }
  const halfwidth = /[,.;:?!]+/gu
  while ((match = halfwidth.exec(text)) !== null) {
    const start = match.index
    const end = start + match[0].length
    const before = start > 0 ? text[start - 1] : undefined
    const after = end < text.length ? text[end] : undefined
    if ((before !== undefined && HAN.test(before)) || (after !== undefined && HAN.test(after))) {
      findings.push({ offset: start, length: match[0].length, rule: 'halfwidth-punctuation' })
    }
  }
  return findings.sort((left, right) => left.offset - right.offset)
}
