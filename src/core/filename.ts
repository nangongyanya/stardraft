const INVALID = /[<>:"/\\|?*]|\p{Cc}/gu
const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i
const MAX_BASE_LENGTH = 80

export function sanitizeWindowsFilename(input: string, fallback = '未命名作品'): string {
  let name = input.trim().replace(INVALID, '_').replace(/[. ]+$/g, '')

  if (RESERVED.test(name)) name = `_${name}`

  const characters = Array.from(name)
  if (characters.length > MAX_BASE_LENGTH) {
    name = characters.slice(0, MAX_BASE_LENGTH).join('').replace(/[. ]+$/g, '')
  }

  return name.length > 0 ? name : fallback
}
