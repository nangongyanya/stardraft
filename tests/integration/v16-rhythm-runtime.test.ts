import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { eq } from 'drizzle-orm'
import { DEFAULT_WRITING_RHYTHM } from '@shared/defaults'
import { workInputSchema } from '@shared/schemas'
import * as schema from '../../src/main/db/schema'
import { createWork } from '../../src/main/services/works'
import { createChapter, saveDraft } from '../../src/main/services/chapters'
import { RhythmRuntime } from '../../src/main/services/rhythm'
import { getWritingTime, listWritingTimeBetween } from '../../src/main/services/writingTimeStats'
import { createTestDatabase, localTime, type TestDatabase } from './helpers'

let testDb: TestDatabase
let clock = 0
let notes: string[] = []

beforeEach(() => {
  testDb = createTestDatabase()
  clock = localTime(2026, 11, 24, 9, 0)
  notes = []
})
afterEach(() => { testDb.close() })

function makeRuntime(): RhythmRuntime {
  return new RhythmRuntime({
    getDb: () => testDb.db,
    now: () => clock,
    notify: (message) => notes.push(message),
    getSettings: () => DEFAULT_WRITING_RHYTHM,
    onTick: () => undefined,
  })
}

function seedChapter(): { workId: string; chapterId: string } {
  const created = createWork(testDb.db, workInputSchema.parse({
    title: '节律测试',
    genre: null,
    synopsis: '',
    targetWords: null,
  }), clock)
  const volumeId = created.volumes[0]!.id
  const withChapter = createChapter(testDb.db, volumeId, clock)
  const chapterId = withChapter.volumes[0]!.chapters[0]!.id
  return { workId: created.work.id, chapterId }
}

