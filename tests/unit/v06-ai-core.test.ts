import { describe, expect, it } from 'vitest'
import {
  AI_ASSISTANT_CAPABILITIES,
  AI_CAPABILITIES,
  BUILTIN_AI_TEMPLATES,
  isAiAssistantCapability,
} from '@core/ai-templates'
import { inspectAiPromptTemplate, renderAiPromptTemplate, validateAiPromptTemplate } from '@core/ai-prompt'
import { AiSseParser, AiSseProtocolError, parseAiNonStreamJson } from '@core/ai-sse'
import { diffAiText, normalizeAiOutput } from '@core/ai-text'
import { docTextBetween, proseMirrorContentSize } from '@core/ai-target'
import { chatCompletionsUrl, validateAiBaseUrl } from '../../src/main/services/ai/providers'
import { streamAiChat } from '../../src/main/services/ai/client'
import { aiReasoningRequestFields, inspectAiReasoning } from '@core/ai-reasoning'
import { AI_PROVIDER_PRESETS, findAiProviderPresetByBaseUrl, getAiProviderPreset } from '@core/ai-provider-presets'
import type { PmDoc } from '@shared/types'

describe('v0.6 AI core', () => {
  it('keeps legacy built-ins readable, but exposes only five quick capabilities to the AI assistant', () => {
    expect(BUILTIN_AI_TEMPLATES).toHaveLength(7)
    expect(new Set(BUILTIN_AI_TEMPLATES.map((t) => t.capability))).toEqual(new Set(AI_CAPABILITIES))
    expect(AI_ASSISTANT_CAPABILITIES).toEqual(['continue', 'expand', 'condense', 'polish', 'names'])
    expect(AI_ASSISTANT_CAPABILITIES).not.toContain('chapter_outline')
    expect(AI_ASSISTANT_CAPABILITIES).not.toContain('chapter_body')
    expect(AI_CAPABILITIES).toContain('chapter_outline')
    expect(AI_CAPABILITIES).toContain('chapter_body')
    expect(isAiAssistantCapability('chapter_outline')).toBe(false)
    expect(isAiAssistantCapability('chapter_body')).toBe(false)
    for (const template of BUILTIN_AI_TEMPLATES) {
      expect(template.id).toBe(`builtin:${template.capability}`)
      expect(template.builtin).toBe(true)
      expect(validateAiPromptTemplate(template.promptText).valid).toBe(true)
    }
    // The legacy outline-to-body template stays available for old history/revert data only.
    const body = BUILTIN_AI_TEMPLATES.find((template) => template.capability === 'chapter_body')
    expect(body?.id).toBe('builtin:chapter_body')
    expect(body?.promptText).toContain('根据给出的章节大纲')
    expect(body?.promptText).toContain('完整正文')
  })

  it('validates unknown/malformed variables and expands once without recursion', () => {
    expect(validateAiPromptTemplate('写：{{context}}，要求：{{instruction}}').valid).toBe(true)
    expect(validateAiPromptTemplate('未知 {{mood}}').message).toContain('第 1 行')
    expect(validateAiPromptTemplate('未闭合 {{context').valid).toBe(false)
    const rendered = renderAiPromptTemplate('A {{context}} B {{context}} C {{instruction}}', {
      context: '字面量 {{work_title}}',
      instruction: '轻快',
    })
    expect(rendered).toBe('A 字面量 {{work_title}} B 字面量 {{work_title}} C 轻快')
    expect(inspectAiPromptTemplate('{{ Bad! }}').issues[0]?.message).toContain('格式不合法')
  })

  it('parses arbitrary SSE chunks, usage, role-only, comments and [DONE]', () => {
    const parser = new AiSseParser()
    const chunks = [
      ': keepalive\r\n\r\ndata: {"choices":[{"delta":{"role":"assistant"}}]}\r\n\r\n',
      'data: {"choices":[{"delta":{"content":"星"}}]}\n\n',
      'data: {"choices":[{"delta":{"content":"光✨"}}]}\n\n',
      'data: {"choices":[],"usage":{"prompt_tokens":5,"completion_tokens":2,"total_tokens":7}}\n\n',
      'data: [DONE]\n\n',
    ]
    let text = ''
    let usage = null
    for (const chunk of chunks) {
      for (let i = 0; i < chunk.length; i += 3) {
        const step = parser.feed(chunk.slice(i, i + 3))
        text += step.deltas.join('')
        if (step.usage !== null) usage = step.usage
      }
    }
    expect(text).toBe('星光✨')
    expect(usage).toEqual({ promptTokens: 5, completionTokens: 2, totalTokens: 7 })
    expect(parser.end().done).toBe(true)
    expect(parser.feed('data: {"choices":[{"delta":{"content":"later"}}]}').deltas).toEqual([])
  })

  it('accepts finish_reason without DONE and rejects truncated or malformed streams', () => {
    const complete = new AiSseParser()
    const step = complete.feed('data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}\n\n')
    expect(step.deltas).toEqual(['ok'])
    expect(complete.end().done).toBe(true)
    const cut = new AiSseParser()
    cut.feed('data: {"choices":[{"delta":{"content":"半"}}]}\n\n')
    expect(() => cut.end()).toThrow(AiSseProtocolError)
    expect(() => new AiSseParser().feed('data: not-json\n\n')).toThrow(AiSseProtocolError)
  })

  it('parses non-stream JSON and never exposes reasoning content', () => {
    expect(parseAiNonStreamJson(JSON.stringify({ choices: [{ message: { content: '好', reasoning_content: '秘密思考' }, finish_reason: 'stop' }], usage: { total_tokens: 9 } })).text).toBe('好')
    expect(() => parseAiNonStreamJson('not-json')).toThrow(AiSseProtocolError)
    const parser = new AiSseParser()
    expect(parser.feed('data: {"choices":[{"delta":{"reasoning_content":"内部"}}]}\n\n').deltas).toEqual([])
  })

  it('normalizes line endings only and builds bounded plain-text diffs', () => {
    expect(normalizeAiOutput('甲\r\n乙\r丙\n')).toBe('甲\n乙\n丙\n')
    const diff = diffAiText('春风拂面', '春风轻轻拂面')
    expect(diff.original.map((s) => [s.kind, s.text])).toEqual([['equal', '春风'], ['removed', ''], ['equal', '拂面']].filter((x) => x[0] !== 'removed'))
  })

  it('maps PM positions to saved text across paragraphs', () => {
    const doc: PmDoc = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: '开头' }] }, { type: 'paragraph', content: [{ type: 'text', text: '第二段' }] }] }
    expect(proseMirrorContentSize(doc)).toBe(9)
    expect(docTextBetween(doc, 1, 3)).toBe('开头')
    expect(docTextBetween(doc, 1, 4)).toBe('开头')
    expect(docTextBetween(doc, 1, 7)).toBe('开头\n第二')
    expect(docTextBetween(doc, 1, 9)).toBe('开头\n第二段')
    expect(docTextBetween(doc, 7, 7)).toBe('')
  })

  it('validates provider URLs and builds the chat completions endpoint', () => {
    expect(validateAiBaseUrl('https://api.example.com/v1')).toBe('https://api.example.com/v1')
    expect(validateAiBaseUrl('http://127.0.0.1:11434/v1')).toBe('http://127.0.0.1:11434/v1')
    expect(() => validateAiBaseUrl('http://api.example.com/v1')).toThrow(/HTTPS/)
    expect(() => validateAiBaseUrl('https://user:pass@example.com/v1')).toThrow(/用户名/)
    expect(() => validateAiBaseUrl('ftp://example.com')).toThrow(/http/)
    expect(chatCompletionsUrl('https://api.example.com/v1/')).toBe('https://api.example.com/v1/chat/completions')
    expect(chatCompletionsUrl('https://api.example.com/v1/chat/completions')).toBe('https://api.example.com/v1/chat/completions')
  })

  it('provides editable service presets with safe, unique Base URLs and model hints', () => {
    expect(AI_PROVIDER_PRESETS.length).toBeGreaterThanOrEqual(6)
    expect(new Set(AI_PROVIDER_PRESETS.map((p) => p.id)).size).toBe(AI_PROVIDER_PRESETS.length)
    for (const preset of AI_PROVIDER_PRESETS) {
      expect(validateAiBaseUrl(preset.baseUrl)).toBe(preset.baseUrl)
      expect(chatCompletionsUrl(preset.baseUrl)).toMatch(/chat\/completions$/u)
      expect(preset.label.trim().length).toBeGreaterThan(0)
      expect(preset.modelHint.trim().length).toBeGreaterThan(0)
    }
    expect(getAiProviderPreset('deepseek')?.baseUrl).toBe('https://api.deepseek.com/v1')
    expect(getAiProviderPreset('ollama')?.baseUrl).toBe('http://127.0.0.1:11434/v1')
    expect(findAiProviderPresetByBaseUrl('https://api.deepseek.com/v1/')?.id).toBe('deepseek')
    expect(findAiProviderPresetByBaseUrl('https://custom.example/v1')).toBeUndefined()
  })
})

