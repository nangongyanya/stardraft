/**
 * 批量替换的纯函数层：文本替换、正文文档替换、正则校验。
 *
 * 无 I/O、无副作用，全部由 `tests/unit/batch-replace.test.ts` 直接覆盖。
 * 替换串按字面量处理（`$&`、`$1` 不会被当成反向引用），避免作者输入被意外展开。
 */

import type { PmDoc, PmParagraph, PmText } from '@shared/types'

export interface ReplaceOptions {
  caseSensitive: boolean
  regex: boolean
}

export interface TextReplaceResult {
  text: string
  hits: number
}

export interface DocReplaceResult {
  doc: PmDoc
  hits: number
  skippedCrossParagraph: number
}

/** Returns a user-facing message when the query cannot be used, else null. */
export function queryValidationError(query: string, options: ReplaceOptions): string | null {
  if (query.length === 0) return '查找内容不能为空。'
  if (!options.regex) return null
  try {
    new RegExp(query, options.caseSensitive ? 'g' : 'gi')
    return null
  } catch {
    return '正则表达式无效，请检查语法。'
  }
}

function compilePattern(query: string, options: ReplaceOptions): RegExp {
  const error = queryValidationError(query, options)
  if (error !== null) throw new Error(error)
  const flags = options.caseSensitive ? 'g' : 'gi'
  const source = options.regex ? query : query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(source, flags)
}

/** Returns a counter for `input`; reuses one compiled pattern. */
export function buildMatcher(query: string, options: ReplaceOptions): (input: string) => number {
  const pattern = compilePattern(query, options)
  return (input: string): number => {
    if (input.length === 0) return 0
    pattern.lastIndex = 0
    let count = 0
    while (pattern.exec(input) !== null) {
      count += 1
      if (pattern.lastIndex === 0) break
    }
    return count
  }
}

export function replaceInText(
  text: string,
  query: string,
  replacement: string,
  options: ReplaceOptions,
): TextReplaceResult {
  if (text.length === 0) return { text, hits: 0 }
  const pattern = compilePattern(query, options)
  let hits = 0
  const next = text.replace(pattern, () => {
    hits += 1
    return replacement
  })
  return { text: hits === 0 ? text : next, hits }
}

function paragraphText(paragraph: PmParagraph): string {
  return (paragraph.content ?? []).map((node) => node.text).join('')
}

function marksAt(paragraph: PmParagraph, offset: number): PmText['marks'] {
  const nodes = paragraph.content ?? []
  let cursor = 0
  for (const node of nodes) {
    const end = cursor + node.text.length
    if (offset < end) return node.marks
    cursor = end
  }
  return nodes.at(-1)?.marks
}

/** Case/format-insensitive comparison used only for boundary detection. */
function normalizeForBoundary(text: string): string {
  return text.normalize('NFC').toLowerCase()
}

function countCrossParagraphHits(
  texts: string[],
  query: string,
  options: ReplaceOptions,
): number {
  if (options.regex || query.length < 2) return 0
  const needle = normalizeForBoundary(query)
  let skipped = 0
  for (let index = 0; index < texts.length - 1; index += 1) {
    const left = normalizeForBoundary(texts[index] ?? '')
    const right = normalizeForBoundary(texts[index + 1] ?? '')
    if (left === '' || right === '') continue
    for (let split = 1; split < needle.length; split += 1) {
      const head = needle.slice(0, split)
      const tail = needle.slice(split)
      if (left.endsWith(head) && right.startsWith(tail)) {
        skipped += 1
        break
      }
    }
  }
  return skipped
}

/**
 * 段落粒度替换：段落内所有 text 节点拼成一行定位，命中后把整段重写为
 * 单个文本节点，并保留命中起点所在节点的 marks；跨段落命中只计数不改内容。
 */
export function replaceInDoc(
  doc: PmDoc,
  query: string,
  replacement: string,
  options: ReplaceOptions,
): DocReplaceResult {
  const pattern = compilePattern(query, options)
  const paragraphs = doc.content ?? []
  const texts = paragraphs.map((paragraph) => paragraphText(paragraph))
  let hits = 0

  const nextParagraphs: PmParagraph[] = paragraphs.map((paragraph, index) => {
    const source = texts[index] ?? ''
    if (source.length === 0) return paragraph
    let firstHitAt = -1
    let paragraphHits = 0
    pattern.lastIndex = 0
    let match = pattern.exec(source)
    while (match !== null) {
      if (firstHitAt === -1) firstHitAt = match.index
      paragraphHits += 1
      if (match[0].length === 0) {
        pattern.lastIndex += 1
        if (pattern.lastIndex > source.length) break
      }
      match = pattern.exec(source)
    }
    if (paragraphHits === 0) return paragraph

    hits += paragraphHits
    const marks = marksAt(paragraph, firstHitAt)
    pattern.lastIndex = 0
    const rewritten = source.replace(pattern, () => replacement)
    const content: PmText[] = [marks === undefined ? { type: 'text', text: rewritten } : { type: 'text', text: rewritten, marks }]
    return { ...paragraph, content }
  })

  const skippedCrossParagraph = countCrossParagraphHits(texts, query, options)
  if (hits === 0) return { doc, hits: 0, skippedCrossParagraph }
  return { doc: { ...doc, content: nextParagraphs }, hits, skippedCrossParagraph }
}
