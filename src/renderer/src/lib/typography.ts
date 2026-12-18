import type { CSSProperties } from 'react'
import type { FontFamily, TypographySettings } from '@shared/types'

const FONT_STACKS: Record<FontFamily, string> = {
  system: "'Segoe UI Variable Text', 'Segoe UI', 'Microsoft YaHei', sans-serif",
  simsun: "'SimSun', '宋体', serif",
  'microsoft-yahei': "'Microsoft YaHei', '微软雅黑', sans-serif",
  kaiti: "'KaiTi', '楷体', serif",
}

export const FONT_OPTIONS: { value: FontFamily; label: string }[] = [
  { value: 'system', label: '跟随系统默认' },
  { value: 'simsun', label: '宋体' },
  { value: 'microsoft-yahei', label: '微软雅黑' },
  { value: 'kaiti', label: '楷体' },
]

export function fontStack(family: FontFamily): string {
  return FONT_STACKS[family]
}

export function applyTypographyToDocument(typography: TypographySettings): void {
  const style = document.documentElement.style
  style.setProperty('--editor-font-family', fontStack(typography.fontFamily))
  style.setProperty('--editor-font-size', `${typography.fontSizePx}px`)
  style.setProperty('--editor-line-height', String(typography.lineHeight))
  style.setProperty('--editor-paragraph-gap', `${typography.paragraphSpacingPx}px`)
  style.setProperty('--editor-indent', `${typography.firstLineIndentChars}em`)
  style.setProperty('--editor-page-width', `${typography.pageWidthPx}px`)
}

export function previewTextStyle(typography: TypographySettings): CSSProperties {
  return {
    fontFamily: fontStack(typography.fontFamily),
    fontSize: `${typography.fontSizePx}px`,
    lineHeight: typography.lineHeight,
  }
}
