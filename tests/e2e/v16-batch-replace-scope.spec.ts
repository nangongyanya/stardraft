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

async function waitForSaved(window: Page): Promise<void> {
  const status = window.locator('.workspace-topbar .save-status')
  await expect(status).toHaveAttribute('data-save-status', 'dirty')
  await expect(status).toHaveAttribute('data-save-status', 'saved', { timeout: 10_000 })
}

test('Ctrl+R opens batch replace, defaults to the whole work, and can narrow to the current chapter', async ({
  window,
}) => {
  await createWork(window, '范围替换之书')
  await window.locator('.chapter-title-input').fill('第一章 雪落')
  const editor = window.locator('.stardraft-prosemirror')
  await editor.click()
  await window.keyboard.type('石牙站在雪里。石牙没有回头。')
  await waitForSaved(window)

  await window.getByRole('button', { name: '新建章节：第一卷' }).click()
  await window.locator('.chapter-title-input').fill('第二章 归人')
  await editor.click()
  await window.keyboard.type('石牙还在雪里。')
  await waitForSaved(window)

  // 快捷键直接打开批量替换；范围默认是整个作品。
  await window.keyboard.press('Control+r')
  const dialog = window.getByRole('dialog', { name: '批量替换' })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('radio', { name: /整个作品/ })).toBeChecked()
  await expect(dialog.getByRole('radio', { name: /当前章/ })).not.toBeChecked()

  await dialog.getByLabel('查找内容').fill('石牙')
  await dialog.getByLabel('替换为').fill('石牙子')

  // 切到「当前章」后只扫这一章：第二章正文 1 处，第一章的 2 处不算进来。
  await dialog.getByRole('radio', { name: /当前章/ }).check()
  await dialog.getByRole('button', { name: '试运行' }).click()
  await expect(dialog.locator('.batch-summary')).toContainText('命中 1 处')

  await dialog.getByRole('button', { name: '应用替换' }).click()
  await window.getByRole('alertdialog', { name: '确认批量替换？' }).getByRole('button', { name: '开始替换' }).click()
  await expect(dialog.locator('.batch-summary[role="status"]').first()).toContainText('已替换', { timeout: 60_000 })
  await expect(editor).toContainText('石牙子还在雪里。')

  await dialog.getByRole('button', { name: '关闭', exact: true }).click()
  await expect(dialog).toBeHidden()
})

test('the shortcut help lists Ctrl+R', async ({ window }) => {
  await window.keyboard.press('F1')
  const dialog = window.getByRole('dialog', { name: '快捷键帮助' })
  await expect(dialog).toBeVisible()
  const row = dialog.locator('tr', { hasText: '打开批量替换' })
  await expect(row).toContainText('Ctrl')
  await expect(row).toContainText('R')
  await dialog.getByRole('button', { name: '关闭快捷键帮助' }).click()
  await expect(dialog).toBeHidden()
})
