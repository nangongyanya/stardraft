import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { ValidatedAgentPlanStep } from '../../src/core/agent-tools'
import * as schema from '../../src/main/db/schema'
import { getChapterContent, getWorkTree } from '../../src/main/db/repositories'
import { executeAgentStep, type AgentExecutorDeps } from '../../src/main/services/agent/executor'
import { createWork } from '../../src/main/services/works'
import { getSettingEntity, listSettingEntities } from '../../src/main/services/settingLibrary'
import { createManualCandidate } from '../../src/main/services/creation'
import { createTestDatabase, localTime, type TestDatabase } from './helpers'

/**
 * v2.0 执行器（tech §六）：一步一事务、作用域锁死、执行前记账。
 * 这里只测「改动部分」——工具映射与事务边界，不重跑全量回归。
 */

const NOW = localTime(2026, 11, 26, 9, 30)

function step(
  seq: number,
  tool: string,
  args: Record<string, unknown>,
  level: ValidatedAgentPlanStep['level'] = 'write',
): ValidatedAgentPlanStep {
  return { seq, tool, level, args, why: '' }
}

describe('agent executor', () => {
  let fixture: TestDatabase
  let deps: AgentExecutorDeps
  let workId: string
  let volumeId: string
  let chapterId: string

  beforeEach(() => {
    fixture = createTestDatabase()
    const tree = createWork(fixture.db, { title: '荒野回声', genre: '玄幻', synopsis: '', targetWords: null }, NOW)
    workId = tree.work.id
    volumeId = tree.volumes[0].id
    chapterId = tree.volumes[0].chapters[0].id
    deps = {
      db: fixture.db,
      dataDir: fixture.dir,
      now: () => NOW,
    }
  })

  afterEach(() => {
    fixture.close()
  })

  const run = (target: ValidatedAgentPlanStep, scopeWorkId: string | null = workId) =>
    executeAgentStep(deps, { runId: 'run-test', workId: scopeWorkId }, target, NOW)

  it('work.tree.get 返回卷章树，供 $step 引用', async () => {
    const outcome = await run(step(1, 'work.tree.get', {}, 'read'))
    expect(outcome.ok).toBe(true)
    if (!outcome.ok) return
    const result = outcome.result as {
      workId: string
      volumes: Array<{ chapters: Array<{ id: string }> }>
    }
    expect(result.workId).toBe(workId)
    expect(result.volumes[0].chapters[0].id).toBe(chapterId)
  })

  it('volume.create + chapter.create 落在同一作品里，标题真的改了', async () => {
    const volumeOutcome = await run(step(1, 'volume.create', { title: '第二卷 · 入山' }))
    expect(volumeOutcome.ok).toBe(true)
    if (!volumeOutcome.ok) return
    const newVolumeId = volumeOutcome.result.volumeId as string
    expect(newVolumeId).not.toBe(volumeId)

    const chapterOutcome = await run(
      step(2, 'chapter.create', { volumeId: newVolumeId, title: '第一章　浅洞', outline: '他醒在浅洞里。' }),
    )
    expect(chapterOutcome.ok).toBe(true)
    if (!chapterOutcome.ok) return
    const newChapterId = chapterOutcome.result.chapterId as string

    const tree = getWorkTree(fixture.db, workId)
    const volume = tree?.volumes.find((item) => item.id === newVolumeId)
    expect(volume?.title).toBe('第二卷 · 入山')
    const chapter = volume?.chapters.find((item) => item.id === newChapterId)
    expect(chapter?.title).toBe('第一章　浅洞')
    expect(chapter?.outline).toBe('他醒在浅洞里。')
  })

  it('outline.save 先记旧文本再写新文本', async () => {
    const outcome = await run(step(1, 'outline.save', { target: 'work', text: '第一卷：醒在浅洞' }))
    expect(outcome.ok).toBe(true)
    if (!outcome.ok) return
    expect(outcome.before.text).toBe('')
    expect(getWorkTree(fixture.db, workId)?.workOutline).toBe('第一卷：醒在浅洞')

    const chapterOutline = await run(
      step(2, 'outline.save', { target: 'chapter', chapterId, text: '目标：活下来' }),
    )
    expect(chapterOutline.ok).toBe(true)
    expect(getWorkTree(fixture.db, workId)?.volumes[0].chapters[0].outline).toBe('目标：活下来')
  })

  it('setting.create 建出可被 setting.list 查到的实体', async () => {
    const created = await run(
      step(1, 'setting.create', { type: 'creature', name: '黑牙', summary: '缺角的黑色幼兽' }),
    )
    expect(created.ok).toBe(true)
    if (!created.ok) return
    const entityId = created.result.entityId as string
    const listed = await run(step(2, 'setting.list', { type: 'creature' }, 'read'))
    expect(listed.ok).toBe(true)
    if (!listed.ok) return
    const items = listed.result.items as Array<{ id: string; name: string }>
    expect(items.map((item) => item.name)).toContain('黑牙')
    expect(items.find((item) => item.id === entityId)).toBeTruthy()
    expect(listSettingEntities(fixture.db, workId)).toHaveLength(1)
  })

  it('chapter.overwrite 写正文并留下旧文本与 appliedHash', async () => {
    const outcome = await run(
      step(1, 'chapter.overwrite', { chapterId, text: '血腥味先到，声音后到。' }, 'destructive'),
    )
    expect(outcome.ok).toBe(true)
    if (!outcome.ok) return
    expect(outcome.before.text).toBe('')
    expect(typeof outcome.result.appliedHash).toBe('string')
    expect(getChapterContent(fixture.db, chapterId)?.content.content?.[0]?.content?.[0]?.text).toBe(
      '血腥味先到，声音后到。',
    )
  })

  it('chapter.overwrite 在正文已被改过且给了 expectedHash 时拒绝执行', async () => {
    await run(step(1, 'chapter.overwrite', { chapterId, text: '第一版' }, 'destructive'))
    const second = await run(
      step(2, 'chapter.overwrite', { chapterId, text: '第二版', expectedHash: 'stale-hash' }, 'destructive'),
    )
    expect(second.ok).toBe(false)
    if (second.ok) return
    expect(second.code).toBe('NOT_FOUND')
    expect(getChapterContent(fixture.db, chapterId)?.content.content?.[0]?.content?.[0]?.text).toBe('第一版')
  })

  it('chapter.delete 把整行留进 before，供补偿重建', async () => {
    const outcome = await run(step(1, 'chapter.delete', { chapterId }, 'destructive'))
    expect(outcome.ok).toBe(true)
    if (!outcome.ok) return
    expect(outcome.before.contentJson).toBeTruthy()
    expect(outcome.before.title).toBeTruthy()
    const tree = getWorkTree(fixture.db, workId)
    expect(tree?.volumes[0].chapters.map((item) => item.id)).not.toContain(chapterId)
  })

  it('跨作品引用一律拒绝：别的作品的章节读不到、改不到', async () => {
    const other = createWork(fixture.db, { title: '别的作品', genre: null, synopsis: '', targetWords: null }, NOW)
    const otherChapterId = other.volumes[0].chapters[0].id

    const read = await run(step(1, 'chapter.get', { chapterId: otherChapterId }, 'read'))
    expect(read.ok).toBe(false)

    const write = await run(step(2, 'chapter.overwrite', { chapterId: otherChapterId, text: '串台' }, 'destructive'))
    expect(write.ok).toBe(false)
    expect(getChapterContent(fixture.db, otherChapterId)?.content.content?.[0]?.content?.[0]?.text ?? '').toBe('')
  })

  it('没有打开作品时，需要作品的工具直接失败（不猜作品）', async () => {
    const outcome = await run(step(1, 'volume.create', { title: '卷一' }), null)
    expect(outcome.ok).toBe(false)
    if (outcome.ok) return
    expect(outcome.code).toBe('VALIDATION_FAILED')
  })

  it('candidate.create 缺生成通道时明确失败，不写半截数据', async () => {
    const outcome = await run(step(1, 'candidate.create', { chapterId, instruction: '写第 1 章' }))
    expect(outcome.ok).toBe(false)
    if (outcome.ok) return
    expect(outcome.code).toBe('generation_unavailable')
  })

  it('candidate.create 走注入的生成通道，产出挂到章节下', async () => {
    deps.generateCandidate = async (request) => ({
      candidateId: 'candidate-1',
      chapterId: request.chapterId,
      wordCount: 2380,
      title: '初稿',
    })
    const outcome = await run(step(1, 'candidate.create', { chapterId, instruction: '写第 1 章' }))
    expect(outcome.ok).toBe(true)
    if (!outcome.ok) return
    expect(outcome.result.candidateId).toBe('candidate-1')
    expect(outcome.impact[0]?.label).toContain('2380')
  })

  it('work.create 可以不带作品作用域，并顺手写大纲', async () => {
    const outcome = await run(
      step(1, 'work.create', { title: '新书', genre: '悬疑', outline: '第一卷：雾' }),
      null,
    )
    expect(outcome.ok).toBe(true)
    if (!outcome.ok) return
    const createdId = outcome.result.workId as string
    const tree = getWorkTree(fixture.db, createdId)
    expect(tree?.work.title).toBe('新书')
    expect(tree?.workOutline).toBe('第一卷：雾')
    expect(
      fixture.db.select({ id: schema.works.id }).from(schema.works).all().map((row) => row.id),
    ).toContain(createdId)
  })

  it('work.create 把新作品 id 放进 nextWorkId，运行时据此切作用域', async () => {
    const outcome = await run(step(1, 'work.create', { title: '第二本' }), workId)
    expect(outcome.ok).toBe(true)
    if (!outcome.ok) return
    const createdId = outcome.result.workId as string
    expect(createdId).not.toBe(workId)
    expect(outcome.nextWorkId).toBe(createdId)
  })

  it('setting.update 只改点名的那几项，before 留全字段快照', async () => {
    const created = await run(
      step(1, 'setting.create', { type: 'creature', name: '黑牙', summary: '缺角的黑色幼兽' }),
    )
    expect(created.ok).toBe(true)
    if (!created.ok) return
    const entityId = created.result.entityId as string

    const updated = await run(
      step(2, 'setting.update', { entityId, summary: '缺右耳的黑色幼兽', type: 'creature' }),
    )
    expect(updated.ok).toBe(true)
    if (!updated.ok) return
    expect(updated.before.summary).toBe('缺角的黑色幼兽')
    expect(updated.before.type).toBe('creature')
    expect(updated.result.entityId).toBe(entityId)
    expect(getSettingEntity(fixture.db, entityId)?.summary).toBe('缺右耳的黑色幼兽')
    expect(getSettingEntity(fixture.db, entityId)?.name).toBe('黑牙')
  })

  it('setting.update 改不到别的作品的条目', async () => {
    const other = createWork(fixture.db, { title: '别的作品', genre: null, synopsis: '', targetWords: null }, NOW)
    const foreign = await run(
      step(1, 'setting.create', { type: 'creature', name: '别人的兽' }),
      other.work.id,
    )
    expect(foreign.ok).toBe(true)
    if (!foreign.ok) return
    const outcome = await run(
      step(2, 'setting.update', { entityId: foreign.result.entityId as string, summary: '串台' }),
    )
    expect(outcome.ok).toBe(false)
    if (outcome.ok) return
    expect(outcome.code).toBe('NOT_FOUND')
  })

  it('candidate.finalize 把候选正文写回章节，before 留旧文本', async () => {
    const candidate = createManualCandidate(fixture.db, chapterId, '初稿', '血腥味先到，声音后到。', NOW)
    const outcome = await run(
      step(1, 'candidate.finalize', { candidateId: candidate.id }, 'destructive'),
    )
    expect(outcome.ok).toBe(true)
    if (!outcome.ok) return
    expect(outcome.before.text).toBe('')
    expect(typeof outcome.result.appliedHash).toBe('string')
    expect(getChapterContent(fixture.db, chapterId)?.content.content?.[0]?.content?.[0]?.text).toBe(
      '血腥味先到，声音后到。',
    )
  })

  it('candidate.finalize 的候选不存在时明确失败，不误写正文', async () => {
    const outcome = await run(
      step(1, 'candidate.finalize', { candidateId: 'missing-candidate' }, 'destructive'),
    )
    expect(outcome.ok).toBe(false)
    if (outcome.ok) return
    expect(outcome.code).toBe('target_missing')
  })
})
