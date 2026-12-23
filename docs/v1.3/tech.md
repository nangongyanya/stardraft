# v1.3 技术方案 — AI 文本落地（Markdown 原样保留 + 只读预览）

> 星尘手稿（Stardraft）· 技术方案文档 · Stage 3
> **状态：** ✅ 已确认（所有者 2026-12-23「v1.3 tech 通过」；同日二次修订为「原样保留 + 预览」口径）。上游已确认：[prd.md](./prd.md)、[design.md](./design.md)。
> **本文档不确定产品范围**；与 PRD 冲突以 PRD 为准，与 design 冲突以 design 为准。

**版本：** v1.3 / 1.3.0（已确认；2026-12-23 人工验收通过，未打包）
**当前基线：** package `1.2.1`，HEAD `77e08f9`；Electron 45.8.2 / React 19.3.1 / TipTap 3.35.2 / better-sqlite3 13.2.0 / TypeScript 5.9.3 / Vitest 5 / Playwright。

---

## 一、方案总览与关键取舍

| 判断 | 结论 | 理由 |
|---|---|---|
| Markdown 解析放哪 | **只在渲染层**（`src/renderer/src/lib/markdown/tokens.tsx`） | 主进程完全不需要解析 Markdown：预览在渲染层；批量替换是纯文本替换。渲染层打 Vite 包，ESM-only 依赖无外部化风险 |
| 依赖 | `marked@18.4.1`（精确锁定，MIT，零运行时依赖） | 只用 `marked.lexer()` 出 token 树；**不用** `marked.parse()`、不碰 `innerHTML`，因此不引入 sanitizer |
| 主进程是否新增表 | **不新增** | 字段仍纯文本；批次撤销用「章节快照 + 一个批次 JSON 侧车文件」 |
| 正文替换执行模型 | **渲染层驱动分批**（每批一次 IPC，主进程无长任务、无内存计划态） | 可中断、可重试、可单测；主进程不持有跨请求状态，重启不残留半状态 |
| 分块粒度 | 每批 **40 章**（PRD 允许 20–50） | 单批事务写 ≈ 40 章，百万字下预计 < 400ms，既能压住事务大小又不至于 312 次往返 |
| 字数口径 | 只改 `chapters.word_count` 与 `works.updated_at`，**不写 `daily_stats`** | 替换不是"今天写的字"，避免今日新增失真（PRD §六 固定口径） |
| 当前编辑章冲突 | 渲染层先 flush → 分批应用 → 若当前章在命中集内则 `chapters:get` 重载 TipTap 文档 | 否则编辑器内存旧文档会在 800ms 自动保存时把替换结果写回旧内容 |

**零迁移的证据链：** 章节快照表 `kind` 的 CHECK 为 `auto/manual/pre_restore`，批次快照复用 `manual` + `note`；侧车文件写在数据目录，不进库。本版**新增零张表、零个设置键**，并删除首版引入的 `settings.markdownPaste` 读写代码（该键只在代码里读写，未进任何迁移）。

---

## 二、依赖与决策记录

### 2.1 引入 `marked`

```bash
pnpm add marked@18.4.1 --save-exact
```

- 版本：**18.4.1**（2026-12-23 npm latest），`license: MIT`，`engines.node >= 20`，`type: module`，**仅提供 ESM 入口**。
- 只 import `{ lexer }`（按需，tree-shaking 后增量约 30–45KB 未压缩）。
- 不引入：任何 sanitizer、任何 HTML 渲染器、任何 diff 库、任何 Markdown 编辑器（CodeMirror/ProseMirror 扩展）。

### 2.2 `docs/specs/TECH_STACK.md` §4 追加记录（实现时与代码同一次提交写入）

| 日期 | 关注点 | 选项 | 决策与理由 | 决策人 |
|---|---|---|---|---|
| 2026-12-23 | v1.3 Markdown 词法解析 | 自研行级解析 / `marked` / `markdown-it` | 采用 `marked@18.4.1`：只用 `lexer()` 的 token 树，渲染层自写 token→React（不生成 HTML、不用 `innerHTML`、不引 sanitizer）；解析结果**只用于只读预览**，不参与任何字段写入。与 2026-12-19「不引入 Markdown 解析库」记录并存：那条约束的是**导出侧**，本条只放开**预览侧** | 项目负责人（v1.3 tech 评审） |

