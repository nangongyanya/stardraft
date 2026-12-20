# v0.6 技术方案 — AI 辅助

> 星尘手稿（Stardraft）· 自备 OpenAI 兼容服务，单次、可控、可回退的辅助创作

**版本：** v0.6  
**更新：** 2026-12-20  
**阶段：** Stage 3 — 技术方案  
**状态：** 已确认（2026-12-20，Rimon）

**输入：** [v0.6 PRD](./prd.md)（已确认）· [v0.6 design](./design.md)（已评审通过）· [v0.5 tech](../v0.5/tech.md) · [DATABASE](../DATABASE.md) · [TECH_STACK](../specs/TECH_STACK.md) · [TEST_STANDARDS](../specs/TEST_STANDARDS.md)

---

## 一、目标与不可变约束

1. **只在显式动作时联网。** 只有用户点击「测试连接」「开始生成」才从主进程发出一次 HTTP 请求；取消只中止在途请求。启动、打开面板、保存配置、准备摘要、读历史、普通写作/自动保存均不产生 AI 请求。没有自动重试、后台队列、自动重选模型或批量循环。
2. **秘密只在主进程。** API Key 用 Electron `safeStorage` 加密后以 BLOB 存 SQLite；渲染层只写新值、读不到已保存值/密文；日志、错误、历史、测试快照不出现明文 Key、Authorization 头或原始响应体。
3. **主进程是唯一外连者。** 渲染层继续 `sandbox/contextIsolation`、CSP `connect-src 'none'`；只通过白名单 typed IPC 传业务请求。生成/测试请求的 URL、模型与 Key 从主进程存储加载；渲染层不能指定任意 URL、头或请求体。
4. **先预览、再应用；任何自动路径都不写稿。** 模型输出只进入只读预览/历史；写入正文/大纲必须用户明确点击。写入是一步普通编辑器编辑，遵守现有自动保存、快照/字数、失败保护；生成/取消/失败/复制不改稿件。
5. **先确认快照，再发送。** 上下文与字数摘要在 `prepare` 由主进程从已保存数据计算；`start` 只接受仍匹配的只读快照 token。发送前数据/模板/配置变了就返回 stale 并重新摘要，不静默发送另一份内容。
6. **凭据、上下文和输出按敏感数据对待。** 不记录正文/Prompt/输出/密钥；日志只留请求 id、配置 id、模型、能力、状态、耗时、token 用量；错误文案可读且脱敏。错误/取消不丢原稿，不静默重试。
7. **不新增运行/开发依赖优先。** Node 24 自带 `fetch`/`ReadableStream`/`TextDecoder`/`AbortController`；生产主进程使用 Electron `net.fetch` 适配器（尊重系统代理/证书栈）。如实现证明必须新增包，先回 `TECH_STACK` 留决策，不静默安装。
8. **版本门控：** 本 tech 获得确认前不写 0006、表、业务代码、依赖或版本号。实现时 `package.json` 升 `0.6.0`，不提交 git，不回退既有工作区改动；v0.1–v0.5 行为与数据不回退。

---

## 二、模块划分

| 层 | 新增/修改 | 责任 |
|---|---|---|
| `src/core/ai-templates.ts` | 新 | 六类内置 Prompt 模板静态数据、能力/变量常量、内置 id |
| `src/core/ai-provider-presets.ts` | 新（2026-12-20 补充） | 常见服务商预设静态数据（id/label/baseUrl/modelHint/note）；仅 UI 填充便利，不参与密钥/网络/存储逻辑 |
| `src/core/ai-prompt.ts` | 新 | 模板变量解析/校验/单遍展开、上下文块组装、字符计数、结果规范化的纯函数 |
| `src/core/ai-sse.ts` | 新 | 增量 SSE/JSON 响应解析的纯状态机（chunk 边界、`[DONE]`、usage、内容提取） |
| `src/core/ai-text.ts` | 新 | 纯文本差异（复用/扩展现有 snapshot diff 思路）、编辑器应用前的文本规范化；不引入 diff 包 |
| `src/main/services/ai/cipher.ts` | 新 | `SecretCipher` 接口 + Electron `safeStorage` 适配器；测试注入假加密器 |
| `src/main/services/ai/providers.ts` | 新 | 多配置 CRUD、URL/字段校验、Key 加密/保留/替换、当前配置、连接测试读取 |
| `src/main/services/ai/templates.ts` | 新 | 内置与自定义模板合并列表、自定义模板 CRUD/校验 |
| `src/main/services/ai/context.ts` | 新 | 从已保存 DB 构造候选上下文、目标捕获、计数/上限/光标截取、Prompt 快照 |
| `src/main/services/ai/client.ts` | 新 | OpenAI 兼容 HTTP：一次 fetch、SSE 流、超时/中止、错误映射、usage 解析、响应大小上限 |
| `src/main/services/ai/generation.ts` | 新 | 每窗口 `AiRuntime`：prepare→start→stream/cancel→history；事件推送、内存活动表、恢复中断记录 |
| `src/main/services/ai/history.ts` | 新 | 历史列表/详情/删除/清空/200 上限、应用/回退记录校验（与 `generation.ts` 共享 DB 事务） |
| `src/shared/{types,schemas,ipc,api}.ts`、`src/preload/index.ts`、`src/main/ipc/{handlers,register}.ts`、`src/main/index.ts` | 修改 | typed 契约、白名单 channel/事件、窗口生命周期、启动恢复、`net.fetch`/safeStorage 注入 |
| `src/renderer/src/components/Ai*.tsx`、`src/renderer/src/lib/aiApply.ts` | 新 | AI 助手对话框三页签、服务商/模板面板、上下文与预览、历史、应用/回退协调 |
| `src/renderer/src/components/{LibraryPage,WorkspacePage,ChapterEditor,OutlineView}.tsx`、`styles/app.css` | 修改 | 顶栏入口、capture/apply handle、dirty guard、焦点/响应式/主题样式 |
| `drizzle/0006_v06_ai.sql`、`drizzle/meta/*`、`src/main/db/schema.ts` | 新增/修改 | 由 Drizzle 生成的正向迁移与 Row/类型；不手写 DDL 绕过，不改 v0.1–v0.5 表结构 |

不建通用“AI 供应商 SDK/插件系统/向量库”；不为 v0.7 同步或未来模型预建表。

---

## 三、数据模型与迁移 0006

### 3.1 `ai_providers` — 服务商配置

| 字段 | 类型/约束 | 说明 |
|---|---|---|
| `id` | text PK | 主进程 `randomUUID()` |
| `name` | text NOT NULL，CHECK trim 1–40 字符 | 可见名称，允许重名 |
| `base_url` | text NOT NULL，CHECK trim 1–2048 字符 | 保存前做 URL 安全校验；DB 只保底长度 |
| `model` | text NOT NULL，CHECK trim 1–200 字符 | 用户输入模型名 |
| `api_key_ciphertext` | BLOB NULL | `safeStorage.encryptString(key)` 的 Buffer；无 Key/本机回环可空；**无明文列** |
| `created_at` / `updated_at` | integer NOT NULL | 毫秒时间；更新只改 `updated_at` |

- 不加唯一名索引（重名允许，以 id 区分）。当前配置 id 存内部设置键 `aiActiveProviderId`（JSON 字符串，不加入 `SettingsDto`）；只有当前为空时首条保存自动成为当前；后续保存不替换已有当前；删除当前配置后清空该键，**不自动切换**。服务端每次读取当前配置都校验 id 存在，悬空按未配置处理。
- 不回传 `api_key_ciphertext`/明文；Provider DTO 至少 `{id,name,baseUrl,model,hasKey,keyAvailable,isActive,createdAt,updatedAt}`。`keyAvailable` 可由安全存储可用性+可解密性判断，但任何 `list` 不返回密钥内容、不联网。
- API Key 输入校验：trim 后 0–4096 字符；不限制字符集但拒绝控制字符？**采用不拒绝可见字符、仅去除首尾空白**；保存时只在非空替换，省略/空保留已保存密文。新建远程配置没有已存密钥且本次为空 → 拒绝。删除配置硬删该行；删除前取消/作废该配置正在进行的生成（见 §5.2）。

