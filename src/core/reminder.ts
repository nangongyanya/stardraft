/**
 * 每日提醒的时间计算（v1.6 tech §3.5 / PRD P-3）。
 *
 * 只回答「下一次该在什么时候响」与「这次该不该响」。
 * **不做系统级定时**：应用关闭就不会提醒，界面必须写明（design §5.1）。
 */
import { localDayKey } from './local-day'

export const WEEKDAY_LABELS = ['一', '二', '三', '四', '五', '六', '日'] as const

export interface ReminderConfig {
  readonly enabled: boolean
  /** 1 = 周一 … 7 = 周日。 */
  readonly weekdays: number[]
  /** 本地时间 HH:mm。 */
  readonly time: string
  /** 应用内提示音。 */
  readonly sound: boolean
}

export const DEFAULT_REMINDER_CONFIG: ReminderConfig = {
  enabled: false,
  weekdays: [1, 2, 3, 4, 5, 6, 7],
  time: '20:00',
  sound: true,
}

const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/

export function isValidReminderTime(time: string): boolean {
  return TIME_PATTERN.test(time)
}

export function parseReminderTime(time: string): { hour: number; minute: number } | null {
  const match = TIME_PATTERN.exec(time)
  if (match === null) {
    return null
  }
  return { hour: Number.parseInt(match[1]!, 10), minute: Number.parseInt(match[2]!, 10) }
}

/** `Date.getDay()`（周日=0）→ 提醒用的 1..7（周一=1）。只在这一处互转。 */
export function isoWeekday(date: Date): number {
  const day = date.getDay()
  return day === 0 ? 7 : day
}

/**
 * 从 `fromMs` 之后（严格大于）的下一次触发时刻；未启用、星期为空、时间非法返回 null。
 */
export function nextOccurrence(config: ReminderConfig, fromMs: number): number | null {
  if (!config.enabled || config.weekdays.length === 0) {
    return null
  }
  const parsed = parseReminderTime(config.time)
  if (parsed === null) {
    return null
  }
  for (let offset = 0; offset <= 7; offset += 1) {
    const base = new Date(fromMs)
    const candidate = new Date(
      base.getFullYear(),
      base.getMonth(),
      base.getDate() + offset,
      parsed.hour,
      parsed.minute,
      0,
      0,
    )
    if (candidate.getTime() <= fromMs) {
      continue
    }
    if (config.weekdays.includes(isoWeekday(candidate))) {
      return candidate.getTime()
    }
  }
  return null
}

/**
 * 这次轮询该不该响：已启用 + 今天在该星期集合里 + 已经到了今天的时刻 + 今天还没响过。
 * 用「今天是否已经响过」而不是「上一次触发时间相等」，避免休眠唤醒后漏响或连响。
 */
export function shouldFireReminder(
  config: ReminderConfig,
  nowMs: number,
  lastFiredDay: string | null,
): boolean {
  if (!config.enabled || config.weekdays.length === 0) {
    return false
  }
  const parsed = parseReminderTime(config.time)
  if (parsed === null) {
    return false
  }
  const now = new Date(nowMs)
  if (!config.weekdays.includes(isoWeekday(now))) {
    return false
  }
  const today = localDayKey(nowMs)
  if (lastFiredDay === today) {
    return false
  }
  const dueAt = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    parsed.hour,
    parsed.minute,
    0,
    0,
  ).getTime()
  return nowMs >= dueAt
}

/** 下一次提醒的可读文案：`今天 20:00` / `明天 20:00` / `周三 20:00`。 */
export function describeNextReminder(config: ReminderConfig, fromMs: number): string | null {
  const next = nextOccurrence(config, fromMs)
  if (next === null) {
    return null
  }
  const todayKey = localDayKey(fromMs)
  const nextKey = localDayKey(next)
  const time = config.time
  if (nextKey === todayKey) {
    return `今天 ${time}`
  }
  const tomorrow = localDayKey(fromMs + 86_400_000)
  if (nextKey === tomorrow) {
    return `明天 ${time}`
  }
  const weekday = isoWeekday(new Date(next))
  return `周${WEEKDAY_LABELS[weekday - 1]} ${time}`
}