**为何主进程不需要它：** `electron.vite.config.ts` 的 `main`/`preload` 用了 `externalizeDepsPlugin()`，若 `src/core` 引用 `marked`，构建产物会留下 `require('marked')` 指向 ESM-only 包，存在运行期加载风险。把解析关在渲染层，从结构上避开该风险，也避免主进程包体增加。

### 2.3 若 18.4.1 在本机 Vite/Vitest 解析失败（预案）

按顺序尝试，均不改产品行为：① 在 `tests/unit/renderer` 与 renderer 构建里确认走 ESM（Vite 默认）；② 回退到同一 minor 的上一 patch；③ 回退 `marked@12.0.2`（同样 ESM，API `lexer` 稳定）。**不同时引两个解析器**。

---

## 三、渲染层：只读预览

### 3.1 模块划分（最终形态）

```
src/renderer/src/lib/markdown/
└── tokens.tsx       // MarkdownPreview({source}) —— marked.lexer() -> React 节点（只读）
src/renderer/src/components/
└── MarkdownFieldPreview.tsx  // MarkdownSplitToggle / MarkdownSplitPane / MarkdownPreviewButton
```

- 全部为**纯组件**：无 IPC、无文件、无网络；`marked` 只在 `tokens.tsx` 里出现。
- 首版的 `detect.ts` / `convert.ts` / `inline.ts` / `blocks.ts` / `count.ts` / `useMarkdownPaste.ts` / `MarkdownCompareDialog.tsx` / `core/markdown-bundle.ts` / `main/services/markdownBundle.ts` **全部删除**（转换路线作废）。
- `tokens.tsx` 自带 `MarkdownTokenLike` 类型（不再依赖 `inline.ts`）。

### 3.2 渲染实现要点

- 入口 `MarkdownPreview({ source }: { source: string })`：先把 `\\r\\n?` 统一成 `\\n`，再 `lexer()`；`lexer` 抛错时降级为 `<pre class="md-code">{source}</pre>`，不白屏。
- 块级：`heading`（`depth` 取 1–4，更深按 4）/ `paragraph` / `text` / `code` / `blockquote` / `list` / `table` / `hr` / `space`（不渲染）/ `html`（按纯文本）。
- 行内：`text` / `escape` / `strong` / `em` / `del` / `codespan` / `br` / `link` / `image` / 其余降级为文本。
- 链接渲染成 `<span class="md-link">文字<span class="md-link-url">（地址）</span></span>`，**不创建 `<a>`**；图片渲染成 `［图片：alt］`，**不创建 `<img>`、不读 `src`**。
- 列表用真实 `<ul>` / `<ol>` + `::marker`，嵌套列表递归渲染；表格用真实 `<table>` / `thead` / `tbody`。
- 输出容器固定 `<div class="md-preview">`；**禁止** `innerHTML` / `dangerouslySetInnerHTML`。

### 3.3 挂载与状态

| 组件 | 用途 | 关键约束 |
|---|---|---|
| `MarkdownSplitToggle` | 宽字段的 `预览` / `收起预览` 开关 | `btn btn-ghost btn-small`、`aria-pressed`、`Eye`/`EyeOff` 图标 |
| `MarkdownSplitPane` | 分屏右栏（`open` 为假时不渲染） | `role="region"` + `aria-label="<字段名>预览"`，容器 `.md-split-pane` |
| `MarkdownPreviewButton` | 窄字段按钮 + Radix Dialog 弹窗 | `aria-haspopup="dialog"`；标题 `预览 · <字段名>`；空内容显示空态；底部 `关闭` |

- 分屏开关状态存在各视图组件内部（`useState`），**不写入设置、不持久化**；组件卸载即复位。
- 输入驱动：预览直接以字段当前值作为 `source` 渲染；超长文本按 §六 的预算决定是否节流（默认直接渲染，实测超标再降级）。
- `.outline-textarea` 自带 `width: 100%`，放进 `.md-split` 必须由 `.md-split > textarea { flex: 1 1 0; width: auto; }` 覆盖，否则分屏被撑成上下堆叠。