### 3.2 `ai_prompt_templates` — 自定义 Prompt 模板

| 字段 | 类型/约束 | 说明 |
|---|---|---|
| `id` | text PK | 自定义 `randomUUID()`；内置 id 固定字符串不存此表 |
| `name` | text NOT NULL，CHECK trim 1–60 字符 | 可重名；界面以名称+能力/内置徽标区分 |
| `capability` | text NOT NULL，CHECK IN 六类 code | `continue`/`expand`/`condense`/`polish`/`names`/`chapter_outline` |
| `prompt_text` | text NOT NULL，CHECK trim 1–8000 字符 | 纯文本模板，含白名单变量；保存前 core 校验 |
| `created_at` / `updated_at` | integer NOT NULL | 毫秒时间 |

- 索引 `(capability, created_at, id)` 支持列表；内置模板不落库、只读，来自 `BUILTIN_AI_TEMPLATES`（稳定 id 如 `builtin:continue` 等）。
- 合并列表返回同一 `AiTemplate` DTO：`{id,name,capability,promptText,builtin,createdAt?,updatedAt?}`；内置在前、自定义按名称/时间稳定排序。用户复制内置 → 调用自定义 create，不引用内置行；删除自定义不影响历史（历史保存快照）。

### 3.3 `ai_generations` — 生成历史

| 字段 | 类型/约束 | 说明 |
|---|---|---|
| `id` | text PK | 客户端 `crypto.randomUUID()` 的 requestId；进入前校验 UUID 且不存在 |
| `work_id` | text NULL，FK `works(id) ON DELETE CASCADE` | 作品库页起名为 NULL；作品内请求必须为有效 works.id |
| `chapter_id` | text NULL，FK `chapters(id) ON DELETE SET NULL` | 起名可无章节；大纲/正文能力必须有效章 |
| `chapter_title_snapshot` | text NOT NULL DEFAULT '' | 记录时标题，章节后续改名/删除仍可读 |
| `capability` | text NOT NULL CHECK 六类 | 能力 |
| `provider_name_snapshot` / `model_snapshot` | text NOT NULL | 配置标签与模型名快照；不 FK，配置删除/改名不改旧记录 |
| `template_id` | text NULL | 内置 id 或当时自定义 id（无 FK） |
| `template_name_snapshot` / `template_text_snapshot` | text NOT NULL | 当时模板名称与正文快照；模板修改/删除不改历史 |
| `instruction` | text NOT NULL DEFAULT '' | 本次补充要求 |
| `context_json` | text NOT NULL | 规范化 JSON 的**摘要**数组：来源 key/label、原始字符、实际包含字符、是否截取；不含上下文正文全集；由 Zod 校验后写入 |
| `context_chars` / `context_limit` | integer NOT NULL CHECK ≥0 | 上下文素材实际字符 / 本次上限（与 prepare 一致） |
| `template_chars` / `instruction_chars` | integer NOT NULL CHECK ≥0 | 模板/补充说明字数，分别统计不混入上下文 |
| `rendered_prompt` | text NOT NULL | 实际发送的完整提示（模板+变量填充+上下文），只在本机 DB，用于复核/历史回看；不进日志、导出/作品包 |
| `target_json` | text NULL | 捕获目标快照（§4.3）；起名为 NULL；Zod 校验后写入 |
| `status` | text NOT NULL CHECK IN `running/completed/cancelled/failed` | 生命周期；只把终态作为历史可见默认（运行中为当前预览，不进历史列表） |
| `output_text` | text NOT NULL DEFAULT '' | 已接收输出；完成/取消可含部分/失败可含片段，超限/空结果按失败/截断规则处理；统一规范化为 LF |
| `usage_prompt_tokens` / `usage_completion_tokens` / `usage_total_tokens` | integer NULL CHECK 非负 | 仅服务商返回的整数 token，缺失 NULL，不估算 |
| `error_code` | text NULL | 脱敏分类 `auth/rate_limit/network/timeout/invalid_response/empty/too_large/internal/aborted` 等 |
| `error_message` | text NULL | 可读脱敏短消息 ≤500 字符；不含 Key/头/请求体/原响应堆栈 |
| `created_at` / `updated_at` / `completed_at` | integer；completed_at NULL | 开始、终态更新、终态时间 |

索引：`(work_id, created_at DESC, id DESC)` 支持当前作品倒序；另可建 `created_at` 辅助空 bucket 清理。`work_id IS NULL` 的独立 bucket 也遵循 200 上限。应用/回退数据不放本表以保持历史行简单。

### 3.4 `ai_generation_applications` — 应用与回退证据

| 字段 | 类型/约束 | 说明 |
|---|---|---|
| `generation_id` | text PK，FK `ai_generations(id) ON DELETE CASCADE` | 一次生成至多应用一次；回退复用同一行记录，不新增应用 |
| `work_id` / `chapter_id` | text NOT NULL | 应用目标；不级联改历史，删除作品会随生成记录级联；章节不存在时回退不可用 |
| `target_kind` | text NOT NULL CHECK `body/outline` | 正文/章节大纲 |
| `before_text` / `after_text` | text NOT NULL | 捕获目标原文 / 实际应用后目标文本（正文为捕获范围文本，大纲为整段大纲；均 LF/NFC保持一致） |
| `after_from` / `after_to` | integer NULL | 仅正文：应用后结果在 PM 文档中的位置范围，用于之后定位目标；CHECK 只在 body 需要 |
| `applied_at` | integer NOT NULL | 应用记录确认时间 |
| `reverted_at` | integer NULL | 非空表示已回退；CHECK `reverted_at IS NULL OR reverted_at >= applied_at` |

索引可 `(work_id, chapter_id)` 供校验；一个 generation 一条。**实际写入由渲染层编辑器事务完成，主进程不直接改正文/大纲**：主进程在保存完成后写入本表并验证 DB 已保存内容与 `after_text` 一致；回退同样在主进程验证当前已保存目标仍等于 `after_text` 才允许，编辑器恢复 `before_text` 保存后再确认 `reverted_at`。这避免主进程重建 TipTap 文档导致撤销栈丢失，也避免用旧 from/to 覆盖未保存草稿。

### 3.5 迁移、恢复、生命周期

- Drizzle 生成 `0006_v06_ai.sql`：仅新建以上 4 表、索引、CHECK/FK；无数据回填。沿用迁移前完整性/备份/失败阻止启动。凭据密文和生成历史随 SQLite 备份恢复；应用/回退表随作品删除级联。已有 v0.5 数据不变。
- 启动/打开 DB 完成后（与 `ensureDailyGoalHistoryInitialized` 同一启动阶段、创建窗口前）调用 `recoverInterruptedAiGenerations(db, now)`：把所有 `status='running'` 的孤儿行原子更新为 `failed`，`error_code='interrupted'`，用户可读消息“应用上次退出，生成已中断。”，`completed_at=now`、`updated_at=now`。不自动重新请求、不改稿件；仅一次 UPDATE。
- 删除作品：历史随 FK 级联；回收站软删不改历史，恢复作品后仍可见。删除章节：generation.chapter_id 置 NULL 保留历史记录文本及标题；application 的 chapter_id 为文本快照，遇章节不存在时回退返回可读 CONFLICT。删除配置/模板不影响历史快照。清空/单删历史按确认删除记录（并级联应用记录，之后不可回退）。历史不进入四格式导出和作品包；Prompt/Provider/模板均为应用级，不随作品导出。
- 每作品保留最近 200 条；`work_id IS NULL` 作为“未关联作品”独立保留 200 条。**仅清理终态、最旧**；活动 running 不受清理影响。应用过且仍可能回退的最旧记录也会按 200 条上限被清理是 PRD 已定取舍（UI 写明）；清理不联网。清空正在生成的作品历史先返回 CONFLICT 或取消在途后再清，不删 running。

### 3.6 对已批准 design 的一处最小澄清（请在 tech 评审确认）

