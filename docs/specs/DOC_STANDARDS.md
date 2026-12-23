# 文档规范

> 星尘手稿（Stardraft）· 文档写作与维护准则

**性质：** 长期有效文档，随实现与工具链同步；版本状态与门禁见 [progress](../misc/progress.md)。

---

## 一、文档类型

| 类型 | 路径 | 语言 | 说明 |
|------|------|------|------|
| 知识库入口 | `AGENTS.md` | 英文 | AI Agent 上下文注入与工程护栏；当前只有根目录一层 |
| 系统文档 | `docs/*.md` | 中文 | 架构、数据模型、运行手册等长期文档 |
| 规范文档 | `docs/specs/*.md` | 中文 | 技术选型、视觉规范、贡献/文档/测试标准 |
| 版本文档 | `docs/archive/v0.1/*.md` | 中文 | 当前版本的 PRD、设计、技术方案与测试/发布产物 |
| 规划与进度 | `docs/misc/task-plan.md`、`progress.md` | 中文 | 版本范围、门控、成本规则与当前状态 |
| 导航 | `docs/INDEX.md` | 中文 | 全部文档的唯一索引入口 |
| 模块自述 | `*/README.md` | 中文 | 可选；当前 v0.1 未设模块 README |

**当前已实例化的文档：** [AGENTS](../../AGENTS.md)、[ARCHITECTURE](../ARCHITECTURE.md)、[DATABASE](../DATABASE.md)、[RUNBOOKS](../RUNBOOKS.md)、[TECH_STACK](./TECH_STACK.md)、[DESIGN](./DESIGN.md)、[CONTRIBUTING](./CONTRIBUTING.md)、[DOC_STANDARDS](./DOC_STANDARDS.md)、[TEST_STANDARDS](./TEST_STANDARDS.md)、[INDEX](../INDEX.md)、[task-plan](../misc/task-plan.md)、[progress](../misc/progress.md)、以及 `docs/archive/v0.1/` 下的版本产物。原 `.template.md` 文件均已实例化并移除。

---

## 二、版本文档规则

当前版本为 **v0.2「不丢」**，目录 `docs/archive/v0.2/`；v0.1 已验收并作为历史版本保留在 `docs/archive/v0.1/`。流程与成本规则见 [task-plan](../misc/task-plan.md) §五/§六。

### 版本文档类型

| 文件 | 阶段 | 说明 | 签入要求 |
|------|------|------|----------|
| `prd.md` | Stage 1 — 产品需求 | 用户故事、验收标准、范围边界、产品取舍 | **必须** — 人工确认并记录 `✅ 已确认 — YYYY-MM-DD 姓名` 后方可进入后续阶段 |
| `design.md` | Stage 2 — 产品设计 | 页面结构、状态、交互、视觉令牌与文案 | 人工评审通过（无需正式签字）；无新 UI 时可跳过 |
| `tech.md` | Stage 3 — 技术方案 | 依赖锁定、数据模型、IPC 契约、流程、测试与风险 | **必须** — 完成评审后方可编码 |
| `test-cases.md` | Stage 4 — 实施 | BDD（Given/When/Then）+ TDD 测试桩合并文件 | 在编码前由执行者生成 |
| `test-report.md` | Stage 4 — 实施 | 实际测试结果、覆盖率、未覆盖风险 | **必须** — 核心/持久化/IPC 行覆盖率 ≥ 80% 方可验收 |
| `release-note.md` | Stage 5 — 发布 | 面向用户的白话功能/修复说明 | 人工 review 后发布 |
| `release-plan.md` | Stage 5 — 发布 | 部署步骤、回滚方案、风险核查表 | 人工 review 后发布 |
| `tech-patch-{desc}.md` | 修复/补丁 | 复杂 bug 或重要实现调整的补丁说明 | 可选；不重写原 tech.md 的历史 |

### v0.1 关闭状态（2026-12-19）

