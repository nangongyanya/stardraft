/// <reference lib="dom" />
import { expect, type Locator, type Page } from '@playwright/test'
import { test } from './fixtures'

/** 章节筛选默认落在当前章、卷也落在当前卷；这里的断言要覆盖全作品，先显式切回「全部卷 / 全部章节」。 */
async function searchAllChapters(dialog: Locator): Promise<void> {
  await dialog.getByLabel('筛选章节').selectOption({ label: '全部章节' })
  await dialog.getByLabel('筛选卷').selectOption({ label: '全部卷' })
}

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

test('searches 2-char and long queries, shows all sources, and jumps to chapter/work outlines and body', async ({
  window,
}) => {
  await createWork(window, '检索之书')
  await window.getByRole('textbox', { name: '章节标题' }).fill('第一章 雪落')
  const editor = window.locator('.stardraft-prosemirror')
  await editor.click()
  await window.keyboard.type('雪落无声的正文，abc。')
  await waitForSaved(window)

  await window.getByRole('tab', { name: '作品大纲', exact: true }).click()
  await window.getByRole('button', { name: /^章节大纲/ }).click()
  await window.getByRole('textbox', { name: '章节大纲' }).fill('雪落埋下脚印伏笔')
  await window.getByRole('button', { name: /^作品大纲/ }).click()
  const workOutline = window.getByRole('textbox', { name: '作品大纲' })
  await expect(workOutline).toBeVisible()
  await workOutline.fill('雪落之夜的秘密主线')
  await expect
    .poll(() => window.locator('.outline-view .outline-save-status').allTextContents())
    .toEqual(['已保存', '已保存'])

  await window.getByRole('tab', { name: '写作', exact: true }).click()
  await expect(window.getByRole('textbox', { name: '章节标题' })).toHaveValue('第一章 雪落')
  const wordsBefore = await window.locator('.status-left').textContent()

  await window.keyboard.press('Control+f')
  const dialog = window.getByRole('dialog', { name: '搜索作品' })
  await expect(dialog).toBeVisible()
  const searchInput = dialog.getByLabel('搜索内容')
  await searchAllChapters(dialog)
  await searchInput.fill('雪落')
  await expect(dialog.locator('.search-result').first()).toBeVisible()
  const sourceLabels = await dialog.locator('.search-result-source').allTextContents()
  for (const source of ['章节标题', '正文', '章节大纲', '作品大纲']) {
    expect(sourceLabels).toContain(source)
  }
  await dialog.getByRole('button', { name: '关闭搜索' }).click()
  await expect(dialog).toBeHidden()
  await expect.poll(() => window.locator('.status-left').textContent()).toBe(wordsBefore)

  // Search from the outline view. The result jumps into the chapter outline and selects the match.
  await window.getByRole('tab', { name: '作品大纲', exact: true }).click()
  await window.locator('.workspace-view-bar').getByRole('button', { name: '搜索', exact: true }).click()
  await searchAllChapters(dialog)
  await searchInput.fill('脚印伏笔')
  const chapterOutlineHit = dialog.locator('.search-result').filter({ hasText: '脚印伏笔' }).first()
  await expect(chapterOutlineHit).toContainText('章节大纲')
  await chapterOutlineHit.click()
  await expect(dialog).toBeHidden()
  await expect(window.getByRole('tab', { name: '作品大纲', exact: true })).toHaveAttribute('aria-selected', 'true')
  await expect
    .poll(() =>
      window.locator('textarea[aria-label="章节大纲"]').evaluate((element) => ({
        value: (element as HTMLTextAreaElement).value,
        start: (element as HTMLTextAreaElement).selectionStart,
        end: (element as HTMLTextAreaElement).selectionEnd,
      })),
    )
    .toEqual({ value: '雪落埋下脚印伏笔', start: 4, end: 8 })

  await window.locator('.workspace-view-bar').getByRole('button', { name: '搜索', exact: true }).click()
  await searchAllChapters(dialog)
  await searchInput.fill('秘密主线')
  const workOutlineHit = dialog.locator('.search-result').filter({ hasText: '作品大纲' }).first()
  await expect(workOutlineHit).toBeVisible()
  await workOutlineHit.click()
  await expect(dialog).toBeHidden()
  await expect
    .poll(() =>
      window
        .locator('textarea[aria-label="作品大纲"]')
        .evaluate((element) => (element as HTMLTextAreaElement).selectionStart),
    )
    .toBe(5)

  // Long Latin query goes through FTS; body hit jumps to the saved chapter and selects the text.
  await window.locator('.workspace-view-bar').getByRole('button', { name: '搜索', exact: true }).click()
  await searchAllChapters(dialog)
  await searchInput.fill('ABC')
  const bodyHit = dialog.locator('.search-result').filter({ hasText: '正文' }).first()
  await expect(bodyHit).toBeVisible()
  await bodyHit.click()
  await expect(dialog).toBeHidden()
  await expect(window.getByRole('tab', { name: '写作', exact: true })).toHaveAttribute('aria-selected', 'true')
  await expect.poll(() => window.evaluate(() => document.getSelection()?.toString() ?? '')).toBe('abc')

  // The saved outlines survive navigating back to the library and reopening the work.
  await window.getByRole('button', { name: '作品列表' }).click()
  await expect(window.getByRole('button', { name: '打开作品：检索之书' })).toBeVisible()
  await window.getByRole('button', { name: '打开作品：检索之书' }).click()
  await window.getByRole('tab', { name: '作品大纲', exact: true }).click()
  await window.getByRole('button', { name: /^章节大纲/ }).click()
  await expect(window.getByRole('textbox', { name: '章节大纲' })).toHaveValue('雪落埋下脚印伏笔')
  await window.getByRole('button', { name: /^作品大纲/ }).click()
  await expect(window.getByRole('textbox', { name: '作品大纲' })).toHaveValue('雪落之夜的秘密主线')
})