已批准 PRD 允许在作品库页用 AI 起名，并要求每次真实请求都有可查看历史；design §6 的“作品库页历史只显示空态”没有覆盖这种 `work_id=NULL` 的起名记录。本方案采用最小澄清：**作品内历史仅显示该 `work_id` 的记录；作品库页的「生成历史」页签显示 `work_id IS NULL` 的未关联作品记录（标题注明“未关联作品/作品库起名”），空态文案相应改为“还没有未关联作品的生成记录”。** 不显示任何其他作品记录。若不同意，需在实施前明确替代：作品库起名不请求/不允许，或允许将未关联记录归入某作品（会改 PRD 范围）。

---

## 四、纯核心算法（`src/core/`）

### 4.1 内置模板与变量

- `AI_CAPABILITIES = ['continue','expand','condense','polish','names','chapter_outline'] as const`，`AI_PROMPT_VARIABLES = ['selection','before_cursor','after_cursor','context','instruction','chapter_title','work_title'] as const`，共享 labels。
- `BUILTIN_AI_TEMPLATES` 至少 6 条，一能力一条稳定 id/名，中文提示词指导模型只输出结果文本、保留事实/人物口吻、不要解释/不要 Markdown 包装；缺省模板使用 `{{context}}` 与 `{{instruction}}`，起名要求逐行候选名、章节大纲偏事件清单。文案可在实现时微调，但不能缺能力/内置只读性。
- `parseTemplateVariables(text)` 扫描 `{{ name }}`（左右允许空白；变量名 `[a-z_]+`）返回所有出现位置/原始 token/name；`validateTemplateVariables(text)` 未知变量错误带行号/列/变量名。未闭合 `{{` 按普通文本还是错误？**按错误**“变量格式不完整”，避免静默发送半截模板。无变量合法。
- `renderTemplate(text, values)` **单遍**替换：只扫描模板原文，把插入值当普通文本，不递归解析其中的 `{{...}}`；保留其余文字/换行；不执行脚本/HTML/表达式。缺失值按 `''` 但未知变量已在保存校验阻止；内置调用也校验。
- `{{context}}` 的值由 context builder 产出，包含已选来源的带中文小标题块；直接变量 `{{selection}}` 等取对应来源原文。为不让模板重复发送同一来源，若模板同时出现 `{{context}}` 与某直接来源变量（`selection`/`before_cursor`/`after_cursor`），`context` 中略去该来源块，直接变量仍取原文；`instruction`/标题只由各自变量/默认追加提供，不在 context 块重复。若自定义模板未包含 `{{context}}`，未被变量直接引用的已勾来源不会发送；prepare 摘要按实际展开结果显示包含字符与提示，不伪造已发送。
- 字数：模板/说明用 `codePointLength`（Unicode 码点，与现有长度口径一致）；上下文预算也以码点计。`instruction` 上限 2,000 字符，超限 inline 错误（由 Zod/service 同校）；模板≤8,000 已定。
- `normalizeAiOutput(raw)`：只把 `\r\n`/`\r` 归一为 `\n`，保留其他字符/空格/缩进/空行，不渲染 Markdown，不替用户自动删除模型解释或改写；`raw.trim()===''` 视为空结果失败。最终历史/预览/应用的 `output_text` 是规范化后的同一字符串。

### 4.2 上下文构造、预算与截取

- `AiContextKey = 'chapter'|'selection'|'cursor'|'chapter_outline'|'work_outline'|'linked'|'titles'`（`linked` 汇总当前章设定实体+情节线/伏笔为一个勾选项；`titles` 为作品名/章节名，通常极短）。
- `buildContextSources(db, input)` 在 main service 从**开始准备时的已保存 DB**读：
  - `chapter`：有效章正文 `docToText(parse(contentJson))`；`selection`：用捕获 PM from/to 从**同一已保存 doc**取 `textBetween(from,to,'\n')`；`cursor`：以插入位置/选区为中心的窗口（前文取前 N、后文取后 N，默认 N 直到预算；读取同一已保存正文）。若同时选 `chapter` 和 `cursor`，`context` 只放整章块，不再重复光标窗口块（实际发送 prompt 中该来源只计一次；直接 `{{before_cursor}}`/`{{after_cursor}}` 变量仍可用且如出现则其字符单独计入实际素材并提示）。
  - `chapter_outline`：有效章 `outline`；`work_outline`：作品 `outline`；`linked`：当前章已关联且有效的设定实体（类型、名称、别名、摘要/细节）+ 当前有效情节线/伏笔摘要，固定排序按现有 service 顺序/id；不含未关联设定、其他章、素材库、搜索、其他作品。
  - `titles`：作品标题与当前章节标题。
  - `instruction` 不进上下文预算，独立计入 `instruction_chars`；模板与说明另计。
- `prepare` 返回 `sources: [{key,label,rawChars,includedChars,truncated}]`、`contextChars=Σ实际注入 context 的来源字符`、`contextLimit`、`templateChars`（模板原文）、`instructionChars`、`overLimit`、`canStart`、`blockers`（无配置/无选区/超限/无有效目标等）。`contextChars` 必须等于实际注入 `{{context}}` 的素材码点总和（若 template 未用 `{{context}}` 则为实际直接变量带入的素材码点）；另有 `promptChars` 是整段 `renderedPrompt` 长度供显示，不冒充上下文预算。
- `truncate='none'`（默认）：所选来源实际素材总字数 > limit → `overLimit=true, canStart=false`，返回各来源原字数/超出量；不产生可发送 prompt。`truncate='cursor-window'`：只在存在正文光标且 `chapter`/`cursor` 被选时可用；必须保留处理目标（扩写等整个选区原文不可截断，选区本身超限则仍超限），其余来源整块保留，把 `chapter`/`cursor` 块按插入点/选区中心向两侧扩张至剩余预算并 `truncated=true`；其他来源过大仍超限需用户取消来源。截取后重新给出真实字数与源码摘要；用户确认调用 start 才发。
- `limitChars` 默认 12000，整数 1000–50000；`prepare` 存只读快照（`renderedPrompt`、摘要、target、providerId/model/updatedAt、template/快照 revision）。不写 DB、不联网。窗口级 `AiRuntime` 只保留最新一份 preparation（新 prepare 覆盖旧；TTL 10 分钟；窗口关闭清空），绑定 webContents id。
- `target` 由已保存 doc/大纲捕获，不信渲染层传来的文本：
  - 正文 `{kind:'body',workId,chapterId,mode:'insert'|'replace',from,to,expectedText}`。续写 `mode='insert'`，`from=to=selection.to`（当前选区之后；无选区即光标），`expectedText=''`；扩写/缩写/润色 `mode='replace'`，`from/to` 为选区，`expectedText=doc.textBetween(from,to,'\n')`（必须非空）；起名 `null`；大纲 `{kind:'outline',workId,chapterId,expectedOutline: current chapter.outline}`。
  - 验证 from/to 为有效 PM 文档位置（0..doc.content.size、from≤to，范围实际文本匹配预期）；正文能力需当前有效章、工作区作品一致；起名可无作品/章；大纲能力需有效当前作品章。

### 4.3 SSE 与响应解析纯逻辑

- `createSseParser()` 状态机处理任意 chunk：TextDecoder streaming UTF-8、规范 `data:`/空行/注释行/CRLF、多行 data 用 `\n` 连接、忽略不支持的字段；每次返回 `{kind:'delta',text}` / `{kind:'done'}` / `{kind:'usage',usage}` / 或抛 `AiProtocolError`（供 client 映射 invalid_response）。支持 `data: [DONE]`；无 DONE 时要求已观察到 finish_reason 才按完成，否则视流中断失败。空 `data:{}` 或 role-only chunk 合法无 delta。
- 只取 `choices[0].delta.content`（非流 JSON 兼容回退取 `choices[0].message.content` 一次性 delta）；不显示/不等 `reasoning_content`，不拼工具调用；缺 choices/content 为非法响应。usage 从任何携带 `usage` 的 chunk/最终空 choices chunk取，只接受非负安全整数，非法/缺失→NULL，不臆造。
- 输出上限：原始响应体累计 ≤2 MiB、规范化输出码点 ≤200,000；超限中止并标 failed `too_large`（已有部分可保留复制，不应用）。对非流 `application/json` 接受完整响应并作为单 delta 完成；Content-Type 其他/解析失败→invalid_response。HTML 错误页不解析为正文。
- SSE 纯逻辑放 core 单测，不依赖网络/Electron；client 只组合 fetch/controller/parser。

