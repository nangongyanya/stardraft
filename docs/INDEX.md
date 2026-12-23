# 文档索引

> 星尘手稿（Stardraft）· 技术文档体系

**版本：** v1.3 已人工验收（2026-12-23，未打包）· v1.2 Stage 4 进行中（未验收）· v0.1–v1.1 已关闭
**更新：** 2026-12-23

---

## 工程规范（永久有效，不随版本变化）

| 文档 | 说明 | 适用场景 |
|------|------|----------|
| [AGENTS.md](../AGENTS.md) | 项目 Agent 入口：阅读顺序、阶段门控、工程护栏与验证契约 | 每次开始工作前必读 |
| [ARCHITECTURE](./ARCHITECTURE.md) | 系统架构、模块边界、关键流程、当前状态与演进路线 | 理解整体设计、命名组件、规划版本 |
| [DATABASE](./DATABASE.md) | 数据表、字段、索引、迁移与数据字典维护规则 | 修改表结构、查字段归属 |
| [RUNBOOKS](./RUNBOOKS.md) | 环境、首次搭建、开发/测试命令、发布与排障 | 日常开发、构建、测试、发布 |
| [specs/TECH_STACK](./specs/TECH_STACK.md) | 技术选型、TBD 清单、决策记录与禁用依赖 | 技术决策、引入新依赖前必读 |
| [specs/DESIGN](./specs/DESIGN.md) | 设计令牌、应用外壳尺寸、组件模式与可访问性规则 | 写页面/组件、修改视觉值前必读 |
| [specs/CONTRIBUTING](./specs/CONTRIBUTING.md) | 分支、提交、代码、PR 与发布规范 | 提交代码前必读 |
| [specs/DOC_STANDARDS](./specs/DOC_STANDARDS.md) | 文档类型、命名、版本门控与维护规则 | 写/改文档时参考 |
| [specs/TEST_STANDARDS](./specs/TEST_STANDARDS.md) | 测试分层、覆盖率、BDD/TDD、隔离与证据要求 | 写测试或报告测试结果前必读 |

> 所有原 `*.template.md` 已实例化为上述文档并移除；模板副本不再作为权威来源。

---

## 版本交付文档

v0.1–v0.6、v1.0 与 v1.1 均已完成实现、自动化验证、人工验收与发布文档，可作为内部试用版交付（未对外发布）。**最近人工验收版本为 v1.3 / 1.3.0（未打包）；最新打包发放版本为 v1.1 / 1.1.0**；v1.2 仍停在 Stage 4（未验收）。v0.7 同步已移入 v1.x 及以后候选池。每个版本在 `docs/{version}/` 下维护交付产物，类型和门控规则见 [task-plan](./misc/task-plan.md) §五。

### v1.3 — AI 文本落地（PRD / design / tech 已确认；Stage 4 实现与自动化门禁通过；**人工验收通过 2026-12-23，未打包**）

| 文档 | 状态 | 说明 |
|---|---|---|
| [v1.3/prd.md](./v1.3/prd.md) | ✅ 已确认（2026-12-23） | Stage 1：Markdown **原样保留**在 AI 网页输出会落地的纯文本字段里（作品大纲/章节大纲、设定库、故事圣经、素材、共创场景卡），只提供**只读预览**——宽字段就地分屏、窄字段弹窗，渲染观感对齐 VS Code；**不做任何 Markdown→纯文本转换**；另含跨字段与**章节正文**批量替换（试运行 → 命中清单 → 每 40 章单批事务 + 进度 + 中断 + 撤销本批次，正文替换固定段落粒度/字数口径/当前章重载等四条底线）；零迁移；`marked` 仅用于预览渲染；粗估 4–6 人日。所有者在 2026-12-23 先后取消「正文 Markdown 源码 + 分屏」与「粘贴结构化转换」两条路线 |

> v1.3 三道 gate 已过（PRD/design/tech 均 2026-12-23）；Stage 4 实现完成，typecheck/lint/build、全量 Vitest 307 passed / 11 skipped、coverage 86.94% lines、`db:generate` 无迁移、全量 E2E 49/49 均通过（见 [v1.3/test-report.md](./v1.3/test-report.md)）；**所有者人工验收通过（2026-12-23）；未打包、未发布**。