test('chapter cards show outlines and status filters, allow same-volume drag sort, and open chapter outlines', async ({
  window,
}) => {
  await createWork(window, '卡片之书')
  await window.getByRole('textbox', { name: '章节标题' }).fill('第一章 雪落')
  await waitForSaved(window)
  for (const title of ['第二章 归人', '第三章 长夜']) {
    await window.getByRole('button', { name: '新建章节：第一卷' }).click()
    const inlineInput = window.locator('.sidebar .inline-edit-input')
    await expect(inlineInput).toBeVisible()
    await inlineInput.fill(title)
    await inlineInput.press('Enter')
    await expect(window.getByRole('button', { name: title, exact: true })).toBeVisible()
  }
  await expect(window.locator('.workspace-topbar .save-status')).toHaveAttribute('data-save-status', 'saved')

  await window.getByRole('tab', { name: '章节卡片', exact: true }).click()
  await expect(window.getByRole('heading', { name: '章节卡片' })).toBeVisible()
  const titles = window.locator('.chapter-card-title')
  await expect.poll(() => titles.allTextContents()).toEqual(['第一章 雪落', '第二章 归人', '第三章 长夜'])

  await window.getByLabel('章节状态：第二章 归人').selectOption('needs_revision')
  await expect(window.getByLabel('章节状态：第二章 归人')).toHaveValue('needs_revision')
  const statusFilter = window.locator('.cards-filter-bar .segmented-button').filter({ hasText: '待修' })
  await statusFilter.click()
  await expect.poll(() => titles.allTextContents()).toEqual(['第二章 归人'])
  await expect(window.locator('.chapter-card .card-drag-handle').first()).toHaveAttribute('draggable', 'false')
  await window.locator('.cards-filter-bar .segmented-button').filter({ hasText: '全部' }).click()
  await expect.poll(() => titles.allTextContents()).toEqual(['第一章 雪落', '第二章 归人', '第三章 长夜'])

  // Edit the chapter outline from a card, then return to see the summary on the card.
  const firstCard = window.locator('.chapter-card').filter({ hasText: '第一章 雪落' })
  await firstCard.getByRole('button', { name: '编辑章节大纲' }).click()
  await expect(window.getByRole('tab', { name: '作品大纲', exact: true })).toHaveAttribute('aria-selected', 'true')
  await expect(window.locator('.outline-chapter-select select option:checked')).toHaveText('第一章 雪落')
  await window.getByRole('textbox', { name: '章节大纲' }).fill('雪落留下线索')
  await window.getByRole('tab', { name: '章节卡片', exact: true }).click()
  await expect(firstCard.locator('.chapter-card-outline')).toHaveText('雪落留下线索')

  const source = window
    .locator('.chapter-card')
    .filter({ hasText: '第三章 长夜' })
    .locator('.card-drag-handle')
  const target = window.locator('.chapter-card').filter({ hasText: '第一章 雪落' })
  await source.dragTo(target)
  await expect.poll(() => titles.allTextContents()).toEqual(['第三章 长夜', '第一章 雪落', '第二章 归人'])
  await expect(window.locator('.cards-action-error')).toHaveCount(0)
})