---

## 五、主进程服务与流程

### 5.1 安全存储与 Provider/Template 服务

- `SecretCipher`: `{isAvailable():boolean; encryptString(plain:string):Buffer; decryptString(blob:Buffer):string}`。生产 `ElectronSafeStorageCipher` 延迟调用 `safeStorage`（只在 app ready 后使用）；不可用/解密异常抛脱敏 `AI_ENCRYPTION_UNAVAILABLE`，不回传原始错误里的秘密。测试注入可逆假 cipher（只用于临时 DB），断言 DB 文件/列无 Key 明文。所有加密/解密只在 main provider/generation 层。
- URL helper `parseAiBaseUrl(raw)`：trim→`new URL`；仅 https/http；拒绝用户名密码；host 为 `localhost`/`127.0.0.1`/`[::1]` 才能 http（其他一律 https）；拒绝 hash；保留合法路径前缀。生成端点：base 去尾斜杠；若去掉尾斜杠后以 `/chat/completions` 结尾直接用，否则追加 `/chat/completions`（保留 `/v1` 等前缀）。`redirect:'error'`，证书默认严格；请求日志只记录目标 origin（不含路径查询中的可能凭据？URL已拒绝 username/password，但 query允许会含敏感；日志只记 providerId，不记完整 URL）。
- Provider list/save/delete/setActive 事务规则见 §3.1。`saveProvider` 输入 `{id?, name, baseUrl, model, apiKey?}`；`apiKey` 省略/空串保留旧密文；新建无旧值按规则要求 Key；新 Key 先加密成功再事务写；所有校验先于写入，失败回滚保留旧数据。返回 DTO 不含密文。
- 模板服务：内置从 core 合并；自定义 `create/update/delete` 在 DB 校验 capability/长度/变量白名单位置，不合法 `VALIDATION_FAILED` + fieldErrors。删除内置/修改内置 id 拒绝 `NOT_FOUND/VALIDATION`。所有查询不联网。
- 连接测试 `testProvider(input)`：先用表单当前值/已存 Key 解析出临时 config（不写 DB）；调用 client 发一次非流最小请求（`messages:[{role:'user',content:'ping'}], max_tokens:1, stream:false`，无重试），超时/取消/错误返回 `AI_REQUEST_FAILED` 脱敏消息；成功返回 `{latencyMs, model}`。不发用户稿件/上下文。界面只显脱敏信息，不返回 body。

### 5.2 `AiRuntime` 与准备/生成状态机

- `src/main/index.ts` 创建窗口后建 `AiRuntime(db, webContents, {fetch:net.fetch,cipher})`；IPC deps 传 runtime 方法（测试用假 runtime/fetch）。每个窗口最多一个活动生成 + 一个最新 preparation；`disposeAiRuntime()` 在窗口关闭、渲染进程退出、主框架 reload/navigation、备份恢复/关闭数据库前调用：abort 所有 controller、将运行中记录写 cancelled/中断、清空 Map；不阻塞 DB 关闭。事件只发到该 runtime 的 webContents（若未销毁）。
- `prepareGeneration(request)`：**同步校验 + 只读 DB**；不写历史、不联网。解析当前配置（不自动选）、模板/展开、读取上下文、target、计算 limit/截取与 blockers，生成 `preparationId=uuid` 与 `renderedPrompt` 快照并返回 `AiPreparedGeneration`。任一阻断/错误按 `Result` 失败或 `canStart:false` 返回可读 blockers；超限可返回摘要（非错误）以便 UI 指导。保存最新快照，之前的 preparation 作废。若已有活动生成，返回 CONFLICT（UI 也应锁控件）。
- `startGeneration({requestId, preparationId})`：验证 requestId UUID、preparation 存在/未过期/属于此 runtime/无活动生成/`canStart`；**重新以轻量 fingerprint 核对**当前 active provider 的 `updatedAt`（或 key 状态）、模板/内置版本、准备时使用的源数据摘要（章节 content_json、outline、关联实体/plot 更新时间等）与 snapshot 一致；不一致返回 `AI_PREPARATION_STALE`，不请求、不保留旧 preparation（或保留待 re-prepare；UI重新 prepare 更新摘要后需再次点击）。校验通过后消费 preparation，在一个 DB 事务插入 `ai_generations(status='running')` 记录（模板/提示/摘要/target/快照/初始空输出）。创建 controller 与活动表；返回 `{requestId, historyId:requestId}`；以 `queueMicrotask` 或下一 tick 启动一次 `fetch`，让 invoke 返回先于 streaming 事件。
- `runRequest`：唯一一次 `client.streamChat(config, renderedPrompt, {signal,onDelta,onUsage})`。每个 delta 追加内存原文并发送 `{type:'delta',requestId,text}`；检查 response/output 上限；取消或超时触发 abort。终态只落库一次并删除活动表：
  - 正常得到非空 output → `completed`，规范化 output 存 `output_text`、写 usage、`completed_at=now`；事件 `{type:'completed',requestId,outputText,usage}`。
  - 用户调用 cancel：置 `cancelRequested` 并 `controller.abort()`；catch 后若标志为真 → `cancelled`，保留已接收部分 `output_text`（规范化），事件 `{type:'cancelled',requestId,outputText,usage?}`。已终态后 cancel 返回 `{cancelled:false}`。
  - 任何网络/协议/超时/空结果等 → `failed`，保存已有 partial output（可复制但不可应用）、脱敏 error_code/可读 message、事件 `{type:'failed',requestId,error:{code,message},outputText}`。
  - 最终事件之后再无该 requestId 事件；catch/finally 防重复落库/事件竞争；所有事件带 requestId，渲染层忽略旧 id。落库失败作为内部失败记录/事件，不重试网络。
- `cancelGeneration(requestId)`：只影响该 runtime 活动 request；返回 `{cancelled:boolean}`。`cancel` 不会自动保存/应用 partial；App 退出/reload 同上取消。
- `history.list(workId|null)`：只列**终态**当前 bucket，倒序、摘要；`get(id)` 详情含 output、模板/提示快照、摘要、用量、错误、application 状态/可回退标志（数据库校验 target 当前是否匹配，不写）。`delete(id)`/`clear(bucket)`：确认由 UI 层，服务端拒绝/处理活动记录，DB 事务删除且级联应用；清空只删该 bucket；错误回滚。每次完成后在同一事务做 200 条裁剪（仅终态最旧，不删 running）。
- `recoverInterruptedAiGenerations` 在启动/恢复 DB 后运行（同 §3.5）；不发事件/不联网。

### 5.3 HTTP Client 细节

- 生产 `fetchImpl = net.fetch`（Electron 主进程；不经过 renderer CSP/浏览器 fetch）；测试注入 Node `fetch` 或 fake。`streamChat(config,prompt,{signal,onDelta,onUsage})`：
  - 请求 `POST <endpoint>`，headers `Content-Type: application/json`、`Accept: text/event-stream, application/json`、有 Key 时 `Authorization: Bearer <key>`；body `{model, messages:[{role:'user',content:prompt}], stream:true}`。不发送 temperature/top_p/max_tokens 等未确认参数；不使用 tools/function/multimodal；不附加用户账号/标识。 
  - `AbortController` 连接用户取消；内部连接/响应头等待 60s、流空闲 90s、总时长 10min 上限（计时器重置/清理，参考常量可调整但需测试，超时按 failed timeout，不重试）。用户 cancel 立即 abort 并停止读流/释放 reader。
  - HTTP 非 2xx：读取有限错误体（≤16KiB）尝试 JSON `error.message`，剥离控制字符并截 200 字符；映射 401/403 auth、429 rate_limit、其他 request_failed；绝不包含 Key/Authorization/完整 body/堆栈。日志只记状态/分类/耗时/token。
  - 成功 `Content-Type: text/event-stream` 走 `createSseParser` 逐 chunk；application/json 完整读取上限内解析一次内容；其他类型/空/格式错 invalid_response。响应体读取失败→network。读取循环检查 signal/limits；finally `reader.cancel/releaseLock()`。
  - 连接测试复用 request helper 但 `stream:false, max_tokens:1`，只返回成功/延迟/模型，不写历史；不自动重试。

