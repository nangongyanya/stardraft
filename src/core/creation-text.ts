import type { PmDoc } from '@shared/types'
import type { CreationSelection } from '@shared/creation'

export function normalizeCreationText(value: string): string {
  return value.replace(/\r\n?/gu, '\n').trim()
}

export function countCreationChars(value: string): number {
  return Array.from(value).length
}

export function plainTextToPmDoc(value: string): PmDoc {
  const lines = normalizeCreationText(value).split('\n')
  return {
    type: 'doc',
    content: lines.map((line) => ({
      type: 'paragraph',
      ...(line.length > 0 ? { content: [{ type: 'text', text: line }] } : {}),
    })),
  }
}

export function applySelectionRevision(text: string, selection: CreationSelection, replacement: string): string {
  const { start, end } = selection
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end > text.length || start >= end) {
    throw new Error('修订选区无效；请重新选择当前候选中的文本。')
  }
  const normalized = normalizeCreationText(replacement)
  if (normalized.length === 0) throw new Error('模型没有返回可用的修订文本。')
  const next = normalizeCreationText(`${text.slice(0, start)}${normalized}${text.slice(end)}`)
  if (next.length === 0 || next.length > 200000 || countCreationChars(next) > 50000) {
    throw new Error('修订后的候选为空或超过长度上限。')
  }
  return next
}

export function normalizeQuoteForMatch(value: string): string {
  return value.replace(/\r\n?/gu, '\n').trim()
}
