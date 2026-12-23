import { eq, inArray } from 'drizzle-orm'
import type { SettingsDto, Theme, TypographySettings, WindowState } from '@shared/types'
import {
  dailyGoalSchema,
  themeSchema,
  typographySettingsSchema,
  windowStateSchema,
} from '@shared/schemas'
import { DEFAULT_SETTINGS, DEFAULT_TYPOGRAPHY } from '@shared/defaults'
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