| 文档 | 状态 | 说明 |
|---|---|---|
| [v1.3/design.md](./v1.3/design.md) | ✅ 已确认（2026-12-23） | Stage 2：宽字段「预览/收起预览」分屏（作品大纲、章节大纲、素材正文）、窄字段「预览」弹窗（设定库四字段、故事圣经三字段、场景卡四字段）、批量替换四段式（范围→试运行→分批执行→结果/撤销本批次）、`.md-preview` 排版规格、全部逐字中文文案 |
| [v1.3/tech.md](./v1.3/tech.md) | ✅ 已确认（2026-12-23） | Stage 3：`marked@18.4.1` 只做 `lexer()` + token→React（不生成 HTML）；零迁移（复用 `manual` 快照 + 批次侧车文件）；渲染层驱动分批（每批 40 章、单批事务、无长任务）；`app:copyText` 与批量替换 IPC；性能预算、测试清单与实施顺序 |
| [v1.3/test-report.md](./v1.3/test-report.md) | ✅ 人工验收通过（2026-12-23） | Stage 4 证据：typecheck/lint/build、Vitest 307 passed / 11 skipped、coverage 86.94% lines、`db:generate` 无迁移、全量 E2E 49/49；含「转向原因」与删除清单；所有者实机验收通过；未打包、未发布 |

### v1.2 — 章节共创（Stage 4：实现/自动化自检中；PRD/design/tech 已确认；未人工验收）

| 文档 | 状态 | 说明 |
|---|---|---|
| [v1.2/prd.md](./v1.2/prd.md) | 已确认（2026-12-21，项目所有者「v1.2 PRD 通过」） | Stage 1：受约束的引导式章节共创——卷/弧线规划、章节蓝图与场景计划、作者锁定、确定性上下文编译、分场景候选稿、Voice Guard/去 AI 腔审校、定向修订、作者定稿、记忆入账提案、下一章承接；8 个用户故事、AI 只提议/候选与正史隔离/作者确认；Stage 1 关闭，设计/技术确认前不编码 |
| [v1.2/design.md](./v1.2/design.md) | 已评审通过（2026-12-21，项目所有者「v1.2 design 通过」） | Stage 2：工作台新增「章节共创」全宽居中视图，五个步骤页签（规划/上下文/候选稿/审校/定稿与承接）；蓝图与场景表单、来源分组与预算/超限/过期、场景候选与版本、审校线索与选区定向修订、定稿 diff/快照回退、记忆提案与冲突、下一章承接、运行确认/取消/失败/费用、dirty 守卫、状态文案与可访问性/响应式；等待 tech 确认后编码 |
| [v1.2/tech.md](./v1.2/tech.md) | 已确认（2026-12-21，项目所有者「v1.2 tech 通过」） | Stage 3：新 `creation_*` 表与 0008 迁移、确定性上下文编译器、`CreationRuntime`、逐 Skill 严格输出校验、候选/定稿事务、记忆提案、承接包、作品包 v5、IPC/preload、测试/性能/CC-EVAL 口径；授权进入 Stage 4 |
| [v1.2/test-cases.md](./v1.2/test-cases.md) | 已编写；执行中（未人工验收） | Stage 4 测试用例：core、迁移/隔离、规划/上下文/候选/定稿/记忆/承接、runtime、UI E2E、性能、CC-EVAL 与人工验收清单 |
| [v1.2/test-report.md](./v1.2/test-report.md) | Stage 4 实现/自检记录（**未人工验收、未发布**） | 已执行 typecheck/lint/build、Vitest **269 passed/11 skipped**、E2E **44/44**、perf **280/280**、coverage 全项目行 **87.64%**（新增 creation 模块合计 **91.97%**）、v1.2 context 性能 **31ms**、作品包 v5 roundtrip；真实模型 CC-EVAL 与部分 UI/错误边界未完成；见报告 §一/§四 |
| [v1.2/cc-eval.md](./v1.2/cc-eval.md) | 已执行首轮（有限/有失败，**非质量验收**） | DeepSeek `deepseek-chat` 单模型/单合成夹具：chapter-planner completed（3 条 pending 规划建议，含超出作者锁定的扩写）；scene-drafter completed（2 场景候选 700/685 字符，超过预计 550/场景）；组装章节候选 1,387 字符；review **failed**（processed 1/2，模型引句无法逐字定位，零 finding）；后续真实模型 targeted-reviser/定稿/记忆/承接未执行；usage/费用未读取 |
| [v1.2/ai-reasoning.md](./v1.2/ai-reasoning.md) | 研究记录（2026-12-22） | 内置服务商/模型推理开关兼容表：各服务商关闭参数、仅思考模型限制、应用映射与参数来源；按服务商+模型识别，不再只对 DeepSeek 生效 |
| v1.2.1 增量（同一组文档内的「附」小节） | 已实现、自动门禁通过（**未人工验收、未发布**） | 2026-12-23：整章一次直出（默认）、提示词预览+复制、粘贴外部正文成候选、记忆分层 Top-N 与上下文收紧、服务商随用随切+成功写回、请求数与 token 用量可见、审校引句逐条丢弃、坏 JSON 修复一次；新增迁移 `0010_v121_chapter_drafter.sql`（配套的一次性校验脚本已于 2026-12-23 按要求删除）；同轮修复启动期 `SQLITE_CANTOPEN`（`temp_store = MEMORY` + `logs/startup-error.log`）；typecheck/lint/build 通过、Vitest **285 passed/11 skipped**、行覆盖 **87.31%**；E2E 需非沙箱的父进程启动（沙箱 shell 下 Electron 的 SQLite 日志提交失效，本机用 WMI `Win32_Process.Create` 拉起 `cmd` 批次跑通），实跑 **44 passed / 2 failed**（剩余 `app.spec.ts:62`、`v10.spec.ts:19` 为既有缺陷；`v06.spec.ts:67`、`v12.spec.ts:42` 已于同日修好），详见 [v1.2/test-report.md](./v1.2/test-report.md) 末节 |

