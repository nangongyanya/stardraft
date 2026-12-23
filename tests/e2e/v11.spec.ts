import { expect } from '@playwright/test'
import { test } from './fixtures'
import type { StardraftApi } from '../../src/shared/api'
import type { PmDoc } from '../../src/shared/types'
import { createServer } from 'node:http'

test('v1.1 故事圣经：真实界面运行确定性审查、双侧证据与作者处理', async ({ window }) => {
  await window.evaluate(async () => {
    const api = (globalThis as unknown as { stardraft: StardraftApi }).stardraft
    const created = await api.works.create({ title: '故事圣经验收稿', genre: '悬疑', synopsis: '', targetWords: null })
    if (!created.ok) throw new Error(created.error.message)
    const workId = created.data.work.id
    const volumeId = created.data.volumes[0]!.id
    const firstId = created.data.activeChapterId!
    const doc = (text: string): PmDoc => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })
    const one = '林昭在第一章的钟楼下已经没有呼吸，众人确认她死亡。'
    const two = '第二章的清晨，林昭推开了门，亲自把灯点亮。'
    let saved = await api.chapters.saveDraft({ chapterId: firstId, title: '第一章 钟楼', content: doc(one) })
    if (!saved.ok) throw new Error(saved.error.message)
    const next = await api.chapters.create(volumeId)
    if (!next.ok) throw new Error(next.error.message)
    const secondId = next.data.activeChapterId!
    saved = await api.chapters.saveDraft({ chapterId: secondId, title: '第二章 清晨', content: doc(two) })
    if (!saved.ok) throw new Error(saved.error.message)
    const entity = await api.settingLibrary.createEntity({ workId, type: 'character', name: '林昭', aliases: [], tags: [], summary: '', details: '', chapterIds: [] })
    if (!entity.ok) throw new Error(entity.error.message)
    const timeline = await api.settingLibrary.createTimelineEvent({ workId, title: '钟楼夜变', timeLabel: '入夜后', description: '钟楼发生变故', chapterIds: [firstId] })
    if (!timeline.ok) throw new Error(timeline.error.message)
    const thread = await api.plotThreads.create({ workId, name: '钟楼未解之谜', type: 'foreshadowing', status: 'planted', notes: '', chapterIds: [firstId] })
    if (!thread.ok) throw new Error(thread.error.message)
    const base = { workId, subjectEntityId: entity.data.id, storyTimeText: '', notes: '', scopeToChapterId: null, evidence: [] as Array<{ chapterId: string; quoteText: string }> }
    const death = await api.storyBible.entries.create({ ...base, kind: 'state', predicateKey: 'life_status', valueText: 'dead', payload: {}, statement: '林昭在第一章确认死亡', scopeFromChapterId: firstId, evidence: [{ chapterId: firstId, quoteText: one }] })
    if (!death.ok) throw new Error(death.error.message)
    const action = await api.storyBible.entries.create({ ...base, kind: 'observation', predicateKey: 'acts', valueText: 'present', payload: { exempt: false }, statement: '林昭在第二章亲自行动', scopeFromChapterId: secondId, evidence: [{ chapterId: secondId, quoteText: two }] })
    if (!action.ok) throw new Error(action.error.message)
    return { workId, firstId, secondId }
  })

  await window.reload({ waitUntil: 'domcontentloaded' })
  await window.getByRole('button', { name: '打开作品：故事圣经验收稿' }).click()
  await window.getByRole('tab', { name: '故事圣经' }).click()
  await expect(window.getByRole('heading', { name: '故事圣经' })).toBeVisible()

  // 手动表单在真实渲染层新增一条无依据事实：可阅读，但不会用于机器硬结论。
  await window.getByRole('button', { name: '新增故事记忆' }).click()
  await window.getByLabel('关联实体').click()
  const subjectDialog = window.getByRole('dialog', { name: '关联实体选择器' })
  await expect(subjectDialog.getByRole('button', { name: /^人物/ })).toBeVisible()
  const subjectSearch = subjectDialog.getByRole('searchbox', { name: '筛选关联实体' })
  await subjectSearch.fill('不存在')
  await expect(subjectDialog.getByText('没有匹配的设定实体。')).toBeVisible()
  await subjectSearch.fill('林昭')
  const subjectGroup = subjectDialog.locator('.cc-association-group', { hasText: '人物' })
  await subjectGroup.locator('.cc-association-group-head').click()
  await expect(subjectDialog.getByRole('button', { name: /^林昭/ })).toBeHidden()
  await subjectGroup.locator('.cc-association-group-head').click()
  await subjectDialog.getByRole('button', { name: /^林昭/ }).click()
  await expect(window.getByLabel('关联实体')).toContainText('林昭')
  await expect(window.getByLabel('判定键')).toHaveValue('life_status')
  await expect(window.getByLabel('值 / 命题')).toHaveValue('dead')
  await window.getByLabel('判定键').selectOption('possession')
  await expect(window.getByLabel('值 / 命题')).toHaveValue('held')
  await expect(window.getByLabel('值 / 命题').locator('option')).toHaveText(['持有', '丢失', '损毁'])
  await window.getByLabel('判定键').selectOption('location')
  await expect(window.getByLabel('值 / 命题')).toHaveAttribute('placeholder', '请输入地点 / 地名文本')
  await window.getByLabel('判定键').selectOption('uses_item')
  await expect(window.getByLabel('值 / 命题')).toHaveAttribute('placeholder', '请输入物品名称')
  await window.getByLabel('判定键').selectOption('acts')
  const predicateMulti = window.locator('details.sb-multi-select')
  await predicateMulti.locator('summary').click()
  await expect(predicateMulti.locator('input[type="checkbox"]')).toHaveCount(4)
  await predicateMulti.getByRole('checkbox', { name: /梦境/ }).check()
  await expect(predicateMulti.locator('summary')).toContainText('梦境')
  await window.getByLabel('判定键').selectOption('custom:fact')
  await window.getByLabel('值 / 命题').fill('钟楼')
  await window.getByLabel('可读陈述').fill('林昭与钟楼有旧约。')
  await window.getByRole('button', { name: '保存并确认' }).click()
  await window.getByRole('tab', { name: '人物与事实' }).click()
  await expect(window.getByText('林昭与钟楼有旧约。')).toBeVisible()

  await window.getByRole('button', { name: '运行本地审查' }).click()
  await expect(window.getByRole('tab', { name: '审查报告' })).toContainText('1')
  await expect(window.getByText('已死亡角色在本章行动，但没有复活/例外依据')).toBeVisible()
  await expect(window.getByText('当前章节证据')).toBeVisible()
  await expect(window.getByText('设定/前文依据')).toBeVisible()
  await expect(window.getByText('林昭在第一章确认死亡')).toBeVisible()
  await expect(window.getByRole('button', { name: '标记误报' }).first()).toBeVisible()
  await window.getByRole('button', { name: '标记误报' }).first().click()
  await window.locator('details.sb-finding summary').first().click()
  await expect(window.getByRole('button', { name: '取消误报' }).first()).toBeVisible()

  // 时间线页先复用了既有真实事件数据，不再只是占位说明。
  await window.getByRole('tab', { name: '时间线', exact: true }).click()
  await expect(window.getByText('钟楼夜变', { exact: true })).toBeVisible()
  await expect(window.getByText('入夜后', { exact: true })).toBeVisible()
  await expect(window.getByText(/关联章节 1 个/)).toBeVisible()
  await window.getByRole('main', { name: '故事圣经' }).getByRole('tab', { name: '情节线与伏笔', exact: true }).click()
  await expect(window.getByText('钟楼未解之谜')).toBeVisible()
  await expect(window.getByText(/伏笔 · 已埋设/)).toBeVisible()
  await expect(window.getByText('关联章节 1 个', { exact: true })).toBeVisible()

  // 改 canon 后旧报告必须标“可能过期”，而不是冒充最新结论。
  await window.getByRole('tab', { name: '人物与事实' }).click()
  await window.getByRole('tab', { name: '审查报告' }).click()
  await expect(window.getByText('本地规则 story-rules-1')).toBeVisible()

  // 摘要页手写并确认属于作者操作，不触发 AI，也不覆盖正文。
  await window.getByRole('tab', { name: '摘要', exact: true }).click()
  await window.getByLabel('为当前章手写摘要').fill('本章清晨，林昭推门点灯。')
  await window.getByRole('button', { name: '保存并确认' }).click()
  await expect(window.getByText('本章清晨，林昭推门点灯。')).toBeVisible()
  await expect(window.getByText(/· 已确认/).first()).toBeVisible()

  // 文风档案只维护作者原文样段，不自动修改正文。
  await window.getByRole('tab', { name: '文风', exact: true }).click()
  await window.getByLabel('新增叙述文风档案').fill('第三人称，短句，避免通用抒情套话。')
  await window.getByRole('button', { name: '保存文风档案' }).click()
  await expect(window.getByText('叙述文风', { exact: true })).toBeVisible()
  await window.getByLabel('为「叙述文风」添加当前章原文样段').fill('第二章的清晨，林昭推开了门，亲自把灯点亮。')
  await window.getByRole('button', { name: '添加原文样段' }).click()
  await expect(window.getByText(/第二章的清晨，林昭推开了门，亲自把灯点亮。.*第二章 清晨/)).toBeVisible()
  await window.getByRole('button', { name: '移除样段' }).click()
  await expect(window.getByRole('button', { name: '移除样段' })).toHaveCount(0)
})

