import { expect, type ElectronApplication, type Page } from '@playwright/test'
import type { StardraftApi } from '../../src/shared/api'
import { callTestHook, launchStardraft, test, testFresh } from './fixtures'

async function updateCounts(app: ElectronApplication): Promise<{ check: number; download: number; cancel: number; install: number }> {
  return app.evaluate(() => {
    const bridge = (globalThis as unknown as { __stardraftTest?: { getUpdateTestCounts: () => { check: number; download: number; cancel: number; install: number } } }).__stardraftTest
    return bridge?.getUpdateTestCounts() ?? { check: 0, download: 0, cancel: 0, install: 0 }
  })
}

async function dismissOnboarding(window: Page): Promise<void> {
  const dialog = window.getByRole('dialog', { name: '欢迎来到星尘手稿' })
  await expect(dialog).toBeVisible({ timeout: 15000 })
  await dialog.getByRole('button', { name: '先随便逛逛' }).click()
  await expect(dialog).toBeHidden()
}

test('v1.0 homepage shows Gitee, copy/open actions, and playful voluntary sponsor with both local QR images', async ({ window, app }) => {
  await expect(window.getByRole('heading', { name: '我的作品' })).toBeVisible()
  const footer = window.locator('footer.home-footer')
  await expect(footer).toBeVisible()
  await expect(footer.getByText('星尘手稿是开源项目')).toBeVisible()
  await expect(footer.getByText('https://gitee.com/nangongyanya/stardraft', { exact: true })).toHaveCount(0)
  await expect(footer.locator('code')).toHaveText('gitee.com/nangongyanya/stardraft')
  await expect(window.getByRole('heading', { name: '还没有作品' })).toBeVisible()
  await expect(footer.locator('.sponsor-panel')).not.toHaveAttribute('open', '')
  await expect(footer.getByText('投喂作者｜写小说不一定发财，但咖啡可以先喝', { exact: true })).toBeVisible()
  await expect(footer.getByRole('img', { name: '支付宝赞助收款码' })).toBeHidden()
  // Install a local spy on Electron's shell from the test; no browser is actually launched.
  await app.evaluate(({ shell }) => {
    const state = globalThis as unknown as { __openedRepositoryUrls?: string[] }
    state.__openedRepositoryUrls = []
    shell.openExternal = async (url: string): Promise<void> => { state.__openedRepositoryUrls?.push(url) }
  })
  await footer.getByRole('button', { name: '在浏览器打开' }).click()
  await expect.poll(() => app.evaluate(() => (globalThis as unknown as { __openedRepositoryUrls?: string[] }).__openedRepositoryUrls ?? [])).toEqual(['https://gitee.com/nangongyanya/stardraft'])
  await expect(footer.getByRole('status').filter({ hasText: '已请求系统默认浏览器打开仓库' })).toBeVisible()
  await footer.getByRole('button', { name: '复制地址' }).click()
  await expect(footer.getByRole('button', { name: '已复制地址' })).toBeVisible()
  expect(await app.evaluate(({ clipboard }) => clipboard.readText())).toBe('https://gitee.com/nangongyanya/stardraft')

  await footer.locator('summary').click()
  await expect(footer.locator('.sponsor-panel')).toHaveAttribute('open', '')
  await expect(footer.getByRole('img', { name: '支付宝赞助收款码' })).toBeVisible()
  await expect(footer.getByRole('img', { name: '微信支付赞助收款码' })).toBeVisible()
  await expect(footer.getByText('微信支付', { exact: true })).toBeVisible()
  await expect(footer.getByText('支付宝', { exact: true })).toBeVisible()
  await expect(footer.getByText(/赞助完全自愿/)).toBeVisible()
  const sponsorLines = footer.locator('.sponsor-lead p')
  await expect(sponsorLines).toHaveCount(2)
  await expect(sponsorLines.nth(0)).toHaveText('星尘手稿免费、开源、不锁稿。如果它帮你少卡了几次文，欢迎请作者喝杯咖啡；')
  await expect(sponsorLines.nth(1)).toHaveText('手头紧也没关系：多写两章，或者去仓库点个 Star，一样很香。')
  expect((await sponsorLines.nth(1).boundingBox())?.height ?? 0).toBeLessThan(40)
  for (const alt of ['支付宝赞助收款码', '微信支付赞助收款码']) {
    const image = footer.getByRole('img', { name: alt })
    await expect.poll(() => image.evaluate((element) => (element as HTMLImageElement).naturalWidth)).toBeGreaterThan(500)
    const box = await image.boundingBox()
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(180)
  }
  const imageBoxes = await footer.locator('.sponsor-qr-card img').evaluateAll((images) => images.map((image) => image.getBoundingClientRect().height))
  expect(imageBoxes).toHaveLength(2)
  expect(Math.abs(imageBoxes[0]! - imageBoxes[1]!)).toBeLessThanOrEqual(0.5)
  const captionTops = await footer.locator('.sponsor-qr-card figcaption').evaluateAll((captions) => captions.map((caption) => caption.getBoundingClientRect().top))
  expect(Math.abs(captionTops[0]! - captionTops[1]!)).toBeLessThanOrEqual(0.5)
  // A new work is not required for the footer; the same footer is present with an existing work.
  await footer.locator('summary').click()
  await expect(footer.locator('.sponsor-panel')).not.toHaveAttribute('open', '')
  await expect(footer.getByText('投喂作者｜写小说不一定发财，但咖啡可以先喝', { exact: true })).toBeVisible()
})