| 产物 | 状态 |
|---|---|
| `prd.md` | 已确认（Rimon 签署） |
| `design.md` | 已评审通过（Rimon） |
| `tech.md` | 已评审通过（Rimon）；含 Stage 0 实测修正记录 |
| `test-cases.md` | 已生成（Stage 4） |
| `test-report.md` | 自动化门控通过；2026-12-19 项目所有者确认人工验收通过 |
| `release-note.md` / `release-plan.md` | 已生成（Stage 5）；内部试用就绪，未对外公开发布 |

### v0.2 当前门控状态（2026-12-19）

| 产物 | 状态 |
|---|---|
| `prd.md` | 已确认（2026-12-19，Rimon） |
| `design.md` | 已评审通过（2026-12-19，Rimon） |
| `tech.md` | Stage 3 初稿已提交，待项目所有者评审 |
| `test-cases.md` / `test-report.md` | 未开始 |
| `release-note.md` / `release-plan.md` | 未开始 |

- 批准以文件内的确认记录和 `docs/misc/progress.md` 为准；聊天中的批准必须在文档中留痕，不能只存在对话里。
- Stage 0 的实测修正（pnpm 链接器、better-sqlite3 Node-API 预编译、Vitest 直接在 Node 24 运行）已写入 tech.md/TECH_STACK/AGENTS；修正不得改变 PRD 的用户可见范围。

### 补丁版本例外

Bug 修复或小任务（补丁版本）可跳过 Stage 2（设计）和 Stage 5（发布文档）；其余阶段门控仍然适用。补丁同样必须写测试并更新 test-report。

### 版本目录示例

```text
docs/
├── v0.1/
│   ├── prd.md            # Stage 1 — 已确认
│   ├── design.md         # Stage 2 — 已评审通过
│   ├── tech.md           # Stage 3 — 已评审通过
│   ├── test-cases.md     # Stage 4 — 已生成
│   ├── test-report.md    # Stage 4 — 已通过，含人工验收记录
│   ├── release-note.md   # Stage 5 — 已生成
│   └── release-plan.md   # Stage 5 — 已生成
├── v0.2/
│   └── prd.md            # Stage 1 — 待确认
└── ...
```

---

## 三、文件命名

- `docs/` 下顶层文档：**全大写**，如 `ARCHITECTURE.md`、`DATABASE.md`、`RUNBOOKS.md`、`INDEX.md`。
- `docs/specs/` 下规范文档：**全大写**，如 `TECH_STACK.md`、`DESIGN.md`、`CONTRIBUTING.md`。
- `docs/{version}/` 下版本文档：**全小写 + 连字符**，如 `prd.md`、`test-cases.md`、`tech-patch-focus-mode.md`。
- `docs/misc/` 下规划文档：**全小写 + 连字符**，如 `task-plan.md`、`progress.md`。
- `docs/` 下的模板文件 `.template.md` 在实例化后必须移除；不得让模板与实例并存造成权威歧义。
- `AGENTS.md` 固定在仓库根目录；禁止使用中文文件名、禁止空格，使用 `-` 或 `_` 连接多词。

---

## 四、文档结构规范

### 必含元素

每份长期/规范文档顶部包含：

```markdown
# 文档标题

> 星尘手稿（Stardraft）· 文档副标题

**性质：** 长期有效文档，随实现与工具链同步；版本状态与门禁见 [progress](../misc/progress.md)。
```

- 长期/规范文档（`ARCHITECTURE`、`DATABASE`、`RUNBOOKS`、`specs/*`）**不写版本号**：状态只写一处，见 `docs/misc/progress.md`。
- 版本目录内的文档（`docs/vX.Y/prd|design|tech|test-report`）写 `**版本：**` 与 `**状态：**`，状态必须与当前事实一致（已确认 / 已人工验收 / 未验收），不得保留「（计划）」「可起草下一步」之类的过时推进语。

### 章节编号

- 中文序号（一、二、三……）作为顶级章节；阿拉伯数字（1.1、1.2）作为二级节。
- 模板型规范（如 TECH_STACK、ARCHITECTURE）可保留其既定编号，但不得混用无关编号体系。

### 代码块与命令

- 所有代码块必须带语言标识符：`powershell`、`typescript`、`text`、`sql`、`markdown` 等。
- 命令必须可直接从仓库根目录运行（不加 `$` 前缀，不含解释性占位文字）；Windows 环境优先用 `powershell`。
- 占位符用 `<描述>` 格式，并在同一段说明含义。
- 时间使用绝对日期 `YYYY-MM-DD`。

