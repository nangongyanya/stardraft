/// <reference lib="dom" />
import { expect, type Page } from '@playwright/test'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { strFromU8, unzipSync } from 'fflate'
import { callTestHook, closeWindowFromMain, launchStardraft, test } from './fixtures'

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
  // v1.2 起新建作品直接进入写作工作台（焦点落到章节标题），再回作品列表核对卡片。
  await expect(window.getByRole('button', { name: '作品列表' })).toBeVisible()
  await expect(window.getByRole('button', { name: '切换作品：长夜行' })).toBeVisible()
  await window.getByRole('button', { name: '作品列表' }).click()

  const createdCard = window.getByRole('button', { name: '打开作品：长夜行' })
  await expect(createdCard).toBeVisible()

  await window.getByRole('button', { name: '作品操作：长夜行' }).click()
  await window.getByRole('menuitem', { name: '编辑作品信息' }).click()
  const editDialog = window.getByRole('dialog', { name: '编辑作品信息' })
  await expect(editDialog).toBeVisible()
  await expect(editDialog.getByLabel('书名')).toHaveValue('长夜行')
  await editDialog.getByLabel('书名').fill('长夜行·改')
  await editDialog.getByLabel('目标字数').fill('')
  await editDialog.getByRole('button', { name: '保存修改' }).click()
  await expect(editDialog).toBeHidden()

  const card = window.getByRole('button', { name: '打开作品：长夜行·改' })
  await expect(card).toBeVisible()
  await expect(card).toContainText('未设目标')

  await window.getByRole('button', { name: '作品操作：长夜行·改' }).click()
  await window.getByRole('menuitem', { name: '删除作品' }).click()
  let alert = window.getByRole('alertdialog')
  await expect(alert).toContainText('可在回收站中恢复')
  await alert.getByRole('button', { name: '取消' }).click()
  await expect(alert).toBeHidden()
  await expect(card).toBeVisible()

  await window.getByRole('button', { name: '作品操作：长夜行·改' }).click()
  await window.getByRole('menuitem', { name: '删除作品' }).click()
  alert = window.getByRole('alertdialog')
  await alert.getByRole('button', { name: '移入回收站' }).click()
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
  await expect(dialog.getByText('作品与设置只保存在这台电脑上，不会上传', { exact: false })).toBeVisible()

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
  await expect(alert).toContainText('将同时移入回收站：该卷下的 1 个章节')
  await expect(alert).toContainText('可在回收站中恢复')
  await alert.getByRole('button', { name: '移入回收站' }).click()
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
  await expect(alert).toContainText('删除《待删章节》后，本章会移入回收站')
  await alert.getByRole('button', { name: '移入回收站' }).click()
  await expect(alert).toBeHidden()
  await expect(window.getByRole('button', { name: '待删章节', exact: true })).toHaveCount(0)

  await window.getByRole('button', { name: '卷操作：第一卷' }).click()
  const lastVolumeDelete = window.getByRole('menuitem', { name: /删除卷/ })
  await expect(lastVolumeDelete).toBeDisabled()
  await expect(lastVolumeDelete).toContainText('至少保留一个卷')
  await window.keyboard.press('Escape')
  await expect(window.locator('.sidebar').getByText('第一卷', { exact: true })).toBeVisible()
})

