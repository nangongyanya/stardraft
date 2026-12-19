# v0.2 测试报告 — 不丢

> 星尘手稿（Stardraft）· v0.2「不丢」· Stage 4 自动化测试记录

**版本：** v0.2 / 0.2.0  
**测试日期：** 2026-12-19  
**人工验收：** 2026-12-19 项目所有者（Rimon）在对话中确认人工验收通过  
**结论：** 自动化门控通过（Node/Web 类型检查、Lint、114 条 Vitest、行覆盖率 94.56%、构建、18 条 E2E、NSIS 打包与打包产物启动冒烟）；项目所有者确认人工验收通过。v0.2 可作为**内部试用版**交付，未对外公开发布。

---

## 一、环境

| 项 | 值 |
|---|---|
| 操作系统 | Windows 11 x64（10.0.26300） |
| 运行时 | Node.js 24.22.3；pnpm 11.28.5 |
| 桌面运行时 | Electron 45.8.2 |
| 数据库 | SQLite 3.54.1 via better-sqlite3 13.2.0（Node-API 预编译） |
| 新增运行依赖 | `docx@9.18.0`、`fflate@0.8.4`（均随应用本地打包） |
| 测试工具 | Vitest 5.1.2、@vitest/coverage-v8、Playwright 1.66.1、Testing Library + jsdom |
| 构建/迁移 | electron-vite 6.0.0、electron-builder 26.18.0、drizzle-kit 0.31.11、Drizzle ORM 0.45.4 |
| Electron 启动环境 | E2E 使用 `STARDRAFT_USER_DATA_DIR` 隔离目录、`--no-sandbox --disable-gpu`（仅测试进程）；E2E 在构建后运行 |

---

## 二、自动化结果（本轮最终执行）

| 门控 | 命令 | 结果 |
|---|---|---|
| Node 侧类型检查 | `node node_modules/typescript/bin/tsc --noEmit -p tsconfig.node.json --composite false` | 退出 0 |
| Web 侧类型检查 | `node node_modules/typescript/bin/tsc --noEmit -p tsconfig.web.json --composite false` | 退出 0 |
| Lint | `node node_modules/eslint/bin/eslint.js .` | 退出 0，0 errors / 0 warnings |
| Vitest（单元+组件+集成） | `node node_modules/vitest/vitest.mjs run` | 17 个文件，114 / 114 通过 |
| 覆盖率 | `node node_modules/vitest/vitest.mjs run --coverage` | 通过；行覆盖率 94.56%，门槛 ≥80% |
| 构建 | `node node_modules/electron-vite/bin/electron-vite.js build` | 退出 0；三端产物输出到 `out/` |
| E2E | `node node_modules/@playwright/test/cli.js test` | 18 / 18 通过（41.8 s，1 worker） |
| Windows 安装包 | `node node_modules/electron-builder/cli.js --win nsis --x64`（`CSC_IDENTITY_AUTO_DISCOVERY=false`） | 退出 0；`release/Stardraft-0.2.0-setup.exe`（约 133 MB，未签名） |
| 打包产物启动冒烟 | Playwright `executablePath=release/win-unpacked/Stardraft.exe`，隔离 userData | `app.getVersion() === "0.2.0"`；显示「我的作品」；`library.db` 已创建 |

### 2.1 覆盖率（V8，按 tech.md §9 范围）

| 范围 | 行覆盖率 |
|---|---:|
| `src/core/` | 97.82% |
| `src/main/services/` | 92.24% |
| `src/main/ipc/`（envelope、handlers） | 99.20% |
| `src/main/db/`（client、repositories） | 90.32% |
| `src/shared/`（defaults、schemas） | 100% |
| **合计** | **94.56% 行 / 90.48% 语句 / 78.11% 分支 / 91.39% 函数** |

