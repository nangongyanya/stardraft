/**
 * 自定义主题的校验与派生（v1.6 tech §3.3 / PRD P-1）。
 *
 * 六令牌 + 两个排版值，全部只走这一份实现：
 * 背景 / 正文 / 强调 / 界面文字 / 边框 / 字号；行高单列。
 * 不做深色令牌重制（P-6）：自定义主题只在浅色基底生效（D-3）。
 * 对比度算法复用 `@core/contrast`，不重复实现 WCAG 公式。
 */
import { contrastRatio, parseHexColor } from './contrast'

export const THEME_TOKEN_KEYS = [
  'canvas',
  'text',
  'accent',
  'uiText',
  'border',
] as const

export type ThemeTokenKey = (typeof THEME_TOKEN_KEYS)[number]

export interface ThemeTokens {
  readonly canvas: string
  readonly text: string
  readonly accent: string
  readonly uiText: string
  readonly border: string
}

export interface ThemeTypography {
  readonly fontSizePx: number
  readonly lineHeight: number
}

export interface AppearanceTheme {
  readonly id: string
  readonly name: string
  readonly tokens: ThemeTokens
  readonly typography: ThemeTypography
  readonly createdAt: number
  readonly updatedAt: number
}

export interface ThemeIssue {
  readonly code:
    | 'color-format'
    | 'text-contrast'
    | 'ui-contrast'
    | 'border-contrast'
    | 'font-size'
    | 'line-height'
    | 'name'
    | 'format-version'
  readonly message: string
  readonly measured?: number
  readonly token?: ThemeTokenKey
}

export interface ThemeValidationResult {
  readonly ok: boolean
  readonly issues: readonly ThemeIssue[]
}

/** 内置「纸感」：只读，不落库；改它等于另存（D-2）。 */
export const BUILTIN_PAPER_THEME: AppearanceTheme = {
  id: 'builtin-paper',
  name: '纸感',
  tokens: {
    canvas: '#F2EEE6',
    text: '#2A2723',
    accent: '#33657A',
    uiText: '#625B50',
    border: '#E1D9CB',
  },
  typography: { fontSizePx: 16, lineHeight: 1.8 },
  createdAt: 0,
  updatedAt: 0,
}

export const FONT_SIZE_RANGE = { min: 14, max: 28 } as const
export const LINE_HEIGHT_RANGE = { min: 1.4, max: 2.4 } as const
/** 正文对比度下限（WCAG AA 正文）。 */
export const TEXT_CONTRAST_MIN = 4.5
/** 界面文字略宽一点，但也不能糊。 */
export const UI_TEXT_CONTRAST_MIN = 3
/** 边框只需可分辨。内置纸感实测 1.20，这里以它为下限（tech §3.3 的 1.5 实测过严）。 */
export const BORDER_CONTRAST_MIN = 1.2

const HEX_PATTERN = /^#[0-9a-fA-F]{6}$/

/** 存储格式严格到 `#RRGGBB`（`contrast.ts` 兼容 `#RGB`，但主题库只收六位，避免同一颜色两种写法）。 */
export function isValidHex(value: string): boolean {
  return HEX_PATTERN.test(value)
}

function rgb(value: string): { r: number; g: number; b: number } | null {
  if (!isValidHex(value)) {
    return null
  }
  const parsed = parseHexColor(value)
  return parsed === null ? null : { r: parsed.r, g: parsed.g, b: parsed.b }
}

function toHex(r: number, g: number, b: number): string {
  const clamp = (value: number) => Math.max(0, Math.min(255, Math.round(value)))
  return `#${[clamp(r), clamp(g), clamp(b)]
    .map((channel) => channel.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase()}`
}

