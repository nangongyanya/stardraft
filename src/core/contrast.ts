export interface RgbColor {
  r: number
  g: number
  b: number
}

/** Parse #rgb or #rrggbb. Returns null for non-hex input. */
export function parseHexColor(value: string): RgbColor | null {
  const match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/iu.exec(value.trim())
  if (match === null) return null
  const hex = match[1]!.length === 3 ? Array.from(match[1]!, (char) => char + char).join('') : match[1]!
  return { r: Number.parseInt(hex.slice(0, 2), 16), g: Number.parseInt(hex.slice(2, 4), 16), b: Number.parseInt(hex.slice(4, 6), 16) }
}

export function relativeLuminance(color: RgbColor): number {
  const linear = (channel: number): number => {
    const value = channel / 255
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * linear(color.r) + 0.7152 * linear(color.g) + 0.0722 * linear(color.b)
}

/** WCAG 2.1 contrast ratio, rounded to two decimals. */
export function contrastRatio(foreground: string, background: string): number | null {
  const a = parseHexColor(foreground)
  const b = parseHexColor(background)
  if (a === null || b === null) return null
  const l1 = relativeLuminance(a)
  const l2 = relativeLuminance(b)
  return Math.round(((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)) * 100) / 100
}
