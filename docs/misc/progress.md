# 当前进度与后续工作安排

> 星尘手稿（Stardraft）· 项目进度说明

**版本：** v1.1 已人工验收关闭（内部试用就绪）· v1.2 Stage 4 实现/自动化自检中（未人工验收）· v1.2.1 增量已实现、自动门禁通过（Vitest 285/11，行覆盖 87.31%；E2E 41/5，其中 4 项为既有失败、1 项为整轮偶发）
**更新：** 2026-12-23

---

## 一、总体进度概览

| 项 | 状态 |
|---|---|
| 当前阶段 | **v1.3「AI 文本落地」已由所有者人工验收通过（2026-12-23）**（口径已二次改定为「**字段原样保留 Markdown、只做只读预览**」）：`marked@18.4.1` 仅渲染层 `lexer()` → token→React；宽字段（作品大纲/章节大纲/素材正文）就地分屏预览、窄字段（设定库四字段、故事圣经三字段、共创场景卡四字段）弹窗只读预览；**不做任何 Markdown→纯文本转换**（转换模块、`markdownPaste` 设置、「复制为 Markdown」「看对照」全部删除）；批量替换（试运行 → 每 40 章单批事务 → 进度/中断 → 撤销本批次，含章节正文，零迁移，复用 `manual` 快照 + 批次侧车）保留；新增 IPC `app:copyText` 由主进程写剪贴板。`pnpm typecheck`/`lint`/`build` 通过；Vitest **307 passed / 11 skipped**；coverage 全项目行 **86.94%**；`pnpm db:generate` 无迁移；全量 E2E **49/49**。**未打包、未发布**；详见 [v1.3 test-report](../v1.3/test-report.md)。v1.2「章节共创」仍停在 Stage 4（首轮 CC-EVAL review 引句校验失败、部分边界未补齐、未人工验收） |
| 整体进度 | v0.1–v0.6、v1.0 与 v1.1 均已完成关闭（内部试用就绪）；v0.7 已移入 v1.x 及以后候选池；**v1.2 PRD/design/tech 已确认，Stage 4 实现与自检进行中（未关闭）**；**v1.3 已人工验收通过（未打包、未发布）**；v1.4–v1.6 未立项 |
| 下一个里程碑 | **v1.3 待定是否打包发版**（`release-note.md` / `release-plan.md` 待写，安装包待构建）；v1.2 仍按 [v1.2 test-report §四/§五](../v1.2/test-report.md) 与 [cc-eval.md](../v1.2/cc-eval.md) 的失败/限制记录待决定是否重跑真实模型并补边界；v1.1 内部试用可按需分发 |
| 当前版本 | **v1.3 / 1.3.0 最新已验收但未打包**（内部试用口径；未对外公开；未签名；应用内更新默认禁用）；最新已打包版本仍为 v1.1 / 1.1.0，上一已验收 v1.0 / 1.0.0 |
| 下一次投入 | 补齐 v1.2 Stage 4 仍缺的取消/错误/键盘边界，并处理首轮 CC-EVAL 暴露的问题（真实模型审校失败/规划扩写等；是否重跑由所有者决定）；通过后再打包与人工验收。不擅自启用更新/签名或对外发布 |

**2026-12-22 所有者反馈调整（已完成代码/测试/文档，未人工验收）：** 故事记忆值/命题字段按判定键提供内置单选/多选或带提示输入；章节共创规划的弧线/蓝图/场景改为按名称选择情节线与伏笔（逐项选择推进/回收）和设定实体；写作目录与章节卡片的分卷可展开/隐藏；定稿预览确认后自动关联计划中的设定实体与情节线；AI 助手写作辅助只保留续写、扩写、缩写、润色、起名，模板列表隐藏章节大纲/章节正文内置提示词，上下文只保留当前章节正文、选区、光标前后文与标题。旧 `chapter_body` 等历史数据保留兼容读取。验证：typecheck、lint、build 通过；Vitest **269 passed / 11 skipped**；coverage 行 **87.64%**（creation 合计 **91.97%**）；perf 开启 **280/280**；全量 E2E **44/44**（最终复跑见测试报告）。未打包、未发布，最新已验收版本仍为 v1.1。 随后（所有者实时反馈）：实体类型显示中文、顶部作品名可直接切换作品、AI 上下文提示明确不自动读取细纲/全书设定。按要求仅跑定向测试，未重跑全量。 最新反馈已恢复 AI 上下文「当前章节大纲（细纲）」可勾选并默认勾选；未重跑全量，只跑 AI 模块定向测试。 最新：各工作台视图统一全屏（含故事圣经/章节共创表单），设定头部对齐；章节共创 AI 规划修复名称/管道 threads 归一化并在启动后回到顶部运行状态。按要求仅跑相关功能定向测试。 同日后继：六个工作台视图统一顶部标题/介绍样式与留白，大纲补充标题介绍；情节线与伏笔/设定表单铺满表单面板。仅跑定向测试。 同日后继：大纲/设定切换页签统一为同一扁平下划线风格。仅跑定向测试。 最新：推理模型流式元数据重复导致误触 2MiB raw 上限，已调为 32MiB（输出/运行上限不变），真实重跑原失败第4章 completed。仅跑定向单元与真实探针。 最新：AI 规划候选中文化（threads 名称与推进/回收、scenes 可读场景卡）；服务商配置新增「开启对话推理」开关与 0009 迁移。仅跑定向测试。 最新：推理开关扩展到内置服务商/模型族（见 docs/v1.2/ai-reasoning.md），空蓝图首次采用 AI 建议自动建草稿。仅跑定向测试。 最新：章节共创 JSON 请求启用 response_format json_object 并兼容围栏包裹；原失败第4章真实重跑 scene-drafter completed 4/4。仅跑定向测试。 最新：故事圣经总览重新分组，时间线/情节线与伏笔/摘要统一卡片与栅格表单样式。仅跑故事圣经定向 E2E 与截图检查。 最新：文风页签补齐卡片化与输入面板间距，与其它故事圣经页签一致。仅跑故事圣经定向 E2E。 最新：待确认/审查报告改为只读列表卡片并收紧介绍间距。仅跑故事圣经定向 E2E 与截图检查。 最新：故事圣经把「承诺」改称「回收追踪」，明确适用情节线与伏笔；规则标题同步。仅跑故事圣经定向 E2E。 最新：故事圣经四入口共用章节范围选择器；共创实体/情节线与伏笔下拉支持筛选、分组与展开收起；报错自动滚动可见。仅跑 v11/v12 定向 E2E。 最新：修复保存蓝图草稿时已有场景带 id 触发严格校验内部错误；集成回归通过。仅跑定向测试。 最新：故事圣经新增记忆的关联实体改为同风格搜索分组单选下拉。仅跑故事圣经定向 E2E。 最新：章节共创蓝图底部操作按钮按左右两组对齐，恢复卷/弧线规划等操作行原样式。仅跑 v12 定向 E2E。 最新：章节蓝图底部锁定按钮移到正中（三列网格），其它行不受影响。仅跑 v12 定向 E2E。 最新：scene-drafter 改纯文本输出修复推理模式空内容/非法 JSON，真实失败请求两次重跑 4/4。仅跑定向测试。 最新：场景起草空 content 时自动关闭本请求推理重发一次（仅此例外），集成回归通过。仅跑定向测试。 最新：审校引句选区自动滚动聚焦、修订状态中文反馈、修订完成自动切换新候选；状态文案全中文。仅跑 v12 定向 E2E。 最新：记忆提案上下文补 targetId/expectedVersion，兼容 commitment payload.threadId 并忽略多余备注字段；真实记忆运行 2/2。仅跑定向测试。 最新：记忆提案列表类型/操作/冲突码中文化。仅跑 v12 定向 E2E。 最新：记忆提案内容改为中文可读字段并解析实体/情节线/章节名称，不再直接显示 JSON。仅跑 v12 定向 E2E。 最新：接受所选后显示结果提示与处理中状态；下一章承接类别中文化并拆分标签/文本框布局。仅跑 v12 定向 E2E。 最新：保存承接包增加处理中与成功提示，继续编辑会清除旧提示。仅跑 v12 定向 E2E。 最新：故事圣经待确认列表只显示 pending 提案，处理完自动消失。仅跑 v11 定向 E2E。

