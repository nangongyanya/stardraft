# v1.1 测试报告 — 故事圣经（已人工验收，内部试用就绪）

**版本：** 1.1.0（**已人工验收，内部试用就绪；未对外公开发布**）  
**日期：** 2026-12-21  
**结论：** **自动化门禁通过；项目所有者于 2026-12-21 回复「人工验收通过」；v1.1 / 1.1.0 关闭为内部试用就绪，未对外公开发布。** 项目所有者同时指示提交、推送并打包安装程序；未签名 NSIS 安装包与打包产物冒烟记录见 §七。真实模型 `SB-EVAL` 已在项目所有者配置的 DeepSeek `deepseek-chat` 上对合成夹具实跑（见 [sb-eval.md](./sb-eval.md)），有成功与失败记录，仍不等于真实作者稿质量通过。

## 一、环境与执行

- Windows x64；Node **v24.22.3**；pnpm **11.28.5**；Electron 45.8.2；better-sqlite3 13.2.0（Node-API 预编译）；SQLite 3.54.1。
- 执行时间：2026-12-21。测试使用隔离临时数据目录（Vitest 内存/临时库；Playwright workspace-local `.e2e-data-*` profile）。
- 无新增运行/开发依赖；无网络遥测；E2E 的 AI 仅指向本机受控 HTTP 端点。

| 门控 | 命令 | 结果 |
|---|---|---|
| 类型 | `pnpm typecheck` | **通过**（node + web 两个项目，0 error） |
| 静态检查 | `pnpm lint` | **通过**（0 error / 0 warning） |
| 单元/集成 | `pnpm test` | **258 passed / 10 skipped（268）**；36 files passed / 6 skipped（42） |
| 覆盖率 | `pnpm test:coverage` | 同上；All files：**lines 86.94%**、statements 80.41%、functions 87.25%、branches 66.68% |
| 全量 E2E | `pnpm test:e2e` | **43 / 43 passed**（1.9m；v1.1 定向 6/6） |
| 性能开启全量 | `STARDRAFT_PERF=1 pnpm test` | **268 / 268 passed**（42 files；旧 v0.3–v1.0 性能基线均启用运行） |
| 构建 | `pnpm build` | **通过**（electron-vite；main/preload/renderer） |
| Windows 打包 | `pnpm dist:win` | **通过**；`release/Stardraft-1.1.0-setup.exe`（未签名，140,301,737 字节；SHA-256 见 §七） |
| 打包产物冒烟 | Playwright Electron 启动 `release/win-unpacked/Stardraft.exe`（隔离 profile） | **通过**：`app.getVersion()` = `1.1.0`；创建作品/保存正文/`storyBible.overview`/`storyBible.audit.run` 均成功（`story-rules-1`）；无自动化测试钩子依赖 |

> 一次全量 E2E 曾出现既有 v0.5 未保存素材关闭确认的 click/close 竞态；该用例单独重跑和随后一次全量重跑均通过（43/43），最终记录取干净的全量结果。没有修改它的断言来“修复”。

## 二、v1.1 性能实测（`STARDRAFT_PERF=1`，同一全量运行）

数据：1,000,000 字 / 500 章 / 500 设定实体 / 2,000 条 `story_entries` + 2,000 条 evidence / 100 个 plot thread + commitment。计时含主进程同步查询与规则求值，warm。日志见实跑输出 `[v11-perf]`。

| 测量 | 实测 | tech §8.1 阈值 | 结论 |
|---|---:|---:|---|
| `getStoryOverview` | **58.5 ms** | ≤ 250 ms | 通过 |
| `listStoryEntries`（2000 条 + 证据视图） | **40.0 ms** | ≤ 250 ms | 通过 |
| `runLocalStoryAudit` continuity（全部章节） | **97.9 ms** | ≤ 1000 ms | 通过 |
| `runLocalStoryAudit` thread-auditor（全部章节） | **123.2 ms** | ≤ 1000 ms | 通过 |
| `listStoryReports` + finding/evidence 陈旧检查 | **38.7 ms** | ≤ 200 ms | 通过 |

说明：这是构建机合成数据基线，不是对所有硬件的承诺；1M 字/500 章旧打开/保存性能门禁随 `STARDRAFT_PERF=1 pnpm test` 全量通过。

## 三、已覆盖的实质能力