分文件中覆盖率较低的 v0.2 模块为 `backups.ts` 80% 行、`workPackages.ts` 90.16% 行、`startup.ts` 91.54% 行、`trash.ts` 91.75% 行、`imports.ts` 90.9% 行、`snapshots.ts` 98.5% 行。未覆盖的少量行集中在备份清理/失败分支、启动错误的少数分支、导入与作品包的错误路径；阈值按行覆盖率执行，所有纳入统计的分层均 ≥80%。

### 2.2 Vitest 测试文件与数量

| 类型 | 文件 | 测试数 |
|---|---|---:|
| 单元 | `tests/unit/core.test.ts` | 17 |
| 单元 | `tests/unit/schemas.test.ts` | 9 |
| 单元 | `tests/unit/export-formatters.test.ts`（新增） | 7 |
| 单元 | `tests/unit/snapshot-diff.test.ts`（新增） | 4 |
| 单元 | `tests/unit/import-and-package.test.ts`（新增） | 6 |
| 组件（jsdom） | `tests/unit/renderer/ConfirmDialog.test.tsx` | 2 |
| 组件（jsdom） | `tests/unit/renderer/WorkFormDialog.test.tsx` | 2 |
| 集成 | `tests/integration/works.test.ts` | 6 |
| 集成 | `tests/integration/volumes.test.ts` | 7 |
| 集成 | `tests/integration/chapters.test.ts` | 14 |
| 集成 | `tests/integration/settings.test.ts` | 5 |
| 集成 | `tests/integration/export.test.ts` | 6 |
| 集成 | `tests/integration/handlers.test.ts` | 6 |
| 集成 | `tests/integration/backups-and-startup.test.ts`（新增） | 6 |
| 集成 | `tests/integration/imports-and-work-packages.test.ts`（新增） | 5 |
| 集成 | `tests/integration/snapshots.test.ts`（新增） | 7 |
| 集成 | `tests/integration/trash.test.ts`（新增） | 5 |
| **合计** | **17 个文件** | **114** |

新增自动化重点覆盖：

- 快照：首次自动快照、10 分钟/200 字阈值、仅保留 30 份 auto、手动备注、恢复写 pre_restore、恢复差额、自动快照失败不回滚保存。
- 回收站：章节/卷/作品软删除，有效树与导出排除，恢复回原父级和顺序，今日新增扣回/加回，父子分别回收，永久删除与清空不重复改统计，级联删除快照，最后一卷保护。
- 备份/启动：清单校验、备份校验与篡改拒绝、保留策略、文件交换协议；用仅应用 0000 迁移的 v0.1 夹具验证迁移前备份与重复启动不重复备份；异常退出标记；损坏数据库阻止启动且原文件不变。
- 导出：四种格式与选项组合，TXT 兼容、Markdown 转义、DOCX OOXML/元数据、EPUB mimetype 首条未压缩及容器/导航结构；真实文件导出集成。
- 导入/作品包：UTF-8 BOM/CRLF、非法编码/空文件/超限、每文件一章、排序、事务整批回滚；作品包往返全新库、同名新建不覆盖、坏包拒绝、迁移不改今日新增。
- IPC：新增快照、回收站、备份、导入、作品包、startupStatus 通道的路由与校验；handlers 覆盖总行率 99.12%。

### 2.3 E2E 用例（`tests/e2e/app.spec.ts`）

