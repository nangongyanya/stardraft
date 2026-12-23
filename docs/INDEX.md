# 文档索引

> 星尘手稿（Stardraft）· 技术文档体系

**版本：** v1.1 已人工验收关闭（内部试用就绪）· v1.2 Stage 4 实现/自动化自检通过（未人工验收）· v1.3 PRD / design / tech 已确认（2026-12-23），Stage 4 实现与自动化门禁已通过（未人工验收、未打包）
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

v0.1、v0.2、v0.3、v0.4、v0.5、v0.6、v1.0 与 v1.1 均已完成实现、自动化验证、人工验收与发布文档，可作为内部试用版交付（未对外发布）。**当前最新已验收版本为 v1.1 / 1.1.0（内部试用就绪；未签名安装包 `release/Stardraft-1.1.0-setup.exe`，应用内自动更新默认禁用）。** v0.7 同步已按所有者要求移入 v1.x 及以后候选池。每个版本在 `docs/{version}/` 下维护交付产物，类型和门控规则见 [task-plan](./misc/task-plan.md) §五。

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
| v1.2.1 增量（同一组文档内的「附」小节） | 已实现、自动门禁通过（**未人工验收、未发布**） | 2026-12-23：整章一次直出（默认）、提示词预览+复制、粘贴外部正文成候选、记忆分层 Top-N 与上下文收紧、服务商随用随切+成功写回、请求数与 token 用量可见、审校引句逐条丢弃、坏 JSON 修复一次；新增迁移 `0010_v121_chapter_drafter.sql` 与 `scripts/verify-migration-0010.mjs`；同轮修复启动期 `SQLITE_CANTOPEN`（`temp_store = MEMORY` + `logs/startup-error.log`）；typecheck/lint/build 通过、Vitest **285 passed/11 skipped**、行覆盖 **87.31%**；E2E 需非沙箱的父进程启动（沙箱 shell 下 Electron 的 SQLite 日志提交失效，本机用 WMI `Win32_Process.Create` 拉起 `cmd` 批次跑通），实跑 **44 passed / 2 failed**（剩余 `app.spec.ts:62`、`v10.spec.ts:19` 为既有缺陷；`v06.spec.ts:67`、`v12.spec.ts:42` 已于同日修好），详见 [v1.2/test-report.md](./v1.2/test-report.md) 末节 |

> v1.2 PRD、design、tech 已于 2026-12-21 确认（「v1.2 PRD 通过」「v1.2 design 通过」「v1.2 tech 通过」）；Stage 4 实现与自动化自检进行中。**未人工验收、未打包发布**；报告 §一列出的 CC-EVAL 限制与部分 UI/错误边界仍未补齐，不能宣称 Stage 4 关闭。
>
> 2026-12-22 所有者指示的 Stage 4 调整已实现：AI 助手收窄为六类局部写作辅助（续写/扩写/缩写/润色/起名/快捷章节大纲），新的整章正文入口下线并引导到章节共创；旧 `chapter_body` 历史/模板/回退数据保留兼容。详见 v1.2 design §2.12、tech 变更记录与 progress 顶部说明。

### v1.1 — 故事圣经（已人工验收，内部试用就绪；PRD/design/tech 已确认）

