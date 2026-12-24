import { describe, expect, it } from 'vitest'
import {
  DEFAULT_REMINDER_CONFIG,
  describeNextReminder,
  isValidReminderTime,
  isoWeekday,
  nextOccurrence,
  shouldFireReminder,
} from '../../src/core/reminder'

/** 2026-12-24 是周四。 */
const THU_0850 = new Date(2026, 11, 24, 8, 50, 0).getTime()
const THU_2001 = new Date(2026, 11, 24, 20, 1, 0).getTime()
const CONFIG = { ...DEFAULT_REMINDER_CONFIG, enabled: true, weekdays: [1, 2, 3, 4, 5], time: '20:00' }

describe('reminder', () => {
  it('时间格式只收 24 小时 HH:mm', () => {
    expect(isValidReminderTime('20:00')).toBe(true)
    expect(isValidReminderTime('00:00')).toBe(true)
    expect(isValidReminderTime('23:59')).toBe(true)
    expect(isValidReminderTime('24:00')).toBe(false)
    expect(isValidReminderTime('8:00')).toBe(false)
    expect(isValidReminderTime('20:60')).toBe(false)
  })

  it('周日映射成 7，周一是 1', () => {
    expect(isoWeekday(new Date(2026, 11, 24))).toBe(4)
    expect(isoWeekday(new Date(2026, 11, 27))).toBe(7)
    expect(isoWeekday(new Date(2026, 11, 21))).toBe(1)
  })

  it('未启用或星期为空时不算下一次', () => {
    expect(nextOccurrence({ ...CONFIG, enabled: false }, THU_0850)).toBeNull()
    expect(nextOccurrence({ ...CONFIG, weekdays: [] }, THU_0850)).toBeNull()
    expect(nextOccurrence({ ...CONFIG, time: '25:00' }, THU_0850)).toBeNull()
  })

  it('下一次触发跳过已过的今天时刻', () => {
    expect(nextOccurrence(CONFIG, THU_0850)).toBe(new Date(2026, 11, 24, 20, 0, 0).getTime())
    // 周四 20:01 已过 → 跳到周五 20:00
    expect(nextOccurrence(CONFIG, THU_2001)).toBe(new Date(2026, 11, 25, 20, 0, 0).getTime())
  })

  it('周末不在提醒日时顺延到下周一', () => {
    const sat = new Date(2026, 11, 26, 9, 0, 0).getTime()
    expect(nextOccurrence(CONFIG, sat)).toBe(new Date(2026, 11, 28, 20, 0, 0).getTime())
  })

  it('到点才响，且同一天只响一次', () => {
    expect(shouldFireReminder(CONFIG, THU_0850, null)).toBe(false)
    expect(shouldFireReminder(CONFIG, THU_2001, null)).toBe(true)
    expect(shouldFireReminder(CONFIG, THU_2001, '2026-12-24')).toBe(false)
    expect(shouldFireReminder({ ...CONFIG, enabled: false }, THU_2001, null)).toBe(false)
  })

  it('文案区分今天 / 明天 / 周几', () => {
    expect(describeNextReminder(CONFIG, THU_0850)).toBe('今天 20:00')
    expect(describeNextReminder(CONFIG, THU_2001)).toBe('明天 20:00')
    const sat = new Date(2026, 11, 26, 9, 0, 0).getTime()
    expect(describeNextReminder(CONFIG, sat)).toBe('周一 20:00')
    expect(describeNextReminder({ ...CONFIG, enabled: false }, THU_0850)).toBeNull()
  })
})
