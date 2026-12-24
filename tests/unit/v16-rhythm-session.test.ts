import { describe, expect, it } from 'vitest'
import {
  IDLE_CUTOFF_MS,
  RATE_READY_MS,
  applyChars,
  applyInput,
  beginHudSession,
  computeRate,
  crossesMidnight,
  effectiveSeconds,
  isReadyForRate,
  shouldSealSegment,
} from '../../src/core/rhythm-session'

const T0 = new Date(2026, 11, 24, 9, 0, 0).getTime()

describe('rhythm-session', () => {
  it('首次输入只记时刻，不预付时间', () => {
    const session = beginHudSession('w1', T0)
    expect(session.effectiveMs).toBe(0)
    const first = applyInput(session, T0 + 5_000)
    expect(first.advancedMs).toBe(0)
    expect(first.state.effectiveMs).toBe(0)
    expect(first.state.lastInputAt).toBe(T0 + 5_000)
  })

  it('间隔不超过 60 秒的部分计入有效时长', () => {
    let state = applyInput(beginHudSession('w1', T0), T0).state
    const next = applyInput(state, T0 + 30_000)
    state = next.state
    expect(next.advancedMs).toBe(30_000)
    expect(effectiveSeconds(state)).toBe(30)
  })

  it('间隔超过 60 秒视为停表重开，不计空档', () => {
    const state = applyInput(beginHudSession('w1', T0), T0).state
    const idle = applyInput(state, T0 + IDLE_CUTOFF_MS + 1)
    expect(idle.advancedMs).toBe(0)
    expect(idle.state.effectiveMs).toBe(0)
    expect(idle.state.lastInputAt).toBe(T0 + IDLE_CUTOFF_MS + 1)
  })

  it('时钟回拨不产生负时长', () => {
    const state = applyInput(beginHudSession('w1', T0), T0 + 10_000).state
    const back = applyInput(state, T0 + 4_000)
    expect(back.advancedMs).toBe(0)
    expect(back.state.effectiveMs).toBe(0)
    expect(back.state.lastInputAt).toBe(T0 + 10_000)
  })

  it('净增字数可为负，0 不改变状态对象', () => {
    const state = beginHudSession('w1', T0)
    expect(applyChars(state, 0)).toBe(state)
    expect(applyChars(applyChars(state, 120), -30).netChars).toBe(90)
  })

  it('不足 60 秒不给速率，够了按净增 ÷ 有效分钟算并取整', () => {
    let state = applyInput(beginHudSession('w1', T0), T0).state
    state = applyInput(state, T0 + 30_000).state
    expect(isReadyForRate(state)).toBe(false)
    expect(computeRate(state)).toBeNull()
    state = applyInput(state, T0 + RATE_READY_MS + 30_000).state
    expect(isReadyForRate(state)).toBe(true)
    expect(computeRate(applyChars(state, 180))).toBe(120)
  })

  it('封段条件只看「最后一次输入之后是否超过 60 秒」', () => {
    const fresh = beginHudSession('w1', T0)
    expect(shouldSealSegment(fresh, T0 + 120_000)).toBe(false)
    const written = applyInput(fresh, T0).state
    expect(shouldSealSegment(written, T0 + 59_000)).toBe(false)
    expect(shouldSealSegment(written, T0 + 60_001)).toBe(true)
  })

  it('跨本地午夜判定按自然日比较', () => {
    const beforeMidnight = new Date(2026, 11, 24, 23, 58, 0).getTime()
    expect(crossesMidnight(beforeMidnight, beforeMidnight + 60_000)).toBe(false)
    expect(crossesMidnight(beforeMidnight, beforeMidnight + 4 * 60_000)).toBe(true)
  })
})