| 文档 | 状态 | 说明 |
|---|---|---|
| [v1.1/prd.md](./v1.1/prd.md) | 已确认（2026-12-21，项目所有者「v1.1 PRD 通过」） | AI 长篇共创地基：结构化 Story Bible（事实/状态/知识/时间线/伏笔/文风档案/摘要）、来源证据与锁定、AI 候选抽取/连续性/伏笔/摘要四个内置 Skill、作者确认优先、离线安全与零误报评测门禁；不含章节起草。可进入 design，未进入 tech/编码 |
| [v1.1/design.md](./v1.1/design.md) | 已评审通过（2026-12-21，项目所有者「v1.1 design 通过」） | Stage 2：工作台新增故事圣经一级视图与八个二级页签；候选收件箱/冲突裁决、人物状态与知识、事实规则/时间线/伏笔/摘要文风维护、双侧证据审查报告、运行前内容边界确认/取消/失败/过期、空态文案、键盘焦点与响应式；可进入 tech，未编码 |
| [v1.1/tech.md](./v1.1/tech.md) | 已确认（2026-12-21，所有者确认四项取舍并回复「v1.1 tech 通过，进入 Stage 4」） | Stage 3：无新增依赖；0007 数据模型/迁移、证据、确定性规则只产 hard/risk 且 AI 仅 unverified/候选、运行时/IPC、备份/作品包 v4、测试/性能；授权实现 |
| [v1.1/test-cases.md](./v1.1/test-cases.md) | 已人工验收通过（2026-12-21）；内部试用就绪 | 40 例 SB-EVAL 确定性基准（16 正例/24 负控、8 类规则、误报 0）、确定性规则/证据/锁定/修订、时间线/承诺、AI 运行时 prepare/AI 线索/取消/失败、作品包 v4、备份恢复 roundtrip、真实模型 SB-EVAL（DeepSeek 合成夹具）、性能与无障碍自动检查、全量门控结果与限制 |
| [v1.1/test-report.md](./v1.1/test-report.md) | 已人工验收通过·内部试用就绪 | typecheck/lint/build 通过；Vitest 258 passed/10 skipped；coverage lines 86.94%；E2E 43/43；`STARDRAFT_PERF=1` 268/268；v1.1 性能 overview 58.5ms / entries 40.0ms / rules 97.9ms / thread 123.2ms / reports 38.7ms；真实模型 SB-EVAL 已在 DeepSeek 合成夹具实跑（有限结果与稳定性限制）；2026-12-21 所有者确认「人工验收通过」；安装包/冒烟记录见 §七 |
| [v1.1/sb-eval.md](./v1.1/sb-eval.md) | 已实跑（2026-12-21，DeepSeek `deepseek-chat`） | 5 章合成夹具 `sb-eval-real-1`：一次完整成功运行 22 条证据有效候选、3 条 unverified AI 线索、1 份摘要草稿；真实候选全部接受后本地规则仅命中 c4/c5 两条 hard（同章不报）；6 次抽取尝试 3 成功/3 验证失败，单模型/单样本/执行代理初评、非所有者人工质量判定 |
| [v1.1/release-note.md](./v1.1/release-note.md) · [release-plan.md](./v1.1/release-plan.md) | 已完成（已人工验收，内部试用就绪） | 内部试用发布说明与发布/回滚计划；未签名 `release/Stardraft-1.1.0-setup.exe`（140,301,737 字节，SHA-256 见 release-plan）与打包产物冒烟通过；已按指示提交/推送；**未对外公开发布**，应用内更新默认禁用；真实模型结果与限制、无障碍人工审计与候选类型限制保留 |

> v1.1 PRD/design/tech 于 2026-12-21 确认；项目所有者随后授权进入 Stage 4，并在自动化门禁与真实模型 SB-EVAL 实跑后确认「人工验收通过」。v1.1 / 1.1.0 已关闭为**内部试用就绪**（未对外公开发布）；真实模型结果与稳定性/质量限制、无障碍人工审计与候选类型边界仍保留在报告中。v1.2–v1.6 仍是规划草案，见 [task-plan §九](./misc/task-plan.md)。

### v1.0 — 发布（已人工验收，内部试用就绪）