- **迁移/数据：** Drizzle 生成并整理为 `drizzle/0007_v11_story_bible.sql`；新增 `story_entries`、`story_entry_evidence`、`story_entry_revisions`、`story_proposals`、`story_runs`、`story_reports`、`story_findings`、`story_summaries`、`story_voice_profiles`、`story_voice_samples`、`story_work_revisions`、`story_commitments`、`story_commitment_evidence`；`timeline_events.time_kind`、`timeline_event_chapters.narrative_role`（用 SQLite `ALTER TABLE ADD COLUMN … CHECK` 重建之外的兼容方式，不重建/不丢旧行）；唯一部分索引（每目标已确认/草稿各至多 1、每作品叙述文风 1、每人物文风 1）；提案/报告 FK 与 CHECK 权威约束（hard/risk 只能来自 deterministic + rule_id；ai_tip 只能 unverified）。
- **兼容迁移：** v0.4/v0.5/v0.6 真实 schema 快照升级（迁移前备份、旧数据保留、幂等）通过；v0.1–v1.0 旧行为测试通过。
- **确定性规则（`story-rules-1`）：** `life-status-acts/v1`、`possession-use/v1`、`knowledge-boundary/v1`、`ability-rule-violation/v1`（需 locked 的结构化上限/禁用、支持确认例外）、`overlapping-facts/v1`（仅明确互斥枚举值 + 明确范围）、`timeline-order/v1`（ordered + present + 叙述顺序矛盾；flashback/mentioned/relative/unknown 不报）、`thread-overdue/v1`、`thread-resolved-no-evidence/v1`；另有 `thread-due-soon/v1`、`thread-stale/v1` suggestion。范围缺失、证据失效、void、未确认、回忆/幻梦/冒充标记、复活/例外、非重叠范围均不产生 hard/risk。**同章边界保守处理：** 死亡/丢失/不知道的第一次记录章与行动/使用/运用观察在同一章时，章内先后不可判定，不报 hard（真实模型 SB-EVAL 发现并修复的误报风险；3 条负向控制加入基准）。所有 hard/risk/建议均带结构化双侧引用，报告/发现可追溯。
- **SB-EVAL 自动零误报门禁：** `tests/fixtures/story-bible-eval/deterministic.ts` + `tests/unit/v11-sb-eval.test.ts`：**40 例**（16 正例 / 24 负向控制），覆盖全部 8 个规则 ID；**误报 0，precision 100%，证据完整率 100%，16/16 正例全检出**。每个 hard/risk 断言 ruleId 非空、证据/依据引用有效且是当前 confirmed/locked 原文证据（thread/timeline 为双边结构化引用）。
- **真实模型 SB-EVAL（2026-12-21，DeepSeek `deepseek-chat`，合成夹具 `sb-eval-real-1`）：** 详见 [sb-eval.md](./sb-eval.md)。成功的一次完整运行：抽取 5 章 5/5 completed（1,439 tokens，17.5s）→ 22 条 `pending` 候选（22/22 引句有效，20/22 绑定预置实体，14/22 使用受控规则谓词键 + 3 条带 mode/proposition 的 knowledge）；AI 线索 3 条全部 `unverified`（2 条命中预置疑点、1 条因缺少前文信息偏低可用）；摘要 1 份 draft（184 tokens，3.0s）。把 22 条真实候选在全新测试库通过正式接受路径全部接受后，本地规则只命中 **2 条 hard `life-status-acts/v1`（c4/c5）**，同章的 c3 不报。**稳定性限制：** 6 次抽取尝试 3 完成 / 3 验证失败（加受控键约定后的 3 次中 1 完成 / 2 失败，无半写入、无自动重试）；累计 11,580 usage tokens（未取账单费用）；仅单模型/单 5 章合成样本，非所有者人工判定。
- **服务：** 条目创建/更新/状态转换带乐观版本、范围/实体归属校验、证据逐字校验、事务回滚；每次变更写 `story_entry_revisions`（含旧→新）、`story_work_revisions` +1。摘要 source hash 统一到 `storySummaryFingerprint`（章节/卷），手工保存/采用/编辑摘要过期判定；AI 草稿不会覆盖已确认摘要；已存在草稿时不再生成覆盖。文风 scope/唯一性约束与样段逐字校验。报告 stale 判定 = 故事 revision / 范围章节快照 / 依据引句仍可定位。承诺扩展、回收/推进证据与 `plot_threads.status` 同步仅走显式作者操作。时间线 `timeKind` + `chapterRoles`（present/flashback/mentioned）支持旧 API 默认兼容。
- **AI 运行时：** `prepare` 重算范围/字符/预计请求数/服务商模型并返回 5 分钟一次性 token；`start` 只接受 token，重复使用、章节/模型/父报告变化均拒绝且不创建 run；不自动重试/续跑。`canon-extractor` 严格 JSON（schemaVersion、逐项证据、上限、整批原子）→ 候选 pending，失败/取消/超时/过大无半候选。`memory-steward` 仅生成 draft（AI origin、provider/model、source hash）；`continuity-auditor` AI 线索只写 `mode=ai_tips` 子报告 + `ai_tip/unverified` findings，挂在本地报告下，不进 hard/risk。`thread-auditor` 仅本地。响应上限 2 MiB；usage tokens 仅在服务商返回时记录。
- **作品包 v4：** 导出当前作品全部 `confirmed/locked/void` story entries + evidence、承诺 extension/证据、时间线 timeKind/叙述角色、文风档案/样段、确认+草稿摘要（保留 stale 标记，导入后按新 id/内容重算 hash）；**不导出** proposals/runs/reports/findings/Prompt。导入新作品 id/FK 全重映射、摘要证据不悬空；v1/v2/v3 旧包可导入（故事圣经为空）；损坏/引用无效包拒绝。真实导出→导入 roundtrip 通过。
- **备份/恢复：** 数据库文件级备份自动包含全部新表；集成测试把真实 `createBackup` 文件放入全新数据目录，启动（完整性/迁移检查）→查 story_entries/evidence→关闭→再次启动，数据保持；章节软删后规则静默、恢复后重新可核对。
- **IPC/preload：** story:* 通道全部白名单（overview、entries list/create/update/status/revisions、proposals list/resolve、audit.run、reports.list、findings.status、summaries list/save/deleteDraft/adopt、voice、commitments、runs prepare/start/cancel/event）经 Zod 主进程校验 + sender 校验；preload 只暴露命名方法；无 raw ipcRenderer。
- **渲染层：** 故事圣经一级视图 8 页签；总览含当前章可核对记忆卡（只读、不发 AI）；条目新增/编辑/锁定/解锁/作废/恢复/修订历史、筛选；待确认逐项/批量接受/拒绝；审查报告把确定性 findings 与 `AI 线索待核对` 分区，双侧证据含依据引句，支持误报/忽略/已处理；时间线可编辑故事时间类型与章节叙述角色；伏笔承诺可编辑追踪状态/预期窗口/推进与回收证据；摘要草稿采用/丢弃、已确认编辑、过期徽标；文风档案与样段；运行前确认面板显示章数、字数、预计请求、服务商/模型、费用归属；运行中进度/取消、失败可读消息；页签刷新用请求序号防旧响应覆盖新状态。

