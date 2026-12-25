import { eq, inArray } from 'drizzle-orm'
import type {
  SettingsDto,
  Theme,
  TourProgressDto,
  TourSettings,
  TypographySettings,
  WindowState,
  WritingRhythmSettings,
} from '@shared/types'
import {
  dailyGoalSchema,
  themeSchema,
  tourProgressSchema,
  typographySettingsSchema,
  windowStateSchema,
  writingRhythmSettingsSchema,
} from '@shared/schemas'
import { DEFAULT_SETTINGS, DEFAULT_TYPOGRAPHY, DEFAULT_WRITING_RHYTHM } from '@shared/defaults'
import { localDayKey } from '@core/local-day'
import * as schema from '../db/schema'
import type { Db } from '../db/repositories'
import { asPersistence } from '../errors'

export const SETTING_KEYS = {
  theme: 'theme',
  typography: 'typography',
  dailyGoal: 'dailyGoal',
  dailyGoalHistoryStartDay: 'dailyGoalHistoryStartDay',
  windowState: 'windowState',
  onboardingSeen: 'onboardingSeenV1',
  writingRhythm: 'writingRhythm',
  tourBase: 'tour.base',
  tourAdvanced: 'tour.advanced',
  inviteActivated: 'invite.activated',
} as const

function parseJson(value: string): unknown {
  try {
    return JSON.parse(value) as unknown
  } catch {
    return undefined
  }
}

export function getSettings(db: Db): SettingsDto {
  const rows = db
    .select({ key: schema.settings.key, valueJson: schema.settings.valueJson })
    .from(schema.settings)
    .where(
      inArray(schema.settings.key, [
        SETTING_KEYS.theme,
        SETTING_KEYS.typography,
        SETTING_KEYS.dailyGoal,
      ]),
    )
    .all()

  const values = new Map(rows.map((row) => [row.key, row.valueJson]))

  const parsedTheme = themeSchema.safeParse(parseJson(values.get(SETTING_KEYS.theme) ?? 'null'))
  const parsedTypography = typographySettingsSchema.safeParse(
    parseJson(values.get(SETTING_KEYS.typography) ?? 'null'),
  )
  const parsedGoal = dailyGoalSchema.safeParse(parseJson(values.get(SETTING_KEYS.dailyGoal) ?? 'null'))
  const onboardingRow = db.select({ valueJson: schema.settings.valueJson }).from(schema.settings).where(eq(schema.settings.key, SETTING_KEYS.onboardingSeen)).get()
  const storedOnboarding = onboardingRow === undefined ? undefined : parseJson(onboardingRow.valueJson)
  const onboardingSeen =
    typeof storedOnboarding === 'boolean'
      ? storedOnboarding
      : db.select({ id: schema.works.id }).from(schema.works).limit(1).get() !== undefined

  return {
    theme: parsedTheme.success ? parsedTheme.data : DEFAULT_SETTINGS.theme,
    typography: parsedTypography.success
      ? parsedTypography.data
      : { ...DEFAULT_TYPOGRAPHY },
    dailyGoal: parsedGoal.success ? parsedGoal.data : null,
    onboardingSeen,
  }
}

export function markOnboardingSeen(db: Db, nowMs: number): boolean {
  asPersistence(() => upsert(db, SETTING_KEYS.onboardingSeen, true, nowMs))
  return true
}

/** 邀请码激活标记：只在本机 settings KV 里，不进作品数据、不上传。 */
export function getInviteActivated(db: Db): boolean {
  const row = db
    .select({ valueJson: schema.settings.valueJson })
    .from(schema.settings)
    .where(eq(schema.settings.key, SETTING_KEYS.inviteActivated))
    .get()
  return row !== undefined && parseJson(row.valueJson) === true
}

export function markInviteActivated(db: Db, nowMs: number): boolean {
  asPersistence(() => upsert(db, SETTING_KEYS.inviteActivated, true, nowMs))
  return true
}

function upsert(db: Db, key: string, value: unknown, nowMs: number): void {
  db.insert(schema.settings)
    .values({ key, valueJson: JSON.stringify(value), updatedAt: nowMs })
    .onConflictDoUpdate({
      target: schema.settings.key,
      set: { valueJson: JSON.stringify(value), updatedAt: nowMs },
    })
    .run()
}

export function setTheme(db: Db, theme: Theme, nowMs: number): Theme {
  upsert(db, SETTING_KEYS.theme, theme, nowMs)
  return theme
}

export function setTypography(
  db: Db,
  typography: TypographySettings,
  nowMs: number,
): TypographySettings {
  upsert(db, SETTING_KEYS.typography, typography, nowMs)
  return typography
}

export function setDailyGoal(db: Db, dailyGoal: number | null, nowMs: number): number | null {
  return asPersistence(() =>
    db.transaction((tx) => {
      ensureDailyGoalHistoryInTransaction(tx, nowMs)
      const day = localDayKey(nowMs)
      tx.insert(schema.settings)
        .values({
          key: SETTING_KEYS.dailyGoal,
          valueJson: JSON.stringify(dailyGoal),
          updatedAt: nowMs,
        })
        .onConflictDoUpdate({
          target: schema.settings.key,
          set: { valueJson: JSON.stringify(dailyGoal), updatedAt: nowMs },
        })
        .run()
      tx.insert(schema.dailyGoalHistory)
        .values({ day, goal: dailyGoal, updatedAt: nowMs })
        .onConflictDoUpdate({
          target: schema.dailyGoalHistory.day,
          set: { goal: dailyGoal, updatedAt: nowMs },
        })
        .run()
      return dailyGoal
    }),
  )
}

