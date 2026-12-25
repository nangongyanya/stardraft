/// <reference lib="dom" />
import { expect, type Page } from '@playwright/test'
import { test } from './fixtures'

async function createWork(window: Page, title: string): Promise<void> {
  await expect(window.getByRole('heading', { name: '我的作品' })).toBeVisible()
  await window.getByRole('button', { name: '新建作品' }).click()
  const dialog = window.getByRole('dialog', { name: '新建作品' })
  await dialog.getByLabel('书名').fill(title)
  await dialog.getByRole('button', { name: '创建作品' }).click()
  await expect(window.getByRole('button', { name: '作品列表' })).toBeVisible()
  await expect(window.locator('.workspace-topbar .save-status')).toHaveAttribute('data-save-status', 'saved')
}

test('v1.6 写作会话：切视图回来不清零本次时长与净增', async ({ window }) => {
  await createWork(window, '会话连续之书')

  const hud = window.locator('.writing-hud')
  const editor = window.locator('.stardraft-prosemirror')
  await editor.click()
  await window.keyboard.type('一二三四五')
  await expect(window.locator('.workspace-topbar .save-status')).toHaveAttribute(
    'data-save-status',
    'saved',
    { timeout: 10_000 },
  )
  await expect.poll(async () => (await hud.innerText()).includes('5 字'), { timeout: 10_000 }).toBe(true)

  // 切到设定视图查资料：悬浮条会卸载，但会话与已记的净增必须保留。
  await window.getByRole('tab', { name: '设定', exact: true }).click()
  await expect(window.locator('.writing-hud')).toHaveCount(0)

  await window.getByRole('tab', { name: '写作', exact: true }).click()
  await expect.poll(async () => (await hud.innerText()).includes('5 字'), { timeout: 10_000 }).toBe(true)

  // 回来继续写，净增在原有基础上累加，而不是从 0 重算。
  await editor.click()
  await window.keyboard.type('六七八')
  await expect(window.locator('.workspace-topbar .save-status')).toHaveAttribute(
    'data-save-status',
    'saved',
    { timeout: 10_000 },
  )
  await expect.poll(async () => (await hud.innerText()).includes('8 字'), { timeout: 10_000 }).toBe(true)
})