**2026-12-23 补记：启动期迁移 `SQLITE_CANTOPEN` 已修复（所有者本机 `pnpm dev` 打不开 `.dev-data`）：** 现象是「无法启动，已停止更新数据／数据库升级未完成」，`logs/main.log` 只有 `MIGRATION_FAILED`。定位：同一份 `library.db` 复制后用 `node` 跑同一 `drizzle/` 迁移成功 → 不是数据/脚本问题；让应用把被吞掉的异常落盘（新增 `logs/startup-error.log`）后拿到真因：0010 表重建迁移需要 SQLite 临时 b-tree 落盘，系统临时目录在 Electron 主进程上下文不可用，报 `SqliteError: unable to open database file`（`SQLITE_CANTOPEN`）；把 `TEMP/TMP` 指到可写目录即成功，确认是临时目录依赖。修复：`openDatabase` 固定 `PRAGMA temp_store = MEMORY`；`startup.ts` 新增 `logStartupError`（记录原始异常、`cause` 链、`TEMP/TMP`），对外文案不变。回归：`backups-and-startup.test.ts` 新增「临时目录缺失时仍能迁移」。所有者真实 `.dev-data` 已迁移到 0010：`__drizzle_migrations` 10→11、`hold_*` 残留 0、作品 5/章节 77/候选 14/候选场景 8/审校发现 66/记忆提案 9/计划提案 11/承接包 1 行数不变、`foreign_key_check` 干净、`main.log` 记 `Library database opened`。最新全量门禁：typecheck/lint/build 通过；Vitest **285 passed / 11 skipped**；覆盖率行 **87.31%**；E2E **44 passed / 2 failed（2.3m）**（原 4 个既有失败已修 `v06.spec.ts:67`、`v12.spec.ts:42`，剩余 `app.spec.ts:62`、`v10.spec.ts:19` 待单独排期）。记录见 [v1.2/test-report.md](../v1.2/test-report.md) 与 [RUNBOOKS](../RUNBOOKS.md) 排障表。

**2026-12-23 v1.2.1 章节共创改造（已实现、自动门禁部分通过，未人工验收）：** 按所有者确认的 12 项改造落地：①新增 `chapter-drafter` 整章一次直出并设为默认生成方式（逐场景打磨保留，后一场景带前一场景结尾原文）；②提示词单一来源 `creationPrompts.ts`，运行确认框内「查看/复制提示词」与真实请求同源；③候选页「粘贴外部正文」把网页版结果收为章节候选（`origin=manual`），审校/定稿/记忆提案闭环；④记忆分层：规则/锁定/近 2 章状态强制，其余确定性打分取 Top-N（12），被裁条目写入 `manifest.notes`；⑤章节摘要窗口 3→2 章、文风样段 3→2、蓝图场景清单去重；⑥服务商随用随切（章节共创/故事圣经/AI 写作辅助三处内联 + 配置区），章节共创成功后写回、单次 `providerId` 覆盖；⑦请求数/本书 token 用量可见；⑧审校引句无法定位逐条丢弃；⑨坏 JSON 仅修复重试一次。新增迁移 `drizzle/0010_v121_chapter_drafter.sql`（hold 表方案，避免 CASCADE 清空子表）与 `scripts/verify-migration-0010.mjs`；版本号 1.2.1。验证：`pnpm typecheck`/`lint`/`build` 通过；Vitest **279 passed / 11 skipped**（新增 `v121-creation-improvements` 5/5）；覆盖率全项目行 **87.61%**；迁移校验脚本通过。**E2E 已实跑**：只能由用户会话启动（自己的终端或交互式计划任务），从带沙箱令牌的 shell 启动时 Electron 进程内 SQLite 日志提交失效（`DB_OPEN_FAILED`/`MIGRATION_FAILED`、0 字节 `library.db`）。用户会话下 42 passed / 4 failed（3.1m）；同 4 个用例在 `git stash -u` 的 HEAD 基线上**同样失败**（`app.spec.ts:62`、`v06.spec.ts:67`、`v10.spec.ts:19`、`v12.spec.ts:42`），属既有缺陷、非本次回归。同日随后修好其中 2 个（`v06.spec.ts:67` 推理提示文案漂移、`v12.spec.ts:42` 选择器过期 + 用例仍写死逐场景流程），全量 E2E 变为 **44 passed / 2 failed（2.3m）**，剩余 `app.spec.ts:62`、`v10.spec.ts:19` 待单独排期；记录见 [v1.2/test-report.md](../v1.2/test-report.md) 末节与 [RUNBOOKS](../RUNBOOKS.md)。未人工验收、未打包、未发布。

**2026-12-23 v1.3 人工验收通过（所有者实机验收）：** 所有者在本机 `pnpm dev` 实机检查分屏与弹窗预览后回复「可以验收」，v1.3「AI 文本落地」按「字段原样保留 Markdown + 只读预览」口径**验收通过**。验收前门禁复核（同日）：`pnpm typecheck` / `lint` / `build` 通过；Vitest **307 passed / 11 skipped**（318 tests / 49 files）；coverage 全项目行 **86.94%**（语句 80.52% / 分支 66.17% / 函数 87.1%）；`pnpm db:generate` → `No schema changes, nothing to migrate`；全量 E2E **49 / 49 passed（2.2m，非沙箱父进程 WMI 拉起）**，其中 `v13.spec.ts` 3/3（大纲分屏渲染 / 设定库弹窗预览 / 批量替换全流程）。E2E 跑后已清理临时脚本与 `test-results`、`playwright-report`、`coverage`、`.e2e-data-*`。**未打包、未发布**；`release-note.md` / `release-plan.md` 待打包安排确定后再写。证据见 [v1.3 test-report](../v1.3/test-report.md)。

