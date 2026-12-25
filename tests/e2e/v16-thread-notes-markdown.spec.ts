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

test('plot thread notes keep Markdown source and preview it read-only', async ({ window }) => {
  await createWork(window, '备注预览之书')
  await window.getByRole('textbox', { name: '章节标题' }).fill('第一章 雪落')
  await waitForSaved(window)

  await window.getByRole('tab', { name: '情节线与伏笔', exact: true }).click()
  await expect(window.getByRole('heading', { name: '情节线与伏笔' })).toBeVisible()
  await window.getByRole('button', { name: '新建条目' }).click()
  await window.getByLabel('条目名称').fill('失落王冠')

  const notes = window.getByLabel('条目备注')
  await notes.fill('## 推进计划\n\n- **第三章** 让石牙看见王冠\n- 回收时点：`雪停之前`')
  // 字段里保留原文，不被改写。
  await expect(notes).toHaveValue(/## 推进计划/)

  await window.getByRole('button', { name: '预览', exact: true }).click()
  const preview = window.getByRole('dialog', { name: '预览 · 备注' })
  await expect(preview).toBeVisible()
  await expect(preview.locator('.md-preview h2')).toHaveText('推进计划')
  await expect(preview.locator('.md-preview strong')).toHaveText('第三章')
  await expect(preview.locator('.md-preview code')).toHaveText('雪停之前')

  await preview.getByRole('button', { name: '关闭预览' }).click()
  await expect(preview).toBeHidden()
  // 预览只读：关掉弹窗后原文还在，字段没有被替换成渲染结果。
  await expect(notes).toHaveValue(/## 推进计划/)

  await window.getByRole('button', { name: '保存条目' }).click()
  await expect(window.locator('.threads-list-name')).toHaveText('失落王冠')
})
