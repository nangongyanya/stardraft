# 文档索引

> 星尘手稿（Stardraft）· 技术文档体系

**版本：** v1.2 / v1.3 / v1.4 / v1.5 / v1.6 均已人工验收并打包（内部试用，未对外发布）· 最新安装包 **1.6.0** · v0.1–v1.1 已关闭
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

v0.1–v0.6、v1.0 与 v1.1 均已完成实现、自动化验证、人工验收与发布文档，可作为内部试用版交付（未对外发布）。**v1.2–v1.6 均已人工验收并打包**：最新安装包为 `release/Stardraft-1.6.0-setup.exe`（v1.2.1 / v1.4.0 / v1.5.0 另有独立包，v1.3 无独立包、能力并入 1.4.0/1.5.0），安装包与 SHA-256 见各版 `release-plan.md`。**v2.0（2.0.1）已于 2026-12-27 人工验收通过**，其安装包 `release/Stardraft-2.0.1-setup.exe` 是当前最新内部试用版（未对外发布、应用内更新默认禁用）。v0.7 同步在候选池；「多标签页 + 设定侧栏」方案 2026-12-27 讨论后搁置。每个版本在 `docs/{version}/` 下维护交付产物，类型和门控规则见 [task-plan](./misc/task-plan.md) §五。

### v2.0 — AI 对话式操作（星尘助手）（Stage 4 部分实现，已打包 2.0.1 内部试用、**2026-12-27 人工验收通过**）

| 文档 | 状态 | 说明 |
|---|---|---|
| [v2.0/prd.md](./v2.0/prd.md) | ✅ 已通过（2026-12-26） | Stage 1：右侧常驻助手侧栏，一句人话拆成可执行计划（严格 JSON 计划 + 本地 Zod 校验 + 工具白名单分级 L0/L1/L2），确认后逐步执行并给回执；首批四类任务（建作品+大纲+卷章、批量写章、单章重写、诊断补齐）；正文一律先进候选稿、采用才落稿，任务前自动快照、可整体回滚；缺参走问询卡不猜；AI 字数计入今日字数但**速率排除**（`writing_sessions.ai_chars`）；会话/任务/步骤入库可回溯；迁移 0014 四张表 + 一列；零新依赖、渲染进程仍不联网。P-1…P-8 全部定案（所有者 2026-12-26 回「按推荐执行」+「PRD 通过」），含 US-01…US-10、FR-01…FR-12 |
| [v2.0/design.md](./v2.0/design.md) | ✅ 已通过（2026-12-26） | Stage 2：右侧第三列 `AssistantPane`（360–480 可拖、可收成竖标签、宽度只记本机、≤1100px 改覆盖抽屉、专注模式不渲染）；**计划卡三态同体**（待确认 → 执行中 → 完成/失败，不换容器）；问询卡逐张问、答完折「已答」；参数白名单四字段可改；L2 走 `ConfirmDialog` 模态；候选稿卡四动作与采用冲突两条路；诊断卡「去补」跳转；历史会话只读回看；未配置/无作品/加载空态；按钮六变体落位、新增类与令牌、状态矩阵 20 行、US-01…US-10 验收映射；D-1…D-9 落定（D-1 右侧三列、D-9 与 v0.6 对话框分工） |
| [v2.0/tech.md](./v2.0/tech.md) | ✅ 已通过（2026-12-26） | Stage 3：迁移 **0014** 四表（`agent_sessions` / `agent_messages` / `agent_runs` / `agent_steps`）+ `writing_sessions.ai_chars` + `creation_candidates.agent_run_id`（不重建候选稿表）；`core/agent-protocol.ts` 严格 JSON 计划（`.strict()` 拒 risk 字段、12 步上限）+ `core/agent-tools.ts` 15 个工具静态注册表（level 派生风险）+ `core/agent-compensate.ts` 补偿序列；执行器**一步一事务**、失败停步、并发锁、`recoverInterrupted`；回滚用**逐条补偿 + 章节快照兜底**（与 design「整库快照」的偏差已申报）；`streamAiChat` 扩展 `messages`；`agent:invoke` 单通道 18 op + `agent:event` 6 类事件（delta 200ms 合并）；字数 `(net−ai)/有效时长`；七步实施顺序、单测/集成/E2E 清单、风险表；T-1…T-8 定案。实现期补充 §5.3 指代解析 `$step:N`、§11.1 实施记录（作用域切换 / 17 条工具 / 结案刷新分流 / 书库与悬浮球入口 / 邀请码 / `Ctrl+J`），并将 `ai_chars` 上限修正为 `max(net_chars, 0)`（迁移 0015） |
| [v2.0/test-report.md](./v2.0/test-report.md) | ✅ 自动化门禁全绿（2.0.1，2026-12-26）· 人工验收通过（2026-12-27） | typecheck / lint / test（563 通过、11 skipped）/ coverage（行 85.35%）/ build / 打包通过；**E2E 未执行**；记录本轮修掉的两个回归（`ai_chars` CHECK、关系 A/B 断言 flaky）与未实现项（候选稿卡 / 诊断卡 / AI 字数标注）；§九 记人工验收结论 |
| [v2.0/release-plan.md](./v2.0/release-plan.md) | ✅ 已打包 2.0.1（2026-12-26，内部试用）· 人工验收通过（2026-12-27） | `release/Stardraft-2.0.1-setup.exe`（140,594,856 字节）+ SHA-256；`2.0.0` 因 0014 的 `ai_chars` CHECK 让真实库迁移失败而作废（§五 事故记录）；迁移 0014/0015；未签名、无自动更新、无 E2E |

