/// <reference lib="dom" />
import { expect, type Page } from '@playwright/test'
import { test } from './fixtures'

const MARKDOWN = '## 第一节 雪落\n\n- 林昭在雪里等到天亮\n- 铁锤砸在砧板上\n'

async function createWork(window: Page, title: string): Promise<void> {
  await expect(window.getByRole('heading', { name: '我的作品' })).toBeVisible()
  await window.getByRole('button', { name: '新建作品' }).click()
  const dialog = window.getByRole('dialog', { name: '新建作品' })
  await dialog.getByLabel('书名').fill(title)
  await dialog.getByRole('button', { name: '创建作品' }).click()
  await expect(window.locator('.workspace-topbar .save-status')).toHaveAttribute('data-save-status', 'saved')
}

async function waitForSaved(window: Page): Promise<void> {
  const status = window.locator('.workspace-topbar .save-status')
  await expect(status).toHaveAttribute('data-save-status', 'dirty')
  await expect(status).toHaveAttribute('data-save-status', 'saved', { timeout: 10_000 })
}

test('keeps Markdown source in the outline and renders it beside the field', async ({ window }) => {
  await createWork(window, '预览之书')
  await window.getByRole('tab', { name: '作品大纲', exact: true }).click()
  await window.getByRole('button', { name: /^作品大纲/ }).click()

  const outline = window.getByRole('textbox', { name: '作品大纲' })
  await outline.fill(MARKDOWN)
  await expect(outline).toHaveValue(MARKDOWN)

  await expect(window.locator('.md-split-pane')).toHaveCount(0)
  await window.locator('.outline-panel-actions').getByRole('button', { name: '预览' }).click()

  const pane = window.locator('.md-split-pane')
  await expect(pane).toBeVisible()
  await expect(pane.locator('.md-preview h2')).toHaveText('第一节 雪落')
  await expect(pane.locator('.md-preview li')).toHaveCount(2)
  await expect(outline).toHaveValue(MARKDOWN)

  await window.locator('.outline-panel-actions').getByRole('button', { name: '收起预览' }).click()
  await expect(window.locator('.md-split-pane')).toHaveCount(0)
})

test('renders a narrow field preview in a read-only dialog', async ({ window }) => {
  await createWork(window, '弹窗之书')
  await window.getByRole('tab', { name: '设定', exact: true }).click()
  await window.locator('.settings-toolbar').getByRole('button', { name: '新建实体' }).click()
  await window.getByRole('radio', { name: '人物' }).click()
  await window.getByRole('textbox', { name: '名称', exact: true }).fill('林昭')

  const summaryField = window.locator('.threads-form-field').filter({ has: window.getByText('摘要', { exact: true }) })
  const summary = summaryField.getByRole('textbox', { name: '摘要', exact: true })
  await summary.fill('**北境**来的剑客')
  await expect(summary).toHaveValue('**北境**来的剑客')
  await summaryField.getByRole('button', { name: '预览' }).click()

  const dialog = window.locator('.md-preview-dialog')
  await expect(dialog).toBeVisible()
  await expect(dialog.locator('.md-preview strong')).toHaveText('北境')

  await dialog.getByRole('button', { name: '关闭', exact: true }).click()
  await expect(dialog).toBeHidden()
  await expect(summary).toHaveValue('**北境**来的剑客')

  await window.getByRole('button', { name: '取消', exact: true }).click()
  await expect(summary).toHaveValue('')
})

test('previews, applies and undoes a batch replace including chapter bodies', async ({ window }) => {
  await createWork(window, '替换之书')
  await window.getByRole('textbox', { name: '章节标题' }).fill('第一章 雪落')
  const editor = window.locator('.stardraft-prosemirror')
  await editor.click()
  await window.keyboard.type('石牙站在雪里。石牙没有回头。')
  await waitForSaved(window)

  await window.keyboard.press('Control+f')
  const search = window.getByRole('dialog', { name: '搜索作品' })
  await expect(search).toBeVisible()
  await search.getByLabel('搜索内容').fill('石牙')
  await search.getByRole('button', { name: '批量替换' }).click()

  const dialog = window.getByRole('dialog', { name: '批量替换' })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByLabel('查找内容')).toHaveValue('石牙')
  await dialog.getByLabel('替换为').fill('石牙子')
  await dialog.getByRole('button', { name: '试运行' }).click()
  await expect(dialog.locator('.batch-summary')).toContainText('命中 2 处')

  await dialog.getByRole('button', { name: '应用替换' }).click()
  await window.getByRole('alertdialog', { name: '确认批量替换？' }).getByRole('button', { name: '开始替换' }).click()
  await expect(dialog.locator('.batch-summary[role="status"]').first()).toContainText('已替换', { timeout: 60_000 })
  await expect(editor).toContainText('石牙子站在雪里。')

  await dialog.getByRole('button', { name: '撤销本批次' }).click()
  await window.getByRole('alertdialog', { name: '撤销本批次？' }).getByRole('button', { name: '撤销并恢复' }).click()
  await expect(dialog.locator('.batch-summary[role="status"]').last()).toContainText('已恢复', { timeout: 60_000 })
  await expect(editor).toContainText('石牙站在雪里。')
})