### 5.4 应用与回退协调（主进程校验 + 渲染层编辑）

- **为什么分两端：** 编辑器（TipTap body、Outline textarea）与 undo 栈在 renderer；主进程拥有已保存 DB/历史。生成/预览/复制 don't write；应用必须经编辑器事务并经普通 flush 保存，主进程提交 application 前用 DB 验证保存后的实际文本。
- 主进程 API：
  - `commitApplication({generationId, afterFrom, afterTo})`：要求 generation `completed` 且该 id 无应用记录；读写作品/章仍有效；`outputText` 非空。正文：`afterFrom>=0, afterTo>afterFrom`，读当前已保存 content_json→doc，`doc.textBetween(afterFrom,afterTo,'\n') === outputText`；`beforeText` 取 `target.expectedText`，`after_from/to` 存调用值；大纲：读当前已保存章 `outline`，必须 `=== outputText`，before=`target.expectedOutline`，after=output。校验失败 CONFLICT（不写应用行，编辑器内容仍在，由 UI 提示重试/撤销）。成功事务插 `ai_generation_applications`（applied_at now），更新 generation updated_at；返回历史 DTO/applied 状态。应用只针对这个章/作品，不接受任意 id。
  - `prepareRevert(generationId)`：读取 application+generation+目标；未应用/已回退/目标消失→CONFLICT；当前保存 DB 目标必须仍等于 `after_text`（正文读 doc `textBetween(after_from,after_to,'\n')`，大纲读章 outline）；不一致返回 `{allowed:false,reason:'changed'}`，不允许修改。允许则返回计划 `{kind,workId,chapterId,from:after_from,to:after_to,beforeText,beforeLength...}`，不写 DB。调用方随后通过编辑器恢复 before 并保存。
  - `commitRevert({generationId, restoredFrom?,restoredTo?})`：再次 DB 校验当前已保存目标等于 `before_text`（正文恢复到 `restoredFrom..restoredTo` 的 textBetween=beforeText；空 before 则范围空，大纲等值），且 app 仍 applied；事务置 reverted_at=now；返回 DTO。失败 CONFLICT，不错误标已回退。
- 渲染层正文应用（`src/renderer/src/lib/aiApply.ts` + `ChapterEditorHandle`）：
  - `captureAiSelection(): {from,to} | null`（当前 PM Selection 原值，发起 prepare 用）；`canApplyAiTarget(target): boolean` 对比当前章/文档 doc.textBetween(from,to,'\n') === expectedText（insert 时 from=to、空文本）。切换章节/文档被替换时变 false。
  - `applyAiBody(target,text)`：按 mode：insert 用 `insertContentAt({from:target.from,to:target.to}, paragraphs, {updateSelection:true})`（target 是折叠插入点）或 replace 用 `insertContentAt({from:target.from,to:target.to}, paragraphs,{updateSelection:true})`；纯文本→Paragraph 节点（复用/扩展 material-insert 逻辑，统一 LF；一次 chain 一次 undo）。成功返回 `{ok:true, afterFrom: target.from, afterTo: <inserted end pos>, outputText: canonical doc.textBetween(...)}`；调用方应立即用该范围/flush 保存，再 `commitApplication`。若 `notifyChained` 导致 afterTo 不精确，用 PM 事务 `tr.replaceWith` + `addToHistory` 实现精确插入并读新位置（实现中选可验证的一条）；不接受脏状态提交。
  - UI 在点击应用时再次校验 target（当前章+text），然后执行一次编辑，`controller.flush()`/Outline flush 成功后提交；提交返回 CONFLICT 时保留内容并提示“已写入但历史状态未能确认，可用 Ctrl+Z 撤销或重试”，不再次插入。成功关闭对话框、焦点编辑器结果末尾/替换新选区末尾、显示 notice；自动保存仍负责后续持久化/统计/索引。
- 大纲应用/回退：`OutlineViewHandle` 增 `applyAiOutline(chapterId,text): {ok, previous:string}` 与可撤销性支持；Workspace 若当前不在大纲视图，AI 应用协调器先关闭对话框并切到 outline（该章 active）再将 pending 指令消费到新挂载的 OutlineView；禁止使用旧 chapter 目标或未保存 draft。可撤销实现优先用 textarea 原生编辑命令/受控 undo 栈，E2E 必须验证一次 Ctrl+Z 恢复原文；若原生 Ctrl+Z 不可靠，则 OutlineView 记录一次 AI 应用 before 栈并在 Ctrl+Z 且未发生后续修改时消费。回退读取 `prepareRevert` 计划，同样经 outline 编辑保存后 `commitRevert`；成功后历史标已回退。完成 `commitRevert` 前失败不标成功。
- 若用户仅复制结果或关闭预览：不调用 commit，不写应用表；历史 completed 可复制，不提供应用按钮。

---

## 六、IPC、共享类型与 preload 契约

- 新 ErrorCode：`AI_NOT_CONFIGURED`、`AI_REQUEST_FAILED`；配置/字段错误仍 `VALIDATION_FAILED`，目标失效用 `CONFLICT`。AppError payload 不新增任何秘密/原始响应字段。Error logger 对 ai 错误只输出安全 code/message。
- `StardraftApi.ai`（具体类型由实现放入 `shared/types.ts`，Zod 在 `shared/schemas.ts`）：

| 方法 | 请求→响应（Result<T>） | 关键校验/说明 |
|---|---|---|
| `providers.list()` | `AiProviderSummary[]` | 不返回密文/Key；isActive/keyAvailable |
| `providers.save(input)` | `AiProviderSummary` | create/update；apiKey 可空=保留；Zod+service；加密失败不写 |
| `providers.remove(id)` | `null` | 需存在；当前清零；不自动选别；活动请求冲突处理 |
| `providers.setActive(id)` | `AiProviderSummary` | 必须存在；仅写内部 setting |
| `providers.test(input)` | `{latencyMs,model}` | 当前表单/已存密钥；显式一次最小请求；不写 DB/历史；失败脱敏 |
| `templates.list()` | `AiTemplate[]` | 内置+自定义；只读合并 |
| `templates.create(input)` / `update(id,input)` / `remove(id)` | `AiTemplate` / `AiTemplate` / `null` | name1–60/capability/promptText1–8000/变量校验；内置拒绝改删 |
| `prepare(request)` | `AiPreparedGeneration` | 只读 DB；返回 sources/字数/limit/target/template/provider/renderedPrompt/preparationId/canStart；不联网；活动生成时 CONFLICT |
| `start({requestId,preparationId})` | `{requestId,historyId}` | UUID、prep owned/unexpired/canStart、源快照未变；只启动一次请求；无自动重试 |
| `cancel(requestId)` | `{cancelled:boolean}` | 仅活动请求；abort；不删历史 |
| `onEvent(listener)` | unsubscribe `()=>void`（preload `ipcRenderer.on('ai:event')`） | 只暴露过滤后事件；无原始 ipcRenderer |
| `history.list(workId: string\|null)` | `AiHistorySummary[]` | bucket：workId 或未关联 bucket；终态倒序、摘要不含整段 prompt/output |
| `history.get(id)` | `AiHistoryDetail` | 结果/模板快照/上下文摘要/用量/错误/应用状态；不返回 Key/密文 |
| `history.delete(id)` / `history.clear(workId:null\|string)` | `null` / `{deleted:number}` | UI 确认；拒/处理 active；级联应用；不联网 |
| `apply.commit(request)` / `apply.prepareRevert(id)` / `apply.commitRevert(request)` | 历史 DTO / `AiRevertPlan` / 历史 DTO | §5.4 校验；CONFLICT 不产生错误应用状态 |

