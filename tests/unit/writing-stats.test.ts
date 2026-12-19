import { describe, expect, it } from 'vitest'
import {
  addDays,
  buildWritingStatsView,
  daysBetween,
  daysInMonth,
  formatDayKey,
  isValidDayKey,
  monthEnd,
  monthStart,
  parseDayKey,
  resolveGoalForDay,
  weekStart,
  weekday,
  WritingStatsValidationError,
  type DailyStatInput,
  type GoalHistoryInput,
  type WritingStatsInput,
} from '@core/writing-stats'

const baseInput = (overrides: Partial<WritingStatsInput> = {}): WritingStatsInput => ({
  today: '2026-12-19',
  dailyStats: [],
  goalHistory: [],
  historyStartDay: '2026-12-01',
  ...overrides,
})

describe('writing-stats date helpers', () => {
  it('parses and validates strict, real calendar day keys', () => {
    expect(parseDayKey('2024-02-29')).toEqual({ year: 2024, month: 2, day: 29 })
    expect(parseDayKey('2026-12-19')).toEqual({ year: 2026, month: 12, day: 19 })
    expect(parseDayKey('2025-02-29')).toBeNull()
    expect(parseDayKey('2026-04-31')).toBeNull()
    expect(parseDayKey('2026-00-10')).toBeNull()
    expect(parseDayKey('2026-13-01')).toBeNull()
    expect(parseDayKey('2026-2-03')).toBeNull()
    expect(parseDayKey('2026-02-03T00:00:00')).toBeNull()
    expect(parseDayKey('')).toBeNull()
    expect(isValidDayKey('2024-02-29')).toBe(true)
    expect(isValidDayKey('2023-02-29')).toBe(false)
    expect(isValidDayKey('not-a-day')).toBe(false)
  })

  it('adds days across month, year and leap-year boundaries', () => {
    expect(addDays('2024-02-28', 1)).toBe('2024-02-29')
    expect(addDays('2024-02-28', 2)).toBe('2024-03-01')
    expect(addDays('2024-03-01', -1)).toBe('2024-02-29')
    expect(addDays('2025-03-01', -1)).toBe('2025-02-28')
    expect(addDays('2024-12-31', 1)).toBe('2025-01-01')
    expect(addDays('2025-01-01', -1)).toBe('2024-12-31')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2026-12-19', 0)).toBe('2026-12-19')
    expect(addDays('2026-12-19', -19)).toBe('2026-11-30')
    expect(addDays('2026-12-19', 365)).toBe('2027-12-19')
    expect(() => addDays('2026-02-30', 1)).toThrow(WritingStatsValidationError)
    expect(() => addDays('2026-12-19', 1.5)).toThrow(RangeError)
  })

  it('uses Monday-start weeks and respects Sunday and year boundaries', () => {
    expect(weekday('2024-01-01')).toBe(1)
    expect(weekday('2024-01-07')).toBe(0)
    expect(weekday('2026-12-19')).toBe(6)
    expect(weekStart('2026-12-14')).toBe('2026-12-14')
    expect(weekStart('2026-12-19')).toBe('2026-12-14')
    expect(weekStart('2026-12-20')).toBe('2026-12-14')
    expect(weekStart('2027-01-01')).toBe('2026-12-28')
    expect(weekStart('2026-01-01')).toBe('2025-12-29')
    expect(() => weekday('2026-13-01')).toThrow(WritingStatsValidationError)
  })

  it('computes month boundaries, leap years and signed day differences', () => {
    expect(monthStart('2024-02-29')).toBe('2024-02-01')
    expect(monthEnd('2024-02-29')).toBe('2024-02-29')
    expect(monthStart('2025-03-01')).toBe('2025-03-01')
    expect(monthEnd('2025-02-10')).toBe('2025-02-28')
    expect(monthStart('2026-12-19')).toBe('2026-12-01')
    expect(monthEnd('2026-12-19')).toBe('2026-12-31')
    expect(monthEnd('2026-04-05')).toBe('2026-04-30')
    expect(daysInMonth(2024, 2)).toBe(29)
    expect(daysInMonth(2025, 2)).toBe(28)
    expect(daysInMonth(2000, 2)).toBe(29)
    expect(daysInMonth(1900, 2)).toBe(28)
    expect(daysInMonth(2026, 1)).toBe(31)
    expect(daysInMonth(2026, 4)).toBe(30)
    expect(daysBetween('2024-02-28', '2024-03-01')).toBe(2)
    expect(daysBetween('2026-12-31', '2027-01-01')).toBe(1)
    expect(daysBetween('2026-12-19', '2026-12-19')).toBe(0)
    expect(daysBetween('2027-01-01', '2026-12-31')).toBe(-1)
    expect(daysBetween('2026-01-01', '2026-12-31')).toBe(364)
    expect(formatDayKey(2026, 12, 19)).toBe('2026-12-19')
    expect(() => formatDayKey(2026, 2, 30)).toThrow(RangeError)
    expect(() => daysInMonth(2026, 13)).toThrow(RangeError)
  })
})

