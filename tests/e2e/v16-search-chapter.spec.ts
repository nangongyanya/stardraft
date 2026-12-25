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

test('search dialog groups chapters by volume and preselects the chapter being edited', async ({ window }) => {
  await createWork(window, '章节筛选之书')
  const chapterTitle = window.locator('.chapter-title-input')
  await window.getByRole('button', { name: '新建章节：第一卷' }).click()
  await chapterTitle.fill('第二章 归人')
  await expect(window.locator('.workspace-topbar .save-status')).toHaveAttribute('data-save-status', 'saved')

  await window.keyboard.press('Control+f')
  const dialog = window.getByRole('dialog', { name: '搜索作品' })
  await expect(dialog).toBeVisible()
  const chapterFilter = dialog.getByLabel('筛选章节')

  // 默认选中并停在正在写的那一章，而不是「全部章节」；卷也跟着落到它所在的那一卷。
  await expect(chapterFilter.locator('option:checked')).toHaveText('第二章 归人')
  await expect(dialog.getByLabel('筛选卷').locator('option:checked')).toHaveText('第一卷')
  // 章节按卷分组，两章都挂在「第一卷」下。
  const firstVolumeGroup = chapterFilter.locator('optgroup[label="第一卷"]')
  await expect(firstVolumeGroup.locator('option')).toHaveCount(2)
  await expect(firstVolumeGroup.locator('option', { hasText: '第二章 归人' })).toHaveCount(1)

  // 切回「全部章节」后可以搜到这一章以外的内容。
  await chapterFilter.selectOption({ label: '全部章节' })
  await expect(chapterFilter.locator('option:checked')).toHaveText('全部章节')
  await dialog.getByLabel('搜索内容').fill('归人')
  await expect(dialog.locator('.search-result').first()).toBeVisible()

  // 再选回这一章：范围收紧到单章，结果里只剩这一章的命中。
  await chapterFilter.selectOption({ label: '第二章 归人' })
  await expect(dialog.locator('.search-result').first()).toBeVisible()
  const metas = await dialog.locator('.search-result-meta').allTextContents()
  expect(metas.length).toBeGreaterThan(0)
  for (const meta of metas) expect(meta).toContain('第二章 归人')
  await dialog.getByRole('button', { name: '关闭搜索' }).click()
  await expect(dialog).toBeHidden()
})
