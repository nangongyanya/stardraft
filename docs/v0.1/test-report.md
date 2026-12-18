# v0.1 测试报告

> 星尘手稿（Stardraft）· v0.1「能写」· Stage 4 自动化测试记录

**版本：** v0.1  
**测试日期：** 2026-12-18  
**结论：** 自动化门控通过（类型检查、Lint、72 条 Vitest、覆盖率、构建、10 条 E2E、NSIS 打包）；人工验收项尚未完成，v0.1 **尚不能标记为已发布**。

---

## 一、环境

| 项 | 值 |
|---|---|
| 操作系统 | Windows 11 x64（10.0.26300） |
| 运行时 | Node.js 24.22.3；pnpm 11.28.5 |
| 桌面运行时 | Electron 45.8.2（Chromium 156.0.8078.159，内置 Node 24.24.0） |
| 数据库 | SQLite 3.54.1 via better-sqlite3 13.2.0（Node-API 预编译；无 ABI 切换/rebuild） |
| 测试工具 | Vitest 5.1.2、@vitest/coverage-v8、Playwright 1.66.1、Testing Library + jsdom |
| 构建/迁移 | electron-vite 6.0.0、electron-builder 26.18.0、drizzle-kit 0.31.11、Drizzle ORM 0.45.4 |
| Electron 启动环境 | 用户授权的更宽执行权限；E2E 启动参数 `--no-sandbox --disable-gpu`（仅测试进程）；每用例独立 userData（项目内 `.e2e-data-*`，测试后删除） |
| 网络/账号 | 无外部服务、无账号、无 API Key |

**环境备注：**

- 本运行器的默认 `%APPDATA%`/`%TEMP%` 对 Electron 子进程的锁文件和缓存写入被拒绝。E2E 使用 `STARDRAFT_USER_DATA_DIR` 指向项目内可写的隔离目录；`%APPDATA%\Stardraft` 默认路径在本沙箱中未能实测。
- 启动时在 `requestSingleInstanceLock()` 之前设置 `userData`，避免 Chromium 使用不可写默认 profile 提前崩溃；修复后解包产物与开发构建均正常启动。
- 初次安装时，`pnpm` 的前置依赖状态检查因本运行器无 TTY 报 `ERR_PNPM_ABORTED_REMOVE_MODULES_DIR_NO_TTY` 警告（未删除 `node_modules`，脚本仍以 0 退出）；最终门控使用等价的底层 CLI 执行。`pnpm dist:win` 的嵌套 `pnpm` 在本 PATH 下找不到，因此打包直接运行 `electron-builder` CLI；在普通带 pnpm 的终端中脚本应可用，但本条未在该环境记作验证通过。用户之后重新执行 `pnpm install` 成功。
- **Windows 11 26200/26300 的 Electron 开发启动兼容性：** 在本 DSH 运行器的文件权限环境下，Electron 45 的无额外参数启动会在应用脚本执行前以 `2147483651 / 0x80000003` 退出；加 `--disable-gpu-sandbox` 仍崩溃，只有不再启用 Chromium 沙箱才能启动。`scripts/dev.mjs` 因此在 Windows build ≥ 26200 时为 electron-vite 传 `--noSandbox`（只影响开发启动；浏览器窗口的 `sandbox: true` 设置未改）。加上该开关后，又发现本终端环境的 Electron 主进程无法创建 `%APPDATA%\Roaming\Stardraft`（`EPERM`）并以 `4294930435 / 0xFFFF7003` 退出；因此开发包装脚本默认把 `STARDRAFT_USER_DATA_DIR` 设为项目内被 gitignore 的 `.dev-data/`（显式环境变量优先）。修正后，在未预先设置 `STARDRAFT_USER_DATA_DIR` 的情况下运行 `pnpm dev` 成功显示「星尘手稿」窗口并记录 `Library database opened`。把 `release/win-unpacked` 复制到 `%TEMP%` 的普通权限目录后，Playwright 不带 `--no-sandbox` 也能成功启动，说明该问题属于本运行器终端环境的权限上下文兼容性，不是项目目录或应用逻辑的问题；实际安装路径仍需人工验收。

---

## 二、自动化结果（本轮最终执行）

| 门控 | 命令 | 结果 |
|---|---|---|
| Node 侧类型检查 | `node node_modules/typescript/bin/tsc --noEmit -p tsconfig.node.json --composite false` | 退出 0 |
| Web 侧类型检查 | `node node_modules/typescript/bin/tsc --noEmit -p tsconfig.web.json --composite false` | 退出 0 |
| Lint | `node node_modules/eslint/bin/eslint.js .` | 退出 0，0 errors / 0 warnings |
| Vitest（单元+组件+集成） | `node node_modules/vitest/vitest.mjs run` | 10 个文件，72 / 72 通过 |
| 覆盖率 | `node node_modules/vitest/vitest.mjs run --coverage` | 通过；行覆盖率 98.12%，门槛 ≥80% |
| 构建 | `node node_modules/electron-vite/bin/electron-vite.js build` | 退出 0；三端产物输出到 `out/` |
| E2E | `node node_modules/@playwright/test/cli.js test` | 10 / 10 通过（23.3 s，1 worker） |
| Windows 安装包 | `node node_modules/electron-builder/cli.js --win nsis --x64`（`CSC_IDENTITY_AUTO_DISCOVERY=false`） | 退出 0；产物见 §五 |
| 打包产物启动冒烟 | Playwright `executablePath=release/win-unpacked/Stardraft.exe`，隔离 userData | 显示「我的作品」空态；`library.db` 已创建 |
| 开发启动冒烟 | `pnpm dev`（经 `scripts/dev.mjs`；本机 build 10.0.26300 自动启用 `--noSandbox`，开发数据默认写 `.dev-data/`，未手工设置环境变量） | 主窗口标题「星尘手稿」；日志 `Library database opened`；开发服务器 `http://localhost:5173/` |

