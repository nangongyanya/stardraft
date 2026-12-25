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

test('links settings and timeline events to the current chapter from the quick lookup', async ({ window }) => {
  await createWork(window, '关联之书')
  const chapterTitle = window.getByRole('textbox', { name: '章节标题' })
  const chapterTitleValue = await chapterTitle.inputValue()

  // 两个实体和一条事件都先不挂章节，从写作页的速查面板反向挂。
  await window.getByRole('tab', { name: '设定', exact: true }).click()
  const toolbar = window.locator('.settings-toolbar')
  await toolbar.getByRole('button', { name: '新建实体' }).click()
  await window.getByRole('radio', { name: '人物' }).click()
  await window.getByRole('textbox', { name: '名称', exact: true }).fill('林昭')
  await window.getByRole('button', { name: '保存实体', exact: true }).click()
  await expect(window.locator('.threads-list-name').filter({ hasText: '林昭' })).toBeVisible()

  await toolbar.getByRole('button', { name: '新建实体' }).click()
  await window.getByRole('radio', { name: '人物' }).click()
  await window.getByRole('textbox', { name: '名称', exact: true }).fill('沈砚')
  await window.getByRole('button', { name: '保存实体', exact: true }).click()
  await expect(window.locator('.threads-list-name').filter({ hasText: '沈砚' })).toBeVisible()

  await window.getByRole('tab', { name: '时间线', exact: true }).click()
  await toolbar.getByRole('button', { name: '新建事件' }).click()
  await window.getByRole('textbox', { name: '事件标题', exact: true }).fill('雪夜突围')
  await window.getByRole('textbox', { name: '时间标签', exact: true }).fill('第三日')
  await window.getByRole('button', { name: '保存事件', exact: true }).click()
  await expect(window.locator('.settings-timeline-row .threads-list-name').filter({ hasText: '雪夜突围' })).toBeVisible()

  await window.getByRole('tab', { name: '写作', exact: true }).click()
  await window.getByRole('button', { name: '设定速查', exact: true }).click()
  const lookup = window.locator('.settings-lookup')
  await expect(lookup).toBeVisible()
  await expect(lookup).toContainText('本章尚未关联设定或时间线')

  // 勾选即保存：不需要「保存」按钮，勾上就是已写库（写库是异步的，用断言等待回填）。
  await lookup.getByRole('button', { name: '关联本章设定' }).click()
  const entityCheckbox = lookup.getByRole('checkbox', { name: '把「林昭」关联到本章' })
  await entityCheckbox.click()
  await expect(entityCheckbox).toBeChecked()
  const eventCheckbox = lookup.getByRole('checkbox', { name: '把事件「雪夜突围」关联到本章' })
  await eventCheckbox.click()
  await expect(eventCheckbox).toBeChecked()

  // 本章页立即可见（不刷新面板）。
  await lookup.getByRole('button', { name: '本章', exact: true }).click()
  await expect(lookup.locator('.settings-lookup-row').filter({ hasText: '林昭' })).toBeVisible()
  await expect(lookup.locator('.settings-lookup-row').filter({ hasText: '雪夜突围' })).toBeVisible()
  // 没勾的「沈砚」不能出现在本章。
  await expect(lookup.locator('.settings-lookup-row').filter({ hasText: '沈砚' })).toHaveCount(0)

  // 写的是同一张关联表：设定页那个实体的「出场章节」也记下了这一章。
  await lookup.getByRole('button', { name: '返回目录' }).click()
  await expect(lookup).toBeHidden()
  await window.getByRole('tab', { name: '设定', exact: true }).click()
  await window.locator('.threads-list-name').filter({ hasText: '林昭' }).click()
  await expect(window.locator('.threads-chapter-chips')).toContainText(chapterTitleValue)

  // 行右侧 × 一键摘掉：立即生效、不弹确认，设定页同步清空。
  await window.getByRole('tab', { name: '写作', exact: true }).click()
  await window.getByRole('button', { name: '设定速查', exact: true }).click()
  await expect(lookup).toBeVisible()
  await lookup.getByRole('button', { name: '从本章移除「林昭」' }).click()
  await expect(lookup.locator('.settings-lookup-row').filter({ hasText: '林昭' })).toHaveCount(0)
  await expect(window.getByRole('alertdialog')).toHaveCount(0)
  await lookup.getByRole('button', { name: '返回目录' }).click()
  await window.getByRole('tab', { name: '设定', exact: true }).click()
  await window.locator('.threads-list-name').filter({ hasText: '林昭' }).click()
  await expect(window.locator('.threads-chapter-chips')).toContainText('尚未关联章节')
})