### v1.6 — 个性书房与写作节律（已人工验收通过 2026-12-24；已打包 1.6.0）

| 文档 | 状态 | 说明 |
|---|---|---|
| [v1.6/prd.md](./v1.6/prd.md) | ✅ 已通过（2026-12-24，P-1…P-10 全部定案） | Stage 1：自定义主题（六令牌，实时预览、命名保存、JSON 导入导出、内置纸感只读）、字体（**三条路：本机字体可搜索下拉 + 手输兜底 + 导入 ttf/otf/ttc**，正文/界面分开、失败回退）、每日提醒（仅应用运行时）、番茄钟（到点不抢焦点、最小化继续计时）、前台写作时长（输入心跳 + 60 秒空闲截止，与番茄钟分开计，**并入创作中心·写作统计**）、**写作区悬浮条**（本次时长 / 本次平均码字速率 / 番茄钟）、**首次启动自动执行的互动式基础引导**（锚点气泡六步、示例内容「帮我填好」、收尾可一键删「引导示例」作品、设置「帮助与更新 → 欢迎引导」可重放）与**高级指南**（AI 写作辅助 / 故事圣经 / 章节共创，不自动弹）；含 P-1…P-10 口径（全部定案）与 US-01…US-14（2026-12-25 补 **US-14 / FR-11 设定速查反向关联**：在正文旁的速查面板勾选把哪些设定 / 时间线事件挂到本章，勾选即存、行内 `×` 即摘）；估算 12–16 人日 |
| [v1.6/design.md](./v1.6/design.md) | ✅ 已通过（2026-12-24，D-1…D-4 由所有者授权裁定；验收反馈三轮 + 悬浮条改浮层已回写） | Stage 2：设置页「外观（主题 + 字体）/ 写作节律（提醒 + 番茄钟 + 悬浮条开关）」两处、主题列表 + 就地编辑器（含对比度校验）、`FontPicker` 组合框（浮层 320–480px 放得下全名）+ 已导入字体区、**创作中心·写作统计升级**（「净增字数 / 写作时长」分段、双指标月历、按作品排行、导出与清空）、**`WritingHud` 悬浮条**（三段、**章节工具栏下方浮层、可拖动可收起、位置只记本机**、专注模式不渲染、与底部状态栏分工）、`TourOverlay` 遮罩气泡引擎（基础六步 + 高级三步共用，逐字文案表）、§2.1 设定速查反向关联（三档页签 + 勾选即存 + 行内 `×` 即摘，2026-12-25 验收后增量）、状态矩阵与验收映射；含 D-1…D-4 定案与裁定理由；D-5 速率会话口径由所有者定案 |
| [v1.6/tech.md](./v1.6/tech.md) | ✅ 已通过（2026-12-24 起草同日确认） | Stage 3：迁移 **0011 `writing_sessions`**（不建聚合表）+ 六类 `settings` KV；核心纯函数（会话/速率、段封存与汇总、主题校验与派生、番茄钟状态机、提醒时间、字体过滤、引导步骤）；主进程 `services/rhythm.ts` 为计时唯一真相（1s tick、10s 落盘、`powerMonitor` 暂停）；`saveDraft` 同事务记净增；字体走 `queryLocalFonts` + **只放行 `local-fonts` 一个权限** + `stardraft-font://` 协议（CSP 仅加 `font-src`）；15 个新 invoke 通道 + `rhythm:tick` 事件；零新依赖；七步实施顺序与测试计划（含 v16.spec.ts 九例） |
| [v1.6/test-report.md](./v1.6/test-report.md) | ✅ 自动化门禁全绿 + **人工验收通过（2026-12-24）** | Stage 4：Vitest **456 passed / 11 skipped**、行覆盖 **86.38%**、typecheck / lint / build 绿、E2E **69/69**（v1.6 新增九例）；含实现期暴露并修掉的六个真实缺陷、验收反馈三轮修正（§四 第 7–11 条）、与 design 的偏差与已知限制 |
| [v1.6/release-plan.md](./v1.6/release-plan.md) | ✅ 已打包（2026-12-24） | 安装包 `release/Stardraft-1.6.0-setup.exe`，140,500,576 字节，SHA-256 `A54F6A6F…822118`，未签名；asar 内版本 1.6.0、11,218 条目、迁移 0000–0011 齐全；运行时冒烟受本机单实例锁 / Electron 运行时环境阻断未取得证据，留实机复核；含 0011 迁移的升级与回滚说明 |

