import type { AppearanceSettings, AppearanceTheme } from '@shared/types'
import { deriveTokens, themeCssVars } from '@core/appearance'

const RESET_KEYS = [
  '--color-bg-canvas',
  '--color-text-primary',
  '--color-accent',
  '--color-accent-hover',
  '--color-accent-soft',
  '--color-text-secondary',
  '--color-border-subtle',
  '--color-border-strong',
]

/**
 * 主题落地的唯一出口（v1.6 tech §6）。
 *
 * 选中内置「纸感」时**清空**内联变量、回落到 `app.css` 的 `:root`，
 * 保证默认外观与 v1.5 像素级一致；自定义主题只写 8 个变量。
 */
export function applyAppearanceToDocument(appearance: AppearanceSettings): AppearanceTheme | null {
  const active =
    appearance.activeThemeId === null
      ? undefined
      : appearance.themes.find((theme) => theme.id === appearance.activeThemeId)
  const style = document.documentElement.style
  if (active === undefined) {
    for (const key of RESET_KEYS) {
      style.removeProperty(key)
    }
    return null
  }
  const vars = themeCssVars(deriveTokens(active.tokens))
  for (const [key, value] of Object.entries(vars)) {
    style.setProperty(key, value)
  }
  return active
}