test('creates a linked plot thread, opens the chapter clue popover, guards unsaved edits and deletes after confirmation', async ({
  window,
}) => {
  await createWork(window, '线索之书')
  await window.getByRole('textbox', { name: '章节标题' }).fill('第一章 雪落')
  await waitForSaved(window)
  await window.getByRole('tab', { name: '情节线与伏笔', exact: true }).click()
  await expect(window.getByRole('heading', { name: '情节线与伏笔' })).toBeVisible()

  await window.getByRole('button', { name: '新建条目' }).click()
  await window.getByLabel('条目名称').fill('失落王冠')
  await window.getByLabel('条目状态').selectOption('in_progress')
  await window.getByRole('button', { name: '关联章节' }).click()
  const picker = window.getByRole('dialog', { name: '选择关联章节' })
  await picker.getByRole('checkbox', { name: '第一章 雪落' }).check()
  await picker.getByRole('button', { name: '完成' }).click()
  await window.getByRole('button', { name: '保存条目' }).click()
  await expect(window.locator('.threads-list-name')).toHaveText('失落王冠')
  await expect(window.locator('.threads-list-item .threads-status-badge')).toHaveText('进行中')
  await expect(window.locator('.threads-list-meta')).toContainText('1 个关联章节')

  await window.getByRole('tab', { name: '写作', exact: true }).click()
  await window.getByRole('button', { name: '线索 1', exact: true }).click()
  const clues = window.getByRole('dialog', { name: '本章情节线与伏笔' })
  await expect(clues).toBeVisible()
  await expect(clues).toContainText('失落王冠')
  await clues.locator('.clues-popover-item').click()
  await expect(clues).toBeHidden()
  await expect(window.getByRole('tab', { name: '情节线与伏笔', exact: true })).toHaveAttribute('aria-selected', 'true')
  await expect(window.getByLabel('条目名称')).toHaveValue('失落王冠')

  // The type filter resets an incompatible status filter and controls the list count.
  await window.getByRole('button', { name: '伏笔', exact: true }).click()
  await expect(window.locator('.threads-count')).toHaveText('共 0 条')
  await window.getByRole('button', { name: '全部', exact: true }).click()
  await expect(window.locator('.threads-count')).toHaveText('共 1 条')

  await window.getByLabel('条目名称').fill('失落王冠的真相')
  await window.getByLabel('条目状态').selectOption('resolved')
  await window.getByRole('tab', { name: '写作', exact: true }).click()
  const guard = window.getByRole('alertdialog')
  await expect(guard).toContainText('放弃未保存的修改')
  await guard.getByRole('button', { name: '取消' }).click()
  await expect(window.getByRole('tab', { name: '情节线与伏笔', exact: true })).toHaveAttribute('aria-selected', 'true')
  await expect(window.getByLabel('条目名称')).toHaveValue('失落王冠的真相')
  await expect(window.getByRole('button', { name: '保存条目' })).toBeEnabled()
  await window.getByRole('button', { name: '保存条目' }).click()
  await expect(window.locator('.threads-list-name')).toHaveText('失落王冠的真相')
  await expect(window.locator('.threads-list-item .threads-status-badge')).toHaveText('已收束')

  await window.getByRole('button', { name: '删除条目' }).click()
  const deleteDialog = window.getByRole('alertdialog')
  await expect(deleteDialog).toContainText('失落王冠的真相')
  await expect(deleteDialog).toContainText('章节正文与大纲不受影响')
  await deleteDialog.getByRole('button', { name: '删除条目', exact: true }).click()
  await expect(deleteDialog).toBeHidden()
  await expect(window.locator('.threads-list-name')).toHaveCount(0)
})