### 3.4 已删除的 IPC / 设置 / 代码（本版必须一并移除）

| 对象 | 处理 |
|---|---|
| IPC `markdown:buildWorkBundle`（`api.ts`、`preload/index.ts`、`ipc.ts`、`register.ts`、`handlers.ts`、`schemas.ts` 的 `markdownBundleRequestSchema`） | 删除 |
| IPC `settings:setMarkdownPaste`（`api.ts`、`preload`、`ipc.ts`、`register.ts`、`handlers.ts`、`schemas.ts`、`services/settings.ts`、`SettingsDto`、`DEFAULT_SETTINGS`、`SettingsDialog.tsx` 的开关段） | 删除 |
| `src/core/markdown-bundle.ts`、`src/main/services/markdownBundle.ts`、`src/renderer/src/components/MarkdownCompareDialog.tsx`、`src/renderer/src/lib/markdown/{detect,convert,inline,blocks,useMarkdownPaste}.ts` | 删除文件 |
| `docs/DATABASE.md` 中 `settings.markdownPaste` 登记 | 删除该行 |

- `app:copyText` IPC **保留**：`AiAssistantDialog`、`HomeFooter`、`CreativeCenterDialog`（复制姓名）、`ChapterCreationView` 仍在用，只删「复制为 Markdown」「复制转换结果」两个入口。

---


## 四、主进程：批量替换

### 4.1 服务与纯函数

```
src/core/batch-replace.ts          // 纯函数：文本替换 + 文档替换 + 正则校验
src/main/services/batchReplace.ts  // 事务、快照、侧车文件、进度与撤销
```

`batch-replace.ts` 导出：

```ts
export interface ReplaceOptions { caseSensitive: boolean; regex: boolean }
export interface TextReplaceResult { text: string; hits: number }
export function buildMatcher(query: string, options: ReplaceOptions): (input: string) => number
export function replaceInText(text: string, query: string, replacement: string, options: ReplaceOptions): TextReplaceResult
export function replaceInDoc(doc: PmDoc, query: string, replacement: string, options: ReplaceOptions):
  { doc: PmDoc; hits: number; skippedCrossParagraph: number }
```

- **纯函数、无 I/O**，全部由 `tests/unit` 直接覆盖。
- 正则：用 `new RegExp(query, caseSensitive ? 'g' : 'gi')`；非法即抛 `validation`（在 preview 阶段就拦）。
- `replaceInDoc` 按段落处理：段落内把 `text` 节点拼接成一行定位，命中区间按"合并为一个文本节点 + 保留命中起点所在节点 marks"重写该段；跨段落命中计入 `skippedCrossParagraph`，不改内容。

### 4.2 三个 IPC 操作

| 通道 | 语义 | 是否写库 |
|---|---|---|
| `batchReplace:preview` | 按范围扫描，返回统计与命中清单（截断后） | 否（只读事务） |
| `batchReplace:prepare` | 建整库备份（`createBackup`，kind `manual`）、分配 `batchId`、写批次侧车文件骨架 | 是（备份 + 侧车文件） |
| `batchReplace:applyChunk` | 应用一批（≤40 章）章节正文 + 一次性应用文本字段（仅首批） | 是（单事务） |
| `batchReplace:undo` | 按 `batchId` 恢复该批全部章节与文本字段 | 是（单事务 + 恢复前 `pre_restore` 快照） |

请求/响应类型放 `src/shared/types.ts`，Zod 放 `src/shared/schemas.ts`，通道常量放 `src/shared/ipc.ts`，并加入 `src/main/ipc/register.ts` 的 `INVOKE_CHANNELS` 白名单与 `handlers.ts` 的 `switch`（沿用现有 `parseRequest` + `Result<T>` 模式，不新增信封）。

**preview 请求**