> 修复 `baseUrl` 弃用提示后，Node/Web 两侧 `tsconfig` 均移除了 `baseUrl`，路径映射改为相对路径（`./src/...`）。最终类型检查无该报错。

### 2.1 覆盖率（V8，按 tech.md §9.3 范围）

| 范围 | 行覆盖率 |
|---|---|
| `src/core/` | 100% |
| `src/main/services/` | 98.63% |
| `src/main/ipc/`（envelope、handlers） | 100% |
| `src/main/db/`（client、repositories） | 90% |
| `src/shared/`（defaults、schemas） | 100% |
| **合计** | **98.12% 行 / 95.8% 语句 / 87.44% 分支 / 98.19% 函数** |

分文件：`document.ts`、`filename.ts`、`local-day.ts`、`progress.ts`、`txt-export.ts`、`word-count.ts`、`stats.ts`、`handlers.ts` 等为 100% 行；`repositories.ts` 93.33%；`settings.ts` 95.65%；`works.ts` 100%；`volumes.ts` 100%；`chapters.ts` 100%；`export.ts` 94.11%；`client.ts` 80%；`envelope.ts` 100%。未覆盖少量行是错误处理/边界分支（如 `client.ts` 的关闭回退、`repositories.ts` 的损坏内容分支、`settings.ts` 的 JSON 解析失败分支），不涉及当前已通过的用户路径。

### 2.2 Vitest 测试文件与数量

| 类型 | 文件 | 测试数 |
|---|---|---:|
| 单元 | `tests/unit/core.test.ts` | 17 |
| 单元 | `tests/unit/schemas.test.ts` | 9 |
| 组件（jsdom） | `tests/unit/renderer/ConfirmDialog.test.tsx` | 2 |
| 组件（jsdom） | `tests/unit/renderer/WorkFormDialog.test.tsx` | 2 |
| 集成 | `tests/integration/works.test.ts` | 6 |
| 集成 | `tests/integration/volumes.test.ts` | 7 |
| 集成 | `tests/integration/chapters.test.ts` | 14 |
| 集成 | `tests/integration/settings.test.ts` | 5 |
| 集成 | `tests/integration/export.test.ts` | 5 |
| 集成 | `tests/integration/handlers.test.ts` | 5 |
| **合计** | **10 个文件** | **72** |

新增的事务回滚用例用临时 SQLite `BEFORE UPDATE ON works` 触发器在写 `works` 时注入失败，断言章节标题、正文、`word_count`、`updated_at` 与 `daily_stats` 一同回滚，随后移除触发器再保存成功。测试钩子只存在于 `STARDRAFT_E2E=1`；正常启动/打包运行不挂载。

**本轮新增回归（2026-12-18，删除扣字数）：** 删除章节时在同一事务内从删除当日的今日新增扣除该章最后保存的正文字数；删除卷/作品时扣除其中全部章节字数；空章节不扣，跨日删除计入删除日并可为负，不回溯此前日期。集成用例覆盖章节跨日扣为负数、删除卷汇总扣除、删除作品汇总扣除与 IPC `worksDelete` 扣减；E2E 新增删除 3 字当前章后「全书 8→5、今日新增 +8→+5」及回退到剩余章节的断言。

### 2.3 E2E 用例（`tests/e2e/app.spec.ts`）

| # | 用户路径 | 结果 |
|---:|---|---|
| 1 | 空库 → 新建作品 → 输入中文章节标题与正文 → 自动保存 → 返回列表看到字数 → 重开作品读取内容 | 通过 |
| 2 | 作品表单空书名/非正目标字数校验 → 创建 → 编辑作品信息 → 取消删除 → 确认删除 | 通过 |
| 3 | 设置：主题深色（`nativeTheme.themeSource=dark`，背景令牌 `#161513`）、字号 18→22 及 CSS 变量、恢复默认排版、每日目标 2000、数据目录路径、关闭重开设置保留深色选择 | 通过 |
| 4 | 新建卷/章节、就地重命名、删除含 1 章的卷并回退当前章、删除章节、仅剩一个卷时删除项禁用并说明原因 | 通过 |
| 5 | TXT 导出：全选、包含卷标题、`第N章 原标题`；验证真实写出的 `.txt` 内容；导出失败显示内联错误且表单保留 | 通过 |
| 6 | 注入保存失败：状态保持「保存失败」、草稿仍在、再次注入后切换章节被阻止、重试成功后恢复保存并成功切换 | 通过 |
| 7 | 专注模式隐藏顶栏/侧栏/状态栏/工具条，保留保存状态与退出入口；Esc 恢复且内容不丢 | 通过 |
| 8 | 注入保存失败后关闭窗口：阻断对话框、初始焦点「重试」、取消关闭后窗口仍打开且未保存草稿仍保留 | 通过 |
| 9 | 用拖拽柄重排同卷章节，检查目录顺序持久化（新顺序来自返回的 work tree） | 通过 |
| 10 | 新建并保存两章（5 字 + 3 字）→ 删除当前 3 字章 → 全书 8→5、今日新增 +8→+5、本章与编辑内容回退到剩余 5 字章 | 通过 |

