import { expect, type Page } from '@playwright/test'
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { callTestHook, test } from './fixtures'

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

async function createVolume(window: Page, title: string): Promise<void> {
  await window.getByRole('button', { name: '新建卷' }).click()
  const inlineInput = window.locator('.sidebar .inline-edit-input')
  await expect(inlineInput).toBeVisible()
  await inlineInput.fill(title)
  await inlineInput.press('Enter')
  await expect(window.locator('.sidebar').getByText(title, { exact: true })).toBeVisible()
}

async function createChapter(window: Page, volume: string, title: string): Promise<void> {
  await window.getByRole('button', { name: `新建章节：${volume}` }).click()
  const inlineInput = window.locator('.sidebar .inline-edit-input')
  await expect(inlineInput).toBeVisible()
  await inlineInput.fill(title)
  await inlineInput.press('Enter')
  await expect(window.getByRole('button', { name: title, exact: true })).toBeVisible()
}

test('v1.4 导入：按标题拆章、预览校正后一次写入', async ({ app, window, dataDir }) => {
  await createWork(window, '拆章之书')
  const source = join(dataDir, '整本稿.txt')
  writeFileSync(
    source,
    ['第一章 落水', '甲段正文。', '第二章 夜行', '乙段正文。', '第三章 试炼', '丙段正文。'].join('\n\n'),
    'utf8',
  )
  await callTestHook(app, 'setNextImportPaths', [source])

  await window.getByRole('button', { name: '导入', exact: true }).click()
  const dialog = window.getByRole('dialog', { name: '导入章节' })
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: '选择文件…' }).click()

  const suggestion = dialog.locator('.import-suggestion')
  await expect(suggestion).toBeVisible()
  await expect(suggestion).toContainText('识别到 3 个疑似章节')
  await suggestion.getByRole('button', { name: '按标题拆分' }).click()

  await expect(dialog.locator('.preview-row:not(.preview-head)')).toHaveCount(3)
  await expect(dialog.locator('.import-summary')).toContainText('识别到 3 章')

  await dialog.getByRole('button', { name: '下一步：确认' }).click()
  await dialog.getByRole('button', { name: '导入 3 章' }).click()
  await expect(dialog).toBeHidden()
  await expect(window.getByRole('status').filter({ hasText: '已导入 3 章' })).toBeVisible()
  await expect(window.locator('.outline-chapter-name')).toHaveCount(4)
})

test('v1.4 单章跨卷移动：菜单入口、目标卷与落点、事务内执行', async ({ window }) => {
  await createWork(window, '移动之书')
  const title = window.getByRole('textbox', { name: '章节标题' })
  await title.fill('第一章 雪落')
  const editor = window.locator('.stardraft-prosemirror')
  await editor.click()
  await window.keyboard.type('雪是傍晚开始落的。')
  await waitForSaved(window)

  await createVolume(window, '番外卷')

  await window.getByRole('button', { name: '章节操作：第一章 雪落' }).click()
  await window.getByRole('menuitem', { name: '移动到…' }).click()
  const dialog = window.getByRole('dialog', { name: '移动章节' })
  await expect(dialog).toBeVisible()
  await dialog.getByLabel('目标卷').selectOption({ label: '番外卷' })
  await dialog.getByRole('button', { name: '移动', exact: true }).click()

  const confirm = window.getByRole('alertdialog', { name: '移动章节' })
  await expect(confirm).toContainText('移动在一个事务内完成')
  await confirm.getByRole('button', { name: '移动', exact: true }).click()

  await expect(window.getByRole('status').filter({ hasText: '已移动 1 章' })).toBeVisible()
  const extraVolume = window
    .locator('.outline-volume')
    .filter({ hasText: '番外卷' })
  await expect(extraVolume.locator('.outline-chapter-name')).toHaveText(['第一章 雪落'])
})