test('renames existing volumes and chapters from their action menus', async ({ window }) => {
  await createWork(window, '卷章重命名')
  const inlineInput = window.locator('.sidebar .inline-edit-input')

  await window.getByRole('button', { name: '卷操作：第一卷' }).click()
  await window.getByRole('menuitem', { name: '重命名' }).click()
  await expect(inlineInput).toBeVisible()
  await expect(inlineInput).toHaveValue('第一卷')
  await inlineInput.fill('上卷')
  await inlineInput.press('Enter')
  await expect(window.getByRole('button', { name: '卷操作：上卷' })).toBeVisible()
  await expect(window.getByRole('button', { name: '新建章节：上卷' })).toBeVisible()
  await expect(window.locator('.sidebar').getByText('上卷', { exact: true })).toBeVisible()

  await window.getByRole('button', { name: '章节操作：新章节' }).click()
  await window.getByRole('menuitem', { name: '重命名' }).click()
  await expect(inlineInput).toBeVisible()
  await expect(inlineInput).toHaveValue('新章节')
  await inlineInput.fill('序章 煤灰')
  await inlineInput.press('Enter')
  await expect(window.getByRole('button', { name: '序章 煤灰', exact: true })).toBeVisible()
  await expect(window.getByRole('button', { name: '章节操作：序章 煤灰' })).toBeVisible()
  await expect(window.getByRole('textbox', { name: '章节标题' })).toHaveValue('序章 煤灰')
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

  await window.getByRole('button', { name: '导出', exact: true }).click()
  let dialog = window.getByRole('dialog', { name: '导出', exact: true })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByLabel('选择章节：雪落')).toBeChecked()
  await expect(dialog.getByLabel('选择卷：第一卷')).toBeChecked()
  await dialog.getByLabel('第N章 原标题').check()
  await dialog.getByRole('button', { name: '导出', exact: true }).click()

  await expect(dialog.getByRole('heading', { name: '导出完成' })).toBeVisible()
  expect(readFileSync(exportPath, 'utf8')).toBe(
    '第一卷\n\n第1章 雪落\n\n第一段\n\n第二段\n',
  )
  await dialog.getByRole('button', { name: '完成' }).click()
  await expect(dialog).toBeHidden()

  await callTestHook(app, 'failNextExport')
  await window.getByRole('button', { name: '导出', exact: true }).click()
  dialog = window.getByRole('dialog', { name: '导出', exact: true })
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: '导出', exact: true }).click()
  await expect(dialog.locator('.export-inline-error')).toContainText(
    '导出失败：模拟导出失败：无法写入测试文件。',
  )
  await expect(dialog.getByRole('button', { name: '导出', exact: true })).toBeEnabled()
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
  await alert.getByRole('button', { name: '移入回收站' }).click()
  await expect(alert).toBeHidden()

  await expect(window.locator('.status-right')).toContainText('全书 5 字')
  await expect(window.locator('.status-today')).toContainText('今日新增 +5 字')
  await expect(window.locator('.status-left')).toContainText('本章 5 字')
  await expect(window.getByRole('textbox', { name: '章节标题' })).toHaveValue('第一章')
  await expect(editor).toContainText('一二三四五')
})

test('creates a manual snapshot, compares it, restores it, and undoes the restore', async ({
  window,
}) => {
  await createWork(window, '快照测试')
  await window.getByRole('textbox', { name: '章节标题' }).fill('第一章')
  const editor = window.locator('.stardraft-prosemirror')
  await editor.click()
  await window.keyboard.type('一二三四五')
  await waitForSaved(window)
  await expect(window.locator('.status-right')).toContainText('全书 5 字')

  await window.getByRole('button', { name: '历史', exact: true }).click()
  let dialog = window.getByRole('dialog', { name: /历史快照/ })
  await expect(dialog).toBeVisible()
  await expect(dialog.locator('.history-item')).toHaveCount(1)
  await dialog.getByRole('button', { name: '＋ 保存快照' }).click()
  await dialog.getByLabel('快照备注').fill('初稿')
  await dialog.getByRole('button', { name: '保存快照', exact: true }).click()
  await expect(dialog.locator('.history-item')).toHaveCount(2)
  await expect(dialog.locator('.history-item', { hasText: '初稿' })).toBeVisible()
  await dialog.getByRole('button', { name: '关闭', exact: true }).click()
  await expect(dialog).toBeHidden()

  await editor.click()
  await window.keyboard.press('Control+A')
  await window.keyboard.type('一二')
  await waitForSaved(window)
  await expect(window.locator('.status-right')).toContainText('全书 2 字')

  await window.getByRole('button', { name: '历史', exact: true }).click()
  dialog = window.getByRole('dialog', { name: /历史快照/ })
  await expect(dialog).toBeVisible()
  await dialog.locator('.history-item', { hasText: '初稿' }).click()
  await expect(dialog.locator('.snapshot-diff-block.is-added')).toContainText('一二三四五')
  await expect(dialog.locator('.snapshot-diff-block.is-removed')).toContainText('一二')
  await dialog.getByRole('button', { name: '恢复此快照' }).click()
  const confirm = window.getByRole('alertdialog', { name: '恢复此快照？' })
  await expect(confirm).toContainText('当前内容会先保存为「恢复前」快照')
  await confirm.getByRole('button', { name: '恢复快照' }).click()
  await expect(dialog).toBeHidden()
  await expect(editor).toContainText('一二三四五')
  await expect(window.locator('.status-right')).toContainText('全书 5 字')
  await expect(window.locator('.status-today')).toContainText('今日新增 +5 字')

  await window.getByRole('button', { name: '历史', exact: true }).click()
  dialog = window.getByRole('dialog', { name: /历史快照/ })
  await expect(dialog).toBeVisible()
  const preRestore = dialog.locator('.history-item', { hasText: '恢复前自动保存' })
  await expect(preRestore).toBeVisible()
  await preRestore.click()
  await dialog.getByRole('button', { name: '恢复此快照' }).click()
  const undoConfirm = window.getByRole('alertdialog', { name: '恢复此快照？' })
  await undoConfirm.getByRole('button', { name: '恢复快照' }).click()
  await expect(dialog).toBeHidden()
  await expect(editor).toContainText('一二')
  await expect(window.locator('.status-right')).toContainText('全书 2 字')
  await expect(window.locator('.status-today')).toContainText('今日新增 +2 字')
})

