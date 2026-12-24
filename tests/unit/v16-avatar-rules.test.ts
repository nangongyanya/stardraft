import { describe, expect, it } from 'vitest'
import {
  AVATAR_MAX_SOURCE_BYTES,
  avatarFileNameForHash,
  avatarUrl,
  fileNameFromProtocolUrl,
  isAcceptedAvatarExtension,
  isAvatarFileName,
  validateAvatarSource,
} from '@core/avatar'

describe('v1.6 设定头像规则', () => {
  it('只接受位图扩展名', () => {
    expect(isAcceptedAvatarExtension('a.png')).toBe(true)
    expect(isAcceptedAvatarExtension('A.JPG')).toBe(true)
    expect(isAcceptedAvatarExtension('a.webp')).toBe(true)
    expect(isAcceptedAvatarExtension('a.gif')).toBe(false)
    expect(isAcceptedAvatarExtension('a.exe')).toBe(false)
    expect(isAcceptedAvatarExtension('png')).toBe(false)
  })

  it('校验扩展名与大小', () => {
    expect(validateAvatarSource({ fileName: 'a.png', bytes: 1024 }).ok).toBe(true)
    const badExt = validateAvatarSource({ fileName: 'a.gif', bytes: 1024 })
    expect(badExt.ok).toBe(false)
    expect(badExt.problem).toBe('extension')
    const empty = validateAvatarSource({ fileName: 'a.png', bytes: 0 })
    expect(empty.ok).toBe(false)
    expect(empty.problem).toBe('size')
    const tooBig = validateAvatarSource({ fileName: 'a.png', bytes: AVATAR_MAX_SOURCE_BYTES + 1 })
    expect(tooBig.ok).toBe(false)
    expect(tooBig.problem).toBe('size')
    expect(validateAvatarSource({ fileName: 'a.png', bytes: AVATAR_MAX_SOURCE_BYTES }).ok).toBe(true)
  })

  it('落盘文件名是内容哈希加 .jpg', () => {
    const name = avatarFileNameForHash('ABCDEF0123456789')
    expect(name).toBe('abcdef0123456789.jpg')
    expect(isAvatarFileName(name)).toBe(true)
    expect(isAvatarFileName('abcdef0123456789.png')).toBe(false)
    expect(isAvatarFileName('../../evil.jpg')).toBe(false)
    expect(() => avatarFileNameForHash('not-hex')).toThrow()
  })

  it('头像地址走自定义协议', () => {
    expect(avatarUrl('abcdef0123456789.jpg')).toBe('stardraft-avatar://local/abcdef0123456789.jpg')
  })

  it('从协议地址取文件名：standard scheme 下 host 是 local', () => {
    // 这正是之前头像/字体 404 的根因：pathname 里没有 `/local/` 前缀。
    const parsed = new URL('stardraft-avatar://local/abcdef0123456789.jpg')
    expect(parsed.host).toBe('local')
    expect(fileNameFromProtocolUrl(parsed)).toBe('abcdef0123456789.jpg')
    expect(fileNameFromProtocolUrl(new URL('stardraft-font://local/%E5%AE%8B%E4%BD%93.ttf'))).toBe('宋体.ttf')
    // 非 standard 形态也兼容
    expect(fileNameFromProtocolUrl(new URL('stardraft-avatar:///local/abc.jpg'))).toBe('abc.jpg')
    // 多级路径、空路径、非法转义一律不认
    expect(fileNameFromProtocolUrl(new URL('stardraft-avatar://local/a/b.jpg'))).toBe('')
    expect(fileNameFromProtocolUrl(new URL('stardraft-avatar://local/'))).toBe('')
    expect(fileNameFromProtocolUrl(new URL('stardraft-avatar://local/%E0%A4%A'))).toBe('')
  })
})