| 文档 | 状态 | 说明 |
|---|---|---|
| [v1.0/prd.md](./v1.0/prd.md) | 已确认（2026-12-20，Rimon） | Stage 1：首次引导/只读示例/空态/快捷键、性能稳定性、从 v0.1–v0.6 升级与备份、更新检查下载安装、无障碍键盘、发布物料与 P0/P1 关闭；确认时追加 US-07 首页 Gitee 仓库地址 + 轻松诙谐的自愿赞助（提供支付宝/微信收款码）。已确认安装更新的建议默认及平台/遥测边界 |
| [v1.0/design.md](./v1.0/design.md) | 已确认（2026-12-20，Rimon） | Stage 2：首页页脚仓库地址与可折叠赞助（文案定稿、两码原图本地资产）、首次欢迎引导/不污染统计的只读示例、帮助与更新设置、更新全状态与保存守卫、升级/无障碍/响应式/验收映射 |
| [v1.0/tech.md](./v1.0/tech.md) | 已确认（2026-12-20，Rimon） | Stage 3：精确 electron-updater 6.8.11、默认禁用更新仅合规 HTTPS feed+签名策略启用、UpdateService 状态机/DI/IPC、关闭握手安装、无新迁移仅 settings KV、示例事务复制、外链白名单、升级/性能阈值/测试矩阵 |
| [v1.0/test-cases.md](./v1.0/test-cases.md) · [test-report.md](./v1.0/test-report.md) | 自动化/性能通过；人工验收通过 | Stage 4：常规 Vitest **223 passed / 9 skipped**；行覆盖 **85.25%**；性能开启 **232/232**；E2E **37/37**；typecheck/lint/build 通过。v1.0 性能：1M字/500章打开目录最大18.8ms、保存最大8.8ms；启动/RSS未测。真实更新源/签名未配置，内部试用包更新默认禁用；人工验收通过 |
| [v1.0/release-note.md](./v1.0/release-note.md) · [release-plan.md](./v1.0/release-plan.md) | 已生成 | Stage 5：v1.0.0 内部试用说明、升级/回滚、未签名安装包指纹（140,253,775 字节，SHA-256 见 release-plan）；未对外公开，自动更新默认禁用 |
| [v1.0/assets/sponsor-alipay.jpg](./v1.0/assets/sponsor-alipay.jpg) · [sponsor-wechat.png](./v1.0/assets/sponsor-wechat.png) | 已打包进应用本地资源 | 所有者提供的两张收款码原图（SHA-256 与附件及 renderer 资源一致）；首页赞助展开显示 |
| [docs/assets/screenshots](./assets/screenshots/) | 已生成（8 张） | 当前版本真实界面截图（1480×940）：welcome/home/sponsor/writing/outline/creative-center/ai-assistant/ai-assistant-quick；README 中英文引用，演示数据为合成内容 |

> v1.0 于 2026-12-20 经所有者确认「人工验收通过」并关闭为内部试用就绪；自动化、构建、文档与反馈修复完成。未签名安装包已存在；真实 HTTPS 更新源、Windows 签名与真更新安装未验证，更新中心在该包显示禁用且零请求。

**后续规划草案（2026-12-21，未立项）：** v1.1 故事圣经（AI 长篇共创地基）→ v1.2 章节共创 → v1.3 AI 文本落地（粘贴 Markdown 结构化转换/对照预览/复制为 Markdown/含正文的批量替换；2026-12-23 改定并已过 PRD）→ v1.4 结构整理（高级导入拆分/跨卷与批量移动）→ v1.5 设定图谱（人物关系图/思维导图）→ v1.6 个性书房与写作节律（主题/字体/提醒/番茄钟/写作时长字数）。范围、依赖与验收见 [task-plan §九](./misc/task-plan.md)；待所有者确认后再写版本 PRD。

### v0.6 — AI 辅助（已人工验收，内部试用就绪；Stage 5 文档已生成）

| 文档 | 状态 | 说明 |
|---|---|---|
| [v0.6/prd.md](./v0.6/prd.md) | 已确认（2026-12-20，Rimon） | Stage 1：自备 OpenAI 兼容服务、多配置与 safeStorage 密钥、Prompt 模板、六类生成能力、上下文选择与字数上限、流式预览/取消、确认应用与撤销、历史回退、显式网络边界；7 项功能需求、8 个用户故事、六项取舍已确认 |
| [v0.6/design.md](./v0.6/design.md) | 已评审通过（2026-12-20，Rimon） | Stage 2：AI 助手大对话框三页签（写作辅助/生成历史/服务与模板）、只写 Key 配置表单、模板编辑器、上下文与发送前摘要、六能力结果预览/差异/操作映射、历史回退、错误/键盘/窄窗设计 |
| [v0.6/tech.md](./v0.6/tech.md) | 已确认（2026-12-20，Rimon） | Stage 3 技术方案，含 §3.6 未关联作品历史澄清 |
| [v0.6/test-cases.md](./v0.6/test-cases.md) · [test-report.md](./v0.6/test-report.md) | 自动化、性能与人工验收通过 | Stage 4：最终常规 Vitest **202 passed / 8 skipped**；行覆盖 **87.29%**；E2E **33/33**；性能：历史列表约 194ms、详情 2.1ms、60k章/50k上下文 prepare 16.5ms。已 E2E 模板/预设/dirty/大纲撤销/跨章回退/扩写缩写取消/章节正文/上一章衔接/可读性改版；2026-12-20 所有者确认「v0.6 人工验收通过」 |
| [v0.6/release-note.md](./v0.6/release-note.md) · [release-plan.md](./v0.6/release-plan.md) | 已生成 | Stage 5：v0.6.0 内部试用说明、升级/回滚、未签名安装包指纹（139,651,164 字节，SHA-256 见 release-plan）与已知限制 |