const dayKeyPattern = /^\d{4}-\d{2}-\d{2}$/u

export function getDailyGoalHistoryStartDay(db: Db): string | null {
  const row = db
    .select({ valueJson: schema.settings.valueJson })
    .from(schema.settings)
    .where(eq(schema.settings.key, SETTING_KEYS.dailyGoalHistoryStartDay))
    .get()
  if (row === undefined) return null
  const parsed = parseJson(row.valueJson)
  return typeof parsed === 'string' && dayKeyPattern.test(parsed) ? parsed : null
}

/**
 * Seed the effective-day daily-goal history exactly once. Called after
 * migrations and before the renderer bootstraps, or internally by setDailyGoal.
 */
export function ensureDailyGoalHistoryInitialized(db: Db, nowMs: number): string {
  return asPersistence(() =>
    db.transaction((tx) => ensureDailyGoalHistoryInTransaction(tx, nowMs)),
  )
}

function ensureDailyGoalHistoryInTransaction(tx: Db, nowMs: number): string {
  const existing = getDailyGoalHistoryStartDay(tx)
  if (existing !== null) return existing

  const day = localDayKey(nowMs)
  const goalRow = tx
    .select({ valueJson: schema.settings.valueJson })
    .from(schema.settings)
    .where(eq(schema.settings.key, SETTING_KEYS.dailyGoal))
    .get()
  const parsedGoal = dailyGoalSchema.safeParse(parseJson(goalRow?.valueJson ?? 'null'))
  const goal = parsedGoal.success ? parsedGoal.data : null
  tx.insert(schema.dailyGoalHistory)
    .values({ day, goal, updatedAt: nowMs })
    .onConflictDoUpdate({
      target: schema.dailyGoalHistory.day,
      set: { goal, updatedAt: nowMs },
    })
    .run()
  tx.insert(schema.settings)
    .values({
      key: SETTING_KEYS.dailyGoalHistoryStartDay,
      valueJson: JSON.stringify(day),
      updatedAt: nowMs,
    })
    .onConflictDoUpdate({
      target: schema.settings.key,
      set: { valueJson: JSON.stringify(day), updatedAt: nowMs },
    })
    .run()
  return day
}

export function getWindowState(db: Db): WindowState | null {
  const row = db
    .select({ valueJson: schema.settings.valueJson })
    .from(schema.settings)
    .where(eq(schema.settings.key, SETTING_KEYS.windowState))
    .get()

  if (row === undefined) return null
  const parsed = windowStateSchema.safeParse(parseJson(row.valueJson))
  return parsed.success ? parsed.data : null
}

export function setWindowState(db: Db, windowState: WindowState, nowMs: number): void {
  const parsed = windowStateSchema.parse(windowState)
  upsert(db, SETTING_KEYS.windowState, parsed, nowMs)
}

/** v1.6 写作节律设置（提醒 + 番茄钟 + 悬浮条开关），整块存一个 KV。 */
export function getWritingRhythm(db: Db): WritingRhythmSettings {
  const row = db
    .select({ valueJson: schema.settings.valueJson })
    .from(schema.settings)
    .where(eq(schema.settings.key, SETTING_KEYS.writingRhythm))
    .get()
  const parsed = writingRhythmSettingsSchema.safeParse(parseJson(row?.valueJson ?? 'null'))
  return parsed.success ? parsed.data : structuredClone(DEFAULT_WRITING_RHYTHM)
}

export function setWritingRhythm(
  db: Db,
  settings: WritingRhythmSettings,
  nowMs: number,
): WritingRhythmSettings {
  const parsed = writingRhythmSettingsSchema.parse(settings)
  asPersistence(() => upsert(db, SETTING_KEYS.writingRhythm, parsed, nowMs))
  return parsed
}

/** v1.6 引导进度：基础与高级各一条。 */
export function getTourSettings(db: Db): TourSettings {
  const rows = db
    .select({ key: schema.settings.key, valueJson: schema.settings.valueJson })
    .from(schema.settings)
    .where(inArray(schema.settings.key, [SETTING_KEYS.tourBase, SETTING_KEYS.tourAdvanced]))
    .all()
  const map = new Map(rows.map((row) => [row.key, row.valueJson]))
  const read = (key: string): TourProgressDto => {
    const parsed = tourProgressSchema.safeParse(parseJson(map.get(key) ?? 'null'))
    return parsed.success ? parsed.data : { completed: false, stepIndex: 0 }
  }
  const base = read(SETTING_KEYS.tourBase)
  // 老用户兼容：旧 `onboardingSeenV1` 为 true 时视作基础引导已完成，避免突然被弹
  if (!base.completed) {
    const legacy = db
      .select({ valueJson: schema.settings.valueJson })
      .from(schema.settings)
      .where(eq(schema.settings.key, SETTING_KEYS.onboardingSeen))
      .get()
    if (legacy !== undefined && parseJson(legacy.valueJson) === true) {
      return { base: { completed: true, stepIndex: 0 }, advanced: read(SETTING_KEYS.tourAdvanced) }
    }
  }
  return { base, advanced: read(SETTING_KEYS.tourAdvanced) }
}

export function setTourProgress(
  db: Db,
  tour: 'base' | 'advanced',
  progress: TourProgressDto,
  nowMs: number,
): TourSettings {
  const key = tour === 'base' ? SETTING_KEYS.tourBase : SETTING_KEYS.tourAdvanced
  asPersistence(() => upsert(db, key, tourProgressSchema.parse(progress), nowMs))
  return getTourSettings(db)
}