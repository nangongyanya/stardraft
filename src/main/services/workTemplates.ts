import { randomUUID } from 'node:crypto'
import { EMPTY_DOC_JSON } from '@core/document'
import { getWorkTemplate } from '@core/work-templates'
import type { WorkInput, WorkTemplateId, WorkTree } from '@shared/types'
import * as schema from '../db/schema'
import { getWorkTree, type Db } from '../db/repositories'
import { asPersistence, notFound, validation } from '../errors'
import { markWorkSearchDirty } from './search'

export function createWorkFromTemplate(
  db: Db,
  input: WorkInput,
  templateId: WorkTemplateId,
  nowMs: number,
): WorkTree {
  const template = getWorkTemplate(templateId)
  if (template === undefined) throw validation('所选开书模板不存在。')
  const workId = randomUUID()
  asPersistence(() => {
    db.transaction((tx) => {
      tx.insert(schema.works)
        .values({
          id: workId,
          title: input.title,
          genre: input.genre,
          synopsis: input.synopsis,
          targetWords: input.targetWords,
          outline: template.workOutline,
          createdAt: nowMs,
          updatedAt: nowMs,
        })
        .run()

      let firstChapterId: string | null = null
      template.volumes.forEach((volume, volumeIndex) => {
        const volumeId = randomUUID()
        tx.insert(schema.volumes)
          .values({
            id: volumeId,
            workId,
            title: volume.title,
            sortOrder: volumeIndex,
            createdAt: nowMs,
            updatedAt: nowMs,
          })
          .run()
        volume.chapters.forEach((chapter, chapterIndex) => {
          const chapterId = randomUUID()
          if (firstChapterId === null) firstChapterId = chapterId
          tx.insert(schema.chapters)
            .values({
              id: chapterId,
              volumeId,
              title: chapter.title,
              contentJson: EMPTY_DOC_JSON,
              wordCount: 0,
              sortOrder: chapterIndex,
              outline: chapter.outline ?? '',
              createdAt: nowMs,
              updatedAt: nowMs,
            })
            .run()
        })
      })
      if (firstChapterId === null) throw validation('所选开书模板没有可用章节。')
      tx.insert(schema.workState).values({ workId, lastChapterId: firstChapterId }).run()

      for (const seed of template.settingSeeds) {
        const entityId = randomUUID()
        tx.insert(schema.settingEntities)
          .values({
            id: entityId,
            workId,
            type: seed.type,
            name: seed.name,
            summary: seed.summary,
            details: seed.details,
            createdAt: nowMs,
            updatedAt: nowMs,
          })
          .run()
        Array.from(new Set(seed.aliases ?? [])).forEach((alias, index) => {
          tx.insert(schema.settingEntityAliases)
            .values({ entityId, alias, sortOrder: index })
            .run()
        })
        Array.from(new Set(seed.tags ?? [])).forEach((tag, index) => {
          tx.insert(schema.settingEntityTags)
            .values({ entityId, tag, sortOrder: index })
            .run()
        })
      }
      markWorkSearchDirty(tx, workId)
    })
  })
  const tree = getWorkTree(db, workId)
  if (tree === null) throw notFound('作品创建后无法读取。')
  return tree
}