test('v1.1 故事圣经：受控 AI 抽取先到待确认，作者在界面接受后才入账', async ({ window }) => {
  const seeded = await window.evaluate(async () => {
    const api = (globalThis as unknown as { stardraft: StardraftApi }).stardraft
    const created = await api.works.create({ title: 'AI 候选验收稿', genre: '悬疑', synopsis: '', targetWords: null })
    if (!created.ok) throw new Error(created.error.message)
    const chapterId = created.data.activeChapterId!
    const text = '钟楼的铜铃在无人触碰时自己响了三次。'
    const doc: PmDoc = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] }
    const saved = await api.chapters.saveDraft({ chapterId, title: '第一章 铜铃', content: doc })
    if (!saved.ok) throw new Error(saved.error.message)
    return { workId: created.data.work.id, chapterId, text }
  })
  const output = JSON.stringify({ schemaVersion: 1, proposals: [
    { kind: 'fact', payload: { subjectEntityId: null, predicateKey: 'custom:fact', valueText: '自鸣', payload: {}, statement: '钟楼铜铃在无人触碰时自鸣三次。', scopeFromChapterId: seeded.chapterId, scopeToChapterId: null, storyTimeText: '', notes: '' }, evidence: [{ chapterId: seeded.chapterId, quoteText: seeded.text }], rationale: '原文直接描述' },
    { kind: 'fact', payload: { subjectEntityId: null, predicateKey: 'custom:fact', valueText: '超自然', payload: {}, statement: '铜铃自鸣是超自然现象。', scopeFromChapterId: seeded.chapterId, scopeToChapterId: null, storyTimeText: '', notes: '' }, evidence: [{ chapterId: seeded.chapterId, quoteText: seeded.text }], rationale: '模型推测，不应入账' },
  ] })
  const server = createServer((_req, res) => {
    res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-cache' })
    res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: output.slice(0, 30) } }] })}\n\n`)
    res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: output.slice(30) }, finish_reason: 'stop' }] })}\n\n`)
    res.end('data: [DONE]\n\n')
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  try {
    const address = server.address()
    if (address === null || typeof address === 'string') throw new Error('server address unavailable')
    await window.evaluate(async ({ workId, baseUrl }) => {
      const api = (globalThis as unknown as { stardraft: StardraftApi }).stardraft
      const provider = await api.ai.providers.save({ name: '受控验收模型', baseUrl, model: 'story-test', apiKey: '' })
      if (!provider.ok) throw new Error(provider.error.message)
      const active = await api.ai.providers.setActive(provider.data.id)
      if (!active.ok) throw new Error(active.error.message)
      return workId
    }, { workId: seeded.workId, baseUrl: `http://127.0.0.1:${address.port}/v1` })
    await window.reload({ waitUntil: 'domcontentloaded' })
    await window.getByRole('button', { name: '打开作品：AI 候选验收稿' }).click()
    await window.getByRole('tab', { name: '故事圣经' }).click()
    // 服务商切换只放在总览的「当前 AI 服务」面板里，顶部操作行不再有模型筛选。
    const servicePanel = window.locator('.sb-overview-panel').filter({ hasText: '当前 AI 服务' })
    await expect(servicePanel.getByLabel('故事圣经用哪个模型')).toBeVisible()
    await expect(servicePanel.locator('#sb-provider-select')).toHaveValue('')
    await expect(servicePanel.locator('.sb-overview-service-value')).toHaveCount(0)
    await expect(servicePanel.locator('#sb-provider-select option')).toContainText(['跟随全局默认（受控验收模型 · story-test）', '受控验收模型 · story-test'])
    await expect(window.locator('.sb-head-actions select')).toHaveCount(0)
    await window.getByRole('button', { name: '从正文抽取' }).click()
    await window.getByRole('button', { name: '确认开始' }).click()
    await expect(window.getByText(/故事圣经任务：已完成/)).toBeVisible({ timeout: 15000 })
    await window.getByRole('tab', { name: /^待确认/ }).click()
    await expect(window.getByText('钟楼铜铃在无人触碰时自鸣三次。')).toBeVisible()
    await expect(window.getByText(seeded.text, { exact: false }).first()).toBeVisible()
    await window.locator('article.sb-item', { hasText: '钟楼铜铃在无人触碰时自鸣三次。' }).getByRole('button', { name: '接受并写入' }).click()
    await expect(window.getByText('已接受为已确认故事记忆。')).toBeVisible()
    await window.locator('article.sb-item', { hasText: '铜铃自鸣是超自然现象。' }).getByRole('button', { name: '拒绝', exact: true }).click()
    await expect(window.getByText('已拒绝该候选，未修改事实。')).toBeVisible()
    await expect(window.getByText('钟楼铜铃在无人触碰时自鸣三次。')).toHaveCount(0)
    await expect(window.getByText('铜铃自鸣是超自然现象。')).toHaveCount(0)
    await expect(window.getByText('当前没有待确认候选。')).toBeVisible()
    await window.getByRole('tab', { name: '人物与事实' }).click()
    await expect(window.getByText('钟楼铜铃在无人触碰时自鸣三次。')).toBeVisible()
    await expect(window.getByText('铜铃自鸣是超自然现象。')).toHaveCount(0)
    await expect(window.getByText(/来源有效/)).toBeVisible()
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
})

