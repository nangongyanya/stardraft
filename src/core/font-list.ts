/**
 * 本机与已导入字体的过滤、排序与命名（v1.6 tech §5.1 / §3.3）。
 *
 * 三条路（P-2）：本机字体可搜索枚举、手输字体名兜底、导入字体文件。
 * 这里只处理「列表怎么排、怎么搜」，不碰系统 API。
 */

export interface LocalFontLike {
  readonly family: string
  readonly fullName?: string
  readonly postscriptName?: string
}

export interface ImportedFontLike {
  readonly id: string
  readonly name: string
  readonly fileName: string
  readonly bytes: number
  readonly importedAt: number
}

export interface FontOption {
  readonly id: string
  /** 展示名（本机字体 = family，已导入 = 用户命名）。 */
  readonly label: string
  readonly source: 'system' | 'imported' | 'manual'
  /** 用于 `font-family` 的真实取值。 */
  readonly fontFamily: string
}

export const FONT_SYSTEM_VALUE = 'system'

const CJK_PATTERN = /[\u3400-\u9fff\uf900-\ufaff]/

export function hasCjk(value: string): boolean {
  return CJK_PATTERN.test(value)
}

/**
 * 过滤 + 去重 + 排序：
 * 1. 关键词同时匹配 family / fullName / postscriptName（大小写不敏感）；
 * 2. 按 family 去重（同一字体有 Regular/Bold 等多条）；
 * 3. 中文名排前，其余按字母序。
 */
export function filterFonts(fonts: readonly LocalFontLike[], keyword: string): readonly LocalFontLike[] {
  const trimmed = keyword.trim().toLowerCase()
  const seen = new Set<string>()
  const matched: LocalFontLike[] = []
  for (const font of fonts) {
    const family = font.family?.trim() ?? ''
    if (family.length === 0) {
      continue
    }
    const key = family.toLowerCase()
    if (seen.has(key)) {
      continue
    }
    if (trimmed.length > 0) {
      const haystack = [family, font.fullName ?? '', font.postscriptName ?? '']
        .join('\u0000')
        .toLowerCase()
      if (!haystack.includes(trimmed)) {
        continue
      }
    }
    seen.add(key)
    matched.push(font)
  }
  return matched.sort((a, b) => {
    const aCjk = hasCjk(a.family)
    const bCjk = hasCjk(b.family)
    if (aCjk !== bCjk) {
      return aCjk ? -1 : 1
    }
    return a.family.localeCompare(b.family, 'zh-Hans-CN')
  })
}

/** 已导入字体按导入时间倒序（最新在最上面）。 */
export function sortImportedFonts(fonts: readonly ImportedFontLike[]): readonly ImportedFontLike[] {
  return [...fonts].sort((a, b) => b.importedAt - a.importedAt || a.id.localeCompare(b.id))
}

export function buildFontOptions(
  localFonts: readonly LocalFontLike[],
  importedFonts: readonly ImportedFontLike[],
): readonly FontOption[] {
  const system: FontOption[] = filterFonts(localFonts, '').map((font) => ({
    id: `system:${font.family}`,
    label: font.family,
    source: 'system',
    fontFamily: font.family,
  }))
  const imported: FontOption[] = sortImportedFonts(importedFonts).map((font) => ({
    id: `imported:${font.id}`,
    label: font.name,
    source: 'imported',
    fontFamily: `SD-${font.id}`,
  }))
  return [...imported, ...system]
}

/** `typography.fontFamily` 的三种形态：`system` / `SD-<id>` / 手输入的字体名。 */
export function resolveFontFamily(
  value: string,
  importedFonts: readonly ImportedFontLike[],
): { readonly source: 'system' | 'imported' | 'manual'; readonly fontFamily: string } {
  if (value === FONT_SYSTEM_VALUE || value === '') {
    return { source: 'system', fontFamily: FONT_SYSTEM_VALUE }
  }
  if (value.startsWith('SD-')) {
    const id = value.slice(3)
    const found = importedFonts.find((font) => font.id === id)
    // 字体文件被删了就回退系统字体，而不是留一个永远加载不出来的名字
    return found === undefined
      ? { source: 'system', fontFamily: FONT_SYSTEM_VALUE }
      : { source: 'imported', fontFamily: value }
  }
  return { source: 'manual', fontFamily: value }
}

export const FONT_EXTENSIONS = ['ttf', 'otf', 'ttc'] as const
export const FONT_FILE_MAX_BYTES = 30 * 1024 * 1024
export const FONT_TOTAL_MAX_BYTES = 200 * 1024 * 1024

export type FontImportRejection =
  | { readonly ok: false; readonly code: 'extension'; readonly message: string }
  | { readonly ok: false; readonly code: 'too-large'; readonly message: string }
  | { readonly ok: false; readonly code: 'total-too-large'; readonly message: string }

/** 导入前的静态校验（大文件读进内存前就拒绝）。 */
export function validateFontImport(input: {
  fileName: string
  bytes: number
  existingTotalBytes: number
}): { readonly ok: true } | FontImportRejection {
  const lower = input.fileName.toLowerCase()
  const dot = lower.lastIndexOf('.')
  const ext = dot === -1 ? '' : lower.slice(dot + 1)
  if (!FONT_EXTENSIONS.includes(ext as (typeof FONT_EXTENSIONS)[number])) {
    return { ok: false, code: 'extension', message: `只支持 ${FONT_EXTENSIONS.join(' / ')}` }
  }
  if (input.bytes > FONT_FILE_MAX_BYTES) {
    return { ok: false, code: 'too-large', message: '单个字体文件不能超过 30 MB' }
  }
  if (input.existingTotalBytes + input.bytes > FONT_TOTAL_MAX_BYTES) {
    return { ok: false, code: 'total-too-large', message: '已导入字体总量不能超过 200 MB' }
  }
  return { ok: true }
}

/** 默认显示名：文件名去扩展名。 */
export function defaultFontName(fileName: string): string {
  const dot = fileName.lastIndexOf('.')
  const base = dot === -1 ? fileName : fileName.slice(0, dot)
  return base.trim().slice(0, 60) || '导入的字体'
}