test('restores a deleted chapter from the recycle bin and confirms permanent deletion', async ({
  window,
}) => {
  await createWork(window, '回收站测试')
  await window.getByRole('textbox', { name: '章节标题' }).fill('第一章')
  const editor = window.locator('.stardraft-prosemirror')
  await editor.click()
  await window.keyboard.type('一二三四五')
  await waitForSaved(window)

  await window.locator('.outline-chapter-row.chapter-active .row-icon-button').click()
  await window.getByRole('menuitem', { name: '删除章节' }).click()
  let alert = window.getByRole('alertdialog')
  await expect(alert).toContainText('本章会移入回收站，可在回收站中恢复')
  await expect(alert).toContainText('今日新增会扣除本章已保存的 5 字')
  await alert.getByRole('button', { name: '移入回收站' }).click()
  await expect(window.locator('.workspace-empty')).toBeVisible()
  await expect(window.locator('.status-today')).toContainText('今日新增 0 字')

  await window.getByRole('button', { name: '回收站', exact: true }).click()
  let dialog = window.getByRole('dialog', { name: '回收站' })
  await expect(dialog).toBeVisible()
  await expect(dialog.locator('.recycle-row')).toHaveCount(1)
  await dialog.getByRole('button', { name: '恢复：第一章' }).click()
  await expect(dialog.locator('.recycle-row')).toHaveCount(0)
  await dialog.getByRole('button', { name: '关闭', exact: true }).click()
  await expect(dialog).toBeHidden()
  await expect(window.getByRole('textbox', { name: '章节标题' })).toHaveValue('第一章')
  await expect(editor).toContainText('一二三四五')
  await expect(window.locator('.status-today')).toContainText('今日新增 +5 字')

  await window.locator('.outline-chapter-row.chapter-active .row-icon-button').click()
  await window.getByRole('menuitem', { name: '删除章节' }).click()
  alert = window.getByRole('alertdialog')
  await alert.getByRole('button', { name: '移入回收站' }).click()
  await expect(alert).toBeHidden()
  await window.getByRole('button', { name: '回收站', exact: true }).click()
  dialog = window.getByRole('dialog', { name: '回收站' })
  await expect(dialog.locator('.recycle-row')).toHaveCount(1)
  await dialog.getByRole('button', { name: '永久删除：第一章' }).click()
  alert = window.getByRole('alertdialog', { name: '永久删除《第一章》？' })
  await expect(alert).toContainText('无法恢复')
  await alert.getByRole('button', { name: '永久删除' }).click()
  await expect(dialog.locator('.recycle-empty')).toContainText('回收站是空的')
  await expect(window.locator('.status-today')).toContainText('今日新增 0 字')

  await dialog.getByRole('button', { name: '关闭', exact: true }).click()
  await expect(dialog).toBeHidden()
  await window.getByRole('button', { name: '新建章节', exact: true }).click()
  await window.locator('.sidebar .inline-edit-input').press('Enter')
  await expect(window.locator('.chapter-title-input')).toHaveValue('新章节')
  await window.locator('.outline-chapter-row.chapter-active .row-icon-button').click()
  await window.getByRole('menuitem', { name: '删除章节' }).click()
  alert = window.getByRole('alertdialog')
  await alert.getByRole('button', { name: '移入回收站' }).click()
  await expect(alert).toBeHidden()
  await window.getByRole('button', { name: '回收站', exact: true }).click()
  dialog = window.getByRole('dialog', { name: '回收站' })
  await dialog.getByRole('button', { name: '清空回收站' }).click()
  alert = window.getByRole('alertdialog', { name: '清空回收站？' })
  await expect(alert).toContainText('此操作不可恢复')
  await alert.getByRole('button', { name: '清空回收站' }).click()
  await expect(dialog.locator('.recycle-empty')).toContainText('回收站是空的')
})

