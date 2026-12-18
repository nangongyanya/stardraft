/// <reference lib="dom" />
import { expect, type Page } from '@playwright/test'
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { callTestHook, closeWindowFromMain, test } from './fixtures'

async function createWork(window: Page, title: string): Promise<void> {
  await expect(window.getByRole('heading', { name: '我的作品' })).toBeVisible()
  await window.getByRole('button', { name: '新建作品' }).click()
  const dialog = window.getByRole('dialog', { name: '新建作品' })
  await expect(dialog).toBeVisible()
  await dialog.getByLabel('书名').fill(title)
  await dialog.getByRole('button', { name: '创建作品' }).click()
  await expect(window.getByRole('button', { name: '作品列表' })).toBeVisible()
}

async function waitForSaved(window: Page): Promise<void> {
  const status = window.locator('.workspace-topbar .save-status')
  await expect(status).toHaveAttribute('data-save-status', 'dirty')
  await expect(status).toHaveAttribute('data-save-status', 'saved', { timeout: 10_000 })
}

test('writes, autosaves, and reopens a work with its chapter content', async ({ window }) => {
  await expect(window.getByRole('heading', { name: '我的作品' })).toBeVisible()

  await window.getByRole('button', { name: '新建作品' }).click()
  await expect(window.getByRole('dialog', { name: '新建作品' })).toBeVisible()
  await window.getByLabel('书名').fill('长夜行')
  await window.getByLabel('类型').fill('玄幻')
  await window.getByLabel('简介').fill('一段简介')
  await window.getByLabel('目标字数').fill('100000')
  await window.getByRole('button', { name: '创建作品' }).click()

  await expect(window.getByRole('button', { name: '作品列表' })).toBeVisible()
  await expect(window.getByRole('button', { name: '长夜行' })).toBeVisible()
  const chapterTitle = window.getByRole('textbox', { name: '章节标题' })
  await expect(chapterTitle).toHaveValue('新章节')
  await chapterTitle.fill('第一章 雪落')

  const editor = window.locator('.stardraft-prosemirror')
  await expect(editor).toBeEditable()
  await editor.click()
  await window.keyboard.type('雪是傍晚开始落的……')

  const saveStatus = window.locator('.workspace-topbar .save-status')
  await expect(saveStatus).toHaveAttribute('data-save-status', 'dirty')
  await expect(saveStatus).toHaveAttribute('data-save-status', 'saved', { timeout: 10_000 })
  await expect(window.locator('.status-left')).toContainText('本章 10 字')
  await expect(window.getByRole('button', { name: '第一章 雪落', exact: true })).toBeVisible()

  await window.getByRole('button', { name: '作品列表' }).click()
  const card = window.getByRole('button', { name: '打开作品：长夜行' })
  await expect(card).toBeVisible()
  await expect(card).toContainText('10 字')
  await card.click()

  await expect(window.getByRole('textbox', { name: '章节标题' })).toHaveValue('第一章 雪落')
  await expect(window.locator('.stardraft-prosemirror')).toContainText('雪是傍晚开始落的……')
})

