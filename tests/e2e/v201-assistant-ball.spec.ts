/// <reference lib="dom" />
import { expect, type Page } from '@playwright/test'
import { test } from './fixtures'

const POSITION_KEY = 'stardraft.assistant.ballPosition'

async function dismissTour(window: Page): Promise<void> {
  const tour = window.locator('.tour-bubble')
  if ((await tour.count()) === 0) return
  await tour.getByRole('button', { name: '跳过引导' }).click()
  await tour.waitFor({ state: 'hidden' })
}

/** 书库首进默认展开助手，先收起，拿到右下角的悬浮球。 */
async function collapseAssistant(window: Page): Promise<void> {
  const collapse = window.getByRole('button', { name: '收起助手' })
  if ((await collapse.count()) > 0) await collapse.click()
}

test('星尘助手悬浮球可拖动、记住位置、拖完不误开侧栏', async ({ window }) => {
  await expect(window.getByRole('heading', { name: '我的作品' })).toBeVisible()
  await collapseAssistant(window)

  const ball = window.getByRole('button', { name: '打开星尘助手' })
  await expect(ball).toBeVisible()
  const before = await ball.boundingBox()
  expect(before).not.toBeNull()
  if (before === null) return

  // 往左上拖 300×200。
  await window.mouse.move(before.x + 24, before.y + 24)
  await window.mouse.down()
  await window.mouse.move(before.x + 24 - 300, before.y + 24 - 200, { steps: 10 })
  await window.mouse.up()

  const after = await ball.boundingBox()
  expect(after).not.toBeNull()
  if (after === null) return
  expect(after.x).toBeLessThan(before.x - 240)
  expect(after.y).toBeLessThan(before.y - 160)

  // 拖动不该被当成点击：侧栏仍是收起的。
  await expect(window.getByRole('button', { name: '收起助手' })).toHaveCount(0)

  // 落点写进本机存储。
  const stored = await window.evaluate((key) => window.localStorage.getItem(key), POSITION_KEY)
  expect(stored).not.toBeNull()

  // 重开窗口后位置还在。
  await window.reload()
  await expect(window.getByRole('heading', { name: '我的作品' })).toBeVisible()
  await dismissTour(window)
  await collapseAssistant(window)
  const reloaded = await window.getByRole('button', { name: '打开星尘助手' }).boundingBox()
  expect(reloaded).not.toBeNull()
  if (reloaded === null) return
  expect(Math.abs(reloaded.x - after.x)).toBeLessThan(3)
  expect(Math.abs(reloaded.y - after.y)).toBeLessThan(3)

  // 拖完隔一会儿再点，仍能正常打开侧栏。
  await window.waitForTimeout(400)
  await window.getByRole('button', { name: '打开星尘助手' }).click()
  await expect(window.getByRole('button', { name: '收起助手' })).toBeVisible()
})
