# 运维手册

> 星尘手稿（Stardraft）· 开发与发布操作手册

**性质：** 长期有效文档，随环境与工具链变化同步；版本状态见 [progress](./misc/progress.md)。

> 应用内自动更新在所有构建中默认禁用；真实 HTTPS feed、代码签名与真实升级安装从未配置或验证。未实际执行通过的验证不得记为通过。


---

## 一、环境要求

| 项 | 版本/要求 |
|---|---|
| 运行时 | Node.js 24 LTS（最低 24.15；当前使用 v24.22.3，见 `.node-version`） |
| 包管理器 | pnpm 11.28.5（`packageManager` 字段锁定）；仓库固定 `nodeLinker: hoisted` |
| 桌面运行时 | Electron 45.8.2（由根 `postinstall` 运行 `node node_modules/electron/install.js` 下载） |
| 外部依赖 | v0.1 不需要数据库服务器、账号或任何外部服务；不需要 `.env` 或 API Key |
| 操作系统 | Windows 10/11 x64；当前开发/验证环境为 Windows 11 x64 |
| 图形环境 | E2E 与窗口验证需要可用的 Windows 桌面会话及 Electron 图形进程权限 |

- 所有命令从仓库根目录执行（Windows PowerShell）。
- 如果终端找不到 `node`/`pnpm`，先使用运行时的绝对路径，或把 Node 目录加入当前会话的 `PATH`，再执行以下命令。
- v0.1 依赖已锁定在 `package.json` 与 `pnpm-lock.yaml`；不要在本版本中顺手升级 Electron、React、TipTap、TypeScript 或 SQLite。

---

## 二、首次搭建

```powershell
pnpm install
pnpm typecheck
pnpm test
```

1. `pnpm install` 按 `pnpm-lock.yaml` 安装依赖。`pnpm-workspace.yaml` 固定了 `nodeLinker: hoisted`，并通过 `allowBuilds` 放行 `esbuild`、`electron-winstaller` 的构建脚本。
2. 根 `postinstall` 运行 `node node_modules/electron/install.js`，把 Electron 45.8.2 运行时下载到 `node_modules/electron/dist/`。如果 Electron 运行时已存在，脚本直接退出。
3. 不需要初始化数据库：首次启动应用时，主进程会在 userData 目录创建 `library.db` 并执行 Drizzle 迁移。
4. 不需要配置环境变量。开发启动会自动用项目内 `.dev-data/` 作为 Electron 的 userData（已 gitignore，可由 `STARDRAFT_USER_DATA_DIR` 覆盖）；打包应用默认使用 `%APPDATA%\Stardraft`。`STARDRAFT_USER_DATA_DIR` 不是面向用户的功能。

**首次安装自检：**

```powershell
Test-Path node_modules\electron\dist\electron.exe
Test-Path node_modules\better-sqlite3\prebuilds\win32-x64.node
```

两者都应为 `True`。better-sqlite3 13.2.0 自带 Node-API 预编译，**不需要**、也**不要**运行 `electron-rebuild` 或 `electron-builder install-app-deps`。

> 在受限的自动化沙箱中，依赖下载缓存或 pnpm 生命周期子进程可能需要更宽的执行权限；见 §六 排障。日常本机开发无需这些变通。

---

## 三、本地开发

| 场景 | 命令 | 说明 |
|---|---|---|
| 启动开发环境 | `pnpm dev` | `scripts/dev.mjs` 调用 electron-vite 启动 Vite 渲染 dev server 与 Electron 主进程；Windows build ≥ 26200 会提示并启用 Electron 沙箱兼容开关；开发数据写入项目内 `.dev-data/`，见 §六 |
| 构建（不打包） | `pnpm build` | 产出 `out/main`、`out/preload`、`out/renderer` |
| 生成 schema 迁移 | `pnpm db:generate` | 修改 `src/main/db/schema.ts` 后运行；生成的 SQL 在 `drizzle/`，需提交评审 |
| 监听单元测试 | `pnpm test:watch` | Vitest watch 模式 |