describe('resolveGoalForDay', () => {
  const rows: GoalHistoryInput[] = [
    { day: '2026-12-15', goal: 1000 },
    { day: '2026-12-10', goal: null },
    { day: '2026-12-12', goal: 300 },
    { day: '2026-12-12', goal: 500 },
    { day: '2026-12-17', goal: null },
    { day: '2026-12-18', goal: 200 },
  ]

  it('distinguishes unrecorded, unset and set days', () => {
    expect(resolveGoalForDay('2026-12-09', '2026-12-10', rows)).toEqual({
      goalStatus: 'unrecorded',
      goal: null,
    })
    expect(resolveGoalForDay('2026-12-10', '2026-12-10', rows)).toEqual({
      goalStatus: 'unset',
      goal: null,
    })
    expect(resolveGoalForDay('2026-12-11', '2026-12-10', rows)).toEqual({
      goalStatus: 'unset',
      goal: null,
    })
    expect(resolveGoalForDay('2026-12-15', '2026-12-10', rows)).toEqual({
      goalStatus: 'set',
      goal: 1000,
    })
  })

  it('uses the latest row up to the day and lets the last same-day row win', () => {
    expect(resolveGoalForDay('2026-12-12', '2026-12-10', rows)).toEqual({
      goalStatus: 'set',
      goal: 500,
    })
    expect(resolveGoalForDay('2026-12-14', '2026-12-10', rows)).toEqual({
      goalStatus: 'set',
      goal: 500,
    })
    // Rows after the queried day are ignored.
    expect(resolveGoalForDay('2026-12-14', '2026-12-10', rows)).toEqual({
      goalStatus: 'set',
      goal: 500,
    })
    expect(resolveGoalForDay('2026-12-16', '2026-12-10', rows)).toEqual({
      goalStatus: 'set',
      goal: 1000,
    })
  })

  it('treats a null snapshot as no goal from that day onward', () => {
    expect(resolveGoalForDay('2026-12-17', '2026-12-10', rows)).toEqual({
      goalStatus: 'unset',
      goal: null,
    })
    expect(resolveGoalForDay('2026-12-18', '2026-12-10', rows)).toEqual({
      goalStatus: 'set',
      goal: 200,
    })
    expect(resolveGoalForDay('2026-12-31', '2026-12-10', rows)).toEqual({
      goalStatus: 'set',
      goal: 200,
    })
  })

  it('ignores rows before historyStartDay', () => {
    expect(
      resolveGoalForDay('2026-12-10', '2026-12-10', [{ day: '2026-12-01', goal: 500 }]),
    ).toEqual({ goalStatus: 'unset', goal: null })
    expect(resolveGoalForDay('2026-12-09', '2026-12-10', [{ day: '2026-12-09', goal: 500 }])).toEqual({
      goalStatus: 'unrecorded',
      goal: null,
    })
  })
})

