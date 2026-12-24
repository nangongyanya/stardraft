/// <reference lib="dom" />
import { join } from 'node:path'
import { expect, type Page } from '@playwright/test'
import { callTestHook, test, testFresh } from './fixtures'

const SAMPLE_TITLE = '引导示例 · 可随时删除'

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

async function openSettings(window: Page): Promise<ReturnType<Page['getByRole']>> {
  await window.getByRole('button', { name: '设置' }).click()
  return window.getByRole('dialog', { name: '设置' })
}

async function cssVar(window: Page, name: string): Promise<string> {
  return window.evaluate((key) => document.documentElement.style.getPropertyValue(key).trim(), name)
}

test('v1.6 外观：新建主题立即生效，删除后回落内置纸感', async ({ window }) => {
  const settings = await openSettings(window)
  await settings.getByRole('tab', { name: '外观' }).click()

  // 内置纸感是默认：文档上没有内联主题变量。
  expect(await cssVar(window, '--color-bg-canvas')).toBe('')

  await settings.getByRole('button', { name: '新建主题' }).click()
  await settings.getByLabel('主题名称').fill('夜航')
  await settings.getByRole('button', { name: '保存主题' }).click()

  const card = settings.locator('.theme-card').filter({ hasText: '夜航' })
  await expect(card).toHaveCount(1)
  await expect(card).toContainText('使用中')
  await expect.poll(() => cssVar(window, '--color-bg-canvas')).not.toBe('')

  // 切回内置：内联变量必须被清空，不能留下上一套主题的残值。
  await settings.locator('.theme-card').first().getByRole('button').first().click()
  await expect.poll(() => cssVar(window, '--color-bg-canvas')).toBe('')

  await settings.locator('.theme-card').filter({ hasText: '夜航' }).getByRole('button', { name: '删除' }).click()
  await expect(settings.locator('.theme-card').filter({ hasText: '夜航' })).toHaveCount(0)
})

test('v1.6 字体：可搜索本机字体、可手输字体名、可回系统默认', async ({ window }) => {
  const settings = await openSettings(window)
  await settings.getByRole('tab', { name: '外观' }).click()

  const picker = settings.locator('#setting-font-family')
  await expect(picker).toContainText('跟随系统默认')
  await picker.click()

  const listbox = settings.getByRole('listbox', { name: '正文字体' })
  await expect(listbox.getByRole('option').first()).toContainText('跟随系统默认')

  // 手输兜底：本机没有这个字体时也必须能落下去（不预置字体库）。
  await listbox.getByPlaceholder(/搜索字体名/).fill('思源宋体')
  const manual = listbox.getByRole('option', { name: /使用「思源宋体」/ })
  await expect(manual).toBeVisible()
  await manual.click()
  await expect(picker).toContainText('思源宋体')
  await expect
    .poll(() => window.evaluate(() => document.documentElement.style.getPropertyValue('--editor-font-family')))
    .toContain('思源宋体')

  await picker.click()
  await settings.getByRole('listbox', { name: '正文字体' }).getByRole('option', { name: /跟随系统默认/ }).click()
  await expect(picker).toContainText('跟随系统默认')
})

test('v1.6 写作节律：提醒开关与星期、悬浮条开关都能落库', async ({ window }) => {
  const settings = await openSettings(window)
  await settings.getByRole('tab', { name: '写作节律' }).click()

  const reminder = settings.getByRole('checkbox', { name: '开启每日提醒' })
  await expect(reminder).not.toBeChecked()
  await reminder.check()
  const chip = settings.getByRole('button', { name: '三', exact: true })
  await expect(chip).toBeEnabled()
  const before = (await chip.getAttribute('aria-pressed')) === 'true'
  await chip.click()
  await expect(chip).toHaveAttribute('aria-pressed', before ? 'false' : 'true')

  const hud = settings.getByRole('checkbox', { name: /在正文上方显示本次写作时长/ })
  await expect(hud).toBeChecked()
  await hud.uncheck()

  // 关掉设置再打开，读的是同一份库（走 IPC 落盘），值必须还在。
  await window.getByRole('button', { name: '关闭设置' }).click()

  const settingsAgain = await openSettings(window)
  await settingsAgain.getByRole('tab', { name: '写作节律' }).click()
  await expect(settingsAgain.getByRole('checkbox', { name: '开启每日提醒' })).toBeChecked()
  await expect(settingsAgain.getByRole('button', { name: '三', exact: true })).toHaveAttribute(
    'aria-pressed',
    before ? 'false' : 'true',
  )
  await expect(settingsAgain.getByRole('checkbox', { name: /在正文上方显示本次写作时长/ })).not.toBeChecked()
})

