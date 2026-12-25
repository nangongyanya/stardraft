/**
 * 邀请码（所有者定案：`XCSG` / `STARDRAFT` / `写作愉快` 三个都算通过）。
 *
 * 应用不联网，所以只在**本机**校验：码表随安装包内置，换码只改这一张表。
 * 比对前去掉首尾与中间空白、英文忽略大小写，中文不受影响。
 */
export const INVITE_CODES: readonly string[] = ['XCSG', 'STARDRAFT', '写作愉快']

export function normalizeInviteCode(raw: string): string {
  return raw.replace(/\s+/gu, '').toUpperCase()
}

export function isInviteCodeValid(raw: string): boolean {
  const code = normalizeInviteCode(raw)
  if (code.length === 0) return false
  return INVITE_CODES.some((item) => normalizeInviteCode(item) === code)
}
