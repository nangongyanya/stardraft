# AI 服务商推理模式兼容表

**日期：** 2026-12-22  
**范围：** 本项目内置服务商预设（DeepSeek、通义千问百炼、Kimi、智谱 GLM、SiliconFlow、OpenAI、OpenRouter、Ollama）在 OpenAI 兼容 Chat Completions 接口下的推理开关。预设只提供示例模型名，用户可填写任意可用模型；实际支持范围仍以服务商当时文档和所选模型为准。

> 结论：**不能只对 DeepSeek 发送关闭参数**。不同服务商/模型族的字段不同；还有部分「仅思考/强制思考」模型无法关闭。应用按服务商 + 模型名识别后发送对应字段；无法关闭的模型在配置界面禁用开关并提示。

## 服务商与模型族

| 内置预设 | 支持/默认推理的模型示例 | 关闭参数 | 本项目处理 |
|---|---|---|---|
| DeepSeek | `deepseek-flash`、`deepseek-v4-pro` 等当前 API 模型；旧 `deepseek-reasoner` 为仅推理 | `thinking: { "type": "disabled" }`；开启用 `enabled` | 已支持；旧 `deepseek-reasoner` 标记为强制推理 |
| 通义千问（阿里云百炼） | `qwen-plus`、`qwen3.6-plus`、`qwen3.5/3.7/3.8`、`qwen4` 等混合思考模型；部分 `kimi-k3.1-pro`、`deepseek-v4-pro`（百炼部署） | `enable_thinking: false`；开启 `true` | 已支持混合思考模型；`*-thinking`、`qwq/qvq`、GLM-5.3/5.4、Kimi-K2.7-Code 等标记为强制推理 |
| 月之暗面 Kimi | `kimi-k2.5`、`kimi-k2.6`；K3 系列、K2.7 Code 为强制思考 | `thinking: { "type": "disabled" }` / `enabled`（K2.6） | 已支持 K2.5/K2.6；K3 与 K2.7 Code 标记为强制推理；`moonshot-v1` 非推理 |
| 智谱 GLM | GLM-4.5、4.6、4.7、GLM-5、5.1、5.2 系列的思考/混合模型 | `thinking: { "type": "disabled" }` / `enabled` | 已支持 GLM-4.5 至 GLM-5.2；GLM-5.3/5.3-Flash/5.3-FlashX/5.4 不支持关闭，标记为强制推理 |
| SiliconFlow（硅基流动） | Qwen3-8B/14B/32B/30B-A3B/235B-A22B 等混合模型、Hunyuan-A13B-Instruct、GLM-4.5V/4.6V/5V-Turbo、DeepSeek-V3.1/V3.2/V4 | `enable_thinking: false` / `true` | 已支持文档明确列出的混合模型；带 `Thinking` / R1 / QwQ / QvQ / GLM-Z1 的模型标记为强制推理 |
| OpenRouter | 路由的 OpenAI/Anthropic/xAI 等推理模型（是否可关由其上游决定） | `reasoning: { "enabled": false }` / `true` | 已支持发送；上游若始终思考，仍可能输出推理，界面说明此限制 |
| OpenAI | GPT-5.1 及更高版本可设 `reasoning_effort: "none"`；旧 GPT-5/o 系列不能完全关闭 | `reasoning_effort: "none"` / `"medium"` | 已支持 GPT-5.1+；旧 GPT-5、o 系列标记为仅能降低强度、不能彻底关闭 |
| Ollama（本机） | Qwen3、DeepSeek-R1、GPT-OSS 等本机模型（取决于已安装模型） | OpenAI 兼容接口使用 `reasoning_effort: "none"` / `"medium"` | 已对本地 `11434` 端口的 Ollama 支持；模型具体支持范围以本机 `/api/show` 为准 |

## 参数来源（2026-12-22 核查）

- DeepSeek 思考模式：<https://api-docs.deepseek.com/zh-cn/guides/thinking_mode/> — OpenAI 格式 `thinking.type = enabled | disabled`。
- 阿里云百炼深度思考：<https://help.aliyun.com/zh/model-studio/deep-thinking> — 混合思考模型用 `enable_thinking: false` 关闭；仅思考模式模型无法关闭。
- Kimi Chat Completions：<https://platform.kimi.com/docs/api/chat> — K2.6 支持 `thinking.type = disabled`；K3 系列始终思考；K2.7 Code 只接受 enabled。
- 智谱深度思考：<https://docs.bigmodel.cn/cn/guide/capabilities/thinking> — GLM-4.5 起支持 `thinking.type`；GLM-5.3/5.4 不支持 disabled。
- SiliconFlow Chat Completions：<https://docs.siliconflow.com/en/api-reference/chat-completions/chat-completions> — 列出的模型支持 `enable_thinking`；思考模型使用 `thinking_budget`。
- OpenRouter Reasoning Tokens：<https://openrouter.ai/docs/guides/best-practices/reasoning-tokens> — `reasoning.enabled` 控制开关。
- OpenAI reasoning effort：<https://help.openai.com/en/articles/5072518-controlling-the-length-of-openai-model-responses> — `reasoning_effort: none` 支持范围随模型不同。
- Ollama Thinking：<https://ollama.com/blog/thinking> 与 OpenAI 兼容文档 — 支持 `reasoning_effort`/`reasoning.effort`，具体模型以 `/api/show` 为准。

## 应用行为与验证

- 服务商配置中的「开启对话推理」默认开启；开启时对已识别的可切换模型发送显式启用字段（其中 OpenAI/Ollama 使用 `medium` 推理强度），关闭时发送对应关闭字段。
- 界面文案只显示中文别称（思考模式 / 推理 / 推理强度），不直接暴露参数名；实际请求字段仍按上表发送。识别依据是 Base URL 主机名加模型名，不做联网能力探测。
- 仅思考/强制思考模型：开关禁用并显示原因；未识别服务商/模型：不发送专属字段并提示关闭可能不生效。
- 由于没有各家服务商密钥，本次仅用单元测试验证请求体映射矩阵（`tests/unit/v06-ai-core.test.ts`），未实际调用千问/Kimi/智谱/SiliconFlow/OpenAI/OpenRouter/Ollama；DeepSeek 的真实模型链路已在 `deepseek-flash` 上实跑过。
- 服务商可能更新模型清单和参数；如遇 400 参数错误，请核对所选模型是否支持对应思考字段，并在配置中关闭/开启该开关对比。