test('imports TXT and Markdown files into chapters in the previewed order', async ({
  app,
  window,
  dataDir,
}) => {
  await createWork(window, '导入测试')
  const title = window.locator('.chapter-title-input')
  await title.fill('原章节')
  const editor = window.locator('.stardraft-prosemirror')
  await editor.click()
  await window.keyboard.type('原文')
  await waitForSaved(window)

  const first = join(dataDir, '01-开篇.txt')
  const second = join(dataDir, '02-后记.md')
  writeFileSync(first, '一二三四五\n六七八\n', 'utf8')
  writeFileSync(second, '九十一二', 'utf8')
  await callTestHook(app, 'setNextImportPaths', [first, second])

  await window.getByRole('button', { name: '导入', exact: true }).click()
  const dialog = window.getByRole('dialog', { name: '导入章节' })
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: '选择文件…' }).click()
  await expect(dialog.locator('.import-file-row')).toHaveCount(2)
  await expect(dialog).toContainText('01-开篇.txt')
  await expect(dialog).toContainText('02-后记.md')
  await dialog.getByRole('button', { name: '上移 02-后记.md' }).click()
  await expect(dialog.locator('.import-file-row').first()).toContainText('02-后记.md')
  await dialog.getByRole('button', { name: '导入 2 章' }).click()
  await expect(dialog).toBeHidden()

  await expect(window.locator('.outline-chapter-name')).toHaveText(['原章节', '02-后记', '01-开篇'])
  await expect(window.locator('.status-right')).toContainText('全书 14 字')
  await expect(window.locator('.status-today')).toContainText('今日新增 +14 字')
})