```ts
interface BatchReplacePreviewRequest {
  query: string
  replacement: string
  options: ReplaceOptions
  scope: {
    workOutline: boolean
    chapterOutlines: boolean
    settingLibrary: { summary: boolean; detail: boolean; relationship: boolean; timeline: boolean } | null
    storyBible: { readable: boolean; summaryDraft: boolean; voiceNote: boolean } | null
    materials: boolean
    chapterBody: 'none' | 'all' | 'volume' | 'selected'
    volumeId?: string
    chapterIds?: string[]
  }
}
```

**preview 响应**

```ts
interface BatchReplacePreviewResult {
  totalHits: number
  chapterCount: number
  estimatedChars: number
  skippedCrossParagraph: number
  quoteHits: number
  groups: { kind: BatchTargetKind; hits: number; items: number }[]
  hits: BatchHitRow[]        // 最多 500 行
  more: number               // 未返回的行数
  chapterIds: string[]       // 命中章（渲染层据此切批）
  textTargets: BatchTextTarget[]   // 命中的文本字段（含 id/field/hits）
  warnings: string[]         // 引句警示、跳过警示
}
```

- `quoteHits` 的算法：把命中的章节正文纯文本里，与 `story_evidence.quote_text` / 审校引句做包含判断（复用 `findStoryQuote` 的 `normalizeStoryText` 语义，避免大小写/NFC 差异误判）。这一步只统计**落在引句内部**的命中数。
- preview 只读：使用 `db.transaction` 内 `SELECT`；不触碰 FTS 队列与 `daily_stats`。

**applyChunk 请求**

```ts
interface BatchReplaceApplyRequest {
  batchId: string
  query: string
  replacement: string
  options: ReplaceOptions
  chapterIds: string[]        // 本批 20–50 章
  textTargets?: BatchTextTarget[]   // 仅首批传
}
```

**applyChunk 响应**

```ts
interface BatchReplaceApplyResult {
  batchId: string
  chaptersDone: number
  hits: number
  skippedCrossParagraph: number
  currentChapterStale: boolean   // 当前打开章是否被改（渲染层据此重载）
}
```

### 4.3 单批事务内的写入顺序

1. `getChapterContent` 读原 doc → `replaceInDoc` 得到新 doc、hits、skipped。
2. 若 hits = 0 且标题未变 → 跳过该章（不建快照、不写库）。
3. 写快照：`chapter_snapshots` 一条（`kind='manual'`，`title` 原章名，`contentJson` 原 doc，`wordCount` 原字数，`note = '批量替换前 · ' + batchId`）。
4. 更新章节：`content_json`、`word_count = countDoc(newDoc)`、`updated_at`。
5. 更新作品 `updated_at`。
6. `markChapterSearchDirty(tx, [chapterId])` 入 FTS 队列（索引失败不回滚数据，沿用既有队列语义）。
7. **不写 `daily_stats`**。
8. 首批额外写文本字段：大纲、设定实体/关系/事件、故事圣经文本字段、素材正文；写入前把**原值**追加进批次侧车文件（`batch-replace-<batchId>.json`，位于 `paths` 的数据目录下 `batch-undo/`），供撤销还原。

### 4.4 撤销本批次

`batchReplace:undo({ batchId })`：

1. 查 `chapter_snapshots` 中 `note = '批量替换前 · ' + batchId` 的最新快照（按章去重）。
2. 单事务：为每章写一条 `pre_restore` 快照 → 把章节 `content_json/word_count/updated_at` 还原 → 入 FTS 队列 → **不写 `daily_stats`**（与替换同口径，撤销也不是"今天写的字"）。
3. 从侧车文件读文本字段原值并写回。
4. 全部成功后删除侧车文件；失败则回滚事务、保留侧车文件供重试。
5. 侧车文件保留策略：最多 5 个，超出的按创建时间删最旧（不影响库）。

### 4.5 与既有不变量的协作

