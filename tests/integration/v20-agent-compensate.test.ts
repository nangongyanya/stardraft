import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { ValidatedAgentPlanStep } from '../../src/core/agent-tools'
import { planCompensation, type CompensableStep } from '../../src/core/agent-compensate'
import * as schema from '../../src/main/db/schema'
import { getChapterContent, getWorkTree } from '../../src/main/db/repositories'
import { applyCompensation } from '../../src/main/services/agent/compensate'
import { executeAgentStep, type AgentExecutorDeps } from '../../src/main/services/agent/executor'
import { listSettingEntities, getSettingEntity } from '../../src/main/services/settingLibrary'
import { createManualCandidate, getCandidateDetail } from '../../src/main/services/creation'
import { saveDraft } from '../../src/main/services/chapters'
import { plainTextToPmDoc } from '../../src/core/creation-text'
import { createWork } from '../../src/main/services/works'
import { createTestDatabase, localTime, type TestDatabase } from './helpers'

/**
 * 补偿回滚（tech §十四 第 5 步）：真的撤，撤了什么要对得上，
 * 撤不掉的（正文被用户改过）必须报给作者而不是装作成功。
 */

const NOW = localTime(2026, 11, 26, 11, 0)

function step(seq: number, tool: string, args: Record<string, unknown>): ValidatedAgentPlanStep {
  const level = tool === 'work.create' || tool === 'volume.create' || tool === 'chapter.create' || tool === 'outline.save' || tool === 'setting.create' || tool === 'setting.update'
    ? 'write'
    : tool === 'chapter.overwrite' || tool === 'chapter.delete' || tool === 'candidate.finalize'
      ? 'destructive'
      : 'read'
  return { seq, tool, level, args, why: '' }
}