describe('AI client raw SSE overhead', () => {
  it('accepts a valid reasoning model response whose per-chunk metadata exceeds the old 2 MiB transport cap', async () => {
    const frames: string[] = []
    frames.push('data: ' + JSON.stringify({ choices: [{ delta: { role: 'assistant', content: '', reasoning_content: null }, finish_reason: null }] }) + '\n\n')
    for (let index = 0; index < 1900; index += 1) {
      frames.push('data: ' + JSON.stringify({
        id: 'chunk-' + 'x'.repeat(1200), object: 'chat.completion.chunk', created: 1797916500, model: 'deepseek-flash', system_fingerprint: 'f'.repeat(300),
        choices: [{ index: 0, delta: { content: index === 1100 ? '你好世界' : '', reasoning_content: null }, logprobs: null, finish_reason: null }],
      }) + '\n\n')
    }
    frames.push('data: ' + JSON.stringify({ choices: [{ index: 0, delta: { content: '', reasoning_content: null }, finish_reason: 'stop' }], usage: { prompt_tokens: 10, completion_tokens: 20, total_tokens: 30 } }) + '\n\n')
    frames.push('data: [DONE]\n\n')
    const raw = frames.join('')
    expect(Buffer.byteLength(raw, 'utf8')).toBeGreaterThan(2 * 1024 * 1024)
    expect(Buffer.byteLength(raw, 'utf8')).toBeLessThan(32 * 1024 * 1024)
    const result = await streamAiChat(async () => new Response(raw, { status: 200, headers: { 'content-type': 'text/event-stream; charset=utf-8' } }), { id: 'p', name: 'probe', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-flash', apiKey: '' }, 'test', { signal: new AbortController().signal, onDelta: () => undefined })
    expect(result.outputText).toBe('你好世界')
    expect(result.usage.totalTokens).toBe(30)
  })

  it('sends DeepSeek thinking disabled only when the provider setting is off', async () => {
    const bodies: Array<Record<string, unknown>> = []
    const sse = 'data: ' + JSON.stringify({ choices: [{ delta: { content: '好' }, finish_reason: 'stop' }] }) + '\n\ndata: [DONE]\n\n'
    const fetchImpl = async (_url: string, init: RequestInit): Promise<Response> => {
      bodies.push(JSON.parse(String(init.body)) as Record<string, unknown>)
      return new Response(sse, { status: 200, headers: { 'content-type': 'text/event-stream; charset=utf-8' } })
    }
    const options = { signal: new AbortController().signal, onDelta: () => undefined }
    await streamAiChat(fetchImpl, { id: 'p', name: 'p', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-flash', apiKey: '', reasoningEnabled: false }, 'test', options)
    await streamAiChat(fetchImpl, { id: 'p', name: 'p', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-flash', apiKey: '', reasoningEnabled: true }, 'test', options)
    await streamAiChat(fetchImpl, { id: 'p', name: 'p', baseUrl: 'https://api.example.com/v1', model: 'other-model', apiKey: '', reasoningEnabled: false }, 'test', options)
    expect(bodies[0]?.thinking).toEqual({ type: 'disabled' })
    expect(bodies[1]?.thinking).toEqual({ type: 'enabled' })
    expect(bodies[2]).not.toHaveProperty('thinking')
    await streamAiChat(fetchImpl, { id: 'p', name: 'p', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-flash', apiKey: '', reasoningEnabled: true }, 'test', { ...options, responseFormat: 'json_object' })
    expect(bodies[3]?.response_format).toEqual({ type: 'json_object' })
  })

  it('maps reasoning on/off fields for every built-in provider family and marks forced-thinking models', () => {
    const deepseek = 'https://api.deepseek.com/v1'
    expect(aiReasoningRequestFields(deepseek, 'deepseek-flash', false)).toEqual({ thinking: { type: 'disabled' } })
    expect(aiReasoningRequestFields(deepseek, 'deepseek-flash', true)).toEqual({ thinking: { type: 'enabled' } })
    expect(inspectAiReasoning(deepseek, 'deepseek-reasoner').mode).toBe('forced')

    const dashscope = 'https://dashscope.aliyuncs.com/compatible-mode/v1'
    expect(aiReasoningRequestFields(dashscope, 'qwen-plus', false)).toEqual({ enable_thinking: false })
    expect(aiReasoningRequestFields(dashscope, 'qwen3.6-plus', true)).toEqual({ enable_thinking: true })
    expect(aiReasoningRequestFields(dashscope, 'qwen-plus-2025-04-28', false)).toEqual({ enable_thinking: false })
    expect(aiReasoningRequestFields(dashscope, 'qwen3-235b-a22b-thinking-2507', false)).toEqual({})
    expect(inspectAiReasoning(dashscope, 'qwen3-235b-a22b-thinking-2507').mode).toBe('forced')

    const moonshot = 'https://api.moonshot.cn/v1'
    expect(aiReasoningRequestFields(moonshot, 'kimi-k2.6', false)).toEqual({ thinking: { type: 'disabled' } })
    expect(aiReasoningRequestFields(moonshot, 'kimi-k3', false)).toEqual({})
    expect(inspectAiReasoning(moonshot, 'kimi-k3').mode).toBe('forced')
    expect(aiReasoningRequestFields(moonshot, 'moonshot-v1-8k', false)).toEqual({})

    const zhipu = 'https://open.bigmodel.cn/api/paas/v4'
    expect(aiReasoningRequestFields(zhipu, 'glm-4.6', false)).toEqual({ thinking: { type: 'disabled' } })
    expect(aiReasoningRequestFields(zhipu, 'glm-5.2', true)).toEqual({ thinking: { type: 'enabled' } })
    expect(aiReasoningRequestFields(zhipu, 'glm-5.3', false)).toEqual({})
    expect(inspectAiReasoning(zhipu, 'glm-5.3').mode).toBe('forced')

    const siliconflow = 'https://api.siliconflow.cn/v1'
    expect(aiReasoningRequestFields(siliconflow, 'Qwen/Qwen3-32B', false)).toEqual({ enable_thinking: false })
    expect(aiReasoningRequestFields(siliconflow, 'deepseek-ai/DeepSeek-V3.2', false)).toEqual({ enable_thinking: false })
    expect(aiReasoningRequestFields(siliconflow, 'Qwen/Qwen3-235B-A22B-Thinking-2507', false)).toEqual({})
    expect(inspectAiReasoning(siliconflow, 'Qwen/Qwen3-235B-A22B-Thinking-2507').mode).toBe('forced')

    const openrouter = 'https://openrouter.ai/api/v1'
    expect(aiReasoningRequestFields(openrouter, 'x-ai/grok-4', false)).toEqual({ reasoning: { enabled: false } })
    expect(aiReasoningRequestFields(openrouter, 'x-ai/grok-4', true)).toEqual({ reasoning: { enabled: true } })

    const openai = 'https://api.openai.com/v1'
    expect(aiReasoningRequestFields(openai, 'gpt-5.1', false)).toEqual({ reasoning_effort: 'none' })
    expect(aiReasoningRequestFields(openai, 'gpt-5.1', true)).toEqual({ reasoning_effort: 'medium' })
    expect(aiReasoningRequestFields(openai, 'o3', false)).toEqual({})
    expect(inspectAiReasoning(openai, 'o3').mode).toBe('forced')

    const ollama = 'http://127.0.0.1:11434/v1'
    expect(aiReasoningRequestFields(ollama, 'qwen3:8b', false)).toEqual({ reasoning_effort: 'none' })
    expect(aiReasoningRequestFields(ollama, 'qwen3:8b', true)).toEqual({ reasoning_effort: 'medium' })
    expect(aiReasoningRequestFields('https://custom.example/v1', 'mystery-model', false)).toEqual({})
  })
})
