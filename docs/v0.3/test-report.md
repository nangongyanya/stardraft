# v0.3 测试报告 — 查与排

**版本：** v0.3 / 0.3.0  
**更新：** 2026-12-19  
**阶段：** Stage 4 — 实现与自动化验证（已完成）
**状态：** 自动化门控与项目所有者人工验收均通过；v0.3 内部试用就绪

**结论：** Node/Web 类型检查、ESLint、构建通过；Vitest **135 通过 / 1 条件跳过（性能脚本）**，22 个文件中 21 通过、1 跳过；V8 行覆盖率 **94.69%**（门槛 80%）；Playwright Electron E2E **21 / 21 通过**（既有 18 + v0.3 3）；`STARDRAFT_PERF=1` 的 100 万字 / 500 章基准首屏缓存后查询 19–24 ms；`Stardraft-0.3.0-setup.exe` 构建成功（未签名），打包产物启动冒烟通过。**2026-12-19 项目所有者确认 v0.3 人工验收通过；v0.3 作为内部试用版交付，未对外公开发布。**

---

## 一、环境

| 项 | 值 |
|---|---|
| 日期 | 2026-12-19（Asia/Shanghai） |
| 系统 | Windows 10/11 x64（构建机） |
| Node.js | v24.22.3 |
| 应用版本 | package.json `0.3.0`；打包产物 `app.getVersion() === "0.3.0"` |
| 主要版本 | Electron 45.8.2、better-sqlite3 13.2.0（SQLite 3.54.1，FTS5 enabled）、Vitest 5.1.2、Playwright 1.66.1 |
| 新增运行依赖 | **无**；`pnpm-lock.yaml` 未改；只使用既有 React、Radix、TipTap、Drizzle、lucide、fflate 等 |
| E2E 数据 | 临时目录隔离 profile；清理后不留在仓库 |
| 性能基准数据 | 运行时合成、不写入仓库（1,000,000 字符 / 500 章 / 单章 50,000 字） |

## 二、自动化门控结果（本轮最终执行）

| 门控 | 命令 | 结果 |
|---|---|---|
| Node + Web 类型检查 | `pnpm typecheck` | 退出 0 |
| Lint | `pnpm lint` | 退出 0，0 warning |
| Vitest（单元 + 组件 + 集成） | `node node_modules/vitest/vitest.mjs run` | 22 个文件中 21 通过、1 条件跳过；**135 pass / 1 skipped（136）** |
| 覆盖率 | `node node_modules/vitest/vitest.mjs run --coverage` | 退出 0；**行 94.69%**，分支 78.28%，函数 93.27%，语句 90.79%；行门槛 ≥80% |
| 生产构建 | `pnpm build` | 退出 0（main/preload/renderer） |
| E2E | `node node_modules/@playwright/test/cli.js test --reporter=line` | **21 / 21 通过**，1 worker，约 53.3 s；既有 18 条全部继续通过 |
| 中文检索性能 | `STARDRAFT_PERF=1 node node_modules/vitest/vitest.mjs run tests/integration/v03-perf.test.ts` | 通过；见 §2.2 |
| Windows 安装包 | `node node_modules/electron-builder/cli.js --win nsis --x64`（`CSC_IDENTITY_AUTO_DISCOVERY=false`） | 退出 0；`release/Stardraft-0.3.0-setup.exe` |
| 打包产物启动冒烟 | Playwright `executablePath=release/win-unpacked/Stardraft.exe`，隔离 userData | `app.getVersion() === "0.3.0"`；显示「我的作品」；`library.db` 已创建 |
| 依赖变化 | `git diff`/lock 审查 | 无新增运行依赖，无 lockfile 升级 |

### 2.1 覆盖率范围（V8，tech §六范围）

