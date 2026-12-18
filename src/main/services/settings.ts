import { eq, inArray } from 'drizzle-orm'
import type { SettingsDto, Theme, TypographySettings, WindowState } from '@shared/types'
import {
  dailyGoalSchema,
  themeSchema,
  typographySettingsSchema,
  windowStateSchema,
} from '@shared/schemas'
import { DEFAULT_SETTINGS, DEFAULT_TYPOGRAPHY } from '@shared/defaults'
import * as schema from '../db/schema'
import type { Db } from '../db/repositories'

export const SETTING_KEYS = {
  theme: 'theme',
  typography: 'typography',
  dailyGoal: 'dailyGoal',
  windowState: 'windowState',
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
    .where(inArray(schema.settings.key, [SETTING_KEYS.theme, SETTING_KEYS.typography, SETTING_KEYS.dailyGoal]))
    .all()

  const values = new Map(rows.map((row) => [row.key, row.valueJson]))

  const parsedTheme = themeSchema.safeParse(parseJson(values.get(SETTING_KEYS.theme) ?? 'null'))
  const parsedTypography = typographySettingsSchema.safeParse(
    parseJson(values.get(SETTING_KEYS.typography) ?? 'null'),
  )
  const parsedGoal = dailyGoalSchema.safeParse(parseJson(values.get(SETTING_KEYS.dailyGoal) ?? 'null'))

  return {
    theme: parsedTheme.success ? parsedTheme.data : DEFAULT_SETTINGS.theme,
    typography: parsedTypography.success
      ? parsedTypography.data
      : { ...DEFAULT_TYPOGRAPHY },
    dailyGoal: parsedGoal.success ? parsedGoal.data : null,
  }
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
  upsert(db, SETTING_KEYS.dailyGoal, dailyGoal, nowMs)
  return dailyGoal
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
