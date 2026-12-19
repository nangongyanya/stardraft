/**
 * Pure writing-statistics view builder for v0.5 (tech.md §4.1).
 *
 * No IO, no clock access except the optional local-day fallback for `today`,
 * and no mutation of the input arrays. All calendar arithmetic uses UTC parts.
 *
 * `buildWritingStatsView(input)` takes:
 *   - `today`: the caller's local day key (`YYYY-MM-DD`), normally `localDayKey(nowMs)`.
 *     When omitted, `nowMs` is used to derive it with `localDayKey`.
 *   - `anchorDay`: selected day (`null`/omitted means today). Must be valid and not future.
 *   - `dailyStats`: `{day, wordsDelta}[]`; missing days are 0, negative values are kept.
 *   - `goalHistory`: `{day, goal: number | null}[]`; a later row on the same day wins and
 *     a null goal clears the goal from that day onward.
 *   - `historyStartDay`: days before it have goal status `unrecorded`.
 *
 * It returns `WritingStatsView` and throws `WritingStatsValidationError`
 * (`code === 'VALIDATION_FAILED'`) for an invalid `today`, `historyStartDay` or
 * `anchorDay`; a future anchor is rejected as well.
 */

import { localDayKey } from './local-day'

export type GoalStatus = 'unrecorded' | 'unset' | 'set'

export interface DailyStatInput {
  day: string
  wordsDelta: number
}

export interface GoalHistoryInput {
  day: string
  goal: number | null
}

export interface WritingStatsInput {
  /** Used only to derive `today` when `today` is not supplied. */
  nowMs?: number
  /** Local calendar day key. Callers should pass `localDayKey(nowMs)`. */
  today?: string
  /** Selected calendar day; `null` or omitted selects `today`. */
  anchorDay?: string | null
  dailyStats: readonly DailyStatInput[]
  goalHistory: readonly GoalHistoryInput[]
  historyStartDay: string
}

export interface WritingStatsOverview {
  todayDelta: number
  currentWeekNet: number
  currentMonthNet: number
  streakDays: number
  countingFromYesterday: boolean
}

export interface ResolvedGoal {
  goalStatus: GoalStatus
  goal: number | null
}

export interface WritingStatsCalendarDay {
  day: string
  delta: number
  goalStatus: GoalStatus
  goal: number | null
  /** `null` means there is no goal to judge (unrecorded, unset or a future day). */
  achieved: boolean | null
  isToday: boolean
  isFuture: boolean
}

export interface WritingStatsCalendar {
  year: number
  month: number
  days: WritingStatsCalendarDay[]
}

export interface WritingStatsPeriodSummary {
  startDay: string
  endDay: string
  net: number
  elapsedDays: number
  averagePerDay: number
  goalDays: number
  achievedDays: number
}

export interface WritingStatsDaySummary {
  day: string
  delta: number
  goalStatus: GoalStatus
  goal: number | null
  goalSet: boolean
  /** `null` means there is no goal to judge (unrecorded or unset). */
  achieved: boolean | null
  isToday: boolean
  isFuture: boolean
}

export interface WritingStatsView {
  today: string
  anchorDay: string
  overview: WritingStatsOverview
  calendar: WritingStatsCalendar
  selected: {
    day: WritingStatsDaySummary
    week: WritingStatsPeriodSummary
    month: WritingStatsPeriodSummary
  }
}

/** Validation failure raised by the pure stats core; main maps it to `VALIDATION_FAILED`. */
export class WritingStatsValidationError extends Error {
  readonly code = 'VALIDATION_FAILED' as const

  constructor(message: string) {
    super(message)
    this.name = 'WritingStatsValidationError'
  }
}

export interface DayParts {
  year: number
  month: number
  day: number
}

const DAY_KEY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/
const DAY_MS = 86_400_000

function pad(value: number, width: number): string {
  return String(value).padStart(width, '0')
}

function dayKeyFromParts(year: number, month: number, day: number): string {
  return `${pad(year, 4)}-${pad(month, 2)}-${pad(day, 2)}`
}

function utcMillis(parts: DayParts): number {
  const date = new Date(0)
  date.setUTCHours(0, 0, 0, 0)
  date.setUTCFullYear(parts.year, parts.month - 1, parts.day)
  return date.getTime()
}

/** Parse a strict `YYYY-MM-DD` key into real calendar parts, or return null. */
export function parseDayKey(day: string): DayParts | null {
  const match = DAY_KEY_PATTERN.exec(day)
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const dayOfMonth = Number(match[3])
  if (year < 1 || year > 9999 || month < 1 || month > 12 || dayOfMonth < 1 || dayOfMonth > 31) {
    return null
  }
  const parts = { year, month, day: dayOfMonth }
  const date = new Date(utcMillis(parts))
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== dayOfMonth
  ) {
    return null
  }
  return parts
}

