import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { workOutlineSaveRequestSchema, chapterOutlineSaveRequestSchema } from '@shared/schemas'
import { saveChapterOutline, saveWorkOutline } from '../../src/main/services/outlines'
import { createWork } from '../../src/main/services/works'
import { AppError } from '../../src/main/errors'
import { createTestDatabase, localTime, type TestDatabase } from './helpers'

let testDb: TestDatabase

beforeEach(() => {
  testDb = createTestDatabase()
})

afterEach(() => {
  testDb.close()
})

function seed() {
  const tree = createWork(
    testDb.db,
    { title: '长夜行', genre: null, synopsis: '', targetWords: null },
    localTime(2026, 12, 24, 9),
  )
  return { workId: tree.work.id, chapterId: tree.volumes[0]!.chapters[0]!.id, tree }
}

describe('saveWorkOutline — expectedText 冲突校验', () => {
  it('不传 expectedText 时保持旧行为', () => {
    const { workId } = seed()
    const saved = saveWorkOutline(testDb.db, workId, '- 甲', localTime(2026, 12, 24, 9, 1))
    expect(saved.workOutline).toBe('- 甲')
  })

  it('传当前文本时保存成功并推进时间', () => {
    const { workId, tree } = seed()
    const saved = saveWorkOutline(
      testDb.db,
      workId,
      '- 甲',
      localTime(2026, 12, 24, 9, 2),
      tree.workOutline,
    )
    expect(saved.workOutline).toBe('- 甲')
    expect(saved.work.updatedAt).toBeGreaterThan(tree.work.updatedAt)
  })

  it('别处改过文本时抛 CONFLICT 且不覆盖库内大纲', () => {
    const { workId } = seed()
    saveWorkOutline(testDb.db, workId, '- 甲', localTime(2026, 12, 24, 9, 3))
    let error: unknown = null
    try {
      saveWorkOutline(testDb.db, workId, '- 乙', localTime(2026, 12, 24, 9, 4), '')
    } catch (caught) {
      error = caught
    }
    expect(error).toBeInstanceOf(AppError)
    expect((error as AppError).code).toBe('CONFLICT')
    const tree2 = saveWorkOutline(testDb.db, workId, '- 甲', localTime(2026, 12, 24, 9, 5))
    expect(tree2.workOutline).toBe('- 甲')
  })

  it('作品其它字段变动不影响大纲保存（不再用 updatedAt 判定）', () => {
    const { workId, tree } = seed()
    saveWorkOutline(testDb.db, workId, '- 甲', localTime(2026, 12, 24, 9, 6))
    const saved = saveWorkOutline(
      testDb.db,
      workId,
      '- 甲与乙',
      localTime(2026, 12, 24, 9, 7),
      '- 甲',
    )
    expect(saved.workOutline).toBe('- 甲与乙')
    expect(saved.work.title).toBe(tree.work.title)
  })
})

describe('saveChapterOutline — expectedText 冲突校验', () => {
  it('章节大纲用章节自身文本比对', () => {
    const { chapterId, tree } = seed()
    const chapter = tree.volumes[0]!.chapters[0]!
    const saved = saveChapterOutline(
      testDb.db,
      chapterId,
      '- 段',
      localTime(2026, 12, 24, 9, 8),
      chapter.outline,
    )
    expect(saved.volumes[0]!.chapters[0]!.outline).toBe('- 段')

    expect(() =>
      saveChapterOutline(
        testDb.db,
        chapterId,
        '- 另一段',
        localTime(2026, 12, 24, 9, 9),
        chapter.outline,
      ),
    ).toThrowError(AppError)

    const after = saveChapterOutline(testDb.db, chapterId, '- 段', localTime(2026, 12, 24, 9, 10))
    expect(after.volumes[0]!.chapters[0]!.outline).toBe('- 段')
  })

  it('正文保存推进 updatedAt 后仍可保存章节大纲', () => {
    const { chapterId, tree } = seed()
    const chapter = tree.volumes[0]!.chapters[0]!
    const saved = saveChapterOutline(
      testDb.db,
      chapterId,
      '- 段',
      localTime(2026, 12, 24, 9, 11),
      chapter.outline,
    )
    const updated = saved.volumes[0]!.chapters[0]!
    expect(updated.updatedAt).toBe(localTime(2026, 12, 24, 9, 11))
    const again = saveChapterOutline(
      testDb.db,
      chapterId,
      '- 段续',
      localTime(2026, 12, 24, 9, 12),
      updated.outline,
    )
    expect(again.volumes[0]!.chapters[0]!.outline).toBe('- 段续')
  })
})

describe('大纲保存请求 schema', () => {
  it('expectedText 可选且必须是字符串', () => {
    const workId = randomUUID()
    const chapterId = randomUUID()
    expect(workOutlineSaveRequestSchema.safeParse({ workId, text: '' }).success).toBe(true)
    expect(
      workOutlineSaveRequestSchema.safeParse({ workId, text: '', expectedText: '- 甲' }).success,
    ).toBe(true)
    expect(
      workOutlineSaveRequestSchema.safeParse({ workId, text: '', expectedText: 10 }).success,
    ).toBe(false)
    expect(
      chapterOutlineSaveRequestSchema.safeParse({ chapterId, text: '', expectedText: null }).success,
    ).toBe(false)
  })

  it('多余字段仍被拒绝', () => {
    expect(
      workOutlineSaveRequestSchema.safeParse({ workId: randomUUID(), text: '', extra: 1 }).success,
    ).toBe(false)
  })
})