> v1.6 已由所有者指示立项（2026-12-24），PRD（P-1…P-10）、design（D-1…D-4）、tech 同日全部通过，Stage 4 实现与自动化门禁已完成（见 [test-report](./v1.6/test-report.md)）；**已人工验收通过（2026-12-24 所有者实机），代码 `8e49a5f` 已双推，同日打包为 1.6.0（见 [release-plan](./v1.6/release-plan.md)）**。

### v1.5 — 设定图谱（已人工验收 2026-12-24；已打包 1.5.0）

| 文档 | 状态 | 说明 |
|---|---|---|
| [v1.5/prd.md](./v1.5/prd.md) | ✅ 已确认（2026-12-24） | Stage 1：**关系图谱谱**（只画人物节点——既有关系的两端服务端强校验为人物；边无箭头、关系名即标签；缩放平移、稳定布局、搜索定位、选中高亮邻居、详情面板跳转设定编辑；按关系名/孤立人物/聚焦 1–2 跳过滤）与**大纲思维导图**（作品大纲与章节大纲页内「文本 / 导图」切换，按「缩进 + 列表符」解析层级、备注行原样保留，导图编辑整份回写大纲文本并走既有保存链路，`updatedAt` 冲突拒绝覆盖）。零迁移、图谱只读、大纲仍是唯一事实源；导出图片与关系类型枚举首版不做。粗估 7–11 人日；所有者 2026-12-24 回「同意」，七条口径（2.2 选 A 只画人物）与取舍表整体确认 |
| [v1.5/design.md](./v1.5/design.md) | ✅ 已确认（2026-12-24） | Stage 2：图谱落在「设定」第 4 分区「关系图谱」（工具条 + SVG 画布 + 320px 详情面板 + 统计条），节点/边视觉与「一条线多标签」叠放规则、聚焦与筛选的统计口径、空态/错误/性能护栏；大纲面板头部加「文本 / 导图」两段式，导图树行规格、六类结构编辑与快捷键、未识别行提示条、冲突与失败条；含按钮六变体落位、逐字文案表、状态矩阵、验收映射。D-1 已裁定选 A：导图沿用文本的自动保存（PRD 2.6 措辞已同步改写）；所有者 2026-12-24 回「design 通过」 |
| [v1.5/tech.md](./v1.5/tech.md) | ✅ 已确认（2026-12-24） | Stage 3：**零迁移 + 零新 IPC**；三支纯函数 `core/outline-map.ts`（解析/格式化，列表符白名单、缩进归一、围栏、备注归属、幂等往返）、`core/setting-graph.ts`（同对多关系聚合、关系名筛选、孤立、聚焦 1–2 跳、100 人裁剪、统计）、`core/graph-layout.ts`（手写 300 轮确定性力导向，固定种子）；大纲保存加可选 `expectedText` 由服务层校验并抛 `CONFLICT`（实现期由 `expectedUpdatedAt` 改为文本基线）；导图以「编辑即生成新文本」保证单一事实源、复用既有自动保存；T-1..T-8 全部裁定（SVG 直出、不引布局依赖、Pointer 拖拽、冲突在服务层）；含性能预算、测试计划、六步实施顺序与风险 |
| [v1.5/test-report.md](./v1.5/test-report.md) | ✅ 人工验收通过（2026-12-24） | Stage 4 证据：typecheck / lint / build / Vitest 392 通过 11 跳过 / 行覆盖 86.64% / E2E 60-60 / db:generate 无变更；含实现期两处修正（冲突校验改 expectedText、tech §5.1 备注归属保序口径）与 9 条实现期踩坑记录 |
| [v1.5/release-plan.md](./v1.5/release-plan.md) | ✅ 已打包（2026-12-24） | 安装包 `release/Stardraft-1.5.0-setup.exe`，140,469,430 字节，SHA-256 `C995F986…8F6D93`，未签名；asar 内版本 1.5.0、11,216 条目齐全；运行时冒烟受本机环境（E 盘 + Electron 写库静默失效、本机已有安装版占用单实例锁）阻断，未取得通过证据，已在文档里写明复现与建议 |

