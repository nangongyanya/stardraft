/**
 * Provider-specific ways to request thinking on/off through an
 * OpenAI-compatible Chat Completions endpoint.
 *
 * Sources checked 2026-12-22:
 * - DeepSeek: thinking.type enabled/disabled
 * - Alibaba Bailian/Qwen: enable_thinking true/false for hybrid models
 * - Moonshot Kimi: thinking.type for K2.6; K3/K2.7 Code always think
 * - Zhipu GLM: thinking.type for GLM-4.5..5.2; GLM-5.3/5.4 always think
 * - OpenRouter: reasoning.enabled
 * - SiliconFlow: enable_thinking for the models documented as hybrid
 * - OpenAI: reasoning_effort none/medium for GPT-5.1+; o-series/GPT-5 can't fully disable
 * - Ollama: reasoning_effort none/medium (model support still depends on the installed model)
 */

export type AiReasoningMode = 'supported' | 'forced' | 'none' | 'unknown'

export interface AiReasoningControl {
  mode: AiReasoningMode
  vendor: string
  hint: string
}

function modelTail(model: string): string {
  return model.trim().toLowerCase().split('/').pop()?.replace(/:latest$/u, '') ?? ''
}

function providerHost(baseUrl: string): { host: string; port: string } {
  try {
    const url = new URL(baseUrl)
    return { host: url.hostname.toLowerCase(), port: url.port }
  } catch {
    return { host: '', port: '' }
  }
}

function deepSeekControl(tail: string): AiReasoningControl {
  if (/^deepseek-reasoner$/u.test(tail)) return { mode: 'forced', vendor: 'deepseek', hint: '旧版 deepseek-reasoner 为纯思考模型' }
  if (/^deepseek(?:[-.]|$)/u.test(tail)) return { mode: 'supported', vendor: 'deepseek', hint: 'DeepSeek 模型支持「思考模式」开关' }
  return { mode: 'unknown', vendor: 'deepseek', hint: '暂未收录该 DeepSeek 模型' }
}