> v1.2 PRD、design、tech 已于 2026-12-21 确认（「v1.2 PRD 通过」「v1.2 design 通过」「v1.2 tech 通过」）；Stage 4 实现与自动化自检进行中。**未人工验收、未打包发布**；报告 §一列出的 CC-EVAL 限制与部分 UI/错误边界仍未补齐，不能宣称 Stage 4 关闭。
>
> 2026-12-22 所有者指示的 Stage 4 调整已实现：AI 助手收窄为六类局部写作辅助（续写/扩写/缩写/润色/起名/快捷章节大纲），新的整章正文入口下线并引导到章节共创；旧 `chapter_body` 历史/模板/回退数据保留兼容。详见 v1.2 design §2.12、tech 变更记录与 progress 顶部说明。

### 已关闭版本（v0.1–v1.1，内部试用就绪）

| 版本 | 主题 | 关闭日期 | 文档 |
|---|---|---|---|
| v1.1 | 故事圣经 | 2026-12-21 人工验收 | [prd](./v1.1/prd.md) · [design](./v1.1/design.md) · [tech](./v1.1/tech.md) · [test-report](./v1.1/test-report.md) · [sb-eval](./v1.1/sb-eval.md) · [release-note](./v1.1/release-note.md) · [release-plan](./v1.1/release-plan.md) |
| v1.0 | 发布 | 2026-12-20 人工验收 | [prd](./v1.0/prd.md) · [design](./v1.0/design.md) · [tech](./v1.0/tech.md) · [test-report](./v1.0/test-report.md) · [release-note](./v1.0/release-note.md) · [release-plan](./v1.0/release-plan.md) |
| v0.6 | AI 辅助 | 2026-12-20 人工验收 | [prd](./archive/v0.6/prd.md) · [design](./archive/v0.6/design.md) · [tech](./archive/v0.6/tech.md) · [test-report](./archive/v0.6/test-report.md) · [release-note](./archive/v0.6/release-note.md) · [release-plan](./archive/v0.6/release-plan.md) |
| v0.5 | 素材与检查 | 2026-12-19 人工验收 | [prd](./archive/v0.5/prd.md) · [design](./archive/v0.5/design.md) · [tech](./archive/v0.5/tech.md) · [test-cases](./archive/v0.5/test-cases.md) · [test-report](./archive/v0.5/test-report.md) · [release-note](./archive/v0.5/release-note.md) · [release-plan](./archive/v0.5/release-plan.md) |
| v0.4 | 设定 | 2026-12-19 人工验收 | [prd](./archive/v0.4/prd.md) · [design](./archive/v0.4/design.md) · [tech](./archive/v0.4/tech.md) · [test-cases](./archive/v0.4/test-cases.md) · [test-report](./archive/v0.4/test-report.md) · [release-note](./archive/v0.4/release-note.md) · [release-plan](./archive/v0.4/release-plan.md) |
| v0.3 | 查与排 | 2026-12-19 人工验收 | [prd](./archive/v0.3/prd.md) · [design](./archive/v0.3/design.md) · [tech](./archive/v0.3/tech.md) · [test-cases](./archive/v0.3/test-cases.md) · [test-report](./archive/v0.3/test-report.md) · [release-note](./archive/v0.3/release-note.md) · [release-plan](./archive/v0.3/release-plan.md) |
| v0.2 | 不丢 | 2026-12-19 人工验收 | [prd](./archive/v0.2/prd.md) · [design](./archive/v0.2/design.md) · [tech](./archive/v0.2/tech.md) · [test-cases](./archive/v0.2/test-cases.md) · [test-report](./archive/v0.2/test-report.md) · [release-note](./archive/v0.2/release-note.md) · [release-plan](./archive/v0.2/release-plan.md) |
| v0.1 | 能写 | 2026-12-19 人工验收 | [prd](./archive/v0.1/prd.md) · [design](./archive/v0.1/design.md) · [tech](./archive/v0.1/tech.md) · [test-report](./archive/v0.1/test-report.md) · [release-plan](./archive/v0.1/release-plan.md) |