test('exports Markdown, DOCX and EPUB with chapter headings and work information', async ({
  app,
  window,
  dataDir,
}) => {
  await createWork(window, '多格式')
  await window.getByRole('textbox', { name: '章节标题' }).fill('雪落')
  const editor = window.locator('.stardraft-prosemirror')
  await editor.click()
  await window.keyboard.type('第一段')
  await window.keyboard.press('Enter')
  await window.keyboard.type('第二段')
  await waitForSaved(window)

  const exportsDir = join(dataDir, 'exports')
  mkdirSync(exportsDir, { recursive: true })
  for (const format of ['markdown', 'docx', 'epub'] as const) {
    const path = join(exportsDir, `多格式.${format === 'markdown' ? 'md' : format}`)
    await callTestHook(app, 'setNextExportPath', path)
    await window.getByRole('button', { name: '导出', exact: true }).click()
    const dialog = window.getByRole('dialog', { name: '导出', exact: true })
    await expect(dialog).toBeVisible()
    await dialog
      .getByRole('radio', { name: format === 'markdown' ? /Markdown/ : new RegExp(format, 'i') })
      .check()
    await dialog.getByRole('checkbox', { name: /包含作品信息/ }).check()
    await dialog.getByRole('button', { name: '导出', exact: true }).click()
    await expect(dialog.getByRole('heading', { name: '导出完成' })).toBeVisible()

    if (format === 'markdown') {
      const text = readFileSync(path, 'utf8')
      expect(text).toContain('# 多格式')
      expect(text).toContain('## 第一卷')
      expect(text).toContain('### 雪落')
      expect(text).toContain('第一段\n\n第二段')
    } else {
      const archive = unzipSync(new Uint8Array(readFileSync(path)))
      const keys = Object.keys(archive)
      if (format === 'docx') {
        expect(keys).toContain('word/document.xml')
        const documentXml = strFromU8(archive['word/document.xml']!)
        expect(documentXml).toContain('多格式')
        expect(documentXml).toContain('雪落')
        expect(documentXml).toContain('第一段')
        expect(strFromU8(archive['docProps/core.xml']!)).toContain('<dc:title>多格式</dc:title>')
      } else {
        expect(keys).toContain('OEBPS/content.opf')
        expect(keys).toContain('OEBPS/nav.xhtml')
        expect(strFromU8(archive['OEBPS/content.opf']!)).toContain('<dc:title>多格式</dc:title>')
        expect(strFromU8(archive['OEBPS/nav.xhtml']!)).toContain('雪落')
      }
    }
    await dialog.getByRole('button', { name: '完成' }).click()
    await expect(dialog).toBeHidden()
  }
})

test('exports a work package and imports it as a new work without overwriting the original', async ({
  app,
  window,
  dataDir,
}) => {
  await createWork(window, '作品包测试')
  await window.getByRole('textbox', { name: '章节标题' }).fill('雪落')
  const editor = window.locator('.stardraft-prosemirror')
  await editor.click()
  await window.keyboard.type('正文')
  await waitForSaved(window)
  await window.getByRole('button', { name: '作品列表' }).click()
  await expect(window.getByRole('button', { name: '打开作品：作品包测试' })).toBeVisible()

  const packagePath = join(dataDir, '作品包测试.stardraft')
  await callTestHook(app, 'setNextExportPath', packagePath)
  await window.getByRole('button', { name: '作品操作：作品包测试' }).click()
  await window.getByRole('menuitem', { name: '导出作品包…' }).click()
  await expect.poll(() => existsSync(packagePath)).toBe(true)
  await expect(window.getByRole('status').filter({ hasText: '作品包已导出' })).toBeVisible()

  await callTestHook(app, 'setNextWorkPackageImportPath', packagePath)
  await window.getByRole('button', { name: '导入作品包' }).click()
  const dialog = window.getByRole('dialog', { name: '导入作品包' })
  await expect(dialog).toBeVisible()
  await expect(dialog).toContainText('1 卷 · 1 章 · 2 字')
  await expect(dialog).toContainText('将作为一部新作品加入')
  await dialog.getByRole('button', { name: '导入作品' }).click()
  await expect(dialog).toBeHidden()
  await expect(window.getByRole('button', { name: '打开作品：作品包测试' })).toHaveCount(2)
  await expect(window.getByRole('status').filter({ hasText: '已导入《作品包测试》' })).toBeVisible()

  const opened = window.getByRole('button', { name: '打开作品：作品包测试' }).first()
  await opened.click()
  await expect(window.getByRole('textbox', { name: '章节标题' })).toHaveValue('雪落')
  await expect(window.locator('.stardraft-prosemirror')).toContainText('正文')
})

