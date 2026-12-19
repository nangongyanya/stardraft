import { asc } from 'drizzle-orm'
import {
  WritingStatsValidationError,
  buildWritingStatsView,
  type WritingStatsView as CoreWritingStatsView,
} from '@core/writing-stats'
import { localDayKey } from '@core/local-day'
import type { WritingStatsView } from '@shared/types'
import * as schema from '../db/schema'
import type { Db } from '../db/repositories'
import { AppError, asPersistence, validation } from '../errors'
import { getDailyGoalHistoryStartDay } from './settings'

function toSharedView(core: CoreWritingStatsView): WritingStatsView {
  const selectedDay = core.calendar.days.find((item) => item.day === core.anchorDay)
  if (selectedDay === undefined) {
    throw new AppError('PERSISTENCE_FAILED', '写作统计日期数据不一致。')
  }
  return {
    today: core.today,
    overview: core.overview,
    calendar: core.calendar,
    selected: {
      day: selectedDay,
      week: core.selected.week,
      month: core.selected.month,
    },
  }
}

export function getWritingStats(
  db: Db,
  anchorDay: string | null,
  nowMs: number,
): WritingStatsView {
  return asPersistence(() => {
    const startDay = getDailyGoalHistoryStartDay(db)
    if (startDay === null) {
      throw new AppError('PERSISTENCE_FAILED', '每日目标历史尚未初始化，请重启应用后重试。')
    }
    const dailyStats = db
      .select({ day: schema.dailyStats.day, wordsDelta: schema.dailyStats.wordsDelta })
      .from(schema.dailyStats)
      .orderBy(asc(schema.dailyStats.day))
      .all()
    const goalHistory = db
      .select({ day: schema.dailyGoalHistory.day, goal: schema.dailyGoalHistory.goal })
      .from(schema.dailyGoalHistory)
      .orderBy(asc(schema.dailyGoalHistory.day))
      .all()
    try {
      const core = buildWritingStatsView({
        nowMs,
        today: localDayKey(nowMs),
        anchorDay,
        dailyStats,
        goalHistory,
        historyStartDay: startDay,
      })
      return toSharedView(core)
    } catch (error) {
      if (error instanceof WritingStatsValidationError) {
        throw validation(error.message, { anchorDay: error.message })
      }
      throw error
    }
  })
}
