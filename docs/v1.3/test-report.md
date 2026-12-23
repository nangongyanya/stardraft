# v1.3 测试报告 — AI 文本落地（Markdown 原样保留 + 只读预览）

**版本：** v1.3 / 1.3.0（Stage 4 自动化门禁通过；**所有者人工验收通过 2026-12-23；未打包、未发布**）
**日期：** 2026-12-23
**环境：** Windows 11 x64；Node.js **v24.22.3**；pnpm **11.28.5**；Electron 45.8.2；Vitest 5.1.2；Playwright 1.66
**输入：** [v1.3 PRD](./prd.md) · [v1.3 design](./design.md) · [v1.3 tech](./tech.md)

---

## 一、阶段结论

**Stage 4 实现与全部项目自动门禁已通过；全量 E2E 49/49 通过。所有者于 2026-12-23 在本机 `pnpm dev` 实机验收后确认「可以验收」（人工验收通过）。仍未打包、未发布。**

最终生效口径（当日第二次改定后）：

- 字段**原样保留 Markdown**，**不做任何 Markdown → 纯文本转换**；软件只在渲染层提供**只读预览**。
- **宽字段就地分屏**：作品大纲、章节大纲、素材正文——右侧 `MarkdownSplitPane` 按 Markdown 渲染，右栏独立滚动，开关文案「预览 / 收起预览」。
- **窄字段弹窗预览**：设定库四字段、故事圣经三字段（可读陈述 / 摘要编辑 / 文风说明）、共创场景卡四字段——`MarkdownPreviewButton` 打开 Radix Dialog，标题「预览 · <字段名>」，副标题「按 Markdown 渲染当前内容，只读，不改动字段里的原文。」，空态「这个字段还没有内容。」。
- 逐字类字段（原文证据、文风样段）**不给预览入口**（理由从「不参与转换」改为「逐字引用不需要渲染阅读」）。
- 渲染链：`marked@18.4.1` 只做 `lexer()`，token → React；不生成 HTML、不用 `innerHTML`/`dangerouslySetInnerHTML`、不引 sanitizer；链接不产出 `<a>`、图片不产出 `<img>`。
- 批量替换保留：范围含**章节正文**（全部卷），试运行 → 每 40 章单批事务 → 进度/中断 → 「撤销本批次」；零迁移（复用 `manual` 快照 + 批次侧车文件）。
- 新增 IPC `app:copyText`（主进程 `clipboard.writeText`）保留，供多处复制动作使用。

**仍待/未完成：**

1. **未打包、未发布**；`docs/v1.3/release-note.md` / `release-plan.md` 未写（等打包安排确定后再出）。
2. **批量替换 UI 首版只暴露「章节正文（全部卷）」开关**；后端已支持 `volume` / `selected` 范围，界面未给选择器（PRD 允许首批只做全部卷，记录在案）。
3. **性能**：tech §六 的 100/200/1500/400/1500ms 预算没有专门的 v1.3 性能基准用例；本轮只验证常规功能与 E2E 时长（v13 3 例合计约 7.7s，百万字批次未压测）。
4. **未覆盖的边界**：正则灾难性回溯的 200ms 软阈值、侧车文件丢失后的可读错误、多窗口并发批量替换。
5. **预览观感未做真实长文验收**：E2E 用固定 Markdown 夹具断言结构节点，真实网页版 AI 长输出的排版观感需所有者人工验收确认。

## 二、实际执行命令与结果

| 命令 | 结果 |
|---|---|
| `pnpm typecheck` | ✅ 通过（node + web 两套 tsconfig，无 error） |
| `pnpm lint` | ✅ 通过（exit 0，无 error/warning） |
| `pnpm build` | ✅ 通过（out/main、preload、renderer） |
| `pnpm test` | ✅ **307 passed / 11 skipped**（318 tests / 49 files） |
| `pnpm test:coverage` | ✅ exit 0；全项目 lines **86.94%**（≥80% 门）；statements 80.52% / branches 66.17% / functions 87.1% |
| `pnpm db:generate` | ✅ `No schema changes, nothing to migrate`（v1.3 零迁移） |
| `pnpm test:e2e` | ✅ **49 / 49 passed（2.2m）** |
| `pnpm exec playwright test tests/e2e/v13.spec.ts` | ✅ **3 / 3 passed（6.6s）** |

> E2E 必须在**非沙箱父进程**下运行（本机用 `Invoke-CimMethod Win32_Process.Create` 拉起 `cmd` 批处理）；沙箱 shell 下 Electron 无法提交 SQLite journal，会停在「无法启动，已停止更新数据」。跑前需 `Stop-Process -Name electron`；临时脚本与 `test-results/`、`playwright-report/`、`e2e-run.log` 跑后已删除。

## 三、v1.3 新增/保留的测试

| 文件 | 覆盖 |
|---|---|
| `tests/unit/renderer/markdown-tokens.test.tsx` | 7 例：token→React 只读渲染；链接/图片不产出 `a`/`img` |
| `tests/unit/batch-replace.test.ts` | 12 例：字面量/大小写/正则替换、替换串 `$&` 不展开、非法正则返回文案、段落粒度重写与 marks 保留、跨段落计入跳过、空文档 |
| `tests/integration/batch-replace.test.ts` | 3 例：试运行只读；单批写入 `word_count`、**不写 `daily_stats`**、快照 `note=批量替换前 · <batchId>`、文本字段首批写入；撤销后正文与文本字段逐字一致、生成 `pre_restore` 快照、侧车删除 |
| `tests/e2e/v13.spec.ts` | 3 例：①作品大纲保留 Markdown 原文并在右栏渲染出 `.md-preview` 结构（标题/列表/表格），收起后原文不变 ②设定库窄字段「预览」弹窗只读渲染、关闭后字段值不变 ③搜索 → 批量替换 → 试运行命中 → 执行 → 正文更新 → 撤销本批次 → 正文还原 |
| `tests/integration/settings.test.ts` | 断言 `SettingsDto` 不再含 `markdownPaste`（键已删除） |

