export const OPEN_SOURCE_REPOSITORY_URL = 'https://gitee.com/nangongyanya/stardraft'
export const OPEN_SOURCE_REPOSITORY_LABEL = 'gitee.com/nangongyanya/stardraft'
export const OPEN_SOURCE_REPOSITORY_DESCRIPTION = '星尘手稿是开源项目'

export type RepositoryChannel = 'gitee' | 'github'

export interface RepositoryChannelMeta {
  channel: RepositoryChannel
  platform: string
  url: string
  shortLabel: string
}

export const OPEN_SOURCE_REPOSITORIES: RepositoryChannelMeta[] = [
  { channel: 'gitee', platform: 'Gitee', url: 'https://gitee.com/nangongyanya/stardraft', shortLabel: 'gitee.com/nangongyanya/stardraft' },
  { channel: 'github', platform: 'GitHub', url: 'https://github.com/nangongyanya/stardraft', shortLabel: 'github.com/nangongyanya/stardraft' },
]

export const SPONSOR_TITLE = '投喂作者｜写小说不一定发财，但咖啡可以先喝'
export const SPONSOR_SUMMARY = '写小说不一定发财，但咖啡可以先喝。'
export const SPONSOR_BODY_LINES = [
  '星尘手稿免费、开源、不锁稿。如果它帮你少卡了几次文，欢迎请作者喝杯咖啡；',
  '手头紧也没关系：多写两章，或者去仓库点个 Star，一样很香。',
] as const
export const SPONSOR_BODY = SPONSOR_BODY_LINES.join('')
export const SPONSOR_DISCLOSURE = '赞助完全自愿 · 不卖会员、不锁功能、不影响更新或服务 · 付款前请确认收款人显示。'
export const SPONSOR_ALIPAY_LABEL = '支付宝'
export const SPONSOR_WECHAT_LABEL = '微信支付'
export const SPONSOR_ALIPAY_CAPTION = '扫码请作者喝咖啡'
export const SPONSOR_WECHAT_CAPTION = '微信扫一扫 · 请作者喝咖啡'
export const SPONSOR_ALIPAY_ALT = '支付宝赞助收款码'
export const SPONSOR_WECHAT_ALT = '微信支付赞助收款码'