test('validates work forms, edits metadata, and deletes a work only after confirmation', async ({
  window,
}) => {
  await window.getByRole('button', { name: '新建作品' }).click()
  const createDialog = window.getByRole('dialog', { name: '新建作品' })

  await createDialog.getByRole('button', { name: '创建作品' }).click()
  await expect(createDialog).toBeVisible()
  await expect(window.getByText('请输入书名')).toBeVisible()

  await window.getByLabel('书名').fill('长夜行')
  await window.getByLabel('目标字数').fill('0')
  await createDialog.getByRole('button', { name: '创建作品' }).click()
  await expect(window.getByText('目标字数需为正整数，或留空')).toBeVisible()
  await expect(createDialog).toBeVisible()

  await window.getByLabel('目标字数').fill('100000')
  await window.getByLabel('类型').fill('玄幻')
  await window.getByLabel('简介').fill('一段简介')
  await createDialog.getByRole('button', { name: '创建作品' }).click()
  await expect(window.getByRole('button', { name: '作品列表' })).toBeVisible()
  await expect(window.getByRole('button', { name: '长夜行', exact: true })).toBeVisible()

  await window.getByRole('button', { name: '长夜行', exact: true }).click()
  const editDialog = window.getByRole('dialog', { name: '编辑作品信息' })
  await expect(editDialog).toBeVisible()
  await expect(editDialog.getByLabel('书名')).toHaveValue('长夜行')
  await editDialog.getByLabel('书名').fill('长夜行·改')
  await editDialog.getByLabel('目标字数').fill('')
  await editDialog.getByRole('button', { name: '保存修改' }).click()
  await expect(editDialog).toBeHidden()
  await expect(window.getByRole('button', { name: '长夜行·改', exact: true })).toBeVisible()

  await window.getByRole('button', { name: '作品列表' }).click()
  const card = window.getByRole('button', { name: '打开作品：长夜行·改' })
  await expect(card).toBeVisible()
  await expect(card).toContainText('未设目标')

  await window.getByRole('button', { name: '作品操作：长夜行·改' }).click()
  await window.getByRole('menuitem', { name: '删除作品' }).click()
  let alert = window.getByRole('alertdialog')
  await expect(alert).toContainText('v0.1 没有回收站，删除后不可恢复。')
  await alert.getByRole('button', { name: '取消' }).click()
  await expect(alert).toBeHidden()
  await expect(card).toBeVisible()

  await window.getByRole('button', { name: '作品操作：长夜行·改' }).click()
  await window.getByRole('menuitem', { name: '删除作品' }).click()
  alert = window.getByRole('alertdialog')
  await alert.getByRole('button', { name: '删除作品' }).click()
  await expect(window.getByRole('heading', { name: '还没有作品' })).toBeVisible()
  await expect(window.getByRole('button', { name: '打开作品：长夜行·改' })).toHaveCount(0)
})

test('settings apply theme, typography and daily goal immediately', async ({
  window,
  app,
  dataDir,
}) => {
  await createWork(window, '设置之书')

  await window.getByRole('button', { name: '排版' }).click()
  const dialog = window.getByRole('dialog', { name: '设置' })
  await expect(dialog).toBeVisible()

  // Playwright emulates a light colour scheme on pages by default. Let this
  // page follow Electron's nativeTheme, as the real app does.
  await window.emulateMedia({ colorScheme: null })
  await dialog.getByRole('button', { name: '深色' }).click()
  await expect
    .poll(() =>
      app.evaluate(
        ({ nativeTheme }) => `${nativeTheme.themeSource}:${nativeTheme.shouldUseDarkColors}`,
      ),
    )
    .toBe('dark:true')
  await expect
    .poll(() =>
      window.evaluate(() =>
        getComputedStyle(document.documentElement).getPropertyValue('--color-bg-canvas').trim(),
      ),
    )
    .toBe('#161513')

  const fontSize = dialog.getByLabel('字号', { exact: true })
  await expect(fontSize).toHaveValue('18')
  await fontSize.focus()
  for (let index = 0; index < 4; index += 1) {
    await window.keyboard.press('ArrowRight')
  }
  await expect(fontSize).toHaveValue('22')
  await expect
    .poll(() =>
      window.evaluate(() =>
        getComputedStyle(document.documentElement).getPropertyValue('--editor-font-size').trim(),
      ),
    )
    .toBe('22px')

  await dialog.getByRole('button', { name: '恢复默认排版' }).click()
  await expect(fontSize).toHaveValue('18')

  await dialog.getByRole('tab', { name: '每日目标' }).click()
  const goalInput = dialog.getByRole('textbox', { name: '每日目标' })
  await goalInput.fill('2000')
  await goalInput.press('Enter')
  await expect(dialog.locator('.daily-status-line')).toContainText('/ 2,000 字')

  await dialog.getByRole('tab', { name: '数据与关于' }).click()
  await expect(dialog.locator('.data-dir-path')).toHaveText(dataDir)
  await expect(dialog.getByText('作品与设置只保存在这台电脑上，不会上传。')).toBeVisible()

  await dialog.getByRole('button', { name: '完成' }).click()
  await expect(dialog).toBeHidden()
  await expect(window.locator('.status-today')).toContainText('/ 2,000 字 · 0%')

  await window.getByRole('button', { name: '排版' }).click()
  await expect(window.getByRole('dialog', { name: '设置' }).getByRole('button', { name: '深色' })).toHaveAttribute('aria-pressed', 'true')
  await window.keyboard.press('Escape')
  await expect(window.getByRole('dialog', { name: '设置' })).toBeHidden()
})

