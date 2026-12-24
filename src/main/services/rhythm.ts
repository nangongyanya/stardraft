import { randomUUID } from 'node:crypto'
import { eq, sql } from 'drizzle-orm'
import type {
  PomodoroPhaseDto,
  RhythmSnapshot,
  WritingRhythmSettings,
} from '@shared/types'
import { localDayKey } from '@core/local-day'
import {
  applyChars,
  applyInput,
  beginHudSession,
  computeRate,
  crossesMidnight,
  effectiveSeconds,
  isReadyForRate,
  shouldSealSegment,
  type HudSessionState,
} from '@core/rhythm-session'
import { sealSegment as buildSegmentRow } from '@core/writing-time'
import {
  DEFAULT_POMODORO_CONFIG,
  IDLE_POMODORO,
  pausePomodoro,
  remainingMs,
  skipPomodoro,
  startPomodoro,
  stopPomodoro,
  tickPomodoro,
  type PomodoroState,
} from '@core/pomodoro'
import {
  DEFAULT_REMINDER_CONFIG,
  shouldFireReminder,
  type ReminderConfig,
} from '@core/reminder'
import * as schema from '../db/schema'
import type { Db } from '../db/repositories'

export type RhythmNotify = (message: string) => void

interface ActiveSegment {
  readonly id: string
  readonly hudSessionId: string
  readonly workId: string
  chapterId: string | null
  readonly startedAt: number
  effectiveMs: number
  netChars: number
  /** 已落库的秒数，用于 10 秒节流时避免无变化写入。 */
  persistedSeconds: number
}

export interface RhythmRuntimeDeps {
  readonly getDb: () => Db
  readonly now: () => number
  readonly notify: RhythmNotify
  readonly getSettings: () => WritingRhythmSettings
  readonly onTick: (snapshot: RhythmSnapshot) => void
}

/** 段内有效时长落库的节流（tech T-3）。 */
const PERSIST_INTERVAL_MS = 10_000

/**
 * 写作节律运行时：**计时唯一真相**（tech §4 / T-1）。
 *
 * 渲染层只做两件事：上报「有输入」，显示推下来的快照。
 * 这样切视图、最小化、丢帧都不会让时长和速率算错。
 */
export class RhythmRuntime {
  private hud: HudSessionState | null = null
  private hudSessionId: string | null = null
  private segment: ActiveSegment | null = null
  private pomodoro: PomodoroState = IDLE_POMODORO
  private lastTickAt: number
  private lastPersistAt = 0
  private lastReminderFiredDay: string | null = null
  private lastWorkId: string | null = null
  private paused = false

  constructor(private readonly deps: RhythmRuntimeDeps) {
    this.lastTickAt = deps.now()
  }

  get activeWorkId(): string | null {
    return this.hud?.workId ?? null
  }

  get lastActiveWorkId(): string | null {
    return this.lastWorkId
  }

  beginSession(workId: string): RhythmSnapshot {
    const now = this.deps.now()
    if (this.hud !== null && this.hud.workId === workId) {
      // 切视图回来：会话继续，不重置（PRD §2.4）
      return this.snapshot(now)
    }
    if (this.hud !== null) {
      this.endSession()
    }
    this.hud = beginHudSession(workId, now)
    this.hudSessionId = randomUUID()
    this.lastWorkId = workId
    return this.snapshot(now)
  }

  /** 一次真实正文输入。`chapterId` 变化时封上一段、开新段（会话不清零）。 */
  heartbeat(workId: string, chapterId: string | null): RhythmSnapshot {
    const now = this.deps.now()
    if (this.hud === null || this.hud.workId !== workId) {
      this.beginSession(workId)
    }
    const session = this.hud
    if (session === null) {
      return this.snapshot(now)
    }
    if (this.segment !== null && this.segment.chapterId !== chapterId) {
      // 换章：封段（统计按章归属），但 HUD 会话跨章连续
      this.sealActiveSegment(now)
    }
    const result = applyInput(session, now)
    this.hud = result.state
    const segment = this.ensureSegment(workId, chapterId, now)
    segment.effectiveMs += result.advancedMs
    return this.snapshot(now)
  }

  /** 由 `saveDraft` 在**同一事务**内调用，保证时长净增与字数净增同源（T-5）。 */
  recordChars(tx: Db, workId: string, delta: number): void {
    if (delta === 0 || this.hud === null || this.hud.workId !== workId) {
      return
    }
    const segment = this.segment
    if (segment === null) {
      return
    }
    const now = this.deps.now()
    tx.update(schema.writingSessions)
      .set({
        netChars: sql`${schema.writingSessions.netChars} + ${delta}`,
        updatedAt: now,
      })
      .where(eq(schema.writingSessions.id, segment.id))
      .run()
    segment.netChars += delta
    this.hud = applyChars(this.hud, delta)
  }

  endSession(): void {
    const now = this.deps.now()
    this.sealActiveSegment(now)
    this.hud = null
    this.hudSessionId = null
  }

  /** 应用退出 / 备份恢复前调用（失败只记日志，不阻断）。 */
  flush(): void {
    this.persistSegment(true)
  }

  pomodoroAction(action: 'start' | 'pause' | 'resume' | 'skip' | 'stop'): RhythmSnapshot {
    const now = this.deps.now()
    const config = this.pomodoroConfig()
    switch (action) {
      case 'start':
        this.pomodoro = startPomodoro(this.pomodoro, config)
        break
      case 'pause':
        this.pomodoro = pausePomodoro(this.pomodoro)
        break
      case 'resume':
        this.pomodoro = startPomodoro(this.pomodoro, config)
        break
      case 'skip':
        this.pomodoro = skipPomodoro(this.pomodoro, config)
        break
      case 'stop':
        this.pomodoro = stopPomodoro()
        break
    }
    return this.snapshot(now)
  }