| 不变量 | 本方案如何保持 |
|---|---|
| 主进程唯一写者 | 全部写库在 main；渲染层只发 IPC |
| 自动保存/flush | 替换前由渲染层调用既有 `chapters:saveDraft` 完成 flush；失败即中止 |
| 脏守卫 | 替换期间禁用章节切换与页签（design §3.3）；关闭握手沿用 `close-coordinator` |
| 快照语义 | 批次快照复用 `manual` + `note`；不新增 `kind` 枚举（避免 CHECK 变更 = 避免迁移） |
| FTS 为派生数据 | 只入队不直写 `search_fts`；索引坏了可重建 |
| 无网络 | 解析在本地；`connect-src 'none'` 不动 |

---

## 五、已删除：复制为 Markdown 与设置项

首版的「复制为 Markdown」与「粘贴时自动转换」设置项随转换路线一并作废，代码层面不留残壳：

| 对象 | 处理 |
|---|---|
| `core/markdown-bundle.ts` 的 `buildWorkMarkdownBundle` / `buildEntityMarkdownBundle` | 删除文件 |
| 主进程 `services/markdownBundle.ts` 与 IPC `markdown:buildWorkBundle` | 删除 |
| 设定库实体详情头部「复制为 Markdown」按钮 | 删除按钮与 `copyEntityMarkdown` |
| 大纲页「复制为 Markdown ▾」菜单 | 删除按钮与 `copyBundle` |
| 设置页「粘贴与纯文本」分区与 `settings.markdownPaste` 全链路 | 删除 |

**保留**：`app:copyText` IPC 与 `lib/clipboard.ts`（其他入口仍在用）。

---


## 六、性能预算与测量

| 场景 | 预算 | 测量方式 |
|---|---|---|
| 单字段预览渲染（20,000 字，含标题/列表/表格） | ≤ 100ms | `tests/unit/renderer` 里用 `performance.now()` 断言（Node 环境） |
| 预览弹窗首次打开（20,000 字） | ≤ 200ms | 同上（token 生成 + 组件渲染分开计时） |
| preview 扫描 1,000,000 字 / 500 章 | ≤ 1,500ms | `tests/integration` + `STARDRAFT_PERF=1` 条件下跑真实规模的合成库（沿用 v0.3/v1.2 的 1M 字夹具生成器） |
| 单批 40 章应用 | ≤ 400ms | 同上，断言单批耗时 |
| 撤销 300 章 | ≤ 1,500ms | 同上 |

- 主进程 `better-sqlite3` 为同步 API：preview 与单批都不做分片让出；若实测超预算，优先把 preview 的正文扫描改为「先按章取 `content_json` 长度估算 + 仅命中章解析」，而不是引入 worker。

---

## 七、测试计划

### 7.1 单元（`tests/unit`、`tests/unit/renderer`）

| 文件 | 覆盖 |
|---|---|
| `tests/unit/renderer/markdown-tokens.test.tsx` | token→React：1–4 级标题、无序/有序/嵌套列表、表格、引用、代码块与行内代码、加粗/斜体/删除线、链接（不产生 `<a>`）、图片占位（不产生 `<img>`）、分隔线、行内 HTML 按纯文本、空内容 |
| `tests/unit/batch-replace.test.ts` | 纯文本替换（大小写、正则、非法正则、特殊字符 `$&`）、`replaceInDoc` 段落粒度、跨节点合并 marks、跨段落跳过计数 |

- 首版的 `markdown-convert.test.ts`、`markdown-detect.test.ts`、`markdown-bundle.test.ts`、`settings-markdown-paste.test.ts` 随功能删除。

### 7.2 集成（`tests/integration`）

`tests/integration/batch-replace.test.ts`：

1. preview 只读：调用前后 `chapters`、`daily_stats`、`search_fts`、`chapter_snapshots` 行数与内容一致。
2. 单批应用：命中章 `word_count` 正确、`daily_stats` 不变、FTS 队列新增行、快照 `note` 含 `batchId`。
3. 文本字段只在首批写：第二批传 `textTargets` 应为空（服务端忽略）。
4. 撤销：章节恢复逐字节一致、文本字段恢复、恢复前写 `pre_restore` 快照、侧车文件被删除。
5. 失败回滚：注入写库失败（沿用既有 `STARDRAFT_E2E`/测试注入风格），批内 0 变更。
6. `quoteHits` 统计与 `findStoryQuote` 语义一致（NFC/大小写）。

