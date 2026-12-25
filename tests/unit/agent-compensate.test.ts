import { describe, expect, it } from 'vitest'
import {
  describeCompensation,
  hasManualCompensation,
  planCompensation,
  type CompensableStep,
} from '../../src/core/agent-compensate'

/**
 * 补偿计划（tech §六）：纯函数，先算「会撤什么」再执行，避免回滚成为黑箱。
 */

function step(
  seq: number,
  tool: string,
  options: {
    status?: CompensableStep['status']
    before?: Record<string, unknown>
    result?: Record<string, unknown>
  } = {},
): CompensableStep {
  return {
    seq,
    tool,
    status: options.status ?? 'succeeded',
    before: options.before ?? {},
    result: options.result ?? {},
  }
}

describe('agent compensation planning', () => {
  it('按执行逆序撤销（先删章、再删卷、最后删作品）', () => {
    const actions = planCompensation([
      step(1, 'work.create', { result: { id: 'w1', workId: 'w1' } }),
      step(2, 'volume.create', { result: { id: 'v1', volumeId: 'v1' } }),
      step(3, 'chapter.create', { result: { id: 'c1', chapterId: 'c1' } }),
    ])
    expect(actions.map((action) => action.kind)).toEqual(['delete_chapter', 'delete_volume', 'delete_work'])
    expect(actions.map((action) => action.seq)).toEqual([3, 2, 1])
    expect(describeCompensation(actions)).toEqual(['撤销新建章节', '撤销新建卷', '撤销新建作品'])
  })

  it('失败、跳过、取消的步骤不进补偿（本来就没留数据）', () => {
    const actions = planCompensation([
      step(1, 'chapter.create', { status: 'succeeded', result: { chapterId: 'c1' } }),
      step(2, 'outline.save', { status: 'failed', before: { target: 'work', workId: 'w1', text: '旧' } }),
      step(3, 'chapter.overwrite', { status: 'skipped' }),
      step(4, 'chapter.delete', { status: 'cancelled' }),
    ])
    expect(actions).toHaveLength(1)
    expect(actions[0]?.kind).toBe('delete_chapter')
  })

  it('大纲恢复带上原来的文本与目标', () => {
    const actions = planCompensation([
      step(1, 'outline.save', {
        before: { target: 'chapter', chapterId: 'c9', text: '原来的大纲' },
        result: { id: 'c9' },
      }),
    ])
    expect(actions[0]).toMatchObject({
      kind: 'restore_outline',
      target: 'chapter',
      chapterId: 'c9',
      text: '原来的大纲',
    })
  })

  it('覆盖正文记住旧文本与写入时的 hash', () => {
    const actions = planCompensation([
      step(1, 'chapter.overwrite', {
        before: { chapterId: 'c1', title: '第一章', text: '旧的正文' },
        result: { appliedHash: 'hash-1' },
      }),
    ])
    expect(actions[0]).toMatchObject({
      kind: 'restore_chapter_text',
      chapterId: 'c1',
      title: '第一章',
      text: '旧的正文',
      appliedHash: 'hash-1',
    })
  })

  it('删章用整行快照重建而不是「新建一个空章」', () => {
    const actions = planCompensation([
      step(1, 'chapter.delete', {
        before: {
          chapterId: 'c1',
          volumeId: 'v1',
          title: '第一章',
          contentJson: '{"type":"doc","content":[]}',
          wordCount: 1200,
          sortOrder: 2,
          status: 'draft',
          outline: '大纲',
        },
        result: { chapterId: 'c1' },
      }),
    ])
    expect(actions[0]?.kind).toBe('recreate_chapter')
    if (actions[0]?.kind !== 'recreate_chapter') throw new Error('unreachable')
    expect(actions[0].chapter).toMatchObject({ chapterId: 'c1', volumeId: 'v1', wordCount: 1200, sortOrder: 2 })
  })

  it('批量替换撤回批次，缺批次号时不假装能撤', () => {
    const ok = planCompensation([step(1, 'batchReplace.run', { before: { batchId: 'b1' }, result: {} })])
    expect(ok[0]).toMatchObject({ kind: 'undo_batch_replace', batchId: 'b1' })

    const missing = planCompensation([step(1, 'batchReplace.run', { before: {}, result: {} })])
    expect(missing[0]?.kind).toBe('manual')
    expect(hasManualCompensation(missing)).toBe(true)
  })

  it('缺前置快照时给出手动提示，不静默跳过', () => {
    const actions = planCompensation([
      step(1, 'chapter.delete', { before: { chapterId: 'c1' }, result: { chapterId: 'c1' } }),
    ])
    expect(actions[0]?.kind).toBe('manual')
    if (actions[0]?.kind !== 'manual') throw new Error('unreachable')
    expect(actions[0].reason).toContain('整行快照不完整')
    expect(actions[0].label).toContain('需要你手动处理')
  })

  it('候选稿撤销对应到 delete_candidate', () => {
    const actions = planCompensation([step(1, 'candidate.create', { result: { candidateId: 'cand-1' } })])
    expect(actions[0]).toMatchObject({ kind: 'delete_candidate', candidateId: 'cand-1' })
  })
})