/** True only for a real calendar day in the supported `YYYY-MM-DD` range. */
export function isValidDayKey(day: string): day is string {
  return parseDayKey(day) !== null
}

function requireDay(day: string, label: string): DayParts {
  const parts = typeof day === 'string' ? parseDayKey(day) : null
  if (parts === null) {
    throw new WritingStatsValidationError(`${label} 必须是有效的 YYYY-MM-DD 日期`)
  }
  return parts
}

/** Format validated year/month/day numbers as a day key. */
export function formatDayKey(year: number, month: number, day: number): string {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) {
    throw new RangeError('year, month and day must be integers')
  }
  const key = dayKeyFromParts(year, month, day)
  if (!isValidDayKey(key)) throw new RangeError(`${key} is not a valid calendar day`)
  return key
}

/** Add whole days to a day key using UTC calendar arithmetic only. */
export function addDays(day: string, n: number): string {
  const parts = requireDay(day, 'day')
  if (!Number.isSafeInteger(n)) throw new RangeError('n must be a safe integer')
  const date = new Date(utcMillis(parts) + n * DAY_MS)
  if (Number.isNaN(date.getTime())) throw new RangeError('resulting day is outside the supported range')
  const year = date.getUTCFullYear()
  if (year < 1 || year > 9999) throw new RangeError('resulting day is outside the supported range')
  return dayKeyFromParts(year, date.getUTCMonth() + 1, date.getUTCDate())
}

/** Day of week for a day key: 0 = Sunday, 1 = Monday, ... 6 = Saturday. */
export function weekday(day: string): number {
  return new Date(utcMillis(requireDay(day, 'day'))).getUTCDay()
}

/** Number of days in a 1-based month. */
export function daysInMonth(year: number, month: number): number {
  if (!Number.isInteger(year) || year < 1 || year > 9999) {
    throw new RangeError('year must be an integer between 1 and 9999')
  }
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    throw new RangeError('month must be an integer between 1 and 12')
  }
  const date = new Date(0)
  date.setUTCHours(0, 0, 0, 0)
  date.setUTCFullYear(year, month, 0)
  return date.getUTCDate()
}

/** Monday of the week containing `day`. */
export function weekStart(day: string): string {
  const offset = (weekday(day) + 6) % 7
  return addDays(day, -offset)
}

/** First day of the month containing `day`. */
export function monthStart(day: string): string {
  const parts = requireDay(day, 'day')
  return dayKeyFromParts(parts.year, parts.month, 1)
}

/** Last day of the month containing `day`. */
export function monthEnd(day: string): string {
  const parts = requireDay(day, 'day')
  return dayKeyFromParts(parts.year, parts.month, daysInMonth(parts.year, parts.month))
}

/** Signed number of calendar days from `startDay` to `endDay` (end - start). */
export function daysBetween(startDay: string, endDay: string): number {
  const start = requireDay(startDay, 'startDay')
  const end = requireDay(endDay, 'endDay')
  return Math.round((utcMillis(end) - utcMillis(start)) / DAY_MS)
}

function isSupportedGoal(goal: number | null): goal is number | null {
  return goal === null || (Number.isInteger(goal) && goal > 0)
}

/**
 * Resolve the goal applicable on `day` from effective-day snapshots.
 * - `day < historyStartDay` -> `{goalStatus:'unrecorded', goal:null}`.
 * - No row up to `day`, or the latest row's goal is null -> `{goalStatus:'unset', goal:null}`.
 * - Otherwise `{goalStatus:'set', goal}`.
 * Rows after `day` are ignored. For duplicate rows on the same day, the later array entry wins.
 */
export function resolveGoalForDay(
  day: string,
  historyStartDay: string,
  goalHistory: readonly GoalHistoryInput[],
): ResolvedGoal {
  requireDay(day, 'day')
  requireDay(historyStartDay, 'historyStartDay')
  if (day < historyStartDay) return { goalStatus: 'unrecorded', goal: null }

  let bestDay = ''
  let bestGoal: number | null = null
  let found = false
  for (const row of goalHistory) {
    if (typeof row.day !== 'string' || !isValidDayKey(row.day)) continue
    if (row.day < historyStartDay) continue
    if (row.day > day) continue
    if (!isSupportedGoal(row.goal)) continue
    if (!found || row.day >= bestDay) {
      found = true
      bestDay = row.day
      bestGoal = row.goal
    }
  }

  if (!found || bestGoal === null) return { goalStatus: 'unset', goal: null }
  return { goalStatus: 'set', goal: bestGoal }
}

/**
 * Build the complete read-only statistics view. See the module comment for the input contract.
 */
