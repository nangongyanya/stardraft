# v0.6 测试报告 — AI 辅助

**版本：** v0.6 / 0.6.0  
**日期：** 2026-12-20  
**阶段：** Stage 4 — 测试设计与实现  
**状态：** 自动化、性能与关键边界验证通过；待真实服务/项目所有者人工验收与 v0.6 打包

## 一、最终执行结果

| 门控 | 结果 |
|---|---|
| `pnpm typecheck` | 通过（node + web，exit 0） |
| `pnpm lint` | 通过（exit 0） |
| `pnpm test:coverage` | 27 个文件通过、4 个条件性能文件跳过；**200 passed / 8 skipped**；总行覆盖 **87.24%**（3222 / 3693），语句 82.19%，函数 91.36%，分支 67.08% |
| `STARDRAFT_PERF=1 pnpm test` | **31 个文件、207 / 207 通过**（含 v0.3/v0.4/v0.5 旧基准及 v0.6 新增 2 条） |
| `pnpm build` | 通过；renderer CSS 103.62 kB、JS 2,459.11 kB；版本 `0.6.0` |
| `pnpm test:e2e` | **32 / 32 通过**（旧 28 条回归 + v0.6 新增 4 条综合场景） |
| 实网模型 / 人工验收 | **未执行**；使用本机 fake OpenAI 兼容服务，不能替代真实服务商与人工验收 |
| v0.6 NSIS 安装包 | 未打包 |

## 二、v0.6 性能实测（`STARDRAFT_PERF=1`，当前 Windows 参考机）

| 基准 | 实测 | 目标 | 结论 |
|---|---|---|---|
| 约 200 条历史记录（含 18,000 字长结果、部分失败记录）列表 | 194.0ms | 本地交互 ≤300ms | 通过（service 层实测） |
| 打开一条长历史详情 | 2.1ms | 本地交互 ≤300ms | 通过 |
| 60,000 字章节、光标窗口截取到 50,000 上下文后 prepare | 16.5ms；contextChars=50,000、truncated=true | 大上下文准备 ≤300ms | 通过（纯 service 实测） |

说明：以上是当前参考机单次结果；renderer 绘制耗时未单独计时。SSE 大流事件循环心跳未另列基准。v0.3/v0.4/v0.5 旧性能回归本次全部通过。

## 三、新增自动化覆盖

- `tests/unit/v06-ai-core.test.ts`（8 条）：六内置模板、变量白名单/单遍展开/未知或畸形变量、SSE 任意分片/注释/role-only/usage/`[DONE]`/finish_reason/断流/非法 JSON、reasoning_content 忽略、非流 JSON、换行规范化、纯文本 diff、ProseMirror 位置与多段映射、URL 安全与 `/chat/completions`。
- `tests/integration/v06-ai.test.ts`（8 条，真实临时 SQLite + 本机 HTTP fake）：假 cipher 可逆但 DB 不含明文 Key、留空保留密钥、当前/删除不自动切换、远程缺 Key/HTTP 拒绝；模板内置只读/自定义 CRUD/未知变量拒绝；prepare 无请求、SSE 增量只发一次请求、完成记录输出与 token/usage；取消中止 socket 且保存 partial cancelled、重复取消 false、未终态不应用；401 与非法流映射 failed 脱敏不重试；保存文本变化后旧 preparation stale 不请求；应用前校验保存的 PM 文本、错误范围拒绝、applied→回退→不可重复；目标被后续修改后回退拒绝；大纲应用/回退、历史删除/清空、running 启动恢复 interrupted、未关联作品 bucket。
- `tests/integration/v06-perf.test.ts`（2 条，条件运行）：见 §二。
- `tests/e2e/v06.spec.ts`（4 条综合，Electron 真进程 + 真 `safeStorage` + 本机 fake SSE）：
  1. 服务商配置保存/测试连接/保存后 Key 不回显；作品库 AI 起名输出但不写稿；作品内润色差异预览、替换原选区并保存、**Ctrl+Z 恢复**；第二次应用后从历史「撤销本次应用」恢复原文；章节大纲生成并只写当前章大纲。
  2. 扩写选区→差异→替换→Ctrl+Z 恢复；全选缩写→替换；续写点击开始后 fake 服务延时流，点取消后显示“已取消 · 不完整”、只可复制已接收部分不能插入，请求 count 恒为 1（无自动重试）。
  3. Prompt 模板复制内置→改名/改能力→未知变量拒绝→合法保存→自定义模板出现；修改未保存触发窗口关闭守卫，取消保留输入，关闭 AI 助手触发表单放弃确认。
  4. 跨章节历史回退：章节一润色应用，新建章节二保存不同正文；从历史撤销应用时自动切回章节一并恢复原文，章节二内容保留不被覆盖。另在同一综合场景中验证章节大纲写入后原生 **Ctrl+Z 恢复为空**，再次写入后从历史回退为空。
