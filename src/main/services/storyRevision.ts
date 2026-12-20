import { eq, sql } from 'drizzle-orm'
import * as schema from '../db/schema'
import type { Db } from '../db/repositories'

/** Single writer helper for the Story Bible canon revision. Call inside the same transaction as the change. */
export function bumpStoryRevision(db: Db, workId: string, now: number): void {
  db.insert(schema.storyWorkRevisions)
    .values({ workId, revision: 1, updatedAt: now })
    .onConflictDoUpdate({
      target: schema.storyWorkRevisions.workId,
      set: { revision: sql`${schema.storyWorkRevisions.revision} + 1`, updatedAt: now },
    })
    .run()
}

export function getStoryRevision(db: Db, workId: string): number {
  return db.select({ revision: schema.storyWorkRevisions.revision }).from(schema.storyWorkRevisions).where(eq(schema.storyWorkRevisions.workId, workId)).get()?.revision ?? 0
}
