import { createServer, type Server } from 'node:http'
import { expect } from '@playwright/test'
import { test } from './fixtures'
import type { StardraftApi } from '../../src/shared/api'
import type { PmDoc } from '../../src/shared/types'

let server: Server
let port = 0
const TEXT_1 = '雨夜里，林晚推开了钟楼的门。\n\n她看见桌上留着一盏灯。'

test.beforeAll(async () => {
  let index = 0
  const outputs = [
    JSON.stringify({ schemaVersion: 1, proposals: [
      { field: 'threads', value: ['钟楼之灯|回收'], rationale: '按名称与意图给出回收建议' },
      { field: 'scenes', value: [{ title: '开场场景', goal: '测试场景目标', obstacle: '测试阻力', turn: '测试转折', result: '测试结果', targetWords: 600, entityIds: ['林晚'], threads: ['钟楼之灯|推进'] }], rationale: '按名称给出场景建议' },
    ] }),
    JSON.stringify({ schemaVersion: 1, text: TEXT_1 }),
    JSON.stringify({ schemaVersion: 1, findings: [{ category: 'voice', title: '口吻略生硬', explanation: '句子偏硬', suggestion: '稍微放柔', quote: '林晚推开了钟楼的门' }] }),
    JSON.stringify({ schemaVersion: 1, findings: [] }),
    JSON.stringify({ schemaVersion: 1, replacement: '林晚轻轻推开了钟楼的门' }),
    JSON.stringify({ schemaVersion: 1, summary: '林晚在雨夜进入钟楼，发现桌上的灯并听见脚步声。' }),
    JSON.stringify({ schemaVersion: 1, proposals: [{ kind: 'entry', operation: 'create', payload: { entryKind: 'fact', subjectEntityId: null, predicateKey: 'custom:door', valueText: '打开', statement: '林晚在雨夜推开了钟楼的门。', payload: {}, scopeFromChapterId: null, scopeToChapterId: null, storyTimeText: '', notes: '' }, rationale: '本章发生了推门', quotes: ['林晚轻轻推开了钟楼的门'] }], carry: [{ kind: 'hook', text: '楼梯上的脚步声来自谁？', sourceRefs: ['钟楼的灯'] }] }),
  ]
  server = createServer((_req, res) => {
    const output = outputs[index++] ?? JSON.stringify({ schemaVersion: 1, error: 'unexpected request' })
    res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-cache' })
    res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: output.slice(0, 15) } }] })}\n\n`)
    res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: output.slice(15) }, finish_reason: 'stop' }] })}\n\n`)
    res.write(`data: ${JSON.stringify({ choices: [], usage: { prompt_tokens: 120, completion_tokens: 30, total_tokens: 150 } })}\n\n`)
    res.end('data: [DONE]\n\n')
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  if (address === null || typeof address === 'string') throw new Error('no fake server port')
  port = address.port
})
test.afterAll(async () => { await new Promise<void>((resolve) => server.close(() => resolve())) })

