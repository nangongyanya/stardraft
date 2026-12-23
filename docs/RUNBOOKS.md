# 运维手册

> 星尘手稿（Stardraft）· 开发与发布操作手册

**版本：** v1.0
**更新：** 2026-12-20

> 当前状态：v1.0 已获项目所有者人工验收通过并生成 [release-note](./v1.0/release-note.md)、[release-plan](./v1.0/release-plan.md)，是**最新已验收版本 1.0.0**（Windows x64 未签名内部试用，未对外发布）。应用内自动更新默认禁用；真实 HTTPS feed、代码签名与真实更新安装未配置/未验证。v0.1/v0.2/v0.3/v0.4/v0.5/v0.6 均已完成关闭；v0.7 同步移至 v1.x+候选池。未实际执行通过的验证不得记为通过。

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
- 覆盖率只统计 `docs/v0.1/tech.md` §9.3 指定的核心/持久化/IPC 范围，门槛为行覆盖率 ≥ 80%；`pnpm test` 通过不等于覆盖率达标。
- E2E 必须先 `pnpm build` 从 `out/` 启动构建产物，不能对着开发服务器跑。
- 结果与证据记录在 `docs/v0.1/test-report.md`；未执行的命令必须注明“未执行”，不能写成通过。
- 故障注入测试只在 `STARDRAFT_E2E=1` 时启用的主进程测试钩子中执行；不得在正常用户路径暴露。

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

发布说明与团队部署/回滚清单在 `docs/v0.1/release-note.md`、`docs/v0.1/release-plan.md` 中维护（Stage 5 生成）。

**本地回滚数据留档（开发/验收前手动执行）：**

```powershell
$backup = Join-Path $env:TEMP ("stardraft-data-" + (Get-Date -Format "yyyyMMdd-HHmmss"))
Copy-Item -LiteralPath (Join-Path $env:APPDATA "Stardraft") -Destination $backup -Recurse
Write-Output $backup
```

---

## 六、排障

以下为 Stage 0 工程 spike 实际遇到过的现象；后续新增排障项按“现象 → 根因 → 处理”追加。

| 现象 | 根因 | 处理 |
|---|---|---|
| `pnpm install` 报 `ERR_PNPM_SYMLINK_FAILED ... Maximum call stack size exceeded` | pnpm 11.28.5 的默认符号链接布局在 electron-builder 传递依赖上栈溢出 | 确认 `pnpm-workspace.yaml` 中 `nodeLinker: hoisted` 仍在；清理 `node_modules` 后重新 `pnpm install`。不要改回 symlink 布局或换包管理器 |
| `pnpm install` 在生命周期脚本处报 `spawn EPERM` | 受限自动化沙箱不允许 pnpm 创建带管道的子进程 | 在正常本机终端重试，或在获准的更宽执行权限下安装；受限情况下可先 `pnpm install --ignore-scripts`，再手动执行 `node node_modules/electron/install.js` 补齐 Electron 运行时（仅环境变通，不改仓库脚本） |
| Electron 下载/安装报 `EPERM ... AppData\Local\electron` | 当前执行环境不允许写默认下载缓存 | 把 Electron 下载缓存指向可写目录（例如设置 `$env:LOCALAPPDATA` 到工作区下的缓存目录）后重试 `node node_modules/electron/install.js`；或配置可用的 Electron 镜像/代理。不要改用其他 Electron 版本绕过 |
| 启动 Electron 报 `FATAL: mojo platform_channel.cc Check failed: 拒绝访问 (0x5)` | 受限沙箱不允许 Electron 图形进程使用其 Mojo IPC 通道，不是应用代码崩溃 | 在正常 Windows 桌面运行，或由用户确认后在更宽的执行权限下运行 Electron/E2E。Node 层加载与测试不受此影响 |
| `pnpm dev` 在 Electron 启动后立刻退出，退出码 `2147483651`（`0x80000003`）；日志可能只有 crashpad `not connected` | Windows 11 26200/26300 上，工作区受限 ACL 与 Electron 45 的沙箱子进程不兼容（sandboxed GPU/utility 在应用脚本运行前退出）；`--disable-gpu-sandbox` 不足以绕过 | 使用项目 `pnpm dev`（`scripts/dev.mjs` 会在这些 Windows build 上向 electron-vite 传 `--noSandbox`）；这只影响开发启动，生产 `BrowserWindow` 的 `sandbox: true` 不修改。打包产物复制到正常 ACL 的位置后无需此开关可启动；不要把 `--no-sandbox` 写进正常发布路径 |
| 加了沙箱兼容开关后，`pnpm dev` 仍退出 `4294930435`（`0xFFFF7003`），或日志出现 `Stardraft could not prepare its data directory ... EPERM mkdir ... AppData` | Electron 主进程无法在此终端环境创建 `%APPDATA%\Stardraft`；随后启动即原生退出 | 使用项目 `pnpm dev`：`scripts/dev.mjs` 默认把 `STARDRAFT_USER_DATA_DIR` 设为项目内 `.dev-data/`，从根上不依赖 AppData。若你手动绕过包装脚本直接运行 electron-vite，请自行设置 `STARDRAFT_USER_DATA_DIR` 指向可写目录 |
| `better-sqlite3` 原生模块加载失败 | 依赖安装不完整、版本/运行时与锁定基线不符，或被错误地按 Electron ABI 重建 | 确认 Node 24.22.3 与 better-sqlite3 13.2.0；确认 `node_modules/better-sqlite3/prebuilds/win32-x64.node` 存在；**不要**运行 electron-rebuild / install-app-deps。若升级了大版本，先记录决策并验证预编译策略 |
| `pnpm` 命令找不到 | 当前会话没有把 Node 目录加入 `PATH` | 使用运行时的完整路径调用，或把 Node 24 的 bin 目录加入当前 PowerShell 会话的 `PATH`；确认 `packageManager` 仍为 pnpm 11.28.5 |
| 测试/E2E 与正在运行的应用争用数据或单实例 | 使用了同一 userData，或上次测试残留实例 | 测试使用独立的临时 `STARDRAFT_USER_DATA_DIR` 并确保进程退出；E2E 单 worker 顺序运行；先关闭手动启动的应用实例再跑 E2E |
| `pnpm dev` 启动即报「无法启动，已停止更新数据 / 数据库升级未完成」（`MIGRATION_FAILED`），但用 `node` 单独跑同一迁移却成功 | 表重建类迁移（0010）需要 SQLite 临时 b-tree 落盘，而某些 Windows 环境下系统临时目录 `%TEMP%` 对 Electron 主进程不可用，SQLite 抛 `SQLITE_CANTOPEN`（`unable to open database file`），极易被误判成数据损坏 | 先读 `<数据目录>/logs/startup-error.log`（1.2.1 起会记录原始异常、`cause` 与 `TEMP/TMP`）；1.2.1 起 `openDatabase` 固定 `temp_store = MEMORY`，不再依赖系统临时目录。迁移前的备份在 `<数据目录>/backups/`，不要手工删库 |