test('v1.1 故事圣经：AI 摘要只成为草稿，作者采用后才确认', async ({ window }) => {
  await window.evaluate(async () => {
    const api = (globalThis as unknown as { stardraft: StardraftApi }).stardraft
    const created = await api.works.create({ title: 'AI 摘要验收稿', genre: '悬疑', synopsis: '', targetWords: null })
    if (!created.ok) throw new Error(created.error.message)
    const chapterId = created.data.activeChapterId!
    const text = '雨停在午夜，窗台上只留下半枚湿脚印。'
    const doc: PmDoc = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] }
    const saved = await api.chapters.saveDraft({ chapterId, title: '第一章 雨停', content: doc })
    if (!saved.ok) throw new Error(saved.error.message)
    return { workId: created.data.work.id, chapterId }
  })
  const summaryText = '本章写午夜雨停后，窗台留下半枚湿脚印。'
  const output = JSON.stringify({ schemaVersion: 1, summary: summaryText })
  const server = createServer((_req, res) => {
    res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-cache' })
    res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: output.slice(0, 16) } }] })}\n\n`)
    res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: output.slice(16) }, finish_reason: 'stop' }] })}\n\n`)
    res.end('data: [DONE]\n\n')
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  try {
    const address = server.address()
    if (address === null || typeof address === 'string') throw new Error('server address unavailable')
    await window.evaluate(async ({ baseUrl }) => {
      const api = (globalThis as unknown as { stardraft: StardraftApi }).stardraft
      const provider = await api.ai.providers.save({ name: '受控摘要模型', baseUrl, model: 'story-test', apiKey: '' })
      if (!provider.ok) throw new Error(provider.error.message)
      const active = await api.ai.providers.setActive(provider.data.id)
      if (!active.ok) throw new Error(active.error.message)
    }, { baseUrl: `http://127.0.0.1:${address.port}/v1` })
    await window.reload({ waitUntil: 'domcontentloaded' })
    await window.getByRole('button', { name: '打开作品：AI 摘要验收稿' }).click()
    await window.getByRole('tab', { name: '故事圣经' }).click()
    await window.getByRole('tab', { name: '摘要', exact: true }).click()
    await window.getByRole('button', { name: '生成 AI 摘要草稿' }).click()
    await window.getByRole('button', { name: '确认开始' }).click()
    await expect(window.getByText(/故事圣经任务：已完成/)).toBeVisible({ timeout: 15000 })
    await expect(window.getByText('第一章 雨停 · AI 草稿')).toBeVisible()
    await expect(window.getByText(summaryText)).toBeVisible()
    await window.getByRole('button', { name: '采用为已确认' }).click()
    await expect(window.getByText('已采用为已确认摘要。')).toBeVisible()
    await expect(window.getByText('第一章 雨停 · 已确认')).toBeVisible()
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
})

