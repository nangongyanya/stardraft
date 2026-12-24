import { describe, expect, it } from 'vitest'
import {
  formatDuration,
  formatRate,
  monthStartDay,
  sealSegment,
  summarizeWritingTime,
  weekStartDay,
  type WritingSessionRowLike,
} from '../../src/core/writing-time'

const T0 = new Date(2026, 11, 24, 9, 0, 0).getTime()

function row(overrides: Partial<WritingSessionRowLike> & { day: string }): WritingSessionRowLike {
  return {
    id: `seg-${overrides.day}-${overrides.startedAt ?? T0}`,
    hudSessionId: 'hud-1',
    workId: overrides.workId ?? 'w1',
    chapterId: null,
    startedAt: T0,
    endedAt: T0 + 600_000,
    effectiveSeconds: 600,
    netChars: 300,
    updatedAt: T0,
    ...overrides,
  }
}

describe('writing-time', () => {
  it('封段时按段起点算本地日，并向下取整秒', () => {
    const sealed = sealSegment({
      id: 'seg-1',
      hudSessionId: 'hud-1',
      workId: 'w1',
      chapterId: 'c1',
      startedAt: T0,
      effectiveMs: 90_999,
      netChars: 42,
      nowMs: T0 + 91_000,
    })
    expect(sealed.day).toBe('2026-12-24')
    expect(sealed.effectiveSeconds).toBe(90)
    expect(sealed.netChars).toBe(42)
    expect(sealed.endedAt).toBe(T0 + 91_000)
  })

  it('时长与速率的展示口径', () => {
    expect(formatDuration(0)).toBe('0 分')
    expect(formatDuration(30)).toBe('不到 1 分')
    expect(formatDuration(180)).toBe('3 分')
    expect(formatDuration(3_600)).toBe('1 小时')
    expect(formatDuration(4_320)).toBe('1 小时 12 分')
    expect(formatRate(null)).toBe('—')
    expect(formatRate(-12)).toBe('−12 字/分')
    expect(formatRate(38)).toBe('38 字/分')
  })

  it('周首日取周一，月首日取 1 号', () => {
    expect(weekStartDay('2026-12-24')).toBe('2026-12-21')
    expect(weekStartDay('2026-12-21')).toBe('2026-12-21')
    expect(weekStartDay('2026-12-27')).toBe('2026-12-21')
    expect(monthStartDay('2026-12-24')).toBe('2026-12-01')
  })

  it('汇总只吃明细：今日/本周/本月/平均/最长/按作品', () => {
    const rows = [
      row({ day: '2026-12-21', startedAt: T0, effectiveSeconds: 600, workId: 'w1' }),
      row({ day: '2026-12-23', startedAt: T0, effectiveSeconds: 1_200, workId: 'w2' }),
      row({ day: '2026-12-24', startedAt: T0, effectiveSeconds: 300, workId: 'w1' }),
      row({ day: '2026-11-30', startedAt: T0, effectiveSeconds: 60, workId: 'w2' }),
    ]
    const summary = summarizeWritingTime(rows, '2026-12-24')
    expect(summary.todaySeconds).toBe(300)
    expect(summary.weekSeconds).toBe(2_100)
    expect(summary.monthSeconds).toBe(2_100)
    expect(summary.activeDays).toBe(4)
    expect(summary.averageSecondsPerActiveDay).toBe(540)
    expect(summary.longestSeconds).toBe(1_200)
    expect(summary.totalSegments).toBe(4)
    expect(summary.firstDay).toBe('2026-11-30')
    expect(summary.byWork[0]).toEqual({ workId: 'w2', seconds: 1_260, segments: 2 })
    expect(summary.byDay.map((day) => day.day)).toEqual([
      '2026-11-30',
      '2026-12-21',
      '2026-12-23',
      '2026-12-24',
    ])
  })

  it('空数据给出全零与 null 起始日', () => {
    const summary = summarizeWritingTime([], '2026-12-24')
    expect(summary.todaySeconds).toBe(0)
    expect(summary.activeDays).toBe(0)
    expect(summary.averageSecondsPerActiveDay).toBe(0)
    expect(summary.firstDay).toBeNull()
    expect(summary.byWork).toEqual([])
  })
})
