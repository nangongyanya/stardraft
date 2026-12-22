import { randomUUID } from 'node:crypto'
import { createServer, type Server } from 'node:http'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { eq } from 'drizzle-orm'
import type { AiStreamEvent } from '@shared/types'
import * as schema from '../../src/main/db/schema'
import { createWork } from '../../src/main/services/works'
import { createChapter, saveDraft } from '../../src/main/services/chapters'
import { AiRuntime } from '../../src/main/services/ai/generation'
import type { SecretCipher } from '../../src/main/services/ai/cipher'
import { listAiProviders, removeAiProvider, saveAiProvider, setActiveAiProvider, validateAiBaseUrl } from '../../src/main/services/ai/providers'
import { createAiTemplate, listAiTemplates, removeAiTemplate, updateAiTemplate } from '../../src/main/services/ai/templates'
import { clearAiHistory, deleteAiHistory, listAiHistory, recoverInterruptedAiGenerations } from '../../src/main/services/ai/history'
import { commitAiApplication, commitAiRevert, prepareAiRevert } from '../../src/main/services/ai/apply'
import { createTestDatabase, type TestDatabase } from './helpers'
import type { PmDoc } from '@shared/types'

class TestCipher implements SecretCipher {
  isAvailable(): boolean { return true }
  encryptString(plain: string): Buffer { return Buffer.from(Array.from(Buffer.from(plain, 'utf8'), (b) => b ^ 0x5a)) }
  decryptString(blob: Buffer): string { return Buffer.from(Array.from(blob, (b) => b ^ 0x5a)).toString('utf8') }
}

const SECRET = 'sk-v06-super-secret-key'
let testDb: TestDatabase
let cipher: TestCipher
let server: Server
let port = 0
let requests: Array<Record<string, unknown>> = []
let abortedRequests = 0

beforeEach(async () => {
  testDb = createTestDatabase()
  cipher = new TestCipher()
  requests = []
  abortedRequests = 0
  server = createServer((req, res) => {
    let raw = ''
    req.on('data', (chunk: Buffer) => { raw += chunk.toString('utf8') })
    req.on('end', () => {
      let body: Record<string, unknown>
      try { body = JSON.parse(raw) as Record<string, unknown> } catch { body = {} }
      requests.push(body)
      const model = typeof body.model === 'string' ? body.model : ''
      if (model === 'error401') {
        res.writeHead(401, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ error: { message: `invalid api key ${SECRET}` } }))
        return
      }
      if (model === 'invalid') {
        res.writeHead(200, { 'content-type': 'text/event-stream' })
        res.end('data: not-json\n\n')
        return
      }
      if (model === 'slow') {
        res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' })
        res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: '慢' } }] })}\n\n`)
        const timer = setInterval(() => {
          if (!res.writableEnded) res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: '慢' } }] })}\n\n`)
        }, 25)
        res.on('close', () => {
          clearInterval(timer)
          if (!res.writableEnded) abortedRequests += 1
        })
        return
      }
      const output = '你好，世界'
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' })
      res.write(': keep-alive\r\n\r\n')
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { role: 'assistant' } }] })}\r\n\r\n`)
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: output.slice(0, 2) } }] })}\n\n`)
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: output.slice(2) }, finish_reason: 'stop' }] })}\n\n`)
      res.write(`data: ${JSON.stringify({ choices: [], usage: { prompt_tokens: 12, completion_tokens: 5, total_tokens: 17 } })}\n\n`)
      res.end('data: [DONE]\n\n')
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  if (address === null || typeof address === 'string') throw new Error('no port')
  port = address.port
})
afterEach(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()))
  testDb.close()
})

function baseUrl(): string { return `http://127.0.0.1:${port}/v1` }
function setup(): { workId: string; chapterId: string; volumeId: string } {
  const tree = createWork(testDb.db, { title: 'AI 测试书', genre: null, synopsis: '', targetWords: null }, 100)
  return { workId: tree.work.id, chapterId: tree.activeChapterId!, volumeId: tree.volumes[0]!.id }
}
function saveText(chapterId: string, title: string, doc: PmDoc): void {
  saveDraft(testDb.db, { chapterId, title, content: doc }, 200)
}
function docWith(text: string): PmDoc {
  return { type: 'doc', content: [{ type: 'paragraph', content: text.length > 0 ? [{ type: 'text', text }] : undefined }] }
}
function runtimeFor(): { runtime: AiRuntime; events: AiStreamEvent[]; terminal: () => Promise<AiStreamEvent> } {
  const events: AiStreamEvent[] = []
  let waiter: ((event: AiStreamEvent) => void) | null = null
  const runtime = new AiRuntime(testDb.db, {
    cipher,
    send: (event) => {
      events.push(event)
      if (event.type !== 'delta') waiter?.(event)
    },
    fetchImpl: (url, init) => fetch(url, init),
  })
  return { runtime, events, terminal: () => new Promise<AiStreamEvent>((resolve) => { waiter = resolve }) }
}