test('v1.2 章节共创：蓝图锁定 → 上下文确认 → 整章直出候选 → 审校/定向修订 → 定稿 → 记忆提案', async ({ window }) => {
  const seeded = await window.evaluate(async (baseUrl) => {
    const api = (globalThis as unknown as { stardraft: StardraftApi }).stardraft
    const created = await api.works.create({ title: '章节共创验收稿', genre: '悬疑', synopsis: '', targetWords: null })
    if (!created.ok) throw new Error(created.error.message)
    const workId = created.data.work.id
    const chapterId = created.data.activeChapterId!
    const doc: PmDoc = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: '原来的第一章正文，尚待共创。' }] }] }
    const saved = await api.chapters.saveDraft({ chapterId, title: '第一章 钟楼', content: doc })
    if (!saved.ok) throw new Error(saved.error.message)
    await api.storyBible.entries.create({ workId, kind: 'fact', subjectEntityId: null, predicateKey: 'custom:habit', valueText: '雨夜巡查', payload: {}, statement: '林晚习惯在雨夜巡查钟楼。', scopeFromChapterId: chapterId, scopeToChapterId: null, storyTimeText: '', notes: '', evidence: [{ chapterId, quoteText: '原来的第一章正文' }] })
    const otherWork = await api.works.create({ title: '另一部作品', genre: '悬疑', synopsis: '', targetWords: null })
    if (!otherWork.ok) throw new Error(otherWork.error.message)
    const savedProvider = await api.ai.providers.save({ name: '章节共创本地测试', baseUrl, model: 'fake-creation', apiKey: 'sk-e2e' })
    if (!savedProvider.ok) throw new Error(savedProvider.error.message)
    const active = await api.ai.providers.setActive(savedProvider.data.id)
    if (!active.ok) throw new Error(active.error.message)
    const entity = await api.settingLibrary.createEntity({ workId, type: 'character', name: '林晚', aliases: [], tags: [], summary: '主角', details: '', chapterIds: [] })
    if (!entity.ok) throw new Error(entity.error.message)
    const thread = await api.plotThreads.create({ workId, name: '钟楼之灯', type: 'foreshadowing', status: 'planted', notes: '', chapterIds: [] })
    if (!thread.ok) throw new Error(thread.error.message)
    return { workId, chapterId, entityId: entity.data.id, threadId: thread.data.id }
  }, `http://127.0.0.1:${port}/v1`)
  await window.reload({ waitUntil: 'domcontentloaded' })
  await window.getByRole('button', { name: '打开作品：章节共创验收稿' }).click()
  await window.getByRole('tab', { name: '章节共创' }).click()
  await expect(window.getByRole('heading', { name: '章节共创' })).toBeVisible()
  // 头部模型下拉沿用故事圣经写法：跟随全局默认要带出全局服务商与模型；未产生用量时不显示多余徽标。
  const ccProviderSelect = window.locator('#cc-provider-select')
  await expect(ccProviderSelect).toHaveValue('')
  await expect(ccProviderSelect.locator('option').first()).toHaveText('跟随全局默认（章节共创本地测试 · fake-creation）')
  await expect(window.locator('.sb-head-actions .sb-badge')).toHaveCount(0)

  // 1) 手工规划、保存并锁定
  await window.getByLabel('弧线目标').fill('未保存的草稿')
  await window.getByRole('tab', { name: '写作', exact: true }).click()
  const leaveGuard = window.getByRole('alertdialog', { name: '放弃未保存的修改？' })
  await expect(leaveGuard).toBeVisible()
  await leaveGuard.getByRole('button', { name: '取消' }).click()
  await expect(window.getByRole('heading', { name: '章节共创' })).toBeVisible()
  await expect(window.getByLabel('弧线目标')).toHaveValue('未保存的草稿')
  await window.getByLabel('弧线目标').fill('查明钟楼之灯')
  const arcCard = window.locator('.sb-card').filter({ hasText: '卷 / 弧线规划' })
  await arcCard.getByRole('button', { name: /选择情节线与伏笔（已选 0）/ }).click()
  const arcThreadDialog = window.getByRole('dialog', { name: '需推进 / 回收的情节线与伏笔选择器' })
  await expect(arcThreadDialog.getByRole('button', { name: /^伏笔/ })).toBeVisible()
  const arcForeshadowingGroup = arcThreadDialog.locator('.cc-association-group', { hasText: '伏笔' })
  await arcForeshadowingGroup.locator('.cc-association-group-head').click()
  await expect(arcThreadDialog.getByRole('checkbox', { name: /钟楼之灯/ })).toBeHidden()
  await arcForeshadowingGroup.locator('.cc-association-group-head').click()
  await expect(arcThreadDialog.getByRole('checkbox', { name: /钟楼之灯/ })).toBeVisible()
  const arcThreadSearch = arcThreadDialog.getByRole('searchbox', { name: /筛选需推进/ })
  await arcThreadSearch.fill('不存在')
  await expect(arcThreadDialog.getByText('没有匹配的情节线或伏笔。')).toBeVisible()
  await arcThreadSearch.fill('')
  await arcThreadDialog.getByRole('checkbox', { name: /钟楼之灯/ }).check()
  await arcThreadDialog.getByRole('button', { name: '完成' }).click()
  await expect(arcCard.getByText('钟楼之灯', { exact: true })).toBeVisible()
  await window.getByRole('button', { name: '保存弧线规划' }).click()
  await expect(window.getByRole('button', { name: '锁定规划' })).toBeVisible()
  await window.getByRole('button', { name: '锁定规划' }).click()
  await expect(window.getByRole('button', { name: '解锁' }).first()).toBeVisible()
  await window.getByLabel('章节目标').fill('林晚进入钟楼')
  await window.getByRole('button', { name: '添加场景' }).last().click()
  await window.getByLabel('场景标题').first().fill('推门')
  await window.getByLabel('场景目标').first().fill('进入钟楼')
  const firstScene = window.locator('.cc-scene').first()
  await firstScene.getByRole('button', { name: /选择情节线与伏笔（已选 0）/ }).click()
  const sceneThreadDialog = window.getByRole('dialog', { name: '需推进 / 回收的情节线与伏笔选择器' })
  await sceneThreadDialog.getByRole('checkbox', { name: /钟楼之灯/ }).check()
  await sceneThreadDialog.getByRole('combobox', { name: '钟楼之灯 的处理方式', exact: true }).selectOption('resolve')
  await sceneThreadDialog.getByRole('button', { name: '完成' }).click()
  await expect(firstScene.locator('.cc-association-row select').first()).toHaveValue('resolve')
  await firstScene.getByRole('button', { name: /选择设定实体（已选 0）/ }).click()
  const entityDialog = window.getByRole('dialog', { name: '涉及设定实体选择器' })
  await expect(entityDialog).toContainText('人物')
  await expect(entityDialog).not.toContainText('character')
  await expect(entityDialog.getByRole('button', { name: /^人物/ })).toBeVisible()
  const characterGroup = entityDialog.locator('.cc-association-group', { hasText: '人物' })
  await characterGroup.locator('.cc-association-group-head').click()
  await expect(entityDialog.getByRole('checkbox', { name: /林晚/ })).toBeHidden()
  await characterGroup.locator('.cc-association-group-head').click()
  await expect(entityDialog.getByRole('checkbox', { name: /林晚/ })).toBeVisible()
  const entitySearch = entityDialog.getByRole('searchbox', { name: '筛选涉及设定实体' })
  await entitySearch.fill('不存在')
  await expect(entityDialog.getByText('没有匹配的设定实体。')).toBeVisible()
  await entitySearch.fill('人物')
  await expect(entityDialog.getByRole('checkbox', { name: /林晚/ })).toBeVisible()
  await entitySearch.fill('')
  await entityDialog.getByRole('checkbox', { name: /林晚/ }).check()
  await entityDialog.getByRole('button', { name: '完成' }).click()
  await expect(firstScene.getByRole('button', { name: '移除设定实体：林晚' })).toBeVisible()
  await window.getByRole('button', { name: '添加场景' }).last().click()
  await window.getByLabel('场景标题').nth(1).fill('灯下')
  await window.getByLabel('场景目标').nth(1).fill('查看灯')
  await window.getByRole('button', { name: '保存蓝图草稿' }).click()
  await expect(window.getByRole('button', { name: '锁定蓝图' })).toBeVisible()
  // 章节蓝图底部操作行是单行靠左成组：保存蓝图草稿 → 锁定蓝图 → 添加场景 → AI 建议蓝图 依次水平排列。
  const chapterActionRow = window.locator('.cc-action-row').filter({ hasText: '保存蓝图草稿' })
  const chapterActionRowBox = await chapterActionRow.boundingBox()
  const saveChapterBox = await window.getByRole('button', { name: '保存蓝图草稿' }).boundingBox()
  const lockBlueprintBox = await window.getByRole('button', { name: '锁定蓝图' }).boundingBox()
  const addSceneBox = await window.getByRole('button', { name: '添加场景' }).last().boundingBox()
  const aiBlueprintBox = await window.getByRole('button', { name: 'AI 建议蓝图', exact: true }).boundingBox()
  if (chapterActionRowBox === null || saveChapterBox === null || lockBlueprintBox === null || addSceneBox === null || aiBlueprintBox === null) throw new Error('blueprint action geometry unavailable')
  const rowCenterY = chapterActionRowBox.y + chapterActionRowBox.height / 2
  for (const actionBox of [saveChapterBox, lockBlueprintBox, addSceneBox, aiBlueprintBox]) {
    expect(Math.abs(actionBox.y + actionBox.height / 2 - rowCenterY)).toBeLessThanOrEqual(2)
  }
  expect(saveChapterBox.x).toBeLessThan(lockBlueprintBox.x)
  expect(lockBlueprintBox.x).toBeLessThan(addSceneBox.x)
  expect(addSceneBox.x).toBeLessThan(aiBlueprintBox.x)
  expect(Math.abs(saveChapterBox.x - chapterActionRowBox.x)).toBeLessThanOrEqual(2)
  // 蓝图表单内的操作行靠左成组（不是两端拉开），相邻按钮间距保持在常规间隙内。
  expect(addSceneBox.x - (lockBlueprintBox.x + lockBlueprintBox.width)).toBeLessThanOrEqual(20)

  // AI 建议蓝图从卡片底部发起后，应回到顶部展示运行状态；模型用名称/管道形式给出的 threads 也要归一化为真实 ID。
  await window.getByRole('button', { name: 'AI 建议蓝图', exact: true }).click()
  const planRunDialog = window.getByRole('dialog', { name: '确认本次 AI 运行' })
  await planRunDialog.getByRole('button', { name: '确认开始' }).click()
  await expect(window.getByText('AI 任务完成，请查看本次生成的候选或提案。')).toBeVisible({ timeout: 15000 })
  await expect.poll(async () => window.locator('.story-bible-page').evaluate((element) => element.scrollTop)).toBe(0)
  const planProposalCard = window.locator('.sb-card').filter({ hasText: 'AI 规划候选' })
  await expect(planProposalCard).toContainText('本章蓝图 · 需推进 / 回收的情节线与伏笔')
  await expect(planProposalCard).toContainText('钟楼之灯（回收）')
  await expect(planProposalCard).toContainText('本章蓝图 · 场景计划')
  await expect(planProposalCard).toContainText('场景 1：开场场景')
  await expect(planProposalCard).toContainText('涉及设定实体：林晚')
  await expect(planProposalCard).toContainText('钟楼之灯（推进）')
  await expect(planProposalCard).not.toContainText('threadId')
  await expect(planProposalCard).not.toContainText('entityIds')
  await expect(planProposalCard).not.toContainText('timeLabel')
  await window.getByRole('button', { name: '锁定蓝图' }).click()
  await expect(window.getByText('已锁定').first()).toBeVisible()

  // 2) 上下文确认：默认整章一次直出，直接产出章节候选 V1
  await window.getByRole('tab', { name: /上下文/ }).click()
  await expect(window.getByText(/已确认 \/ 锁定的故事记忆|已确认 \/ 锁定/).first()).toBeVisible()
  await expect(window.getByLabel('生成方式')).toHaveValue('chapter')
  await window.getByRole('button', { name: '确认本次生成' }).click()
  const runDialog = window.getByRole('dialog', { name: '确认本次 AI 运行' })
  await expect(runDialog).toBeVisible()
  await expect(runDialog).toContainText('预计请求数：1 个')
  await runDialog.getByRole('button', { name: '确认开始' }).click()
  await expect(window.getByText('AI 任务完成，请查看本次生成的候选或提案。')).toBeVisible({ timeout: 15000 })
  await window.getByRole('tab', { name: /候选稿/ }).click()
  await expect(window.getByRole('heading', { name: '章节候选', exact: true })).toBeVisible()
  await expect(window.getByText('章节候选 V1').first()).toBeVisible()
  const chapterCard = window.locator('.cc-candidate').filter({ hasText: '章节候选 V1' })
  await chapterCard.getByRole('button', { name: '送去审校' }).click()

  // 3) 审校 → 定向修订（新候选版本）
  await expect(window.getByRole('heading', { name: '候选稿审校' })).toBeVisible()
  await window.getByRole('button', { name: '运行审校' }).click()
  const reviewDialog = window.getByRole('dialog', { name: '确认本次 AI 运行' })
  await expect(reviewDialog).toContainText('预计请求数：2 个')
  await reviewDialog.getByRole('button', { name: '确认开始' }).click()
  await expect(window.getByText('AI 任务完成，请查看本次生成的候选或提案。')).toBeVisible({ timeout: 15000 })
  await expect(window.getByText('口吻略生硬')).toBeVisible()
  await expect(window.getByText('口吻校验 · 待处理')).toBeVisible()
  await expect(window.getByText(/hard\/risk/)).toHaveCount(0)
  await window.getByRole('button', { name: '用此引句作为选区' }).click()
  await expect(window.getByLabel('选区起点（包含）')).toBeFocused()
  await expect(window.getByText(/已将「口吻略生硬」的引句设为选区/)).toBeVisible()
  await window.getByRole('button', { name: '确认并生成修订候选' }).click()
  const revisionDialog = window.getByRole('dialog', { name: '确认本次 AI 运行' })
  await expect(revisionDialog).toContainText('预计请求数：1 个')
  await revisionDialog.getByRole('button', { name: '确认开始' }).click()
  await expect(window.getByText(/已生成修订候选 V2，并切换为当前审校对象/)).toBeVisible({ timeout: 15000 })
  await expect(window.getByLabel('审校对象').locator('option:checked')).toContainText('章节候选 V2')
  await expect(window.getByLabel('审校对象').locator('option:checked')).toContainText('定向修订')
  await expect(window.getByRole('tab', { name: /定稿与承接/ })).toBeVisible()

  // 4) 定稿：差异预览、确认、快照与正文更新
  await window.getByRole('tab', { name: /定稿与承接/ }).click()
  await expect(window.getByRole('heading', { name: '作者定稿' })).toBeVisible()
  const finalSelect = window.getByLabel('定稿来源（章节候选）')
  await expect(finalSelect.locator('option')).toHaveCount(3, { timeout: 5000 })
  await expect(finalSelect).toContainText('章节候选 V2')
  const v2Value = await finalSelect.locator('option').filter({ hasText: '章节候选 V2' }).getAttribute('value')
  expect(v2Value).not.toBeNull()
  await finalSelect.selectOption(v2Value!)
  await window.getByRole('button', { name: '预览定稿差异' }).click()
  await expect(window.getByText('定稿后候选')).toBeVisible()
  const linksPreview = window.getByLabel('定稿自动关联预览')
  await expect(linksPreview).toContainText('设定实体：林晚')
  await expect(linksPreview).toContainText('情节线与伏笔：钟楼之灯')
  await window.getByRole('button', { name: '定稿并写入正文' }).click()
  const finalDialog = window.getByRole('alertdialog', { name: '确认定稿并写入正文' })
  await expect(finalDialog).toBeVisible()
  await finalDialog.getByRole('button', { name: '确认定稿' }).click()
  await expect(window.getByText(/已定稿：《第一章 钟楼》正文已更新/)).toBeVisible({ timeout: 10000 })
  const savedText = await window.evaluate(async () => {
    const api = (globalThis as unknown as { stardraft: StardraftApi }).stardraft
    const bootstrap = await api.bootstrap()
    if (!bootstrap.ok) throw new Error(bootstrap.error.message)
    const work = bootstrap.data.works.find((item) => item.title === '章节共创验收稿')
    if (work === undefined) throw new Error('work not found')
    const workspace = await api.workspace.get(work.id)
    if (!workspace.ok) throw new Error(workspace.error.message)
    const chapterId = workspace.data.activeChapterId!
    const content = await api.chapters.get(chapterId)
    if (!content.ok) throw new Error(content.error.message)
    return (content.data.content.content ?? []).map((paragraph) => (paragraph.content ?? []).map((node) => node.text ?? '').join('')).join('\n')
  })
  expect(savedText).toContain('林晚轻轻推开了钟楼的门')
  await expect(window.getByText(/已定稿：《第一章 钟楼》正文已更新/)).toContainText('已关联 1 个设定实体、1 条情节线与伏笔')
  const linked = await window.evaluate(async (ids) => {
    const api = (globalThis as unknown as { stardraft: StardraftApi }).stardraft
    const entity = await api.settingLibrary.getEntity(ids.entityId)
    const thread = await api.plotThreads.get(ids.threadId)
    if (!entity.ok) throw new Error(entity.error.message)
    if (!thread.ok) throw new Error(thread.error.message)
    return { entityChapterIds: entity.data.chapterIds, threadChapterIds: thread.data.chapterIds }
  }, { entityId: seeded.entityId, threadId: seeded.threadId })
  expect(linked.entityChapterIds).toContain(seeded.chapterId)
  expect(linked.threadChapterIds).toContain(seeded.chapterId)

  // 5) 定稿后才生成记忆提案；接受前是 pending，接受后写入故事圣经
  await window.getByRole('button', { name: '生成记忆提案' }).click()
  const memoryDialog = window.getByRole('dialog', { name: '确认本次 AI 运行' })
  await expect(memoryDialog).toContainText('预计请求数：2 个')
  await memoryDialog.getByRole('button', { name: '确认开始' }).click()
  await expect(window.getByText('AI 任务完成，请查看本次生成的候选或提案。')).toBeVisible({ timeout: 15000 })
  await expect(window.getByText(/定稿后的记忆提案 · 2 项待确认/)).toBeVisible({ timeout: 10000 })
  await expect(window.getByText('摘要 · 新增')).toBeVisible()
  await expect(window.getByText('故事记忆 · 新增')).toBeVisible()
  await window.locator('details', { hasText: '查看提案内容' }).first().locator('summary').click()
  await expect(window.getByText(/摘要内容|记忆类型/).first()).toBeVisible()
  await window.getByRole('checkbox', { name: '选择记忆提案：摘要 · 新增' }).check()
  await window.getByRole('button', { name: '接受所选' }).click()
  await expect(window.getByText(/已接受 1 项/)).toBeVisible()
  await expect(window.getByText(/已写入故事圣经，下方状态已更新/)).toBeVisible()
  await expect(window.getByText('下一章承接')).toBeVisible()
  await expect(window.getByText('结尾钩子', { exact: true })).toBeVisible()
  await expect(window.getByLabel('承接内容').first()).toBeVisible()
  await expect(window.getByText('楼梯上的脚步声来自谁？')).toBeVisible()
  await window.getByRole('button', { name: '保存承接包' }).click()
  await expect(window.getByText(/承接包已保存。共 1 项承接内容，修改已生效。/)).toBeVisible()

  // 章节卡片和写作目录的分卷可收起/展开。
  await window.getByRole('tab', { name: '章节卡片', exact: true }).click()
  await expect(window.getByRole('heading', { name: '章节卡片' })).toBeVisible()
  await window.getByRole('button', { name: /隐藏卷：/ }).click()
  await expect(window.locator('.chapter-card')).toHaveCount(0)
  await window.getByRole('button', { name: /展开卷：/ }).click()
  await expect(window.locator('.chapter-card')).toHaveCount(1)

  // 定稿后切回写作视图，工作区必须重新读取新正文，而不是继续显示旧的编辑器缓存。
  await window.getByRole('tab', { name: '写作', exact: true }).click()
  await expect(window.locator('.ProseMirror')).toContainText('林晚轻轻推开了钟楼的门', { timeout: 10000 })
  await window.getByRole('button', { name: /隐藏卷：/ }).click()
  await expect(window.locator('.outline-chapter-row')).toHaveCount(0)
  await window.getByRole('button', { name: /展开卷：/ }).click()
  await expect(window.locator('.outline-chapter-row')).toHaveCount(1)

  // 顶部作品名可以直接切换作品，无需返回作品列表。
  const workSwitcher = window.getByRole('button', { name: /切换作品：/ })
  await expect(workSwitcher).toContainText('章节共创验收稿')
  await workSwitcher.click()
  await window.getByRole('menuitem', { name: '另一部作品', exact: true }).click()
  await expect(window.getByRole('button', { name: '切换作品：另一部作品', exact: true })).toBeVisible()
  await window.getByRole('button', { name: '切换作品：另一部作品', exact: true }).click()
  await window.getByRole('menuitem', { name: '章节共创验收稿', exact: true }).click()
  await expect(window.getByRole('button', { name: '切换作品：章节共创验收稿', exact: true })).toBeVisible()
})

test('v1.2 章节共创：长页面底部操作报错会自动滚动到可见位置', async ({ window }) => {
  await window.evaluate(async () => {
    const api = (globalThis as unknown as { stardraft: StardraftApi }).stardraft
    const created = await api.works.create({ title: '共创报错定位验收稿', genre: '悬疑', synopsis: '', targetWords: null })
    if (!created.ok) throw new Error(created.error.message)
  })
  await window.reload({ waitUntil: 'domcontentloaded' })
  await window.getByRole('button', { name: '打开作品：共创报错定位验收稿' }).click()
  await window.getByRole('tab', { name: '章节共创' }).click()
  await window.getByLabel('预计字数').fill('abc')
  await window.getByRole('button', { name: '保存蓝图草稿' }).click()
  const alert = window.getByRole('alert').filter({ hasText: '预计字数必须是 0 或正整数，或留空。' })
  await expect(alert).toBeVisible()
  await expect.poll(async () => alert.evaluate((element) => {
    const rect = element.getBoundingClientRect()
    return rect.top >= 0 && rect.bottom <= globalThis.innerHeight
  })).toBe(true)
  await window.reload({ waitUntil: 'domcontentloaded' })
})
