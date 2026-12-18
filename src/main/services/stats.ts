import { eq } from 'drizzle-orm'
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