describe('v0.6 providers, templates and security', () => {
  it('stores encrypted keys only, keeps key on blank edit and never auto-switches on delete', () => {
    const saved = saveAiProvider(testDb.db, { name: 'remote', baseUrl: 'https://api.example.com/v1', model: 'm1', apiKey: SECRET }, 10, cipher)
    expect(saved.hasKey).toBe(true)
    expect(saved.isActive).toBe(true)
    expect(Object.keys(saved)).not.toContain('apiKey')
    const row = testDb.db.select().from(schema.aiProviders).where(eq(schema.aiProviders.id, saved.id)).get()!
    expect(row.apiKeyCiphertext).not.toBeNull()
    expect(row.apiKeyCiphertext?.toString('utf8')).not.toContain(SECRET)
    expect(cipher.decryptString(row.apiKeyCiphertext!)).toBe(SECRET)
    const edited = saveAiProvider(testDb.db, { id: saved.id, name: 'renamed', baseUrl: 'https://api.example.com/v1', model: 'm2', apiKey: '' }, 11, cipher)
    expect(edited.model).toBe('m2')
    expect(cipher.decryptString(testDb.db.select().from(schema.aiProviders).where(eq(schema.aiProviders.id, saved.id)).get()!.apiKeyCiphertext!)).toBe(SECRET)
    const second = saveAiProvider(testDb.db, { name: 'local', baseUrl: baseUrl(), model: 'ok' }, 12, cipher)
    expect(second.hasKey).toBe(false)
    expect(second.isActive).toBe(false)
    setActiveAiProvider(testDb.db, second.id, 13, cipher)
    expect(listAiProviders(testDb.db, cipher).filter((p) => p.isActive).map((p) => p.id)).toEqual([second.id])
    removeAiProvider(testDb.db, second.id, 14)
    expect(getActiveId()).toBeNull()
    expect(listAiProviders(testDb.db, cipher)).toHaveLength(1)
    expect(() => validateAiBaseUrl('http://example.com/v1')).toThrow(/HTTPS/)
    expect(() => validateAiBaseUrl('https://u:p@example.com/v1')).toThrow(/用户名/)
    expect(() => saveAiProvider(testDb.db, { name: 'bad', baseUrl: 'https://api.example.com/v1', model: 'm' }, 15, cipher)).toThrow(/API Key/)
  })
  it('stores the reasoning toggle per provider, defaults it on, and preserves it on partial edits', () => {
    const saved = saveAiProvider(testDb.db, { name: 'local-off', baseUrl: baseUrl(), model: 'deepseek-flash', reasoningEnabled: false }, 16, cipher)
    expect(saved.reasoningEnabled).toBe(false)
    const row = testDb.db.select().from(schema.aiProviders).where(eq(schema.aiProviders.id, saved.id)).get()!
    expect(row.reasoningEnabled).toBe(false)
    const edited = saveAiProvider(testDb.db, { id: saved.id, name: 'renamed', baseUrl: baseUrl(), model: 'deepseek-flash' }, 17, cipher)
    expect(edited.reasoningEnabled).toBe(false)
    const enabled = saveAiProvider(testDb.db, { id: saved.id, name: 'renamed', baseUrl: baseUrl(), model: 'deepseek-flash', reasoningEnabled: true }, 18, cipher)
    expect(enabled.reasoningEnabled).toBe(true)
    expect(listAiProviders(testDb.db, cipher).find((item) => item.id === saved.id)?.reasoningEnabled).toBe(true)
  })
  function getActiveId(): string | null {
    const row = testDb.db.select({ value: schema.settings.valueJson }).from(schema.settings).where(eq(schema.settings.key, 'aiActiveProviderId')).get()
    return row === undefined ? null : JSON.parse(row.value) as string | null
  }
  it('lists the five active builtins and validates/customizes templates without changing builtin rows', () => {
    const all = listAiTemplates(testDb.db)
    expect(all.filter((t) => t.builtin)).toHaveLength(5)
    expect(all.some((t) => t.id === 'builtin:chapter_outline' || t.id === 'builtin:chapter_body')).toBe(false)
    const created = createAiTemplate(testDb.db, { name: '我的润色', capability: 'polish', promptText: '请润色：{{selection}}，要求 {{instruction}}' }, 20)
    expect(created.builtin).toBe(false)
    expect(listAiTemplates(testDb.db).some((t) => t.id === created.id)).toBe(true)
    expect(() => createAiTemplate(testDb.db, { name: 'bad', capability: 'polish', promptText: '{{mystery}}' }, 21)).toThrow()
    expect(() => updateAiTemplate(testDb.db, 'builtin:polish', { name: 'x', capability: 'polish', promptText: 'x' }, 22)).toThrow(/只读/)
    expect(updateAiTemplate(testDb.db, created.id, { name: '改名', capability: 'polish', promptText: '{{context}} {{instruction}}' }, 23).name).toBe('改名')
    removeAiTemplate(testDb.db, created.id)
    expect(listAiTemplates(testDb.db).filter((t) => !t.builtin)).toHaveLength(0)
    expect(() => removeAiTemplate(testDb.db, 'builtin:polish')).toThrow(/只读/)
  })
})