testFresh('v1.0 fresh profile: welcome dismisses, help/onboarding reopen, F1 shortcuts and read-only sample only enter library after explicit copy', async ({ window, app, dataDir }) => {
  const welcome = window.getByRole('dialog', { name: '欢迎来到星尘手稿' })
  await expect(welcome).toBeVisible({ timeout: 15000 })
  await expect(welcome.getByRole('button', { name: '新建作品' })).toBeVisible()
  await expect(welcome.getByRole('button', { name: '查看只读示例' })).toBeVisible()
  await dismissOnboarding(window)
  await expect(welcome).toBeHidden()
  await expect(window.getByRole('heading', { name: '我的作品' })).toBeVisible()
  // Closing the first instance and reopening the same profile must not show welcome again.
  await app.close()
  const second = await launchStardraft(dataDir)
  try {
    const page = await second.firstWindow({ timeout: 30000 })
    await page.waitForLoadState('domcontentloaded')
    await expect(page.getByRole('heading', { name: '我的作品' })).toBeVisible({ timeout: 15000 })
    await expect(page.getByRole('dialog', { name: '欢迎来到星尘手稿' })).toHaveCount(0)
    await expect(page.locator('footer.home-footer')).toBeVisible()
    // F1 opens shortcut help, Escape closes it and focus returns to the page control/locator.
    await page.keyboard.press('F1')
    const shortcuts = page.getByRole('dialog', { name: '快捷键帮助' })
    await expect(shortcuts).toBeVisible()
    await expect(shortcuts).toContainText('Ctrl')
    await expect(shortcuts).toContainText('打开全文搜索')
    await page.keyboard.press('Escape')
    await expect(shortcuts).toBeHidden()
    // Help & Updates tab reopens onboarding and sample without changing user data.
    await page.getByRole('button', { name: '设置' }).click()
    let settings = page.getByRole('dialog', { name: '设置' })
    await settings.getByRole('tab', { name: '帮助与更新' }).click()
    await expect(settings.getByRole('button', { name: /欢迎引导/ })).toBeVisible()
    await expect(settings.getByText('当前版本')).toBeVisible()
    await settings.getByRole('button', { name: /欢迎引导/ }).click()
    await expect(settings).toBeHidden()
    const welcomeReopened = page.getByRole('dialog', { name: '欢迎来到星尘手稿' })
    await expect(welcomeReopened).toBeVisible()
    await welcomeReopened.getByRole('button', { name: '新建作品' }).click()
    await expect(welcomeReopened).toBeHidden()
    const form = page.getByRole('dialog', { name: '新建作品' })
    await expect(form).toBeVisible()
    await form.getByRole('button', { name: '取消' }).click()
    await expect(form).toBeHidden()
    // Open sample through settings. It is read-only until explicit copy.
    await page.getByRole('button', { name: '设置' }).click()
    settings = page.getByRole('dialog', { name: '设置' })
    await settings.getByRole('tab', { name: '帮助与更新' }).click()
    await settings.getByRole('button', { name: /查看示例作品/ }).click()
    const sample = page.getByRole('dialog', { name: '示例作品 · 只读' })
    await expect(sample).toBeVisible()
    await expect(sample.getByText('雪落之夜', { exact: true })).toBeVisible()
    await expect(sample.getByText('第一章 雪落无声', { exact: true })).toBeVisible()
    await expect(sample.getByText('第二章 灯下有人', { exact: true })).toBeVisible()
    await expect(sample.getByText(/这是随应用附带的只读示例/)).toBeVisible()
    const beforeCopy = await page.evaluate(() => (window as unknown as { stardraft: StardraftApi }).stardraft.works.list())
    expect(beforeCopy.ok && beforeCopy.data.length === 0).toBe(true)
    expect(await page.evaluate(async () => { const result = await (window as unknown as { stardraft: StardraftApi }).stardraft.stats.getToday(); return result.ok ? result.data.words : -1 })).toBe(0)
    await sample.getByRole('button', { name: '复制为我的作品' }).click()
    await expect(sample).toBeHidden()
    await expect(page.getByRole('textbox', { name: '章节标题' })).toHaveValue('第一章 雪落无声')
    await expect(page.locator('.stardraft-prosemirror')).toContainText('落雪镇的初雪总在入夜后到来')
    const afterCopy = await page.evaluate(() => (window as unknown as { stardraft: StardraftApi }).stardraft.works.list())
    expect(afterCopy.ok && afterCopy.data.length === 1).toBe(true)
    expect(afterCopy.ok && afterCopy.data[0]?.title).toBe('雪落之夜（我的副本）')
    expect(await page.evaluate(async () => { const result = await (window as unknown as { stardraft: StardraftApi }).stardraft.stats.getToday(); return result.ok ? result.data.words : -1 })).toBeGreaterThan(20)
    await page.getByRole('button', { name: '作品列表' }).click()
    await expect(page.getByRole('button', { name: '打开作品：雪落之夜（我的副本）' })).toBeVisible()
    await expect(page.locator('footer.home-footer')).toBeVisible()
  } finally {
    await second.close().catch(() => undefined)
  }
})