## 四、文件清单（本轮主要改动）

- 数据/核心：`src/main/db/schema.ts`、`drizzle/0007_v11_story_bible.sql`、`drizzle/meta/*`、`src/shared/story.ts`、`src/shared/storySchemas.ts`、`src/shared/types.ts`、`src/shared/schemas.ts`、`src/core/story-rules.ts`、`src/core/story-evidence.ts`、`src/core/work-package.ts`
- 主进程：`src/main/services/story.ts`、`storyRuntime.ts`、`storyRevision.ts`、`workPackages.ts`、`settingLibrary.ts`、`plotThreads.ts`、`src/main/ipc/{handlers,register}.ts`、`src/main/index.ts`
- preload/渲染：`src/preload/index.ts`、`src/shared/{api,ipc}.ts`、`src/renderer/src/components/StoryBibleView.tsx`、`src/renderer/src/components/{WorkspacePage,WorkspaceViewBar}.tsx`、`src/renderer/src/styles/app.css`
- 测试：`tests/unit/v11*.test.ts`、`tests/fixtures/story-bible-eval/{deterministic.ts,real-model.json}`、`tests/integration/v11*.test.ts`、`tests/integration/handlers.test.ts`、`tests/e2e/v11.spec.ts`，以及兼容性测试因版本/作品包格式升级做的最小期望更新
- 文档：本文件、[test-cases.md](./test-cases.md)、[sb-eval.md](./sb-eval.md)、`docs/DATABASE.md`、`docs/INDEX.md`、`docs/misc/progress.md`、`docs/misc/task-plan.md`、`AGENTS.md`、`docs/specs/TECH_STACK.md`

## 五、未验证 / 风险 / 不能宣称的部分