### v1.4 — 结构整理（已人工验收 2026-12-24；已打包 1.4.0）

| 文档 | 状态 | 说明 |
|---|---|---|
| [v1.4/prd.md](./v1.4/prd.md) | ✅ 已确认（2026-12-24） | Stage 1 四件事：①**长文按规则拆成多章 + 预览校正**（标题识别/分隔符两类，试跑 → 合并/拆分/重命名/删空段 → 单事务提交；前言等未纳入内容显式列出；零命中安全回退）；②**单章跨卷移动**（移到某卷末尾 / 某章之前，正文·草稿状态·章节大纲·快照·场景关联随章保留）；③**多选与批量移动**（复选 / Ctrl / Shift，单事务、失败全不动）；④**按章导出**：默认仍是「选卷章 → 一个文件」，新增「每章一个文件」写到文件夹（序号补零 + 标题 + 卷子目录可选，重名加序号、绝不覆盖，生成阶段失败不落盘）。只按标题/分隔符两类拆分（不做字数或行数自动均分）、卷末/某章之前两种落点、标题默认取文件标题并只在重名/已改名时给选项、EPUB 保留在分文件导出内，均已由所有者定调。粗估 6–9 人日 |
| [v1.4/design.md](./v1.4/design.md) | ✅ 已确认（2026-12-24） | Stage 2：导入三段向导（规则 → 预览校正 → 确认写入，预览表 8 列、忽略内容同窗展开、零命中两出口）、目录「选择」态与选择操作条（Ctrl/Shift/空格）、共用 `ChapterMoveDialog`（落点仅卷末/某章之前）、导出新增「每章一个文件」分组（编号位数/含标题/卷子目录/重名策略 + 命名示例）；含按钮六变体落位、逐字文案表与状态矩阵；导出结果态「完成」定为由 primary 改 secondary（对齐 DESIGN.md 规则 4，随 v1.4 实施）。 |
| [v1.4/tech.md](./v1.4/tech.md) | ✅ 已确认（2026-12-24） | Stage 3：**零迁移**（`chapters.volumeId/sortOrder` 已够用）；拆章做 `core/import-split.ts` 纯函数 + 主进程内存批次（预览只回传标题/首尾 30 字/字数/标记，正文不过 IPC）；移动只改两卷 `sortOrder` 与 `volumeId`、单事务；分文件导出「预检 → 逐章生成落盘 + `export:progress` 事件」，命名规则抽 `core/export-file-names.ts`；含性能预算、测试计划与实施顺序。**T-1/T-2/T-3 已裁定**：移动不做快照（单事务）、导入默认不勾规则 + 大文件静默预检建议条、仅支持 UTF-8 |
| [v1.4/test-report.md](./v1.4/test-report.md) | ✅ 自动门禁通过、2026-12-24 人工验收通过（未打包） | Stage 4 实测：typecheck / lint / build 通过、Vitest **341 passed / 11 skipped**、行覆盖 **86.08%**、E2E **55/55**、零迁移；记录三处偏差（导入规则不持久化、无规则时第一段直达导入、拆分面板用段落序号）、六条实现期踩坑与已知限制 |
| [v1.4/release-plan.md](./v1.4/release-plan.md) | ✅ 已打包（2026-12-24） | 安装包 `release/Stardraft-1.4.0-setup.exe`，140,469,347 字节，SHA-256 `90E74E5F…58194049`，未签名；asar 内版本 1.4.0 |