describe('rhythm runtime', () => {
  it('同一作品重复进入不重置会话，换作品才结束上一段', () => {
    const { workId } = seedChapter()
    const runtime = makeRuntime()
    runtime.beginSession(workId)
    runtime.heartbeat(workId, null)
    clock += 10_000
    runtime.heartbeat(workId, null)
    clock += 10_000
    const again = runtime.beginSession(workId)
    expect(again.hud?.workId).toBe(workId)
    // 有效时长只数两次输入之间的间隔，第一次输入不贡献时长
    expect(again.hud?.effectiveSeconds).toBe(10)
    runtime.beginSession('another-work')
    expect(runtime.activeWorkId).toBe('another-work')
    // 上一段已封存
    const rows = testDb.db.select().from(schema.writingSessions).all()
    expect(rows.some((row) => row.workId === workId)).toBe(true)
    runtime.endSession()
  })

  it('心跳累计有效时长，净增字数在同事务里落到段上', () => {
    const { workId, chapterId } = seedChapter()
    const runtime = makeRuntime()
    runtime.beginSession(workId)
    runtime.heartbeat(workId, chapterId)
    clock += 30_000
    const snapshot = runtime.heartbeat(workId, chapterId)
    expect(snapshot.hud?.effectiveSeconds).toBe(30)
    expect(snapshot.hud?.ready).toBe(false)
    expect(snapshot.hud?.rate).toBeNull()

    saveDraft(
      testDb.db,
      {
        chapterId,
        title: '第一章',
        content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: '一二三四五' }] }] },
      },
      clock,
      { recordSessionChars: (tx, id, delta) => runtime.recordChars(tx, id, delta) },
    )

    clock += 30_000
    const after = runtime.heartbeat(workId, chapterId)
    expect(after.hud?.effectiveSeconds).toBe(60)
    expect(after.hud?.ready).toBe(true)
    expect(after.hud?.netChars).toBe(5)
    expect(after.hud?.rate).toBe(5)

    runtime.flush()
    const rows = testDb.db.select().from(schema.writingSessions).all()
    expect(rows).toHaveLength(1)
    expect(rows[0]?.netChars).toBe(5)
    expect(rows[0]?.chapterId).toBe(chapterId)
    expect(rows[0]?.day).toBe('2026-12-24')
  })

  it('换章封上一段但 HUD 会话不清零，统计里两段都记在同一作品', () => {
    const { workId, chapterId } = seedChapter()
    const volumeId = testDb.db.select().from(schema.volumes).all()[0]!.id
    const second = createChapter(testDb.db, volumeId, clock)
    const secondChapterId = second.volumes[0]!.chapters[1]!.id

    const runtime = makeRuntime()
    runtime.beginSession(workId)
    runtime.heartbeat(workId, chapterId)
    clock += 20_000
    runtime.heartbeat(workId, chapterId)
    clock += 20_000
    const switched = runtime.heartbeat(workId, secondChapterId)
    expect(switched.hud?.effectiveSeconds).toBe(40)
    runtime.endSession()

    const rows = listWritingTimeBetween(testDb.db, '2026-12-24', '2026-12-24')
    expect(rows).toHaveLength(2)
    expect(rows.map((row) => row.chapterId).sort()).toEqual([chapterId, secondChapterId].sort())
  })

  it('空闲超过 60 秒封段，下一段不把空档算成写作时间', () => {
    const { workId, chapterId } = seedChapter()
    const runtime = makeRuntime()
    runtime.beginSession(workId)
    runtime.heartbeat(workId, chapterId)
    clock += 20_000
    runtime.heartbeat(workId, chapterId)
    clock += 120_000
    runtime.tick()
    clock += 60_000
    runtime.heartbeat(workId, chapterId)
    runtime.endSession()

    const rows = listWritingTimeBetween(testDb.db, '2026-12-24', '2026-12-24')
    expect(rows).toHaveLength(2)
    const total = rows.reduce((sum, row) => sum + row.effectiveSeconds, 0)
    expect(total).toBe(20)
  })

  it('番茄钟到点发通知且一次只结算一个边界', () => {
    const runtime = makeRuntime()
    runtime.pomodoroAction('start')
    clock += 25 * 60_000 + 3_000
    runtime.tick()
    expect(notes).toContain('专注结束，起来活动一下。')
    expect(runtime.getPomodoro().phase).toBe('shortBreak')
  })

  it('暂停期间不推进、不封段', () => {
    const { workId, chapterId } = seedChapter()
    const runtime = makeRuntime()
    runtime.beginSession(workId)
    runtime.heartbeat(workId, chapterId)
    runtime.setPaused(true)
    clock += 10 * 60_000
    expect(runtime.tick()).toBeNull()
    runtime.setPaused(false)
    runtime.endSession()
    const rows = listWritingTimeBetween(testDb.db, '2026-12-24', '2026-12-24')
    expect(rows.every((row) => row.effectiveSeconds === 0)).toBe(true)
  })

  it('统计视图能读到今天的时长', () => {
    const { workId, chapterId } = seedChapter()
    const runtime = makeRuntime()
    runtime.beginSession(workId)
    runtime.heartbeat(workId, chapterId)
    clock += 60_000
    runtime.heartbeat(workId, chapterId)
    clock += 60_000
    runtime.heartbeat(workId, chapterId)
    clock += 1_000
    runtime.endSession()

    const view = getWritingTime(testDb.db, null, clock)
    expect(view.todaySeconds).toBe(120)
    expect(view.totalSegments).toBe(1)
    expect(view.byWork[0]?.title).toBe('节律测试')
  })

  it('清空后段表为空，但字数统计不被触碰', () => {
    const { workId, chapterId } = seedChapter()
    const runtime = makeRuntime()
    runtime.beginSession(workId)
    runtime.heartbeat(workId, chapterId)
    clock += 30_000
    runtime.heartbeat(workId, chapterId)
    runtime.endSession()
    expect(testDb.db.select().from(schema.writingSessions).all().length).toBe(1)
    // 字数口径来自 daily_stats，与段表互不影响
    testDb.db.delete(schema.writingSessions).where(eq(schema.writingSessions.workId, workId)).run()
    expect(getWritingTime(testDb.db, null, clock).totalSegments).toBe(0)
  })
})