- 旧 v0.1–v0.5 全部 Vitest 与 28 条 E2E 继续通过。

## 四、实现摘要

- `drizzle/0006_v06_ai.sql` 四表：`ai_providers`（`api_key_ciphertext` BLOB，无明文列）、`ai_prompt_templates`、`ai_generations`、`ai_generation_applications`；内部 `aiActiveProviderId`，启动/恢复时中断生成标 failed interrupted。
- `src/core/ai-{templates,prompt,sse,text,target}.ts`：纯模板/变量/SSE/文本差异/PM 位置。
- `src/main/services/ai/{cipher,providers,templates,context,client,generation,history,apply}.ts`：无新依赖，生产 `safeStorage`/`net.fetch`，测试注入 cipher/fetch；SSE 增量、取消中止、超时/响应上限、脱敏错误、无自动重试；历史 200 裁剪；主进程 commit/revert 校验保存结果。
- shared/preload/IPC：AI typed 方法、invoke 白名单、`ai:event` 订阅、权限检查沿用；主进程每窗口 `AiRuntime` 生命周期。
- Renderer `AiAssistantDialog.tsx` 三页签、服务商配置/模板编辑、上下文与摘要、流式预览/取消、差异与操作映射、历史详情/回退；`ChapterEditor.applyAiText/matchesAiTarget`、`OutlineView.applyAiOutline`；Library/Workspace 入口与 AI dirty 窗口守卫。

## 五、仍未覆盖/必须保留的风险

1. **真实服务商/人工验收未做**：仅本机 fake SSE/JSON；不同真实 OpenAI 兼容服务的代理、证书、usage 字段、模型输出质量与控流细节未验证。真实 Key 验收由项目所有者提供。
2. **大纲删除回退后的再次撤销**：E2E 已证明大纲写入后原生 Ctrl+Z 清空、历史回退清空及跨章节正文回退；历史回退清空空大纲走 input 事件回退路径，该次回退之后再次 Ctrl+Z 的行为未验证。
3. **上下文边界 E2E**：上下文上限/“仅保留光标附近”由集成 service 测试覆盖截取 50k；UI 超限警告、确认截取按钮未单独 E2E；取消/401/429/超时在 fake 集成覆盖，非实网。
4. **性能仅 service 层两项**：renderer 渲染、长流 CPU/事件循环心跳未基准；不得把 service 数字当 UI 总耗时保证。
5. 未制作 v0.6 NSIS 安装包，未做打包启动验证；v0.5 人工验收仍未记录；未提交 git。

## 六、结论

v0.6 的实现、迁移、安全加密、流式/取消、历史/应用/回退主路径及自动化验证已完成。最终自动化证据：typecheck/lint/build 通过；常规 Vitest **200 passed / 8 skipped**，性能开启 **207 / 207**；行覆盖 **87.24%**；E2E **32 / 32**；v0.6 两项性能基准实测达标。
v0.6 补充：服务商配置提供 DeepSeek、通义千问（阿里云百炼）、月之暗面 Kimi、智谱 GLM、硅基流动 SiliconFlow、OpenAI、OpenRouter、Ollama（本机）八个预设；选择即补全配置名/Base URL，模型名仅显示参考占位，可随时改为自定义地址。单测验证每个预设 URL 通过现有 HTTPS/loopback 安全校验且能构建 `/chat/completions` 端点；E2E 验证选择 DeepSeek、Ollama 后自动补填与提示。预设不含账号/密钥、不发起网络。

**仍不能宣称内部试用就绪**：真实服务与项目所有者人工验收未执行，安装包未制作；§五列出的少数残余边界尚未覆盖。Stage 4 的实现、自动化、性能与人工验收准备已完成，请按 [PRD](./prd.md)、[design](./design.md) 与本报告 §五进行人工验收。