**2026-12-23 v1.3 口径二次改定：放弃「Markdown → 纯文本转换」，改为「原样保留 + 只读预览」（自动门禁通过，未人工验收、未打包）：** 所有者对照 VS Code 预览实测后判定「这个预览不是我想要的效果」，并明确「也不要什么按 Markdown 转换和复制为 Markdown 按钮了，也不用转化了，直接一个预览按钮或者分屏按钮，在 markdown 屏就是 markdown 的预览内容」。据此定版版式：**宽字段就地分屏**（作品大纲、章节大纲、素材正文，右侧 Markdown 预览，右侧栏有独立滚动与「收起预览」）、**窄字段弹窗预览**（设定库四字段、故事圣经三字段、共创场景卡四字段，读屏与复制原文走字段自身输入框）；字段**内容原样存取**，预览只是渲染层视图、不改动原文、不支持编辑。删除：`lib/markdown/{detect,inline,blocks,convert,useMarkdownPaste}`、`MarkdownCompareDialog`、`core/markdown-bundle` 与服务层、`markdown:buildWorkBundle` IPC、`settings.markdownPaste` 四层链路与设置页「粘贴与纯文本」分区、`markdown-convert`/`markdown-detect`/`markdown-bundle`/`settings-markdown-paste` 四个测试文件；保留 `lib/markdown/tokens.tsx`（`MarkdownPreview`）与 `app:copyText`（多处仍在用）。新增 `components/MarkdownFieldPreview.tsx`（`MarkdownSplitToggle` / `MarkdownSplitPane` / `MarkdownPreviewButton`，弹窗标题「预览 · <字段名>」，副标题「按 Markdown 渲染当前内容，只读，不改动字段里的原文。」，空态「这个字段还没有内容。」）。`marked` 仍只做 `lexer()`，token→React，链接不产出 `<a>`、图片不产出 `<img>`，禁用 `innerHTML`。`tests/e2e/v13.spec.ts` 重写为 3 例（大纲分屏渲染 / 设定库弹窗预览 / 批量替换全流程），3/3 通过；Radix 弹窗导致背景 `aria-hidden` 与 `关闭` strict 冲突两处 gotcha 记入 [v1.3 tech](../v1.3/tech.md) §七。验证：`pnpm typecheck`/`lint`/`build` 通过；Vitest **307 passed / 11 skipped**；coverage 全项目行 **86.94%**；`pnpm db:generate` 仍 `No schema changes`。文档：[prd](../v1.3/prd.md)/[design](../v1.3/design.md)/[tech](../v1.3/tech.md) 整篇按新口径重写，[test-report](../v1.3/test-report.md) 重写，[DATABASE](../DATABASE.md) 删除 `markdownPaste` 行、[TECH_STACK](../specs/TECH_STACK.md) §4 `marked` 决策行改述为「仅只读预览」。`app.css` 末尾 v1.3 段已重建（`.md-split` / `.md-preview` / `.md-preview-dialog` / `.batch-*` / `.batch-steps` / `.field-actions` / `.search-header-actions`），`.text-input` 增 `.input` 别名。**未人工验收、未打包、未发布。**

**2026-12-23 v1.3 Stage 4 首轮实施（转换路线，已被同日二次改定取代）：** 按 [v1.3/tech.md](../v1.3/tech.md) §十一 六步落地：①`marked@18.4.1` 精确锁定，只在渲染层 `lib/markdown/` 用 `lexer()`；②`detect/inline/blocks/convert/tokens` + `useMarkdownPaste`（300ms 残留检测、光标复原、`previewOnly` 逐字字段豁免）；③设置项 `markdownPaste`（默认开，四层接入 + 设置页「粘贴与纯文本」开关，失败回滚）；④字段接入：作品/章节大纲、设定库四类文本、故事圣经三类文本（原文证据/文风样段只给「看对照」）、素材正文、共创场景卡四字段；⑤`MarkdownCompareDialog` 两栏对照 + 复制转换结果，`markdown-bundle` 复制为 Markdown（大纲当前章/全部章、设定库实体）；⑥批量替换：`batch-replace` 纯函数（段落粒度、跨节点合并 marks、跨段落计跳过）+ `batchReplace` 服务（preview/prepare/applyChunk/undo，每 40 章单事务，`chapter_snapshots` 复用 `manual` + `note=批量替换前 · <batchId>`，批次侧车记录文本字段，**零迁移**，不写 `daily_stats`）+ 四段式对话框（范围→试运行→分批执行/停止→结果/撤销本批次）与搜索结果入口。实施中发现并修掉两处真实缺陷：①`navigator.clipboard.writeText` 在 `setPermissionCheckHandler(() => false)` 下静默无效、`execCommand` 在 Radix 模态框内也不写入——新增 IPC `app:copyText` 交主进程 `clipboard.writeText`，渲染层 `copyText()` 收口；②批量替换/撤销后编辑器仍持旧文档——壳层 `externalChangeSignal` 触发工作区重读并重建编辑器。该轮曾达 Vitest **337 passed / 11 skipped**、coverage 行 **86.76%**、全量 E2E **50/50**；其中转换与对照相关模块已于同日按所有者要求整体删除，**当前生效口径以上一条为准**。

**2026-12-23 v1.3 范围改定 + PRD 草案（Stage 1，待所有者确认）：** 所有者指出「网文平台不接受 Markdown，正文用 Markdown 写没有收益；真正有用的是大纲、细纲、设定，因为 AI 网页输出的是 Markdown」，据此取消原 v1.3「Markdown 工坊（正文源码 + 分屏）」，改定为「AI 文本落地」：①粘贴自动结构化转换（`#`→`一、`、`##`→`（一）`、`###`→`1.`、`####`→`·`；无序/有序/嵌套列表、表格转「列名：值」多条、引用、代码块、行内代码、链接、图片占位、分隔线各有固定映射），只在粘贴与手动触发时执行，可关闭、可撤销、不静默改写；②转换前后对照预览（token → React 渲染，不用 `innerHTML`、不引 sanitizer）；③复制为 Markdown（大纲页当前章/全部章、设定库实体详情，只生成骨架不反向还原）；④批量替换（大纲/设定库/故事圣经文本/素材 + **章节正文**；试运行 → 命中清单含「跨段落跳过」「命中引句」两列 → 按 20–50 章分批单事务、有进度可中断、逐章批次快照 + 整库备份、可「撤销本批次」整体还原；正文替换四条固定口径：段落粒度匹配、跨节点命中合并 marks、只重算 `word_count` 不计 `daily_stats`、当前打开章先 flush 后强制重载）；⑤逐字类字段（原文证据、文风样段）豁免自动转换且不可作为替换范围。字段仍存纯文本、零迁移；新增 `marked`（MIT，零运行时依赖）仅用于导入侧解析，导出侧继续自研（需在 TECH_STACK 追加决策记录，与 2026-12-19「不引入 Markdown 解析库」并存）。粗估 6–9 人日改为 7–10 人日（含正文分批替换与批次还原）。文档：[v1.3/prd.md](../v1.3/prd.md) 新建，[task-plan §九](../misc/task-plan.md) v1.3 条目与 [INDEX](../INDEX.md) 同步。**所有者同日回复「v1.3 PRD 通过」，Stage 1 关闭；Stage 2 [v1.3/design.md](../v1.3/design.md)（「v1.3 design 通过」）与 Stage 3 [v1.3/tech.md](../v1.3/tech.md)（「v1.3 tech 通过」）均于同日确认；Stage 4 按 tech §十一 顺序实施中**；经所有者同意，在 [v1.2/prd.md](../v1.2/prd.md) §十一 那句「不重新实现 v1.3+ 的 Markdown 双向编辑」下补了一行修订说明（声明那是撰写 v1.2 时的前置假设，v1.3 已不含任何 Markdown 编辑方式）。**design/tech 确认前不写代码、不新增依赖、不生成迁移、不升版本号**。

