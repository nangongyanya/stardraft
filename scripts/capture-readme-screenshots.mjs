import { _electron as electron, expect } from '@playwright/test'
import { createServer } from 'node:http'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'

const root = process.cwd()
const outputDir = resolve(root, 'docs/assets/screenshots')
const dataDir = mkdtempSync(join(root, '.readme-shots-'))
mkdirSync(outputDir, { recursive: true })

const demoReply = [
  '雪落无声。',
  '长街尽头的灯一盏一盏亮起，林晚提着旧灯笼，沿着青石路慢慢走向钟楼。灯笼里的火苗很小，却把她的影子拉得很长。',
  '风把檐角铜铃吹得轻响。她忽然停下脚步——雪地里多了一行向钟楼延伸的脚印，而镇上的人早已睡熟。',
  '“又是你吗？”她低声问。远处钟楼里，灯火晃了一下，像有人隔着十年的夜回答了这句问话。',
].join('\n\n')

const aiServer = createServer((req, res) => {
  let raw = ''
  req.on('data', (chunk) => { raw += chunk.toString('utf8') })
  req.on('end', () => {
    let body
    try { body = JSON.parse(raw) } catch { body = {} }
    if (body.stream === false) {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ choices: [{ message: { content: 'pong' }, finish_reason: 'stop' }], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } }))
      return
    }
    res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-cache' })
    const chars = Array.from(demoReply)
    let index = 0
    const timer = setInterval(() => {
      if (index < chars.length) {
        res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: chars[index] } }] })}\n\n`)
        index += 1
      } else {
        clearInterval(timer)
        res.write(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: 'stop' }] })}\n\n`)
        res.write(`data: ${JSON.stringify({ choices: [], usage: { prompt_tokens: 168, completion_tokens: 96, total_tokens: 264 } })}\n\n`)
        res.end('data: [DONE]\n\n')
      }
    }, 8)
  })
})
await new Promise((resolveListen) => aiServer.listen(0, '127.0.0.1', resolveListen))
const port = aiServer.address().port
const env = { ...process.env, STARDRAFT_USER_DATA_DIR: dataDir }
delete env.ELECTRON_RUN_AS_NODE
delete env.STARDRAFT_PERF
delete env.STARDRAFT_E2E

