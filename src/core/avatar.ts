/**
 * 设定实体头像的纯规则（无 IO、无 Electron）。
 *
 * 口径：原图只允许常见位图格式且不超过 5 MB；落盘统一为 256×256 JPEG，
 * 文件名用内容哈希，天然去重；渲染层通过 stardraft-avatar:// 读取。
 */

export const AVATAR_SIZE = 256
export const AVATAR_JPEG_QUALITY = 82
export const AVATAR_MAX_SOURCE_BYTES = 5 * 1024 * 1024
export const AVATAR_MAX_STORED_BYTES = 512 * 1024
export const AVATAR_STORED_EXTENSION = '.jpg'
export const AVATAR_ACCEPTED_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.webp', '.bmp'] as const
export const AVATAR_PROTOCOL = 'stardraft-avatar'

export type AvatarSourceProblem = 'extension' | 'size'

export interface AvatarSourceCheck {
  readonly ok: boolean
  readonly problem: AvatarSourceProblem | null
  readonly message: string | null
}

function extensionOf(fileName: string): string {
  const dot = fileName.lastIndexOf('.')
  return dot <= 0 ? '' : fileName.slice(dot).toLowerCase()
}

export function isAcceptedAvatarExtension(fileName: string): boolean {
  return (AVATAR_ACCEPTED_EXTENSIONS as readonly string[]).includes(extensionOf(fileName))
}

export function validateAvatarSource(input: { fileName: string; bytes: number }): AvatarSourceCheck {
  if (!isAcceptedAvatarExtension(input.fileName)) {
    return {
      ok: false,
      problem: 'extension',
      message: `头像仅支持 ${AVATAR_ACCEPTED_EXTENSIONS.join(' / ')} 格式的图片。`,
    }
  }
  if (!Number.isFinite(input.bytes) || input.bytes <= 0) {
    return { ok: false, problem: 'size', message: '头像文件为空，无法读取。' }
  }
  if (input.bytes > AVATAR_MAX_SOURCE_BYTES) {
    return {
      ok: false,
      problem: 'size',
      message: `头像原图不能超过 ${Math.round(AVATAR_MAX_SOURCE_BYTES / (1024 * 1024))} MB。`,
    }
  }
  return { ok: true, problem: null, message: null }
}

const AVATAR_FILE_RE = /^[a-f0-9]{16,64}\.jpg$/u

/** 落盘文件名：内容哈希 + .jpg。 */
export function avatarFileNameForHash(hash: string): string {
  const normalized = hash.toLowerCase()
  if (!/^[a-f0-9]{16,64}$/u.test(normalized)) {
    throw new Error('avatar hash must be lowercase hex')
  }
  return `${normalized}${AVATAR_STORED_EXTENSION}`
}

export function isAvatarFileName(value: string): boolean {
  return AVATAR_FILE_RE.test(value)
}

/** 渲染层使用的地资源地址（与 stardraft-font:// 同构：local/ 前缀 + 文件名）。 */
export function avatarUrl(fileName: string): string {
  return `${AVATAR_PROTOCOL}://local/${encodeURIComponent(fileName)}`
}

/**
 * 从 `stardraft-*://local/<file>` 这类地址里取文件名。
 *
 * `standard: true` 的 scheme 会按 WHATWG URL 解析：`scheme://local/x.jpg` 得到
 * host=`local`、pathname=`/x.jpg`，所以不能按 `/local/` 前缀截取。这里同时接受
 * `/<file>` 与 `/local/<file>`，其余形态（多级路径、空值、非法转义）返回空串，
 * 由调用方的白名单拒掉。
 */
export function fileNameFromProtocolUrl(url: URL): string {
  let decoded: string
  try {
    decoded = decodeURIComponent(url.pathname)
  } catch {
    return ''
  }
  const segments = decoded.split('/').filter((segment) => segment !== '')
  if (segments.length === 1) return segments[0] ?? ''
  if (segments.length === 2 && segments[0] === 'local') return segments[1] ?? ''
  return ''
}