**2026-12-23 按钮样式统一 + 0010 迁移快照（已实现、门禁通过，已提交未打包）：** 按所有者批准的五步方案（S1 样式基座 / S2 危险语义收口 / S3 主次重排 / S4 组件族合并 / S5 规范与验证）把全项目按钮收敛为六个变体：`btn-primary`（推进）、`btn-secondary`（取消/关闭/完成/返回/查看）、`btn-ghost`（工具栏与卡内轻动作）、`btn-link`（纯文字链接）、`btn-danger`（仅确认弹窗内不可逆）、`btn-text-danger`（触发危险流程的红字按钮，替代旧 `.danger-text`/`.btn-danger-text`）。同时删除重复定义的 `.danger-text`（含一处 `!important`）与冗余 `.outline-switch-button` 块，修掉 4 处未定义令牌 `var(--color-border)`（「新建按钮看起来没样式」的直接原因），并把页签/分段/列表行/卡片选项的选中态统一为 `bg-active` + accent。规范写进 [DESIGN](../specs/DESIGN.md)「按钮变体与使用规则」，界面落点记在 [v1.2/design](../v1.2/design.md) 附录 6 与 [v1.2/test-report](../v1.2/test-report.md) 新节。顺带补齐 0010 迁移快照：根因是 `schema.ts` 两个 CHECK 缺 `chapter-drafter` 导致 `drizzle-kit` 认为无变化；补齐后 `pnpm db:generate` 产出 `drizzle/meta/0010_snapshot.json`（prevId 指向 0009），手写 hold 表版 SQL 保留，复跑输出 `No schema changes`。验证：`pnpm typecheck`/`lint`/`build` 通过；`pnpm test` 285 passed / 11 skipped；全量 E2E（WMI 拉起 cmd，非沙箱父进程）**46 passed / 46（2.2m）**。同日还把三条既有 E2E 失败一并修掉：①新建章节在焦点竞态下多建一章（`createNewChapter` / `createNewVolume` 增加「等命名未提交时忽略重复触发」守卫）；②首页复制仓库地址按钮的 `aria-label` 不随状态变化（改为「复制/已复制 + 平台 + 地址」）；③`app.spec.ts:62` 落后于「新建作品直接进入写作工作台」的现行行为（改为工作台断言 + 回列表用卡片菜单编辑）。已提交 `77e08f9` 并推送 Gitee/GitHub（清理断言文字：未打包、未人工验收）。

---

## 二、已完成