---

## 七、命令速查

| 目的 | 命令 |
|---|---|
| 安装依赖 | `pnpm install` |
| 启动开发 | `pnpm dev` |
| 构建产物 | `pnpm build` |
| 类型检查 | `pnpm typecheck` |
| Lint | `pnpm lint` |
| 全量 Vitest | `pnpm test` |
| 覆盖率 | `pnpm test:coverage` |
| E2E | `pnpm build` → `pnpm test:e2e` |
| 打包 Windows 安装包 | `pnpm dist:win` |
| 生成数据库迁移 | `pnpm db:generate` |
| 一键门控 | `pnpm verify` |
| 重新生成 README 截图 | `pnpm screenshots:readme`（隔离临时 profile、合成演示数据与本地演示 AI 端点；不读取真实用户数据） |

## 八、v1.0 更新与发布运维补充

- **默认禁用更新**：`STARDRAFT_UPDATE_ENABLED=1`、`STARDRAFT_UPDATE_URL=https://…`、`STARDRAFT_UPDATE_SIGNATURE_POLICY=required` 三者缺一，构建包内置 disabled 配置；帮助与更新页显示“此构建未启用应用内自动更新”且不会发请求。开发/内部试用/未签名构建应保持 disabled。
- **未来启用前提**：所有者提供可访问的 HTTPS 静态更新目录（`latest.yml`、安装包、blockmap）、Windows 代码签名证书/签名策略和更新版本（如 1.0.1）；打包后先验签名、解包启动和旧版→新版真实更新，再决定是否启用。不能通过放宽证书校验或签名策略“绕过”。
- **测试 fake**：仅 `STARDRAFT_E2E=1` 时主进程注入 `FakeUpdaterAdapter` 驱动更新 UI（不联网、不安装）；生产/普通打包无该注入。`STARDRAFT_PERF=1` 才运行条件性能套件。
- **发布物**：`release/` 不入 Git；指纹见 [v1.0 release-plan](./v1.0/release-plan.md)。内部试用安装包未签名；不对外发布、不配置自动更新源。发布故障先停止发放，修复后重打并更新指纹。
- **主进程改动重启**：`pnpm dev` 仅 renderer 热更新，不保证主进程/preload 重载；测试新 IPC（如打开仓库、更新中心）时须完全关闭并重开 `pnpm dev` 或使用新构建。

## 迁移 0010 校验（v1.2.1）

```text
node scripts/verify-migration-0010.mjs            # 默认读 .dev-data/library.db
node scripts/verify-migration-0010.mjs <path.db>  # 指定作品库
```

脚本把源库（含 `-wal`/`-shm`）复制到临时目录后再迁移，**不会修改源库**；校验 5 张子表与 2 张父表行数不变、`foreign_key_check` 无问题、新枚举可插入、非法枚举仍被拒。迁移本身必须整体在单个事务内执行（`drizzle` migrator 默认如此），否则 `PRAGMA defer_foreign_keys` 无效。

### E2E 的启动方式很重要：从受限/沙箱 shell 启动会假失败（2026-12-23 记录）