> 2026-12-20 项目所有者确认「v0.6 人工验收通过」，并指示推送代码、移除 v0.7 至候选池、开始 v1.0。v0.6 程序提交 `40c44e6` 已推送；`release/Stardraft-0.6.0-setup.exe`（未签名）已按最新代码重建。

### v0.5 — 素材与检查（已完成，内部试用就绪）

| 文档 | 状态 | 说明 |
|------|------|------|
| [v0.5/prd.md](./v0.5/prd.md) | 已确认（2026-12-19，Rimon） | Stage 1：素材库与插入、中文起名器、开书模板、本地敏感词/格式发布前检查与自定义词库、写作统计面板、每日目标历史；8 个用户故事、口径、验收与产品取舍已确认 |
| [v0.5/design.md](./v0.5/design.md) | 已评审通过（2026-12-19，Rimon） | Stage 2：创作中心对话框（素材库/起名器/写作统计）、写作工具栏素材库与插入、新建作品模板预览、发布前检查与自定义词库、每日目标提示及焦点/状态设计 |
| [v0.5/tech.md](./v0.5/tech.md) | 已确认（2026-12-19，Rimon） | Stage 3：4 张新表与 0005 迁移、素材/词库/统计/目标历史服务、姓名/模板/敏感词/日期算法、IPC/preload 契约、渲染层插入与轮询、测试与性能计划 |
| [v0.5/test-cases.md](./v0.5/test-cases.md) · [test-report.md](./v0.5/test-report.md) | 自动化、性能与人工验收通过 | Stage 4：常规 Vitest 183 passed + 6 条件跳过；`STARDRAFT_PERF=1` 189/189；行覆盖 91.25%；E2E 28/28；未签名安装包 `release/Stardraft-0.5.0-setup.exe` 已生成 |
| [v0.5/release-note.md](./v0.5/release-note.md) · [release-plan.md](./v0.5/release-plan.md) | 已生成 | Stage 5：0.5.0 内部试用说明、升级/回滚、未签名安装包指纹与已知限制 |

> v0.5 的 PRD/design/tech 已确认；实现、0005 迁移、自动化、性能验证与未签名 NSIS 安装包均已完成，项目所有者人工验收通过，版本关闭为内部试用就绪。

### v0.4 — 设定（已验收，内部试用就绪）

| 文档 | 状态 | 说明 |
|------|------|------|
| [v0.4/prd.md](./v0.4/prd.md) | 已确认 | Stage 1：设定实体（人物/地点/势力/物品/规则）、人物关系、时间线、章节关联与反查、写作侧栏速查；2026-12-19 Rimon 确认「v0.4 PRD 通过」 |
| [v0.4/design.md](./v0.4/design.md) | 已评审通过 | Stage 2：设定视图、五类实体、人物关系、时间线、章节选择器、写作侧栏设定速查、保存与焦点保护、验收映射；2026-12-19 Rimon 确认「v0.4 design 通过」 |
| [v0.4/tech.md](./v0.4/tech.md) | 已确认 | Stage 3：规范化数据表与迁移、settingLibrary 服务/事务、canonical 无向人物关系、章节关联生命周期、IPC/类型、作品包 v3、渲染层 dirty guard/速查与测试性能计划；2026-12-19 Rimon 确认「v0.4 tech 通过」 |
| [v0.4/test-cases.md](./v0.4/test-cases.md) · [test-report.md](./v0.4/test-report.md) | 自动化与人工验收通过 | Stage 4：Vitest 141 通过 + 2 条件跳过、行覆盖 92.95%、E2E 22/22、build/NSIS 构建通过、v0.4 性能 ≤81.4ms；2026-12-19 项目所有者确认「人工验收通过」；自动化解包启动探测原始记录保留，人工验收为关闭依据 |
| [v0.4/release-note.md](./v0.4/release-note.md) | 已生成 | Stage 5：v0.4「设定」内部试用发布说明 |
| [v0.4/release-plan.md](./v0.4/release-plan.md) | 已生成 | Stage 5：v0.4.0 内部试用发布、升级、数据与回滚计划；含未签名安装包指纹 |