- 纳入统计：`src/core/**`、`src/main/services/**`、`src/main/db/{client,repositories}`、`src/main/ipc/{envelope,handlers}`、`src/shared/{schemas,defaults}`。
- 全范围：**行 94.69%、分支 78.28%、函数 93.27%、语句 90.79%**。
- v0.3 新模块中，`main/services/outlines.ts` 行 100%、`plotThreads.ts` 行 98.52%、`search.ts` 行 91.86%、`core/search.ts` 行 91.66%、`handlers.ts` 行 99.27%、`shared/schemas.ts` 行 98.01%。少数未覆盖分支集中在 FTS 异常状态机、产品包错误边界与性能脚本条件分支；整体 far above 80% 行门槛。

### 2.2 性能基准（合成数据）

命令与环境见 §一。生成 500 章、合计 **1,000,000 字符**，其中第一章 **50,000 字符**；另写作品大纲；全部章标题/正文在重建时进入 FTS。先预热一次，再各采样 5 次，查询均带当前 `workId` 筛选、`limit=50`。

| 测量 | 采样（ms） |
|---|---|
| 首次完整重建 `search_fts`（500 章 + 1 作品，先清空） | 688 |
| 4 字 FTS 查询 `星尘之光` | 21, 20, 19, 23, 24 |
| 2 字回退查询 `星尘` | 24, 23, 22, 20, 21 |

- 首屏目标 ≤1,000 ms：两种路径的样本最大值均 ≤24 ms；含第一次未预热在内仍远低于 1 秒。查询包含 exact match、摘要/命中位置和分页计数。
- 重建在 `setImmediate` 分片事务中完成；重建期间 query 返回 building（见集成用例）。测试数据仅用于本机性能验证，不作为真实用户数据规模上限承诺；真实机器/磁盘上的大文本人工走查仍需完成。
- 数据生成方式没有提交大文件；`tests/integration/v03-perf.test.ts` 默认跳过（`STARDRAFT_PERF !== '1'`），不影响常规 6 秒级测试套件。

### 2.3 新增/更新的自动化文件

| 文件 | 用例数 | 说明 |
|---|---:|---|
| `tests/unit/v03-search-core.test.ts` | 4 | 字面匹配/转义、FTS eligibility、摘要、PM 偏移映射 |
| `tests/integration/v03-search.test.ts` | 5 | 真实 FTS/回退、四来源、筛选、分页、队列一致性、重建 |
| `tests/integration/v03-outlines-threads.test.ts` | 7 | 大纲/状态、快照/回收站、线索 CRUD/关联/反查/级联 |
| `tests/integration/v03-migration.test.ts` | 2 | v0.2 夹具升级、默认值/旧快照、迁移后索引重建、v0.3 备份含新数据 |
| `tests/integration/v03-perf.test.ts` | 1（条件跳过） | 1M 字/500 章性能基准 |
| `tests/e2e/v03.spec.ts` | 3 | 搜索/跳转与大纲持久化、卡片/状态/筛选/拖拽/摘要、线索交互与保存守卫 |
| `tests/integration/handlers.test.ts` | +1 | v0.3 全部新 IPC channel 的校验/路由 |
| `tests/integration/imports-and-work-packages.test.ts` / `tests/unit/import-and-package.test.ts` | +2 | 作品包 v2 新数据 round-trip；v1 仍可解析；旧包回归 |
| 既有 `tests/**` | 114 | 全部通过；仅按新类型补必需字段/依赖 stub |

**总计：** Vitest 现有 22 个文件、136 个用例（135 pass + 1 skip）；E2E 21 个通过（18 旧 + 3 新）。

### 2.4 E2E 覆盖（v0.3 新增三条）

1. **搜索与大纲：** 写入正文和两栏大纲 → 确认大纲保存不影响字数 → Ctrl+F / 搜索按钮 → 2 字词同时展示章节标题/正文/章节大纲/作品大纲四类来源 → 点击章节大纲、作品大纲命中后分别切换视图并选中命中范围 → 长拉丁查询经 FTS，正文命中回到写作并在编辑器选中原文字（`abc`）→ 返回列表重新打开后大纲仍在。
2. **章节卡片：** 创建 3 章 → 卡片顺序、状态改为待修 → 状态筛选只显示一章且拖拽禁用 → 清筛选 → 从卡片编辑章节大纲返回后摘要更新 → 同卷拖拽后卡片顺序同步改变 → 无错误条。
3. **情节线与伏笔：** 新建条目、选进行中、关联章节并保存 → 写作工具栏出现「线索 1」→ 打开 320px 章节线索反查并点击回到情节线视图对应条目 → 类型筛选计数 → 改名称/状态后切换视图出现放弃确认，取消保留草稿并保存 → 删除条目的确认文案（不影响正文/大纲）→ 删除后列表为空。