let app
try {
  app = await electron.launch({ args: ['.', '--no-sandbox', '--disable-gpu'], cwd: root, env, timeout: 60_000 })
  const page = await app.firstWindow({ timeout: 30_000 })
  await page.waitForLoadState('domcontentloaded')
  await app.evaluate(({ BrowserWindow }) => {
    const window = BrowserWindow.getAllWindows()[0]
    window.setContentSize(1480, 940)
    window.center()
  })
  await page.waitForTimeout(500)
  await page.evaluate(async () => { await globalThis.window.stardraft.settings.setTheme('light') })
  await page.waitForTimeout(350)
  const onboarding = page.getByRole('dialog', { name: '欢迎来到星尘手稿' })
  await expect(onboarding).toBeVisible({ timeout: 15_000 })
  await page.screenshot({ path: join(outputDir, 'welcome.png') })
  await onboarding.getByRole('button', { name: '先随便逛逛' }).click()
  await expect(onboarding).toBeHidden()

  await page.evaluate(async ({ aiPort }) => {
    const api = globalThis.window.stardraft
    const doc = (...paragraphs) => ({
      type: 'doc',
      content: paragraphs.map((text) => ({ type: 'paragraph', content: [{ type: 'text', text }] })),
    })
    const seedWork = async ({ title, genre, synopsis, target, workOutline, chapters }) => {
      const created = await api.works.create({ title, genre, synopsis, targetWords: target })
      if (!created.ok) throw new Error(created.error.message)
      const workId = created.data.work.id
      const volumeId = created.data.volumes[0].id
      let chapterId = created.data.activeChapterId
      await api.outlines.saveWork(workId, workOutline)
      for (const [index, chapter] of chapters.entries()) {
        if (index > 0) {
          const next = await api.chapters.create(volumeId)
          if (!next.ok) throw new Error(next.error.message)
          chapterId = next.data.activeChapterId
        }
        const saved = await api.chapters.saveDraft({ chapterId, title: chapter.title, content: doc(...chapter.paragraphs) })
        if (!saved.ok) throw new Error(saved.error.message)
        const outline = await api.outlines.saveChapter(chapterId, chapter.outline)
        if (!outline.ok) throw new Error(outline.error.message)
      }
      return { workId, chapterId }
    }

    await seedWork({
      title: '长夜巡灯录',
      genre: '奇幻',
      synopsis: '雪落之后，守灯人踏上寻找旧约的夜路。',
      target: 300000,
      workOutline: '一、雪落之夜：旧信与缺席的收信人\n二、灯下有人：旧钟楼的回声与未完成的约定\n主题：记忆、等待与在下一次雪落前作出的选择。',
      chapters: [
        {
          title: '第一章 雪落无声',
          paragraphs: [
            '落雪镇的初雪总在入夜后到来。先是屋檐上的一点白，随后整条长街都安静下来，只剩风穿过旧钟楼的窗。',
            '林晚把最后一盏灯点亮，忽然听见门缝里传来纸张摩擦的声音。那是一只泛黄的信封，没有邮戳，收信人却是十年前在初雪夜失踪的姐姐。',
            '她翻到背面。上面只有一行墨迹尚未干透的字：初雪停之前，别让钟声响起。',
          ],
          outline: '1. 初雪落满落雪镇，林晚在旧钟楼里点灯。\n2. 一封没有邮戳的旧信被风吹进窗。\n3. 信纸背面写着：初雪停之前，别让钟声响起。',
        },
        {
          title: '第二章 灯下有人',
          paragraphs: [
            '信纸被灯光照得近乎透明。林晚认出了那些字迹的起笔习惯，那是姐姐小时候教她写名字时留下的习惯。',
            '咚。',
            '声音从头顶落下，整座钟楼仿佛跟着震了一下。门被轻轻叩了三下，门外传来一个熟悉的声音：“这一次，换我来接你。”',
          ],
          outline: '1. 林晚在灯下辨认姐姐的字迹。\n2. 无人敲响的钟突然响了一声。\n3. 门外传来熟悉的声音。',
        },
      ],
    })
    await seedWork({
      title: '归港之前',
      genre: '都市',
      synopsis: '离港前的最后一个夏天，他们重新丈量这座城。',
      target: 200000,
      workOutline: '双线叙事：旧友重逢与一封迟到的录取通知书。',
      chapters: [{
        title: '第一章 潮汐表',
        paragraphs: ['港口的晚风带着咸味。她把自行车停在防波堤边，从背包里翻出那张折过很多次的潮汐表。', '明天清晨五点，潮水会退到最低处。'],
        outline: '1. 傍晚的港口。\n2. 潮汐表与明天的约定。',
      }],
    })
    await seedWork({
      title: '星海拾遗',
      genre: '科幻',
      synopsis: '一段无人认领的无线电信号，指向被遗忘的远航船。',
      target: 80000,
      workOutline: '信号—坐标—旧船—归航。',
      chapters: [{
        title: '第一章 静默频段',
        paragraphs: ['凌晨三点十七分，观测站的收音机自己亮了。', '噪声里藏着一段很慢的节拍，像谁在很远的地方，一下一下敲着舱门。'],
        outline: '1. 静默的频段忽然有了声音。\n2. 信号里出现重复的节拍。',
      }],
    })

    const materials = [
      { title: '雪夜灯市（场景素材）', body: '雪片落在纸灯上，融成一小片深浅不一的水痕。摊贩把炉火拨旺，白汽混着桂花糖炒栗子的香气，在长街上方缓缓散开。', tags: ['场景', '雪夜'], source: '灵感备忘' },
      { title: '旧钟楼（建筑素材）', body: '钟楼有七层，木梯每一级都发出不同的声响。最高处是一扇朝北的圆窗，窗下悬着一口从不轻易敲响的铜钟。', tags: ['场景', '奇幻'], source: '设定摘录' },
      { title: '人物小传：林晚', body: '落雪镇的年轻守灯人。外表安静，遇到疑问时总习惯把问题写在灯罩背面。害怕钟声，却比任何人都想知道十年前那个雪夜发生了什么。', tags: ['人物', '主角'], source: '人物小传' },
    ]
    for (const material of materials) {
      const saved = await api.materials.create(material)
      if (!saved.ok) throw new Error(saved.error.message)
    }
    const provider = await api.ai.providers.save({ name: '本地演示服务', baseUrl: `http://127.0.0.1:${aiPort}/v1`, model: 'story-demo', apiKey: '' })
    if (!provider.ok) throw new Error(provider.error.message)
  }, { aiPort: port })

  await page.reload({ waitUntil: 'domcontentloaded' })
  await expect(page.getByRole('heading', { name: '我的作品' })).toBeVisible({ timeout: 15_000 })
  await expect(page.getByRole('button', { name: '打开作品：长夜巡灯录' })).toBeVisible()
  await page.waitForTimeout(500)

  // 1. Home with the demo library.
  await page.screenshot({ path: join(outputDir, 'home.png') })

  // 2. Sponsor panel expanded at the footer (the supplied QR images are shown as-is).
  const sponsor = page.locator('.sponsor-panel')
  await sponsor.locator('summary').click()
  await expect(sponsor.getByRole('img', { name: '支付宝赞助收款码' })).toBeVisible()
  await page.locator('.library-main').evaluate((element) => { element.scrollTop = element.scrollHeight })
  await page.waitForTimeout(350)
  await page.screenshot({ path: join(outputDir, 'sponsor.png') })
  await sponsor.locator('summary').click()
  await page.locator('.library-main').evaluate((element) => { element.scrollTop = 0 })

  // 3. Writing workspace with the seeded story.
  await page.getByRole('button', { name: '打开作品：长夜巡灯录' }).click()
  const editor = page.locator('.stardraft-prosemirror')
  await expect(editor).toContainText('信纸被灯光照得近乎透明')
  await page.waitForTimeout(700)
  await page.screenshot({ path: join(outputDir, 'writing.png') })

  // 4. AI assistant: real UI + streamed result from a local OpenAI-compatible demo endpoint.
  await page.getByRole('button', { name: 'AI 助手', exact: true }).click()
  const ai = page.getByRole('dialog', { name: 'AI 助手' })
  await expect(ai).toBeVisible()
  await ai.getByRole('tab', { name: '章节正文', exact: true }).click()
  await expect(ai.getByRole('button', { name: '开始生成' })).toBeEnabled({ timeout: 10_000 })
  await ai.getByRole('button', { name: '开始生成' }).click()
  await expect(ai.getByRole('button', { name: '替换整章正文' })).toBeEnabled({ timeout: 15_000 })
  await page.waitForTimeout(350)
  await ai.locator('.ai-control-panel').evaluate((element) => { element.scrollTop = 0 })
  await page.waitForTimeout(150)
  await page.screenshot({ path: join(outputDir, 'ai-assistant.png') })
  await ai.getByRole('button', { name: '关闭 AI 助手' }).click()
  await expect(ai).toBeHidden()

  // 5. Outline module, full-width chapter outline with separate work-outline tab.
  await page.getByRole('tab', { name: '大纲', exact: true }).click()
  const chapterOutline = page.getByRole('textbox', { name: '章节大纲' })
  await expect(chapterOutline).toHaveValue(/林晚在灯下辨认姐姐的字迹/)
  await page.waitForTimeout(300)
  await page.screenshot({ path: join(outputDir, 'outline.png') })

  // 6. Creative Center material library with seeded entries.
  await page.getByRole('button', { name: '作品列表' }).click()
  await expect(page.getByRole('heading', { name: '我的作品' })).toBeVisible()
  await page.getByRole('button', { name: '创作中心' }).click()
  const creative = page.getByRole('dialog', { name: '创作中心' })
  await expect(creative.getByLabel('搜索素材')).toBeVisible()
  await expect(creative.getByText('人物小传：林晚')).toBeVisible()
  await creative.getByRole('button', { name: /人物小传：林晚/ }).click()
  await expect(creative.getByLabel('标题')).toHaveValue('人物小传：林晚')
  await page.waitForTimeout(500)
  await page.screenshot({ path: join(outputDir, 'creative-center.png') })
  await creative.getByRole('button', { name: '关闭创作中心' }).click()
  await expect(creative).toBeHidden()
  console.log('Captured README screenshots in', outputDir)
} finally {
  await app?.close().catch(() => undefined)
  await new Promise((resolveClose) => aiServer.close(resolveClose))
  rmSync(dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 150 })
}