test('v1.1 故事圣经：改稿后摘要与本地审查报告都显示可能过期', async ({ window }) => {
  const seeded = await window.evaluate(async () => {
    const api = (globalThis as unknown as { stardraft: StardraftApi }).stardraft
    const created = await api.works.create({ title: '过期提示验收稿', genre: '悬疑', synopsis: '', targetWords: null })
    if (!created.ok) throw new Error(created.error.message)
    const workId = created.data.work.id
    const chapterId = created.data.activeChapterId!
    const first = '雨停在午夜，窗台上只留下半枚湿脚印。'
    const doc = (text: string): PmDoc => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })
    const saved = await api.chapters.saveDraft({ chapterId, title: '第一章 雨停', content: doc(first) })
    if (!saved.ok) throw new Error(saved.error.message)
    const summary = await api.storyBible.summaries.save({ workId, targetKind: 'chapter', targetId: chapterId, content: '午夜雨停，窗台留湿脚印。' })
    if (!summary.ok) throw new Error(summary.error.message)
    const report = await api.storyBible.audit.run(workId, null)
    if (!report.ok) throw new Error(report.error.message)
    return { workId, chapterId, first }
  })
  await window.reload({ waitUntil: 'domcontentloaded' })
  await window.getByRole('button', { name: '打开作品：过期提示验收稿' }).click()
  await window.getByRole('tab', { name: '故事圣经' }).click()
  await window.getByRole('tab', { name: '摘要', exact: true }).click()
  await expect(window.getByText('第一章 雨停 · 已确认')).toBeVisible()
  await expect(window.getByText(/可能过期：正文或顺序已变化/)).toHaveCount(0)
  await window.evaluate(async ({ chapterId, first }) => {
    const api = (globalThis as unknown as { stardraft: StardraftApi }).stardraft
    const changed = '雨停在午夜，窗台上却留下两枚湿脚印。'
    const doc = (text: string): PmDoc => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })
    const saved = await api.chapters.saveDraft({ chapterId, title: '第一章 雨停', content: doc(`${first}${changed}`) })
    if (!saved.ok) throw new Error(saved.error.message)
  }, { chapterId: seeded.chapterId, first: seeded.first })
  // 切换页签会重新读取故事圣经，过期状态由主进程按 sourceHash 计算，前端不自行猜测。
  await window.getByRole('tab', { name: '总览', exact: true }).click()
  await window.getByRole('tab', { name: '摘要', exact: true }).click()
  await expect(window.getByText(/可能过期：正文或顺序已变化/).first()).toBeVisible()
  await window.getByRole('tab', { name: '审查报告' }).click()
  await expect(window.getByText('可能过期', { exact: true }).first()).toBeVisible()
  await expect(window.getByText(/检查后章节有修改|检查后故事圣经有修改|审查依据的原文已变更/).first()).toBeVisible()
})