test('v1.4 多选与批量移动：选择态勾选、批量落点、退出选择', async ({ window }) => {
  await createWork(window, '批量移动之书')
  await createChapter(window, '第一卷', '第二章 夜行')
  await createChapter(window, '第一卷', '第三章 试炼')
  await expect(window.locator('.outline-chapter-name')).toHaveCount(3)
  await createVolume(window, '番外卷')

  await window.getByRole('button', { name: '选择', exact: true }).click()
  const bar = window.locator('.directory-selection-bar')
  await expect(bar).toBeVisible()
  await expect(bar).toContainText('已选 0 章')

  await window.getByRole('checkbox', { name: '选择章节：新章节' }).check()
  await window.getByRole('checkbox', { name: '选择章节：第二章 夜行' }).check()
  await expect(bar).toContainText('已选 2 章')

  await bar.getByRole('button', { name: '批量移动到…' }).click()
  const dialog = window.getByRole('dialog', { name: '批量移动 2 章' })
  await expect(dialog).toBeVisible()
  await dialog.getByLabel('目标卷').selectOption({ label: '番外卷' })
  await dialog.getByRole('button', { name: '移动 2 章' }).click()

  const confirm = window.getByRole('alertdialog', { name: '移动 2 章' })
  await confirm.getByRole('button', { name: '移动 2 章' }).click()

  await expect(window.getByRole('status').filter({ hasText: '已移动 2 章' })).toBeVisible()
  await expect(bar).toBeHidden()
  const extraVolume = window.locator('.outline-volume').filter({ hasText: '番外卷' })
  await expect(extraVolume.locator('.outline-chapter-name')).toHaveCount(2)
})

test('v1.4 按章导出：每章一个文件落到目标文件夹', async ({ app, window, dataDir }) => {
  await createWork(window, '分章导出之书')
  const editor = window.locator('.stardraft-prosemirror')
  await editor.click()
  await window.keyboard.type('第一段正文。')
  await waitForSaved(window)

  const target = join(dataDir, '分章导出')
  mkdirSync(target, { recursive: true })
  await callTestHook(app, 'setNextExportDirectory', target)

  await window.getByRole('button', { name: '导出', exact: true }).click()
  const dialog = window.getByRole('dialog', { name: '导出', exact: true })
  await dialog.getByText('每章一个文件').click()
  await callTestHook(app, 'setNextExportDirectory', target)
  await dialog.getByRole('button', { name: '导出', exact: true }).click()

  await expect(dialog.getByRole('heading', { name: '导出完成' })).toBeVisible()
  await expect(dialog.locator('.export-summary')).toContainText('成功 1 个 · 失败 0 个')
  await dialog.getByRole('button', { name: '完成' }).click()
  await expect(dialog).toBeHidden()

  const written = readdirSync(target)
  expect(written).toHaveLength(1)
  expect(written[0]).toMatch(/^0001 .*\.txt$/)
})

test('v1.4 按章导出失败：写入失败逐个记录，其余文件照常写出', async ({ app, window, dataDir }) => {
  await createWork(window, '分章失败之书')
  await createChapter(window, '第一卷', '第二章 夜行')
  await expect(window.locator('.outline-chapter-name')).toHaveCount(2)

  const target = join(dataDir, '分章失败')
  mkdirSync(target, { recursive: true })
  await callTestHook(app, 'failNextExportFile', 0)

  await window.getByRole('button', { name: '导出', exact: true }).click()
  const dialog = window.getByRole('dialog', { name: '导出', exact: true })
  await dialog.getByText('每章一个文件').click()
  await callTestHook(app, 'setNextExportDirectory', target)
  await dialog.getByRole('button', { name: '导出', exact: true }).click()

  await expect(dialog.locator('.export-summary')).toContainText('成功 1 个 · 失败 1 个')
  await expect(dialog.locator('.export-failure-list')).toContainText('未能写入的文件')
  await dialog.getByRole('button', { name: '完成' }).click()
})

test('v1.4 导入引导：进度条步骤与取消不写入', async ({ app, window, dataDir }) => {
  await createWork(window, '取消导入之书')
  const source = join(dataDir, '取消稿.txt')
  writeFileSync(source, '第一章 起\n正文一\n第二章 承\n正文二', 'utf8')
  await callTestHook(app, 'setNextImportPaths', [source])

  await window.getByRole('button', { name: '导入', exact: true }).click()
  const dialog = window.getByRole('dialog', { name: '导入章节' })
  await expect(dialog.locator('.import-steps')).toContainText('规则')
  await dialog.getByRole('button', { name: '选择文件…' }).click()
  await dialog.locator('.import-suggestion').getByRole('button', { name: '按标题拆分' }).click()
  await expect(dialog.locator('.preview-row:not(.preview-head)')).toHaveCount(2)
  await dialog.getByRole('button', { name: '关闭导入对话框' }).click()

  await expect(dialog).toBeHidden()
  await expect(window.locator('.outline-chapter-name')).toHaveCount(1)
})
