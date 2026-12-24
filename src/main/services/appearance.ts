import { createHash, randomUUID } from 'node:crypto'
import { copyFile, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { eq, inArray } from 'drizzle-orm'
import type {
  AppearanceSettings,
  AppearanceTheme,
  AppearanceThemeInput,
  ImportedFont,
  ThemeFileOutcome,
  TypographySettings,
} from '@shared/types'
import { DEFAULT_APPEARANCE, DEFAULT_TYPOGRAPHY } from '@shared/defaults'
import {
  BUILTIN_PAPER_THEME,
  parseThemeFile,
  toThemeFile,
  validateTheme,
  type ThemeIssue,
} from '@core/appearance'
import {
  defaultFontName,
  sortImportedFonts,
  validateFontImport,
} from '@core/font-list'
import * as schema from '../db/schema'
import type { Db } from '../db/repositories'
import { AppError, asPersistence } from '../errors'

export const APPEARANCE_KEYS = {
  themes: 'appearance.themes',
  activeThemeId: 'appearance.activeThemeId',
  fonts: 'appearance.fonts',
} as const

function parseJson(value: string | undefined): unknown {
  if (value === undefined) {
    return undefined
  }
  try {
    return JSON.parse(value) as unknown
  } catch {
    return undefined
  }
}

function readValue(db: Db, key: string): unknown {
  const row = db
    .select({ valueJson: schema.settings.valueJson })
    .from(schema.settings)
    .where(eq(schema.settings.key, key))
    .get()
  return parseJson(row?.valueJson)
}

function writeValue(db: Db, key: string, value: unknown, nowMs: number): void {
  db.insert(schema.settings)
    .values({ key, valueJson: JSON.stringify(value), updatedAt: nowMs })
    .onConflictDoUpdate({
      target: schema.settings.key,
      set: { valueJson: JSON.stringify(value), updatedAt: nowMs },
    })
    .run()
}

function isThemeShape(value: unknown): value is AppearanceTheme {
  if (typeof value !== 'object' || value === null) {
    return false
  }
  const record = value as Record<string, unknown>
  return (
    typeof record.id === 'string' &&
    typeof record.name === 'string' &&
    typeof record.tokens === 'object' &&
    record.tokens !== null &&
    typeof record.typography === 'object' &&
    record.typography !== null
  )
}

function isFontShape(value: unknown): value is ImportedFont {
  if (typeof value !== 'object' || value === null) {
    return false
  }
  const record = value as Record<string, unknown>
  return (
    typeof record.id === 'string' &&
    typeof record.name === 'string' &&
    typeof record.fileName === 'string' &&
    typeof record.bytes === 'number' &&
    typeof record.importedAt === 'number'
  )
}

export function getAppearance(db: Db): AppearanceSettings {
  const themesRaw = readValue(db, APPEARANCE_KEYS.themes)
  const themes = Array.isArray(themesRaw) ? themesRaw.filter(isThemeShape) : []
  const fontsRaw = readValue(db, APPEARANCE_KEYS.fonts)
  const fonts = Array.isArray(fontsRaw) ? sortImportedFonts(fontsRaw.filter(isFontShape)) : []
  const activeRaw = readValue(db, APPEARANCE_KEYS.activeThemeId)
  const activeThemeId =
    typeof activeRaw === 'string' && themes.some((theme) => theme.id === activeRaw) ? activeRaw : null
  return { themes, activeThemeId, fonts: [...fonts] }
}

function issueToError(issues: readonly ThemeIssue[]): AppError {
  const first = issues[0]
  const measured = first?.measured === undefined ? '' : `（当前 ${first.measured}:1）`
  return new AppError('VALIDATION_FAILED', `${first?.message ?? '主题不合法'}${measured}`)
}

/**
 * 新建或更新主题。`id` 为空 = 新建；传入内置「纸感」的 id = 另存为（内置主题不可写库，D-2）。
 */
export function upsertTheme(db: Db, input: AppearanceThemeInput, nowMs: number): AppearanceTheme {
  const validation = validateTheme({
    name: input.name,
    tokens: input.tokens,
    typography: input.typography,
  })
  if (!validation.ok) {
    throw issueToError(validation.issues)
  }
  return asPersistence(() =>
    db.transaction((tx) => {
      const current = getAppearance(tx)
      const isBuiltin = input.id === BUILTIN_PAPER_THEME.id
      const existing =
        input.id === null || input.id === undefined || isBuiltin
          ? undefined
          : current.themes.find((theme) => theme.id === input.id)
      const theme: AppearanceTheme = {
        id: existing?.id ?? randomUUID(),
        name: input.name.trim(),
        tokens: input.tokens,
        typography: input.typography,
        createdAt: existing?.createdAt ?? nowMs,
        updatedAt: nowMs,
      }
      const themes = existing === undefined
        ? [...current.themes, theme]
        : current.themes.map((item) => (item.id === existing.id ? theme : item))
      writeValue(tx, APPEARANCE_KEYS.themes, themes, nowMs)
      return theme
    }),
  )
}

export function deleteTheme(
  db: Db,
  id: string,
  nowMs: number,
): { appearance: AppearanceSettings } {
  return asPersistence(() =>
    db.transaction((tx) => {
      const current = getAppearance(tx)
      if (!current.themes.some((theme) => theme.id === id)) {
        throw new AppError('NOT_FOUND', '主题不存在或已被删除')
      }
      const themes = current.themes.filter((theme) => theme.id !== id)
      writeValue(tx, APPEARANCE_KEYS.themes, themes, nowMs)
      // 删的是正在用的主题 → 先回落到内置纸感（D-2）
      if (current.activeThemeId === id) {
        writeValue(tx, APPEARANCE_KEYS.activeThemeId, null, nowMs)
      }
      return { appearance: { ...current, themes, activeThemeId: current.activeThemeId === id ? null : current.activeThemeId } }
    }),
  )
}

export interface ActiveThemeResult {
  readonly appearance: AppearanceSettings
  readonly typography: TypographySettings
}

export function setActiveTheme(
  db: Db,
  id: string | null,
  nowMs: number,
): ActiveThemeResult {
  return asPersistence(() =>
    db.transaction((tx) => {
      const current = getAppearance(tx)
      const theme = id === null ? undefined : current.themes.find((item) => item.id === id)
      if (id !== null && theme === undefined) {
        throw new AppError('NOT_FOUND', '主题不存在或已被删除')
      }
      writeValue(tx, APPEARANCE_KEYS.activeThemeId, theme?.id ?? null, nowMs)
      const typographyRow = tx
        .select({ valueJson: schema.settings.valueJson })
        .from(schema.settings)
        .where(eq(schema.settings.key, 'typography'))
        .get()
      const parsed = parseJson(typographyRow?.valueJson)
      const base: TypographySettings =
        typeof parsed === 'object' && parsed !== null
          ? { ...DEFAULT_TYPOGRAPHY, ...(parsed as Partial<TypographySettings>) }
          : { ...DEFAULT_TYPOGRAPHY }
      // 自定义主题自带字号行高（D-3：只在浅色基底生效，同时把模式置 light）
      const typography: TypographySettings =
        theme === undefined
          ? base
          : {
              ...base,
              fontSizePx: theme.typography.fontSizePx,
              lineHeight: theme.typography.lineHeight,
            }
      if (theme !== undefined) {
        writeValue(tx, 'typography', typography, nowMs)
        writeValue(tx, 'theme', 'light', nowMs)
      }
      return {
        appearance: { ...current, activeThemeId: theme?.id ?? null },
        typography,
      }
    }),
  )
}

export interface ThemeFilePathResult {
  readonly outcome: ThemeFileOutcome
}

export async function exportThemeToFile(
  db: Db,
  id: string,
  targetPath: string,
): Promise<ThemeFileOutcome> {
  const appearance = getAppearance(db)
  const theme = appearance.themes.find((item) => item.id === id)
  if (theme === undefined) {
    throw new AppError('NOT_FOUND', '主题不存在或已被删除')
  }
  await asPersistenceAsync(() => writeFile(targetPath, JSON.stringify(toThemeFile(theme), null, 2), 'utf8'))
  return { ok: true, theme, path: targetPath, conflict: false, message: null }
}

export async function importThemeFromFile(
  db: Db,
  sourcePath: string,
  mode: 'overwrite' | 'duplicate' | undefined,
  nowMs: number,
): Promise<ThemeFileOutcome> {
  const raw = await asPersistenceAsync(() => readFile(sourcePath, 'utf8'))
  let parsedJson: unknown
  try {
    parsedJson = JSON.parse(raw) as unknown
  } catch {
    throw new AppError('VALIDATION_FAILED', '不是有效的主题文件（JSON 解析失败）')
  }
  const parsed = parseThemeFile(parsedJson)
  if (!parsed.ok) {
    throw new AppError('VALIDATION_FAILED', parsed.issue.message)
  }
  const appearance = getAppearance(db)
  const sameName = appearance.themes.find((theme) => theme.name === parsed.file.name)
  if (sameName !== undefined && mode === undefined) {
    return { ok: false, theme: sameName, path: sourcePath, conflict: true, message: null }
  }
  if (sameName !== undefined && mode === 'overwrite') {
    const theme = upsertTheme(
      db,
      {
        id: sameName.id,
        name: parsed.file.name,
        tokens: parsed.file.tokens,
        typography: parsed.file.typography,
      },
      nowMs,
    )
    return { ok: true, theme, path: sourcePath, conflict: false, message: null }
  }
  const name = sameName === undefined ? parsed.file.name : `${parsed.file.name} 副本`
  const theme = upsertTheme(
    db,
    { id: null, name, tokens: parsed.file.tokens, typography: parsed.file.typography },
    nowMs,
  )
  return { ok: true, theme, path: sourcePath, conflict: false, message: null }
}

export function fontsDirFor(userDataDir: string): string {
  return join(userDataDir, 'fonts')
}

/** 已导入字体文件的绝对路径；清单里没有的文件名一律拒绝（防路径穿越）。 */
export function resolveFontFile(fontsDir: string, fileName: string, fonts: readonly ImportedFont[]): string | null {
  const safe = basename(fileName)
  if (safe !== fileName) {
    return null
  }
  if (!fonts.some((font) => font.fileName === safe)) {
    return null
  }
  return join(fontsDir, safe)
}

export interface FontImportResult {
  readonly font: ImportedFont
  readonly appearance: AppearanceSettings
}

export async function importFontFile(
  db: Db,
  fontsDir: string,
  sourcePath: string,
  nowMs: number,
): Promise<FontImportResult> {
  const fileName = basename(sourcePath)
  const info = await asPersistenceAsync(() => stat(sourcePath))
  const current = getAppearance(db)
  const existingTotal = current.fonts.reduce((sum, font) => sum + font.bytes, 0)
  const check = validateFontImport({
    fileName,
    bytes: info.size,
    existingTotalBytes: existingTotal,
  })
  if (!check.ok) {
    throw new AppError(
      check.code === 'extension' ? 'VALIDATION_FAILED' : 'LIMIT_EXCEEDED',
      check.message,
    )
  }
  const ext = fileName.slice(fileName.lastIndexOf('.')).toLowerCase()
  const id = createHash('sha1')
    .update(`${fileName}:${info.size}:${nowMs}`)
    .digest('hex')
    .slice(0, 16)
  const storedName = `${id}${ext}`
  await asPersistenceAsync(async () => {
    await mkdir(fontsDir, { recursive: true })
    await copyFile(sourcePath, join(fontsDir, storedName))
  })
  const font: ImportedFont = {
    id,
    name: defaultFontName(fileName),
    fileName: storedName,
    bytes: info.size,
    importedAt: nowMs,
  }
  return asPersistence(() =>
    db.transaction((tx) => {
      const latest = getAppearance(tx)
      const fonts = sortImportedFonts([...latest.fonts, font])
      writeValue(tx, APPEARANCE_KEYS.fonts, fonts, nowMs)
      return { font, appearance: { ...latest, fonts: [...fonts] } }
    }),
  )
}

export function renameFont(
  db: Db,
  id: string,
  name: string,
  nowMs: number,
): AppearanceSettings {
  return asPersistence(() =>
    db.transaction((tx) => {
      const current = getAppearance(tx)
      if (!current.fonts.some((font) => font.id === id)) {
        throw new AppError('NOT_FOUND', '字体不存在或已被删除')
      }
      const fonts = current.fonts.map((font) => (font.id === id ? { ...font, name: name.trim() } : font))
      writeValue(tx, APPEARANCE_KEYS.fonts, fonts, nowMs)
      return { ...current, fonts }
    }),
  )
}

export interface FontDeleteResult {
  readonly appearance: AppearanceSettings
  readonly typography: TypographySettings
}

/**
 * 删字体：先让引用它的字体设置回退到系统默认，再删文件与清单（tech §5.2）。
 */
export async function deleteFont(
  db: Db,
  fontsDir: string,
  id: string,
  nowMs: number,
): Promise<FontDeleteResult> {
  const current = getAppearance(db)
  const font = current.fonts.find((item) => item.id === id)
  if (font === undefined) {
    throw new AppError('NOT_FOUND', '字体不存在或已被删除')
  }
  const typographyRow = db
    .select({ valueJson: schema.settings.valueJson })
    .from(schema.settings)
    .where(inArray(schema.settings.key, ['typography']))
    .get()
  const parsed = parseJson(typographyRow?.valueJson)
  const base: TypographySettings =
    typeof parsed === 'object' && parsed !== null
      ? { ...DEFAULT_TYPOGRAPHY, ...(parsed as Partial<TypographySettings>) }
      : { ...DEFAULT_TYPOGRAPHY }
  const token = `SD-${id}`
  const typography: TypographySettings = {
    ...base,
    fontFamily: base.fontFamily === token ? 'system' : base.fontFamily,
    uiFontFamily: base.uiFontFamily === token ? 'system' : base.uiFontFamily,
  }
  const result = asPersistence(() =>
    db.transaction((tx) => {
      const latest = getAppearance(tx)
      const fonts = latest.fonts.filter((item) => item.id !== id)
      writeValue(tx, APPEARANCE_KEYS.fonts, fonts, nowMs)
      writeValue(tx, 'typography', typography, nowMs)
      return { appearance: { ...latest, fonts }, typography }
    }),
  )
  await asPersistenceAsync(() => rm(join(fontsDir, font.fileName), { force: true }))
  return result
}

export function defaultAppearance(): AppearanceSettings {
  return { ...DEFAULT_APPEARANCE }
}

async function asPersistenceAsync<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run()
  } catch (error) {
    throw asPersistenceError(error)
  }
}

function asPersistenceError(error: unknown): AppError {
  if (error instanceof AppError) {
    return error
  }
  const message = error instanceof Error ? error.message : String(error)
  return new AppError('PERSISTENCE_FAILED', `写入外观设置失败：${message}`)
}