### v1.3 — AI 文本落地（人工验收通过 2026-12-23；无独立包，能力并入 1.4.0 / 1.5.0）

| 文档 | 状态 | 说明 |
|---|---|---|
| [v1.3/prd.md](./v1.3/prd.md) | ✅ 已确认（2026-12-23） | Stage 1：Markdown **原样保留**在 AI 网页输出会落地的纯文本字段里（作品大纲/章节大纲、设定库、故事圣经、素材、共创场景卡），只提供**只读预览**——宽字段就地分屏、窄字段弹窗，渲染观感对齐 VS Code；**不做任何 Markdown→纯文本转换**；另含跨字段与**章节正文**批量替换（试运行 → 命中清单 → 每 40 章单批事务 + 进度 + 中断 + 撤销本批次，正文替换固定段落粒度/字数口径/当前章重载等四条底线）；零迁移；`marked` 仅用于预览渲染；粗估 4–6 人日。所有者在 2026-12-23 先后取消「正文 Markdown 源码 + 分屏」与「粘贴结构化转换」两条路线 |

> v1.3 三道 gate 已过（PRD/design/tech 均 2026-12-23）；Stage 4 实现完成，typecheck/lint/build、全量 Vitest 307 passed / 11 skipped、coverage 86.94% lines、`db:generate` 无迁移、全量 E2E 49/49 均通过（见 [v1.3/test-report.md](./v1.3/test-report.md)）；**所有者人工验收通过（2026-12-23）；未打包、未发布**。