- 新增 invoke channels 全部加 `INVOKE_CHANNELS` 白名单并保留现有 sender 检查；事件通道 `ai:event` 是 main→renderer outgoing，preload 只在 `ai.onEvent` 注册并返回 unsubscribe；不暴露任意 ipcRenderer/URL。
- 输入 Zod 校验：id UUID、名称/URL/模型/Key/instruction/limit 白名单、capability enum、来源枚举、requestId UUID、afterFrom/afterTo 非负安全整数、workId 可空 UUID、context 摘要只由 main 生成不接受客户端；所有枚举/字段长度与服务端同校（不只信 renderer）。`context summary`/target JSON 落库前 Zod safeParse 确保结构合法（不是存储任意 renderer 对象）。
- 因现有 handler `dispatchInvoke` 没有 sender 参数，运行时对象由 `main/index.ts` 以 `mainWindow.webContents` 构造并作为 deps 注入；restart/reload 重建。历史/provider/template handler 只用 deps.db；生成/取消/prepare/事件绑定 runtime，确保请求绑定该窗口。测试用 fake runtime 注入可断言无多余调用。
- preload `invoke` helper 复用；`onAiEvent(listener)` 包一层 `(event, payload)=>listener(payload)`，返回 `removeListener`；事件 payload 最小化（requestId/type/text/final error/usage），不携带密钥/请求头。

---

## 七、渲染层实现与现有集成

### 7.1 入口与状态

- `LibraryPage`/`WorkspacePage` 顶栏增加 `.topbar-action` 按钮 `AI 助手`（`LibraryPlus` 或既有 lucide 星芒图标，保持 aria-label/文案）打开 `AiAssistantDialog`。`WorkspacePage` 向 dialog 传 `{workId, chapterId, chapterTitle, view, workTitle, editor ref, controller.flush, outline handle, setView, selectChapter}` 等；Library 传 `null` 上下文。打开本身不发请求、不 flush。
- `AiAssistantDialog` props：`open`、`context: {workId|null, workTitle?, chapter..., view}`、`onClose`、`onApplyBody(target,text)`、`onApplyOutline`、`onRevertBody/Outline` 或由 Workspace 协调后回调；状态 `activeTab`、`providers`/`templates` 本地加载、`providerDraft`/`templateDraft`/dirty、`generationDraft`、`prepared`、`stream`（requestId→status/text/usage/error）、`history`。所有 async 本地调用使用 token/requestId 丢弃过期响应。
- 顶栏入口不因未配置而隐藏；无配置默认页签「服务与模板」首次引导。配置/模板 dirty 守卫扩展 `CreativeCenterDialog` 同款 `ConfirmDialog` + closeBridge：LibraryPage 与 WorkspacePage 都要将 `aiDirtyRef` 接入窗口关闭请求（保留 v0.5 素材 dirty 顺序），关闭需确认；生成中关闭/切页先确认取消，abort 后解锁。
- 三个页签同 design §二；实现拆分建议 `AiAssistantDialog.tsx`（外壳/加载/守卫）、`AiProvidersPanel.tsx`、`AiTemplatesPanel.tsx`、`AiGenerationPanel.tsx`、`AiResultPreview.tsx`、`AiHistoryPanel.tsx`、`AiContextPicker.tsx`、`aiApply.ts`；样式追加 app.css 的 `ai-*` 语义类，不引入新 UI 库/字体。

### 7.2 Provider/Template 管理

- Provider 表单只存 draft；Key 字段值仅内存，不预填、无 reveal；保存后清空输入并刷新 list（返回 DTO 无 Key）。测试连接用当前 draft（含新 Key）调用 `providers.test`，结果 inline 不写配置；请求失败不切 tab/不自动重试。Key 状态 keyAvailable/hasKey 决定 placeholder/警告；`safeStorage` 不可用按 design 文案禁用。删除/设当前/保存确认与 dirty guard 按 design §4。
- 模板面板合并列表、内置只读/复制、自定义编辑保存；变量 chip 用 `onSelect`/插入 `{{name}}`；未知变量错误定位来自 schema/service 的 fieldErrors；dirty 切换确认；保存成功不自动生成。当前用于生成的自定义模板被改/删，generation next prepare 使用新快照或回退默认内置，不自动发请求。
- 初始加载只在打开时 `list`，无网络。错误/空态有重试按钮只重读本地 IPC。

### 7.3 写作辅助、prepare 与流事件

- 生成状态 `generationDraft`：capability（默认可用能力）、templateId（按能力内置默认）、source flags、limitChars=12000、instruction、target capture（从 editorHandle.captureAiSelection / outline/current chapter）。输入变化用 debounce（如150ms）调用 `ai.prepare`（纯本地），以 token 丢弃过期响应；返回值驱动摘要/按钮/字符计数/`renderedPrompt` 展开。打开时/无配置或无有效目标不发 prepare错误，只显示原因；任何 prepare 本身不触发网络。
- `canStart` 仅当 prepared.canStart && send consent（可见摘要）且无活动生成；点击「开始生成」：
  1. 记录当前目标/控件/文本原状；若正在 write view 且控制器 dirty/有未保存内容，先 `await controller.flush()`（outline view 用 outline flush；失败显示原错误并 return）。
  2. flush 后调用 `ai.prepare` 重新核对（因 flush 可能改变了已保存正文）；若返回的摘要与屏上显示的实际字数/target 不一致，更新屏上摘要并显示“已按保存后的内容更新发送摘要，请核对后再次点击开始生成”，**不自动发送**。若 flushed 内容未变化/prep 仍匹配，可继续。
  3. 生成 requestId=`crypto.randomUUID()`；先确保 `ai.onEvent` listener 已注册（挂在 dialog 打开期间过滤器配对的 requestId）；调用 `ai.start({requestId,preparationId})`。start 返回失败（无配置/stale/conflict）恢复按钮并显示可读原因；成功进入 streaming，锁控件；响应事件按 requestId 累积文本/usage，on terminal 切状态并刷新 history。
  4. stale `AI_PREPARATION_STALE`：丢弃旧 prepared，重新 prepare，显示“发送前内容/配置已变化，已更新摘要；请确认后再次点击开始”，不自动再 start。
- 流事件：`delta` 累积到字符串（canonical outputText 由 completed/failed/cancelled 给；UI 在最终事件用 outputText 覆盖，避免 CR 差异）；只对动作状态节流 aria-live；`onEvent` 返回 unsubscribe，dialog unmount/关闭时先 cancel 活动再清理。切换页签/关闭有活动→Confirm→cancel；取消后等 terminal事件/`cancel` 结果，显示已取消不可应用。`cancel` 返回 false 可能已终态，以收到 terminal为准，不重复请求。
- 每次本地 list/prepare/history/错误都不含密钥；渲染层不 console.log prompt/context/output。

### 7.4 结果预览、应用、历史

- `AiResultPreview` 按 design §5.2 状态/按钮映射。Diff：在 core 产生 `{original,replacement}` 的纯文本 diff 段，不要用 innerHTML；用 React span/`white-space:pre-wrap` 渲染，`aria-label` 说明增删。起名逐行解析仅作展示，不改变原文。按钮 disabled 原因包含 stale/未完成/已应用；流式取消/失败无应用主按钮；复制仅 clipboard API（失败给可读错误，不影响作品数据）。
- `aiApply.ts` 协调步骤（正文）：
  1. 用户点击有效应用按钮：再次读取 editorHandle 当前章/PM doc，检查 target 匹配（与 prepare target 等）；不匹配 → state→stale，不写。处理中 disable 防双击。
  2. 调 `editorHandle.applyAiBody(target, outputText)`（一次 transaction/undo），得到 afterFrom/afterTo 与规范化文本；调用 `controller.flush()`（或其它保存路径）等待保存结果；保存失败：保留编辑器新内容、显示现有保存错误、不 commitApplication（UI 显示未确认，不关闭，可重试保存/撤销）。
  3. 保存成功→`ai.apply.commit({generationId,afterFrom,afterTo})`；若 ok 更新 history state/dto、关闭 dialog、恢复焦点到结果末尾/新选区末尾（由 editor handle 提供 focusRestoredResult），显示 notice。commit失败按 §5.4 处理（内容在编辑器仍可 Ctrl+Z，不重复写）。
  - 大纲类似：`onApplyOutline` 由 Workspace 协调切到 outline、调用 OutlineViewHandle.applyAiOutline、flush outline、commit；成功关闭并提示。必须验证已有大纲替换前确认；空大纲直接写入。回退 `onRevert` 先 `ai.apply.prepareRevert`（当前保存 DB 校验），如 allowed 则通过编辑器将 after 范围替换为 beforeText（或恢复大纲）并 flush，save ok 后 commitRevert；无法匹配/已变化仅禁用，不调用编辑。正文回退必要时先切回该 work/章 writing 视图并加载；若当前正文另有未保存改动先 flush 或提示，避免丢失。E2E 必须覆盖成功回退与后续编辑→禁用。