test('v1.6 写作悬浮条：计时与净增随输入走，关闭后不再出现', async ({ window }) => {
  await createWork(window, '悬浮条之书')

  const hud = window.locator('.writing-hud')
  await expect(hud).toBeVisible()
  await expect(hud).toContainText('本次')
  await expect(hud).toContainText('速率')
  // 不满 1 分钟不显示速率，避免一开始给个假数字。
  await expect(hud.locator('.writing-hud-value').nth(1)).toHaveText('—')

  const editor = window.locator('.stardraft-prosemirror')
  await editor.click()
  await window.keyboard.type('一二三四五')
  await expect(window.locator('.workspace-topbar .save-status')).toHaveAttribute(
    'data-save-status',
    'saved',
    { timeout: 10_000 },
  )
  await expect.poll(async () => (await hud.innerText()).includes('5 字'), { timeout: 10_000 }).toBe(true)

  // 收起状态要落库：设置里的「默认收起」跟着变。
  await hud.getByRole('button', { name: '收起写作悬浮条' }).click()
  await expect(hud).toHaveClass(/writing-hud-collapsed/)
  await expect(hud.getByRole('button', { name: '展开写作悬浮条' })).toBeVisible()

  const settings = await openSettings(window)
  await settings.getByRole('tab', { name: '写作节律' }).click()
  await expect(settings.getByRole('checkbox', { name: /默认收起/ })).toBeChecked()
  await window.getByRole('button', { name: '关闭设置' }).click()
})

test('v1.6 番茄钟：开始、暂停、继续、结束都在悬浮条里闭环', async ({ window }) => {
  await createWork(window, '番茄之书')
  const hud = window.locator('.writing-hud')
  await expect(hud).toContainText('未开始')

  await hud.getByRole('button', { name: '开始' }).click()
  await expect(hud).toContainText('专注')
  await expect(hud.locator('.writing-hud-pomodoro .writing-hud-value')).toHaveText(/^\d{2}:\d{2}$/)

  await hud.getByRole('button', { name: '暂停' }).click()
  await expect(hud).toContainText('专注已暂停')
  await hud.getByRole('button', { name: '继续' }).click()
  await expect(hud).toContainText('专注')
  await hud.getByRole('button', { name: '结束' }).click()
  await expect(hud).toContainText('未开始')
  await expect(hud.getByRole('button', { name: '开始' })).toBeVisible()
})

