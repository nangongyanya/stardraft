import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { cloneSampleWork, SAMPLE_WORK } from '@core/sample-work'
import { countDoc } from '@core/word-count'
import { SHORTCUT_HELP_ITEMS, TOGGLE_ASSISTANT_EVENT } from '@core/shortcuts'
import { contrastRatio, parseHexColor } from '@core/contrast'
import {
  OPEN_SOURCE_REPOSITORY_URL,
  SPONSOR_BODY,
  SPONSOR_DISCLOSURE,
  SPONSOR_TITLE,
} from '@core/home-content'
import { resolveUpdateBuildConfig, validateUpdateFeedUrl } from '../../src/main/services/updateConfig'

describe('v1.0 home content and assets', () => {
  it('uses the confirmed Gitee repository and voluntary playful sponsor copy', () => {
    expect(OPEN_SOURCE_REPOSITORY_URL).toBe('https://gitee.com/nangongyanya/stardraft')
    expect(new URL(OPEN_SOURCE_REPOSITORY_URL).protocol).toBe('https:')
    expect(SPONSOR_TITLE).toContain('咖啡')
    expect(SPONSOR_BODY).toContain('免费、开源、不锁稿')
    expect(SPONSOR_BODY).toContain('一样很香')
    expect(SPONSOR_DISCLOSURE).toContain('完全自愿')
    expect(SPONSOR_DISCLOSURE).toContain('不卖会员')
  })

  it('bundles the two sponsor QR originals byte-for-byte in docs and renderer assets', () => {
    for (const name of ['sponsor-alipay.jpg', 'sponsor-wechat.png']) {
      const doc = readFileSync(resolve('docs/v1.0/assets', name))
      const app = readFileSync(resolve('src/renderer/src/assets/sponsor', name))
      expect(createHash('sha256').update(app).digest('hex')).toBe(createHash('sha256').update(doc).digest('hex'))
    }
    const alipay = readFileSync(resolve('docs/v1.0/assets/sponsor-alipay.jpg'))
    const wechat = readFileSync(resolve('docs/v1.0/assets/sponsor-wechat.png'))
    expect(alipay.subarray(0, 2).toString('hex')).toBe('ffd8')
    expect(wechat.subarray(0, 4).toString('hex')).toBe('89504e47')
    expect(alipay.length).toBe(114189)
    expect(wechat.length).toBe(149293)
  })
})

describe('v1.0 bundled sample and shortcut help data', () => {
  it('is a non-trivial read-only sample with chapters, outlines, settings and docs', () => {
    expect(SAMPLE_WORK.title).toBe('雪落之夜')
    expect(SAMPLE_WORK.chapters).toHaveLength(2)
    expect(SAMPLE_WORK.settings.length).toBeGreaterThanOrEqual(2)
    expect(SAMPLE_WORK.workOutline).toContain('雪落之夜')
    for (const chapter of SAMPLE_WORK.chapters) {
      expect(countDoc(chapter.content)).toBeGreaterThan(20)
      expect(chapter.outline).toContain('1.')
    }
    const clone = cloneSampleWork()
    clone.title = 'changed'
    clone.chapters[0]!.title = 'changed'
    expect(SAMPLE_WORK.title).toBe('雪落之夜')
    expect(SAMPLE_WORK.chapters[0]!.title).toBe('第一章 雪落无声')
  })

  it('lists unique implemented shortcuts including help, save, search, focus and undo', () => {
    expect(new Set(SHORTCUT_HELP_ITEMS.map((item) => item.id)).size).toBe(SHORTCUT_HELP_ITEMS.length)
    const ids = SHORTCUT_HELP_ITEMS.map((item) => item.id)
    expect(ids).toEqual(expect.arrayContaining(['help', 'save', 'search', 'focus', 'escape-focus', 'escape-dialog', 'undo']))
    expect(SHORTCUT_HELP_ITEMS.find((item) => item.id === 'help')?.keys).toEqual(['F1'])
    expect(SHORTCUT_HELP_ITEMS.find((item) => item.id === 'save')?.keys).toEqual(['Ctrl', 'S'])
    expect(SHORTCUT_HELP_ITEMS.find((item) => item.id === 'search')?.keys).toEqual(['Ctrl', 'F'])
    expect(SHORTCUT_HELP_ITEMS.find((item) => item.id === 'focus')?.keys).toEqual(['Ctrl', 'Shift', 'F'])
  })

  it('exposes Ctrl+J for the assistant toggle', () => {
    const item = SHORTCUT_HELP_ITEMS.find((entry) => entry.id === 'assistant')
    expect(item?.keys).toEqual(['Ctrl', 'J'])
    expect(TOGGLE_ASSISTANT_EVENT).toBe('stardraft:toggle-assistant')
  })

  it('computes WCAG contrast and rejects malformed colors', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBe(21)
    expect(contrastRatio('#fff', '#fff')).toBe(1)
    expect(parseHexColor('#1a2B3c')).toEqual({ r: 26, g: 43, b: 60 })
    expect(parseHexColor('red')).toBeNull()
    expect(contrastRatio('', '#fff')).toBeNull()
  })
})

describe('v1.0 update build configuration safety', () => {
  const good = { isPackaged: true, url: 'https://updates.example.com/stardraft/', enabledFlag: '1', signaturePolicy: 'required' }
  it('only enables packaged builds with explicit flag, required signing policy and clean HTTPS feed', () => {
    expect(resolveUpdateBuildConfig(good)).toEqual({ enabled: true, feedUrl: 'https://updates.example.com/stardraft/', reason: null })
    expect(resolveUpdateBuildConfig({ ...good, isPackaged: false }).enabled).toBe(false)
    expect(resolveUpdateBuildConfig({ ...good, enabledFlag: undefined }).enabled).toBe(false)
    expect(resolveUpdateBuildConfig({ ...good, signaturePolicy: 'none' }).enabled).toBe(false)
    expect(resolveUpdateBuildConfig({ ...good, url: 'http://updates.example.com/' }).enabled).toBe(false)
    expect(resolveUpdateBuildConfig({ ...good, url: 'https://user:pass@updates.example.com/' }).enabled).toBe(false)
    expect(resolveUpdateBuildConfig({ ...good, url: 'https://updates.example.com/?token=abc' }).enabled).toBe(false)
    expect(resolveUpdateBuildConfig({ ...good, url: 'not a url' }).enabled).toBe(false)
  })
  it('normalizes a valid HTTPS feed and rejects unsafe variants', () => {
    expect(validateUpdateFeedUrl('https://updates.example.com/releases')).toBe('https://updates.example.com/releases/')
    expect(validateUpdateFeedUrl('http://updates.example.com')).toBeNull()
    expect(validateUpdateFeedUrl('https://u:p@updates.example.com')).toBeNull()
    expect(validateUpdateFeedUrl('https://updates.example.com/#frag')).toBeNull()
    expect(validateUpdateFeedUrl('https://updates.example.com/?a=1')).toBeNull()
  })
})