| 文档 | 状态 | 说明 |
|---|---|---|
| [v1.3/design.md](./v1.3/design.md) | ✅ 已确认（2026-12-23） | Stage 2：宽字段「预览/收起预览」分屏（作品大纲、章节大纲、素材正文）、窄字段「预览」弹窗（设定库四字段、故事圣经三字段、场景卡四字段）、批量替换四段式（范围→试运行→分批执行→结果/撤销本批次）、`.md-preview` 排版规格、全部逐字中文文案 |
| [v1.3/tech.md](./v1.3/tech.md) | ✅ 已确认（2026-12-23） | Stage 3：`marked@18.4.1` 只做 `lexer()` + token→React（不生成 HTML）；零迁移（复用 `manual` 快照 + 批次侧车文件）；渲染层驱动分批（每批 40 章、单批事务、无长任务）；`app:copyText` 与批量替换 IPC；性能预算、测试清单与实施顺序 |
| [v1.3/test-report.md](./v1.3/test-report.md) | ✅ 人工验收通过（2026-12-23） | Stage 4 证据：typecheck/lint/build、Vitest 307 passed / 11 skipped、coverage 86.94% lines、`db:generate` 无迁移、全量 E2E 49/49；含「转向原因」与删除清单；所有者实机验收通过 |
| [v1.3/release-plan.md](./v1.3/release-plan.md) | ✅ 无独立包（2026-12-24 记录） | 实现期 `package.json` 仍为 1.2.1、未单独升 1.3.0，故无 `Stardraft-1.3.0-setup.exe`；能力由 1.4.0 / 1.5.0 安装包承载，零迁移、回滚到 1.2.1 仍兼容 |

### v1.2 — 章节共创（**2026-12-23 所有者指示关闭为已验收**；已打包 1.2.1）

| 文档 | 状态 | 说明 |
|---|---|---|
| [v1.2/prd.md](./v1.2/prd.md) | 已确认（2026-12-21，项目所有者「v1.2 PRD 通过」） | Stage 1：受约束的引导式章节共创——卷/弧线规划、章节蓝图与场景计划、作者锁定、确定性上下文编译、分场景候选稿、Voice Guard/去 AI 腔审校、定向修订、作者定稿、记忆入账提案、下一章承接；8 个用户故事、AI 只提议/候选与正史隔离/作者确认；Stage 1 关闭，设计/技术确认前不编码 |
| [v1.2/design.md](./v1.2/design.md) | 已评审通过（2026-12-21，项目所有者「v1.2 design 通过」） | Stage 2：工作台新增「章节共创」全宽居中视图，五个步骤页签（规划/上下文/候选稿/审校/定稿与承接）；蓝图与场景表单、来源分组与预算/超限/过期、场景候选与版本、审校线索与选区定向修订、定稿 diff/快照回退、记忆提案与冲突、下一章承接、运行确认/取消/失败/费用、dirty 守卫、状态文案与可访问性/响应式；等待 tech 确认后编码 |
| [v1.2/tech.md](./v1.2/tech.md) | 已确认（2026-12-21，项目所有者「v1.2 tech 通过」） | Stage 3：新 `creation_*` 表与 0008 迁移、确定性上下文编译器、`CreationRuntime`、逐 Skill 严格输出校验、候选/定稿事务、记忆提案、承接包、作品包 v5、IPC/preload、测试/性能/CC-EVAL 口径；授权进入 Stage 4 |
| [v1.2/test-cases.md](./v1.2/test-cases.md) | ✅ 已执行（2026-12-23 随 v1.2 关闭） | Stage 4 测试用例：core、迁移/隔离、规划/上下文/候选/定稿/记忆/承接、runtime、UI E2E、性能、CC-EVAL 与人工验收清单 |
| [v1.2/test-report.md](./v1.2/test-report.md) | ✅ 已人工验收（2026-12-23 所有者指示关闭） | 已执行 typecheck/lint/build、Vitest **269 passed/11 skipped**、E2E **44/44** 等 Stage 4 证据；随后 v1.2.1 增量到 Vitest 285、覆盖行 87.31%、E2E 49/49；首轮 CC-EVAL review 失败未重跑、部分错误/键盘边界未补，列为已知限制；见报告 §一/§四 |
| [v1.2/cc-eval.md](./v1.2/cc-eval.md) | 已执行首轮（有限/有失败，**非质量验收**） | DeepSeek `deepseek-chat` 单模型/单合成夹具：chapter-planner completed（3 条 pending 规划建议，含超出作者锁定的扩写）；scene-drafter completed（2 场景候选 700/685 字符，超过预计 550/场景）；组装章节候选 1,387 字符；review **failed**（processed 1/2，模型引句无法逐字定位，零 finding）；后续真实模型 targeted-reviser/定稿/记忆/承接未执行；usage/费用未读取 |
| [v1.2/ai-reasoning.md](./v1.2/ai-reasoning.md) | 研究记录（2026-12-22） | 内置服务商/模型推理开关兼容表：各服务商关闭参数、仅思考模型限制、应用映射与参数来源；按服务商+模型识别，不再只对 DeepSeek 生效 |
| [v1.2/release-plan.md](./v1.2/release-plan.md) | ✅ 已打包（2026-12-24 补记） | 安装包 `release/Stardraft-1.2.1-setup.exe`，140,361,014 字节，SHA-256 `464B7607…0D260716`，未签名；含 0008–0010 迁移，forward-only，回滚须用 `pre_migration` 备份 |
| v1.2.1 增量（同一组文档内的「附」小节） | 已实现、自动门禁通过（随 v1.2 一并视为已验收；已打包 1.2.1） | 2026-12-23：整章一次直出（默认）、提示词预览+复制、粘贴外部正文成候选、记忆分层 Top-N 与上下文收紧、服务商随用随切+成功写回、请求数与 token 用量可见、审校引句逐条丢弃、坏 JSON 修复一次；新增迁移 `0010_v121_chapter_drafter.sql`（配套的一次性校验脚本已于 2026-12-23 按要求删除）；同轮修复启动期 `SQLITE_CANTOPEN`；typecheck/lint/build 通过、Vitest **285 passed/11 skipped**、行覆盖 **87.31%**；E2E 44 passed / 2 failed，两项既有失败已在 v1.3 轮修复为 49/49 |

