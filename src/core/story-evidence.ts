export function normalizeStoryText(value: string): string {
  return value.replace(/\r\n?/g, '\n').normalize('NFC')
}

export function findStoryQuote(text: string, quote: string): { start: number; end: number } | null {
  const normalizedText = normalizeStoryText(text)
  const normalizedQuote = normalizeStoryText(quote).trim()
  if (normalizedQuote.length === 0) return null
  const start = normalizedText.indexOf(normalizedQuote)
  if (start < 0) return null
  return { start, end: start + normalizedQuote.length }
}

export function plainTextFromPm(doc: unknown): string {
  if (typeof doc !== 'object' || doc === null) return ''
  const node = doc as { type?: string; text?: string; content?: unknown[] }
  if (node.type === 'text' && typeof node.text === 'string') return node.text
  if (!Array.isArray(node.content)) return ''
  const parts = node.content.map(plainTextFromPm).filter((value) => value.length > 0)
  const text = node.type === 'doc' ? parts.join('\n') : parts.join('')
  return text.replace(/\n{3,}/g, '\n\n').trim()
}
