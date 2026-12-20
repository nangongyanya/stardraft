import { randomUUID } from 'node:crypto'
import { performance } from 'node:perf_hooks'
import { describe, expect, it } from 'vitest'
import * as schema from '../../src/main/db/schema'
import { createWork } from '../../src/main/services/works'
import { saveDraft } from '../../src/main/services/chapters'
import { saveAiProvider } from '../../src/main/services/ai/providers'
import type { SecretCipher } from '../../src/main/services/ai/cipher'
import { AiRuntime } from '../../src/main/services/ai/generation'
import { getAiHistoryDetail, listAiHistory } from '../../src/main/services/ai/history'
import { createTestDatabase } from './helpers'

class PerfCipher implements SecretCipher {
  isAvailable(): boolean { return true }
  encryptString(plain: string): Buffer { return Buffer.from(plain, 'utf8') }
  decryptString(blob: Buffer): string { return blob.toString('utf8') }
}

function round(value: number): number { return Math.round(value * 10) / 10 }

describe.skipIf(process.env.STARDRAFT_PERF !== '1')('v0.6 performance baseline (STARDRAFT_PERF=1)', () => {
  it('lists and opens 200 history records with long outputs within 300ms', () => {
    const testDb = createTestDatabase()
    try {
      const tree = createWork(testDb.db, { title: '历史性能', genre: null, synopsis: '', targetWords: null }, 1)
      const longText = '这是保留的历史结果。'.repeat(1800)
      testDb.db.transaction((tx) => {
        for (let index = 0; index < 200; index += 1) {
          tx.insert(schema.aiGenerations).values({
            id: randomUUID(), workId: tree.work.id, chapterId: tree.activeChapterId, chapterTitle: '第一章', capability: index % 2 === 0 ? 'polish' : 'chapter_outline', providerName: '性能服务', model: 'perf-model', templateId: 'builtin:polish', templateName: '润色选区', templateText: '请润色 {{context}}', instruction: '', contextJson: JSON.stringify([{ key: 'selection', label: '当前选区', rawChars: 1000, includedChars: 1000, truncated: false }]), contextChars: 1000, contextLimit: 12000, templateChars: 16, instructionChars: 0, renderedPrompt: `请求 ${index}`, status: index % 7 === 0 ? 'failed' : 'completed', outputText: index % 7 === 0 ? '' : longText, usagePromptTokens: 20, usageCompletionTokens: 30, usageTotalTokens: 50, errorCode: index % 7 === 0 ? 'network' : null, errorMessage: index % 7 === 0 ? '网络失败（脱敏）' : null, createdAt: 1000 + index, updatedAt: 2000 + index, completedAt: index % 7 === 0 ? null : 3000 + index,
          }).run()
        }
      })
      const listStart = performance.now()
      const list = listAiHistory(testDb.db, tree.work.id)
      const listMs = performance.now() - listStart
      expect(list).toHaveLength(200)
      const detailStart = performance.now()
      const detail = getAiHistoryDetail(testDb.db, list.find((item) => item.status === 'completed')!.id)
      const detailMs = performance.now() - detailStart
      console.log(JSON.stringify({ benchmark: 'v0.6 history 200 long outputs', listMs: round(listMs), detailMs: round(detailMs), outputChars: detail.outputChars }))
      expect(detail.outputChars).toBeGreaterThan(10000)
      expect(listMs).toBeLessThan(300)
      expect(detailMs).toBeLessThan(300)
    } finally {
      testDb.close()
    }
  })

  it('prepares a 60k-character chapter with cursor-window truncation to 50k within 300ms', () => {
    const testDb = createTestDatabase()
    try {
      const tree = createWork(testDb.db, { title: '上下文性能', genre: null, synopsis: '', targetWords: null }, 1)
      const chapterId = tree.activeChapterId!
      const text = '春风穿过山谷，远处的钟声回荡。'.repeat(4000)
      saveDraft(testDb.db, { chapterId, title: '第一章', content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] } }, 2)
      saveAiProvider(testDb.db, { name: '性能服务', baseUrl: 'http://127.0.0.1:1/v1', model: 'perf' }, 3, new PerfCipher())
      const runtime = new AiRuntime(testDb.db, { cipher: new PerfCipher(), send: () => undefined, fetchImpl: async () => { throw new Error('prepare must not fetch') } })
      const cursor = 1 + Math.floor(text.length / 2)
      const start = performance.now()
      const prepared = runtime.prepare({ capability: 'continue', templateId: 'builtin:continue', workId: tree.work.id, chapterId, selection: { from: cursor, to: cursor }, instruction: '', sourceKeys: ['chapter'], limitChars: 50000, truncate: 'cursor-window' })
      const prepareMs = performance.now() - start
      console.log(JSON.stringify({ benchmark: 'v0.6 prepare 60k chapter / 50k cursor-window', prepareMs: round(prepareMs), contextChars: prepared.contextChars, truncated: prepared.truncated }))
      expect(prepared.canStart).toBe(true)
      expect(prepared.truncated).toBe(true)
      expect(prepared.contextChars).toBeLessThanOrEqual(50000)
      expect(prepareMs).toBeLessThan(300)
      runtime.dispose()
    } finally {
      testDb.close()
    }
  })
})