**本版删除的测试（随功能一并删除）：** `tests/unit/renderer/markdown-convert.test.ts`、`tests/unit/renderer/markdown-detect.test.ts`、`tests/unit/markdown-bundle.test.ts`、`tests/integration/settings-markdown-paste.test.ts`。

## 四、转向原因与删除清单

**触发**：首版把 Markdown 转成「中文层级纯文本」，所有者粘贴真实 AI 大纲后反馈「markdown 的转化不对，序号表格等都不对」，期望「像 VSCode 预览结果那样的效果」；按「干净文本 + 真预览」修过一版后被再次判定「这个预览不是我想要的效果，跟 VScode 明显有差异」，并明确「也不要什么按 Markdown 转换和复制为 Markdown 按钮了，也不用转化了，直接一个预览按钮或者分屏按钮，在 markdown 屏就是 markdown 的预览内容」。

**结论**：整条转换路线作废，字段内容原样存取，只保留只读预览。

**代码删除：**

| 项 | 处理 |
|---|---|
| `src/renderer/src/lib/markdown/{detect,inline,blocks,convert,useMarkdownPaste}.ts` | 删除文件 |
| `src/renderer/src/components/MarkdownCompareDialog.tsx` | 删除文件 |
| `src/core/markdown-bundle.ts`、`src/main/services/markdownBundle.ts` | 删除文件 |
| IPC `markdown:buildWorkBundle`、`settings:setMarkdownPaste`（`api.ts` / `ipc.ts` / `register.ts` / `handlers.ts` / `schemas.ts` / `preload`） | 删除 |
| `SettingsDto.markdownPaste`、`DEFAULT_SETTINGS.markdownPaste`、`SETTING_KEYS.markdownPaste`、`settings.ts` 读写 | 删除 |
| 设置页「粘贴与纯文本」分区与开关 | 删除 |
| 设定库「复制为 Markdown」、大纲「复制为 Markdown ▾」、「看对照」、「按 Markdown 转换」 | 删除 |
| `app:copyText` IPC | **保留**（`AiAssistantDialog`、`HomeFooter`、`CreativeCenterDialog`、`ChapterCreationView` 在用） |

**新增：** `src/renderer/src/components/MarkdownFieldPreview.tsx`（`MarkdownSplitToggle` / `MarkdownSplitPane` / `MarkdownPreviewButton`）；`app.css` 末尾 v1.3 段（`.md-split`、`.md-split-pane`、`.md-preview-dialog*`、`.md-preview` 全族、`.batch-*`、`.batch-steps`、`.field-actions`、`.outline-panel-actions`、`.search-header-actions`），`.text-input` 增 `.input` 别名。

## 五、与 tech 的偏差与测试期踩坑（已记录）

1. **`app:copyText`**：`navigator.clipboard.writeText` 在 `setPermissionCheckHandler(() => false)` 下静默失效、`execCommand` 在 Radix 模态框内也不写入，复制类动作统一收口到主进程 `clipboard.writeText`（主进程本就是唯一 OS 写入方），schema 限长 5,000,000 字符。
2. **`externalChangeSignal`**：批量替换/撤销后编辑器会持旧文档，壳层自增信号触发工作区重读并重建编辑器（复用快照恢复的 `editorRevision`）。
3. **E2E gotcha 一（`aria-hidden`）**：Radix Dialog 打开后背景字段被置 `aria-hidden`，`getByRole` 取不到字段，用例改为先断言字段值再开弹窗。
4. **E2E gotcha 二（strict mode）**：`关闭` 同时命中「关闭预览」与「关闭」，需 `{ name: '关闭', exact: true }`。
5. **E2E gotcha 三（脏表单守卫）**：teardown 会被未提交的实体表单挡住关窗，用例末尾需点「取消」并断言字段回空。
6. **`app.css` 事故与恢复**：用 `Get-Content | Set-Content -NoNewline` 处理数组把样式压成一行，`git checkout --` 恢复时丢掉未提交的 v1.3 样式，已在文件末尾重建整段；教训是不要用该组合处理数组，用 Edit/Write 或 `-Raw` 单字符串替换。

## 六、文档同步

- [v1.3/prd.md](./prd.md)、[design.md](./design.md)、[tech.md](./tech.md) 整篇按「原样保留 + 只读预览」重写（含 §八 取舍、已删除文案清单、测试与实施顺序）。
- [TECH_STACK](../specs/TECH_STACK.md) §4 `marked@18.4.1` 决策行改述为「只读预览渲染」。
- [DATABASE](../DATABASE.md) 删除 `settings.markdownPaste` 登记行。
- [INDEX](../INDEX.md)、[task-plan](../misc/task-plan.md) §九 v1.3 条目、[progress](../misc/progress.md) 已按当前口径更新，并保留首轮转换路线的历史记录（标注「已被同日二次改定取代」）。