`tests/integration/settings.test.ts`：断言 `SettingsDto` 不再含 `markdownPaste`（键已删除）。

### 7.3 E2E（`tests/e2e/v13.spec.ts`）

1. 大纲分屏：写入 Markdown 原文 → 断言 textarea 值与原文逐字节一致 → 点 `预览` → 断言 `.md-split-pane .md-preview` 内 `h2` 与两个 `li` → 值仍不变 → 点 `收起预览` → 预览节点移除。
2. 设定库弹窗：新建实体填 `**北境**来的剑客` → 点摘要字段的 `预览` → 断言弹窗里 `.md-preview strong` 为 `北境` → `关闭` → 字段值不变 → `取消` 复位。
3. 批量替换（章节正文 + 文本字段）：试运行 → 应用 → 断言正文变化与字数、`撤销本批次` 后恢复。

> E2E 运行前置：必须由**非沙箱父进程**启动（自己的终端 / 交互式计划任务 / WMI 拉起 `cmd`），否则 Electron 无法提交 SQLite journal，全部 30s 超时。跑前 `Stop-Process -Name electron`，跑完删 `test-results` 与临时脚本。
> 注意：Radix Dialog 打开时背景字段会进入 `aria-hidden`，此时对背景做 `getByRole` 断言会 0 命中——先断言字段值，再开弹窗；关闭按钮用 `{ name: '关闭', exact: true }` 避开右上角 `关闭预览`。

### 7.4 门禁

`pnpm typecheck` / `pnpm lint` / `pnpm test` / `pnpm test:coverage` / `pnpm test:e2e` / `pnpm build` 全绿；沿用 PRD NFR-06：core / persistence / IPC 行覆盖 ≥ 80%，新增 `markdown/`、`batch-replace.ts`、`batchReplace.ts` 行覆盖 ≥ 85%。

---

## 八、文档与配置同步清单

| 动作 | 文件 |
|---|---|
| 追加依赖决策记录 | `docs/specs/TECH_STACK.md` §4（表格行，见 §2.2） |
| 删除已作废的 IPC 与设置键登记 | `docs/DATABASE.md` 删除 `settings.markdownPaste` 行 |
| 按钮使用规则 | `docs/specs/DESIGN.md` 已覆盖六变体，无新增变体，不改 |
| 测试与命令 | `docs/RUNBOOKS.md`「E2E 需非沙箱父进程」条目已存在，不重复 |
| 索引登记 | `docs/INDEX.md` v1.3 小节更新状态 |
| 进度与计划 | `docs/misc/progress.md`、`docs/misc/task-plan.md` 状态行随 gate 更新 |

**不产生迁移：** `pnpm db:generate` 在本版实现完成后应仍输出 `No schema changes, nothing to migrate`；若出现迁移文件，说明方案被偏离，必须停下来复查。

---



---

## 九、风险与缓解

| 风险 | 影响 | 缓解 |
|---|---|---|
| `marked` 版本行为变化（token 形状） | 转换结果漂移 | 精确锁 `18.4.1`；token 消费只依赖稳定字段（`type`/`depth`/`text`/`tokens`/`header`/`rows`），单测锁定 |
| 正则灾难性回溯 | 主进程卡死 | 正则只作用于**单段落文本**（≤ 5,000 字）；preview 与单批累计超过 200ms 软阈值即中止该批并报错；正则开关默认关 |
| 当前章被替换后编辑器覆盖 | 数据回退 | 强制 flush + 完成后按 `currentChapterStale` 重载；E2E 覆盖 |
| 300 章批次中途崩溃 | 部分完成 | 每批独立事务 + 侧车文件记录进度；结果页显示"已完成 k/n 批"，可重试或撤销 |
| 侧车文件丢失 | 文本字段无法整批撤销 | 仍有整库备份（prepare 阶段）；撤不了就给可读错误并指向「数据安全」 |
| `lexer` 在超长文本卡顿 | 粘贴卡顿 | 20 万字符上限 + 忙碌态；若实测超标，改为按行切块解析（不改文案与结果） |
| E2E 环境 | 拿不到证据 | 沿用 runbook 的非沙箱启动方式，并在 test-report 里记录实际运行方式 |

