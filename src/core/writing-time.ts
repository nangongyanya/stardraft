/**
 * 写作时长的段封存与汇总（v1.6 tech §3.2）。
 *
 * 只吃 `writing_sessions` 明细行，**不存在第二份聚合数据**（T-4）：
 * 今日 / 本周 / 本月 / 平均 / 段数 / 最长一段 / 按作品排行全部在这里从明细算。
 */
import { localDayKey } from './local-day'

export interface WritingSegmentInput {
  readonly id: string
  readonly workId: string
  readonly chapterId: string | null
  readonly startedAt: number
  readonly endedAt: number | null
  readonly effectiveSeconds: number
  readonly netChars: number
}

export interface WritingSessionRowLike extends WritingSegmentInput {
  readonly hudSessionId: string
  readonly day: string
  readonly updatedAt: number
}

export interface SealSegmentInput {
  readonly id: string
  readonly hudSessionId: string
  readonly workId: string
  readonly chapterId: string | null
  readonly startedAt: number
  readonly effectiveMs: number
  readonly netChars: number
  readonly nowMs: number
}

/** 由内存里的段状态产出可直接写库的一行。`day` 取段**起点**所在本地日。 */
export function sealSegment(input: SealSegmentInput): WritingSessionRowLike {
  return {
    id: input.id,
    hudSessionId: input.hudSessionId,
    workId: input.workId,
    chapterId: input.chapterId,
    day: localDayKey(input.startedAt),
    startedAt: input.startedAt,
    endedAt: input.nowMs,
    effectiveSeconds: Math.max(0, Math.floor(input.effectiveMs / 1000)),
    netChars: input.netChars,
    updatedAt: input.nowMs,
  }
}

/** 段的展示时长：秒 → 「1 小时 12 分」「3 分」「不到 1 分」。 */
export function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds))
  if (safe < 60) {
    return safe === 0 ? '0 分' : '不到 1 分'
  }
  const minutes = Math.floor(safe / 60)
  const hours = Math.floor(minutes / 60)
  const restMinutes = minutes % 60
  if (hours === 0) {
    return `${restMinutes} 分`
  }
  return restMinutes === 0 ? `${hours} 小时` : `${hours} 小时 ${restMinutes} 分`
}

/** 速率展示：null → 「—」；负数用 U+2212 而不是连字符。 */
export function formatRate(rate: number | null): string {
  if (rate === null) {
    return '—'
  }
  if (rate < 0) {
    return `−${Math.abs(rate)} 字/分`
  }
  return `${rate} 字/分`
}

export interface WorkTimeEntry {
  readonly workId: string
  readonly seconds: number
  readonly segments: number
}

export interface DayTimeEntry {
  readonly day: string
  readonly seconds: number
  readonly netChars: number
  readonly segments: number
  readonly longestSeconds: number
}

export interface WritingTimeSummary {
  /** 今日有效时长（秒）。 */
  readonly todaySeconds: number
  readonly todayNetChars: number
  readonly todaySegments: number
  /** 本周（周一起）与本月。 */
  readonly weekSeconds: number
  readonly monthSeconds: number
  /** 有记录的天数（不含 0 秒的空记录）。 */
  readonly activeDays: number
  /** 平均每日时长（秒，按有记录的天数取整）。 */
  readonly averageSecondsPerActiveDay: number
  /** 全部记录里最长的一段。 */
  readonly longestSeconds: number
  readonly totalSegments: number
  /** 按日聚合（升序），供月历使用。 */
  readonly byDay: readonly DayTimeEntry[]
  /** 按作品排行（时长降序，最多 10 条）。 */
  readonly byWork: readonly WorkTimeEntry[]
  /** 全部记录的最早一天，供「清空」确认与空态文案使用。 */
  readonly firstDay: string | null
}

/** 周一起算的本地周首日 key。 */
export function weekStartDay(anchorDay: string): string {
  const [y, m, d] = anchorDay.split('-').map((part) => Number.parseInt(part, 10))
  const date = new Date(y, m - 1, d)
  const weekday = (date.getDay() + 6) % 7 // 周一=0 … 周日=6
  date.setDate(date.getDate() - weekday)
  return localDayKey(date.getTime())
}

export function monthStartDay(anchorDay: string): string {
  return `${anchorDay.slice(0, 7)}-01`
}

export function summarizeWritingTime(
  rows: readonly WritingSessionRowLike[],
  anchorDay: string,
): WritingTimeSummary {
  const weekStart = weekStartDay(anchorDay)
  const monthStart = monthStartDay(anchorDay)

  const dayMap = new Map<string, { seconds: number; netChars: number; segments: number; longest: number }>()
  const workMap = new Map<string, { seconds: number; segments: number }>()
  let longestSeconds = 0

  for (const row of rows) {
    const seconds = Math.max(0, row.effectiveSeconds)
    const dayBucket = dayMap.get(row.day) ?? { seconds: 0, netChars: 0, segments: 0, longest: 0 }
    dayBucket.seconds += seconds
    dayBucket.netChars += row.netChars
    dayBucket.segments += 1
    dayBucket.longest = Math.max(dayBucket.longest, seconds)
    dayMap.set(row.day, dayBucket)

    const workBucket = workMap.get(row.workId) ?? { seconds: 0, segments: 0 }
    workBucket.seconds += seconds
    workBucket.segments += 1
    workMap.set(row.workId, workBucket)

    longestSeconds = Math.max(longestSeconds, seconds)
  }

  const byDay: DayTimeEntry[] = [...dayMap.entries()]
    .map(([day, bucket]) => ({
      day,
      seconds: bucket.seconds,
      netChars: bucket.netChars,
      segments: bucket.segments,
      longestSeconds: bucket.longest,
    }))
    .sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0))

  const activeDays = byDay.filter((entry) => entry.seconds > 0).length
  const totalSeconds = byDay.reduce((sum, entry) => sum + entry.seconds, 0)
  const today = byDay.find((entry) => entry.day === anchorDay)
  const weekSeconds = byDay.filter((entry) => entry.day >= weekStart && entry.day <= anchorDay).reduce((sum, entry) => sum + entry.seconds, 0)
  const monthSeconds = byDay
    .filter((entry) => entry.day >= monthStart && entry.day <= anchorDay)
    .reduce((sum, entry) => sum + entry.seconds, 0)

  const byWork: WorkTimeEntry[] = [...workMap.entries()]
    .map(([workId, bucket]) => ({ workId, seconds: bucket.seconds, segments: bucket.segments }))
    .sort((a, b) => b.seconds - a.seconds || (a.workId < b.workId ? -1 : 1))
    .slice(0, 10)

  return {
    todaySeconds: today?.seconds ?? 0,
    todayNetChars: today?.netChars ?? 0,
    todaySegments: today?.segments ?? 0,
    weekSeconds,
    monthSeconds,
    activeDays,
    averageSecondsPerActiveDay: activeDays === 0 ? 0 : Math.round(totalSeconds / activeDays),
    longestSeconds,
    totalSegments: rows.length,
    byDay,
    byWork,
    firstDay: byDay.length === 0 ? null : byDay[0].day,
  }
}