| 能力/模块 | 完成时间 | 说明 |
|---|---|---|
| 功能规划与版本拆分 | 2026-12-18 | 版本清单、范围、验收与成本控制规则见 [task-plan](./task-plan.md) |
| 技术选型基线 | 2026-12-18 | 见 [TECH_STACK](../specs/TECH_STACK.md) |
| 系统架构与术语表 | 2026-12-18 | 见 [ARCHITECTURE](../ARCHITECTURE.md) |
| 文档索引 | 2026-12-18 | 见 [INDEX](../INDEX.md) |
| v0.1 版本范围、PRD、设计、技术方案 | 2026-12-18 | 均已确认/评审通过，见 [v0.1 文档](../v0.1/prd.md) |
| [AGENTS.md](../../AGENTS.md) | 2026-12-18 | 项目化 Agent 入口（英文）；取代模板并登记到 INDEX |
| Stage 0：依赖安装与原生模块验证 | 2026-12-18 | pnpm 11.28.5 + hoisted；better-sqlite3 13.2.0 Node-API 预编译在 Node 24.22.3 与 Electron 45.8.2 中加载成功（SQLite 3.54.1，FTS5 enabled） |
| v0.1 应用实现 | 2026-12-18 | Electron 主进程/preload/renderer、SQLite + Drizzle、编辑/自动保存/字数目标/TXT 导出/设置等已实现 |
| Stage 4 测试与验证 | 2026-12-18 | [test-cases.md](../v0.1/test-cases.md) 与 [test-report.md](../v0.1/test-report.md)；Vitest 10 文件 72/72，行覆盖率 98.12%；Playwright Electron 10/10；构建与 NSIS 打包成功 |
| v0.1 人工验收 | 2026-12-19 | 项目所有者（Rimon）在对话中确认人工验收通过，确认记录见 [test-report.md](../v0.1/test-report.md) §四 |
| v0.1 Stage 5 发布文档 | 2026-12-19 | [release-note.md](../v0.1/release-note.md)、[release-plan.md](../v0.1/release-plan.md) 已生成并登记；v0.1 可作为内部试用版交付，未对外公开发布 |
| v0.1 实际投入记录 | 2026-12-19 | 项目所有者未提供准确工时与 AI 平台费用，本记录不填写推测值；如后续补充再修订 |
| v0.2 PRD 初稿与确认 | 2026-12-19 | [v0.2/prd.md](../v0.2/prd.md) 已确认（Rimon 在对话中回复「v0.2 PRD 通过」） |
| v0.2 交互设计确认 | 2026-12-19 | [v0.2/design.md](../v0.2/design.md) 已评审通过（Rimon 在对话中回复「v0.2 design 通过」） |
| v0.2 技术方案初稿（历史） | 2026-12-19 | [v0.2/tech.md](../v0.2/tech.md) 初稿提交；后续确认与实现见下行，当前状态不含待评审项 |
| v0.2 技术方案确认 | 2026-12-19 | Rimon 在对话中回复「v0.2 tech 通过」；依赖、schema/迁移前备份、恢复事务与测试范围已确认 |
| v0.2 Stage 4：测试设计与实现 | 2026-12-19 | [test-cases.md](../v0.2/test-cases.md) 与 [test-report.md](../v0.2/test-report.md) 已生成；快照/回收站/备份/启动保护/四格式导出/文本导入/作品包/完整性与对应 UI 已实现；版本号 0.2.0 |
| v0.2 自动化验证 | 2026-12-19 | Node/Web tsc 0；ESLint 0；Vitest 17 文件 114/114；行覆盖率 94.56%；E2E 18/18；构建、`Stardraft-0.2.0-setup.exe` 打包与打包产物冒烟通过 |
| v0.2 人工验收 | 2026-12-19 | 项目所有者（Rimon）在对话中确认人工验收通过，确认记录见 [test-report.md](../v0.2/test-report.md) §四 |
| v0.2 Stage 5 发布文档 | 2026-12-19 | [release-note.md](../v0.2/release-note.md)、[release-plan.md](../v0.2/release-plan.md) 已生成并登记；v0.2 可作为内部试用版交付，未对外公开发布 |
| README 与 Gitee 项目介绍 | 2026-12-19 | 中英文 README 更新至 v0.2.0；配套仓库简介与完整项目介绍文案 |
| v0.3 启动与 PRD 初稿 | 2026-12-19 | 项目所有者选择「启动 v0.3，先写 PRD 草稿」；[v0.3/prd.md](../v0.3/prd.md) 初稿已生成并提交 |
| v0.3 PRD 确认 | 2026-12-19 | 项目所有者 Rimon 在对话中确认「v0.3 PRD 通过」；确认单章最长 50,000 字、性能基准约 100 万字 / 500 章，并进入 Stage 2 |
| v0.3 design 初稿 | 2026-12-19 | [v0.3/design.md](../v0.3/design.md) 已生成：视图栏、搜索浮层、大纲视图、章节卡片/状态、情节线与伏笔视图、保存保护；后续已确认，见下行 |
| v0.3 design 确认 | 2026-12-19 | 项目所有者 Rimon 在对话中回复「v0.3 design 通过」；设计范围与交互细节已确认 |
| v0.3 tech 初稿 | 2026-12-19 | [v0.3/tech.md](../v0.3/tech.md) 已生成：FTS5 trigram + 精确回退、schema/迁移、可重放索引队列、IPC 与测试计划；后续已确认，见下行 |
| v0.3 tech 确认 | 2026-12-19 | 项目所有者 Rimon 在对话中回复「v0.3 tech 通过」；[TECH_STACK](../specs/TECH_STACK.md) 已将中文检索 TBD 标为解决（TBD 6→5） |
| v0.3 测试设计与实现 | 2026-12-19 | [test-cases.md](../v0.3/test-cases.md) 已生成；实现全文搜索/索引、作品与章节大纲、章节状态、章节卡片与拖拽、情节线与伏笔、作品包 v2 及回收站/备份/迁移兼容；新增运行依赖 0；版本 0.3.0 |
| v0.3 自动化验证 | 2026-12-19 | typecheck/lint/build 0；Vitest 22 文件（21 通过、1 性能条件跳过），135 pass / 1 skip；行覆盖率 94.69%；E2E 21/21（旧 18 + 新 3）；100 万字/500 章查询 19–24ms；NSIS 打包与打包产物启动冒烟通过。详见 [test-report.md](../v0.3/test-report.md) |
| v0.3 人工验收 | 2026-12-19 | 项目所有者（Rimon）在对话中确认「人工验收通过」；记录见 [test-report.md](../v0.3/test-report.md) §四 |
| v0.3 Stage 5 发布文档 | 2026-12-19 | [release-note.md](../v0.3/release-note.md)、[release-plan.md](../v0.3/release-plan.md) 已生成并登记；`Stardraft-0.3.0-setup.exe`（未签名，哈希见 release-plan）内部试用就绪；未对外公开发布 |
| v0.4 启动与 PRD 初稿 | 2026-12-19 | 项目所有者选择「启动 v0.4，先写 PRD 草稿」；[v0.4/prd.md](../v0.4/prd.md) 初稿已生成并提交 |
| v0.4 PRD 确认 | 2026-12-19 | 项目所有者 Rimon 在对话中回复「v0.4 PRD 通过」，未提出修改；口径、6 个用户故事、非功能需求与产品取舍已确认 |
| v0.4 design 初稿 | 2026-12-19 | [v0.4/design.md](../v0.4/design.md) 已生成：设定视图/五类实体/人物关系/时间线/章节选择器/写作侧栏设定速查及保存与焦点保护；待评审 |
| v0.4 design 确认 | 2026-12-19 | 项目所有者 Rimon 在对话中回复「v0.4 design 通过」；设计范围与交互细节已确认 |
| v0.4 tech 初稿 | 2026-12-19 | [v0.4/tech.md](../v0.4/tech.md) 已生成：规范化子表/无向关系 canonical pair/时间线、章节关联生命周期、settingLibrary IPC、作品包 v3、渲染层 dirty guard 与 300px 速查侧栏、测试与性能计划；待评审 |
| v0.4 tech 确认与实现 | 2026-12-19 | Rimon 回复「v0.4 tech 通过」；新增 0004 迁移、settingLibrary 服务/IPC/preload、作品包 v3、SettingLibraryView/SettingQuickLookup、写作侧栏速查、dirty guard；版本 0.4.0 |
| v0.4 自动化门控 | 2026-12-19 | typecheck/lint 通过；Vitest 141 通过 + 2 条件跳过；行覆盖 92.95%；E2E 22/22；build 与 NSIS 构建通过；v0.4 性能 500 实体/500 关系/500 事件/2000 关联 ≤81.4ms |
| v0.4 分区标签修复 | 2026-12-19 | 人工验收反馈「设定实体 / 人物关系 / 时间线」纵向排列占空间；与对话框 `.settings-tabs` 类冲突，重命名独立横向样式并新增 E2E 同一行断言；typecheck/lint/build/v04 E2E 通过，重打安装包 |
| v0.4 人工验收与关闭 | 2026-12-19 | 项目所有者确认「人工验收通过」；[test-report](../v0.4/test-report.md)、[release-note](../v0.4/release-note.md)、[release-plan](../v0.4/release-plan.md) 已生成；版本 v0.4.0 内部试用就绪（未对外发布）；自动化解包启动探测未取得通过证据，原始结果保留，人工验收为关闭依据 |
| v0.5 启动与 PRD 初稿 | 2026-12-19 | 项目所有者明确「开始v0.5的开发」；[v0.5/prd.md](../v0.5/prd.md) 初稿已生成并提交，待评审 |
| v0.5 PRD 确认与 design 初稿 | 2026-12-19 | 项目所有者回复「v0.5 PRD 通过」；[v0.5/design.md](../v0.5/design.md) 初稿已生成（创作中心/素材、起名、统计、模板预览、发布前检查与词库、目标提示），待评审 |
| v0.5 design 通过、tech 初稿 | 2026-12-19 | 项目所有者回复「v0.5 design 通过」；[v0.5/tech.md](../v0.5/tech.md) 初稿提交（4 张新表/0005 迁移、服务与事务、纯算法、IPC、渲染层集成、测试/性能），待评审 |
| v0.5 人工验收与关闭 | 2026-12-20 | 项目所有者确认「v0.5 人工验收通过」；自动化/性能/E2E 通过（Vitest 183 passed + 6 跳过，性能 189/189，行覆盖 91.25%，E2E 28/28），未签名 0.5.0 安装包已生成；[release-note](../v0.5/release-note.md)、[release-plan](../v0.5/release-plan.md) 已登记，v0.5 关闭为内部试用就绪 |
| v0.6 启动与 PRD 草稿 | 2026-12-20 | 项目所有者明确「开始 v0.6 的开发」；[v0.6/prd.md](../v0.6/prd.md) 草稿已提交：自备 OpenAI 兼容服务、多配置与加密 Key、Prompt 模板、六类生成、上下文选择/发送前摘要、流式预览/取消、确认应用/撤销、历史回退与隐私边界；待评审 |
| v0.6 人工验收与发布 | 2026-12-20 | 所有者确认「v0.6 人工验收通过」；记录到 [v0.6 test-report](../v0.6/test-report.md) §七；[release-note](../v0.6/release-note.md) 与 [release-plan](../v0.6/release-plan.md) 已生成；程序提交 `40c44e6` 已推送 origin/main；最新未签名 0.6.0 安装包 139,651,164 字节，SHA-256 `7F87A5BC67A07BF934798389B7A2CDBA78A91B4609DF79A64B9182700501FD00`；未对外公开发布 |
| v0.7 移入候选池与 v1.0 启动 | 2026-12-20 | 按所有者要求从 v0.x 排期移除 v0.7 同步并放入 v1.x 及以后候选池；[v1.0 PRD](../v1.0/prd.md) 已由所有者确认「v1.0 PRD 通过」，并追加 US-07 首页开源仓库地址与支付宝/微信自愿赞助；[v1.0 design](../v1.0/design.md) 草稿已提交待评审 |
| v0.6 PRD 确认与 design 草稿 | 2026-12-20 | 项目所有者回复「v0.6 PRD 通过」；[v0.6/design.md](../v0.6/design.md) 草稿提交：AI 助手大对话框三页签、服务商/模板管理、上下文选择与摘要、六能力流式预览/应用状态、生成历史/安全回退、错误文案/键盘/响应式；待评审 |
| v0.6 design 确认与 tech 草稿 | 2026-12-20 | 项目所有者确认「v0.6 design 通过」；[v0.6/tech.md](../v0.6/tech.md) 草稿提交：4 张新表与 0006（AI 服务商/模板/生成历史/应用回退证据）、纯 core 模板/上下文/SSE/diff、safeStorage 加密 Provider、按窗口 runtime 流式取消/事件、prepare 快照、应用/回退双端校验、测试与风险；待评审 |
| v1.0 实现、测试与人工验收 | 2026-12-20 | PRD（含 US-07）、design、tech 通过；实现首页仓库/自愿赞助（两张本地原始码、等高对齐）、欢迎引导/只读示例、帮助/快捷键、更新服务默认禁用/fake E2E、v0.4–v0.6 升级夹具与性能；[v1.0 test-report](../v1.0/test-report.md)：Vitest 223 passed + 9 skipped、行覆盖 85.25%、性能开启 232/232、E2E 37/37、typecheck/lint/build 通过；所有者确认「人工验收通过」 |
| v1.0 Stage 5 发布文档与内部试用包 | 2026-12-20 | [release-note](../v1.0/release-note.md)、[release-plan](../v1.0/release-plan.md) 已生成；未签名 `release/Stardraft-1.0.0-setup.exe` 140,253,775 字节，SHA-256 `B66073C74A994DF856DD898B392212744BFBBF9A495DA8CB9B2330EEA9A51B59`；内部试用就绪，未对外公开发布；应用内更新默认禁用，真实 HTTPS feed/签名/更新安装未验证 |
| v1.x 后续版本规划草案 | 2026-12-21 | 所有者提出 AI 长篇共创方向及六项功能；[task-plan §九](./task-plan.md) 整理为 v1.1–v1.6（故事圣经→章节共创；Markdown 与批量替换；导入拆分与跨卷批量移动；关系图谱/思维导图；主题字体与提醒/番茄钟/实际写作时长字数），标注依赖、范围、不包含项、验收与 45–69 人日粗估；仅为草案待确认，未立项、未编码 |
| v1.1 故事圣经 PRD 确认 | 2026-12-21 | 已生成 [docs/v1.1/prd.md](../v1.1/prd.md) 并据所有者反馈把原 80% 精度建议改为零误报/证据完整 100%/硬矛盾全检出的发布门禁。随后项目所有者回复「v1.1 PRD 通过」；PRD 已确认并记录，可进入 Stage 2 design 草稿。design/tech 尚未生成或评审，未编码、未新增依赖/迁移 |
| v1.1 故事圣经交互设计草稿 | 2026-12-21 | 按确认 PRD 起草 [docs/v1.1/design.md](../v1.1/design.md)：工作台新增「故事圣经」一级视图与八个二级页签（总览/待确认/人物/事实与规则/时间线/情节线与伏笔/摘要与文风/审查报告）；候选收件箱与冲突裁决、双侧证据卡/定位原文、运行确认/进度/取消、摘要过期与文风档案、空错态/文案/零误报表述/键盘焦点/响应式与验收映射。状态为 design 草稿待评审，未进入 tech/编码 |
| v1.1 故事圣经 design 确认 | 2026-12-21 | 所有者回复「v1.1 design 通过」，Stage 2 设计确认并记录在 [design.md](../v1.1/design.md)；下一步 Stage 3 tech，尚未起草/评审 tech，未编码、未新增依赖/迁移 |
| v1.1 故事圣经技术方案草稿 | 2026-12-21 | 已起草 [docs/v1.1/tech.md](../v1.1/tech.md)：不新增依赖；0007 新表（story_entries/证据/候选/版本/摘要/文风/承诺扩展/运行/报告/finding/revision）、确定性规则只产 hard/risk、AI 仅待核对 unverified/候选、StoryBibleRuntime prepare-start-cancel、IPC 白名单、备份/作品包 v4、迁移/测试/性能与实施顺序。状态为 tech 草稿待评审，未编码、未生成迁移 |
| v1.1 故事圣经 Stage 4 自动化门禁 | 2026-12-21 | 完成并实跑：typecheck/lint/build 通过；Vitest **258 passed/10 skipped**（36 files passed/6 skipped）；coverage lines **86.94%**、statements 80.41%；E2E **43/43**（v1.1 定向 6/6）；`STARDRAFT_PERF=1` **268/268**，v1.1 perf overview 58.5ms / entries 40.0ms / continuity 97.9ms / thread 123.2ms / reports 38.7ms；SB-EVAL 确定性 **40 例**（16 正例/24 负控）误报 0、precision 100%、证据完整率 100%、16/16 正例全检出；作品包 v4 roundtrip 与 v1–v3 旧包导入、备份恢复/重启 roundtrip、时间线 timeKind/叙述角色、承诺预期/逾期/缺证据规则与编辑 UI 通过；[test-report](../v1.1/test-report.md)、[release-note](../v1.1/release-note.md)、[release-plan](../v1.1/release-plan.md) 已生成（后两者为待验收草稿）。**人工验收未发生、无障碍人工审计未做；未提交/未打包/未发布** |
| v1.1 真实模型 SB-EVAL | 2026-12-21 | 在所有者配置的 DeepSeek `deepseek-chat` 上对 5 章合成夹具 `sb-eval-real-1` 实跑（隔离复制 profile）：一次完整成功运行完成抽取 5 章→22 条 pending 候选（22/22 证据可定位、20/22 绑定预置实体、14/22 受控规则键 + 3 条 knowledge mode/proposition）、AI 线索 3 条均 `unverified`（2 条命中预置线索）、1 章摘要 draft；把 22 条真实候选经正式接受路径接受后，本地确定性规则只命中 c4/c5 两条 `life-status-acts/v1` hard，同章 c3 不报（修复了同章边界潜在误报风险；SB-EVAL 基准加入 3 条同章负控）。稳定性：6 次抽取尝试 3 完成/3 验证失败（无半写入、无自动重试）；加受控键约定后 3 次中 1 完成/2 失败；累计 usage 11,580 tokens，未取账单费用。详见 [sb-eval](../v1.1/sb-eval.md)。**限制：单模型/单样本/执行代理初评，非所有者人工验收** |
| v1.1 人工验收、打包与发布关闭 | 2026-12-21 | 项目所有者回复「人工验收通过」并指示中文提交说明提交/推送、打包安装程序：`pnpm dist:win` 生成未签名 `release/Stardraft-1.1.0-setup.exe`（140,301,737 字节，SHA-256 `DF80C60D671D5ACDDCF30779A4212C9258ACD072E6689E78E2A5CC76F2623D43`）；打包产物隔离 profile 冒烟通过（`app.getVersion()=1.1.0`、创建作品/保存正文/storyBible.overview/storyBible.audit.run 成功）；已中文 commit `5881abe` + 文档补记 `5b58a34`；推送 Gitee 与 GitHub 均成功（GitHub 经本机系统代理 `127.0.0.1:7897` 重试成功，两端 `main` 至 `5b58a34`）；v1.1 / 1.1.0 关闭为**内部试用就绪，未对外公开发布**，应用内更新默认禁用 |