test('v1.6 创作中心：写作统计可在字数与写作时长两套口径间切换', async ({ window }) => {
  await createWork(window, '统计之书')
  const editor = window.locator('.stardraft-prosemirror')
  await editor.click()
  await window.keyboard.type('今天写了二十来个字，够不够统计。')
  await expect(window.locator('.workspace-topbar .save-status')).toHaveAttribute(
    'data-save-status',
    'saved',
    { timeout: 10_000 },
  )

  await window.getByRole('button', { name: '创作中心' }).click()
  const dialog = window.getByRole('dialog', { name: '创作中心' })
  await dialog.getByRole('tab', { name: '写作统计' }).click()

  const switcher = dialog.getByRole('tablist', { name: '统计口径' })
  await expect(switcher.getByRole('tab', { name: '字数' })).toHaveAttribute('aria-selected', 'true')
  await expect(dialog.locator('.calendar-card[aria-label="写作日历"]')).toBeVisible()

  await switcher.getByRole('tab', { name: '写作时长' }).click()
  await expect(dialog.getByRole('heading', { name: '写作时长' })).toBeVisible()
  await expect(dialog.getByText('今日写作')).toBeVisible()
  await expect(dialog.getByText('单次最长')).toBeVisible()
  await expect(dialog.locator('section[aria-label="最近写作日"]')).toBeVisible()
  // 两套口径不混算：时长页里不应该再有字数日历。
  await expect(dialog.locator('.calendar-card[aria-label="写作日历"]')).toHaveCount(0)

  await switcher.getByRole('tab', { name: '字数' }).click()
  await expect(dialog.locator('.calendar-card[aria-label="写作日历"]')).toBeVisible()
})

testFresh('v1.6 首启引导：六步走完、每步自动到位、末步完成回首页', async ({ window }) => {
  const tour = window.locator('.tour-bubble')
  await expect(tour).toBeVisible({ timeout: 15_000 })
  await expect(tour).toContainText('从一本书开始')
  await expect(tour.locator('.tour-progress')).toHaveText('1 / 6')

  await tour.getByRole('button', { name: '下一步' }).click()
  await expect(tour).toContainText('先给书起个名')

  // 进入这一步就要自己把新建表单打开，不用先点「帮我填好」。
  const form = window.getByRole('dialog', { name: '新建作品' })
  await expect(form).toBeVisible()
  await tour.getByRole('button', { name: '帮我填好' }).click()

  await expect(form).toBeVisible()
  await expect(form.getByLabel('书名')).toHaveValue(SAMPLE_TITLE)
  await expect(form.getByLabel('类型')).not.toHaveValue('')
  await form.getByRole('button', { name: '创建作品' }).click()
  await expect(window.getByRole('button', { name: '作品列表' })).toBeVisible()

  // 第 3 步锚在正文上方的悬浮条
  await tour.getByRole('button', { name: '下一步' }).click()
  await expect(tour).toContainText('这里是写字的地方')
  await expect(window.locator('.writing-hud')).toBeVisible()
  await tour.getByRole('button', { name: '下一步' }).click()

  // 第 4 步自己切到大纲面板，不需要用户先去点页签。
  await expect(tour).toContainText('大纲可以看成一棵树')
  await expect(window.getByRole('textbox', { name: '作品大纲' })).toBeVisible()
  await tour.getByRole('button', { name: '帮我填好' }).click()
  const outline = window.getByRole('textbox', { name: '作品大纲' })
  await expect.poll(async () => (await outline.inputValue()).length, { timeout: 10_000 }).toBeGreaterThan(0)
  await tour.getByRole('button', { name: '下一步' }).click()

  // 第 5 步自己切到设定面板。
  await expect(tour).toContainText('人物和关系放这里')
  await expect(window.locator('[data-tour="setting-people"]')).toBeVisible()
  await tour.getByRole('button', { name: '帮我填好' }).click()
  await expect(window.locator('.threads-list-name').filter({ hasText: '阿芜' })).toHaveCount(1, { timeout: 10_000 })

  // 回退也要把界面带回对应那一步：5/6 → 4/6（大纲）→ 3/6（正文），
  // 停在正文这一屏而不是留在设定面板上。
  await tour.getByRole('button', { name: '上一步' }).click()
  await expect(tour.locator('.tour-progress')).toHaveText('4 / 6')
  await expect(window.getByRole('textbox', { name: '作品大纲' })).toBeVisible()
  await tour.getByRole('button', { name: '上一步' }).click()
  await expect(tour.locator('.tour-progress')).toHaveText('3 / 6')
  await expect(window.locator('.stardraft-prosemirror')).toBeVisible()
  await expect(window.locator('.writing-hud')).toBeVisible()

  // 再往前走回第 5 步继续收尾。
  await tour.getByRole('button', { name: '下一步' }).click()
  await expect(tour.locator('.tour-progress')).toHaveText('4 / 6')
  await tour.getByRole('button', { name: '下一步' }).click()
  await expect(tour.locator('.tour-progress')).toHaveText('5 / 6')
  await tour.getByRole('button', { name: '下一步' }).click()

  await expect(tour).toContainText('剩下的慢慢来')
  // 第 6 步框的是顶部「设置」按钮，不是「Aa 排版」。
  await expect
    .poll(async () =>
      window.evaluate(() => {
        const spot = document.querySelector('.tour-spotlight')?.getBoundingClientRect()
        const anchor = document.querySelector('[data-tour="settings-entry"]')?.getBoundingClientRect()
        if (spot === undefined || anchor === undefined) return false
        return Math.abs(spot.top - (anchor.top - 6)) < 4 && Math.abs(spot.left - (anchor.left - 6)) < 4
      }),
    )
    .toBe(true)
  // 收尾只有「完成」：示例默认保留，不再有保留 / 删除 / 高级指南三个按钮。
  await expect(tour.getByRole('button', { name: '保留示例' })).toHaveCount(0)
  await expect(tour.getByRole('button', { name: /继续看高级指南/ })).toHaveCount(0)
  await tour.getByRole('button', { name: '完成' }).click()
  await expect(tour).toBeHidden()

  // 完成即回首页：示例还在，且不会被引导期间的新建信号再弹一次表单。
  await expect(window.getByRole('heading', { name: '我的作品' })).toBeVisible()
  await expect(window.locator('.work-card-title').filter({ hasText: SAMPLE_TITLE })).toHaveCount(1)
  await expect(window.getByRole('dialog', { name: '新建作品' })).toHaveCount(0)
})