export function buildWritingStatsView(input: WritingStatsInput): WritingStatsView {
  const today = input.today ?? (input.nowMs !== undefined ? localDayKey(input.nowMs) : null)
  if (today === null) {
    throw new WritingStatsValidationError('必须提供 today 或 nowMs')
  }
  requireDay(today, 'today')
  requireDay(input.historyStartDay, 'historyStartDay')

  const anchorDay = input.anchorDay == null ? today : input.anchorDay
  requireDay(anchorDay, 'anchorDay')
  if (anchorDay > today) {
    throw new WritingStatsValidationError('anchorDay 不能晚于今天')
  }

  const deltaByDay = new Map<string, number>()
  for (const row of input.dailyStats) {
    if (typeof row.day !== 'string' || !isValidDayKey(row.day)) continue
    if (typeof row.wordsDelta !== 'number' || !Number.isFinite(row.wordsDelta)) continue
    // Mirrors tech.md's `dailyStats.find(day)` rule: the first row for a day wins.
    if (!deltaByDay.has(row.day)) deltaByDay.set(row.day, row.wordsDelta)
  }
  const delta = (day: string): number => deltaByDay.get(day) ?? 0

  const sumDays = (startDay: string, endDay: string): number => {
    if (startDay > endDay) return 0
    let total = 0
    let day = startDay
    for (;;) {
      total += delta(day)
      if (day >= endDay) break
      day = addDays(day, 1)
    }
    return total
  }

  const todayDelta = delta(today)
  const currentWeekNet = sumDays(weekStart(today), today)
  const currentMonthNet = sumDays(monthStart(today), today)

  const startCursor = todayDelta > 0 ? today : addDays(today, -1)
  let cursor = startCursor
  let streakDays = 0
  while (delta(cursor) > 0) {
    streakDays += 1
    cursor = addDays(cursor, -1)
  }
  const countingFromYesterday = todayDelta <= 0 && streakDays > 0

  const summarizePeriod = (startDay: string, endDay: string): WritingStatsPeriodSummary => {
    let net = 0
    let elapsedDays = 0
    let goalDays = 0
    let achievedDays = 0
    let day = startDay
    for (;;) {
      const dayDelta = delta(day)
      net += dayDelta
      elapsedDays += 1
      const resolved = resolveGoalForDay(day, input.historyStartDay, input.goalHistory)
      if (resolved.goalStatus === 'set' && resolved.goal !== null) {
        goalDays += 1
        if (dayDelta >= resolved.goal) achievedDays += 1
      }
      if (day >= endDay) break
      day = addDays(day, 1)
    }
    return {
      startDay,
      endDay,
      net,
      elapsedDays,
      averagePerDay: net / elapsedDays,
      goalDays,
      achievedDays,
    }
  }

  const anchorWeekStart = weekStart(anchorDay)
  const anchorWeekEnd = addDays(anchorWeekStart, 6)
  const weekEnd = anchorWeekEnd < today ? anchorWeekEnd : today

  const anchorMonthStart = monthStart(anchorDay)
  const anchorMonthEnd = monthEnd(anchorDay)
  const monthEndDay = anchorMonthEnd < today ? anchorMonthEnd : today

  const anchorGoal = resolveGoalForDay(anchorDay, input.historyStartDay, input.goalHistory)
  const anchorDelta = delta(anchorDay)
  const goalSet = anchorGoal.goalStatus === 'set'
  const selectedDay: WritingStatsDaySummary = {
    day: anchorDay,
    delta: anchorDelta,
    goalStatus: anchorGoal.goalStatus,
    goal: anchorGoal.goal,
    goalSet,
    achieved: goalSet && anchorGoal.goal !== null ? anchorDelta >= anchorGoal.goal : null,
    isToday: anchorDay === today,
    isFuture: false,
  }

  const anchorParts = requireDay(anchorDay, 'anchorDay')
  const lastDayOfAnchorMonth = daysInMonth(anchorParts.year, anchorParts.month)
  const calendarDays: WritingStatsCalendarDay[] = []
  for (let dayOfMonth = 1; dayOfMonth <= lastDayOfAnchorMonth; dayOfMonth += 1) {
    const day = dayKeyFromParts(anchorParts.year, anchorParts.month, dayOfMonth)
    const isFuture = day > today
    const isToday = day === today
    const dayDelta = isFuture ? 0 : delta(day)
    const resolved = resolveGoalForDay(day, input.historyStartDay, input.goalHistory)
    calendarDays.push({
      day,
      delta: dayDelta,
      goalStatus: resolved.goalStatus,
      goal: resolved.goal,
      achieved:
        isFuture || resolved.goalStatus !== 'set' || resolved.goal === null
          ? null
          : dayDelta >= resolved.goal,
      isToday,
      isFuture,
    })
  }

  return {
    today,
    anchorDay,
    overview: {
      todayDelta,
      currentWeekNet,
      currentMonthNet,
      streakDays,
      countingFromYesterday,
    },
    calendar: {
      year: anchorParts.year,
      month: anchorParts.month,
      days: calendarDays,
    },
    selected: {
      day: selectedDay,
      week: summarizePeriod(anchorWeekStart, weekEnd),
      month: summarizePeriod(anchorMonthStart, monthEndDay),
    },
  }
}