---

## 三、进行中

| 任务 | 负责人 | 预计完成 | 当前状态 |
|---|---|---|---|
| v1.2「章节共创」Stage 4 测试与实现 | 项目所有者确认 / 执行者自检 | 未排期 | [PRD](../v1.2/prd.md)/[design](../v1.2/design.md)/[tech](../v1.2/tech.md) 已确认；实现已到可运行、自动门禁通过；**首轮 CC-EVAL 已执行但 review failed（见 cc-eval.md）、dirty 守卫已补并 E2E 验证、部分错误/键盘边界未补齐、未人工验收**（覆盖率合计目标与 context perf 已达标）；记录见 [test-report](../v1.2/test-report.md) |
| v0.2 内部试用发放与反馈收集 | 项目所有者 | 由所有者决定 | [release-note.md](../v0.2/release-note.md) 与 [release-plan.md](../v0.2/release-plan.md) 已就绪；不自动对外发布 |
| v0.3 内部试用发放与反馈收集 | 项目所有者 | 由所有者决定 | 可按 [release-plan.md](../v0.3/release-plan.md) 内部发放；未对外发布；有反馈时按实际影响决定补丁或后续版本 |
| v0.4 内部试用发放与反馈收集 | 项目所有者 | 由所有者决定 | 已验收关闭；按 [release-plan.md](../v0.4/release-plan.md) 内部发放，不自动对外发布；有反馈按补丁或后续版本另行评估 |
| 真实自动更新/启动基线与审计（后续可选） | 项目所有者提供条件 | 未排期 | v1.0 已验收关闭，不再阻塞；真实 HTTPS feed、Windows 签名、1.0.1 更新安装、启动/RSS 实测与 Narrator/缩放人工审计留待后续评估；当前包更新默认禁用，不擅自扩期 |