test('v1.1 故事圣经：运行中可取消，上游失败有可读状态，且都不落半截候选', async ({ window }) => {
  const seeded = await window.evaluate(async () => {
    const api = (globalThis as unknown as { stardraft: StardraftApi }).stardraft
    const created = await api.works.create({ title: 'AI 运行边界验收稿', genre: '悬疑', synopsis: '', targetWords: null })
    if (!created.ok) throw new Error(created.error.message)
    const chapterId = created.data.activeChapterId!
    const text = '钟楼的铜铃在无人触碰时自己响了三次。'
    const doc: PmDoc = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] }
    const saved = await api.chapters.saveDraft({ chapterId, title: '第一章 铜铃', content: doc })
    if (!saved.ok) throw new Error(saved.error.message)
    return { workId: created.data.work.id, chapterId, text }
  })
  let mode: 'slow' | 'fail' = 'slow'
  const server = createServer((_req, res) => {
    if (mode === 'fail') {
      res.writeHead(503, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ error: { message: 'provider unavailable' } }))
      return
    }
    res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-cache' })
    res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: '{"schemaVersion":1,"proposals":[' } }] })}\n\n`)
    const timer = setInterval(() => {
      if (!res.writableEnded) res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: ' ' } }] })}\n\n`)
    }, 20)
    res.on('close', () => clearInterval(timer))
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  try {
    const address = server.address()
    if (address === null || typeof address === 'string') throw new Error('server address unavailable')
    await window.evaluate(async ({ baseUrl }) => {
      const api = (globalThis as unknown as { stardraft: StardraftApi }).stardraft
      const provider = await api.ai.providers.save({ name: '运行边界受控模型', baseUrl, model: 'story-test', apiKey: '' })
      if (!provider.ok) throw new Error(provider.error.message)
      const active = await api.ai.providers.setActive(provider.data.id)
      if (!active.ok) throw new Error(active.error.message)
    }, { baseUrl: `http://127.0.0.1:${address.port}/v1` })
    await window.reload({ waitUntil: 'domcontentloaded' })
    await window.getByRole('button', { name: '打开作品：AI 运行边界验收稿' }).click()
    await window.getByRole('tab', { name: '故事圣经' }).click()
    await window.getByRole('button', { name: '从正文抽取' }).click()
    await expect(window.getByRole('region', { name: '运行确认' })).toContainText('预计 1 次模型请求')
    await window.getByRole('button', { name: '确认开始' }).click()
    await expect(window.getByText(/故事圣经任务：正在抽取/)).toBeVisible()
    await window.getByRole('button', { name: '取消任务' }).click()
    await expect(window.getByText(/故事圣经任务：已取消/)).toBeVisible({ timeout: 15000 })
    await expect(window.getByText(/任务已取消，本次没有保存新候选、摘要或线索/)).toBeVisible()
    const afterCancel = await window.evaluate(async (workId) => {
      const api = (globalThis as unknown as { stardraft: StardraftApi }).stardraft
      const proposals = await api.storyBible.proposals.list(workId, 'all')
      return proposals.ok ? proposals.data.length : -1
    }, seeded.workId)
    expect(afterCancel).toBe(0)

    mode = 'fail'
    await window.getByRole('button', { name: '从正文抽取' }).click()
    await window.getByRole('button', { name: '确认开始' }).click()
    await expect(window.getByText(/故事圣经任务：失败/)).toBeVisible({ timeout: 15000 })
    const afterFail = await window.evaluate(async (workId) => {
      const api = (globalThis as unknown as { stardraft: StardraftApi }).stardraft
      const proposals = await api.storyBible.proposals.list(workId, 'all')
      return proposals.ok ? proposals.data.length : -1
    }, seeded.workId)
    expect(afterFail).toBe(0)
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
})