### 表格与链接

- 优选用表格呈现对比信息、状态、验收项。
- 文档之间用相对路径链接；新增、移动或删除文档时同步更新 `docs/INDEX.md` 并检查链接有效。
- 状态必须具体：`已确认` / `已评审通过` / `待生成` / `待评审` / `未开始`；未发生的评审不得写成通过。

---

## 五、AGENTS.md 规范

- 语言：**英文**；`docs/` 下的中文文档为权威业务说明，`AGENTS.md` 是 Agent 的阅读顺序、护栏与验证契约。
- 结构：Start Here → 权威文档 → 当前门控 → 变更路由 → 工程护栏 → 验证期望 → 文档漂移 → 成本纪律 → 汇报要求。
- 必须包含硬禁止项（如渲染层 Node 访问、类型压制、未来版本预建、未授权依赖）。
- 层级：当前仅有根 `AGENTS.md`；不设子模块 AGENTS.md。若未来新增模块级 AGENTS.md，必须登记到本文。
- 更新触发：架构/门控/命令/依赖边界/阶段状态变化时与相关文档同步更新。
- `AGENTS.md` 不得出现中文；产品中文名在英文文档中按需音译/保留品牌写法，避免整段中文。

---

## 六、文档维护

### 何时更新文档

| 变更类型 | 需更新的文档 |
|----------|-------------|
| 新增/删除/升级依赖 | `docs/specs/TECH_STACK.md` §4 + `docs/archive/v0.1/tech.md` §2.2 |
| 修改脚本/命令/环境要求 | `docs/RUNBOOKS.md`、`AGENTS.md` 的验证期望 |
| 修改安装/发布/回滚方式 | `docs/RUNBOOKS.md`、`docs/archive/v0.1/release-plan.md` |
| 新增/修改/重命名数据库表或字段 | `docs/DATABASE.md`、`docs/archive/v0.1/tech.md`、迁移 SQL |
| 新增模块/目录/依赖方向 | `docs/ARCHITECTURE.md`、`docs/archive/v0.1/tech.md`（若属于当前版本） |
| 新增/修改视觉令牌或组件模式 | `docs/specs/DESIGN.md`、`docs/archive/v0.1/design.md`、`src/renderer/src/styles/tokens.css` |
| 修改测试策略/覆盖率/隔离方式 | `docs/specs/TEST_STANDARDS.md`、`docs/archive/v0.1/tech.md` §9 |
| 修改分支/提交/PR 约定 | `docs/specs/CONTRIBUTING.md` |
| 阶段/门控/状态变化 | `docs/misc/progress.md`、`docs/misc/task-plan.md`、`docs/INDEX.md` |
| 新增/删除 `docs/` 下文档 | `docs/INDEX.md`（同一变更） |
| 新增/确认版本产物 | `docs/INDEX.md` 版本文档区、`docs/misc/progress.md` |

### 文档审查清单

- [ ] 变更涉及的文档已同步更新
- [ ] 命令示例已在本机实际执行过（未执行的写明“未执行”，不能写通过）
- [ ] 文档顶部的 `**更新：**` 日期已更新
- [ ] 内部链接（相对路径）有效，无悬空引用
- [ ] 新版本文档已在 `docs/INDEX.md` 版本文档区登记
- [ ] 与当前批准状态一致（没有把待评审写成通过）

---

## 七、禁止事项

- 禁止在文档中记录密码、Token、私钥、真实 API Key 或用户正文。
- 禁止文档与代码长期不同步；表结构/命令/依赖变更必须同时回填。
- 禁止在 `AGENTS.md` 中使用中文。
- 禁止创建空文档或仅含标题的占位文档；确实待生成的内容写成明确状态并登记到 INDEX。
- 禁止在 PRD 确认门控通过前开始业务编码；禁止在 tech.md 完成评审前开始编码。
- 禁止保留已实例化文档的 `.template.md` 副本作为第二权威来源。
- 禁止将聊天中的口头批准当作已留痕的签署；必须写入对应文件或进度文档。
