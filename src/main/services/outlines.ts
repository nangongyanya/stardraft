import { and, eq, isNull } from 'drizzle-orm'
import type { ChapterStatus, WorkTree } from '@shared/types'
import { chapterStatusSchema } from '@shared/schemas'
import * as schema from '../db/schema'
import { getChapterWorkId, getWorkTree, type Db } from '../db/repositories'
import { AppError, asPersistence, conflict, notFound } from '../errors'
import { markChapterSearchDirty, markWorkOutlineSearchDirty } from './search'

function readTreeOrThrow(db: Db, workId: string): WorkTree {
  const tree = getWorkTree(db, workId)
  if (tree === null) throw notFound('作品不存在或已被删除。')
  return tree
}

export function saveWorkOutline(
  db: Db,
  workId: string,
  text: string,
  nowMs: number,
  expectedText?: string,
): WorkTree {
  asPersistence(() => {
    db.transaction((tx) => {
      const work = tx
        .select({ id: schema.works.id, outline: schema.works.outline })
        .from(schema.works)
        .where(and(eq(schema.works.id, workId), isNull(schema.works.deletedAt)))
        .get()
      if (work === undefined) throw notFound('作品不存在或已被删除。')
      if (expectedText !== undefined && work.outline !== expectedText) {
        throw conflict('这部大纲在别处刚被修改过，请重新加载后再保存。')
      }
      tx.update(schema.works)
        .set({ outline: text, updatedAt: nowMs })
        .where(eq(schema.works.id, workId))
        .run()
      markWorkOutlineSearchDirty(tx, workId)
    })
  })
  return readTreeOrThrow(db, workId)
}

export function saveChapterOutline(
  db: Db,
  chapterId: string,
  text: string,
  nowMs: number,
  expectedText?: string,
): WorkTree {
  const workId = asPersistence(() =>
    db.transaction((tx) => {
      const foundWorkId = getChapterWorkId(tx, chapterId)
      if (foundWorkId === null) throw notFound('章节不存在或已被删除。')
      if (expectedText !== undefined) {
        const chapter = tx
          .select({ outline: schema.chapters.outline })
          .from(schema.chapters)
          .where(eq(schema.chapters.id, chapterId))
          .get()
        if (chapter !== undefined && chapter.outline !== expectedText) {
          throw conflict('这部大纲在别处刚被修改过，请重新加载后再保存。')
        }
      }
      tx.update(schema.chapters)
        .set({ outline: text, updatedAt: nowMs })
        .where(eq(schema.chapters.id, chapterId))
        .run()
      tx.update(schema.works)
        .set({ updatedAt: nowMs })
        .where(eq(schema.works.id, foundWorkId))
        .run()
      markChapterSearchDirty(tx, [chapterId])
      return foundWorkId
    }),
  )
  return readTreeOrThrow(db, workId)
}

export function setChapterStatus(
  db: Db,
  chapterId: string,
  status: ChapterStatus,
  _nowMs: number,
): WorkTree {
  if (!chapterStatusSchema.safeParse(status).success) {
    throw new AppError('VALIDATION_FAILED', '章节状态无效。')
  }
  const workId = asPersistence(() =>
    db.transaction((tx) => {
      const foundWorkId = getChapterWorkId(tx, chapterId)
      if (foundWorkId === null) throw notFound('章节不存在或已被删除。')
      tx.update(schema.chapters)
        .set({ status })
        .where(eq(schema.chapters.id, chapterId))
        .run()
      return foundWorkId
    }),
  )
  return readTreeOrThrow(db, workId)
}