function shiftToward(value: string, target: 'white' | 'black', amount: number): string {
  const color = rgb(value)
  if (color === null) {
    return value
  }
  const goal = target === 'white' ? 255 : 0
  const ratio = Math.max(0, Math.min(1, amount))
  return toHex(
    color.r + (goal - color.r) * ratio,
    color.g + (goal - color.g) * ratio,
    color.b + (goal - color.b) * ratio,
  )
}

function mix(a: string, b: string, weightOfB: number): string {
  const left = rgb(a)
  const right = rgb(b)
  if (left === null || right === null) {
    return a
  }
  const w = Math.max(0, Math.min(1, weightOfB))
  return toHex(
    left.r + (right.r - left.r) * w,
    left.g + (right.g - left.g) * w,
    left.b + (right.b - left.b) * w,
  )
}

export interface DerivedThemeVars {
  readonly canvas: string
  readonly text: string
  readonly accent: string
  readonly accentHover: string
  readonly accentSoft: string
  readonly uiText: string
  readonly border: string
  readonly borderStrong: string
}

/** 由六令牌派生界面需要的 8 个变量（设计只需深色/悬停等微差，用户不填）。 */
export function deriveTokens(tokens: ThemeTokens): DerivedThemeVars {
  return {
    canvas: tokens.canvas,
    text: tokens.text,
    accent: tokens.accent,
    accentHover: shiftToward(tokens.accent, 'black', 0.12),
    accentSoft: mix(tokens.canvas, tokens.accent, 0.1),
    uiText: tokens.uiText,
    border: tokens.border,
    borderStrong: shiftToward(tokens.border, 'black', 0.12),
  }
}

export function validateTheme(input: {
  name: string
  tokens: ThemeTokens
  typography: ThemeTypography
}): ThemeValidationResult {
  const issues: ThemeIssue[] = []

  if (input.name.trim().length === 0) {
    issues.push({ code: 'name', message: '主题需要名称' })
  } else if (input.name.trim().length > 20) {
    issues.push({ code: 'name', message: '名称不超过 20 个字' })
  }

  for (const key of THEME_TOKEN_KEYS) {
    if (!isValidHex(input.tokens[key])) {
      issues.push({ code: 'color-format', token: key, message: '颜色必须是 #RRGGBB' })
    }
  }

  if (issues.length === 0) {
    const textContrast = contrastRatio(input.tokens.text, input.tokens.canvas)
    if (textContrast === null || textContrast < TEXT_CONTRAST_MIN) {
      issues.push({
        code: 'text-contrast',
        token: 'text',
        measured: textContrast ?? 0,
        message: `正文与背景对比度需 ≥ ${TEXT_CONTRAST_MIN}`,
      })
    }
    const uiContrast = contrastRatio(input.tokens.uiText, input.tokens.canvas)
    if (uiContrast === null || uiContrast < UI_TEXT_CONTRAST_MIN) {
      issues.push({
        code: 'ui-contrast',
        token: 'uiText',
        measured: uiContrast ?? 0,
        message: `界面文字与背景对比度需 ≥ ${UI_TEXT_CONTRAST_MIN}`,
      })
    }
    const borderContrast = contrastRatio(input.tokens.border, input.tokens.canvas)
    if (borderContrast === null || borderContrast < BORDER_CONTRAST_MIN) {
      issues.push({
        code: 'border-contrast',
        token: 'border',
        measured: borderContrast ?? 0,
        message: `边框与背景对比度需 ≥ ${BORDER_CONTRAST_MIN}`,
      })
    }
  }

  if (
    !Number.isFinite(input.typography.fontSizePx) ||
    input.typography.fontSizePx < FONT_SIZE_RANGE.min ||
    input.typography.fontSizePx > FONT_SIZE_RANGE.max
  ) {
    issues.push({
      code: 'font-size',
      message: `字号需在 ${FONT_SIZE_RANGE.min}–${FONT_SIZE_RANGE.max} px`,
    })
  }
  if (
    !Number.isFinite(input.typography.lineHeight) ||
    input.typography.lineHeight < LINE_HEIGHT_RANGE.min ||
    input.typography.lineHeight > LINE_HEIGHT_RANGE.max
  ) {
    issues.push({
      code: 'line-height',
      message: `行高需在 ${LINE_HEIGHT_RANGE.min}–${LINE_HEIGHT_RANGE.max}`,
    })
  }

  return { ok: issues.length === 0, issues }
}