describe('v0.6 AiRuntime streaming, history and apply', () => {
  it('prepares from saved text, streams once, records usage and history, and never retries', async () => {
    const { workId, chapterId } = setup()
    saveText(chapterId, '第一章', docWith('你好世界'))
    const provider = saveAiProvider(testDb.db, { name: 'local', baseUrl: baseUrl(), model: 'ok', apiKey: SECRET }, 10, cipher)
    const { runtime, events, terminal } = runtimeFor()
    const prep = runtime.prepare({ capability: 'continue', templateId: 'builtin:continue', workId, chapterId, selection: { from: 5, to: 5 }, instruction: '', sourceKeys: ['cursor', 'titles'], limitChars: 20000, truncate: 'none' })
    expect(prep.canStart).toBe(true)
    expect(prep.target).toMatchObject({ kind: 'body', mode: 'insert', from: 5, to: 5, expectedText: '' })
    expect(prep.contextChars).toBeGreaterThan(0)
    expect(requests).toHaveLength(0)
    const requestId = randomUUID()
    const done = terminal()
    const started = runtime.start({ requestId, preparationId: prep.preparationId })
    expect(started).toEqual({ requestId, historyId: requestId })
    const final = await done
    expect(final.type).toBe('completed')
    if (final.type !== 'completed') return
    expect(final.outputText).toBe('你好，世界')
    expect(final.usage.totalTokens).toBe(17)
    expect(events.filter((e) => e.type === 'delta').map((e) => (e.type === 'delta' ? e.text : '')).join('')).toBe('你好，世界')
    expect(requests).toHaveLength(1)
    expect(requests[0]).toMatchObject({ model: 'ok', stream: true })
    const prompt = (requests[0]!.messages as Array<{ content: string }>)[0]!.content
    expect(prompt).toContain('你好世界')
    expect(prompt).not.toContain(SECRET)
    await new Promise((resolve) => setTimeout(resolve, 30))
    expect(requests).toHaveLength(1)
    const rows = listAiHistory(testDb.db, workId)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ id: requestId, status: 'completed', capability: 'continue', providerName: 'local', model: 'ok', applicationState: 'none' })
    const detail = await import('../../src/main/services/ai/history').then((m) => m.getAiHistoryDetail(testDb.db, requestId))
    expect(detail.outputText).toBe('你好，世界')
    expect(detail.usage.totalTokens).toBe(17)
    expect(detail.renderedPrompt).not.toContain(SECRET)
    expect(JSON.stringify(detail)).not.toContain(SECRET)
    expect(provider.isActive).toBe(true)
    runtime.dispose()
  })
  it('cancel aborts the in-flight HTTP stream and saves a partial, non-applicable cancelled record', async () => {
    const { workId, chapterId } = setup()
    saveText(chapterId, '第一章', docWith('你好世界'))
    saveAiProvider(testDb.db, { name: 'slow', baseUrl: baseUrl(), model: 'slow' }, 10, cipher)
    const { runtime, events, terminal } = runtimeFor()
    const prep = runtime.prepare({ capability: 'continue', templateId: 'builtin:continue', workId, chapterId, selection: { from: 5, to: 5 }, instruction: '', sourceKeys: ['cursor'], limitChars: 20000, truncate: 'none' })
    const done = terminal()
    runtime.start({ requestId: randomUUID(), preparationId: prep.preparationId })
    for (let i = 0; i < 100 && !events.some((event) => event.type === 'delta'); i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 5))
    }
    expect(events.some((event) => event.type === 'delta')).toBe(true)
    await new Promise((resolve) => setTimeout(resolve, 15))
    const activeId = events.find((e) => e.type === 'delta')!.requestId
    expect(runtime.cancel(activeId)).toEqual({ cancelled: true })
    const final = await done
    expect(final.type).toBe('cancelled')
    if (final.type === 'cancelled') expect(final.outputText).toContain('慢')
    expect(events.filter((e) => e.type === 'delta').length).toBeGreaterThan(0)
    await new Promise((resolve) => setTimeout(resolve, 60))
    expect(abortedRequests).toBe(1)
    expect(requests).toHaveLength(1)
    const detail = await import('../../src/main/services/ai/history').then((m) => m.getAiHistoryDetail(testDb.db, activeId))
    expect(detail.status).toBe('cancelled')
    expect(runtime.cancel(activeId)).toEqual({ cancelled: false })
    runtime.dispose()
  })
  it('maps 401/invalid stream to failed with sanitized readable errors and no retry', async () => {
    const { workId, chapterId } = setup()
    saveText(chapterId, '第一章', docWith('你好世界'))
    for (const model of ['error401', 'invalid'] as const) {
      const provider = saveAiProvider(testDb.db, { name: model, baseUrl: baseUrl(), model }, 10 + requests.length, cipher)
      setActiveAiProvider(testDb.db, provider.id, 20 + requests.length, cipher)
      const { runtime, terminal } = runtimeFor()
      const prep = runtime.prepare({ capability: 'continue', templateId: 'builtin:continue', workId, chapterId, selection: { from: 5, to: 5 }, instruction: '', sourceKeys: ['cursor'], limitChars: 20000, truncate: 'none' })
      const before = requests.length
      const done = terminal()
      runtime.start({ requestId: randomUUID(), preparationId: prep.preparationId })
      const final = await done
      expect(final.type).toBe('failed')
      if (final.type === 'failed') {
        expect(final.error.message).not.toContain(SECRET)
        expect(final.error.code).toBe(model === 'error401' ? 'auth' : 'invalid_response')
      }
      expect(requests.length).toBe(before + 1)
      runtime.dispose()
    }
    expect(JSON.stringify(listAiHistory(testDb.db, workId))).not.toContain(SECRET)
  })
  it('requires fresh preparation after saved text changes and prevents starting stale snapshots', async () => {
    const { workId, chapterId } = setup()
    saveText(chapterId, '第一章', docWith('你好世界'))
    saveAiProvider(testDb.db, { name: 'local', baseUrl: baseUrl(), model: 'ok' }, 10, cipher)
    const { runtime } = runtimeFor()
    const prep = runtime.prepare({ capability: 'continue', templateId: 'builtin:continue', workId, chapterId, selection: { from: 5, to: 5 }, instruction: '', sourceKeys: ['cursor'], limitChars: 20000, truncate: 'none' })
    saveText(chapterId, '第一章', docWith('你好世界，新的正文'))
    expect(() => runtime.start({ requestId: randomUUID(), preparationId: prep.preparationId })).toThrow(/已变化|失效/)
    expect(requests).toHaveLength(0)
    runtime.dispose()
  })
  it('generates whole chapter body from the chapter outline and supports replace-all apply/revert', async () => {
    const { workId, chapterId } = setup()
    saveText(chapterId, '第一章', docWith('旧正文'))
    testDb.db.update(schema.chapters).set({ outline: '一、云舟发现异常\n二、炉火失控，留下悬念' }).where(eq(schema.chapters.id, chapterId)).run()
    saveAiProvider(testDb.db, { name: 'local', baseUrl: baseUrl(), model: 'ok' }, 10, cipher)
    const { runtime, terminal } = runtimeFor()
    const prep = runtime.prepare({ capability: 'chapter_body', templateId: 'builtin:chapter_body', workId, chapterId, selection: null, instruction: '节奏紧凑', sourceKeys: ['chapter_outline', 'work_outline', 'linked', 'titles'], limitChars: 20000, truncate: 'none' })
    expect(prep.canStart).toBe(true)
    expect(prep.template.promptText).toContain('章节大纲')
    expect(prep.target).toMatchObject({ kind: 'body', workId, chapterId, mode: 'replace_all', from: 0, to: 5, expectedText: '旧正文' })
    expect(prep.contextChars).toBeGreaterThan(0)
    const requestId = randomUUID()
    const done = terminal()
    runtime.start({ requestId, preparationId: prep.preparationId })
    const final = await done
    expect(final.type).toBe('completed')
    expect(requests).toHaveLength(1)
    const prompt = (requests[0]!.messages as Array<{ content: string }>)[0]!.content
    expect(prompt).toContain('云舟发现异常')
    expect(prompt).toContain('节奏紧凑')
    saveText(chapterId, '第一章', docWith('你好，世界'))
    const applied = commitAiApplication(testDb.db, { generationId: requestId, afterFrom: 1, afterTo: 6 }, 900)
    expect(applied.applicationState).toBe('applied')
    expect(applied.application?.beforeText).toBe('旧正文')
    const plan = prepareAiRevert(testDb.db, requestId)
    expect(plan).toMatchObject({ mode: 'replace_all', beforeText: '旧正文', from: 1, to: 6 })
    saveText(chapterId, '第一章', docWith('旧正文'))
    const reverted = commitAiRevert(testDb.db, { generationId: requestId, restoredFrom: 1, restoredTo: 4 }, 1000)
    expect(reverted.applicationState).toBe('reverted')
    runtime.dispose()
  })
  it('includes the immediately previous active chapter tail when requested and keeps chapter-body defaults continuous', async () => {
    const { workId, volumeId, chapterId } = setup()
    const earlyMarker = '【第一章开头不应进入结尾上下文】'
    const ending = '【上一章最后一句：门在风中合上，灯影里有人低声念出云舟的名字。】'
    saveText(chapterId, '第一章', docWith(`${earlyMarker}${'回忆'.repeat(1800)}${ending}`))
    const nextTree = createChapter(testDb.db, volumeId, 300)
    const secondId = nextTree.activeChapterId!
    expect(secondId).not.toBe(chapterId)
    saveText(secondId, '第二章', docWith(''))
    testDb.db.update(schema.chapters).set({ outline: '一、云舟循着声音追到院中' }).where(eq(schema.chapters.id, secondId)).run()
    saveAiProvider(testDb.db, { name: 'local', baseUrl: baseUrl(), model: 'ok' }, 10, cipher)
    const { runtime } = runtimeFor()
    const prep = runtime.prepare({ capability: 'chapter_body', templateId: 'builtin:chapter_body', workId, chapterId: secondId, selection: null, instruction: '', sourceKeys: ['chapter_outline', 'previous_tail', 'work_outline', 'linked', 'titles'], limitChars: 20000, truncate: 'none' })
    expect(prep.canStart).toBe(true)
    expect(prep.target).toMatchObject({ kind: 'body', chapterId: secondId, mode: 'replace_all', expectedText: '' })
    const previousSource = prep.sources.find((source) => source.key === 'previous_tail')!
    expect(previousSource.label).toBe('上一章结尾')
    expect(previousSource.rawChars).toBeGreaterThan(1000)
    expect(previousSource.rawChars).toBeLessThan(3200)
    expect(previousSource.includedChars).toBe(previousSource.rawChars)
    expect(prep.renderedPrompt).toContain('上一章《第一章》结尾（最近 3000 字）')
    expect(prep.renderedPrompt).toContain(ending)
    expect(prep.renderedPrompt).not.toContain(earlyMarker)
    expect(prep.renderedPrompt).toContain('必须承接上一章最后的时间、地点、人物处境、动作与悬念')
    const firstOnly = runtime.prepare({ capability: 'chapter_outline', templateId: 'builtin:chapter_outline', workId, chapterId, selection: null, instruction: '', sourceKeys: ['chapter_outline', 'previous_tail'], limitChars: 20000, truncate: 'none' })
    expect(firstOnly.sources.find((source) => source.key === 'previous_tail')?.rawChars).toBe(0)
    expect(firstOnly.renderedPrompt).not.toContain('上一章《')
    runtime.dispose()
  })
  it('does not leak chapter outline, work outline or linked settings into bare continue/polish context', () => {
    const { workId, chapterId } = setup()
    saveText(chapterId, '第一章', docWith('你好世界'))
    testDb.db.update(schema.works).set({ outline: '作品总纲-秘密大纲' }).where(eq(schema.works.id, workId)).run()
    testDb.db.update(schema.chapters).set({ outline: '章节细纲-秘密细纲' }).where(eq(schema.chapters.id, chapterId)).run()
    const entityId = randomUUID()
    testDb.db.insert(schema.settingEntities).values({ id: entityId, workId, type: 'character', name: '机密设定实体', summary: '机密设定摘要', details: '机密设定详情', createdAt: 300, updatedAt: 300 }).run()
    testDb.db.insert(schema.settingEntityChapters).values({ entityId, chapterId }).run()
    saveAiProvider(testDb.db, { name: 'local', baseUrl: baseUrl(), model: 'ok' }, 10, cipher)
    const { runtime } = runtimeFor()
    const bare = runtime.prepare({ capability: 'continue', templateId: 'builtin:continue', workId, chapterId, selection: { from: 5, to: 5 }, instruction: '只写下一句', sourceKeys: [], limitChars: 20000, truncate: 'none' })
    expect(bare.canStart).toBe(true)
    expect(bare.sources).toEqual([])
    expect(bare.contextChars).toBe(0)
    const secrets = ['作品总纲-秘密大纲', '章节细纲-秘密细纲', '机密设定实体', '机密设定摘要', '机密设定详情']
    for (const secret of secrets) expect(bare.renderedPrompt).not.toContain(secret)
    const polish = runtime.prepare({ capability: 'polish', templateId: 'builtin:polish', workId, chapterId, selection: { from: 1, to: 3 }, instruction: '', sourceKeys: [], limitChars: 20000, truncate: 'none' })
    expect(polish.sources.map((source) => source.key)).toEqual(['selection'])
    expect(polish.renderedPrompt).toContain('你好')
    for (const secret of secrets) expect(polish.renderedPrompt).not.toContain(secret)
    const outlined = runtime.prepare({ capability: 'continue', templateId: 'builtin:continue', workId, chapterId, selection: { from: 5, to: 5 }, instruction: '', sourceKeys: ['chapter_outline'], limitChars: 20000, truncate: 'none' })
    expect(outlined.sources.map((source) => source.key)).toEqual(['chapter_outline'])
    expect(outlined.renderedPrompt).toContain('章节细纲-秘密细纲')
    expect(outlined.renderedPrompt).not.toContain('作品总纲-秘密大纲')
    expect(outlined.renderedPrompt).not.toContain('机密设定实体')
    runtime.dispose()
  })
})

