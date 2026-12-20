export interface UpdateBuildConfig {
  enabled: boolean
  feedUrl: string | null
  reason: string | null
}

export interface UpdateBuildConfigInput {
  isPackaged: boolean
  url: string | undefined
  enabledFlag: string | undefined
  signaturePolicy: string | undefined
}

declare const __STARDRAFT_UPDATE_BUILD__: UpdateBuildConfig | undefined

/** Parse an update feed without allowing credentials, fragments or query secrets. */
export function validateUpdateFeedUrl(value: string): string | null {
  let url: URL
  try {
    url = new URL(value.trim())
  } catch {
    return null
  }
  if (url.protocol !== 'https:' || url.username !== '' || url.password !== '' || url.search !== '' || url.hash !== '') return null
  return url.href.endsWith('/') ? url.href : `${url.href}/`
}

export function resolveUpdateBuildConfig(input: UpdateBuildConfigInput): UpdateBuildConfig {
  if (!input.isPackaged) return { enabled: false, feedUrl: null, reason: '开发构建不启用应用内自动更新。' }
  if (input.enabledFlag !== '1') return { enabled: false, feedUrl: null, reason: '此构建未启用应用内自动更新。' }
  if (input.signaturePolicy !== 'required') return { enabled: false, feedUrl: null, reason: '此构建未配置更新签名校验策略，应用内更新保持关闭。' }
  const feedUrl = input.url === undefined ? null : validateUpdateFeedUrl(input.url)
  if (feedUrl === null) return { enabled: false, feedUrl: null, reason: '更新源配置无效；仅允许不含凭据、查询或片段的 HTTPS 地址。' }
  return { enabled: true, feedUrl, reason: null }
}

export function readUpdateBuildConfig(isPackaged: boolean): UpdateBuildConfig {
  if (!isPackaged) return { enabled: false, feedUrl: null, reason: '开发构建不启用应用内自动更新。' }
  if (typeof __STARDRAFT_UPDATE_BUILD__ === 'undefined') return { enabled: false, feedUrl: null, reason: '此构建未启用应用内自动更新。' }
  const build = __STARDRAFT_UPDATE_BUILD__
  const feedUrl = build.feedUrl === null ? null : validateUpdateFeedUrl(build.feedUrl)
  if (!build.enabled || feedUrl === null) return { enabled: false, feedUrl: null, reason: '此构建未启用应用内自动更新。' }
  return { enabled: true, feedUrl, reason: null }
}
