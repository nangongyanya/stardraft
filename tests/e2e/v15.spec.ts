/// <reference lib="dom" />
import { expect, type Page } from '@playwright/test'
import { callTestHook, test } from './fixtures'

async function createWork(window: Page, title: string): Promise<void> {
  await expect(window.getByRole('heading', { name: '我的作品' })).toBeVisible()
  await window.getByRole('button', { name: '新建作品' }).click()
  const dialog = window.getByRole('dialog', { name: '新建作品' })
  await dialog.getByLabel('书名').fill(title)
  await dialog.getByRole('button', { name: '创建作品' }).click()
  await expect(window.getByRole('button', { name: '作品列表' })).toBeVisible()
  await expect(window.locator('.workspace-topbar .save-status')).toHaveAttribute(
    'data-save-status',
    'saved',
  )
}

async function createCharacter(window: Page, name: string): Promise<void> {
  await window.locator('.settings-toolbar').getByRole('button', { name: '新建实体' }).click()
  await window.getByRole('radio', { name: '人物' }).click()
  await window.getByRole('textbox', { name: '名称', exact: true }).fill(name)
  await window.getByRole('textbox', { name: '摘要', exact: true }).fill(`${name}的摘要`)
  await window.getByRole('button', { name: '保存实体', exact: true }).click()
  await expect(window.locator('.threads-list-name').filter({ hasText: name })).toBeVisible()
}

async function createRelationship(
  window: Page,
  a: string,
  b: string,
  name: string,
): Promise<void> {
  await window.locator('.settings-toolbar').getByRole('button', { name: '新建关系' }).click()
  await window.getByRole('button', { name: '人物 A', exact: true }).click()
  await window.getByRole('dialog', { name: '选择人物' }).getByRole('button', { name: a }).click()
  await window.getByRole('button', { name: '人物 B', exact: true }).click()
  await window.getByRole('dialog', { name: '选择人物' }).getByRole('button', { name: b }).click()
  await window.getByRole('textbox', { name: '关系名称', exact: true }).fill(name)
  await window.getByRole('button', { name: '保存关系', exact: true }).click()
  await expect(
    window.locator('.settings-relationship-item').filter({ hasText: name }),
  ).toHaveCount(1)
}

async function openGraph(window: Page): Promise<void> {
  await window.getByRole('tab', { name: '设定', exact: true }).click()
  await window.getByRole('tab', { name: '关系图谱', exact: true }).click()
  await expect(window.getByRole('region', { name: '关系图谱' })).toBeVisible()
}

async function seedGraph(window: Page): Promise<void> {
  await createWork(window, '图谱之书')
  await window.getByRole('tab', { name: '设定', exact: true }).click()
  await createCharacter(window, '林昭')
  await createCharacter(window, '沈砚')
  await createCharacter(window, '顾青')
  await window.getByRole('tab', { name: '角色关系', exact: true }).click()
  await createRelationship(window, '林昭', '沈砚', '师徒')
  await createRelationship(window, '林昭', '顾青', '宿敌')
}