---
## 十、实施顺序（每步可独立验证）

1. 渲染核心：`tokens.tsx` 收敛为唯一 `MarkdownPreview` + `MarkdownTokenLike` 内联类型；删除 `detect/convert/inline/blocks/count/useMarkdownPaste`、`MarkdownCompareDialog`、`core/markdown-bundle`、`main/services/markdownBundle`。
2. 删壳：移除 `markdown:buildWorkBundle` 与 `settings:setMarkdownPaste` 两组 IPC（`api`/`preload`/`ipc`/`register`/`handlers`/`schemas`）、`SettingsDto.markdownPaste`、`DEFAULT_SETTINGS.markdownPaste`、设置页「粘贴与纯文本」分区、设定库/大纲页的「复制为 Markdown」入口。
3. 预览组件：`MarkdownFieldPreview.tsx`（开关/分屏/弹窗）+ `.md-split`、`.md-preview*`、`.md-preview-dialog*` 样式。
4. 字段接入：大纲（作品/章节大纲分屏）→ 素材正文（分屏）→ 设定库四字段 → 故事圣经三字段 → 共创场景卡四字段（弹窗）。
5. 测试同步：删旧用例、改 `settings.test.ts`、重写 `v13.spec.ts`。
6. 回归与证据：全量门禁、`docs/v1.3/test-report.md`、`docs/misc/progress.md`。

---

## 十一、留待实现阶段决定（不改变产品范围）

- 输入节流（直接渲染 / `requestAnimationFrame` / 150ms 防抖）与超长文本降级阈值。
- 分屏左右比例（当前 50/50）与窄窗（< 1100px）堆叠断点。
- preview 命中清单 500 行上限的具体值与是否改虚拟列表。
- 批次侧车文件的目录名（`batch-undo/`）与保留数量（初定 5）。

---

## 十二、本方案不引入的内容

- 不新增数据库表/列/迁移；不改 FTS schema；不改字数与每日统计口径。
- 不引入 sanitizer、HTML 渲染、diff 库、第二套编辑器。
- 不把 Markdown 能力放进章节正文（无源码模式、无分屏、无正文 Markdown 输入）。
- 不改 CSP、不开网络、不加遥测。
- 不做 Markdown → 纯文本转换、反向还原、双向同步。
- 不重构既有服务与组件，只做增量接入与一次性拆除。

---

## 十三、下一步与确认

请所有者评审并确认：

1. §二 的依赖引入方式（`marked@18.4.1` 精确锁定、只用于只读渲染）是否接受；
2. §四 的「渲染层驱动分批 + 主进程无长任务」执行模型是否接受（对比方案：主进程长任务 + 事件推送）；
3. §六 的性能预算数值是否需要调整；
4. 确认后回复「**v1.3 tech 通过**」，进入 Stage 4 实施（按 §十 顺序）。

## 确认

✅ **已确认。** 项目所有者于 2026-12-23 回复「**v1.3 tech 通过**」，Stage 3 关闭；同日按「原样保留 + 预览」口径重写 §三/§五/§七，并完成 Stage 4 实施与门禁。

## 变更记录

- 2026-12-23：初稿（转换路线）。确定 `marked@18.4.1` 仅用于渲染层、零迁移路径、渲染层驱动分批的执行模型、四个新 IPC 与设置键、性能预算与测试清单。
- 2026-12-23（当前口径）：所有者否决转换与复制路线后重写：渲染层只保留 `tokens.tsx` 的 `MarkdownPreview`（token → React，禁 `innerHTML`）；新增 `MarkdownFieldPreview.tsx` 三件套（宽字段分屏、窄字段弹窗）；删除 `markdown:buildWorkBundle`、`settings:setMarkdownPaste`、`settings.markdownPaste`、`core/markdown-bundle.ts`、`main/services/markdownBundle.ts`、`MarkdownCompareDialog.tsx` 及 `detect/convert/inline/blocks/useMarkdownPaste`；批量替换部分不变。

