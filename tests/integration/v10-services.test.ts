import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { eq } from 'drizzle-orm'
import * as schema from '../../src/main/db/schema'
import { createTestDatabase, type TestDatabase } from './helpers'
import { getSettings, markOnboardingSeen } from '../../src/main/services/settings'
import { createWorkFromSample, getSampleWork } from '../../src/main/services/sampleWork'
import { createWork, deleteWork, listWorks } from '../../src/main/services/works'
import { getChapter } from '../../src/main/services/chapters'
import { getTodayStats } from '../../src/main/services/stats'
import { listSettingEntities } from '../../src/main/services/settingLibrary'
import { countDoc } from '@core/word-count'

let testDb: TestDatabase
const NOW = new Date(2026, 11, 20, 12, 0, 0).getTime()

beforeEach(() => { testDb = createTestDatabase() })
afterEach(() => { testDb.close() })

describe('v1.0 onboarding and read-only sample services', () => {
  it('treats a genuinely new empty library as unseen and persists the seen flag idempotently', () => {
    expect(getSettings(testDb.db).onboardingSeen).toBe(false)
    expect(markOnboardingSeen(testDb.db, NOW)).toBe(true)
    expect(getSettings(testDb.db).onboardingSeen).toBe(true)
    const row = testDb.db.select().from(schema.settings).where(eq(schema.settings.key, 'onboardingSeenV1')).get()
    expect(row?.valueJson).toBe('true')
    markOnboardingSeen(testDb.db, NOW + 100)
    expect(getSettings(testDb.db).onboardingSeen).toBe(true)
    expect(testDb.db.select().from(schema.settings).where(eq(schema.settings.key, 'onboardingSeenV1')).all()).toHaveLength(1)
  })

  it('treats existing users with works (including only trashed works) as already onboarded without a migration', () => {
    const work = createWork(testDb.db, { title: '旧用户作品', genre: null, synopsis: '', targetWords: null }, NOW)
    expect(getSettings(testDb.db).onboardingSeen).toBe(true)
    expect(testDb.db.select().from(schema.settings).where(eq(schema.settings.key, 'onboardingSeenV1')).get()).toBeUndefined()
    deleteWork(testDb.db, work.work.id, NOW + 100)
    expect(listWorks(testDb.db)).toHaveLength(0)
    expect(getSettings(testDb.db).onboardingSeen).toBe(true)
  })

  it('reading the sample has zero database writes and returns a fresh copy', () => {
    const before = {
      works: testDb.db.select().from(schema.works).all().length,
      chapters: testDb.db.select().from(schema.chapters).all().length,
      settings: testDb.db.select().from(schema.settings).all().length,
      stats: testDb.db.select().from(schema.dailyStats).all().length,
    }
    const sample = getSampleWork()
    expect(sample.title).toBe('雪落之夜')
    expect(sample.chapters).toHaveLength(2)
    sample.chapters[0]!.title = '仅修改返回值'
    expect(getSampleWork().chapters[0]!.title).not.toBe('仅修改返回值')
    expect({
      works: testDb.db.select().from(schema.works).all().length,
      chapters: testDb.db.select().from(schema.chapters).all().length,
      settings: testDb.db.select().from(schema.settings).all().length,
      stats: testDb.db.select().from(schema.dailyStats).all().length,
    }).toEqual(before)
    expect(getTodayStats(testDb.db, NOW).words).toBe(0)
  })

  it('copying the sample creates one ordinary complete work with counts, settings and normal deletion behavior', () => {
    const tree = createWorkFromSample(testDb.db, NOW)
    expect(tree.work.title).toBe('雪落之夜（我的副本）')
    expect(tree.volumes).toHaveLength(1)
    expect(tree.volumes[0]!.chapters).toHaveLength(2)
    expect(tree.workOutline).toContain('主题')
    const expectedWords = getSampleWork().chapters.reduce((sum, chapter) => sum + countDoc(chapter.content), 0)
    expect(tree.work.wordCount).toBe(expectedWords)
    expect(getTodayStats(testDb.db, NOW).words).toBe(expectedWords)
    expect(listWorks(testDb.db).map((work) => work.id)).toEqual([tree.work.id])
    for (const [index, chapter] of tree.volumes[0]!.chapters.entries()) {
      const content = getChapter(testDb.db, chapter.id)
      expect(content.wordCount).toBe(countDoc(getSampleWork().chapters[index]!.content))
      expect(content.outline).toBe(getSampleWork().chapters[index]!.outline)
      expect(content.content).toEqual(getSampleWork().chapters[index]!.content)
    }
    expect(listSettingEntities(testDb.db, tree.work.id).map((entity) => entity.name)).toEqual(expect.arrayContaining(['林晚', '落雪镇']))
    expect(testDb.db.select().from(schema.settings).where(eq(schema.settings.key, 'onboardingSeenV1')).get()).toBeUndefined()
    expect(getSettings(testDb.db).onboardingSeen).toBe(true)
    deleteWork(testDb.db, tree.work.id, NOW + 1000)
    expect(getTodayStats(testDb.db, NOW + 1000).words).toBe(0)
    expect(listWorks(testDb.db)).toHaveLength(0)
  })

  it('rolls back the whole sample copy when a chapter insert fails (no partial work or stats)', () => {
    testDb.handle.sqlite.exec("CREATE TRIGGER fail_second_sample_chapter BEFORE INSERT ON chapters WHEN NEW.sort_order = 1 BEGIN SELECT RAISE(ABORT, 'forced sample failure'); END;")
    expect(() => createWorkFromSample(testDb.db, NOW)).toThrow()
    expect(listWorks(testDb.db)).toHaveLength(0)
    expect(testDb.db.select().from(schema.volumes).all()).toHaveLength(0)
    expect(testDb.db.select().from(schema.chapters).all()).toHaveLength(0)
    expect(testDb.db.select().from(schema.settingEntities).all()).toHaveLength(0)
    expect(getTodayStats(testDb.db, NOW).words).toBe(0)
  })
})