test('v1.5 关系图谱：节点、孤立态、统计与详情跳转', async ({ window }) => {
  await seedGraph(window)
  await openGraph(window)

  await expect(window.locator('.setting-graph-stats')).toContainText('共 3 个人物与生物 · 2 条关系')
  await expect(window.locator('.setting-graph-stats')).toContainText('当前显示 3 个')
  await expect(window.locator('.setting-graph-node')).toHaveCount(3)
  await expect(window.locator('.setting-graph-edge')).toHaveCount(2)
  await expect(
    window.getByRole('button', { name: '人物：顾青，关系 1 条' }),
  ).not.toContainText('· 无关系')

  await window.getByRole('button', { name: '人物：林昭，关系 2 条' }).click()
  const detail = window.getByRole('complementary', { name: '人物详情' })
  await expect(detail.getByRole('heading', { name: '林昭' })).toBeVisible()
  await expect(detail).toContainText('关系 · 2 条')
  await expect(detail).toContainText('沈砚')
  await expect(detail).toContainText('关联 0 章')

  await detail.getByRole('button', { name: '在设定中编辑' }).click()
  await expect(window.getByRole('tab', { name: '设定实体', exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
  )
  await expect(window.getByRole('textbox', { name: '名称', exact: true })).toHaveValue('林昭')
})

test('v1.5 关系图谱：关系筛选让边消失、人物转孤立态，可清空恢复', async ({ window }) => {
  await seedGraph(window)
  await openGraph(window)

  await window.getByRole('button', { name: '关系：全部' }).click()
  await window.getByRole('menuitemcheckbox', { name: /师徒/ }).click()
  await window.keyboard.press('Escape')

  await expect(window.locator('.setting-graph-edge')).toHaveCount(1)
  await expect(window.getByRole('button', { name: '关系：已选 1 项' })).toBeVisible()
  await expect(window.locator('.setting-graph-node')).toHaveCount(3)
  await expect(window.getByRole('button', { name: '人物：顾青，关系 0 条' })).toContainText(
    '· 无关系',
  )
  await expect(window.getByRole('button', { name: '人物：林昭，关系 1 条' })).toBeVisible()

  await window.getByRole('button', { name: '关系：已选 1 项' }).click()
  await window.getByRole('menuitem', { name: '清空筛选' }).click()
  await window.keyboard.press('Escape')
  await expect(window.locator('.setting-graph-edge')).toHaveCount(2)
  await expect(window.getByRole('button', { name: '关系：全部' })).toBeVisible()
})

test('v1.5 关系图谱：聚焦 1 跳只留邻居并统计隐藏人数', async ({ window }) => {
  await seedGraph(window)
  await openGraph(window)

  await window.getByRole('button', { name: '人物：沈砚，关系 1 条' }).click()
  await window.getByRole('button', { name: '1 跳', exact: true }).click()

  await expect(window.locator('.setting-graph-node')).toHaveCount(2)
  await expect(window.getByRole('button', { name: '人物：顾青，关系 1 条' })).toHaveCount(0)
  await expect(window.locator('.setting-graph-stats')).toContainText('（已隐藏 1 个）')

  await window.getByRole('button', { name: '全部', exact: true }).click()
  await expect(window.locator('.setting-graph-node')).toHaveCount(3)
})

test('v1.5 大纲导图：解析层级、新增子节点回写文本', async ({ window }) => {
  await createWork(window, '导图之书')
  await window.getByRole('tab', { name: '作品大纲', exact: true }).click()
  const panel = window.locator('.outline-panel[aria-label="作品大纲"]')
  await panel.getByRole('textbox', { name: '作品大纲' }).fill('一、总纲\n- 主角\n- 反派')
  await expect(window.locator('.workspace-topbar .save-status')).toHaveAttribute(
    'data-save-status',
    'saved',
    { timeout: 10_000 },
  )

  await panel.getByRole('button', { name: '导图', exact: true }).click()
  const tree = panel.getByRole('tree', { name: '大纲导图' })
  await expect(tree.getByRole('treeitem')).toHaveCount(3)
  await expect(tree).toContainText('总纲')
  await expect(tree).toContainText('主角')

  await tree.getByRole('treeitem').filter({ hasText: '主角' }).click()
  await panel.getByRole('button', { name: '新增子节点' }).click()
  const editor = panel.getByRole('textbox', { name: '编辑这一行' })
  await editor.fill('支线：夜行')
  await editor.press('Enter')
  await expect(tree).toContainText('支线：夜行')

  await expect(window.locator('.workspace-topbar .save-status')).toHaveAttribute(
    'data-save-status',
    'saved',
    { timeout: 10_000 },
  )
  await panel.getByRole('button', { name: '文本', exact: true }).click()
  const value = await panel.getByRole('textbox', { name: '作品大纲' }).inputValue()
  expect(value).toContain('支线：夜行')
  expect(value.split('\n').length).toBe(4)
})

test('v1.5 大纲导图：别处改过时冲突条可见，重新加载不覆盖服务端文本', async ({
  app,
  window,
}) => {
  await createWork(window, '冲突之书')
  await window.getByRole('tab', { name: '作品大纲', exact: true }).click()
  const panel = window.locator('.outline-panel[aria-label="作品大纲"]')
  await panel.getByRole('textbox', { name: '作品大纲' }).fill('- 原稿')
  await expect(window.locator('.workspace-topbar .save-status')).toHaveAttribute(
    'data-save-status',
    'saved',
    { timeout: 10_000 },
  )

  const workId = await window.evaluate(async () => {
    const api = (
      globalThis as unknown as {
        stardraft: { works: { list: () => Promise<{ ok: boolean; data?: { id: string }[] }> } }
      }
    ).stardraft
    const result = await api.works.list()
    return result.ok ? (result.data?.[0]?.id ?? null) : null
  })
  expect(workId).not.toBeNull()

  await panel.getByRole('button', { name: '导图', exact: true }).click()
  await callTestHook(app, 'setOutlineText', {
    kind: 'work',
    id: workId as string,
    text: '- 别处改过',
  })

  const tree = panel.getByRole('tree', { name: '大纲导图' })
  await tree.getByRole('treeitem').first().click()
  await panel.getByRole('button', { name: '新增子节点' }).click()
  const editor = panel.getByRole('textbox', { name: '编辑这一行' })
  await editor.fill('导图新增')
  await editor.press('Enter')

  const conflictBar = panel.getByRole('alert')
  await expect(conflictBar).toContainText('这部大纲在别处刚被修改过，导图里的改动还没有写回。')
  await conflictBar.getByRole('button', { name: '重新加载' }).click()
  await expect(panel.getByRole('alert')).toHaveCount(0)
  await expect(tree).toContainText('别处改过')
  await expect(tree).not.toContainText('导图新增')
  await expect(tree).not.toContainText('原稿')
})