test('creates, renames and deletes volumes and chapters from the outline', async ({ window }) => {
  await createWork(window, '册子')

  await window.getByRole('button', { name: '新建卷' }).click()
  let inlineInput = window.locator('.sidebar .inline-edit-input')
  await expect(inlineInput).toBeVisible()
  await expect(inlineInput).toHaveValue('新卷')
  await inlineInput.fill('番外卷')
  await inlineInput.press('Enter')
  await expect(window.locator('.sidebar').getByText('番外卷', { exact: true })).toBeVisible()

  await window.getByRole('button', { name: '新建章节：番外卷' }).click()
  inlineInput = window.locator('.sidebar .inline-edit-input')
  await expect(inlineInput).toBeVisible()
  await expect(inlineInput).toHaveValue('新章节')
  await inlineInput.fill('番外篇')
  await inlineInput.press('Enter')
  await expect(window.getByRole('button', { name: '番外篇', exact: true })).toBeVisible()
  await expect(window.locator('.workspace-topbar .save-status')).toHaveAttribute(
    'data-save-status',
    'saved',
    { timeout: 10_000 },
  )

  await window.getByRole('button', { name: '卷操作：番外卷' }).click()
  await window.getByRole('menuitem', { name: '删除卷' }).click()
  let alert = window.getByRole('alertdialog')
  await expect(alert).toContainText('将同时删除该卷下的 1 个章节。')
  await alert.getByRole('button', { name: '删除卷' }).click()
  await expect(alert).toBeHidden()
  await expect(window.locator('.sidebar').getByText('番外卷', { exact: true })).toHaveCount(0)
  await expect(window.getByRole('button', { name: '番外篇', exact: true })).toHaveCount(0)
  await expect(window.getByRole('textbox', { name: '章节标题' })).toHaveValue('新章节')

  await window.getByRole('button', { name: '新建章节：第一卷' }).click()
  inlineInput = window.locator('.sidebar .inline-edit-input')
  await expect(inlineInput).toBeVisible()
  await inlineInput.fill('待删章节')
  await inlineInput.press('Enter')
  await expect(window.getByRole('button', { name: '待删章节', exact: true })).toBeVisible()

  await window.getByRole('button', { name: '章节操作：待删章节' }).click()
  await window.getByRole('menuitem', { name: '删除章节' }).click()
  alert = window.getByRole('alertdialog')
  await expect(alert).toContainText('删除《待删章节》后，本章正文将一并删除。')
  await alert.getByRole('button', { name: '删除章节' }).click()
  await expect(alert).toBeHidden()
  await expect(window.getByRole('button', { name: '待删章节', exact: true })).toHaveCount(0)

  await window.getByRole('button', { name: '卷操作：第一卷' }).click()
  const lastVolumeDelete = window.getByRole('menuitem', { name: /删除卷/ })
  await expect(lastVolumeDelete).toBeDisabled()
  await expect(lastVolumeDelete).toContainText('至少保留一个卷')
  await window.keyboard.press('Escape')
  await expect(window.locator('.sidebar').getByText('第一卷', { exact: true })).toBeVisible()
})

test('exports the selected range as TXT and shows an inline export failure', async ({
  window,
  app,
  dataDir,
}) => {
  await createWork(window, '导出之书')
  await window.getByRole('textbox', { name: '章节标题' }).fill('雪落')

  const editor = window.locator('.stardraft-prosemirror')
  await editor.click()
  await window.keyboard.type('第一段')
  await window.keyboard.press('Enter')
  await window.keyboard.type('第二段')
  await expect(window.locator('.workspace-topbar .save-status')).toHaveAttribute(
    'data-save-status',
    'saved',
    { timeout: 10_000 },
  )

  const exportsDir = join(dataDir, 'exports')
  mkdirSync(exportsDir, { recursive: true })
  const exportPath = join(exportsDir, '导出结果.txt')
  await callTestHook(app, 'setNextExportPath', exportPath)

  await window.getByRole('button', { name: '导出 TXT' }).click()
  let dialog = window.getByRole('dialog', { name: '导出 TXT' })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByLabel('选择章节：雪落')).toBeChecked()
  await expect(dialog.getByLabel('选择卷：第一卷')).toBeChecked()
  await dialog.getByLabel('第N章 原标题').check()
  await dialog.getByRole('button', { name: '导出…' }).click()

  await expect(dialog.getByRole('heading', { name: '导出完成' })).toBeVisible()
  expect(readFileSync(exportPath, 'utf8')).toBe(
    '第一卷\n\n第1章 雪落\n\n第一段\n\n第二段\n',
  )
  await dialog.getByRole('button', { name: '完成' }).click()
  await expect(dialog).toBeHidden()

  await callTestHook(app, 'failNextExport')
  await window.getByRole('button', { name: '导出 TXT' }).click()
  dialog = window.getByRole('dialog', { name: '导出 TXT' })
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: '导出…' }).click()
  await expect(dialog.locator('.export-inline-error')).toContainText(
    '导出失败：模拟导出失败：无法写入测试文件。',
  )
  await expect(dialog.getByRole('button', { name: '导出…' })).toBeEnabled()
  await dialog.getByRole('button', { name: '取消' }).click()
  await expect(dialog).toBeHidden()
})

