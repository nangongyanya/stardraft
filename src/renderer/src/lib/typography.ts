import type { CSSProperties } from 'react'
import type { FontFamily, ImportedFont, TypographySettings } from '@shared/types'
import { FONT_SYSTEM_VALUE, resolveFontFamily } from '@core/font-list'

/** 系统默认字体栈：所有其它字体名都接在它前面做兜底。 */
const SYSTEM_STACK =
  "'Segoe UI Variable Text', 'Segoe UI', 'Microsoft YaHei', sans-serif"

/**
 * `typography.fontFamily` 的三种形态（v1.6 P-2）：
 * `system` = 跟着系统默认；`SD-<id>` = 已导入字体；其它 = 手输的字体名。
 */
export function fontStack(family: FontFamily, importedFonts: readonly ImportedFont[] = []): string {
  const resolved = resolveFontFamily(family, importedFonts)
  if (resolved.source === 'system') {
    return SYSTEM_STACK
  }
  return `'${resolved.fontFamily}', ${SYSTEM_STACK}`
}

/** 已导入字体注入 `@font-face`；文件被删或加载失败时自动回落到系统栈。 */
export function applyImportedFontFaces(fonts: readonly ImportedFont[]): void {
  const id = 'stardraft-imported-fonts'
  let style = document.getElementById(id)
  if (style === null) {
    style = document.createElement('style')
    style.id = id
    document.head.append(style)
  }
  style.textContent = fonts
    .map(
      (font) =>
        `@font-face{font-family:'SD-${font.id}';src:url('stardraft-font://local/${encodeURIComponent(font.fileName)}');font-display:swap;}`,
    )
    .join('\n')
}

export function applyTypographyToDocument(
  typography: TypographySettings,
  importedFonts: readonly ImportedFont[] = [],
): void {
  const style = document.documentElement.style
  const body = fontStack(typography.fontFamily, importedFonts)
  const ui = fontStack(typography.uiFontFamily, importedFonts)
  style.setProperty('--editor-font-family', body)
  style.setProperty('--font-ui', ui)
  style.setProperty('--editor-font-size', `${typography.fontSizePx}px`)
  style.setProperty('--editor-line-height', String(typography.lineHeight))
  style.setProperty('--editor-paragraph-gap', `${typography.paragraphSpacingPx}px`)
  style.setProperty('--editor-indent', `${typography.firstLineIndentChars}em`)
  style.setProperty('--editor-page-width', `${typography.pageWidthPx}px`)
}

export function previewTextStyle(
  typography: TypographySettings,
  importedFonts: readonly ImportedFont[] = [],
): CSSProperties {
  return {
    fontFamily: fontStack(typography.fontFamily, importedFonts),
    fontSize: `${typography.fontSizePx}px`,
    lineHeight: typography.lineHeight,
  }
}

export { FONT_SYSTEM_VALUE }