> PRD、design、tech 均已确认；Stage 4 自动化与项目所有者人工验收通过；Stage 5 `release-note.md`、`release-plan.md` 已完成。`release/Stardraft-0.4.0-setup.exe`（未签名）内部试用就绪；未对外公开发布。人工验收前已修复设定分区标签横向排列并重打安装包。

### v0.3 — 查与排（人工验收通过，内部试用就绪）

| 文档 | 状态 | 说明 |
|------|------|------|
| [v0.3/prd.md](./v0.3/prd.md) | 已确认 | Stage 1：中文全文检索、作品/章节大纲、章节卡片、章节状态、情节线与伏笔；2026-12-19 Rimon 确认「v0.3 PRD 通过」，并确认单章最长 50,000 字、性能基准 100 万字 / 500 章 |
| [v0.3/design.md](./v0.3/design.md) | 已评审通过 | Stage 2：作品视图栏、搜索、两栏大纲、章节卡片/状态、情节线与伏笔及保存保护；2026-12-19 Rimon 确认通过 |
| [v0.3/tech.md](./v0.3/tech.md) | 已评审通过 | Stage 3：FTS5 trigram + 精确回退、schema/迁移、可重放索引队列、IPC 与测试计划；2026-12-19 Rimon 确认「v0.3 tech 通过」 |
| [v0.3/test-cases.md](./v0.3/test-cases.md) | 已生成并执行 | Stage 4：按 6 个用户故事、性能与数据安全拆解的自动化/性能/人工验收用例 |
| [v0.3/test-report.md](./v0.3/test-report.md) | 自动化通过，人工验收通过 | Vitest 135 pass / 1 skip，行覆盖率 94.69%，E2E 21/21，1M 字/500 章查询 19–24ms，0.3.0 NSIS 打包与启动冒烟通过；2026-12-19 项目所有者确认「人工验收通过」 |
| [v0.3/release-note.md](./v0.3/release-note.md) | 已生成 | Stage 5：v0.3 内部试用版发布说明 |
| [v0.3/release-plan.md](./v0.3/release-plan.md) | 已生成 | Stage 5：内部试用发布、升级、数据与回滚计划；含未签名安装包指纹 |

> PRD、design、tech 均已确认；Stage 4 自动化与项目所有者人工验收通过；Stage 5 `release-note.md`、`release-plan.md` 已完成。`release/Stardraft-0.3.0-setup.exe`（未签名）内部试用就绪；未对外公开发布。v0.4 已验收关闭，见上方 v0.4 文档。

### v0.2 — 不丢（人工验收通过，内部试用就绪）

| 文档 | 状态 | 说明 |
|------|------|------|
| [v0.2/prd.md](./v0.2/prd.md) | 已确认 | Stage 1：数据安全与迁移的产品需求；2026-12-19 Rimon 在对话中确认通过 |
| [v0.2/design.md](./v0.2/design.md) | 已评审通过 | Stage 2：历史快照、回收站、数据安全、导出、导入、作品包与启动保护的交互设计；2026-12-19 Rimon 确认通过 |
| [v0.2/tech.md](./v0.2/tech.md) | 已确认 | Stage 3：依赖选型、数据模型与迁移、回收站/快照/备份/导入导出实现方案、IPC 与测试计划；2026-12-19 Rimon 确认通过 |
| [v0.2/test-cases.md](./v0.2/test-cases.md) | 已生成并更新结果 | Stage 4：BDD 场景、TDD 矩阵与人工验收清单；状态含通过与部分通过，部分缺口见测试报告 §四 |
| [v0.2/test-report.md](./v0.2/test-report.md) | 自动化通过，人工验收通过 | Stage 4：Vitest 17 文件 114/114、行覆盖率 94.56%、E2E 18/18、构建、0.2.0 NSIS 打包与打包产物启动冒烟；2026-12-19 项目所有者确认人工验收通过 |
| [v0.2/release-note.md](./v0.2/release-note.md) | 已生成 | Stage 5：v0.2 内部试用版发布说明 |
| [v0.2/release-plan.md](./v0.2/release-plan.md) | 已生成 | Stage 5：v0.2 内部试用发布、数据备份与回滚计划 |

