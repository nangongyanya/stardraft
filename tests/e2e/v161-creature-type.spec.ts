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

async function createEntity(
  window: Page,
  type: '人物' | '生物' | '地点',
  name: string,
): Promise<void> {
  await window.locator('.settings-toolbar').getByRole('button', { name: '新建实体' }).click()
  await window.getByRole('radio', { name: type, exact: true }).click()
  await window.getByRole('textbox', { name: '名称', exact: true }).fill(name)
  await window.getByRole('button', { name: '保存实体', exact: true }).click()
  await expect(window.locator('.threads-list-name').filter({ hasText: name })).toBeVisible()
}

test('v1.6 生物分类：可以新建生物、编辑实体的分类，并让生物参与角色关系与图谱', async ({ window }) => {
  await createWork(window, '生物分类之书')
  await window.getByRole('tab', { name: '设定', exact: true }).click()
  await expect(window.getByRole('heading', { name: '设定', exact: true })).toBeVisible()

  // 新建「生物」实体：保存后详情页显示生物，并提示分类仍可修改。
  await createEntity(window, '生物', '黑牙')
  await expect(window.locator('.settings-type-option-active')).toHaveText('生物')
  await expect(window.locator('.settings-type-option').first()).toBeEnabled()

  // 编辑既有「人物」实体的分类：改成生物后保存生效。
  await createEntity(window, '人物', '燃')
  await window.locator('.threads-list-name').filter({ hasText: '燃' }).click()
  await window.getByRole('radio', { name: '生物', exact: true }).click()
  await window.getByRole('button', { name: '保存实体', exact: true }).click()
  await expect(window.locator('.settings-type-option-active')).toHaveText('生物')
  await expect(window.locator('.threads-list').filter({ hasText: '燃' })).toContainText('生物')

  // 生物可以作为角色关系的两端。
  await window.getByRole('tab', { name: '角色关系', exact: true }).click()
  await window.locator('.settings-toolbar').getByRole('button', { name: '新建关系' }).click()
  await window.getByRole('button', { name: '人物 A', exact: true }).click()
  const picker = window.getByRole('dialog', { name: '选择人物' })
  await expect(picker.getByRole('button', { name: '黑牙' })).toContainText('生物')
  await picker.getByRole('button', { name: '黑牙' }).click()
  await window.getByRole('button', { name: '人物 B', exact: true }).click()
  await window.getByRole('dialog', { name: '选择人物' }).getByRole('button', { name: '燃' }).click()
  await window.getByRole('textbox', { name: '关系名称', exact: true }).fill('共生')
  await window.getByRole('button', { name: '保存关系', exact: true }).click()
  await expect(window.locator('.settings-relationship-item')).toContainText('共生')

  // 图谱里两个生物都是节点，详情显示真实分类。
  await window.getByRole('tab', { name: '关系图谱', exact: true }).click()
  await expect(window.locator('.setting-graph-node')).toHaveCount(2)
  await expect(window.locator('.setting-graph-stats')).toContainText('共 2 个人物与生物')
  await window.getByRole('button', { name: '人物：黑牙，关系 1 条' }).click()
  await expect(window.locator('.setting-graph-detail-type')).toHaveText('生物')
})

test('v1.6 生物分类：已参与关系的实体改成非角色分类会被拒绝并给出提示', async ({ window }) => {
  await createWork(window, '分类冲突之书')
  await window.getByRole('tab', { name: '设定', exact: true }).click()
  await createEntity(window, '人物', '林昭')
  await createEntity(window, '生物', '黑牙')

  await window.getByRole('tab', { name: '角色关系', exact: true }).click()
  await window.locator('.settings-toolbar').getByRole('button', { name: '新建关系' }).click()
  await window.getByRole('button', { name: '人物 A', exact: true }).click()
  await window.getByRole('dialog', { name: '选择人物' }).getByRole('button', { name: '林昭' }).click()
  await window.getByRole('button', { name: '人物 B', exact: true }).click()
  await window.getByRole('dialog', { name: '选择人物' }).getByRole('button', { name: '黑牙' }).click()
  await window.getByRole('textbox', { name: '关系名称', exact: true }).fill('伙伴')
  await window.getByRole('button', { name: '保存关系', exact: true }).click()

  await window.getByRole('tab', { name: '设定实体', exact: true }).click()
  await window.locator('.threads-list-name').filter({ hasText: '黑牙' }).click()
  await window.getByRole('radio', { name: '地点', exact: true }).click()
  // 未保存前就给出预警，保存时后端同样拒绝。
  await expect(window.locator('.threads-form-field').first()).toContainText('已参与 1 条角色关系')
  await window.getByRole('button', { name: '保存实体', exact: true }).click()
  await expect(window.locator('.inline-error').filter({ hasText: '保存失败' })).toContainText('角色关系')
  // 保存被拒，库里的分类仍是生物；表单保留用户的选择，方便他先删关系再重试。
  await expect(
    window.locator('.settings-entity-item').filter({ hasText: '黑牙' }).locator('.settings-type-badge'),
  ).toHaveText('生物')
  await expect(window.locator('.settings-type-option-active')).toHaveText('地点')

  // 放弃未保存修改后回到生物（否则关窗会挂在「未保存」确认框上）。
  await window.getByRole('button', { name: '取消', exact: true }).click()
  await expect(window.locator('.settings-type-option-active')).toHaveText('生物')
})
