export interface MaterialTextNode {
  type: 'text'
  text: string
}

export interface MaterialParagraph {
  type: 'paragraph'
  content?: MaterialTextNode[]
}

export function normalizeMaterialTextForInsert(text: string): string {
  return text.replace(/\r\n?/gu, '\n')
}

/** Convert a plain-text snippet into ProseMirror paragraph nodes. */
export function plainTextToParagraphs(text: string): MaterialParagraph[] {
  const lines = normalizeMaterialTextForInsert(text).split('\n')
  return lines.map((line) =>
    line.length === 0
      ? { type: 'paragraph' as const }
      : { type: 'paragraph' as const, content: [{ type: 'text' as const, text: line }] },
  )
}