---

## 四、后续工作安排

| 优先级 | 事项 | 目标版本 | 备注 |
|---|---|---|---|
| P1 | 按需内部发放 v0.4 / 0.4.0 并收集反馈 | v0.4 | 已验收关闭；按 [release-plan](../v0.4/release-plan.md) 执行，未对外发布 |
| P2 | 视需要发放 v0.3 内部试用并收集反馈 | v0.3 | 按 [v0.3 release-plan](../v0.3/release-plan.md) 执行；仅在内部渠道分发，不自动对外发布 |

---

## 五、风险与阻塞

| 风险/阻塞 | 影响 | 应对 | 状态 |
|---|---|---|---|
| v0.2 范围大（快照、回收站、备份、多格式导出、导入、作品包、完整性） | 单版本超出估算、延期或质量下降 | 8 个用户故事的边界已写明；技术评审若估计超过 10 人日，先提交拆分方案由所有者决定，不静默扩期 | 跟踪中 |
| 自动备份/快照/恢复处理不当导致二次损坏 | 稿件丢失或覆盖 | 同一事务/先备份再恢复/文件校验/故障注入测试；完整性检查失败时阻止启动并保留数据 | 自动化与人工验收通过；持续关注使用反馈 |
| DOCX/EPUB/Markdown 导出质量 | 导出质量、许可证、包体与成本不确定 | 选定 docx@9.18.0、fflate@0.8.4（Markdown/差异不引库）；XML/EPUB 拆包已验证 | 已解决；自动化与人工验收通过 |
| 回收站、快照与「今日新增」的交互增加口径复杂度 | 字数和统计不一致 | PRD §2.1 已定义删除/恢复/永久删除/快照恢复/导入的增减；集成与 E2E 覆盖主要口径 | 自动化与人工验收通过 |
| 范围蔓延导致单次生成成本上升 | 版本无法收敛、返工增加 | 每版先确认 PRD 与「不包含项」，按版本门控与止损规则执行 | 跟踪中 |
| 中文全文检索召回/性能不达标 | v0.3 无法验收 | 已按 FTS5 trigram + 精确回退实现；135 项 Vitest 与 21 项 E2E 通过；合成 1M 字/500 章/50k 单章查询 19–24ms、重建 688ms | 自动化与人工验收通过；持续关注真实书稿试用反馈 |
| v0.3 新增字段/关联在回收站、快照、备份、作品包升级中的一致性 | 丢数据或旧备份不能恢复 | 集成用例覆盖 v0.2 夹具升级与默认值、迁移前备份、快照/回收站生命周期、作品包 v1/v2、v0.3 备份含新字段；既有 114 项测试与 18 条 E2E 继续通过 | 自动化与人工验收通过 |
| v0.4 设定范围膨胀（关系图谱、自定义字段、AI 自动抽取等） | 单版成本超出 5–7 人日或无法收敛 | PRD/design/tech 固定五种实体、双人关系、单条时间线，未引入图谱/自动抽取/新依赖；最终实现与验收完成 | 已验收；不扩范围 |
| v0.4 设定/关系/时间线删除与章节回收关联不一致 | 悬空关联、误删设定或数据不一致 | 集成测试与 E2E 覆盖事务/回滚、关系去重、章节软删隐藏/恢复/硬删清关联与作品级联；人工验收通过 | 自动化与人工验收通过 |
| v0.4 设定库性能或表单过大 | 实体/关系/时间线在实际书稿中卡顿或越写越大 | 构建机基准 500 实体/500 关系/500 事件/2,000 关联/500 章：列表/筛选/速查/保存/重排均 <82ms；发布说明保留合成基线限制 | 自动化与人工验收通过 |
| v0.5 范围大（素材库、起名器、模板、发布前检查、统计、每日目标历史） | 单版成本超出 5–7 人日或无法收敛 | PRD 固定六项范围与不包含项；四张新表/0005 迁移、核心算法、服务、IPC、渲染层已实现并通过自动化/性能/E2E；已完成关闭 |
| 中文错别字/敏感词误报或不完整 | 影响信任、拖延或错误承诺审核通过 | PRD 不纳入错别字检查；敏感词仅本地字面匹配、内置基础库非权威、结果只读不自动修复；tech 方案明确 Aho+线性标点规则与自制内置词表；已实现并通过测试 |
| 统计口径/目标历史与既有字数记录不一致 | 历史被改、目标回写或 UI 数值对不上 | tech 定义 `Date.UTC` 日历运算、纯统计函数、`daily_goal_history` 与幂等 seed；集成测试锁定口径；已实现并通过测试 |
| 同步等候选范围不可控 | 成本与复杂度超预期 | 已按所有者要求移出 v0.7 排期放候选池，不承诺版本，不阻塞 v1.0；v0.6 仅手动 AI，不做批量与自动生成 | 已移出排期 |
| Windows 签名与更新托管成本 | v1.0 发布时间延后 | 在 v1.0 前完成 TBD 决策，接受无签名或延后发布 | 未开始 |
| 旧 Vue 3 原型与新实现混用 | 维护成本与架构混乱 | 已随提交 `ce18b3e 完全重构` 清理；新实现从空仓库开始，不恢复旧代码 | 已解除 |
| Node/pnpm 不在系统 PATH | 直接执行 `pnpm` 命令会失败 | 用户已确认 Node v24.22.3 与 pnpm 11.28.5；当前会话运行时可用，实现时使用完整路径调用 | 已确认 |

