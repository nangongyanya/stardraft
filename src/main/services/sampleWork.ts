import { randomUUID } from 'node:crypto'
import { cloneSampleWork, type SampleWork } from '@core/sample-work'
import { countDoc } from '@core/word-count'
import type { WorkTree } from '@shared/types'
import * as schema from '../db/schema'
import { getWorkTree, type Db } from '../db/repositories'
import { asPersistence, notFound } from '../errors'
import { addDailyWordsDelta } from './stats'
import { markWorkSearchDirty } from './search'

/** Read-only bundled data: this function never opens or writes the database. */
export function getSampleWork(): SampleWork {
  return cloneSampleWork()
}

export function createWorkFromSample(db: Db, nowMs: number): WorkTree {
  const sample = cloneSampleWork()
  const workId = randomUUID()
  const volumeId = randomUUID()
  const chapterIds = sample.chapters.map(() => randomUUID())
  const wordCounts = sample.chapters.map((chapter) => countDoc(chapter.content))

  asPersistence(() => {
    db.transaction((tx) => {
      tx.insert(schema.works)
        .values({
          id: workId,
          title: `${sample.title}（我的副本）`,
          genre: sample.genre,
          synopsis: sample.synopsis,
          targetWords: null,
          outline: sample.workOutline,
          createdAt: nowMs,
          updatedAt: nowMs,
        })
        .run()
      tx.insert(schema.volumes)
        .values({ id: volumeId, workId, title: sample.volumeTitle, sortOrder: 0, createdAt: nowMs, updatedAt: nowMs })
        .run()
      sample.chapters.forEach((chapter, index) => {
        tx.insert(schema.chapters)
          .values({
            id: chapterIds[index]!,
            volumeId,
            title: chapter.title,
            contentJson: JSON.stringify(chapter.content),
            wordCount: wordCounts[index]!,
            sortOrder: index,
            outline: chapter.outline,
            createdAt: nowMs,
            updatedAt: nowMs,
          })
          .run()
      })
      tx.insert(schema.workState).values({ workId, lastChapterId: chapterIds[0]! }).run()
      for (const seed of sample.settings) {
        const entityId = randomUUID()
        tx.insert(schema.settingEntities)
          .values({ id: entityId, workId, type: seed.type, name: seed.name, summary: seed.summary, details: seed.details, createdAt: nowMs, updatedAt: nowMs })
          .run()
        Array.from(new Set(seed.aliases)).forEach((alias, index) => {
          tx.insert(schema.settingEntityAliases).values({ entityId, alias, sortOrder: index }).run()
        })
        Array.from(new Set(seed.tags)).forEach((tag, index) => {
          tx.insert(schema.settingEntityTags).values({ entityId, tag, sortOrder: index }).run()
        })
      }
      const totalWords = wordCounts.reduce((sum, count) => sum + count, 0)
      if (totalWords > 0) addDailyWordsDelta(tx, totalWords, nowMs)
      markWorkSearchDirty(tx, workId)
    })
  })

  const tree = getWorkTree(db, workId)
  if (tree === null) throw notFound('示例副本创建后无法读取。')
  return tree
}
