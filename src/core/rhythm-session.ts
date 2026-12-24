/**
 * HUD 写作会话的纯口径实现（v1.6 tech §3.1）。
 *
 * 两个概念严格分开：
 * - **HUD 会话**：进入某作品写作界面 → 换作品 / 回书架 / 关应用。跨章、跨空闲都不清零，
 *   空闲只「停表」。存活在主进程内存里，不落库。
 * - **写作段**：会话内部被「连续 60 秒无输入」或「本地午夜」切开的片段，落库单位。
 *
 * 速率口径（PRD §2.4）：会话净增（新增 − 删除）÷ 会话有效分钟数。不做滚动窗口。
 */

/** 连续无输入多久视为停表并封段。 */
export const IDLE_CUTOFF_MS = 60_000
/** 一次输入最多计入多少毫秒（`gap <= 60s` 已保证，这里只是显式上限）。 */
const MAX_ADVANCE_MS = IDLE_CUTOFF_MS
/** 有效时长不足 60 秒不给速率。 */
export const RATE_READY_MS = 60_000

/**
 * 时间口径：**只在两次输入之间确认**。
 * 也就是说 `effectiveMs` 只在「来了新的输入」时推进，从不预先支付「到现在为止」的空档。
 * 好处是显示值单调不减（不会因为停手 60 秒后又被扣回去），代价是「只打了一个字就走」
 * 记 0 秒——宁可少记，不许虚增。
 */

export interface HudSessionState {
  readonly workId: string
  /** 会话起点（进入写作界面那一刻），只用于展示「本次会话从几点开始」。 */
  readonly startedAt: number
  /** 有效写作毫秒：只累计「输入 → 下一次输入且间隔 ≤ 60 秒」的部分。 */
  readonly effectiveMs: number
  /** 净增字数（新增为正、删除为负），跨章累加。 */
  readonly netChars: number
  /** 最近一次真实输入的时刻；null = 还没输入过。 */
  readonly lastInputAt: number | null
}

export interface ApplyInputResult {
  readonly state: HudSessionState
  /** 本次推进的有效毫秒；0 表示这次输入是「重开表」而不是延续。 */
  readonly advancedMs: number
}

export function beginHudSession(workId: string, nowMs: number): HudSessionState {
  return { workId, startedAt: nowMs, effectiveMs: 0, netChars: 0, lastInputAt: null }
}

/**
 * 记一次真实正文输入。
 *
 * 首次输入只记时刻，不计时间（没有「上一次输入」可算）。
 * 间隔 ≤ 60 秒：把这段间隔计入有效时长（单次上限 60 秒）。
 * 间隔 > 60 秒：视为上一段已停表，这次输入重开表，不计入空档。
 */
export function applyInput(state: HudSessionState, nowMs: number): ApplyInputResult {
  if (state.lastInputAt === null) {
    return { state: { ...state, lastInputAt: nowMs }, advancedMs: 0 }
  }
  const gap = nowMs - state.lastInputAt
  if (gap <= 0) {
    // 时钟回拨或同毫秒重复心跳：只保留最新时刻，不累计负时间。
    return { state: { ...state, lastInputAt: Math.max(state.lastInputAt, nowMs) }, advancedMs: 0 }
  }
  if (gap > IDLE_CUTOFF_MS) {
    return { state: { ...state, lastInputAt: nowMs }, advancedMs: 0 }
  }
  const advancedMs = Math.min(gap, MAX_ADVANCE_MS)
  return {
    state: { ...state, lastInputAt: nowMs, effectiveMs: state.effectiveMs + advancedMs },
    advancedMs,
  }
}

export function applyChars(state: HudSessionState, delta: number): HudSessionState {
  if (delta === 0) {
    return state
  }
  return { ...state, netChars: state.netChars + delta }
}

/** 距上次输入已超过 60 秒且确实写过字 → 当前段该封了。 */
export function shouldSealSegment(state: HudSessionState, nowMs: number): boolean {
  if (state.lastInputAt === null) {
    return false
  }
  return nowMs - state.lastInputAt > IDLE_CUTOFF_MS
}

export function isReadyForRate(state: HudSessionState): boolean {
  return state.effectiveMs >= RATE_READY_MS
}

/**
 * 会话平均码字速率（字/分钟，四舍五入，保留符号）。
 * 有效时长不足 60 秒返回 null（界面显示「—」）。
 */
export function computeRate(state: HudSessionState): number | null {
  if (!isReadyForRate(state)) {
    return null
  }
  return Math.round(state.netChars / (state.effectiveMs / 60_000))
}

export function effectiveSeconds(state: HudSessionState): number {
  return Math.floor(state.effectiveMs / 1000)
}

/**
 * 会话是否需要跨日封段：段起点所在本地日与 nowMs 所在本地日不同。
 * 返回值 true 时，主进程应先封当前段，下一次输入开新段（会话本身不结束）。
 */
export function crossesMidnight(segmentStartedAt: number, nowMs: number): boolean {
  const a = new Date(segmentStartedAt)
  const b = new Date(nowMs)
  return (
    a.getFullYear() !== b.getFullYear() || a.getMonth() !== b.getMonth() || a.getDate() !== b.getDate()
  )
}