/** Classify whether the selected provider/model can have reasoning switched off. */
export function inspectAiReasoning(baseUrl: string, model: string): AiReasoningControl {
  const { host, port } = providerHost(baseUrl)
  const tail = modelTail(model)

  if (host === 'api.deepseek.com' || host.endsWith('.deepseek.com')) return deepSeekControl(tail)
  if (host.includes('dashscope')) {
    if (/^(?:.*thinking|qwq(?:[-.]|$)|qvq(?:[-.]|$)|glm-5\.[34](?:[-.]|$)|kimi-k2\.7(?:[-.]|$))/u.test(tail)) {
      return { mode: 'forced', vendor: 'dashscope', hint: '该百炼模型为纯思考模型' }
    }
    if (/^(?:qwen(?:[-.](?:plus|flash|max|turbo)|[34](?:[.-]|$))|deepseek-v4|kimi-k3(?:\.1)?(?:[-.]|$)|glm-(?:4\.[67]|5(?:\.[12])?)(?:[-.]|$))/u.test(tail)) {
      return { mode: 'supported', vendor: 'dashscope', hint: '该百炼混合思考模型支持「思考模式」开关' }
    }
    return { mode: 'unknown', vendor: 'dashscope', hint: '暂未收录该百炼模型' }
  }
  if (host.includes('moonshot') || host.includes('kimi')) {
    if (/^kimi-k3(?:[.-]|$)/u.test(tail) || /^kimi-k2\.7(?:[.-]|$)/u.test(tail)) {
      return { mode: 'forced', vendor: 'moonshot', hint: 'Kimi K3 系列与 K2.7 Code 为强制思考模型' }
    }
    if (/^kimi-k2\.(?:5|6)(?:[.-]|$)/u.test(tail)) return { mode: 'supported', vendor: 'moonshot', hint: 'Kimi K2.5 / K2.6 支持「思考模式」开关' }
    if (/^moonshot-v1(?:[.-]|$)/u.test(tail)) return { mode: 'none', vendor: 'moonshot', hint: 'moonshot-v1 系列不是思考模型' }
    return { mode: 'unknown', vendor: 'moonshot', hint: '暂未收录该 Kimi 模型' }
  }
  if (host.includes('bigmodel.cn') || host.endsWith('.z.ai') || host === 'api.z.ai') {
    if (/^glm-(?:5\.3|5\.4)(?:$|[-.])/u.test(tail)) return { mode: 'forced', vendor: 'zhipu', hint: 'GLM-5.3 / 5.4 系列为强制思考模型' }
    if (/^glm-(?:4\.[5-9][a-z]?|5(?:\.[012])?[a-z]?)(?:$|[-.])/u.test(tail)) return { mode: 'supported', vendor: 'zhipu', hint: 'GLM-4.5 至 GLM-5.2 支持「思考模式」开关' }
    if (/^glm-(?:4|z1)(?:$|[-.])/u.test(tail)) return { mode: 'unknown', vendor: 'zhipu', hint: '暂未确认该 GLM 模型能否切换思考' }
    return { mode: 'unknown', vendor: 'zhipu', hint: '暂未收录该智谱模型' }
  }
  if (host.includes('siliconflow')) {
    if (/thinking|(?:^|-)(?:r1|qwq|qvq)(?:$|[-.])|^glm-z1/u.test(tail)) return { mode: 'forced', vendor: 'siliconflow', hint: '该模型为纯思考模型' }
    if (
      (/^qwen3-(?:8b|14b|32b|30b-a3b|235b-a22b)(?:$|[-.])/u.test(tail) && !/instruct/u.test(tail)) ||
      /^hunyuan-a13b-instruct$/u.test(tail) ||
      /^glm-(?:4\.[56]v|5v-turbo)$/u.test(tail) ||
      /^deepseek-v(?:3\.[12]|4)(?:$|[-.])/u.test(tail)
    ) return { mode: 'supported', vendor: 'siliconflow', hint: '该混合思考模型支持「思考模式」开关' }
    if (/^(?:qwen2|meta-llama|gemma|deepseek-v3$|deepseek-vl)/u.test(tail)) return { mode: 'none', vendor: 'siliconflow', hint: '当前模型不是思考模型' }
    return { mode: 'unknown', vendor: 'siliconflow', hint: '暂未收录该 SiliconFlow 模型' }
  }
  if (host.includes('openrouter.ai')) return { mode: 'supported', vendor: 'openrouter', hint: '支持「推理」开关，底层模型是否真的停止思考由路由决定' }
  if (host === 'api.openai.com' || host.endsWith('.openai.com')) {
    if (/^gpt-5\.(?:[1-9]\d*)(?:$|[-.])/u.test(tail) || /^gpt-[6-9](?:$|[-.])/u.test(tail)) {
      return { mode: 'supported', vendor: 'openai', hint: 'GPT-5.1 及以上支持「推理强度」开关' }
    }
    if (/^(?:o[1-9](?:[-.]|$)|gpt-5(?:$|[-.]))/u.test(tail)) return { mode: 'forced', vendor: 'openai', hint: '该推理模型只能调低思考强度' }
    if (/^gpt-(?:3\.5|4)/u.test(tail)) return { mode: 'none', vendor: 'openai', hint: '该模型不是推理模型' }
    return { mode: 'unknown', vendor: 'openai', hint: '暂未收录该 OpenAI 模型' }
  }
  if ((host === '127.0.0.1' || host === 'localhost' || host === '::1' || host === '[::1]') && port === '11434') {
    return { mode: 'supported', vendor: 'ollama', hint: '支持「推理强度」开关，能否生效取决于本机已安装模型' }
  }
  if (host.includes('ollama')) return { mode: 'supported', vendor: 'ollama', hint: '支持「推理强度」开关，能否生效取决于本机已安装模型' }
  // Custom proxies of DeepSeek often still accept the native thinking.type switch.
  if (/^deepseek(?:[-.]|$)/u.test(tail)) return deepSeekControl(tail)
  return { mode: 'unknown', vendor: 'unknown', hint: '暂未收录当前服务商或模型' }
}

/** Extra Chat Completions request fields for the selected provider/model. */
export function aiReasoningRequestFields(baseUrl: string, model: string, enabled: boolean): Record<string, unknown> {
  const control = inspectAiReasoning(baseUrl, model)
  if (control.mode !== 'supported') return {}
  switch (control.vendor) {
    case 'deepseek':
    case 'moonshot':
    case 'zhipu':
      return { thinking: { type: enabled ? 'enabled' : 'disabled' } }
    case 'dashscope':
    case 'siliconflow':
      return { enable_thinking: enabled }
    case 'openrouter':
      return { reasoning: { enabled } }
    case 'openai':
    case 'ollama':
      return { reasoning_effort: enabled ? 'medium' : 'none' }
    default:
      return {}
  }
}