test('v1.6 引导可重看：设置里点「欢迎引导」从第一步开始，跳过就关掉', async ({ window }) => {
  await expect(window.locator('.tour-bubble')).toHaveCount(0)

  const settings = await openSettings(window)
  await settings.getByRole('tab', { name: '帮助与更新' }).click()
  await settings.getByRole('button', { name: /欢迎引导/ }).click()
  await expect(settings).toBeHidden()

  const tour = window.locator('.tour-bubble')
  await expect(tour).toBeVisible()
  await expect(tour.locator('.tour-progress')).toHaveText('1 / 6')
  await tour.getByRole('button', { name: '跳过引导' }).click()
  await expect(tour).toBeHidden()

  // 跳过之后重开仍是第 1 步，不会从上次位置续上。
  const settingsAgain = await openSettings(window)
  await settingsAgain.getByRole('tab', { name: '帮助与更新' }).click()
  await settingsAgain.getByRole('button', { name: /欢迎引导/ }).click()
  await expect(window.locator('.tour-bubble .tour-progress')).toHaveText('1 / 6')

  // 一路走到收尾页：末步只有「完成」，点完就关掉回首页，不接高级指南。
  // 用主按钮定位而不是文案，各步文案会变（完成 / 下一步）。
  for (let step = 1; step < 6; step += 1) {
    await window.locator('.tour-bubble .btn-primary').click()
    await expect(window.locator('.tour-bubble .tour-progress')).toHaveText(`${step + 1} / 6`)
  }
  await expect(window.locator('.tour-bubble')).toContainText('剩下的慢慢来')
  await window.locator('.tour-bubble').getByRole('button', { name: '完成' }).click()
  await expect(window.locator('.tour-bubble')).toBeHidden()
  await expect(window.getByRole('heading', { name: '我的作品' })).toBeVisible()
  await expect(window.locator('.work-card-title').filter({ hasText: SAMPLE_TITLE })).toHaveCount(0)
  await expect(window.getByRole('dialog', { name: '新建作品' })).toHaveCount(0)
})