> PRD、design、tech 均已确认；Stage 4 自动化、打包与人工验收均通过；Stage 5 文档已完成。v0.2 作为**内部试用版**交付，未对外公开发布，无自动更新。

### v0.1 — 能写（人工验收通过，内部试用就绪）

| 文档 | 状态 | 说明 |
|------|------|------|
| [v0.1/prd.md](./v0.1/prd.md) | 已确认 | Stage 1：产品需求，已由 Rimon 于 2026-12-18 确认 |
| [v0.1/design.md](./v0.1/design.md) | 已评审通过 | Stage 2：交互与界面设计、设计令牌与状态规范；Rimon 于 2026-12-18 确认 |
| [v0.1/tech.md](./v0.1/tech.md) | 已评审通过 | Stage 3：技术方案（依赖锁定、数据模型、IPC 契约、测试与验证）；Rimon 于 2026-12-18 确认 |
| [v0.1/test-cases.md](./v0.1/test-cases.md) | 已生成 | Stage 4：BDD 场景 + TDD 测试桩矩阵 + 人工验收清单 |
| [v0.1/test-report.md](./v0.1/test-report.md) | 自动化通过，人工验收通过 | Stage 4：Vitest 72/72、E2E 10/10、行覆盖率 98.12%；2026-12-19 项目所有者确认人工验收通过 |
| [v0.1/release-note.md](./v0.1/release-note.md) | 已生成 | Stage 5：内部试用版发布说明 |
| [v0.1/release-plan.md](./v0.1/release-plan.md) | 已生成 | Stage 5：内部试用发布、数据备份与回滚计划 |

> `prd.md`、`design.md`、`tech.md` 均已通过评审；Stage 4 自动化门控通过；2026-12-19 项目所有者确认人工验收通过；Stage 5 文档已完成。v0.1 作为**内部试用版**交付，未对外公开发布，无自动更新。

