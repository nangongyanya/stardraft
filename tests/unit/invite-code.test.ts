import { describe, expect, it } from 'vitest'
import { INVITE_CODES, isInviteCodeValid, normalizeInviteCode } from '@shared/invite'

describe('invite code (v2.0 首启激活)', () => {
  it('accepts the three owner-approved codes', () => {
    expect(INVITE_CODES).toEqual(['XCSG', 'STARDRAFT', '写作愉快'])
    for (const code of INVITE_CODES) {
      expect(isInviteCodeValid(code)).toBe(true)
    }
  })

  it('ignores case and inner/outer whitespace', () => {
    expect(normalizeInviteCode('  xcsg  ')).toBe('XCSG')
    expect(isInviteCodeValid(' stardraft ')).toBe(true)
    expect(isInviteCodeValid('Star Draft')).toBe(true)
    expect(isInviteCodeValid('写作 愉快')).toBe(true)
  })

  it('rejects empty or wrong codes', () => {
    expect(isInviteCodeValid('')).toBe(false)
    expect(isInviteCodeValid('   ')).toBe(false)
    expect(isInviteCodeValid('XCSG1')).toBe(false)
    expect(isInviteCodeValid('星尘手稿')).toBe(false)
  })
})