describe('buildWritingStatsView', () => {
  it('returns a zero-filled current view for empty data', () => {
    const view = buildWritingStatsView(baseInput())

    expect(view.today).toBe('2026-12-19')
    expect(view.anchorDay).toBe('2026-12-19')
    expect(view.overview).toEqual({
      todayDelta: 0,
      currentWeekNet: 0,
      currentMonthNet: 0,
      streakDays: 0,
      countingFromYesterday: false,
    })
    expect(view.selected.day).toEqual({
      day: '2026-12-19',
      delta: 0,
      goalStatus: 'unset',
      goal: null,
      goalSet: false,
      achieved: null,
      isToday: true,
      isFuture: false,
    })
    expect(view.selected.week).toEqual({
      startDay: '2026-12-14',
      endDay: '2026-12-19',
      net: 0,
      elapsedDays: 6,
      averagePerDay: 0,
      goalDays: 0,
      achievedDays: 0,
    })
    expect(view.selected.month).toEqual({
      startDay: '2026-12-01',
      endDay: '2026-12-19',
      net: 0,
      elapsedDays: 19,
      averagePerDay: 0,
      goalDays: 0,
      achievedDays: 0,
    })

    expect(view.calendar.year).toBe(2026)
    expect(view.calendar.month).toBe(12)
    expect(view.calendar.days).toHaveLength(31)
    expect(view.calendar.days[0]).toEqual({
      day: '2026-12-01',
      delta: 0,
      goalStatus: 'unset',
      goal: null,
      achieved: null,
      isToday: false,
      isFuture: false,
    })
    expect(view.calendar.days.filter((day) => day.isToday).map((day) => day.day)).toEqual([
      '2026-12-19',
    ])
    expect(view.calendar.days.find((day) => day.day === '2026-12-20')).toEqual({
      day: '2026-12-20',
      delta: 0,
      goalStatus: 'unset',
      goal: null,
      achieved: null,
      isToday: false,
      isFuture: true,
    })
    expect(view.calendar.days.at(-1)).toMatchObject({
      day: '2026-12-31',
      delta: 0,
      achieved: null,
      isFuture: true,
    })
  })

  it('sums day, current week and current month through today while keeping negatives', () => {
    const dailyStats: DailyStatInput[] = [
      { day: '2026-11-29', wordsDelta: 70 },
      { day: '2026-11-30', wordsDelta: 50 },
      { day: '2026-12-01', wordsDelta: 100 },
      { day: '2026-12-13', wordsDelta: -20 },
      { day: '2026-12-14', wordsDelta: 10 },
      { day: '2026-12-15', wordsDelta: -35 },
      { day: '2026-12-16', wordsDelta: 25 },
      { day: '2026-12-17', wordsDelta: 999 },
      { day: '2026-12-20', wordsDelta: 500 },
    ]
    const view = buildWritingStatsView(baseInput({ today: '2026-12-16', dailyStats }))

    expect(view.overview).toEqual({
      todayDelta: 25,
      currentWeekNet: 0,
      currentMonthNet: 80,
      streakDays: 1,
      countingFromYesterday: false,
    })
    expect(view.selected.day).toEqual({
      day: '2026-12-16',
      delta: 25,
      goalStatus: 'unset',
      goal: null,
      goalSet: false,
      achieved: null,
      isToday: true,
      isFuture: false,
    })
    expect(view.selected.week).toEqual({
      startDay: '2026-12-14',
      endDay: '2026-12-16',
      net: 0,
      elapsedDays: 3,
      averagePerDay: 0,
      goalDays: 0,
      achievedDays: 0,
    })
    expect(view.selected.month).toEqual({
      startDay: '2026-12-01',
      endDay: '2026-12-16',
      net: 80,
      elapsedDays: 16,
      averagePerDay: 5,
      goalDays: 0,
      achievedDays: 0,
    })

    const future = view.calendar.days.find((day) => day.day === '2026-12-17')
    expect(future).toMatchObject({ delta: 0, isFuture: true, achieved: null })
    expect(view.calendar.days.find((day) => day.day === '2026-12-16')).toMatchObject({
      delta: 25,
      isToday: true,
      isFuture: false,
    })
    // Rows outside the anchor month never appear in its calendar.
    expect(view.calendar.days.some((day) => day.day.startsWith('2026-11'))).toBe(false)
  })

  it('uses Monday-Sunday boundaries for the overview week', () => {
    const view = buildWritingStatsView(
      baseInput({
        today: '2026-12-20',
        dailyStats: [
          { day: '2026-12-13', wordsDelta: 100 },
          { day: '2026-12-14', wordsDelta: 1 },
          { day: '2026-12-20', wordsDelta: 2 },
        ],
      }),
    )

    expect(weekday('2026-12-20')).toBe(0)
    expect(view.overview).toEqual({
      todayDelta: 2,
      currentWeekNet: 3,
      currentMonthNet: 103,
      streakDays: 1,
      countingFromYesterday: false,
    })
    expect(view.selected.week).toEqual({
      startDay: '2026-12-14',
      endDay: '2026-12-20',
      net: 3,
      elapsedDays: 7,
      averagePerDay: 3 / 7,
      goalDays: 0,
      achievedDays: 0,
    })
    expect(view.selected.month.endDay).toBe('2026-12-20')
    expect(view.selected.month.elapsedDays).toBe(20)
    expect(view.selected.month.net).toBe(103)
  })

  it('counts a streak from today when today is positive', () => {
    const view = buildWritingStatsView(
      baseInput({
        dailyStats: [
          { day: '2026-12-14', wordsDelta: 100 },
          { day: '2026-12-15', wordsDelta: 0 },
          { day: '2026-12-16', wordsDelta: 9 },
          { day: '2026-12-17', wordsDelta: 3 },
          { day: '2026-12-18', wordsDelta: 4 },
          { day: '2026-12-19', wordsDelta: 7 },
        ],
      }),
    )

    expect(view.overview.streakDays).toBe(4)
    expect(view.overview.countingFromYesterday).toBe(false)
  })

  it('counts a streak from yesterday when today is zero or negative, stopping at any gap', () => {
    const fromYesterday = buildWritingStatsView(
      baseInput({
        dailyStats: [
          { day: '2026-12-13', wordsDelta: 100 },
          { day: '2026-12-17', wordsDelta: 5 },
          { day: '2026-12-18', wordsDelta: 10 },
        ],
      }),
    )
    expect(fromYesterday.overview.todayDelta).toBe(0)
    expect(fromYesterday.overview.streakDays).toBe(2)
    expect(fromYesterday.overview.countingFromYesterday).toBe(true)

    const afterNegativeToday = buildWritingStatsView(
      baseInput({
        dailyStats: [
          { day: '2026-12-16', wordsDelta: 50 },
          { day: '2026-12-17', wordsDelta: -1 },
          { day: '2026-12-18', wordsDelta: 10 },
          { day: '2026-12-19', wordsDelta: -4 },
        ],
      }),
    )
    expect(afterNegativeToday.overview.todayDelta).toBe(-4)
    expect(afterNegativeToday.overview.streakDays).toBe(1)
    expect(afterNegativeToday.overview.countingFromYesterday).toBe(true)

    const yesterdayNotPositive = buildWritingStatsView(
      baseInput({
        dailyStats: [
          { day: '2026-12-16', wordsDelta: 20 },
          { day: '2026-12-17', wordsDelta: 20 },
          { day: '2026-12-18', wordsDelta: 0 },
        ],
      }),
    )
    expect(yesterdayNotPositive.overview.streakDays).toBe(0)
    expect(yesterdayNotPositive.overview.countingFromYesterday).toBe(false)
  })

  it('counts consecutive writing days across a year boundary', () => {
    const view = buildWritingStatsView(
      baseInput({
        today: '2027-01-02',
        historyStartDay: '2026-12-01',
        dailyStats: [
          { day: '2026-12-30', wordsDelta: 1 },
          { day: '2026-12-31', wordsDelta: 2 },
          { day: '2027-01-01', wordsDelta: 3 },
          { day: '2027-01-02', wordsDelta: 4 },
        ],
      }),
    )

    expect(view.overview.streakDays).toBe(4)
    expect(view.overview.countingFromYesterday).toBe(false)
    expect(view.selected.week.startDay).toBe('2026-12-28')
    expect(view.selected.week.endDay).toBe('2027-01-02')
    expect(view.selected.week.net).toBe(10)
    expect(view.selected.month.startDay).toBe('2027-01-01')
    expect(view.calendar.year).toBe(2027)
    expect(view.calendar.month).toBe(1)
    expect(view.calendar.days[0]).toMatchObject({ day: '2027-01-01', delta: 3 })
  })

  it('also counts a cross-year streak ending yesterday when today has no positive delta', () => {
    const view = buildWritingStatsView(
      baseInput({
        today: '2027-01-01',
        historyStartDay: '2026-12-01',
        dailyStats: [
          { day: '2026-12-30', wordsDelta: 4 },
          { day: '2026-12-31', wordsDelta: 5 },
        ],
      }),
    )

    expect(view.overview.todayDelta).toBe(0)
    expect(view.overview.streakDays).toBe(2)
    expect(view.overview.countingFromYesterday).toBe(true)
  })

  it('keeps negative period net and a negative average for a historical anchor', () => {
    const view = buildWritingStatsView(
      baseInput({
        today: '2026-12-16',
        anchorDay: '2026-12-15',
        dailyStats: [
          { day: '2026-12-14', wordsDelta: -10 },
          { day: '2026-12-15', wordsDelta: -5 },
        ],
      }),
    )

    expect(view.overview).toEqual({
      todayDelta: 0,
      currentWeekNet: -15,
      currentMonthNet: -15,
      streakDays: 0,
      countingFromYesterday: false,
    })
    expect(view.selected.day).toMatchObject({
      day: '2026-12-15',
      delta: -5,
      isToday: false,
      isFuture: false,
    })
    // A past anchor in the current week/month still summarizes through today.
    expect(view.selected.week).toEqual({
      startDay: '2026-12-14',
      endDay: '2026-12-16',
      net: -15,
      elapsedDays: 3,
      averagePerDay: -5,
      goalDays: 0,
      achievedDays: 0,
    })
    expect(view.selected.month).toEqual({
      startDay: '2026-12-01',
      endDay: '2026-12-16',
      net: -15,
      elapsedDays: 16,
      averagePerDay: -15 / 16,
      goalDays: 0,
      achievedDays: 0,
    })
    expect(view.calendar.days.find((day) => day.day === '2026-12-15')?.delta).toBe(-5)
  })

  it('summarizes a fully historical week and month with complete elapsed-day counts', () => {
    const view = buildWritingStatsView(
      baseInput({
        today: '2026-12-19',
        anchorDay: '2026-11-18',
        historyStartDay: '2026-11-01',
        dailyStats: [
          { day: '2026-10-31', wordsDelta: 1000 },
          { day: '2026-11-01', wordsDelta: 5 },
          { day: '2026-11-15', wordsDelta: 7 },
          { day: '2026-11-16', wordsDelta: -10 },
          { day: '2026-11-17', wordsDelta: 12 },
          { day: '2026-11-18', wordsDelta: 20 },
          { day: '2026-11-22', wordsDelta: -2 },
          { day: '2026-11-23', wordsDelta: 100 },
          { day: '2026-11-30', wordsDelta: 8 },
          { day: '2026-12-01', wordsDelta: 999 },
        ],
      }),
    )

    expect(view.selected.day).toEqual({
      day: '2026-11-18',
      delta: 20,
      goalStatus: 'unset',
      goal: null,
      goalSet: false,
      achieved: null,
      isToday: false,
      isFuture: false,
    })
    expect(view.selected.week).toEqual({
      startDay: '2026-11-16',
      endDay: '2026-11-22',
      net: 20,
      elapsedDays: 7,
      averagePerDay: 20 / 7,
      goalDays: 0,
      achievedDays: 0,
    })
    expect(view.selected.month).toEqual({
      startDay: '2026-11-01',
      endDay: '2026-11-30',
      net: 140,
      elapsedDays: 30,
      averagePerDay: 140 / 30,
      goalDays: 0,
      achievedDays: 0,
    })
    expect(view.overview.currentWeekNet).toBe(0)
    expect(view.overview.currentMonthNet).toBe(999)
    expect(view.calendar.year).toBe(2026)
    expect(view.calendar.month).toBe(11)
    expect(view.calendar.days).toHaveLength(30)
    expect(view.calendar.days.every((day) => !day.isToday && !day.isFuture)).toBe(true)
    expect(view.calendar.days.find((day) => day.day === '2026-11-01')?.delta).toBe(5)
    expect(view.calendar.days.find((day) => day.day === '2026-11-30')?.delta).toBe(8)
  })

  it('counts goal days only where a goal is set, and achieved days by delta >= goal', () => {
    const view = buildWritingStatsView(
      baseInput({
        today: '2026-12-19',
        historyStartDay: '2026-12-01',
        goalHistory: [
          { day: '2026-12-01', goal: 100 },
          { day: '2026-12-08', goal: null },
          { day: '2026-12-12', goal: 50 },
          { day: '2026-12-15', goal: 100 },
        ],
        dailyStats: [
          { day: '2026-12-01', wordsDelta: 100 },
          { day: '2026-12-02', wordsDelta: 99 },
          { day: '2026-12-12', wordsDelta: 50 },
          { day: '2026-12-13', wordsDelta: 70 },
          { day: '2026-12-14', wordsDelta: 50 },
          { day: '2026-12-15', wordsDelta: 100 },
          { day: '2026-12-16', wordsDelta: -5 },
          { day: '2026-12-17', wordsDelta: 99 },
          { day: '2026-12-18', wordsDelta: 150 },
          { day: '2026-12-19', wordsDelta: 0 },
        ],
      }),
    )

    expect(view.overview).toEqual({
      todayDelta: 0,
      currentWeekNet: 394,
      currentMonthNet: 713,
      streakDays: 2,
      countingFromYesterday: true,
    })
    expect(view.selected.day).toEqual({
      day: '2026-12-19',
      delta: 0,
      goalStatus: 'set',
      goal: 100,
      goalSet: true,
      achieved: false,
      isToday: true,
      isFuture: false,
    })
    expect(view.selected.week).toEqual({
      startDay: '2026-12-14',
      endDay: '2026-12-19',
      net: 394,
      elapsedDays: 6,
      averagePerDay: 394 / 6,
      goalDays: 6,
      achievedDays: 3,
    })
    expect(view.selected.month).toEqual({
      startDay: '2026-12-01',
      endDay: '2026-12-19',
      net: 713,
      elapsedDays: 19,
      averagePerDay: 713 / 19,
      goalDays: 15,
      achievedDays: 6,
    })

    const byDay = new Map(view.calendar.days.map((day) => [day.day, day]))
    expect(byDay.get('2026-12-07')).toMatchObject({
      delta: 0,
      goalStatus: 'set',
      goal: 100,
      achieved: false,
    })
    expect(byDay.get('2026-12-08')).toMatchObject({
      delta: 0,
      goalStatus: 'unset',
      goal: null,
      achieved: null,
    })
    expect(byDay.get('2026-12-11')).toMatchObject({ goalStatus: 'unset', goal: null, achieved: null })
    expect(byDay.get('2026-12-12')).toMatchObject({
      delta: 50,
      goalStatus: 'set',
      goal: 50,
      achieved: true,
    })
    // Equality achieves the goal; a negative delta never does.
    expect(byDay.get('2026-12-14')).toMatchObject({ goal: 50, achieved: true })
    expect(byDay.get('2026-12-15')).toMatchObject({ goal: 100, achieved: true })
    expect(byDay.get('2026-12-16')).toMatchObject({ delta: -5, goal: 100, achieved: false })
    expect(byDay.get('2026-12-17')).toMatchObject({ delta: 99, goal: 100, achieved: false })
    expect(byDay.get('2026-12-18')).toMatchObject({ delta: 150, goal: 100, achieved: true })
    expect(byDay.get('2026-12-19')).toMatchObject({ delta: 0, goal: 100, achieved: false, isToday: true })
    // Future days have no achievement judgement, even though a goal would carry forward.
    expect(byDay.get('2026-12-20')).toMatchObject({
      delta: 0,
      goalStatus: 'set',
      goal: 100,
      achieved: null,
      isFuture: true,
    })
    expect(byDay.get('2026-12-31')).toMatchObject({ isFuture: true, delta: 0, achieved: null })
  })

  it('does not count days before historyStartDay as goal days or unrecorded goals as achieved', () => {
    const input = baseInput({
      today: '2026-12-19',
      anchorDay: '2026-12-19',
      historyStartDay: '2026-12-16',
      goalHistory: [
        // This row predates the history marker and must be ignored.
        { day: '2026-12-10', goal: 50 },
        { day: '2026-12-16', goal: 100 },
      ],
      dailyStats: [
        // Net still counts for records before the goal history began.
        { day: '2026-12-15', wordsDelta: 200 },
        { day: '2026-12-16', wordsDelta: 100 },
        { day: '2026-12-17', wordsDelta: 50 },
        { day: '2026-12-18', wordsDelta: 100 },
        { day: '2026-12-19', wordsDelta: 0 },
      ],
    })
    const view = buildWritingStatsView(input)

    expect(view.selected.day).toMatchObject({
      goalStatus: 'set',
      goal: 100,
      goalSet: true,
      achieved: false,
    })
    expect(view.selected.week).toEqual({
      startDay: '2026-12-14',
      endDay: '2026-12-19',
      net: 450,
      elapsedDays: 6,
      averagePerDay: 75,
      goalDays: 4,
      achievedDays: 2,
    })
    expect(view.selected.month).toEqual({
      startDay: '2026-12-01',
      endDay: '2026-12-19',
      net: 450,
      elapsedDays: 19,
      averagePerDay: 450 / 19,
      goalDays: 4,
      achievedDays: 2,
    })

    const byDay = new Map(view.calendar.days.map((day) => [day.day, day]))
    expect(byDay.get('2026-12-01')).toMatchObject({
      goalStatus: 'unrecorded',
      goal: null,
      achieved: null,
    })
    expect(byDay.get('2026-12-15')).toMatchObject({
      delta: 200,
      goalStatus: 'unrecorded',
      goal: null,
      achieved: null,
    })
    expect(byDay.get('2026-12-16')).toMatchObject({
      goalStatus: 'set',
      goal: 100,
      achieved: true,
    })
    expect(byDay.get('2026-12-17')).toMatchObject({ goalStatus: 'set', goal: 100, achieved: false })
    expect(byDay.get('2026-12-18')).toMatchObject({ goal: 100, achieved: true })
    expect(byDay.get('2026-12-19')).toMatchObject({ achieved: false })
    expect(byDay.get('2026-12-20')).toMatchObject({ isFuture: true, achieved: null })

    const pastView = buildWritingStatsView({ ...input, anchorDay: '2026-12-15' })
    expect(pastView.selected.day).toMatchObject({
      day: '2026-12-15',
      delta: 200,
      goalStatus: 'unrecorded',
      goal: null,
      goalSet: false,
      achieved: null,
      isToday: false,
      isFuture: false,
    })
    expect(pastView.selected.week.goalDays).toBe(4)
    expect(pastView.selected.week.achievedDays).toBe(2)
  })

  it('marks only set goals above the equality threshold as achieved on the selected day', () => {
    const view = buildWritingStatsView(
      baseInput({
        today: '2026-12-19',
        anchorDay: '2026-12-18',
        historyStartDay: '2026-12-01',
        goalHistory: [{ day: '2026-12-01', goal: 50 }],
        dailyStats: [{ day: '2026-12-18', wordsDelta: 50 }],
      }),
    )

    expect(view.selected.day).toEqual({
      day: '2026-12-18',
      delta: 50,
      goalStatus: 'set',
      goal: 50,
      goalSet: true,
      achieved: true,
      isToday: false,
      isFuture: false,
    })
  })

  it('rejects future or malformed anchors and other invalid date inputs', () => {
    const cases: WritingStatsInput[] = [
      baseInput({ anchorDay: '2026-12-20' }),
      baseInput({ anchorDay: '2027-01-01' }),
      baseInput({ anchorDay: '2026-02-30' }),
      baseInput({ anchorDay: '2026-2-3' }),
      baseInput({ anchorDay: '2026-12-19 ' }),
      baseInput({ anchorDay: '' }),
      baseInput({ today: '2026-02-30' }),
      baseInput({ today: '2026-13-01' }),
      baseInput({ historyStartDay: '2026-13-01' }),
      {
        dailyStats: [],
        goalHistory: [],
        historyStartDay: '2026-12-01',
      },
    ]

    for (const input of cases) {
      let caught: unknown
      try {
        buildWritingStatsView(input)
      } catch (error) {
        caught = error
      }
      expect(caught).toBeInstanceOf(WritingStatsValidationError)
      expect((caught as WritingStatsValidationError).code).toBe('VALIDATION_FAILED')
      expect((caught as WritingStatsValidationError).name).toBe('WritingStatsValidationError')
    }
    expect(() => buildWritingStatsView(baseInput({ anchorDay: '2026-12-19' }))).not.toThrow()
    expect(() => buildWritingStatsView(baseInput({ anchorDay: null }))).not.toThrow()
  })

  it('derives today from nowMs when today is omitted, and returns the same view for a frozen input', () => {
    const nowMs = new Date(2026, 11, 19, 12, 0, 0, 0).getTime()
    const fromNow = buildWritingStatsView({
      nowMs,
      dailyStats: [],
      goalHistory: [],
      historyStartDay: '2026-12-01',
    })
    expect(fromNow.today).toBe('2026-12-19')
    expect(fromNow.anchorDay).toBe('2026-12-19')

    const dailyStats: DailyStatInput[] = [
      { day: '2026-12-18', wordsDelta: 12 },
      { day: '2026-12-19', wordsDelta: 8 },
    ]
    const goalHistory: GoalHistoryInput[] = [
      { day: '2026-12-01', goal: 10 },
      { day: '2026-12-19', goal: 8 },
    ]
    const dailyBefore = JSON.stringify(dailyStats)
    const goalsBefore = JSON.stringify(goalHistory)
    const input: WritingStatsInput = {
      today: '2026-12-19',
      dailyStats,
      goalHistory,
      historyStartDay: '2026-12-01',
    }
    const first = buildWritingStatsView(input)
    const second = buildWritingStatsView(input)
    expect(second).toEqual(first)
    expect(JSON.stringify(dailyStats)).toBe(dailyBefore)
    expect(JSON.stringify(goalHistory)).toBe(goalsBefore)
    expect(first.selected.day.achieved).toBe(true)

    const frozen = {
      today: '2026-12-19',
      dailyStats: Object.freeze(dailyStats.map((row) => Object.freeze({ ...row }))),
      goalHistory: Object.freeze(goalHistory.map((row) => Object.freeze({ ...row }))),
      historyStartDay: '2026-12-01',
    }
    expect(buildWritingStatsView(frozen)).toEqual(first)
  })
})
