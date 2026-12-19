import type { PmDoc } from '@shared/types'
import { extractParagraphs } from './document'

export type SnapshotDiffKind = 'unchanged' | 'added' | 'removed'

export interface SnapshotDiffBlock {
  kind: SnapshotDiffKind
  text: string
}

/**
 * Compares current saved paragraphs with a snapshot. "added" means the text
 * appears after restoring the snapshot, "removed" means it would disappear.
 */
export function diffSnapshotContent(current: PmDoc, snapshot: PmDoc): SnapshotDiffBlock[] {
  const a = extractParagraphs(current).filter((paragraph) => paragraph.length > 0)
  const b = extractParagraphs(snapshot).filter((paragraph) => paragraph.length > 0)
  const suffix: number[][] = Array.from({ length: a.length + 1 }, () =>
    Array.from({ length: b.length + 1 }, () => 0),
  )
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) {
      suffix[i]![j] =
        a[i] === b[j]
          ? (suffix[i + 1]![j + 1] ?? 0) + 1
          : Math.max(suffix[i + 1]![j] ?? 0, suffix[i]![j + 1] ?? 0)
    }
  }

  const raw: SnapshotDiffBlock[] = []
  let i = 0
  let j = 0
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      raw.push({ kind: 'unchanged', text: a[i]! })
      i += 1
      j += 1
    } else if (j < b.length && (i === a.length || (suffix[i]![j + 1] ?? 0) > (suffix[i + 1]![j] ?? 0))) {
      raw.push({ kind: 'added', text: b[j]! })
      j += 1
    } else {
      raw.push({ kind: 'removed', text: a[i]! })
      i += 1
    }
  }

  const merged: SnapshotDiffBlock[] = []
  for (const block of raw) {
    const previous = merged.at(-1)
    if (previous !== undefined && previous.kind === block.kind) {
      previous.text = `${previous.text}\n${block.text}`
    } else {
      merged.push({ ...block })
    }
  }
  return merged.some((block) => block.kind !== 'unchanged') ? merged : []
}
