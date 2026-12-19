import { describe, expect, it } from 'vitest'
import type { PmDoc } from '@shared/types'
import { diffSnapshotContent } from '../../src/core/snapshot-diff'

function doc(...paragraphs: string[]): PmDoc {
  return {
    type: 'doc',
    content: paragraphs.map((text) => ({ type: 'paragraph', content: [{ type: 'text', text }] })),
  }
}

describe('snapshot diff', () => {
  it('returns no blocks for identical content', () => {
    expect(diffSnapshotContent(doc('甲', '乙'), doc('甲', '乙'))).toEqual([])
  })

  it('marks text added after restoring a snapshot', () => {
    expect(diffSnapshotContent(doc('甲'), doc('甲', '乙'))).toEqual([
      { kind: 'unchanged', text: '甲' },
      { kind: 'added', text: '乙' },
    ])
  })

  it('marks text that would disappear after restoring', () => {
    expect(diffSnapshotContent(doc('甲', '乙'), doc('甲'))).toEqual([
      { kind: 'unchanged', text: '甲' },
      { kind: 'removed', text: '乙' },
    ])
  })

  it('merges consecutive blocks of the same kind', () => {
    expect(diffSnapshotContent(doc('甲'), doc('乙', '丙'))).toEqual([
      { kind: 'removed', text: '甲' },
      { kind: 'added', text: '乙\n丙' },
    ])
  })
})