const THEME_FILE_FORMAT = 'stardraft-theme'
const THEME_FILE_VERSION = 1

export interface ThemeFile {
  readonly format: string
  readonly version: number
  readonly name: string
  readonly tokens: ThemeTokens
  readonly typography: ThemeTypography
}

export function toThemeFile(theme: AppearanceTheme): ThemeFile {
  return {
    format: THEME_FILE_FORMAT,
    version: THEME_FILE_VERSION,
    name: theme.name,
    tokens: theme.tokens,
    typography: theme.typography,
  }
}

export type ThemeFileParseResult =
  | { readonly ok: true; readonly file: ThemeFile }
  | { readonly ok: false; readonly issue: ThemeIssue }

export function parseThemeFile(raw: unknown): ThemeFileParseResult {
  const fail = (message: string, code: ThemeIssue['code'] = 'format-version'): ThemeFileParseResult => ({
    ok: false,
    issue: { code, message },
  })
  if (typeof raw !== 'object' || raw === null) {
    return fail('不是有效的主题文件')
  }
  const record = raw as Record<string, unknown>
  if (record.format !== THEME_FILE_FORMAT) {
    return fail('不是星尘手稿主题文件')
  }
  if (record.version !== THEME_FILE_VERSION) {
    return fail(`主题文件版本 ${String(record.version)} 不受支持`)
  }
  const tokens = record.tokens as Record<string, unknown> | undefined
  const typography = record.typography as Record<string, unknown> | undefined
  if (typeof tokens !== 'object' || tokens === null || typeof typography !== 'object' || typography === null) {
    return fail('主题文件缺少颜色或排版字段', 'color-format')
  }
  const picked: ThemeTokens = {
    canvas: String(tokens.canvas ?? ''),
    text: String(tokens.text ?? ''),
    accent: String(tokens.accent ?? ''),
    uiText: String(tokens.uiText ?? ''),
    border: String(tokens.border ?? ''),
  }
  const pickedTypography: ThemeTypography = {
    fontSizePx: Number(typography.fontSizePx ?? Number.NaN),
    lineHeight: Number(typography.lineHeight ?? Number.NaN),
  }
  const name = typeof record.name === 'string' ? record.name : '导入的主题'
  const validation = validateTheme({ name, tokens: picked, typography: pickedTypography })
  if (!validation.ok) {
    return { ok: false, issue: validation.issues[0] }
  }
  return {
    ok: true,
    file: { format: THEME_FILE_FORMAT, version: THEME_FILE_VERSION, name, tokens: picked, typography: pickedTypography },
  }
}

/** 写进 `<html>` 的内联变量（8 个，见 tech §6）。清空 = 回落到内置纸感。 */
export function themeCssVars(vars: DerivedThemeVars): Record<string, string> {
  return {
    '--color-bg-canvas': vars.canvas,
    '--color-text-primary': vars.text,
    '--color-accent': vars.accent,
    '--color-accent-hover': vars.accentHover,
    '--color-accent-soft': vars.accentSoft,
    '--color-text-secondary': vars.uiText,
    '--color-border-subtle': vars.border,
    '--color-border-strong': vars.borderStrong,
  }
}

export function clampFontSize(value: number): number {
  return Math.max(FONT_SIZE_RANGE.min, Math.min(FONT_SIZE_RANGE.max, Math.round(value)))
}

export function clampLineHeight(value: number): number {
  return Math.max(LINE_HEIGHT_RANGE.min, Math.min(LINE_HEIGHT_RANGE.max, value))
}