- `AiHistoryPanel` 使用 `ai.history.list(workId|null)`：作品内显示当前 work；Library 显示 null bucket（§3.6）。点选时按需 `history.get`（token 丢弃过期），详情只读渲染纯文本；删除/清空 ConfirmDialog；回退按钮状态来自 DTO 的服务端可回退标志（进入时/操作后刷新），本地 renderer 不自行假定可回退。历史操作无网络。关闭历史详情不丢生成草稿/current prepared；但返回写作辅助时控件若已变会重新 prepare。
- 样式/无障碍：所有弹出用现有 Radix Dialog/AlertDialog，Tab/roles/aria-label/aria-selected/aria-pressed/aria-describedby；状态角色按 design；reduced-motion 保留文字；响应式按 design 1100/1024/640 规则。不新增外部依赖；如需 icon 用已有 lucide-react。

---

## 八、测试、性能与质量门控

### 8.1 单元（纯 core，Vitest）
- 模板：内置六能力完整性/只读；变量解析多条/空白/重复/未闭合/未知/行号；单遍展开（插入含 `{{work_title}}` 字面不二次展开）、context 去重规则、instruction/title 单独。
- 上下文：来源选择组合、码点计数（中文/emoji）、limit边界1000/12000/50000、超限阻断、cursor 截取对称/保留完整选区/选区本身超限仍拒绝、其他来源过大、无上下文/空章/无关联不出现在摘要；contextChars 等于实际素材。
- SSE/响应：任意 chunk 切分（含多字节中文/emoji、CRLF/多行 data/注释）、role-only、usage final、无 DONE、有 finish_reason、无效 JSON/无 choices/空流、非流 JSON、reasoning_content 忽略、超2MiB/200k输出、规范化（CRLF/空/全角空格保留）。 
- URL/规范化/差异/安全脱敏：loopback http/remote http拒绝、https/路径前缀/尾斜杠/已含 chat/completions、userinfo/hash拒绝、redirect/证书错误映射；`normalizeAiOutput`；diff 纯文本；错误清洗不吐 Key/头。

### 8.2 集成（真实临时 SQLite + 本地 Node fake HTTP server）
- Provider：新建/编辑留空保留 Key/替换、删除当前不自动切换、内容/长度校验、事务失败回滚、加密假 cipher 的可逆性；**DB 文件/所有列/日志不含明文 Key**；解密失败/安全存储不可用可读错误且不发送；默认无当前/首条当前/设置 active 持久。
- Templates：内置+自定义 CRUD/复制关系/删除不改历史/内置改删拒绝/非法 capability/变量错误。
- 上下文：真实作品多卷章、正文 PM、选区/光标、work/chapter outlines、关联实体/情节线 vs 未关联/已删章、跨作品隔离、target捕获、源变更后 start stale；prepare/list 前后 DB 不变且 fake server 零请求。
- 流/取消：fake server 按块发 SSE 延时，事件 delta 顺序、completed 同步 history/usage；cancel 中止 socket 并终态 cancelled partial不可应用；401/403/429/500/无效响应/空/超限/流断/超时→failed 中文脱敏，fetch 次数恒为1（无自动重试）；新 start/切换 context/destroy 取消旧任务；事件旧 requestId 被丢弃（renderer契约测试）。
- History：每作品/未关联 bucket倒序、详情、200裁剪只删终态最旧、删单/清空、活动保护、running 启动恢复 failed interrupted、恢复后无自动请求；应用记录/回退前后快照、目标变化 return allowed:false/commit conflict、已回退不可重复、删除作品/回收站/恢复/硬删级联、章节删除历史保留、四格式导出/作品包不含历史/prompt。
- IPC：新 channel 白名单/sender检查/未知 payload/字段 type/length、DTO 永不泄密/密文；events只到该窗口；非主进程不直接 fetch。
- 兼容：v0.5 临时库升级 0006 旧表/数据逐表一致；备份/恢复含新表与密文，旧 v0.5 备份升级；workPackage v3 unaffected；旧测试全回归。
- 正文应用通过编辑器集成/E2E验证（不是 main 直接 setText）；主进程 commit 校验用真实 DB，独立 test 覆盖过期 from/to 返回 CONFLICT。

### 8.3 E2E（Playwright Electron，隔离 userData；工作区起本地 fake server）
- 启动无请求：fake server 计数0；打开/关闭 AI 面板/配置/历史/自动保存仍0；未配置按钮禁用原因；no `fetch` in renderer（page 内检查 CSP/无直接外联可选）。
- 配置 UI：添加 loopback配置/模型/假 Key，保存后 Key不回显、列表切换当前、留空编辑保留旧 Key可生成、替换新 Key旧失效；测试连接计数+1成功，失败401等显示脱敏且不自动重试；真实 DB 扫密文无明文；删除当前不自动切。
- 模板：复制内置改名称/变量/保存/未知变量错误/删除确认不改历史。
- 六能力用 fake server 固定 SSE 响应：续写插入光标处、扩写/缩写/润色差异预览替换原选区、一次 Ctrl+Z 恢复；起名逐条/全部复制且作品不变；章节大纲替换/空写入只改大纲，Ctrl+Z 按可实现路径验证；每类历史都有完整记录/usage。
- 上下文/超限：选/取消来源 fake server捕获请求 JSON 验证内容 inclusion/exclusion，摘要字数一致；超限阻断、确认截取后实际字数匹配；过时 prepare（保存后/程序性改）返回 stale 重新摘要不自动请求。
- 取消/失败：延时 SSE 中点击取消/关闭确认/切章，请求中止计数/不自动重试/partial不可用；断网（停server）/500/429/401显示设计文案且原稿不变。
- 历史/回退：200条 fixture（直接DB）列表、删除/清空确认、详情模板快照不受后续编辑影响；成功应用后文本仍匹配→撤销恢复前后；之后编辑目标→禁用；不覆盖新编辑。
- Dirty guard：Library 与 Workspace 打开 provider/template 有未保存修改触发窗口关闭提示；v0.5 素材 dirty 守卫仍回归。窄窗1024×640/1280×800关键按钮可达；键盘 Tab/Esc/焦点回切；浅深主题冒烟。
- 真实服务人工验收另列（见 PRD/设计），E2E只用本地假服务，不访问外网真实 Key。

### 8.4 性能与门控
- `STARDRAFT_PERF=1` 新条件用例：约 200 条历史（含长输出数据集）`history.list`/`get` + 打开本地交互实现 ≤300ms 目标（service 层实测写报告，renderer 单列不冒充）；prepare 50,000 字符上下文/大章截取计数和摘要 ≤300ms 目标；SSE 解析 1MB chunk 流 CPU 不阻塞事件循环（timer lag 记录、无硬设未知指标）；无自动请求/内存 activity 表清理（完成后 size0）测试。
- 通过门控：typecheck、lint、test、test:coverage（core/main/persistence/IPC line ≥80%，目标不低于 v0.5 的91%作参考不强制）、build、E2E、性能。提供 `test-cases.md`（BDD/TDD矩阵）与 `test-report.md` 实际结果；六能力真实样例需所有者 Key。`STARDRAFT_PERF` 与真实服务默认不跑/不联网。
- 人工验收：真实 OpenAI 兼容 endpoint 六能力输出、复制/应用/撤销/取消/历史回退、明文 HTTP 拒绝、备份换机 Key不可用重输入、窄窗/键盘/输入法不误触。