  getPomodoro(): PomodoroState {
    return this.pomodoro
  }

  /** 锁屏 / 休眠期间暂停计时：这一段不该算成写作时间（tech §4.2）。 */
  setPaused(paused: boolean): void {
    this.paused = paused
    this.lastTickAt = this.deps.now()
  }

  /**
   * 1 秒节拍：推进番茄钟、按空闲封段、处理提醒、节流落库、推快照。
   * 返回快照（无会话且番茄钟空闲时返回 null，调用方据此停止推送）。
   */
  tick(): RhythmSnapshot | null {
    const now = this.deps.now()
    const elapsed = Math.max(0, now - this.lastTickAt)
    this.lastTickAt = now
    if (this.paused) {
      return null
    }

    const pomodoroTick = tickPomodoro(this.pomodoro, elapsed, this.pomodoroConfig())
    this.pomodoro = pomodoroTick.state
    if (pomodoroTick.boundary === 'focus-end') {
      this.deps.notify('专注结束，起来活动一下。')
    } else if (pomodoroTick.boundary === 'break-end') {
      this.deps.notify('休息结束，继续写吧。')
    }

    if (this.hud !== null) {
      if (this.segment !== null && crossesMidnight(this.segment.startedAt, now)) {
        this.sealActiveSegment(now)
      }
      if (shouldSealSegment(this.hud, now)) {
        this.sealActiveSegment(now)
      }
    }

    this.maybeFireReminder(now)
    this.persistSegment(false)

    if (this.hud === null && this.pomodoro.phase === 'idle') {
      return null
    }
    const snapshot = this.snapshot(now)
    this.deps.onTick(snapshot)
    return snapshot
  }

  snapshot(now = this.deps.now()): RhythmSnapshot {
    const hud = this.hud
    return {
      hud:
        hud === null
          ? null
          : {
              workId: hud.workId,
              effectiveSeconds: effectiveSeconds(hud),
              netChars: hud.netChars,
              rate: computeRate(hud),
              ready: isReadyForRate(hud),
            },
      pomodoro: {
        phase: this.pomodoro.phase as PomodoroPhaseDto,
        remainingSeconds: Math.ceil(remainingMs(this.pomodoro) / 1000),
        running: this.pomodoro.running,
        round: this.pomodoro.focusRounds,
      },
      at: now,
    }
  }

  private pomodoroConfig() {
    try {
      return this.deps.getSettings().pomodoro
    } catch {
      return DEFAULT_POMODORO_CONFIG
    }
  }

  private reminderConfig(): ReminderConfig {
    try {
      return this.deps.getSettings().reminder
    } catch {
      return DEFAULT_REMINDER_CONFIG
    }
  }

  private ensureSegment(workId: string, chapterId: string | null, now: number): ActiveSegment {
    if (this.segment !== null) {
      if (chapterId !== null) {
        this.segment.chapterId = chapterId
      }
      return this.segment
    }
    const id = randomUUID()
    const segment: ActiveSegment = {
      id,
      hudSessionId: this.hudSessionId ?? randomUUID(),
      workId,
      chapterId,
      startedAt: now,
      effectiveMs: 0,
      netChars: 0,
      persistedSeconds: 0,
    }
    this.segment = segment
    const row = buildSegmentRow({
      id,
      hudSessionId: segment.hudSessionId,
      workId,
      chapterId,
      startedAt: now,
      effectiveMs: 0,
      netChars: 0,
      nowMs: now,
    })
    try {
      this.deps.getDb().insert(schema.writingSessions).values(row).run()
    } catch {
      // 落库失败不阻断写作：内存继续计时，下一次节流再试
      this.segment = segment
    }
    return segment
  }

  private sealActiveSegment(now: number): void {
    const segment = this.segment
    if (segment === null) {
      return
    }
    const endedAt = this.hud?.lastInputAt ?? now
    this.persistSegment(true, endedAt)
    this.segment = null
  }

  private persistSegment(force: boolean, endedAt?: number): void {
    const segment = this.segment
    if (segment === null) {
      return
    }
    const now = this.deps.now()
    const seconds = Math.floor(segment.effectiveMs / 1000)
    const due = force || now - this.lastPersistAt >= PERSIST_INTERVAL_MS
    if (!due || (!force && seconds === segment.persistedSeconds)) {
      return
    }
    this.lastPersistAt = now
    segment.persistedSeconds = seconds
    try {
      this.deps
        .getDb()
        .update(schema.writingSessions)
        .set({
          effectiveSeconds: seconds,
          endedAt: endedAt ?? null,
          updatedAt: now,
        })
        .where(eq(schema.writingSessions.id, segment.id))
        .run()
    } catch {
      // 同上：写失败留给下一次节流
    }
  }

  private maybeFireReminder(now: number): void {
    const config = this.reminderConfig()
    if (!shouldFireReminder(config, now, this.lastReminderFiredDay)) {
      return
    }
    // 专注中跳过每日提醒（FR-03）
    if (this.pomodoro.phase === 'focusing' && this.pomodoro.running) {
      return
    }
    this.lastReminderFiredDay = localDayKey(now)
    this.deps.notify('该写今天的字了。')
  }
}