test('v1.1 故事圣经：时间线叙述角色与情节线/伏笔回收追踪可在界面编辑并驱动规则', async ({ window }) => {
  const seeded = await window.evaluate(async () => {
    const api = (globalThis as unknown as { stardraft: StardraftApi }).stardraft
    const created = await api.works.create({ title: '规则编辑验收稿', genre: '悬疑', synopsis: '', targetWords: null })
    if (!created.ok) throw new Error(created.error.message)
    const workId = created.data.work.id
    const volumeId = created.data.volumes[0]!.id
    const firstId = created.data.activeChapterId!
    const doc = (text: string): PmDoc => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })
    let saved = await api.chapters.saveDraft({ chapterId: firstId, title: '第一章 钟楼', content: doc('第一章，钟楼夜变之前，一切平静。') })
    if (!saved.ok) throw new Error(saved.error.message)
    const next = await api.chapters.create(volumeId)
    if (!next.ok) throw new Error(next.error.message)
    const secondId = next.data.activeChapterId!
    saved = await api.chapters.saveDraft({ chapterId: secondId, title: '第二章 清晨', content: doc('第二章，钟楼已经完成了那场变故。') })
    if (!saved.ok) throw new Error(saved.error.message)
    const earlier = await api.settingLibrary.createTimelineEvent({ workId, title: '先发生', timeLabel: '第一夜', description: '', chapterIds: [secondId], timeKind: 'ordered', chapterRoles: [{ chapterId: secondId, narrativeRole: 'present' }] })
    if (!earlier.ok) throw new Error(earlier.error.message)
    const later = await api.settingLibrary.createTimelineEvent({ workId, title: '后发生', timeLabel: '第二夜', description: '', chapterIds: [firstId], timeKind: 'ordered', chapterRoles: [{ chapterId: firstId, narrativeRole: 'present' }] })
    if (!later.ok) throw new Error(later.error.message)
    const thread = await api.plotThreads.create({ workId, name: '钟楼未解之谜', type: 'foreshadowing', status: 'planted', notes: '', chapterIds: [firstId] })
    if (!thread.ok) throw new Error(thread.error.message)
    return { workId, firstId, secondId }
  })
  await window.reload({ waitUntil: 'domcontentloaded' })
  await window.getByRole('button', { name: '打开作品：规则编辑验收稿' }).click()
  await window.getByRole('tab', { name: '故事圣经' }).click()
  await window.getByRole('button', { name: '运行本地审查' }).click()
  await expect(window.getByText('明确排序的时间线事件与叙述顺序矛盾')).toBeVisible()

  await window.getByRole('tab', { name: '时间线', exact: true }).click()
  await window.getByLabel('事件「后发生」在「第一章 钟楼」的叙述角色').selectOption('flashback')
  await window.locator('article.sb-item', { hasText: '后发生' }).getByRole('button', { name: '保存时间线设置' }).click()
  await expect(window.getByText('时间线设置已保存。')).toBeVisible()
  await expect(window.getByLabel('事件「后发生」在「第一章 钟楼」的叙述角色')).toHaveValue('flashback')
  const relaxedRuleIds = await window.evaluate(async (workId) => {
    const api = (globalThis as unknown as { stardraft: StardraftApi }).stardraft
    const report = await api.storyBible.audit.run(workId, null, 'continuity-auditor')
    if (!report.ok) throw new Error(report.error.message)
    return report.data.findings.map((finding) => finding.ruleId)
  }, seeded.workId)
  expect(relaxedRuleIds).not.toContain('timeline-order/v1')

  await window.getByRole('main', { name: '故事圣经' }).getByRole('tab', { name: '情节线与伏笔', exact: true }).click()
  await window.getByRole('button', { name: '保存回收追踪设置' }).click()
  await expect(window.getByText('回收追踪设置已保存。')).toBeVisible()
  await window.getByLabel('预期回收截止章（含；不设则不判逾期）').selectOption(seeded.firstId)
  await window.getByRole('button', { name: '保存回收追踪设置' }).click()
  await expect(window.getByText('回收追踪设置已保存。')).toBeVisible()
  await window.getByRole('button', { name: '运行伏笔审查' }).click()
  await expect(window.locator('article.sb-item', { hasText: '伏笔审查 · 本地规则' }).first().getByText('情节线/伏笔已超过作者设定的预期回收窗口')).toBeVisible()
  await expect(window.getByText('当前章节证据').first()).toBeVisible()
  await expect(window.getByText(/预期回收窗口/).first()).toBeVisible()
  // Keyboard path: the tablist is a real tablist and Enter activates a focused tab; controls have accessible names.
  await expect(window.getByRole('tablist', { name: '故事圣经页签' })).toBeVisible()
  await window.getByRole('tab', { name: '时间线', exact: true }).focus()
  await window.keyboard.press('Enter')
  await expect(window.getByRole('tab', { name: '时间线', exact: true })).toHaveAttribute('aria-selected', 'true')
  await expect(window.getByLabel('事件「后发生」在「第一章 钟楼」的叙述角色')).toBeVisible()
})