---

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
│  ├─ INDEX.md                       # 文档入口
│  ├─ ARCHITECTURE.md                # 系统架构与术语表
│  ├─ DATABASE.md                    # 数据模型
│  ├─ RUNBOOKS.md                    # 开发/构建/测试/发布手册
│  ├─ misc/task-plan.md              # 版本清单与开发计划
│  ├─ misc/progress.md               # 当前进度
│  ├─ v0.1/prd.md                    # v0.1 产品需求（已确认）
│  ├─ v0.1/design.md                 # v0.1 交互与界面设计（已评审通过）
│  ├─ v0.1/tech.md                   # v0.1 技术方案（已评审通过）
│  ├─ v0.1/test-cases.md             # BDD 场景与 TDD 矩阵
│  ├─ v0.1/test-report.md            # 自动化测试证据与人工验收记录
│  ├─ v0.1/release-note.md           # 内部试用版发布说明
│  ├─ v0.1/release-plan.md           # 发布与回滚计划
│  ├─ v0.2/prd.md                    # v0.2 产品需求（已确认）
│  ├─ v0.2/design.md                 # v0.2 交互设计（已评审通过）
│  ├─ v0.2/tech.md                   # v0.2 技术方案（已确认）
│  ├─ v0.2/test-cases.md             # v0.2 用例、矩阵与人工验收清单
│  ├─ v0.2/test-report.md            # v0.2 自动化证据与人工验收记录
│  ├─ v0.2/release-note.md           # v0.2 内部试用版发布说明
│  ├─ v0.2/release-plan.md           # v0.2 发布与回滚计划
│  ├─ v0.3/prd.md                    # v0.3 产品需求（已确认）
│  ├─ v0.3/design.md                 # v0.3 交互与界面设计（已评审通过）
│  ├─ v0.3/tech.md                   # v0.3 技术方案（已评审通过）
│  ├─ v0.3/test-cases.md             # v0.3 测试用例与人工验收脚本
│  ├─ v0.3/test-report.md            # v0.3 自动化证据与人工验收记录
│  ├─ v0.3/release-note.md           # v0.3 内部试用版发布说明
│  ├─ v0.3/release-plan.md           # v0.3 发布与回滚计划
│  ├─ v0.4/prd.md                    # v0.4 产品需求（已确认）
│  ├─ v0.4/design.md                 # v0.4 交互与界面设计（已评审通过）
│  ├─ v0.4/tech.md                   # v0.4 技术方案（已确认）
│  ├─ v0.4/test-cases.md             # v0.4 测试用例
│  ├─ v0.4/test-report.md            # v0.4 自动化证据与人工验收记录
│  ├─ v0.4/release-note.md           # v0.4 内部试用版发布说明
│  ├─ v0.4/release-plan.md           # v0.4 发布与回滚计划
│  ├─ v0.5/prd.md                    # v0.5 产品需求（已确认）
│  ├─ v0.5/design.md                 # v0.5 交互与界面设计（已评审通过）
│  ├─ v0.5/tech.md                   # v0.5 技术方案（已确认）
│  ├─ v0.5/test-cases.md             # v0.5 测试用例
│  ├─ v0.5/test-report.md            # v0.5 自动化、性能与人工验收证据
│  ├─ v0.5/release-note.md           # v0.5 内部试用版发布说明
│  ├─ v0.5/release-plan.md           # v0.5 发布与回滚计划
│  ├─ v0.6/prd.md                    # v0.6 AI 辅助产品需求（已确认）
│  ├─ v0.6/design.md                 # v0.6 AI 辅助交互设计（已评审通过）
│  ├─ v0.6/tech.md                   # v0.6 AI 辅助技术方案（已确认）
│  ├─ v0.6/test-cases.md             # v0.6 测试用例
│  ├─ v0.6/test-report.md            # v0.6 自动化证据与人工验收记录
│  ├─ v0.6/release-note.md           # v0.6 发布说明
│  ├─ v0.6/release-plan.md           # v0.6 发布与回滚计划
│  ├─ v1.0/prd.md                    # v1.0 发布产品需求（已确认）
│  ├─ v1.0/design.md                 # v1.0 发布交互设计（已评审通过）
│  ├─ v1.0/tech.md                   # v1.0 发布技术方案（已确认）
│  ├─ v1.0/test-cases.md             # v1.0 测试用例
│  ├─ v1.0/test-report.md            # v1.0 自动化证据与人工验收记录
│  ├─ v1.0/release-note.md           # v1.0 发布说明
│  ├─ v1.0/release-plan.md           # v1.0 发布与回滚计划
│  ├─ v1.0/assets/                   # v1.0 赞助收款码原图
│  └─ specs/                         # TECH_STACK / DESIGN / CONTRIBUTING / DOC_STANDARDS / TEST_STANDARDS
├─ src/                              # main / preload / renderer / core / shared
├─ tests/                            # unit(含 renderer 组件) / integration / e2e
├─ release/                          # 本地打包产物（不提交）：NSIS 安装包与 win-unpacked
└─ package.json                      # 依赖与脚本（版本 1.1.0，已人工验收内部试用就绪）
```

> **当前阶段：** v1.2「章节共创」Stage 4 实现/自动化自检中；[PRD](./v1.2/prd.md)、[design](./v1.2/design.md)、[tech](./v1.2/tech.md) 已确认，[test-report](./v1.2/test-report.md) 记录已通过的门控与未达标/待办项；**未人工验收、未发布**。最新已验收版本仍为 **v1.1 / 1.1.0**（已人工验收通过、内部试用就绪；未签名 `release/Stardraft-1.1.0-setup.exe`；未对外公开发布，应用内更新默认禁用）。v0.1–v0.6、v1.0 与 v1.1 均已完成关闭；v0.7 同步已移入 v1.x 及以后候选池。详见 [v1.2 test-report](./v1.2/test-report.md)、[current progress](./misc/progress.md)。