test('keeps unsaved edits after a failed save, blocks chapter switching, and recovers with retry', async ({
  window,
  app,
}) => {
  await createWork(window, '断点之书')
  const editor = window.locator('.stardraft-prosemirror')
  await editor.click()
  await window.keyboard.type('原始正文')
  await waitForSaved(window)

  await window.getByRole('button', { name: '新建章节：第一卷' }).click()
  const inlineInput = window.locator('.sidebar .inline-edit-input')
  await expect(inlineInput).toBeVisible()
  await inlineInput.fill('第二回')
  await inlineInput.press('Enter')
  await expect(window.getByRole('button', { name: '第二回', exact: true })).toBeVisible()
  await expect(window.locator('.workspace-topbar .save-status')).toHaveAttribute(
    'data-save-status',
    'saved',
    { timeout: 10_000 },
  )

  await window.getByRole('button', { name: '新章节', exact: true }).click()
  await expect(editor).toHaveText('原始正文')
  await expect(window.locator('.workspace-topbar .save-status')).toHaveAttribute(
    'data-save-status',
    'saved',
  )

  await callTestHook(app, 'failNextSave')
  await editor.click()
  await window.keyboard.press('Control+End')
  await window.keyboard.type('新增内容')
  const saveStatus = window.locator('.workspace-topbar .save-status')
  await expect(saveStatus).toHaveAttribute('data-save-status', 'error', { timeout: 10_000 })
  await expect(window.locator('.save-error-bar')).toContainText(
    '保存失败：模拟保存失败：无法写入测试数据。你的修改仍保留在编辑器中。',
  )
  await expect(editor).toContainText('新增内容')
  await expect(window.getByRole('textbox', { name: '章节标题' })).toHaveValue('新章节')

  await callTestHook(app, 'failNextSave')
  await window.getByRole('button', { name: '第二回', exact: true }).click()
  await window.waitForTimeout(1000)
  await expect(window.getByRole('textbox', { name: '章节标题' })).toHaveValue('新章节')
  await expect(editor).toContainText('新增内容')
  await expect(saveStatus).toHaveAttribute('data-save-status', 'error')

  await window.locator('.save-error-bar').getByRole('button', { name: '重试' }).click()
  await expect(saveStatus).toHaveAttribute('data-save-status', 'saved', { timeout: 10_000 })
  await expect(window.locator('.status-left')).toContainText('本章 8 字')

  await window.getByRole('button', { name: '第二回', exact: true }).click()
  await expect(window.getByRole('textbox', { name: '章节标题' })).toHaveValue('第二回')
  await expect(editor).not.toContainText('新增内容')
})

test('focus mode hides the surrounding chrome and Escape restores it without losing content', async ({
  window,
}) => {
  await createWork(window, '专注之书')
  const editor = window.locator('.stardraft-prosemirror')
  await editor.click()
  await window.keyboard.type('专注的一段文字')
  await waitForSaved(window)

  await window.keyboard.press('Control+Shift+F')
  await expect(window.locator('.focus-capsule')).toBeVisible()
  await expect(window.getByRole('button', { name: '退出专注 Esc' })).toBeVisible()
  await expect(window.getByRole('button', { name: '作品列表' })).toBeHidden()
  await expect(window.locator('.sidebar')).toBeHidden()
  await expect(window.locator('.statusbar')).toBeHidden()
  await expect(editor).toContainText('专注的一段文字')

  await window.keyboard.press('Escape')
  await expect(window.locator('.focus-capsule')).toBeHidden()
  await expect(window.getByRole('button', { name: '作品列表' })).toBeVisible()
  await expect(window.locator('.sidebar')).toBeVisible()
  await expect(editor).toContainText('专注的一段文字')
})