---

## 六、v0.1 关闭摘要

- **自动化：** Vitest 72/72、E2E 10/10、行覆盖率 98.12%、构建与 NSIS 打包通过。
- **人工验收：** 2026-12-19 项目所有者确认通过；详见 [test-report.md](../v0.1/test-report.md) §四。
- **交付物：** [release-note.md](../v0.1/release-note.md)、[release-plan.md](../v0.1/release-plan.md)、`release/Stardraft-0.1.0-setup.exe`（未签名，内部试用）。
- **发布状态：** 内部试用就绪；未对外公开发布，未配置自动更新。
- **后续：** v0.2 已按门控完成并验收；v0.3+ 待项目所有者决定。

---

## 七、v0.2 关闭摘要

- **自动化：** Vitest 17 文件 114/114、E2E 18/18、行覆盖率 94.56%、构建与 NSIS 打包通过；打包产物启动冒烟通过（版本 `0.2.0`）。
- **人工验收：** 2026-12-19 项目所有者确认通过；详见 [test-report.md](../v0.2/test-report.md) §四。
- **交付物：** [release-note.md](../v0.2/release-note.md)、[release-plan.md](../v0.2/release-plan.md)、`release/Stardraft-0.2.0-setup.exe`（未签名，内部试用）。
- **发布状态：** 内部试用就绪；未对外公开发布，未配置自动更新。
- **下一步：** 由项目所有者按需内部发放并收集反馈；v0.3 已验收并关闭，见下方摘要。

---

## 八、v0.3 关闭摘要

- **自动化：** Vitest 22 文件（21 通过、1 性能条件跳过），135 pass / 1 skip；E2E 21/21；行覆盖率 94.69%；100 万字/500 章查询 19–24ms；构建、NSIS 打包与打包产物启动冒烟通过（版本 `0.3.0`）。
- **人工验收：** 2026-12-19 项目所有者（Rimon）在对话中确认「人工验收通过」；详见 [test-report.md](../v0.3/test-report.md) §四。
- **交付物：** [release-note.md](../v0.3/release-note.md)、[release-plan.md](../v0.3/release-plan.md)、`release/Stardraft-0.3.0-setup.exe`（未签名，内部试用；SHA-256 见 release-plan）。
- **发布状态：** 内部试用就绪；未对外公开发布，未配置自动更新。
- **下一步：** v0.5「素材与检查」已完成关闭（自动化/性能/E2E 通过，未签名 0.5.0 安装包已生成）；后续 v0.6、v1.0 均已验收关闭，见 [v1.0 文档](../v1.0/).

---

## 九、v0.4 关闭摘要

- **自动化：** typecheck/lint 通过；Vitest 141 通过 + 2 个性能用例条件跳过，行覆盖率 92.95%；E2E 22/22；build 与 NSIS 打包通过；v0.4 性能基准 500 实体 / 500 关系 / 500 事件 / 2,000 章节关联 / 500 章，各项 ≤81.4ms。
- **人工验收：** 2026-12-19 项目所有者在对话中确认「人工验收通过」；人工验收前修复设定分区标签纵向排列并重打安装包。自动化解包启动探测未取得可记录的通过证据，原始结果保留在 [test-report.md](../v0.4/test-report.md) §四，以人工验收作为关闭依据。
- **交付物：** [release-note.md](../v0.4/release-note.md)、[release-plan.md](../v0.4/release-plan.md)、`release/Stardraft-0.4.0-setup.exe`（未签名，139,581,725 字节，SHA-256 见 release-plan）。
- **发布状态：** **v0.4 / 0.4.0 已验收，内部试用就绪；未对外公开发布，未配置自动更新或代码签名。**
- **下一步：** 由项目所有者按需内部发放并收集反馈；v0.5 已完成关闭，后续 v0.6、v1.0 均已验收关闭，见 [v1.0 文档](../v1.0/).

---

## 十、v1.1 关闭摘要

- **自动化：** typecheck/lint/build 通过；Vitest **258 passed / 10 skipped**；coverage lines **86.94%**、statements 80.41%；E2E **43/43**；`STARDRAFT_PERF=1` **268/268**；v1.1 perf overview 58.5ms / entries 40.0ms / continuity 97.9ms / thread 123.2ms / reports 38.7ms；SB-EVAL 确定性 40 例（16 正例/24 负控）误报 0、precision 100%、证据完整率 100%、16/16 正例全检出。
- **真实模型：** DeepSeek `deepseek-chat` + 5 章合成夹具 `sb-eval-real-1`：一次完整成功运行产出 22 条证据有效候选、3 条 unverified AI 线索（2 条命中预置线索）、1 份摘要草稿；22 条候选经正式接受后本地规则只命中 c4/c5 两条 hard、同章 c3 不报；6 次抽取尝试 3 完成/3 验证失败（无半写入/无自动重试）；累计 usage 11,580 tokens；单模型/单样本/执行代理初评，非所有者人工质量验收。详见 [sb-eval.md](../v1.1/sb-eval.md)。
- **人工验收：** 2026-12-21 项目所有者回复「人工验收通过」，并指示提交/推送/打包；记录见 [test-report.md](../v1.1/test-report.md) §七。
- **UI 反馈修复：** 2026-12-21 修复故事圣经宽屏内容居中/最大宽度 1280px、输入框/下拉/多行文本全宽与描边背景可见性；复建安装包并重新通过 v1.1 定向 E2E 6/6、typecheck/lint/build、打包产物冒烟。
- **交付物：** [test-report.md](../v1.1/test-report.md)、[test-cases.md](../v1.1/test-cases.md)、[sb-eval.md](../v1.1/sb-eval.md)、[release-note.md](../v1.1/release-note.md)、[release-plan.md](../v1.1/release-plan.md)；未签名 `release/Stardraft-1.1.0-setup.exe`（140,301,737 字节，SHA-256 `DF80C60D671D5ACDDCF30779A4212C9258ACD072E6689E78E2A5CC76F2623D43`）；打包产物冒烟通过。
- **发布状态：** **v1.1 / 1.1.0 已人工验收，内部试用就绪；未对外公开发布，未配置自动更新或代码签名；应用内更新默认禁用。** 已知限制（真实模型稳定性/质量、候选类型边界、无障碍人工审计）随发布说明保留。
- **下一步：** 由项目所有者按需内部发放并收集反馈；v1.2–v1.6 未立项，不自动启动。