> v0.1–v0.6 的原始文档已整目录移入 [archive](./archive/README.md)，内容零删改；上表 v0.x 行的链接直接指向归档位置。

关闭结论、门禁数字与已知限制以各自 `test-report.md` 为准；安装包与 SHA-256 见各自 `release-plan.md`。以上版本均未对外公开发布，应用内更新默认禁用。

## 项目规划

| 文档 | 说明 | 适用场景 |
|------|------|----------|
| [项目任务拆解与倒排计划](./misc/task-plan.md) | 版本清单、功能范围与验收、开发门控、成本控制规则 | 按版本开发、评估范围与排期 |
| [当前进度与后续工作安排](./misc/progress.md) | 整体进度、下一步与风险 | 进度汇报、恢复上下文 |

---

## 项目全景

```
stardraft/
├─ docs/
│  ├─ INDEX.md                       # 文档入口（本文件）
│  ├─ ARCHITECTURE.md                # 系统架构与术语表
│  ├─ DATABASE.md                    # 数据模型
│  ├─ RUNBOOKS.md                    # 开发/构建/测试/发布手册
│  ├─ misc/task-plan.md              # 版本清单与开发计划
│  ├─ misc/progress.md               # 当前进度（状态唯一出处）
│  ├─ archive/                       # v0.1–v0.6 冻结基线（原始文档与证据，内容零删改）
│  ├─ v1.0/ … v1.3/                  # 各版本 prd / design / tech / test-cases / test-report / release-*
│  └─ specs/                         # TECH_STACK / DESIGN / CONTRIBUTING / DOC_STANDARDS / TEST_STANDARDS
├─ src/                              # main / preload / renderer / core / shared
├─ tests/                            # unit(含 renderer 组件) / integration / e2e
├─ release/                          # 本地打包产物（不提交）：NSIS 安装包与 win-unpacked
└─ package.json                      # 依赖与脚本（当前版本 1.2.1）
```

> **当前阶段：** v1.3「AI 文本落地」已人工验收（2026-12-23，未打包、未发布）；v1.2「章节共创」Stage 4 实现/自动化自检中，**未人工验收**（[test-report](./v1.2/test-report.md) 记录已通过门控与未达标项）。最新打包发放版本为 v1.1 / 1.1.0（内部试用；应用内更新默认禁用）。状态只以 [progress](./misc/progress.md) 为准。
