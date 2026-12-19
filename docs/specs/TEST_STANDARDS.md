# 测试规范（Test Standards）

> 星尘手稿（Stardraft）· 测试分层、覆盖率和 BDD/TDD 规则

**版本：** v0.1  
**更新：** 2026-12-18

> 本文是 v0.1 测试相关规范的唯一权威入口。各层工具与命令与 [tech.md §9](../v0.1/tech.md#九测试与验证计划)、[RUNBOOKS §四](../RUNBOOKS.md#四构建与测试) 保持一致。v0.1 的单元、组件、集成与 E2E 已编写并运行；实际数量、覆盖率与人工待验项见 [test-report.md](../v0.1/test-report.md) 与 [test-cases.md](../v0.1/test-cases.md)。

---

## 一、测试分层

| 层级 | 目标 | 工具 | 外部依赖 |
|---|---|---|---|
| 单元测试 | 验证纯函数/模块的输入输出与边界 | Vitest 5.1.2（Node 24） | 无 |
| 集成测试 | 验证迁移、services、仓储、事务与 IPC 契约 | Vitest 5.1.2 + 临时 SQLite 文件 + 真实 Drizzle 迁移 | 仅本地临时文件；不启动 BrowserWindow |
| 组件测试 | 验证关键 UI 状态、表单校验、显示格式 | Vitest + jsdom 31.3.0 + React Testing Library 16.3.3 + user-event 14.6.15 | 无；IPC 调用用受控替身 |
| E2E 测试 | 从用户视角走完整 Electron 流程（真实窗口/IPC/SQLite/文件） | `@playwright/test` 1.66.1（`_electron.launch`） | Windows 图形会话；可用 Electron 桌面运行时 |
| 人工验收 | 自动化难以覆盖的输入法/平台/安装观感 | 发布前检查单 | 真实 Windows 10/11 桌面与安装包 |

v0.1 不含 AI、爬虫等不可靠外部数据组件，**不设专项抽样验证层**。后续版本若引入，再在本文补充。

---

## 二、各层规范

### 2.1 单元测试（TDD）

- **覆盖范围：** `src/core/` 纯逻辑（字数、文档提取、进度、TXT 导出、文件名清洗、本地日期）、共享 Zod 校验辅助、IPC envelope 的错误映射等。
- **写作时机：** 从 `tech.md` 的契约和数据模型出发，先写可运行且失败的测试桩，再写业务代码（TDD-First）。
- **目录：** `tests/unit/`（纯逻辑）；`tests/unit/renderer/`（组件）。
- **通过标准：** 全部通过；覆盖率不按单层重复设置，统一按 §三 的合并口径 ≥80% 行覆盖率。
- **命令：** `pnpm test:unit`。

纯 core 必须具备至少以下测试向量：

- 中英文、数字、标点、半角/全角空格、制表/换行、零宽字符（U+200B 等）、控制字符、加粗/斜体的字数。
- 空文档字数 0；`countDoc` 与手工 `countText` 的结果一致。
- 进度四舍五入、100% 封顶、target 为空/0 时返回 0、今日负值按 0% 处理。
- TXT 全书/指定卷/指定章节、原始/自动编号标题、卷标题开关、空章节、空段落、末尾换行、UTF-8 无 BOM。
- Windows 文件名清洗：非法字符、尾点/尾空格、保留名（CON/PRN/NUL 等）、空标题回退。

### 2.2 集成测试（TDD）

- **覆盖范围：** `src/main/db/` 的迁移与 repositories、`src/main/services/` 的 works/volumes/chapters/settings/stats/export 核心逻辑、IPC handler 的请求校验与 Result envelope。
- **工具与真实依赖：** better-sqlite3 13.2.0（Node-API 预编译，直接运行在 Node 24，无需 ABI 切换）+ Drizzle migrator，使用真实临时 SQLite 文件；不 mock 数据库、不启动 Electron 窗口。
- **写作时机：** 与单元测试同步，先定义契约测试；服务实现后再补足回归用例。
- **目录：** `tests/integration/`。
- **前提条件：** 仅 Node 24.22.3 / pnpm 11.28.5 与已安装依赖；无外部服务。迁移文件夹通过测试参数传入临时目录。
- **通过标准：** 全部通过，无 skip、无 todo；每个事务不变量有断言。
- **命令：** `pnpm test:integration`。

**必须覆盖的不变量：**

| 不变量 | 断言要点 |
|---|---|
| 新建作品 | 事务创建“第一卷”“新章节”、`work_state` 指向该章，返回完整树 |
| 字数与每日净增 | `saveDraft` 由内容重算字数；delta 正确；同日累加/负数；跨日从新日起；删除章节/卷/作品从删除当天扣减（可为负、空章不变、不回溯历史日期）；重复保存 `changed=false` 且不改时间 |
| 保存原子性 | 注入/触发写失败后章节旧内容仍完整；不出现半章或写错章 |
| 级联删除 | 删除作品级联卷、章节、work_state；按被删章节字数扣减 `daily_stats` |
| 卷保护 | 删除最后一个卷返回 `CONFLICT`；其余卷删除后 `work_state` 按外键置空 |
| 重排 | ID 集合必须完全一致；顺序落库；无效集合回滚；跨卷移动无接口 |
| 设置 | 缺失/损坏值回退默认值；范围校验；`dailyGoal` 可清空；`windowState` 不进入 SettingsDto |
| 标题校验 | 去首尾空白；长度按 Unicode 码点；空/超限报 VALIDATION_FAILED；主进程不信任渲染层字数 |
| IPC envelope | 成功 `ok:true`；Zod 错误为 `VALIDATION_FAILED` + 字段错误；未知异常不泄漏堆栈给用户 |

### 2.3 组件测试

- **范围：** 作品表单校验与错误显示、标题合法/非法状态、保存状态指示、字数/进度格式、导出范围勾选（含半选）、设置项边界。
- **工具：** Vitest 的 `jsdom` 环境（测试文件顶部 `// @vitest-environment jsdom` 或等效配置）、`@testing-library/react`、`@testing-library/user-event`、`@testing-library/jest-dom`。
- **目录：** `tests/unit/renderer/`；`pnpm test:component` 只跑此目录。
- **规则：** 用用户可见的角色/标签/文本查询（`getByRole` / `getByLabelText`），不用脆弱的 class 或 DOM 层级选择器；IPC 通过受控替身隔离，不连真实数据库。
- **命令：** `pnpm test:component`。

### 2.4 E2E 测试（BDD）

- **框架：** `@playwright/test` 的 Electron 支持（`_electron.launch`）。
- **覆盖范围：** 从真实 Electron 窗口的用户操作到最终结果（DB、窗口状态、导出文件），而不是直接调用内部 store。
- **写作时机（BDD）：** 从 `prd.md` 的 8 个用户故事（US-01–US-08）及验收标准出发，先在 `docs/v0.1/test-cases.md` 写 Given/When/Then 场景（每故事至少一个 happy path + 一个关键失败场景），再实现并运行。
- **前置：** `pnpm build` 产出 `out/`；Windows 桌面会话；Electron 运行时已下载。E2E 每次用独立的临时 `STARDRAFT_USER_DATA_DIR`。
- **目录：** `tests/e2e/`。
- **通过标准：** `test-cases.md` 中标记“已实现”的场景全部通过；未实现场景标记“待实现”并写明原因。测试报告记录 E2E 结果与失败截图路径。
- **命令：** `pnpm build` 后运行 `pnpm test:e2e`。

**强制项：**

- 每个版本带表单提交的页面，至少有一条“打开已有数据 → 修改 → 保存 → 重开/刷新确认持久化”的 E2E happy path。v0.1 对应作品信息、排版/主题、每日目标。
- 保存失败（`failNextSave` 测试钩子）时：不丢编辑态、不切换章节、关闭窗口弹阻断对话框、重试恢复，全部必须有自动化测试。
- 导出失败/取消与成功路径、关闭后数据持久化、重启后目录顺序与内容保留都需覆盖。
- 人工项（中文输入法组合输入、Windows 10 安装 smoke、真实安装/卸载重装）在 test-report 中单列，不用“已自动化”描述。

### 2.5 手动验收

以下项目在每版发布前由人工执行并在 `test-report.md` 记录（完成/失败/未执行 + 环境）：

- Windows 中文输入法（微软拼音）在正文与标题中的组合输入、候选切换、上屏；候选期间不保存、不误触发快捷键。
- Windows 10 x64 实机或虚拟机的安装、启动、基本写作、数据目录/版本显示冒烟。
- 安装、卸载、重装后作品数据仍保留；Windows 11 完整流程。
- 系统主题跟随（Windows 深/浅切换）、显示器变更后的窗口位置恢复、字体回退与文案显示。

---

## 三、覆盖率与质量门控

- 门槛：**行覆盖率 ≥ 80%**，由 `pnpm test:coverage` 判定（Vitest + `@vitest/coverage-v8`）。
- **统计范围（分母）：** `src/core/**/*.ts`、`src/main/services/**/*.ts`、`src/main/db/{client,repositories}.ts`、`src/main/ipc/{envelope,handlers}.ts`、`src/shared/{schemas,defaults}.ts`。
- **例外（从分母排除，但不是免测）：** 生成的初始迁移 SQL 与 meta、纯类型声明 `*.d.ts`、启动/窗口/退出等必须启动 Electron 的薄适配器（`src/main/index.ts`、`window.ts` 等）、Vite/ESLint/Drizzle 配置。被排除的代码仍需由 E2E 或手动验收覆盖；生产会执行的代码不能仅凭“例外”不测。
- `pnpm test` 的通过不等同于覆盖率达标；`pnpm test:coverage` 必须单独通过并写入报告。
- Lint/类型/构建必须清零错误；不得用 `eslint-disable` 掩盖类型或安全规则；确需豁免时逐条写明理由并评审。
- 不以覆盖率替代场景：8 个用户故事均需至少一个 E2E 主路径；保存失败、导出失败为强制自动化场景；未实现/跳过的场景须在 test-cases/test-report 说明。

---

## 四、完整运行与报告

```powershell
pnpm test:unit
pnpm test:component
pnpm test:integration
pnpm test
pnpm test:coverage
pnpm build
pnpm test:e2e
pnpm typecheck
pnpm lint
pnpm verify
```

- `pnpm test` 运行全部 Vitest（单元+组件+集成），不启动 Electron 窗口。
- `pnpm test:e2e` 单独运行 Playwright；先 `pnpm build`。`pnpm verify` = typecheck → lint → test → test:e2e。
- **测试报告：** 当前版本的 `docs/{version}/test-report.md`（v0.1 见 `docs/v0.1/test-report.md`），记录日期、环境（OS build/架构、Node、pnpm、Electron）、各层通过数、覆盖率数值、E2E 场景状态、未实现/跳过原因、故障注入结果、人工验收结果与未覆盖高风险项。
- 报告中的失败截图等产物放 `test-results/` 或 `playwright-report/`（不提交）；报告只引用路径。

---

## 五、测试基础设施

### 5.1 隔离方式

| 层级 | 隔离方式 | 说明 |
|---|---|---|
| 单元/组件 | 进程内纯函数；组件测试用替身 IPC | 不连真实数据库 |
| 集成 | 每个测试/套件在系统临时目录创建独立目录与 SQLite 文件，`openDatabase` 对真实文件跑迁移；`afterAll` 关闭并删除目录 | 禁止使用 `%APPDATA%\Stardraft` 或开发者的真实书库 |
| E2E | 每个测试通过 `STARDRAFT_USER_DATA_DIR` 指向独立临时目录；单 worker 顺序执行；启动真实 Electron + 真实 IPC + 真实 SQLite | 测试不得写入真实用户数据目录；结束后终止 Electron 并清理临时目录 |

### 5.2 清理

- 临时目录使用 `fs.mkdtempSync(join(os.tmpdir(), 'stardraft-test-'))` 一类唯一命名；所有测试共用的清理 helper 负责关闭数据库、终止子进程、递归删除。
- E2E 在 afterEach/finally 中关闭 Electron app；失败时保留截图到 `test-results/` 以便诊断，不保留数据目录作为仓库文件。
- 一次完整测试结束后不应残留 `Stardraft` 相关进程或占用的临时 SQLite 文件。

### 5.3 测试样本

- 大样本不提交仓库：性能验收样本由对应版本 tech 定义并在临时目录生成；v0.3 的基准为约 100 万字 / 500 章、单章最长 50,000 字。
- 小样本（字数向量、文档 JSON、TXT 期望输出）直接写在测试文件中，随代码评审。
- 不调用真实网络/外部 AI 服务；v0.1 完全离线。

### 5.4 故障注入

- 仅当 `process.env.STARDRAFT_E2E === '1'` 时，主进程挂载 `globalThis.__stardraftTest`（如 `failNextSave()`、`failNextExport()`）；E2E 用 `electronApp.evaluate` 触发。
- 正常启动/打包版本不挂载；不得通过 UI、preload 或 IPC 暴露注入入口。
- 集成测试可在 service 依赖注入的时钟、文件端口上模拟错误，不需真实磁盘填满。

---

## 六、测试编写通用规范

- **复刻真实输入：** 表单与校验优先测真实用户形态（空串、空白、null、缺省字段、多余字段、接近长度边界、中文/全角/零宽字符），不要只测“理想输入”。
- **AAA：** Arrange → Act → Assert；一个测试验证一个行为。
- **命名：** 测试文件与被测文件同名、以 `.test.ts` / `.test.tsx` 结尾；`describe` 用被测单元，`it` 用完整句子描述期望行为（如 `it('counts punctuation but not whitespace')`）。
- **独立性：** 用例不依赖执行顺序；无法并行时显式串行并写原因（E2E 单 worker、临时 userData 为单实例/共享桌面约束）。
- **错误断言：** 断言 `AppErrorPayload.code` 与 `fieldErrors`，不只断言 message 文案；面向用户的消息另在组件/E2E 中验证。
- **不测实现细节：** 优先断言可观察的输出、持久化状态和用户可见结果；不直接断言 store 私有字段。
- **禁止 sleep 赌时序：** 使用 Playwright/Testing Library 的等待断言或受控时钟；仅在必要时用有限等待并说明原因。
- **不 skip 作为绿灯：** 未完成的场景标为待实现并写原因，不能以 `test.skip` 长期留在通过套件中。

---

## 七、何时不写测试

- 一次性原型/探索脚本：不强制；不得混入生产代码路径。
- 纯静态配置变更（构建/格式配置）：不需要；但会影响行为的配置变更仍需 E2E/构建冒烟。
- 生成代码、第三方 vendor 代码、自动生成的迁移 SQL：不纳入本仓库覆盖率（迁移后的真实 DB 行为由集成测试覆盖）。

---

## 八、证据留存清单

每个版本 `docs/v0.1/test-report.md` 必须包含：

- [ ] 执行日期与执行环境（OS build/架构、Node、pnpm、Electron、本地/受限沙箱等）
- [ ] 各层测试通过数、失败数、跳过数；`pnpm test:coverage` 的行覆盖率数值
- [ ] E2E 已实现场景的通过/失败状态（失败附截图路径）；未实现/跳过场景及原因
- [ ] 故障注入（保存失败/导出失败/关闭阻断）结果
- [ ] 人工验收（IME、Windows 10 smoke、安装/卸载/重装、主题跟随、窗口越界回退）状态
- [ ] 未覆盖的高风险分支及说明；不得把未执行的命令写成通过