> v1.2 PRD、design、tech 已于 2026-12-21 确认；Stage 4 实现与自动化门禁通过，**2026-12-23 所有者指示关闭为已验收**（未打包、未发布）。首轮真实模型 CC-EVAL review 引句校验失败未重跑、部分错误/键盘边界未补，作为已知限制记入 [progress](./misc/progress.md)「v1.2 关闭说明」。
>
> 2026-12-22 所有者指示的 Stage 4 调整已实现：AI 助手收窄为六类局部写作辅助（续写/扩写/缩写/润色/起名/快捷章节大纲），新的整章正文入口下线并引导到章节共创；旧 `chapter_body` 历史/模板/回退数据保留兼容。详见 v1.2 design §2.12、tech 变更记录与 progress 顶部说明。

> 目标：长文导入能按规则拆章并人工校正；章节可多选、跨卷批量移动。
> 范围草案（[task-plan §九](./misc/task-plan.md)）：导入拆分规则 + 预览（仅标题识别与分隔符两类，可自定义正则试跑，合并/拆分/重命名后提交，零命中安全回退）、章节跨卷移动（保留正文/状态/大纲/快照与设定关联）、复选/Ctrl/Shift 批量选择与批量移动（事务化、失败不改动、有确认与恢复依据）、按章分文件导出。
> 状态：**未立项**。写入代码前需先完成 Stage 1 PRD 并经所有者确认，再进 design / tech。
>
> 排序说明：v1.4 与 v1.5（设定图谱）、v1.6（个性书房与写作节律）相互独立，按所有者优先级推进；同一时间只开发一个版本。

### 已关闭版本（v0.1–v1.1；v1.2 见上节）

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
└─ package.json                      # 依赖与脚本（当前版本 1.6.0）
```

> **当前阶段：** v0.1–v1.6 全部已人工验收并打包（内部试用、未对外发布），最新安装包 `release/Stardraft-1.6.0-setup.exe`；无在建版本，下一个版本待所有者指示立项。状态只以 [progress](./misc/progress.md) 为准。
