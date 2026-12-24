import { describe, expect, it } from 'vitest'
import {
  BUILTIN_PAPER_THEME,
  deriveTokens,
  isValidHex,
  parseThemeFile,
  themeCssVars,
  toThemeFile,
  validateTheme,
} from '../../src/core/appearance'

const goodTokens = { ...BUILTIN_PAPER_THEME.tokens }
const goodTypography = { fontSizePx: 17, lineHeight: 1.9 }

describe('appearance', () => {
  it('只认 #RRGGBB', () => {
    expect(isValidHex('#F2EEE6')).toBe(true)
    expect(isValidHex('#f2eee6')).toBe(true)
    expect(isValidHex('#FFF')).toBe(false)
    expect(isValidHex('F2EEE6')).toBe(false)
  })

  it('内置纸感通过全部校验（它必须永远合法）', () => {
    const result = validateTheme({ name: BUILTIN_PAPER_THEME.name, tokens: goodTokens, typography: goodTypography })
    expect(result.issues).toEqual([])
    expect(result.ok).toBe(true)
  })

  it('正文/界面/边框对比度不足分别报错', () => {
    const lowText = validateTheme({
      name: '灰字',
      tokens: { ...goodTokens, text: '#D8D2C6' },
      typography: goodTypography,
    })
    expect(lowText.ok).toBe(false)
    expect(lowText.issues.some((issue) => issue.code === 'text-contrast')).toBe(true)

    const lowUi = validateTheme({
      name: '淡界面字',
      tokens: { ...goodTokens, uiText: '#E7E1D6' },
      typography: goodTypography,
    })
    expect(lowUi.issues.some((issue) => issue.code === 'ui-contrast')).toBe(true)

    const lowBorder = validateTheme({
      name: '看不见的边框',
      tokens: { ...goodTokens, border: '#F2EEE6' },
      typography: goodTypography,
    })
    expect(lowBorder.issues.some((issue) => issue.code === 'border-contrast')).toBe(true)
  })

  it('名称与字号行高有边界', () => {
    expect(
      validateTheme({ name: '  ', tokens: goodTokens, typography: goodTypography }).issues[0]?.code,
    ).toBe('name')
    expect(
      validateTheme({ name: '一'.repeat(21), tokens: goodTokens, typography: goodTypography }).issues[0]?.code,
    ).toBe('name')
    expect(
      validateTheme({ name: 'ok', tokens: goodTokens, typography: { fontSizePx: 29, lineHeight: 1.8 } }).issues[0]
        ?.code,
    ).toBe('font-size')
    expect(
      validateTheme({ name: 'ok', tokens: goodTokens, typography: { fontSizePx: 16, lineHeight: 2.5 } }).issues[0]
        ?.code,
    ).toBe('line-height')
    expect(
      validateTheme({ name: 'ok', tokens: { ...goodTokens, accent: 'blue' }, typography: goodTypography }).issues[0]
        ?.code,
    ).toBe('color-format')
  })

  it('派生 8 个变量：悬停更深、边框更实', () => {
    const derived = deriveTokens(goodTokens)
    expect(derived.canvas).toBe(goodTokens.canvas)
    expect(derived.accentHover).not.toBe(goodTokens.accent)
    expect(derived.borderStrong).not.toBe(goodTokens.border)
    const vars = themeCssVars(derived)
    expect(Object.keys(vars)).toHaveLength(8)
    expect(vars['--color-bg-canvas']).toBe(goodTokens.canvas)
    expect(vars['--color-text-secondary']).toBe(goodTokens.uiText)
  })

  it('主题文件可往返，格式/版本不对直接拒绝', () => {
    const file = toThemeFile(BUILTIN_PAPER_THEME)
    const parsed = parseThemeFile(JSON.parse(JSON.stringify(file)))
    expect(parsed.ok).toBe(true)
    if (parsed.ok) {
      expect(parsed.file.tokens).toEqual(BUILTIN_PAPER_THEME.tokens)
      expect(parsed.file.typography).toEqual(BUILTIN_PAPER_THEME.typography)
    }

    expect(parseThemeFile({ format: 'other' }).ok).toBe(false)
    expect(parseThemeFile({ ...file, version: 9 }).ok).toBe(false)
    expect(parseThemeFile(null).ok).toBe(false)
    expect(parseThemeFile({ ...file, tokens: { ...file.tokens, text: '#FFFDF9' } }).ok).toBe(false)
  })
})