### 2.5 自动化回归与数据安全

- v0.1/v0.2 原有 18 条 E2E 继续全部通过（含正文自动保存/失败重试、关闭握手、快照、回收站、TXT/MD/DOCX/EPUB、作品包、备份恢复、异常退出提示与启动完整性）。
- 原有 114 条 Vitest 全部通过；v0.3 新增集成测试覆盖：迁移前备份、v0.2→v0.3 默认值、旧快照保留、FTS 表自动创建、索引重建后旧正文可搜、v0.3 备份包含大纲/状态/情节线/关联、快照不改大纲状态、回收站关联隐藏/恢复、永久删除章节保留条目、永久删除作品级联。
- 回归中发现并修复：从其他视图返回写作时，`ChapterEditor` 以保存前的旧 `chapter.content` 重新挂载，可能将旧内容再次保存。已在正文 `onContentChange` 时同步最新 `chapter.content`，并由搜索 E2E 的「切回写作后继续搜到正文并选中」覆盖。

## 三、构建、打包与冒烟

- 构建：`pnpm build` 成功，输出 main/preload/renderer；`out/renderer/assets/index-*.css` 与 js 已生成（哈希随最终构建）。
- NSIS：`CSC_IDENTITY_AUTO_DISCOVERY=false` 运行 electron-builder 26.18.0，成功产出未签名安装包。
- 产物：`release/Stardraft-0.3.0-setup.exe`，**139,565,381 bytes / 133.1 MiB**；同目录有 blockmap；未签名、无自动更新。`release/` 不入 Git。
- SHA-256（最终安装包）：`FDCE7F2B0FE5A5402729F29B159D00937F6C231DE4ABCBF14263B55E4D62EAB1`
- 解包产物 `release/win-unpacked/Stardraft.exe`：使用 `STARDRAFT_USER_DATA_DIR` 隔离目录启动成功，读完首窗；`app.getVersion() === "0.3.0"`；首屏「我的作品」；隔离目录出现 `library.db`、`backups` 与日志目录。  
- 这是打包产物启动冒烟，**不是**真实安装器覆盖安装测试。

## 四、人工验收记录与自动化缺口

**人工验收：通过。** 2026-12-19，项目所有者（Rimon）在对话中回复「人工验收通过」，确认按 [test-cases.md](./test-cases.md) §八进行检查并认可 v0.3 的人工验收结果。本报告据此记录人工验收通过；自动化证据仍以 §二、§三为限。v0.3 作为内部试用版交付，不表示已对外公开发布。

以下各项不能由上述自动化结论单独保证，仍属于人工走查或明确的未自动化边界：

- 真实 v0.2 用户数据目录升级（本机使用生成的 v0.2 夹具；迁移逻辑已自动化）。
- 大纲保存失败、排序保存失败、FTS 索引损坏/失败等注入式 UI 路径的完整人工确认；本次 E2E 未对每个失败分支注入故障。
- 跨作品搜索结果点击、作品/卷筛选 UI、FTS building/失败状态的完整端到端走查（下层查询/状态机已有集成覆盖）。
- 卡片正文未保存时切章节的保存失败阻断（既有保存失败 E2E 已覆盖正文；卡片打开分支未单独注入）。
- 1024×640 / 1280×800 的人工布局与可访问性走查；白屏/滚动/焦点细节仍以人工为准。
- 真实 Word/WPS、EPUB 阅读器、系统文件选择对话框、卸载/覆盖升级安装包。
- 自动更新/签名/公开分发不在 v0.3 范围。

人工验收通过后已生成 Stage 5 文档：[release-note.md](./release-note.md) 与 [release-plan.md](./release-plan.md)；未执行对外公开发布。
