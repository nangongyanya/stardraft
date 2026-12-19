import { randomUUID } from 'node:crypto'
import { performance } from 'node:perf_hooks'
import { describe, expect, it } from 'vitest'
import * as schema from '../../src/main/db/schema'
import { createWork } from '../../src/main/services/works'
import {
  createSettingEntity,
  listCharacterRelationships,
  listSettingEntities,
  listSettingLibraryForChapter,
  listTimelineEvents,
  reorderTimelineEvents,
} from '../../src/main/services/settingLibrary'
import { createTestDatabase } from './helpers'

describe.skipIf(process.env.STARDRAFT_PERF !== '1')('v0.4 performance baseline (STARDRAFT_PERF=1)', () => {
  it('lists settings, relationships, timeline and reverse lookup within 500ms at baseline scale', () => {
    const testDb = createTestDatabase()
    try {
      const t = Date.now()
      const tree = createWork(testDb.db, { title: '设定基准', genre: null, synopsis: '', targetWords: null }, t)
      const workId = tree.work.id
      const volumeId = tree.volumes[0]!.id
      const chapterIds: string[] = [tree.activeChapterId!]
      const entityIds: string[] = []
      const characterIds: string[] = []
      const eventIds: string[] = []
      testDb.db.transaction((tx) => {
        for (let index = 1; index < 500; index += 1) {
          const id = randomUUID()
          chapterIds.push(id)
          tx.insert(schema.chapters)
            .values({ id, volumeId, title: `第${index + 1}章`, contentJson: '{"type":"doc","content":[]}', wordCount: 0, sortOrder: index, createdAt: t, updatedAt: t })
            .run()
        }
        for (let index = 0; index < 500; index += 1) {
          const id = randomUUID()
          const type = index < 250 ? 'character' : 'location'
          entityIds.push(id)
          if (type === 'character') characterIds.push(id)
          tx.insert(schema.settingEntities)
            .values({ id, workId, type, name: `${index < 250 ? '人物' : '地点'}${index}`, summary: '摘要', details: '详细描述', createdAt: t + index, updatedAt: t + index })
            .run()
          tx.insert(schema.settingEntityAliases).values({ entityId: id, alias: `别名${index}`, sortOrder: 0 }).run()
          tx.insert(schema.settingEntityTags).values({ entityId: id, tag: index % 3 === 0 ? '主角' : '地理', sortOrder: 0 }).run()
        }
        for (let index = 0; index < 500; index += 1) {
          const a = characterIds[index % characterIds.length]!
          const b = characterIds[(index * 7 + 1) % characterIds.length]!
          if (a === b) continue
          const [low, high] = a < b ? [a, b] : [b, a]
          tx.insert(schema.characterRelationships)
            .values({ id: randomUUID(), workId, characterLowId: low, characterHighId: high, name: `关系${index}`, description: '说明', createdAt: t + index, updatedAt: t + index })
            .run()
        }
        for (let index = 0; index < 500; index += 1) {
          const id = randomUUID()
          eventIds.push(id)
          tx.insert(schema.timelineEvents)
            .values({ id, workId, title: `事件${index}`, timeLabel: `阶段${index % 10}`, description: '描述', sortOrder: index, createdAt: t + index, updatedAt: t + index })
            .run()
        }
        for (let index = 0; index < 1000; index += 1) {
          const entityIndex = index % 500
          const slot = Math.floor(index / 500)
          tx.insert(schema.settingEntityChapters)
            .values({ entityId: entityIds[entityIndex]!, chapterId: chapterIds[(entityIndex * 2 + slot) % chapterIds.length]! })
            .run()
        }
        for (let index = 0; index < 1000; index += 1) {
          const eventIndex = index % 500
          const slot = Math.floor(index / 500)
          tx.insert(schema.timelineEventChapters)
            .values({ eventId: eventIds[eventIndex]!, chapterId: chapterIds[(eventIndex * 2 + slot) % chapterIds.length]! })
            .run()
        }
      })

      const measure = <T>(name: string, fn: () => T): { result: T; ms: number } => {
        const start = performance.now()
        const result = fn()
        return { result, ms: Math.round((performance.now() - start) * 10) / 10 }
      }
      const allEntities = measure('listEntities', () => listSettingEntities(testDb.db, workId))
      const filtered = measure('filterEntities', () =>
        allEntities.result.filter((entity) => entity.type === 'character' && entity.tags.includes('主角') && entity.name.includes('人物')),
      )
      const relationships = measure('listRelationships', () => listCharacterRelationships(testDb.db, workId))
      const timeline = measure('listTimeline', () => listTimelineEvents(testDb.db, workId))
      const lookup = measure('listForChapter', () => listSettingLibraryForChapter(testDb.db, chapterIds[0]!))
      const created = measure('createEntity', () =>
        createSettingEntity(testDb.db, { workId, type: 'item', name: '基准新增', aliases: [], tags: [], summary: '', details: '', chapterIds: [] }, t + 1000),
      )
      const reordered = measure('reorderTimeline', () => reorderTimelineEvents(testDb.db, workId, [...eventIds].reverse(), t + 1001))
      console.log(
        JSON.stringify({
          benchmark: 'v0.4 settings / 500 entities / 500 relationships / 500 events / 2000 links / 500 chapters',
          listEntitiesMs: allEntities.ms,
          filterEntitiesMs: filtered.ms,
          listRelationshipsMs: relationships.ms,
          listTimelineMs: timeline.ms,
          listForChapterMs: lookup.ms,
          createEntityMs: created.ms,
          reorderTimelineMs: reordered.ms,
          counts: {
            entities: allEntities.result.length,
            relationships: relationships.result.length,
            events: timeline.result.length,
            lookupEntities: lookup.result.entities.length,
            lookupEvents: lookup.result.timelineEvents.length,
          },
        }),
      )
      expect(allEntities.result).toHaveLength(500)
      expect(relationships.result).toHaveLength(500)
      expect(timeline.result).toHaveLength(500)
      expect(reordered.result[0]?.id).toBe(eventIds[eventIds.length - 1])
      for (const ms of [allEntities.ms, filtered.ms, relationships.ms, timeline.ms, lookup.ms, created.ms, reordered.ms]) {
        expect(ms).toBeLessThan(500)
      }
    } finally {
      testDb.close()
    }
  }, 180_000)
})