1. **真实模型 `SB-EVAL` 已实跑但有明确限制（不是质量“通过”）。** 在所有者配置的 DeepSeek `deepseek-chat`、单套 5 章合成夹具上，一次完整运行成功（见 [sb-eval.md](./sb-eval.md)）；但 6 次抽取尝试 3 次因模型输出非法 JSON/缺依据/不支持 kind 验证失败（无半写入），提示词加入受控键约定后的 3 次中仅 1 次完成；`uses_item` 主体仍被模型填成施事人而非物品；AI 线索提示只含当前章原文，跨章判断有限；执行代理初评不是所有者人工判定。`tests/fixtures/story-bible-eval/deterministic.ts` 是确定性规则基准，不是 LLM 质量评测；真实作者稿泛化与真实模型质量验收仍由所有者决定，费用未读取 DeepSeek 账单（累计 usage tokens 11,580）。若期望不达，应记录缺陷/限制并继续迭代，不能改标签或剔除样本规避。
2. **所有者人工验收已通过（2026-12-21）。** 项目所有者回复「人工验收通过」并指示提交/推送/打包；记录见 §七。验收通过不豁免 §五 的已知限制，真实模型质量限制与候选类型边界仍随发布说明保留。
3. **无障碍人工核查未完成。** 自动化 E2E 验证 role/label/键盘 Enter/tablist；未做 Narrator、125%/150% 缩放、完整键盘走查与对比度人工审计；无新增自动化工具/依赖。
4. **候选类型/冲突边界（未实现）：** AI 抽取当前只产出 `fact/state/rule/knowledge/observation` 五类条目候选；实体/时间线/承诺/文风候选、更新既有条目的提案、与锁定/已确认冲突时的“接受变更”裁决路径尚未实现（冲突只可拒绝/保留原值）。冲突检测也尚未在运行时自动写入 `conflict_json`。这些不应当被读作“已实现”。
5. **摘要卷范围：** 卷摘要需一次选该卷全部当前章节，部分选择会被拒绝（避免覆盖范围歧义）；手工编辑只支持已确认摘要，草稿需先采用/丢弃。
6. **发布范围：** 已构建未签名 `release/Stardraft-1.1.0-setup.exe` 并完成打包产物冒烟；已按所有者指示提交/推送代码。**未对外公开发布**（未创建公开 Release/上传公开渠道）；应用内自动更新仍默认禁用，真实 HTTPS feed/代码签名/更新安装未验证。详细指纹与回滚见 [release-plan.md](./release-plan.md)。
7. **性能/基线范围：** 实测是本构建机、合成数据、warm 的同步服务计时；不代表所有硬件。无启动/RSS 新测量；旧 v1.0 真实 HTTPS 更新/签名仍未验证（更新中心默认禁用）。

## 六、结论

Stage 4 的代码、数据迁移、确定性零误报自动门禁、受控 fake AI 边界、真实模型 SB-EVAL（DeepSeek，有限样本与限制）、作品包 v4/旧包兼容、备份恢复 roundtrip、时间线/承诺规则与编辑 UI、性能与构建/回归门控均已落地并有实跑记录。**项目所有者于 2026-12-21 确认「人工验收通过」，v1.1 / 1.1.0 关闭为内部试用就绪（未对外公开发布）。** 已构建未签名安装包并完成打包产物冒烟，详见 §七与 [release-note.md](./release-note.md)、[release-plan.md](./release-plan.md)。

## 七、人工验收、打包与发布记录（2026-12-21）

- **人工验收：** 项目所有者回复「人工验收通过，提交推送代码，提交说明使用中文，打包安装程序，发布时什么意思，能发布吗」。本条记录为所有者确认的人工验收通过；v1.1 关闭为**内部试用就绪**（不是对外公开发布）。
- **提交/推送：** 按所有者明确指示，代码、测试、迁移与文档以中文提交说明提交（`5881abe`，提交说明「故事圣经 v1.1：完成 Stage 4、人工验收与内部试用打包」；`5b58a34` 记录推送状态）。Gitee remote 推送成功（`28da46d..5881abe`，后至 `5b58a34`）；GitHub remote 首次推送因未走系统代理连接失败，随后使用本机系统代理（`127.0.0.1:7897`）重试成功（`28da46d..5b58a34`）。不创建公开 Release。
- **安装包：** `pnpm dist:win` 通过（electron-builder 26.18.0 / NSIS x64，无代码签名证书，签名跳过）：
  - 文件：`release/Stardraft-1.1.0-setup.exe`（未签名）
  - 大小：**140,301,737 字节**
  - SHA-256：`DF80C60D671D5ACDDCF30779A4212C9258ACD072E6689E78E2A5CC76F2623D43`
  - 构建时间：2026-12-21 12:06:15（本地时间）
- **UI 反馈修复后复建：** 针对故事圣经宽屏布局（内容最大宽度 1280px 居中）、表单 `input/select/textarea` 全宽与描边/背景可见性反馈完成 CSS 修复后重新执行 `pnpm dist:win`；以上指纹为复建后的包。v1.1 定向 E2E 6/6、typecheck/lint/build 与打包产物冒烟均通过。
- **打包产物冒烟：** 通过 Playwright Electron 以隔离 profile 启动 `release/win-unpacked/Stardraft.exe`：`app.getVersion()` 返回 `1.1.0`；通过渲染层 API 完成创建作品、保存章节、`storyBible.overview`、`storyBible.audit.run`（`story-rules-1`）均成功。未依赖自动化测试钩子；profile 用完删除。该冒烟不是完整 43 项 E2E 的重复，仅验证打包后的主进程/迁移/新 IPC 可用。
- **发布含义：** 本项目的「发布/关闭」= 内部试用就绪、生成未签名安装包与发布文档；对外公开上架需另行配置 Windows 代码签名、真实 HTTPS 更新源并明确对外发布渠道，本版未做；应用内更新保持默认禁用，不能宣称自动更新可用。
