export interface AiProviderPreset {
  id: string
  label: string
  baseUrl: string
  modelHint: string
  note?: string
}

/**
 * Convenience presets only: they prefill the display name and OpenAI-compatible
 * Base URL. They are not accounts, do not include secrets, and never trigger a
 * network request. Users may edit or replace the address with any compatible
 * endpoint.
 */
export const AI_PROVIDER_PRESETS: readonly AiProviderPreset[] = [
  {
    id: 'deepseek',
    label: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1',
    modelHint: '例如 deepseek-chat',
  },
  {
    id: 'dashscope',
    label: '通义千问（阿里云百炼）',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    modelHint: '例如 qwen-plus',
  },
  {
    id: 'moonshot',
    label: '月之暗面 Kimi',
    baseUrl: 'https://api.moonshot.cn/v1',
    modelHint: '例如 moonshot-v1-8k',
  },
  {
    id: 'zhipu',
    label: '智谱 GLM',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    modelHint: '例如 glm-4-flash',
  },
  {
    id: 'siliconflow',
    label: '硅基流动 SiliconFlow',
    baseUrl: 'https://api.siliconflow.cn/v1',
    modelHint: '填写该平台提供的模型 ID',
  },
  {
    id: 'openai',
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    modelHint: '填写账号可用的模型名',
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    modelHint: '填写 OpenRouter 的模型 ID',
  },
  {
    id: 'ollama',
    label: 'Ollama（本机）',
    baseUrl: 'http://127.0.0.1:11434/v1',
    modelHint: '例如 qwen2.5:7b',
    note: '本机运行，仅本机回环允许 http；API Key 可留空，需先启动 Ollama 服务。',
  },
]

export function getAiProviderPreset(id: string): AiProviderPreset | undefined {
  return AI_PROVIDER_PRESETS.find((preset) => preset.id === id)
}

export function findAiProviderPresetByBaseUrl(baseUrl: string): AiProviderPreset | undefined {
  const normalized = baseUrl.trim().replace(/\/+$/u, '')
  return AI_PROVIDER_PRESETS.find((preset) => preset.baseUrl.replace(/\/+$/u, '') === normalized)
}