**测试钩子：** `failNextSave()`、`failNextExport()`、`setNextExportPath(path)` 仅在 `process.env.STARDRAFT_E2E === '1'` 时挂到 `globalThis.__stardraftTest`。导出 E2E 用 `setNextExportPath` 替代系统保存对话框，因此真实系统对话框的人工路径仍需验收。E2E 测试数据在测试结束后删除。

---

## 三、构建与打包

- `out/main/index.js`、`out/preload/index.js`、`out/renderer/index.html` + 带 hash 的 JS/CSS 生成成功。
- 生产 HTML 插入 CSP：`default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'none'; object-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'`。
- `release/win-unpacked/Stardraft.exe` 最终版本已通过 Playwright 启动冒烟，主界面加载成功且隔离 userData 下生成 `library.db`；`better-sqlite3` 原生模块与 `drizzle/` 迁移在打包态可用。
- 将 `release/win-unpacked` **复制到 `%TEMP%` 的正常 ACL 位置**后，未加 `--no-sandbox`/`--disable-gpu` 的启动也成功（标题「星尘手稿」、首屏可见）。工作区 `E:\workspace` 内的无参数启动失败已定位为环境 ACL/Electron 沙箱兼容问题，不是应用主进程逻辑失败。
- `electron-builder` 日志出现一次 `pnpm list --prod ...` 不可用回退到手动遍历 `node_modules` 的提示，但打包退出码 0；未签名（按 v0.1 计划）。

---

## 四、未覆盖风险与待人工验收

以下项目**没有**在本轮通过自动化或未能执行，不得在发布结论中当作已通过：

1. Windows 10 x64 安装、启动、基本写作 smoke（当前无 Win10 实机或 VM）。
2. NSIS 安装器实际安装、桌面/开始菜单快捷方式、卸载、重装后数据保留；本轮只验证 installer 生成与 unpacked 构建启动。
3. 微软拼音输入法候选阶段与 `compositionend` 后保存（`SaveController.setComposing()` 已实现，但需真实 IME）。
4. 工具栏加粗/斜体、`Ctrl+B`/`Ctrl+I`、撤销/重做、带格式 HTML 粘贴纯文本化、`Ctrl+S` 的独立 E2E。
5. 真实 Windows 系统主题切换（跟随系统）、125% 缩放和 Windows 10 的视觉检查；本轮只验证显式深色切换与字号 CSS 变量。
6. 真实系统保存对话框的取消/覆盖（自动化用 `STARDRAFT_E2E=1` 测试钩子替代）、「打开所在文件夹」的真实 OS 行为。
7. 窗口位置/大小/最大化重启恢复、屏幕外位置回退、单实例聚焦；实现存在但未有独立 E2E。
8. 卷拖拽 UI（服务层 `reorderVolumes` 已由集成测试覆盖；本章拖拽 E2E 已通过）、跨卷拖章拒绝的 UI 验证。
9. 关闭失败对话框的「重试成功后正常关闭」与「放弃未保存修改并关闭」两个完整分支；取消关闭分支已通过 E2E。
10. 导出范围复选框的部分选中/半选态与全选/清空的完整 UI 分支；该路径的纯核心/服务层已有自动化覆盖。
11. `%APPDATA%\Stardraft` 默认数据目录（本沙箱写入受限，测试用 `STARDRAFT_USER_DATA_DIR` 覆盖）；普通 Windows 用户环境未在本轮实测。
12. `pnpm dist:win` 作为单条脚本的端到端执行未在本运行器完成（PATH 缺 pnpm shim）；等价的 build + electron-builder CLI 已通过。

以上人工验收与补充自动化项记录于 [test-cases.md](./test-cases.md) §四。自动化覆盖率与 E2E 通过不替代这些验收。

---

## 五、产物

| 产物 | 路径 |
|---|---|
| NSIS 安装包（未签名） | `release/Stardraft-0.1.0-setup.exe`（136,430,769 字节） |
| NSIS blockmap | `release/Stardraft-0.1.0-setup.exe.blockmap` |
| 解包产物 | `release/win-unpacked/Stardraft.exe` |
| 覆盖率输出 | `coverage/`（V8，`json-summary` / text；不纳入提交） |
| E2E 失败追踪配置 | `test-results/`（不纳入提交；Playwright `trace: retain-on-failure`） |
