import { describe, expect, it } from 'vitest'
import {
  DEFAULT_POMODORO_CONFIG,
  IDLE_POMODORO,
  formatClock,
  pausePomodoro,
  pomodoroLabel,
  remainingMs,
  skipPomodoro,
  startPomodoro,
  stopPomodoro,
  tickPomodoro,
} from '../../src/core/pomodoro'

const CONFIG = DEFAULT_POMODORO_CONFIG
const FOCUS_MS = CONFIG.focusMinutes * 60_000

describe('pomodoro', () => {
  it('从未开始开始专注，重复开始不改状态', () => {
    const started = startPomodoro(IDLE_POMODORO, CONFIG)
    expect(started.phase).toBe('focusing')
    expect(started.running).toBe(true)
    expect(remainingMs(started)).toBe(FOCUS_MS)
    expect(startPomodoro(started, CONFIG)).toBe(started)
  })

  it('暂停后继续当前阶段，不重置进度', () => {
    const running = tickPomodoro(startPomodoro(IDLE_POMODORO, CONFIG), 60_000, CONFIG).state
    const paused = pausePomodoro(running)
    expect(paused.running).toBe(false)
    expect(pausePomodoro(paused)).toBe(paused)
    const resumed = startPomodoro(paused, CONFIG)
    expect(resumed.elapsedMs).toBe(60_000)
    expect(resumed.running).toBe(true)
  })

  it('一次推进最多结算一个边界，并把溢出算成 drift', () => {
    const running = startPomodoro(IDLE_POMODORO, CONFIG)
    const result = tickPomodoro(running, FOCUS_MS + 5_000, CONFIG)
    expect(result.boundary).toBe('focus-end')
    expect(result.driftMs).toBe(5_000)
    expect(result.state.phase).toBe('shortBreak')
    expect(result.state.focusRounds).toBe(1)
  })

  it('到长休间隔时进长休并清零轮数', () => {
    let state = startPomodoro(IDLE_POMODORO, CONFIG)
    for (let round = 1; round <= CONFIG.longBreakEvery; round += 1) {
      state = tickPomodoro(state, FOCUS_MS, CONFIG).state
      if (round < CONFIG.longBreakEvery) {
        state = tickPomodoro(state, remainingMs(state), CONFIG).state
      }
    }
    expect(state.phase).toBe('longBreak')
    expect(state.focusRounds).toBe(0)
  })

  it('跳过专注进短休但不算一轮完成', () => {
    const skipped = skipPomodoro(startPomodoro(IDLE_POMODORO, CONFIG), CONFIG)
    expect(skipped.phase).toBe('shortBreak')
    expect(skipped.focusRounds).toBe(0)
    expect(skipPomodoro(IDLE_POMODORO, CONFIG)).toBe(IDLE_POMODORO)
  })

  it('停止回到 idle，未运行不推进', () => {
    expect(stopPomodoro()).toEqual(IDLE_POMODORO)
    const paused = pausePomodoro(startPomodoro(IDLE_POMODORO, CONFIG))
    expect(tickPomodoro(paused, 10_000, CONFIG).state).toBe(paused)
  })

  it('时钟与标签格式', () => {
    expect(formatClock(0)).toBe('00:00')
    expect(formatClock(1_000)).toBe('00:01')
    expect(formatClock(1_501_000)).toBe('25:01')
    expect(pomodoroLabel(IDLE_POMODORO)).toBe('未开始')
    const running = startPomodoro(IDLE_POMODORO, CONFIG)
    expect(pomodoroLabel(running)).toBe('专注 25:00')
    expect(pomodoroLabel(pausePomodoro(running))).toBe('暂停 25:00')
  })
})