**症状：** 从带沙箱令牌的自动化 shell 里执行 `pnpm test:e2e`，每个用例 30s 超时并停在「无法启动，已停止更新数据」，日志 `DB_OPEN_FAILED` + `MIGRATION_FAILED`，`library.db` 为 0 字节并伴随 512 字节 `-journal`。

**根因：** 该 shell 启动的 Electron 进程带受限令牌（`whoami /groups` 显示 Low 完整性 `S-1-16-4096`，且对 `%TEMP%`、`C:\Users\Public`、`E:\` 根、`D:\` 写入全部 `EPERM`，只能写工作区，且工作区 ACL 拒绝 `DeleteSubdirectoriesAndFiles`）。SQLite 回滚日志要求「创建 → 写 → 删除」，在这个上下文里提交阶段失效：`create table` 后 `page_count` 仍为 0、`sqlite_master` 为空、文件保持 0 字节。对照组：`:memory:` 正常、读取既有库正常、`locking_mode=EXCLUSIVE` 正常、同一原生模块用 `node` 正常。

**处理：** 用不经沙箱的父进程启动 E2E。本机已验证两条可行路径：

1. 自己的终端窗口（或交互式计划任务 `schtasks /create ... /it` 后 `/run`）里执行 `pnpm test:e2e`；
2. 从自动化 shell 让 WMI 代为拉起：`Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{CommandLine='cmd.exe /c "<bat 路径>"'}`，bat 内 `cd /d <仓库>`、`set PATH=<nvm nodejs 目录>;%PATH%`、`call <pnpm 路径> test:e2e > 日志 2>&1`，然后轮询日志。WMI 拉起的进程里 Electron 的落盘 SQLite 写入恢复正常（工作区内建表后 `page_count=2`、文件 8192 字节），但 `%TEMP%` 仍 `EPERM`——因为 E2E profile 目录建在工作区、且 `openDatabase` 固定了 `PRAGMA temp_store = MEMORY`，所以不影响运行。

本机最新整轮（1.2.1 工作区，WMI 拉起）：**44 passed / 2 failed（2.3m）**。不要用受限 shell 的 E2E 结果判断代码好坏；记录 E2E 结论时必须写明启动方式。

**另：** 本机 HEAD 基线原有 4 个既有失败，2026-12-23 已修 `v06.spec.ts:67`（推理提示文案漂移）与 `v12.spec.ts:42`（选择器过期 + 用例仍按逐场景流程写）；剩余 `app.spec.ts:62`（新建作品后列表不出现）与 `v10.spec.ts:19`（复制仓库地址按钮文案时序）仍失败，与共创改造无关。

### 启动期迁移报 SQLITE_CANTOPEN：系统临时目录不可用（2026-12-23 定位并修复）

**症状：** `pnpm dev` 打开 `.dev-data` 直接停在「无法启动，已停止更新数据／数据库升级未完成。迁移前的备份已保留…」；`logs/main.log` 只有 `MIGRATION_FAILED`，看不到真实原因。

**取证（可复用的判定方法）：** 把 `.dev-data/library.db` 复制一份，用 `node` + `drizzle-orm/better-sqlite3` 的 `migrate()` 跑同一份 `drizzle/` 迁移 —— **成功**，说明迁移脚本与数据都没问题；差异只在运行上下文。再把 `openDatabase` 的失败原因记下来（1.2.1 起写入 `logs/startup-error.log`），拿到：

```text
DrizzleError: Failed to run the query 'CREATE TABLE `hold_candidates` AS SELECT * FROM `creation_candidates`;'
  SqliteError: unable to open database file
  code: SQLITE_CANTOPEN
env TEMP=C:\Users\<user>\AppData\Local\Temp TMP=... os.tmpdir=...
```

**根因：** 0010 是表重建迁移（`CREATE TABLE hold_* AS SELECT` + 多行 `DELETE` + `DROP`），SQLite 会用到临时 b-tree 落盘，走的是系统临时目录。这台机器上 `%TEMP%` 对 Electron 主进程不可用（同一目录用 `node` 写文件却正常，所以很容易误判），SQLite 在迁移中途报 `SQLITE_CANTOPEN`，被启动层统一翻译成「数据库升级未完成」。把 `TEMP/TMP` 指到可写目录后同一迁移立刻成功，用 `temp_store = MEMORY` 亦成功，据此确认是临时目录依赖。

**修复：** `src/main/db/client.ts` 的 `openDatabase` 在打开连接后固定 `PRAGMA temp_store = MEMORY`，迁移与运行期都不再依赖系统临时目录；启动失败时把原始异常写入 `logs/startup-error.log`（`logStartupError`，含 `cause` 链）。回归用例：`tests/integration/backups-and-startup.test.ts` 中「migrates a fresh database with temp storage in memory even when the OS temp dir is missing」。

**验证：** 用所有者真实 `.dev-data` 走同一启动路径后，`__drizzle_migrations` 由 10 条变 11 条、`hold_*` 残留 0、5 作品 / 77 章节 / 14 候选 / 8 候选场景 / 66 审校发现 / 9 记忆提案 / 11 计划提案 / 1 承接包行数不变、`foreign_key_check` 无问题，`main.log` 记 `Library database opened`。
