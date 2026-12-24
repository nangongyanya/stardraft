/**
 * 番茄钟状态机（v1.6 tech §3.4）。
 *
 * 约束（PRD P-4 / design §5.2）：
 * - 与写作时长**分开计**，不折算、不合并；
 * - 到点不抢焦点（通知由主进程发，这里只出状态）；
 * - 休眠唤醒只结算**一个**边界，不做「补跑多轮」。
 */

export type PomodoroPhase = 'idle' | 'focusing' | 'shortBreak' | 'longBreak'

export interface PomodoroConfig {
  readonly focusMinutes: number
  readonly shortBreakMinutes: number
  readonly longBreakMinutes: number
  readonly longBreakEvery: number
}

export const DEFAULT_POMODORO_CONFIG: PomodoroConfig = {
  focusMinutes: 25,
  shortBreakMinutes: 5,
  longBreakMinutes: 15,
  longBreakEvery: 4,
}

export interface PomodoroState {
  readonly phase: PomodoroPhase
  /** 本阶段总时长（毫秒）。 */
  readonly durationMs: number
  /** 本阶段已过去（毫秒），只在运行中增长。 */
  readonly elapsedMs: number
  /** 已完成的专注轮数（长休后清零一次计数）。 */
  readonly focusRounds: number
  readonly running: boolean
}

export interface PomodoroTickResult {
  readonly state: PomodoroState
  readonly boundary: 'focus-end' | 'break-end' | null
  /** 休眠唤醒导致的跳跃（毫秒），用于日志与「漂移」提示。 */
  readonly driftMs: number
}

export const IDLE_POMODORO: PomodoroState = {
  phase: 'idle',
  durationMs: 0,
  elapsedMs: 0,
  focusRounds: 0,
  running: false,
}

function minutesToMs(minutes: number): number {
  return Math.max(1, Math.round(minutes)) * 60_000
}

export function focusDurationMs(config: PomodoroConfig): number {
  return minutesToMs(config.focusMinutes)
}

export function breakDurationMs(config: PomodoroConfig, phase: PomodoroPhase): number {
  return phase === 'longBreak' ? minutesToMs(config.longBreakMinutes) : minutesToMs(config.shortBreakMinutes)
}

/** 开始专注。已在运行则原样返回（界面不会重复触发，这里只防御）。 */
export function startPomodoro(state: PomodoroState, config: PomodoroConfig): PomodoroState {
  if (state.running) {
    return state
  }
  if (state.phase === 'idle') {
    return {
      phase: 'focusing',
      durationMs: focusDurationMs(config),
      elapsedMs: 0,
      focusRounds: state.focusRounds,
      running: true,
    }
  }
  // 暂停后继续当前阶段
  return { ...state, running: true }
}

export function pausePomodoro(state: PomodoroState): PomodoroState {
  return state.running ? { ...state, running: false } : state
}

/** 跳过当前阶段：专注阶段跳过**不计**轮数（不算完成）。 */
export function skipPomodoro(state: PomodoroState, config: PomodoroConfig): PomodoroState {
  if (state.phase === 'idle') {
    return state
  }
  if (state.phase === 'focusing') {
    // 跳过专注 → 直接进休息，但不算一轮完成
    return {
      phase: 'shortBreak',
      durationMs: breakDurationMs(config, 'shortBreak'),
      elapsedMs: 0,
      focusRounds: state.focusRounds,
      running: true,
    }
  }
  return {
    phase: 'focusing',
    durationMs: focusDurationMs(config),
    elapsedMs: 0,
    focusRounds: state.focusRounds,
    running: true,
  }
}

export function stopPomodoro(): PomodoroState {
  return IDLE_POMODORO
}

function nextPhaseAfterFocus(state: PomodoroState, config: PomodoroConfig): PomodoroState {
  const rounds = state.focusRounds + 1
  const longBreak = rounds >= Math.max(1, config.longBreakEvery)
  const phase: PomodoroPhase = longBreak ? 'longBreak' : 'shortBreak'
  return {
    phase,
    durationMs: breakDurationMs(config, phase),
    elapsedMs: 0,
    focusRounds: longBreak ? 0 : rounds,
    running: true,
  }
}

/**
 * 推进时钟。`deltaMs` 由调用方按真实时间给出，**单次推进不超过当前阶段剩余时间**，
 * 因此一次唤醒最多结算一个边界（tech §3.4）。
 */
export function tickPomodoro(state: PomodoroState, deltaMs: number, config: PomodoroConfig): PomodoroTickResult {
  if (!state.running || state.phase === 'idle' || deltaMs <= 0) {
    return { state, boundary: null, driftMs: 0 }
  }
  const remaining = state.durationMs - state.elapsedMs
  if (deltaMs < remaining) {
    return { state: { ...state, elapsedMs: state.elapsedMs + deltaMs }, boundary: null, driftMs: 0 }
  }
  const driftMs = deltaMs - remaining
  if (state.phase === 'focusing') {
    return { state: nextPhaseAfterFocus(state, config), boundary: 'focus-end', driftMs }
  }
  return {
    state: {
      phase: 'focusing',
      durationMs: focusDurationMs(config),
      elapsedMs: 0,
      focusRounds: state.focusRounds,
      running: true,
    },
    boundary: 'break-end',
    driftMs,
  }
}

export function remainingMs(state: PomodoroState): number {
  return Math.max(0, state.durationMs - state.elapsedMs)
}

export function formatClock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000))
  const minutes = Math.floor(total / 60)
  const seconds = total % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

/** 悬浮条上的短标签：`专注 24:13` / `休息 04:32` / `未开始`。 */
export function pomodoroLabel(state: PomodoroState): string {
  if (state.phase === 'idle') {
    return '未开始'
  }
  const clock = formatClock(remainingMs(state))
  if (state.phase === 'focusing') {
    return `${state.running ? '专注' : '暂停'} ${clock}`
  }
  return `${state.running ? '休息' : '暂停'} ${clock}`
}