test('v1.6 引导续走：没走完时首屏给确认条，继续 / 不再提示都通', async ({ window }) => {
  const writeProgress = async (stepIndex: number): Promise<boolean> =>
    window.evaluate(async (step) => {
      const api = (
        window as unknown as {
          stardraft: {
            settings: {
              setTourProgress: (
                id: string,
                progress: { completed: boolean; stepIndex: number },
              ) => Promise<{ ok: boolean }>
            }
          }
        }
      ).stardraft
      const result = await api.settings.setTourProgress('base', { completed: false, stepIndex: step })
      return result.ok
    }, stepIndex)

  // 模拟「上次走到第 3 步就退出」，重载后应该先问一句，而不是直接把人拖回引导。
  expect(await writeProgress(2)).toBe(true)
  await window.reload()
  const resume = window.locator('.tour-resume')
  await expect(resume).toBeVisible({ timeout: 15_000 })
  await expect(resume).toContainText('上次的新手引导没走完')

  await resume.getByRole('button', { name: '继续' }).click()
  await expect(resume).toBeHidden()
  await expect(window.locator('.tour-bubble .tour-progress')).toHaveText('3 / 6')

  // 跳过 = 已看完，之后不再问、也不再自动弹。
  await window.locator('.tour-bubble').getByRole('button', { name: '跳过引导' }).click()
  await window.reload()
  await expect(window.locator('.tour-resume')).toHaveCount(0)
  await expect(window.locator('.tour-bubble')).toHaveCount(0)

  // 再制造一次「没走完」，选「不再提示」后永久安静。
  expect(await writeProgress(4)).toBe(true)
  await window.reload()
  await expect(window.locator('.tour-resume')).toBeVisible({ timeout: 15_000 })
  await window.locator('.tour-resume').getByRole('button', { name: '不再提示' }).click()
  await window.reload()
  await expect(window.locator('.tour-resume')).toHaveCount(0)
  await expect(window.locator('.tour-bubble')).toHaveCount(0)
})

test('v1.6 设定头像：上传后表单与列表真的显示出图，重载后仍在', async ({ app, window }) => {
  await createWork(window, '头像之书')
  await window.getByRole('tab', { name: '设定', exact: true }).click()
  await window.locator('.settings-toolbar').getByRole('button', { name: '新建实体' }).click()
  await window.getByRole('radio', { name: '人物' }).click()
  await window.getByRole('textbox', { name: '名称', exact: true }).fill('林昭')
  await window.getByRole('button', { name: '保存实体', exact: true }).click()

  await callTestHook(app, 'setNextAvatarImagePath', join(process.cwd(), 'tests/e2e/assets/avatar-sample.png'))
  await window.getByRole('button', { name: '上传头像' }).click()

  // naturalWidth > 0 才是真的解码出图了：只断言 <img> 存在会漏掉协议 404 的白图。
  const preview = window.locator('.settings-avatar-preview img')
  await expect(preview).toHaveCount(1, { timeout: 15_000 })
  await expect
    .poll(async () => preview.evaluate((node) => (node as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(0)
  await expect(window.getByRole('button', { name: '更换头像' })).toBeVisible()
  await expect(window.locator('.settings-avatar-preview')).toHaveAttribute('aria-hidden', 'false')

  const listAvatar = window.locator('.settings-entity-avatar')
  await expect(listAvatar).toHaveCount(1)
  await expect
    .poll(async () => listAvatar.evaluate((node) => (node as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(0)

  // 重载后头像从库里回填，仍然要能显示（这条覆盖「协议 + 落盘文件」整条读链）。
  await window.reload()
  await window.locator('.work-card-title').filter({ hasText: '头像之书' }).click()
  await window.getByRole('tab', { name: '设定', exact: true }).click()
  await window.locator('.threads-list-name').filter({ hasText: '林昭' }).click()
  const reloaded = window.locator('.settings-avatar-preview img')
  await expect(reloaded).toHaveCount(1, { timeout: 15_000 })
  await expect
    .poll(async () => reloaded.evaluate((node) => (node as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(0)
})