describe('agent compensation execution', () => {
  let fixture: TestDatabase
  let deps: AgentExecutorDeps
  let journal: CompensableStep[]

  beforeEach(() => {
    fixture = createTestDatabase()
    deps = { db: fixture.db, dataDir: fixture.dir, now: () => NOW }
    journal = []
  })

  afterEach(() => {
    fixture.close()
  })

  const run = async (target: ValidatedAgentPlanStep, workId: string | null) => {
    const outcome = await executeAgentStep(deps, { runId: 'run-rollback', workId }, target, NOW)
    journal.push({
      seq: target.seq,
      tool: target.tool,
      status: outcome.ok ? 'succeeded' : 'failed',
      before: outcome.ok ? outcome.before : null,
      result: outcome.ok ? outcome.result : null,
    })
    return outcome
  }

  it('新建作品 → 建卷 → 建章 → 写大纲 → 加设定：整批撤销后库回到原样', async () => {
    const work = await run(step(1, 'work.create', { title: '会被撤销的书', genre: '悬疑', outline: '第一卷' }), null)
    expect(work.ok).toBe(true)
    if (!work.ok) return
    const workId = work.result.workId as string

    const volume = await run(step(2, 'volume.create', { title: '第二卷' }), workId)
    expect(volume.ok).toBe(true)
    if (!volume.ok) return
    const volumeId = volume.result.volumeId as string

    const chapter = await run(step(3, 'chapter.create', { volumeId, title: '第一章' }), workId)
    expect(chapter.ok).toBe(true)
    if (!chapter.ok) return

    const outline = await run(step(4, 'outline.save', { target: 'work', text: '改写后的大纲' }), workId)
    expect(outline.ok).toBe(true)

    const setting = await run(step(5, 'setting.create', { type: 'character', name: '江辰' }), workId)
    expect(setting.ok).toBe(true)
    expect(listSettingEntities(fixture.db, workId)).toHaveLength(1)

    const actions = planCompensation(journal)
    const outcome = await applyCompensation(deps, actions)
    expect(outcome.skipped).toEqual([])
    expect(outcome.applied).toBe(5)

    // 作品被撤销后整体不可见；设定、卷、章都不在了。
    expect(getWorkTree(fixture.db, workId)).toBeNull()
    expect(fixture.db.select({ id: schema.settingEntities.id }).from(schema.settingEntities).all()).toHaveLength(0)
  })

  it('覆盖正文后回滚：正文回到覆盖前', async () => {
    const tree = createWork(fixture.db, { title: '荒野回声', genre: '玄幻', synopsis: '', targetWords: null }, NOW)
    const workId = tree.work.id
    const chapterId = tree.volumes[0].chapters[0].id

    const first = await run(step(1, 'chapter.overwrite', { chapterId, text: '原稿的开头。' }), workId)
    expect(first.ok).toBe(true)

    const second = await run(step(2, 'chapter.overwrite', { chapterId, text: 'AI 改过的开头。' }), workId)
    expect(second.ok).toBe(true)
    expect(getChapterContent(fixture.db, chapterId)?.content.content?.[0]?.content?.[0]?.text).toBe('AI 改过的开头。')

    // 只撤第二步（第一步是用户自己认可的版本，留在库里）。
    const actions = planCompensation([journal[1]])
    const outcome = await applyCompensation(deps, actions)
    expect(outcome.applied).toBe(1)
    expect(getChapterContent(fixture.db, chapterId)?.content.content?.[0]?.content?.[0]?.text).toBe('原稿的开头。')
  })

  it('覆盖后又被人改过：回滚跳过并说明原因', async () => {
    const tree = createWork(fixture.db, { title: '荒野回声', genre: '玄幻', synopsis: '', targetWords: null }, NOW)
    const workId = tree.work.id
    const chapterId = tree.volumes[0].chapters[0].id

    const overwrite = await run(step(1, 'chapter.overwrite', { chapterId, text: 'AI 写的。' }), workId)
    expect(overwrite.ok).toBe(true)

    saveDraft(
      fixture.db,
      { chapterId, title: '第一章', content: plainTextToPmDoc('作者自己又改了一版。') },
      NOW + 1000,
      { recordSessionChars: () => {} },
    )

    const outcome = await applyCompensation(deps, planCompensation(journal))
    expect(outcome.applied).toBe(0)
    expect(outcome.skipped).toHaveLength(1)
    expect(outcome.skipped[0]?.reason).toContain('又被改过')
    expect(getChapterContent(fixture.db, chapterId)?.content.content?.[0]?.content?.[0]?.text).toBe('作者自己又改了一版。')
  })

  it('删章后回滚：整行重建（标题、字数、大纲都在）', async () => {
    const tree = createWork(fixture.db, { title: '荒野回声', genre: '玄幻', synopsis: '', targetWords: null }, NOW)
    const workId = tree.work.id
    const chapterId = tree.volumes[0].chapters[0].id
    await run(step(1, 'chapter.overwrite', { chapterId, text: '要保留的正文。' }), workId)
    const beforeDelete = getWorkTree(fixture.db, workId)?.volumes[0].chapters[0]

    const deleted = await run(step(2, 'chapter.delete', { chapterId }), workId)
    expect(deleted.ok).toBe(true)
    expect(getWorkTree(fixture.db, workId)?.volumes[0].chapters).toHaveLength(0)

    const outcome = await applyCompensation(deps, planCompensation([journal[1]]))
    expect(outcome.applied).toBe(1)
    const restored = getWorkTree(fixture.db, workId)?.volumes[0].chapters[0]
    expect(restored?.id).toBe(chapterId)
    expect(restored?.title).toBe(beforeDelete?.title)
    expect(restored?.wordCount).toBe(beforeDelete?.wordCount)
    expect(getChapterContent(fixture.db, chapterId)?.content.content?.[0]?.content?.[0]?.text).toBe('要保留的正文。')
  })

  it('改设定后回滚：摘要与类型回到改之前', async () => {
    const tree = createWork(fixture.db, { title: '荒野回声', genre: '玄幻', synopsis: '', targetWords: null }, NOW)
    const workId = tree.work.id
    const created = await run(step(1, 'setting.create', { type: 'creature', name: '黑牙', summary: '缺角的黑色幼兽' }), workId)
    expect(created.ok).toBe(true)
    if (!created.ok) return
    const entityId = created.result.entityId as string

    const updated = await run(step(2, 'setting.update', { entityId, summary: '改过的摘要', type: 'character' }), workId)
    expect(updated.ok).toBe(true)
    expect(getSettingEntity(fixture.db, entityId)?.summary).toBe('改过的摘要')

    const outcome = await applyCompensation(deps, planCompensation([journal[1]]))
    expect(outcome.applied).toBe(1)
    expect(outcome.skipped).toEqual([])
    expect(getSettingEntity(fixture.db, entityId)?.summary).toBe('缺角的黑色幼兽')
    expect(getSettingEntity(fixture.db, entityId)?.type).toBe('creature')
  })

  it('采用候选稿后回滚：正文回到采用前，候选重新变成可用', async () => {
    const tree = createWork(fixture.db, { title: '荒野回声', genre: '玄幻', synopsis: '', targetWords: null }, NOW)
    const workId = tree.work.id
    const chapterId = tree.volumes[0].chapters[0].id
    await run(step(1, 'chapter.overwrite', { chapterId, text: '作者的原稿。' }), workId)
    const candidate = createManualCandidate(fixture.db, chapterId, '候选', 'AI 写成的一版。', NOW)

    const finalized = await run(step(2, 'candidate.finalize', { candidateId: candidate.id }), workId)
    expect(finalized.ok).toBe(true)
    expect(getChapterContent(fixture.db, chapterId)?.content.content?.[0]?.content?.[0]?.text).toBe('AI 写成的一版。')
    expect(getCandidateDetail(fixture.db, candidate.id).candidate.status).toBe('applied')

    const outcome = await applyCompensation(deps, planCompensation([journal[1]]))
    expect(outcome.applied).toBe(1)
    expect(outcome.skipped).toEqual([])
    expect(getChapterContent(fixture.db, chapterId)?.content.content?.[0]?.content?.[0]?.text).toBe('作者的原稿。')
    expect(getCandidateDetail(fixture.db, candidate.id).candidate.status).toBe('active')
  })
})
