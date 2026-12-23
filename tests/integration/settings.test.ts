import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, DEFAULT_TYPOGRAPHY } from '@shared/defaults'
import * as schema from '../../src/main/db/schema'
import {
  getSettings,
  getWindowState,
  setDailyGoal,
  setTheme,
  setTypography,
  setWindowState,
} from '../../src/main/services/settings'
import { createTestDatabase, type TestDatabase } from './helpers'

let testDb: TestDatabase

beforeEach(() => {
  testDb = createTestDatabase()
})

afterEach(() => {
  testDb.close()
})

describe('settings service', () => {
  it('returns defaults when no settings rows exist', () => {
    expect(getSettings(testDb.db)).toEqual(DEFAULT_SETTINGS)
    expect(getSettings(testDb.db).typography).not.toBe(DEFAULT_TYPOGRAPHY)
  })

  it('persists theme, typography and daily goal and reads them back', () => {
    const now = 1_700_000_000_000
    expect(setTheme(testDb.db, 'dark', now)).toBe('dark')
    const typography = { ...DEFAULT_TYPOGRAPHY, fontFamily: 'kaiti' as const, fontSizePx: 22 }
    expect(setTypography(testDb.db, typography, now)).toEqual(typography)
    expect(setDailyGoal(testDb.db, 2_000, now)).toBe(2_000)

    const settings = getSettings(testDb.db)
    expect(settings).toEqual({
      theme: 'dark',
      typography,
      dailyGoal: 2_000,
      onboardingSeen: false,
    })
  })

  it('allows clearing the daily goal', () => {
    setDailyGoal(testDb.db, 2_000, 1)
    expect(setDailyGoal(testDb.db, null, 2)).toBeNull()
    expect(getSettings(testDb.db).dailyGoal).toBeNull()
  })

  it('falls back to defaults for missing or malformed persisted values', () => {
    const insert = (key: string, valueJson: string) => {
      testDb.db.insert(schema.settings).values({ key, valueJson, updatedAt: 1 }).run()
    }
    insert('theme', JSON.stringify('neon'))
    insert('typography', JSON.stringify({ fontFamily: 'system', fontSizePx: 999 }))
    insert('dailyGoal', JSON.stringify(-5))

    const settings = getSettings(testDb.db)
    expect(settings.theme).toBe('system')
    expect(settings.typography).toEqual(DEFAULT_TYPOGRAPHY)
    expect(settings.dailyGoal).toBeNull()
  })

  it('stores window state as an internal setting and rejects malformed state', () => {
    expect(getWindowState(testDb.db)).toBeNull()
    const state = { x: 100, y: 80, width: 1300, height: 820, isMaximized: true }
    setWindowState(testDb.db, state, 1)
    expect(getWindowState(testDb.db)).toEqual(state)

    testDb.db
      .insert(schema.settings)
      .values({ key: 'windowState', valueJson: JSON.stringify({ x: 'bad' }), updatedAt: 2 })
      .onConflictDoUpdate({
        target: schema.settings.key,
        set: { valueJson: JSON.stringify({ x: 'bad' }), updatedAt: 2 },
      })
      .run()
    expect(getWindowState(testDb.db)).toBeNull()
  })
})