| # | 用户路径 | 结果 |
|---:|---|---|
| 1–10 | v0.1 既有 10 条（写作自动保存、作品表单、设置、卷章、TXT 导出与失败、保存失败恢复、专注模式、关闭阻断、拖拽排序、删除扣字数）；点击文案更新为「移入回收站」等 v0.2 文案 | 通过 |
| 11 | 新建快照（手动备注）→ 对比当前 → 恢复 → 用「恢复前」快照撤销恢复；标题、正文、全书与今日字数随之变化 | 通过 |
| 12 | 删除章节 → 回收站恢复 → 再次删除 → 永久删除 → 清空回收站确认 | 通过 |
| 13 | 选择 TXT 与 Markdown 文件 → 预览 → 调整顺序 → 按顺序导入目标卷并更新全书/今日字数 | 通过 |
| 14 | 分别导出 Markdown / DOCX / EPUB，拆包检查标题、正文与作品信息 | 通过 |
| 15 | 导出作品包 → 导入为新作品（同名已有作品保留两份）→ 打开新作品核对内容 | 通过 |
| 16 | 数据安全中立即备份 → 修改正文 → 恢复手动备份并重新加载 → 校验恢复后的内容与今日字数 | 通过 |
| 17 | 预置 `run-state.json` active=true 启动 → 显示异常退出提示 → 从提示打开数据安全 → 知道了关闭 | 通过 |
| 18 | 写入非 SQLite 数据库启动 → 显示完整性错误页（数据路径、复制/打开/重试按钮）且原文件字节不变 | 通过 |

**测试钩子：** `failNextSave`、`failNextExport`、`setNextExportPath`、`setNextImportPaths`、`setNextWorkPackageImportPath`、`failNextBackup` 仅在 `process.env.STARDRAFT_E2E === '1'` 时挂到 `globalThis.__stardraftTest`。E2E 仍以注入路径替代真实系统文件对话框；`failNextBackup` 的 UI 路径未单独 E2E。恢复备份的 E2E 中，Playwright 无法重新附加到 `app.relaunch()` 启动的新进程，因此仅 E2E 模式改为替换数据库后进程内重新打开并 reload；生产路径仍是 `app.relaunch(); app.exit(0)`，该重启路径未被 E2E 覆盖。

---

## 三、构建与打包

- `out/main/index.js`、`out/preload/index.js`、`out/renderer/index.html` 与带 hash 的 JS/CSS 构建成功。
- `release/Stardraft-0.2.0-setup.exe` 生成成功；包未签名。
- 打包后的 `release/win-unpacked/Stardraft.exe` 以隔离 userData 启动成功，读到版本号 `0.2.0`，首屏「我的作品」可见，`library.db` 创建成功。
- `docs/` 下的 v0.2 文档、迁移和依赖选择已同步；Stage 5 文档 [release-note.md](./release-note.md) 与 [release-plan.md](./release-plan.md) 已创建并登记到 INDEX。

---

## 四、自动化缺口与人工验收记录

**人工验收结论：** 2026-12-19，项目所有者（Rimon）在对话中确认 **v0.2 人工验收通过**。确认范围为下列自动化不能替代的项目及 [test-cases.md](./test-cases.md) §四；本报告记录所有者确认结论，不虚构逐项截图、录屏或日志。

以下不能由本轮自动化替代（对应 [test-cases.md](./test-cases.md) §四）：

1. 真实 Word / WPS 打开 DOCX，检查标题层级、正文、粗斜体、书名属性与中文显示；标准 EPUB 阅读器检查目录、顺序、中文与完整渲染。
2. 真实系统保存/打开对话框、取消与多文件选择；确认真实用户目录下的权限与文件过滤一致。
3. 真实备份恢复的 `app.relaunch()` 进程重启与 UI 状态；实际强制结束/断电后的恢复提示；在真实 v0.1 用户数据目录执行升级并确认迁移前备份可恢复。
4. 24 小时自动备份的实际长时间运行（本轮验证了到期判定纯函数、手动备份与备份文件校验/保留策略）；自动快照 UI 提示在真实失败场景下的显示。
5. 大型作品（如 500 章）在 1024×640 与 1280×800 窗口下的目录、弹窗可用性和无横向滚动检查。
6. 故障注入的若干深层分支未单独自动化：快照恢复写库中途失败、恢复备份过程中替换文件失败、真实磁盘写满/权限错误下的备份失败提示、清空回收站确认的取消路径。相关代码均在同事务/先校验后替换结构中，但不得据此视为全部已验证。

**人工验收状态：已通过。** v0.2 作为内部试用版交付；对外公开发布未执行。后续真实使用发现的问题按常规缺陷流程处理。