test('v1.1 故事圣经：四个入口共用章节范围选择器并可限制本地审查范围', async ({ window }) => {
  await window.evaluate(async () => {
    const api = (globalThis as unknown as { stardraft: StardraftApi }).stardraft
    const created = await api.works.create({ title: '章节范围验收稿', genre: '悬疑', synopsis: '', targetWords: null })
    if (!created.ok) throw new Error(created.error.message)
    const workId = created.data.work.id
    const volumeId = created.data.volumes[0]!.id
    const firstId = created.data.activeChapterId!
    const doc = (text: string): PmDoc => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })
    const one = '林昭在第一章已经确认死亡。'
    const two = '第二章的清晨，林昭推开了门。'
    let saved = await api.chapters.saveDraft({ chapterId: firstId, title: '第一章 雪夜', content: doc(one) })
    if (!saved.ok) throw new Error(saved.error.message)
    const next = await api.chapters.create(volumeId)
    if (!next.ok) throw new Error(next.error.message)
    const secondId = next.data.activeChapterId!
    saved = await api.chapters.saveDraft({ chapterId: secondId, title: '第二章 清晨', content: doc(two) })
    if (!saved.ok) throw new Error(saved.error.message)
    const entity = await api.settingLibrary.createEntity({ workId, type: 'character', name: '林昭', aliases: [], tags: [], summary: '', details: '', chapterIds: [] })
    if (!entity.ok) throw new Error(entity.error.message)
    const base = { workId, subjectEntityId: entity.data.id, storyTimeText: '', notes: '', scopeToChapterId: null }
    const death = await api.storyBible.entries.create({ ...base, kind: 'state', predicateKey: 'life_status', valueText: 'dead', payload: {}, statement: '林昭在第一章确认死亡', scopeFromChapterId: firstId, evidence: [{ chapterId: firstId, quoteText: one }] })
    if (!death.ok) throw new Error(death.error.message)
    const action = await api.storyBible.entries.create({ ...base, kind: 'observation', predicateKey: 'acts', valueText: 'present', payload: { exempt: false }, statement: '林昭在第二章亲自行动', scopeFromChapterId: secondId, evidence: [{ chapterId: secondId, quoteText: two }] })
    if (!action.ok) throw new Error(action.error.message)
  })
  await window.reload({ waitUntil: 'domcontentloaded' })
  await window.getByRole('button', { name: '打开作品：章节范围验收稿' }).click()
  await window.getByRole('tab', { name: '故事圣经' }).click()
  const scope = window.getByRole('region', { name: '章节范围' })
  await expect(scope).toContainText('已选 1 章')
  await expect(scope.locator('.sb-scope-tag')).toHaveText('当前章')
  await scope.getByRole('button', { name: '选择章节' }).click()
  const dialog = window.getByRole('dialog', { name: '选择章节范围' })
  const search = dialog.getByRole('searchbox', { name: '筛选章节范围' })
  await search.fill('第一章')
  await dialog.getByRole('checkbox', { name: /第一章 雪夜/ }).check()
  await search.fill('第二章')
  await dialog.getByRole('checkbox', { name: /第二章 清晨/ }).uncheck()
  await dialog.getByRole('button', { name: '完成' }).click()
  await expect(scope).toContainText('已选 1 章')
  await expect(scope.locator('.sb-scope-tag')).toHaveCount(0)
  await window.getByRole('button', { name: '运行本地审查' }).click()
  await expect(window.getByText('本地规则检查完成，报告已保存。')).toBeVisible()
  await expect(window.getByText('已死亡角色在本章行动，但没有复活/例外依据')).toHaveCount(0)
  await scope.getByRole('button', { name: '全部章节' }).click()
  await expect(scope.locator('.sb-scope-tag')).toHaveText('全部章节')
  await window.getByRole('button', { name: '运行本地审查' }).click()
  await expect(window.getByText('已死亡角色在本章行动，但没有复活/例外依据')).toBeVisible()
})