test('v1.0 update center: enabled fake adapter, error, retry, cancel, progress and downloaded states without network', async ({ window, app }) => {
  await window.getByRole('button', { name: '设置' }).click()
  const settings = window.getByRole('dialog', { name: '设置' })
  await settings.getByRole('tab', { name: '帮助与更新' }).click()
  await expect(settings.getByText('1.0.0', { exact: true })).toBeVisible()
  const before = await updateCounts(app)
  expect(before).toEqual({ check: 0, download: 0, cancel: 0, install: 0 })
  await callTestHook(app, 'updateSetNextCheck', 'error')
  await settings.getByRole('button', { name: '检查更新' }).click()
  await expect(settings.getByRole('alert').filter({ hasText: '无法连接更新服务' })).toBeVisible()
  await expect(settings.getByRole('button', { name: '重试检查' })).toBeVisible()
  await callTestHook(app, 'updateSetNextCheck', 'available')
  await settings.getByRole('button', { name: '重试检查' }).click()
  await expect(settings.getByText('发现新版本 1.0.1', { exact: true })).toBeVisible()
  await expect(settings.getByText(/修复更新中心的小问题/)).toBeVisible()
  await expect(settings.getByText(/更新包约 2.4 MB/)).toBeVisible()
  expect((await updateCounts(app)).check).toBe(2)
  await settings.getByRole('button', { name: '下载更新' }).click()
  await expect(settings.getByRole('progressbar', { name: '更新下载进度' })).toHaveAttribute('aria-valuenow', '35')
  await callTestHook(app, 'updateEmitProgress', 78)
  await expect(settings.getByRole('progressbar', { name: '更新下载进度' })).toHaveAttribute('aria-valuenow', '78')
  await expect(settings.getByText(/78%/)).toBeVisible()
  await settings.getByRole('button', { name: '取消下载' }).click()
  await expect(settings.getByRole('button', { name: '下载更新' })).toBeVisible()
  let counts = await updateCounts(app)
  expect(counts).toMatchObject({ check: 2, download: 1, cancel: 1, install: 0 })
  await settings.getByRole('button', { name: '下载更新' }).click()
  await expect(settings.getByRole('progressbar', { name: '更新下载进度' })).toHaveAttribute('aria-valuenow', '35')
  await callTestHook(app, 'updateCompleteDownload')
  await expect(settings.getByText('更新 1.0.1 已下载完成')).toBeVisible()
  await expect(settings.getByRole('button', { name: '重启并安装' })).toBeVisible()
  counts = await updateCounts(app)
  expect(counts).toMatchObject({ check: 2, download: 2, cancel: 1, install: 0 })
  // No real updater/feed exists in E2E; the fake adapter is the only source.
})

test('v1.0 material library controls share the same height', async ({ window }) => {
  await window.getByRole('button', { name: '创作中心' }).click()
  const dialog = window.getByRole('dialog', { name: '创作中心' })
  await expect(dialog).toBeVisible()
  const filter = dialog.getByRole('combobox', { name: '按标签筛选' })
  const create = dialog.locator('.material-list-controls').getByRole('button', { name: '新建素材' })
  await expect(create).toBeVisible()
  const heights = await Promise.all([filter, create].map(async (locator) => (await locator.boundingBox())?.height ?? 0))
  expect(heights[0]).toBe(32)
  expect(Math.abs(heights[0]! - heights[1]!)).toBeLessThanOrEqual(0.5)
})
