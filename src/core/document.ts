import type { PmDoc } from '@shared/types'

export const EMPTY_DOC_JSON = '{"type":"doc","content":[{"type":"paragraph"}]}'

export function createEmptyDoc(): PmDoc {
  return { type: 'doc', content: [{ type: 'paragraph' }] }
}

export function extractParagraphs(doc: PmDoc): string[] {
  return (doc.content ?? []).map((paragraph) =>
    (paragraph.content ?? []).map((node) => node.text).join(''),
  )
}

export function docToText(doc: PmDoc): string {
  return extractParagraphs(doc).join('\n')
}