describe('v0.6 application records and history maintenance', () => {
  it('validates saved target on commit and revert, then refuses stale revert after later edits', async () => {
    const { workId, chapterId } = setup()
    saveText(chapterId, '第一章', docWith('你好世界'))
    saveAiProvider(testDb.db, { name: 'local', baseUrl: baseUrl(), model: 'ok' }, 10, cipher)
    const { runtime, terminal } = runtimeFor()
    const prep = runtime.prepare({ capability: 'polish', templateId: 'builtin:polish', workId, chapterId, selection: { from: 1, to: 3 }, instruction: '', sourceKeys: ['selection'], limitChars: 20000, truncate: 'none' })
    expect(prep.target).toMatchObject({ kind: 'body', mode: 'replace', from: 1, to: 3, expectedText: '你好' })
    const requestId = randomUUID()
    const done = terminal()
    runtime.start({ requestId, preparationId: prep.preparationId })
    const final = await done
    expect(final.type).toBe('completed')
    saveText(chapterId, '第一章', docWith('你好，世界世界'))
    expect(() => commitAiApplication(testDb.db, { generationId: requestId, afterFrom: 1, afterTo: 3 }, 500)).toThrow(/不一致/)
    const detail = commitAiApplication(testDb.db, { generationId: requestId, afterFrom: 1, afterTo: 6 }, 500)
    expect(detail.applicationState).toBe('applied')
    expect(detail.application?.canRevert).toBe(true)
    const plan = prepareAiRevert(testDb.db, requestId)
    expect(plan).toMatchObject({ kind: 'body', chapterId, from: 1, to: 6, beforeText: '你好' })
    saveText(chapterId, '第一章', docWith('你好世界'))
    const reverted = commitAiRevert(testDb.db, { generationId: requestId, restoredFrom: 1, restoredTo: 3 }, 600)
    expect(reverted.applicationState).toBe('reverted')
    expect(reverted.application?.canRevert).toBe(false)
    expect(() => prepareAiRevert(testDb.db, requestId)).toThrow(/已经回退/)
    runtime.dispose()
  })
  it('supports outline apply/revert shape, history delete/clear, interrupted recovery and does not export secrets', async () => {
    const { workId, chapterId } = setup()
    saveText(chapterId, '第一章', docWith('正文'))
    const provider = saveAiProvider(testDb.db, { name: 'local', baseUrl: baseUrl(), model: 'ok' }, 10, cipher)
    const { runtime, terminal } = runtimeFor()
    const prep = runtime.prepare({ capability: 'chapter_outline', templateId: 'builtin:chapter_outline', workId, chapterId, selection: null, instruction: '', sourceKeys: ['chapter_outline', 'titles'], limitChars: 20000, truncate: 'none' })
    expect(prep.target).toMatchObject({ kind: 'outline', expectedOutline: '' })
    expect(prep.sources.find((s) => s.key === 'chapter_outline')?.includedChars).toBe(0)
    const requestId = randomUUID()
    const done = terminal()
    runtime.start({ requestId, preparationId: prep.preparationId })
    const final = await done
    expect(final.type).toBe('completed')
    const outlineAfter = '你好，世界'
    saveText(chapterId, '第一章', docWith('正文'))
    testDb.db.update(schema.chapters).set({ outline: outlineAfter }).where(eq(schema.chapters.id, chapterId)).run()
    const applied = commitAiApplication(testDb.db, { generationId: requestId, afterFrom: null, afterTo: null }, 700)
    expect(applied.applicationState).toBe('applied')
    testDb.db.update(schema.chapters).set({ outline: '本章大纲：你好，世界\n后续补充' }).where(eq(schema.chapters.id, chapterId)).run()
    expect(applied.application?.canRevert).toBe(true)
    expect(() => prepareAiRevert(testDb.db, requestId)).toThrow(/修改/)
    testDb.db.update(schema.chapters).set({ outline: outlineAfter }).where(eq(schema.chapters.id, chapterId)).run()
    expect(prepareAiRevert(testDb.db, requestId).kind).toBe('outline')
    testDb.db.update(schema.chapters).set({ outline: '' }).where(eq(schema.chapters.id, chapterId)).run()
    expect(commitAiRevert(testDb.db, { generationId: requestId, restoredFrom: null, restoredTo: null }, 800).applicationState).toBe('reverted')
    expect(listAiHistory(testDb.db, workId)).toHaveLength(1)
    deleteAiHistory(testDb.db, requestId)
    expect(listAiHistory(testDb.db, workId)).toHaveLength(0)
    const secondId = randomUUID()
    testDb.db.insert(schema.aiGenerations).values({ id: secondId, workId, capability: 'names', providerName: 'local', model: 'ok', templateName: 't', templateText: 't', contextJson: '[]', contextChars: 0, contextLimit: 20000, templateChars: 1, instructionChars: 0, renderedPrompt: 'p', status: 'running', outputText: '', createdAt: 1, updatedAt: 1 }).run()
    recoverInterruptedAiGenerations(testDb.db, 900)
    const recovered = listAiHistory(testDb.db, workId)[0]!
    expect(recovered).toMatchObject({ id: secondId, status: 'failed', errorMessage: '应用上次退出，生成已中断。' })
    testDb.db.insert(schema.aiGenerations).values({ id: randomUUID(), workId: null, capability: 'names', providerName: 'local', model: 'ok', templateName: 't', templateText: 't', contextJson: '[]', contextChars: 0, contextLimit: 20000, templateChars: 1, instructionChars: 0, renderedPrompt: 'p', status: 'completed', outputText: '名字', createdAt: 2, updatedAt: 2 }).run()
    expect(listAiHistory(testDb.db, null)).toHaveLength(1)
    expect(clearAiHistory(testDb.db, null)).toEqual({ deleted: 1 })
    expect(listAiHistory(testDb.db, null)).toHaveLength(0)
    expect(provider.isActive).toBe(true)
    expect(JSON.stringify(listAiHistory(testDb.db, workId))).not.toContain(SECRET)
    runtime.dispose()
  })
})
