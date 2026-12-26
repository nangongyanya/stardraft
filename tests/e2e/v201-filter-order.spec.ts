/// <reference lib="dom" />
import { expect, type Locator, type Page } from '@playwright/test'
import { test } from './fixtures'

async function saved(window: Page): Promise<void> {
  await expect(window.locator('.workspace-topbar .save-status')).toHaveAttribute('data-save-status', 'saved', {
    timeout: 10_000,
  })
}

async function createWork(window: Page, title: string): Promise<void> {
  await expect(window.getByRole('heading', { name: '我的作品' })).toBeVisible()
  await window.getByRole('button', { name: '新建作品' }).click()
  const dialog = window.getByRole('dialog', { name: '新建作品' })
  await dialog.getByLabel('书名').fill(title)
  await dialog.getByRole('button', { name: '创建作品' }).click()
  await expect(window.getByRole('button', { name: '作品列表' })).toBeVisible()
  await saved(window)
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
  await saved(window)
}

/** 建两卷三章：第一卷 / 第一章，第二卷 / 第二章、第三章（第三章是当前章）。 */
async function seedTwoVolumes(window: Page): Promise<void> {
  await createWork(window, '倒序筛选之书')
  await createChapter(window, '第一卷', '第一章 出发')
  await createVolume(window, '第二卷')
  await createChapter(window, '第二卷', '第二章 夜行')
  await createChapter(window, '第二卷', '第三章 天明')
}

test('卷与章节的筛选下拉倒序排列，默认仍停在当前卷与当前章', async ({ window }) => {
  await seedTwoVolumes(window)

  await window.keyboard.press('Control+f')
  const dialog = window.getByRole('dialog', { name: '搜索作品' })
  await expect(dialog).toBeVisible()

  // 卷下拉：最后一卷在最前，默认仍选中当前章所在的第二卷。
  const volumeFilter = dialog.getByLabel('筛选卷')
  await expect(volumeFilter.locator('option')).toHaveText(['全部卷', '第二卷', '第一卷'])
  await expect(volumeFilter.locator('option:checked')).toHaveText('第二卷')

  // 章节下拉：默认收窄在当前卷，分组按卷倒序，组内章节也倒序，默认仍停在第三章。
  const chapterFilter = dialog.getByLabel('筛选章节')
  await expect(chapterFilter.locator('option:checked')).toHaveText('第三章 天明')

  // 放到「全部卷」看全部分组：第二卷在前、第一卷在后。
  await volumeFilter.selectOption({ label: '全部卷' })
  await expect(chapterFilter.locator('optgroup')).toHaveCount(2)
  const groupLabels = await chapterFilter
    .locator('optgroup')
    .evaluateAll((groups) => groups.map((group) => group.getAttribute('label')))
  expect(groupLabels).toEqual(['第二卷', '第一卷'])
  const secondVolumeOptions = await chapterFilter.locator('optgroup[label="第二卷"] option').allTextContents()
  expect(secondVolumeOptions).toEqual(['第三章 天明', '第二章 夜行'])

  await dialog.getByRole('button', { name: '关闭搜索' }).click()
  await expect(dialog).toBeHidden()

  // 大纲的章节选择器同一口径：卷与章都倒序。
  await window.getByRole('tab', { name: '作品大纲', exact: true }).click()
  await window.getByRole('button', { name: /^章节大纲/ }).click()
  const outlineSelect = window.getByLabel('选择大纲章节')
  const outlineLabels = await outlineSelect
    .locator('optgroup')
    .evaluateAll((groups) => groups.map((group) => group.getAttribute('label')))
  expect(outlineLabels).toEqual(['第二卷', '第一卷'])
  const outlineSecondVolume = await outlineSelect.locator('optgroup[label="第二卷"] option').allTextContents()
  expect(outlineSecondVolume).toEqual(['第三章 天明', '第二章 夜行'])
})

/** 关联章节面板（设定实体 / 情节线与伏笔）也按同样的倒序分组。 */
async function expectPickerNewestFirst(picker: Locator): Promise<void> {
  const groupTitles = await picker.locator('.chapter-link-group h3').allTextContents()
  expect(groupTitles).toEqual(['第二卷', '第一卷'])
  const firstGroupOptions = await picker
    .locator('.chapter-link-group')
    .nth(0)
    .locator('.chapter-link-option span')
    .allTextContents()
  expect(firstGroupOptions).toEqual(['第三章 天明', '第二章 夜行'])
}

test('设定实体的出场章节面板倒序分组', async ({ window }) => {
  await seedTwoVolumes(window)
  await window.getByRole('tab', { name: '设定', exact: true }).click()
  await window.locator('.settings-toolbar').getByRole('button', { name: '新建实体' }).click()
  await window.getByRole('radio', { name: '人物' }).click()
  await window.getByRole('textbox', { name: '名称', exact: true }).fill('倒序检视角色')
  await window.getByRole('button', { name: '选择章节' }).first().click()
  const picker = window.getByRole('dialog', { name: '选择出场章节' })
  await expect(picker).toBeVisible()
  await expectPickerNewestFirst(picker)
  await picker.getByRole('button', { name: '完成' }).click()
  await expect(picker).toBeHidden()
  // 存下再收尾，避免未保存表单挡住应用关闭。
  await window.getByRole('button', { name: '保存实体', exact: true }).click()
  await expect(window.locator('.threads-list-name').filter({ hasText: '倒序检视角色' })).toBeVisible()
  // 收尾回到写作视图：从设定视图直接关应用在这台机器上会卡在关闭握手。
  await window.getByRole('tab', { name: '写作', exact: true }).click()
})

test('时间线事件的关联章节面板倒序分组', async ({ window }) => {
  await seedTwoVolumes(window)
  await window.getByRole('tab', { name: '设定', exact: true }).click()
  await window.getByRole('tab', { name: '时间线', exact: true }).click()
  await window.locator('.settings-toolbar').getByRole('button', { name: '新建事件' }).click()
  await window.getByRole('textbox', { name: '事件标题', exact: true }).fill('倒序检视事件')
  await window.getByRole('button', { name: '选择章节' }).first().click()
  const picker = window.getByRole('dialog', { name: '选择关联章节' })
  await expect(picker).toBeVisible()
  await expectPickerNewestFirst(picker)
  await picker.getByRole('button', { name: '完成' }).click()
  await expect(picker).toBeHidden()
  await window.getByRole('button', { name: '保存事件', exact: true }).click()
  await expect(window.locator('.settings-timeline-row .threads-list-name').filter({ hasText: '倒序检视事件' })).toBeVisible()
  await window.getByRole('tab', { name: '写作', exact: true }).click()
})

test('情节线与伏笔的关联章节面板倒序分组', async ({ window }) => {
  await seedTwoVolumes(window)
  await window.getByRole('tab', { name: '情节线与伏笔', exact: true }).click()
  await window.getByRole('button', { name: '新建条目' }).click()
  await window.getByLabel('条目名称').fill('倒序检视线索')
  await window.getByRole('button', { name: '关联章节' }).click()
  const picker = window.getByRole('dialog', { name: '选择关联章节' })
  await expect(picker).toBeVisible()
  await expectPickerNewestFirst(picker)
  await picker.getByRole('button', { name: '完成' }).click()
  await expect(picker).toBeHidden()
  await window.getByRole('button', { name: '保存条目' }).click()
  await expect(window.locator('.threads-list-name')).toHaveText('倒序检视线索')
  await window.getByRole('tab', { name: '写作', exact: true }).click()
})