---

## 九、实现顺序（获批后）

1. **核心与契约：** 内置模板、变量校验/展开、规范化/diff、SSE parser、URL helper + 单测；shared types/schemas/ipc skeleton。
2. **存储/安全：** `schema.ts` 四表和内部 key → `pnpm db:generate` → 名 `0006_v06_ai.sql`；provider/template 服务、cipher 适配器、history/recovery；`pnpm typecheck`/迁移/单测。
3. **上下文与运行时：** context prepare/target/limit/截断、AiRuntime/fetch client/SSE/取消/事件、请求生命周期、历史200/清理；本地假 server 集成测试。
4. **Renderer 基础：** AiAssistantDialog 外壳三页签、Providers/Templates UI、dirty/window guard；workspace/library入口、store刷新。
5. **生成与预览：** context picker/prepare 摘要、流式事件 state、Diff/结果、取消/失败/错误、editor handles/capture/apply/undo 正文；起名/大纲应用。
6. **历史与回退：** history panel、apply/revert commit、主进程校验、E2E Ctrl+Z/回退/不覆盖；性能基准、覆盖率、E2E 全回归、documentation、版本0.6.0。
7. **验收：** `docs/v0.6/test-cases.md`、`test-report.md`；请所有者真实服务人工验收，通过后才打包/Stage5。

每片完成即运行相关测试；不得先合半截迁移/不可用入口。若估算超 10 人日或两项返工失败，按 task-plan §六止损拆范围，不静默扩期。

---

## 十、风险、待确认与评审关注点

1. **明文泄露风险最高。** Key 不落 DB 明文、不带入日志/错误；renderer 只能在输入草稿持有新值、保存后清空；测试必须扫 DB/日志。`safeStorage` 在测试/E2E 可用性需实测，fake cipher 只测试容器，不冒充生产安全。
2. **流式/取消竞态。** 事件可能晚于 cancel/关闭；全部按 requestId + runtime token 丢弃过期，终态 DB 只写一次，runtime dispose 中止所有；不自动重试。通过 fake server 延时/切断测试。
3. **应用/回退的撤销与陈旧目标。** 核心难点是 renderer 编辑器 undo vs main 历史校验；采用双端校验、保存后 commit、范围/快照匹配，不直接 DB 改正文；若实现中 TipTap `insertContentAt` 的 afterTo/undo 行为不符合测试，改用显式 PM transaction + `addToHistory`。Outline textarea 的一次 undo 需适配并 E2E；失败则按 PRD 暂停该项验收，不宣称已实现。
4. **多供应商兼容。** 仅承诺 OpenAI 兼容 Chat Completions 流式/非流 JSON 基本形态；不保证所有第三方私有扩展、reasoning/tool/multimodal、所有模型都支持 token 用量或相同超时。以可读错误/无自动重试处理；不因此扩大依赖或偷偷换协议。
5. **数据增长与隐私。** 每作品 200 条含完整 prompt/output 会占用磁盘；上限、删除/清空、备份隐私与日志脱敏需覆盖；如需更小保留，请 PRD 变更确认，不在实现中悄悄缩减。生成历史不导出、不进作品包。
6. **待确认的设计澄清：** §3.6 作品库起名的 `work_id=NULL` 历史在作品库「生成历史」可见（否则违反“每次真实请求可查看历史”）；请 tech 评审明确接受或给替代方案。
7. **无真实服务账号时：** 自动测试全用本地假服务验证协议/流/错误；真实模型质量/相容性需所有者在人工验收时提供测试端点与 Key；不能用假测试证明真实服务可用。
8. **版本顺序：** v0.5 人工验收仍未记录通过；本方案只讨论 v0.6，不改 v0.5 状态/发布文档；不依赖 v0.5 待验收项作为前提。
9. **性能/工具：** Electron `net.fetch` 行为、safeStorage 与 Vitest/测试环境适配需在实现前做小验证；不引入 `openai` SDK、axios、event-source 等包，除非有新决策记录并评审。

---

## 十一、实现后需同步的文档

- `docs/DATABASE.md`：登记 `ai_providers`（密文列）、`ai_prompt_templates`、`ai_generations`、`ai_generation_applications`、内部 `aiActiveProviderId`、生命周期/删除级联/备份与健康警告。
- `docs/ARCHITECTURE.md`：AI 客户端网络边界、模块、术语（AI 服务商、Prompt 模板、上下文预算、生成历史、应用/回退）；更新当前状态仍标 Stage4/人工验收未完成直至证据。
- `docs/specs/TECH_STACK.md`：无新依赖决策、Electron `net.fetch`/safeStorage 使用；如果引入包需决策记录。
- `docs/v0.6/{test-cases,test-report}.md`：执行后填真实输出、覆盖率、性能数字、人工验收结果；不上调人工门控。
- 版本/门控与 INDEX/progress 同步；未实现/未测试项如实列风险，不以模拟冒充实网/人工通过。

---

## 评审

✅ 已确认 — 2026-12-20，Rimon

项目所有者于 2026-12-20 回复「v0.6 tech 通过」，确认全部技术方案，包括 §3.6 作品库未关联起名历史在作品库「生成历史」中可见的最小澄清，以及 §五流式/应用/回退边界。状态改为已确认，进入 Stage 4 测试设计与实现。

## 变更记录

| 日期 | 版本 | 变更 | 确认 |
|---|---|---|---|
| 2026-12-20 | v0.6 tech 草稿 | PRD/design 已确认；起草无新依赖的实现方案：4 张新表/0006、纯 core 模板/上下文/SSE/diff、安全加密 Provider/Template 服务、每窗口 runtime 流式取消/事件、prepare 快照、主进程校验+renderer 编辑器应用/回退、历史 200/恢复、测试/性能/风险与实现顺序 | 待评审 |
| 2026-12-20 | v0.6 tech 确认 | 项目所有者回复「v0.6 tech 通过」，确认全部方案与 §3.6 最小澄清，进入 Stage 4 | 已确认 · Rimon |
| 2026-12-20 | v0.6 预设补充 | 按所有者反馈新增 `ai-provider-presets.ts`；Provider 表单选择预设后填 name/baseUrl，模型仅参考 placeholder；全部 URL 仍走原安全校验；不新增依赖/网络/机密 | 已实现 · 所有者直接需求 |
| 2026-12-20 | v0.6 章节正文能力补充 | 能力 union/CHECK 增 `chapter_body`，新增 `builtin:chapter_body` 模板；target 为 `kind='body', mode='replace_all', from=0..doc.content.size, expectedText=docToText`；新增编辑器 `replaceAiChapter` 单次事务整章替换，apply/commit 接收 afterFrom=1，revert plan 携带 mode；已有正文需确认；不改依赖/网络/密钥边界 | 已实现 · 所有者直接需求 |
| 2026-12-20 | v0.6 连续性上下文补充 | `AiContextSourceKey`/Zod 增 `previous_tail`（最多 8 项）；context 按卷/章 sortOrder 取当前之前最近一条未删除章节，读其已保存文档，从尾部取 `PREVIOUS_CHAPTER_TAIL_CHARS=3000` 个 Unicode 码点，带章名/截断提示作为一个来源；损坏上一章正文时阻断 prepare；内置 `chapter_body` 增承接规则；renderer 默认加入并显示，预算计入总上下文 | 已实现 · 所有者反馈 |
| 2026-12-20 | v0.6 可读性改版 | `AiAssistantDialog` 增嵌套 Radix 预览弹窗展示 `renderedPrompt`（16px 等宽不适用，改 UI 字体 1.9 行距、只读复制、关闭返回）；复制采用 clipboard API 失败后用户手势 execCommand fallback（打包环境 clipboard 权限拒绝），修复历史/结果复制按钮。`OutlineView` 增 chapter/work 专注标签，两面板保持挂载用 hidden 切换以保留 refs/草稿/自动保存守卫；CSS 全宽 16px/1.9 文本区；v03 E2E 选择器随标签调整 | 已实现 · 所有者反馈 |