test('creates a manual backup and restores it over later edits', async ({ window }) => {
  await createWork(window, '备份测试')
  await window.getByRole('textbox', { name: '章节标题' }).fill('第一章')
  const editor = window.locator('.stardraft-prosemirror')
  await editor.click()
  await window.keyboard.type('第一版')
  await waitForSaved(window)
  await expect(window.locator('.status-right')).toContainText('全书 3 字')

  await window.getByRole('button', { name: '打开设置' }).click()
  let settings = window.getByRole('dialog', { name: '设置' })
  await settings.getByRole('tab', { name: '数据安全' }).click()
  await settings.getByRole('button', { name: '立即备份' }).click()
  await expect(settings.locator('.inline-notice')).toContainText('备份完成')
  await expect(settings.locator('.backup-row', { hasText: '手动' })).toHaveCount(1)
  await settings.getByRole('button', { name: '完成' }).click()
  await expect(settings).toBeHidden()

  await editor.click()
  await window.keyboard.press('Control+A')
  await window.keyboard.type('第二版改')
  await waitForSaved(window)
  await expect(window.locator('.status-right')).toContainText('全书 4 字')
  await expect(window.locator('.status-today')).toContainText('今日新增 +4 字')

  await window.getByRole('button', { name: '打开设置' }).click()
  settings = window.getByRole('dialog', { name: '设置' })
  await settings.getByRole('tab', { name: '数据安全' }).click()
  const manualRow = settings.locator('.backup-row', { hasText: '手动' })
  await expect(manualRow).toHaveCount(1)
  await manualRow.getByRole('button', { name: /恢复备份/ }).click()
  const confirm = window.getByRole('alertdialog', { name: '恢复这份备份？' })
  await expect(confirm).toContainText('当前数据会先自动备份为「恢复前」备份')
  await confirm.getByRole('button', { name: '恢复备份' }).click()

  // E2E mode reloads the restored database in-process instead of relaunching.
  await expect(window.getByRole('heading', { name: '我的作品' })).toBeVisible({ timeout: 15_000 })
  await window.getByRole('button', { name: '打开作品：备份测试' }).click()
  await expect(window.getByRole('textbox', { name: '章节标题' })).toHaveValue('第一章')
  await expect(window.locator('.stardraft-prosemirror')).toContainText('第一版')
  await expect(window.locator('.status-right')).toContainText('全书 3 字')
  await expect(window.locator('.status-today')).toContainText('今日新增 +3 字')
})

test('shows the recovery banner after an unclean exit and opens data safety', async ({
  dataDir,
}) => {
  writeFileSync(join(dataDir, 'run-state.json'), JSON.stringify({ active: true, startedAt: 1 }))
  const app = await launchStardraft(dataDir)
  try {
    const window = await app.firstWindow({ timeout: 30_000 })
    await window.waitForLoadState('domcontentloaded')
    await expect(window.getByText(/检测到上次未正常退出/)).toBeVisible()
    // v1.6 起首启是浮层引导（.tour-bubble），不再是「欢迎来到星尘手稿」对话框。
    const tour = window.locator('.tour-bubble')
    if ((await tour.count()) > 0) {
      await tour.getByRole('button', { name: '跳过引导' }).click()
      await expect(tour).toBeHidden()
    }
    await window.getByRole('button', { name: '查看备份' }).click()
    const settings = window.getByRole('dialog', { name: '设置' })
    await expect(settings.getByRole('tab', { name: '数据安全' })).toHaveAttribute('data-state', 'active')
    await settings.getByRole('button', { name: '完成' }).click()
    await expect(settings).toBeHidden()
    await window.getByRole('button', { name: '知道了' }).click()
    await expect(window.getByText(/检测到上次未正常退出/)).toBeHidden()
  } finally {
    await app.close().catch(() => undefined)
  }
})

test('blocks a corrupt database with the integrity error page and preserves the file', async ({
  dataDir,
}) => {
  const dbPath = join(dataDir, 'library.db')
  const corrupt = 'this is not a sqlite database'
  writeFileSync(dbPath, corrupt)
  const app = await launchStardraft(dataDir)
  try {
    const window = await app.firstWindow({ timeout: 30_000 })
    await window.waitForLoadState('domcontentloaded')
    await expect(window.getByRole('heading', { name: '无法打开数据' })).toBeVisible()
    await expect(window.getByText('数据完整性检查未通过。星尘手稿没有继续加载，也没有覆盖你的数据。')).toBeVisible()
    await expect(window.getByRole('button', { name: '复制数据路径' })).toBeVisible()
    await expect(window.getByRole('button', { name: '打开数据目录' })).toBeVisible()
    await expect(window.getByRole('button', { name: '重试检查' })).toBeVisible()
    expect(readFileSync(dbPath, 'utf8')).toBe(corrupt)
  } finally {
    await app.close().catch(() => undefined)
  }
})