test('close is blocked when the final save fails, and cancelling close keeps the unsaved draft open', async ({
  window,
  app,
}) => {
  await createWork(window, '安全关闭')
  const editor = window.locator('.stardraft-prosemirror')
  await editor.click()
  await window.keyboard.type('已经保存的开头')
  await waitForSaved(window)

  await callTestHook(app, 'failNextSave')
  await editor.click()
  await window.keyboard.press('Control+End')
  await window.keyboard.type('尚未保存')
  await expect(window.locator('.workspace-topbar .save-status')).toHaveAttribute(
    'data-save-status',
    'error',
    { timeout: 10_000 },
  )

  await callTestHook(app, 'failNextSave')
  await closeWindowFromMain(app)
  const alert = window.getByRole('alertdialog', { name: '无法保存修改' })
  await expect(alert).toBeVisible()
  await expect(alert).toContainText('关闭前保存失败')
  await expect(alert).toContainText('以下修改尚未保存')
  await expect(alert.getByRole('button', { name: '重试' })).toBeFocused()

  await alert.getByRole('button', { name: '取消关闭' }).click()
  await expect(alert).toBeHidden()
  await expect(window.locator('.stardraft-prosemirror')).toContainText('尚未保存')
  await expect(window.getByRole('button', { name: '作品列表' })).toBeVisible()
  await expect(window.locator('.workspace-topbar .save-status')).toHaveAttribute(
    'data-save-status',
    'error',
  )
})

test('reorders sibling chapters with the drag handle and persists the new order', async ({ window }) => {
  await createWork(window, '排序之书')
  for (const title of ['甲章', '乙章']) {
    await window.getByRole('button', { name: '新建章节：第一卷' }).click()
    const inlineInput = window.locator('.sidebar .inline-edit-input')
    await expect(inlineInput).toBeVisible()
    await inlineInput.fill(title)
    await inlineInput.press('Enter')
    await expect(window.getByRole('button', { name: title, exact: true })).toBeVisible()
  }
  await expect(window.locator('.workspace-topbar .save-status')).toHaveAttribute(
    'data-save-status',
    'saved',
    { timeout: 10_000 },
  )
  const names = window.locator('.outline-chapter-name')
  await expect.poll(() => names.allTextContents()).toEqual(['新章节', '甲章', '乙章'])

  const source = window
    .getByRole('button', { name: '乙章', exact: true })
    .locator('xpath=..')
    .locator('.drag-handle')
  const target = window.getByRole('button', { name: '新章节', exact: true }).locator('xpath=..')
  await source.dragTo(target)

  await expect.poll(() => names.allTextContents()).toEqual(['乙章', '新章节', '甲章'])
  await expect(window.locator('.workspace-action-error')).toHaveCount(0)
})

test('deleting a chapter subtracts its saved words from the book and today totals', async ({
  window,
}) => {
  await createWork(window, '删除字数')
  await window.getByRole('textbox', { name: '章节标题' }).fill('第一章')
  const editor = window.locator('.stardraft-prosemirror')
  await editor.click()
  await window.keyboard.type('一二三四五')
  await waitForSaved(window)
  await expect(window.locator('.status-today')).toContainText('今日新增 +5 字')
  await expect(window.locator('.status-right')).toContainText('全书 5 字')

  await window.getByRole('button', { name: '新建章节：第一卷' }).click()
  const inlineInput = window.locator('.sidebar .inline-edit-input')
  await expect(inlineInput).toBeVisible()
  await inlineInput.press('Enter')
  await expect(window.getByRole('button', { name: '新章节', exact: true })).toBeVisible()
  await editor.click()
  await window.keyboard.type('六七八')
  await waitForSaved(window)
  await expect(window.locator('.status-today')).toContainText('今日新增 +8 字')
  await expect(window.locator('.status-right')).toContainText('全书 8 字')
  await expect(window.locator('.status-left')).toContainText('本章 3 字')

  await window.locator('.outline-chapter-row.chapter-active .row-icon-button').click()
  await window.getByRole('menuitem', { name: '删除章节' }).click()
  const alert = window.getByRole('alertdialog')
  await alert.getByRole('button', { name: '删除章节' }).click()
  await expect(alert).toBeHidden()

  await expect(window.locator('.status-right')).toContainText('全书 5 字')
  await expect(window.locator('.status-today')).toContainText('今日新增 +5 字')
  await expect(window.locator('.status-left')).toContainText('本章 5 字')
  await expect(window.getByRole('textbox', { name: '章节标题' })).toHaveValue('第一章')
  await expect(editor).toContainText('一二三四五')
})
