import { eq, sql } from 'drizzle-orm'
import type { TodayStats } from '@shared/types'
import { localDayKey } from '@core/local-day'
import * as schema from '../db/schema'
import type { Db } from '../db/repositories'

export function getTodayStats(db: Db, nowMs: number): TodayStats {
  const day = localDayKey(nowMs)
  const row = db
    .select({ wordsDelta: schema.dailyStats.wordsDelta })
    .from(schema.dailyStats)
    .where(eq(schema.dailyStats.day, day))
    .get()

  return { day, words: row?.wordsDelta ?? 0 }
}

/**
 * Apply a net word delta for the local day containing nowMs. Positive deltas
 * come from saves; negative deltas come from deleting saved content.
 */
export function addDailyWordsDelta(db: Db, delta: number, nowMs: number): void {
  if (delta === 0) return

  const day = localDayKey(nowMs)
  db.insert(schema.dailyStats)
    .values({ day, wordsDelta: delta, updatedAt: nowMs })
    .onConflictDoUpdate({
      target: schema.dailyStats.day,
      set: {
        wordsDelta: sql`${schema.dailyStats.wordsDelta} + ${delta}`,
        updatedAt: nowMs,
      },
    })
    .run()
}