- v0.1 没有后端服务、没有数据库端口、没有需要单独启动的进程。
- 数据目录默认是 `%APPDATA%\Stardraft\`；开发与 E2E 测试不能拿真实用户数据目录做破坏性测试。
- 若改了 `src/main/db/schema.ts`：重新运行 `pnpm db:generate`，检查生成的迁移 SQL；启动开发环境时由 Drizzle migrator 在事务中执行。不要手写 `CREATE TABLE IF NOT EXISTS` 绕过迁移。
- 修改 Electron 窗口/CSP 等主进程代码后，需要重新启动 `pnpm dev`；只改渲染层时由 electron-vite HMR 处理。

---

## 四、构建与测试

| 场景 | 命令 | 备注 |
|---|---|---|
| 类型检查 | `pnpm typecheck` | Node 侧与 Web 侧分别 `tsc --noEmit` |
| Lint | `pnpm lint` | ESLint flat config |
| 格式检查（辅助） | `pnpm format:check` | 非交付门控 |
| 构建 | `pnpm build` | electron-vite 三端产物 |
| 单元测试 | `pnpm test:unit` | `tests/unit/`；含 `tests/unit/renderer/` 组件测试 |
| 纯组件测试 | `pnpm test:component` | 只运行 `tests/unit/renderer/`（jsdom + RTL） |
| 集成测试 | `pnpm test:integration` | 临时 SQLite 文件 + 真实 services/migrations；不启动 BrowserWindow |
| 全部 Vitest | `pnpm test` | 单元 + 组件 + 集成；一次 run |
| 覆盖率 | `pnpm test:coverage` | V8 行覆盖率；门槛与范围见 `docs/specs/TEST_STANDARDS.md` |
| E2E | `pnpm build` 然后 `pnpm test:e2e` | Playwright 启动 Electron；单 worker；使用临时 `STARDRAFT_USER_DATA_DIR` |
| 一键门控 | `pnpm verify` | typecheck → lint → test → test:e2e（需要可用桌面会话） |
| 打包 Windows 安装包 | `pnpm dist:win` | 先 build，再 electron-builder 生成 NSIS 安装包；产物在 `release/` |

- 测试分层、BDD/TDD 要求、覆盖率口径与隔离方式以 [TEST_STANDARDS.md](specs/TEST_STANDARDS.md) 为准。
- 覆盖率只统计 `docs/archive/v0.1/tech.md` §9.3 指定的核心/持久化/IPC 范围，门槛为行覆盖率 ≥ 80%；`pnpm test` 通过不等于覆盖率达标。
- E2E 必须先 `pnpm build` 从 `out/` 启动构建产物，不能对着开发服务器跑。
- **改过主进程 / preload / shared 代码后必须重新 `pnpm build` 再跑 E2E**：Playwright 启动的是 `out/main/index.js`，忘记 build 会跑到旧逻辑并得出错误结论。
- 结果与证据记录在 `docs/archive/v0.1/test-report.md`；未执行的命令必须注明“未执行”，不能写成通过。
- 故障注入测试只在 `STARDRAFT_E2E=1` 时启用的主进程测试钩子中执行；不得在正常用户路径暴露。

**迁移 0011（`writing_sessions`）校验**：启动一次 `pnpm dev` 后在 `.dev-data/library.db` 上执行

```text
sqlite3 .dev-data/library.db "select count(*) from writing_sessions;"
sqlite3 .dev-data/library.db "select day, effective_seconds, net_chars from writing_sessions order by started_at desc limit 5;"
sqlite3 .dev-data/library.db "pragma foreign_key_check;"
```

写入正文 ≥ 1 分钟后应出现行，`foreign_key_check` 无输出。集成测试 `tests/integration/v16-rhythm-runtime.test.ts` 覆盖同一路径。

---

## 五、构建发布与回滚

v0.1 是内部试用版：不发布到服务器、不配置自动更新、不做代码签名。

| 项 | 说明 |
|---|---|
| 目标环境 | Windows 10/11 x64（当前实机验证为 Windows 11 x64） |
| 发布方式 | `pnpm dist:win` 产出 NSIS 安装包 `release/Stardraft-0.1.0-setup.exe` |
| 发布前门控 | typecheck / lint / test / test:coverage / build / test:e2e 全通过；测试报告达标；PRD 验收项逐条核对 |
| 安装验证 | Windows 11 安装、启动、基本写作、导出、卸载后重装数据保留；Windows 10 x64 实机或 VM 做安装/启动/基本写作 smoke |
| 回滚方式 | v0.1 内部版本没有自动更新；直接用上一份安装包覆盖安装。迁移为 forward-only，若已升级到更新 schema，不保证旧版能打开数据库，所以测试升级前先复制整个 `%APPDATA%\Stardraft` 数据目录 |
| 签名/安全提示 | 安装包未签名，Windows SmartScreen 可能提示；在 release-plan 记录为已知项 |
| 数据目录 | `%APPDATA%\Stardraft`（可在应用的“数据与关于”中打开）；卸载不删除该目录 |

发布说明与团队部署/回滚清单在 `docs/archive/v0.1/release-note.md`、`docs/archive/v0.1/release-plan.md` 中维护（Stage 5 生成）。

**本地回滚数据留档（开发/验收前手动执行）：**

```powershell
$backup = Join-Path $env:TEMP ("stardraft-data-" + (Get-Date -Format "yyyyMMdd-HHmmss"))
Copy-Item -LiteralPath (Join-Path $env:APPDATA "Stardraft") -Destination $backup -Recurse
Write-Output $backup
```

---

## 六、排障

按「现象 → 根因 → 处理」追加，只保留仍会遇到的项。

| 现象 | 根因 | 处理 |
|---|---|---|
| `pnpm install` 报 `ERR_PNPM_SYMLINK_FAILED ... Maximum call stack size exceeded` | pnpm 默认符号链接布局在 electron-builder 传递依赖上栈溢出 | 确认 `pnpm-workspace.yaml` 的 `nodeLinker: hoisted` 仍在；清 `node_modules` 重装。不要改回 symlink 布局或换包管理器 |
| `better-sqlite3` 原生模块加载失败 | 安装不完整、版本不符，或被错误地按 Electron ABI 重建 | 确认 Node 24.22.3 + better-sqlite3 13.2.0，`node_modules/better-sqlite3/prebuilds/win32-x64.node` 存在；不要跑 electron-rebuild / install-app-deps |
| `pnpm` 命令找不到 | 当前会话没把 Node 目录加进 `PATH` | 用完整路径调用，或把 Node 24 的 bin 加进本次 PowerShell 会话的 `PATH` |
| 测试/E2E 与正在运行的应用争用数据或单实例 | 共用 userData，或上次测试残留实例 | 测试用独立 `STARDRAFT_USER_DATA_DIR`；E2E 单 worker 顺序运行；先关掉手动启动的应用 |
| 启动即报「无法启动，已停止更新数据 / 数据库升级未完成」 | 迁移失败，真实原因被启动层统一翻译 | 读 `<数据目录>/logs/startup-error.log`；迁移前备份在 `<数据目录>/backups/`，不要手工删库。见 §8.2 |
| 在受限/沙箱 shell 里 `pnpm dev` 或 `pnpm test:e2e` 必然失败（`EPERM`、mojo `拒绝访问`、退出码 `0x80000003`/`0xFFFF7003`、E2E 全部 30s 超时） | 沙箱令牌下 Electron 的 Mojo IPC、AppData 写入与 SQLite 日志提交都不可用，不是代码缺陷 | 换到正常终端，或由 WMI 拉起 `cmd` 执行；见 §8.1 |
| Electron 进程内建库「静默失效」：`library.db` 恒为 0 字节、`sqlite_master` 查不到表、`exec('create table …')` 不抛错也不生效 | 本机 E 盘 + Electron 运行时组合下的写盘异常（同一代码用系统 `node` 走 E 盘正常，用仓库自带 `electron.exe` 亦复现），与应用代码无关 | 把数据目录放到 C 盘（`STARDRAFT_USER_DATA_DIR` 指到 `%LOCALAPPDATA%` 下）复验；打包产物的冒烟同理，别在 E 盘验。见 [v1.5 release-plan](../v1.5/release-plan.md) §二 |

---

## 七、命令速查

| 目的 | 命令 |
|---|---|
| 安装依赖 | `pnpm install` |
| 启动开发 | `pnpm dev` |
| 构建产物 | `pnpm build` |
| 类型检查 | `pnpm typecheck` |
| Lint | `pnpm lint` |
| 格式检查 | `pnpm format:check` |
| 全量 Vitest | `pnpm test` |
| 覆盖率 | `pnpm test:coverage` |
| E2E | `pnpm build` → `pnpm test:e2e`（须非沙箱父进程，见 §8.1） |
| 打包 Windows 安装包 | `pnpm dist:win` |
| 生成数据库迁移 | `pnpm db:generate` |
| 一键门控 | `pnpm verify` |
| 重新生成 README 截图 | `pnpm screenshots:readme`（隔离临时 profile、合成演示数据与本地演示 AI 端点；不读真实用户数据） |

---

## 八、两个必知陷阱

### 8.1 E2E 必须在非沙箱父进程下跑

**症状：** 受限 shell 下每个用例 30s 超时并停在「无法启动，已停止更新数据」，日志 `DB_OPEN_FAILED` + `MIGRATION_FAILED`，`library.db` 为 0 字节。

**根因：** 受限令牌（Low 完整性）下 SQLite 回滚日志要求的「创建 → 写 → 删除」在提交阶段失效。

**处理：** 用自己的终端（或 `/it` 交互式计划任务）直接跑 `pnpm test:e2e`；或从自动化 shell 用 WMI 代为拉起 `cmd` 批处理（`Invoke-CimMethod Win32_Process.Create`，批处理内 `cd /d <仓库>`、前置 Node PATH、把输出重定向到日志），再轮询日志。**记录 E2E 结论时必须写明启动方式**，否则结论无效。

### 8.2 启动期迁移报 `SQLITE_CANTOPEN`

**症状：** `pnpm dev` 停在「数据库升级未完成」，`logs/main.log` 只有 `MIGRATION_FAILED`。

**根因：** 表重建迁移（如 0010 的 `CREATE TABLE hold_* AS SELECT`）需要 SQLite 临时 b-tree 落盘，而本机 `%TEMP%` 对 Electron 主进程不可用；同一迁移用 `node` 跑却成功，极易被误判为数据损坏。

**修复：** `src/main/db/client.ts` 的 `openDatabase` 固定 `PRAGMA temp_store = MEMORY`；启动失败时把原始异常（含 `cause` 链）写入 `logs/startup-error.log`。回归用例：`tests/integration/backups-and-startup.test.ts`。

---

## 九、更新运维（默认禁用）

- 三个环境变量缺一即内置 disabled：`STARDRAFT_UPDATE_ENABLED=1`、`STARDRAFT_UPDATE_URL=https://…`、`STARDRAFT_UPDATE_SIGNATURE_POLICY=required`；帮助与更新页显示「此构建未启用应用内自动更新」且不发请求。
- 启用前提：可访问的 HTTPS 静态更新目录（`latest.yml`、安装包、blockmap）、Windows 代码签名、真实旧版→新版升级验证。不得通过放宽证书校验或签名策略绕过。
- 仅 `STARDRAFT_E2E=1` 时注入 `FakeUpdaterAdapter`（不联网、不安装）；`STARDRAFT_PERF=1` 才跑条件性能套件。
- `release/` 不入 Git；`pnpm dev` 只热更新 renderer，改动主进程/preload 须完全重启。
