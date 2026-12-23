# v0.1 技术方案 — 能写

> 星尘手稿（Stardraft）· v0.1 技术设计与实现契约

**版本：** v0.1  
**更新：** 2026-12-18  
**阶段：** Stage 3 — 技术方案  
**状态：** 已评审通过（2026-12-18，Rimon）

**输入：** [PRD](./prd.md) · [交互与界面设计](./design.md) · [ARCHITECTURE](../../ARCHITECTURE.md) · [TECH_STACK](../../specs/TECH_STACK.md) · [版本计划](../../misc/task-plan.md)

> 本文定义 v0.1 的实现边界、依赖版本、数据模型、IPC 契约、核心流程与验证方式。**不新增产品需求**；与 PRD/design 冲突时以 PRD 为准，并回到人工确认流程。评审通过前不写实现代码。

---

## 一、目标与不可变约束

### 1.1 本版交付

- 可安装、可离线运行的 Windows v0.1 应用（`0.1.0`，内部试用）。
- 源码、迁移 SQL、自动化测试、测试报告与发布文档。
- 实现范围严格等于 [PRD](./prd.md)；交付前通过 PRD NFR-06 的四条命令并达到覆盖率门控。

### 1.2 不可变约束

1. **主进程是唯一数据写入者。** 渲染进程不直接访问 SQLite、文件系统、Node API 或网络；所有数据经类型化 IPC 进出。
2. **本地优先。** v0.1 不引入任何自建服务端、账号、遥测、崩溃上报或自动更新；生产构建的渲染进程 CSP 禁止网络连接。
3. **唯一真源。** 作品、卷、章、设置、每日净增只存在 SQLite 中；章节正文以 ProseMirror JSON 落库；渲染进程不持久化业务副本。
4. **不静默丢稿。** 自动保存、强制 flush、保存失败阻断关闭、事务原子性是本版最高优先级，优先于任何 UI 打磨。
5. **口径单一。** 字数、今日净增、进度百分比只在 `src/core/` 实现一次，界面与导出共用，不允许第二套公式。
6. **不扩大范围。** 不实现 v0.2+ 的快照、回收站、备份、导入、搜索、AI、同步等功能；不预建它们的表、接口或依赖。
7. **类型安全。** TypeScript `strict`；禁止 `as any`、`@ts-ignore`、`@ts-expect-error`。新依赖必须有 TECH_STACK 决策记录。

---

## 二、工程基线

### 2.1 运行时与产品信息

| 项 | 锁定值 |
|---|---|
| 开发运行时 | Node.js v24.22.3 LTS（`engines.node: ">=24.15.0 <25"`；仓库带 `.node-version` = `24.22.3`） |
| 包管理 | pnpm 11.28.5（`packageManager: "pnpm@11.28.5"`，提交 `pnpm-lock.yaml`） |
| 桌面框架 | Electron 45.8.2（2026-12-18 取自 npm registry 的 latest；主进程使用 Electron 内置 Node） |
| 应用版本 | `0.1.0`（package.json 与设置中显示的版本号同源） |
| 产品名 / 应用 ID | `星尘手稿` / `com.stardraft.app`（Windows AppUserModelID 同值） |
| 可执行名 / 安装包名 | `Stardraft` / `Stardraft-0.1.0-setup.exe`（electron-builder artifactName） |
| 开发平台 | Windows 11 x64（当前环境）；目标平台 Windows 10/11 x64 |
| 模块格式 | 主进程与 preload 由 electron-vite 输出 CommonJS 到 `out/`；渲染进程为 ESM；不设 `"type":"module"` |

> 工具链最低 Node 为 24.15，是因为锁定的 jsdom 31/Vitest 5 需要当前受支持版本；Node 22 不再作为验收基线。

### 2.2 依赖版本锁定（2026-12-18）

全部使用**精确版本（无 `^`/`~`）**；实际安装结果以 `pnpm-lock.yaml` 为准。

**运行时依赖（dependencies）**

| 包 | 版本 | 用途 |
|---|---|---|
| `react` / `react-dom` | 19.3.1 / 19.3.1 | 渲染层 |
| `zustand` / `immer` | 5.1.0 / 11.2.15 | 界面状态与树形数据更新 |
| `zod` | 4.6.7 | IPC 边界、表单与内容校验（共享 schema） |
| `@tiptap/react`、`@tiptap/starter-kit`、`@tiptap/pm`、`@tiptap/core`、`@tiptap/extensions` | 3.35.2（全部同版） | 编辑器；`@tiptap/extensions` 提供 Placeholder |
| `better-sqlite3` | 13.2.0 | 主进程 SQLite 驱动 |
| `drizzle-orm` | 0.45.4 | schema、查询与事务 |
| `@dnd-kit/core`、`@dnd-kit/sortable`、`@dnd-kit/utilities` | 6.3.1 / 10.0.0 / 3.2.2 | 目录拖拽排序 |
| `lucide-react` | 1.94.0 | 统一线性图标 |
| `electron-log` | 5.4.4 | 本地技术日志 |
| `@radix-ui/react-dialog` | 1.3.6 | 模态对话框 |
| `@radix-ui/react-alert-dialog` | 1.2.6 | 危险确认 |
| `@radix-ui/react-tabs` | 1.2.6 | 设置标签页 |
| `@radix-ui/react-dropdown-menu` | 2.3.1 | 行内 `⋯` 菜单 |
| `@radix-ui/react-tooltip` | 1.5.1 | 图标提示 |
| `@radix-ui/react-checkbox` | 1.4.6 | 导出范围选择（含半选） |
| `@radix-ui/react-radio-group` | 1.5.6 | 标题格式选择 |
| `@radix-ui/react-slider` | 1.7.1 | 排版滑块 |
| `@radix-ui/react-select` | 2.5.1 | 字体下拉 |
| `@radix-ui/react-toast` | 1.3.6 | 右下角低风险反馈 |

**开发依赖（devDependencies）**

| 包 | 版本 | 用途 |
|---|---|---|
| `electron` | 45.8.2 | 开发运行时 |
| `electron-vite` / `vite` / `@vitejs/plugin-react` | 6.0.0 / 8.4.4 / 6.3.1 | 构建与 React 插件 |
| `electron-builder` | 26.18.0 | Windows NSIS 打包 |
| `typescript` | 5.9.3 | 编译器 |
| `@types/node` / `@types/react` / `@types/react-dom` / `@types/better-sqlite3` | 24.19.5 / 19.3.4 / 19.3.0 / 9.6.0 | 类型定义 |
| `tailwindcss` / `@tailwindcss/vite` | 4.3.5 / 4.3.5 | 样式 |
| `drizzle-kit` | 0.31.11 | 迁移生成 |
| `vitest` / `@vitest/coverage-v8` | 5.1.2 / 5.1.2 | 单元/集成测试与行覆盖率 |
| `jsdom` | 31.3.0 | 组件测试环境 |
| `@testing-library/react` / `@testing-library/user-event` / `@testing-library/jest-dom` | 16.3.3 / 14.6.15 / 8.0.0 | 组件测试 |
| `@playwright/test` | 1.66.1 | Electron E2E |
| `eslint` / `@eslint/js` / `typescript-eslint` | 10.17.0 / 10.0.1 / 8.76.0 | lint |
| `eslint-plugin-react-hooks` / `eslint-config-prettier` | 7.1.1 / 10.2.0 | React Hooks lint / 关闭与 Prettier 冲突的规则 |
| `prettier` | 3.10.3 | 格式化 |
| `globals` | 17.15.0 | ESLint 全局变量定义 |

**版本取舍：**

- **TypeScript 锁 5.9.3，不用 npm latest（7.1.2）。** `typescript-eslint@8.76.0` 的 peer 明确要求 `typescript >=4.8.4 <6.1.0`；升级 TS 会破坏类型感知 lint。等工具链支持后再评估（需在 TECH_STACK 留记录）。
- **不引入 `eslint-plugin-react`。** 它当前的 peer 不支持 ESLint 10；仅使用 `eslint-plugin-react-hooks` + `typescript-eslint`。
- **pnpm 链接器（Stage 0 实测修正，2026-12-18）。** pnpm 11.28.5 的默认可变符号链接布局在本机安装 electron-builder 传递依赖时触发 `ERR_PNPM_SYMLINK_FAILED: Maximum call stack size exceeded`；在 `pnpm-workspace.yaml` 固定 `nodeLinker: hoisted` 后安装成功。该文件只承载 pnpm 设置，不声明 workspace packages。文件还包含 pnpm 自动生成的 `minimumReleaseAgeExclude` 以及本次明确放行的构建脚本：`allowBuilds: { esbuild: true, electron-winstaller: true }`。
- **Electron 下载。** Electron 45.8.2 的包本身没有 install/postinstall 脚本；根 `postinstall` 使用 `node node_modules/electron/install.js`（等价于官方 `install-electron`）以下载并解压桌面运行时，已安装时直接退出。构建机需可访问 Electron 下载源；受限环境可把下载缓存指向可写目录，不改依赖版本。
- **better-sqlite3 无需重建（Stage 0 实测修正，2026-12-18）。** 13.2.0 使用 `node-addon-api` 的 Node-API 预编译（`gypfile: false`，包内带 `prebuilds/win32-x64.node`，无 install 脚本）。实测在 Node 24.22.3 下加载成功（SQLite 3.54.1，FTS5 enabled）；在 Electron 45.8.2 进程中亦成功加载同一 SQLite 版本（Electron 45 内置 Node 24.24.0）。因此**不添加** `electron-builder install-app-deps` 或 `electron-rebuild`，`npmRebuild: false`；Vitest 直接在 Node 24 下运行，不需要 ABI 切换脚本或 Electron-Node 入口。

### 2.3 脚本契约

| 脚本 | 行为 |
|---|---|
| `pnpm dev` | `electron-vite dev`：启动渲染 dev server 与 Electron 主进程 |
| `pnpm build` | `electron-vite build`：产出 `out/main`、`out/preload`、`out/renderer` |
| `pnpm typecheck` | 分别对 Node 侧（main/preload/core/shared/tests 配置）与 Web 侧（renderer/core/shared）执行 `tsc --noEmit` |
| `pnpm lint` | `eslint .`（flat config） |
| `pnpm format:check` | `prettier --check .`（非交付门控的辅助命令） |
| `pnpm test` | Vitest 直接在 Node 24 下运行单元与集成测试（单次 run） |
| `pnpm test:coverage` | 同上并启用 V8 覆盖率、应用阈值 |
| `pnpm test:e2e` | Playwright 启动已构建应用执行 Electron E2E；执行前先 `pnpm build` |
| `pnpm db:generate` | `drizzle-kit generate`，把 schema 变更生成为 `drizzle/` 下的 SQL 迁移 |
| `pnpm dist:win` | `pnpm build` 后执行 `electron-builder --win nsis --x64`，产物在 `release/` |
| `postinstall` | `node node_modules/electron/install.js`（下载/解压 Electron 运行时；已安装则直接退出） |
| `pnpm verify` | `pnpm typecheck && pnpm lint && pnpm test && pnpm test:e2e`（开发期一键门控） |

- `pnpm test` 不包含启动完整的 Electron 窗口（那是 E2E 的职责）；但必须包含数据库服务集成测试。`pnpm build` 不自动执行 typecheck；交付前四条命令仍需分别通过。
- 测试与构建不得依赖管理员权限。

### 2.4 目录约定（v0.1 创建）

```text
stardraft/
├─ package.json / pnpm-lock.yaml / .node-version
├─ electron.vite.config.ts / electron-builder.yml
├─ tsconfig.json / tsconfig.node.json / tsconfig.web.json
├─ vitest.config.ts / playwright.config.ts / drizzle.config.ts / eslint.config.mjs
├─ build/icon.ico                      # Windows 应用图标（至少 256×256）
├─ drizzle/                            # drizzle-kit 生成的迁移与 meta
├─ scripts/
│  └─ perf-seed.mjs                    # 生成性能验收用书稿（不进默认测试）
├─ src/
│  ├─ main/
│  │  ├─ index.ts                      # 应用生命周期、单实例、启动
│  │  ├─ window.ts                     # BrowserWindow、窗口状态、主题背景
│  │  ├─ close-coordinator.ts          # 关闭握手状态机
│  │  ├─ ipc/{handlers,envelope,sender-guard}.ts
│  │  ├─ db/{client,schema,migrate,repositories}.ts
│  │  ├─ services/{works,chapters,volumes,settings,stats,export}.ts
│  │  ├─ {paths,logger,errors,test-hooks}.ts
│  ├─ preload/index.ts                 # contextBridge 暴露最小 API
│  ├─ core/                            # 纯 TS，不导入 Electron / DB / DOM
│  │  ├─ {word-count,document,progress,txt-export,filename,local-day,daily-stats}.ts
│  ├─ shared/                          # 跨进程类型、Zod schema、默认值、channel 常量
│  │  └─ {ipc,types,schemas,defaults}.ts
│  └─ renderer/
│     ├─ index.html
│     └─ src/{main.tsx,App.tsx,styles/,components/,features/,store/,lib/}
├─ tests/
│  ├─ unit/                            # core 纯函数、校验
│  ├─ integration/                     # 临时 SQLite + services
│  └─ e2e/                             # Playwright Electron 场景
└─ docs/
```

- **依赖方向：** `renderer/main → shared`；`renderer/main → core`；`core → shared`。`shared` 不依赖其他业务模块；`core` 不依赖 Electron、文件系统、数据库或 React。
- **路径别名：** `@shared/*`、`@core/*`；渲染层内部用相对路径。别名在 electron-vite、tsconfig 与 Vitest 中保持一致。
- **单应用仓库：** 不建 workspace、不拆包；`pnpm-workspace.yaml` 只在 pnpm 11 需要承载构建白名单时使用。

---

## 三、进程、启动与窗口

### 3.1 启动顺序

1. 在 `app.whenReady()` 之前设置数据目录：先确保目标目录存在（`fs.mkdirSync(dir, { recursive: true })`），再 `app.setPath('userData', dir)`。默认 `dir = path.join(app.getPath('appData'), 'Stardraft')`；若设置 `STARDRAFT_USER_DATA_DIR`（仅测试/自动化使用）则使用该绝对路径。
2. `app.requestSingleInstanceLock()`；拿不到锁立即退出。收到 `second-instance` 时恢复/激活已有窗口。
3. `app.whenReady()` 后设置 `app.setAppUserModelId('com.stardraft.app')`。
4. 尝试打开数据库并执行迁移；失败时记录错误但不崩溃，保留 `startupError`，主题使用 `system`。
5. 若数据库可用，读取 `theme` 并设置 `nativeTheme.themeSource`（见 §6.4）；注册全部 IPC handlers；再创建窗口。
6. 创建窗口（`show:false`），加载生产 `out/renderer/index.html` 或 dev 的 `ELECTRON_RENDERER_URL`；在 `ready-to-show` 后显示。加载前应用窗口状态（见 §3.4）。
7. 渲染进程调用 `app:bootstrap`。若返回错误，整页显示「无法打开书库」错误态与「重试」「退出」；「重试」再次调用 `app:bootstrap`，主进程在数据库尚未打开时重新尝试打开与迁移。成功后正常进入作品列表。
8. `window-all-closed` → `app.quit()`（Windows 目标平台）。退出前只通过 §3.5 的关闭握手。

- `app:quit` 仅用于启动错误页的「退出」：主进程设置允许关闭并退出应用。
- 所有 IPC handler 在主进程启动时只注册一次；重复注册会覆盖，需避免。

### 3.2 数据目录与文件

```text
%APPDATA%\Stardraft\          默认 userData（通过 app.setPath 固定 ASCII 路径）
├─ library.db                  SQLite 主库（WAL 模式）
├─ library.db-wal / -shm       SQLite WAL 附属文件
└─ logs\                        electron-log 日志
```

- 不提供 UI 修改数据目录（PRD FR-09.2）；`STARDRAFT_USER_DATA_DIR` 是测试/自动化覆盖，不是产品功能。
- 卸载不删除数据：electron-builder NSIS `deleteAppDataOnUninstall: false`。v0.1 不提供清空数据入口。
- 日志只记录事件、错误码、错误栈与结构化的非正文信息（如 workId/chapterId）；**不得记录正文、完整标题、提示词或任何密钥**。

### 3.3 主窗口与安全基线

`BrowserWindow` 关键参数：

```text
width: 1280, height: 800, minWidth: 1024, minHeight: 640,
show: false, title: '星尘手稿',
backgroundColor: nativeTheme.shouldUseDarkColors ? '#161513' : '#F2EEE6',
webPreferences: {
  preload: <out/preload/index.js>,
  contextIsolation: true,
  sandbox: true,
  nodeIntegration: false,
  webSecurity: true,
  spellcheck: false,
  devTools: !app.isPackaged
}
```

- `Menu.setApplicationMenu(null)`：不显示 Electron 默认应用菜单栏（顶栏按钮承担全部入口）。E2E 必须验证复制/粘贴/撤销/重做在正文输入框内仍可用。
- 禁止导航与新窗口：`will-navigate` 一律 `preventDefault()`；`setWindowOpenHandler` 返回 `{ action: 'deny' }`；`will-attach-webview` 阻止；不用 `<webview>`、不用 `remote` 模块。
- `session.setPermissionRequestHandler` 一律拒绝（通知、剪贴板读、媒体、地理位置等）。复制数据目录路径走主进程 `clipboard.writeText` 的 IPC，不依赖渲染层剪贴板权限。
- **生产 CSP（在构建后的 `index.html` 注入 meta）：**
  `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'`
  `style-src` 的 `'unsafe-inline'` 仅用于 Radix 定位/内联 CSS 变量。`connect-src 'none'` 保证渲染层无网络。开发模式的 Vite HMR 需要本地 WebSocket，仅 dev 允许；不得把 dev 放宽带入生产构建。
- `src/renderer/index.html` 不引用任何远程资源；无 web 字体、无 CDN、无远程图片。图标为打包内的 React/SVG 组件。
- 渲染进程不直接调用 `window.close()`；窗口关闭只由主进程 §3.5 的握手控制。

### 3.4 窗口状态

- 存储：`settings` 表的内部键 `windowState`，值为 `{x,y,width,height,isMaximized}`（数值为屏幕 DIP；不暴露给渲染进程，也不进入 `SettingsDto`）。
- 保存：监听 `move` / `resize`（去抖 500ms）与真正关闭前保存；用 `win.getNormalBounds()` 取还原态尺寸，另存 `isMaximized()`。若保存过程中读取失败只记日志，不阻塞窗口。
- 恢复：启动时用 `screen.getAllDisplays()` 校验保存的 bounds 与任一显示器 `workArea` 的交集至少 `128×64`；不满足则使用默认 1280×800 并居中。宽高下限为 1024×640，上限不超过目标显示器工作区（扣除 48px 边距后按需收缩）。
- 最大化状态在合法 bounds 上恢复；若窗口被最小化则不恢复最小化状态。恢复失败或值非法时回退默认值并记日志。

### 3.5 关闭握手（保存失败保护）

> 对应 PRD FR-05.2/05.4；任何关闭都不能绕开渲染进程的 flush。

**主进程状态机：** `idle → closeRequested → allow`；`closeRequested` 时用户取消则回 `idle`。

1. `win.on('close', e)`：若 `allowClose` 为 false 且窗口已加载完成 → `e.preventDefault()`；若当前为 `idle`，置为 `closeRequested` 并向渲染进程发送 `app:closeRequested`。重复的关闭请求在 `closeRequested` 状态下忽略。
2. 渲染进程收到事件后执行 `flush()`：
   - 成功或没有未保存修改 → 调用 `app:allowClose`。
   - 保存失败 → 在页面内显示阻断式「无法保存修改」对话框（design §7.6）；用户选择「重试」成功后 allowClose；选择「取消关闭」调用 `app:cancelClose`；选择「放弃未保存修改并关闭」直接 allowClose（不写库）。
3. 主进程收到 `app:allowClose`：置 `allowClose=true`，保存窗口状态，调用 `win.close()`。收到 `app:cancelClose`：状态回 `idle`。
4. 窗口尚未完成首次加载时允许直接关闭（无编辑数据）；渲染进程异常退出时由用户强制结束进程兜底（FR-05.7 范围）。

- `app:allowClose` / `app:cancelClose` / `app:quit` 为 fire-and-forget 的 `send` 通道；`app:closeRequested` 为主进程 → 渲染进程事件。只允许来自主窗口的调用。
- Windows 关机/注销若不等待应用，属于 FR-05.7 的不可拦截场景；在日志记录正常退出路径，不做虚假承诺。
- 窗口 `blur` 时渲染进程自行发起一次非阻塞 `flush`（不等待结果就阻止失焦；失败仍显示错误条）。

---

## 四、数据层

### 4.1 SQLite 连接与 PRAGMA

- 驱动：`better-sqlite3`（同步 API，主进程单连接）；ORM：Drizzle ORM；迁移：drizzle-kit 生成 SQL，Drizzle 的 better-sqlite3 migrator 在启动时执行。
- 打开 `userData/library.db` 后立即执行：
  - `PRAGMA journal_mode = WAL`
  - `PRAGMA synchronous = FULL`（自动保存在写入后即可持久，优先数据安全）
  - `PRAGMA foreign_keys = ON`（每个连接必须打开）
  - `PRAGMA busy_timeout = 5000`
- 迁移文件放 `drizzle/`，打包时随应用包含（`files` 包含 `drizzle/**`，通过 `app.getAppPath()/drizzle` 定位）。启动时先迁移再提供数据；迁移/打开失败走 §3.1 的第 4、7 步错误页，不删除或覆盖原数据库。
- 数据库连接对象只存在主进程；关闭时 `db.close()`。测试用临时目录 + 真实 SQLite 文件；内存 `:memory:` 仅用于不涉及 WAL 的纯仓储测试可选使用。

### 4.2 表结构与 DDL

v0.1 只有 6 张业务表（另有 Drizzle 的迁移记录表），不预建未来版本的快照/回收站/全文索引表。

```sql
CREATE TABLE works (
  id TEXT PRIMARY KEY NOT NULL,
  title TEXT NOT NULL CHECK (length(trim(title)) > 0),
  genre TEXT,
  synopsis TEXT NOT NULL DEFAULT '',
  target_words INTEGER CHECK (target_words IS NULL OR target_words > 0),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_works_updated_at ON works(updated_at DESC);

CREATE TABLE volumes (
  id TEXT PRIMARY KEY NOT NULL,
  work_id TEXT NOT NULL REFERENCES works(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (length(trim(title)) > 0),
  sort_order INTEGER NOT NULL CHECK (sort_order >= 0),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_volumes_work_order ON volumes(work_id, sort_order);

CREATE TABLE chapters (
  id TEXT PRIMARY KEY NOT NULL,
  volume_id TEXT NOT NULL REFERENCES volumes(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (length(trim(title)) > 0),
  content_json TEXT NOT NULL CHECK (json_valid(content_json)),
  word_count INTEGER NOT NULL DEFAULT 0 CHECK (word_count >= 0),
  sort_order INTEGER NOT NULL CHECK (sort_order >= 0),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_chapters_volume_order ON chapters(volume_id, sort_order);

CREATE TABLE work_state (
  work_id TEXT PRIMARY KEY NOT NULL REFERENCES works(id) ON DELETE CASCADE,
  last_chapter_id TEXT REFERENCES chapters(id) ON DELETE SET NULL
);

CREATE TABLE daily_stats (
  day TEXT PRIMARY KEY NOT NULL,
  words_delta INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);

CREATE TABLE settings (
  key TEXT PRIMARY KEY NOT NULL,
  value_json TEXT NOT NULL CHECK (json_valid(value_json)),
  updated_at INTEGER NOT NULL
);
```

**字段约定：**

- 所有 ID 为 `crypto.randomUUID()` 生成的 UUID 字符串（主进程生成）。
- 所有 `created_at` / `updated_at` 为 UTC 毫秒整数（`Date.now()`），界面按本地时区格式化。
- `sort_order` 为 0 基整数；同一父级内按 `sort_order ASC, id ASC` 排序。新建时 `max(sort_order)+1`；重排后写为 0..n−1。
- `chapters.content_json` 只存 §4.5 规定的 ProseMirror JSON 文本；`word_count` 是同一事务内计算并缓存的权威字数。
- `works.updated_at` 只在标题/元信息/结构变化或正文/章节标题成功修改时更新；`workspace:markChapterOpened` **不**更新它。`updated_at` 是作品列表排序依据。
- `work_state` 每部作品一行，记录上次所在章节；删除章节时 `ON DELETE SET NULL`，读取时校验并回退到第一章。
- `daily_stats` 是**全局**按本地日期的净增表（不按作品拆分，无外键）；删除章节/卷/作品时，在同一事务内从删除当日的 `words_delta` 中扣除被删章节的正文字数。
- 无 `deleted_at`；v0.1 的删除为物理级联删除（v0.2 才引入软删除）。

### 4.3 事务与不变量

所有多步写操作必须在 `db.transaction(...)` 中同步执行；任何一步抛错则整体回滚。

| 不变量 | 执行位置 |
|---|---|
| 一个作品至少有一个卷；最后一个卷不可删除 | `volumesService.delete`（应用层校验，错误码 `CONFLICT`） |
| 新建作品必须有“第一卷”和“新章节”，并设置 `work_state` | `worksService.create`（一个事务） |
| 章节必须属于存在的卷；卷属于存在的作品 | 外键 + 服务查询 |
| 被拖拽的数组必须是当前同级的完整排列 | `volumesService.reorder` / `chaptersService.reorder`；不匹配返回 `CONFLICT` 并回滚 |
| 保存正文、标题、字数、时间、每日净增必须原子 | `chaptersService.saveDraft`（一个事务） |
| 删除作品/卷/章必须级联、清理 `work_state`，并从删除当日的今日新增中扣除被删章节字数 | 外键 `ON DELETE CASCADE` / `SET NULL` + `PRAGMA foreign_keys=ON`；三个 delete 服务在同一事务内读取/汇总 `word_count` 后 upsert 负 delta |
| 计数词数只由主进程根据内容重算，不信任渲染层传入的字数 | `saveDraft` 以 core 的字数函数重新计算 |
| 重复保存相同内容不产生净增、不刷新时间 | `saveDraft` 比较既有 title 与规范化 content，`changed=false` 时直接返回 |

**关键事务写法（概念）：**

- `createWork`：insert `works` → insert `volumes`（sort 0，标题「第一卷」）→ insert `chapters`（sort 0，标题「新章节」，空文档，word_count 0）→ insert `work_state`（last=新章）→ 提交。
- `saveDraft`：读取旧行 → 校验/规范化 → 计算新字数与 delta → 若 `changed=false` 原样返回 → update `chapters` → update `works.updated_at` → 若 `delta ≠ 0` upsert `daily_stats` → 提交 → 返回最新统计。
- `deleteChapter` / `deleteVolume`：删除前读取被删章节的 `word_count`（删除卷则汇总卷内全部章节）；做级联删除并更新 `works.updated_at`，同一事务内从删除当日的 `daily_stats.words_delta` 扣除该字数（0 不写入；允许负值）；`work_state` 由外键置空。渲染层再按“目录顺序的下一章，否则上一章，否则空态”选新当前章并调用 `markChapterOpened`，随后用 `stats:getToday` 刷新今日新增。
- `deleteWork`：先读取该作品全部章节的 `word_count` 之和；删除 `works` 行（其他全部级联）并在同一事务内从删除当日的 `daily_stats` 扣除该字数；不回溯此前日期。

### 4.4 迁移

- 初始 schema 由 `drizzle-kit generate` 生成 `drizzle/0000_*.sql` 与 meta；提交到仓库。v0.1 没有旧版本数据，但**必须**走与未来一致的 `migrate()` 路径，不允许启动时手写 `CREATE TABLE IF NOT EXISTS` 绕过迁移。
- 启动时在打开连接后按 drizzle 的迁移记录执行未应用迁移；失败时保留数据库文件不变（迁移自身事务回滚）并显示启动错误页。
- 采用 forward-only；v0.1 不实现降级/回滚脚本。修改 schema 只能改 `src/main/db/schema.ts` 后重新生成迁移，禁止运行中 `ALTER TABLE`。
- 每次迁移的 SQL 在代码评审时检查；不要为了 v0.2+ 功能预留列。

### 4.5 章节内容模型

`PmDoc`（唯一允许的正文结构）：

```ts
type PmMark = { type: 'bold' | 'italic' };
type PmText = { type: 'text'; text: string; marks?: PmMark[] };
type PmParagraph = { type: 'paragraph'; content?: PmText[] };
type PmDoc = { type: 'doc'; content?: PmParagraph[] };
```

- 允许节点仅 `doc`、`paragraph`、`text`；允许 mark 仅 `bold`、`italic`。不接受 heading、列表、blockquote、code、link、image、table、horizontalRule、hardBreak 等。段落内文字不允许换行符（粘贴换行按 FR-04.4 转为段落）。
- 空文档规范形式：`{"type":"doc","content":[{"type":"paragraph"}]}`。新章节直接写此 JSON，`word_count=0`。
- 共享 Zod 校验深入节点与 marks（拒绝未知 type、未知字段、空 text、重复 mark）；渲染层在发送前做一次配置层规范化。主进程校验失败返回 `VALIDATION_FAILED`，不存库。读取时也校验；发现损坏内容时返回可读错误并记录日志，不用异常内容覆盖磁盘。
- 文本提取（供字数与 TXT 导出）只收集 `text` 节点的 `.text`；`marks` 不影响字数/文本；段落顺序即文档顺序。不要用递归 `JSON.stringify` 来数数。
- TipTap 只启用以上 schema 的扩展：`Document`、`Paragraph`、`Text`、`Bold`、`Italic`、撤销/重做与占位（Placeholder 来自 `@tiptap/extensions`）；StarterKit 的其他扩展一律禁用。工具栏只用 `toggleBold` / `toggleItalic`；粘贴走纯文本拦截，不能把外部 HTML/图片带入。配置结果必须有 schema 测试证明不会产生规定外的节点。
- 字数实时显示使用渲染层同一份 `core/word-count.ts`；保存时主进程重算并写 `word_count`。二者必须给出相同结果（共享测试向量）。

### 4.6 字数、每日净增与进度（算法口径）

**字数**（与 PRD §2.2 一致）：

```ts
const IGNORED = /[\p{White_Space}\p{Cc}\p{Cf}]/u;
export function countText(text: string): number {
  let n = 0;
  for (const ch of text) if (!IGNORED.test(ch)) n++;
  return n;
}
export function countDoc(doc: PmDoc): number {
  // 仅遍历 paragraph → text，拼接并计数；不使用 String.length（UTF-16 代理对会多算）
}
```

- 排除空白（含全角空格、制表、换行）、控制字符与格式/零宽字符（`\p{Cc}`、`\p{Cf}`）；其余 Unicode 码点各计 1（汉字、字母、数字、标点、符号均计）。
- 计数只针对正文；标题、类型、简介、目标值不参与。
- 字数实现放 `src/core/word-count.ts`，主进程与渲染层共用；不得在 SQL、组件或导出器中重写。

**每日净增**（与 PRD §2.3 一致）：

- `delta = newWordCount − oldStoredWordCount`；在 `saveDraft` 成功提交的同一事务内，如果 `delta !== 0`，执行
  `INSERT INTO daily_stats(day, words_delta, updated_at) VALUES (?, ?, ?) ON CONFLICT(day) DO UPDATE SET words_delta = words_delta + excluded.words_delta, updated_at = excluded.updated_at`。
- `day` 为保存提交时系统本地时区的 `YYYY-MM-DD`（`core/local-day.ts` 用 `getFullYear/getMonth/getDate` 格式化，不使用 UTC 日期）；`now` 可由服务注入以便测试跨 0 点。
- 删除章节/卷/作品：在同一事务内从删除当日的 `daily_stats` 扣除被删章节的 `word_count`（卷/作品则汇总其中全部章节）；空章节（0 字）不写入；允许负值，不回溯此前日期。改名、改元信息、改目标、重复保存相同内容：不更新 `daily_stats`。
- 返回给界面的今日数据来自同一次操作后的 `daily_stats` 查询；跨 0 点后的首次保存自然写入新日期并返回新日期值。`stats:getToday` 用当前日期读取，无记录视为 0。
- 删除正文导致负 delta 时照样写入；不要 clamp 数据，仅渲染进度时用 `max(0, today)`。

**进度**（`core/progress.ts`，与 PRD §2.4 一致）：

```ts
export function percent(current: number, target: number): number {
  if (target <= 0) return 0;
  return Math.min(100, Math.round((current / target) * 100));
}
```

- 作品目标：`percent(workWordCount, targetWords ?? 0)`，实际字数原值直接显示。
- 每日：`percent(Math.max(0, today), dailyGoal ?? 0)`；未设置目标不显示进度。界面显示原值，负值照实展示。

### 4.7 排序、计数与当前章节

- 新建卷：`sort_order = max+1`；新建章：在该卷内 `max+1`；作品创建时第一卷 sort 0、第一章 sort 0。
- 重排接口接收目标父级下的**全部** ID（顺序即新顺序）。服务先查询该父级的当前 ID 集合，用集合相等校验；不等（缺项、重项、他处 ID）返回 `CONFLICT`。成功后事务内按数组下标更新 `sort_order` 并更新 `works.updated_at`；渲染层收到 `WorkTree` 覆盖本地树。v0.1 无跨卷移动接口。
- 所有聚合字数：章 `word_count` 持久值；卷 = `SUM(chapters.word_count)`；作品 = 通过 volumes join 求和。列表查询直接做 SQL 聚合，不把全部章节内容读入内存。
- `getWorkTree(workId)` 返回作品、有序卷及章节元数据（不含正文）与 `activeChapterId`：从 `work_state.last_chapter_id` 读取并校验属于该作品，否则回退到全作品第一个有序章节，否则 `null`。
- `getChapterContent(chapterId)` 单独读取正文 JSON、标题、字数、更新时间。
- `markChapterOpened(workId, chapterId)` 只更新 `work_state.last_chapter_id`（章节必须属于该作品），不改变 `works.updated_at`；失败只记日志，可忽略，不阻塞选章。

### 4.8 设置存储与默认值

`settings` 为键值表，`value_json` 用 JSON 文本。**用户可见设置**（经 `SettingsDto` 发给渲染层）与**主进程内部设置**（不发给渲染层）分开：

| key | 类型 | 默认 | 说明 |
|---|---|---|---|
| `theme` | `"system"` / `"light"` / `"dark"` | `"system"` | 更换时主进程写库后设 `nativeTheme.themeSource`；渲染层只靠 CSS `prefers-color-scheme` 响应 |
| `typography` | `TypographySettings`（见 design §9.1） | `{fontFamily:"system",fontSizePx:18,lineHeight:1.8,paragraphSpacingPx:12,firstLineIndentChars:2,pageWidthPx:720}` | 渲染层将值写到编辑区 CSS 变量；主进程用 Zod 校验范围与步进 |
| `dailyGoal` | 正整数或 `null` | `null` | 全局每日目标；留空存 `null` |
| `windowState` | `{x,y,width,height,isMaximized}` | 无（不存） | 主进程内部键；不进入 `SettingsDto` / bootstrap |

- 读取时：缺失或非法值用默认值并记日志；保存时 `INSERT ... ON CONFLICT(key) DO UPDATE`，同一事务更新 `updated_at`。`settings` 不存密钥（v0.1 无密钥）。
- Typography 的 Zod 校验：`fontFamily ∈ {system,simsun,microsoft-yahei,kaiti}`，`fontSizePx:14..28`、`lineHeight:1.4..2.4`、`paragraphSpacingPx:0..32`、`firstLineIndentChars:0..4`、`pageWidthPx:560..960`；UI 按 design 的步进挡位产生值，主进程接受范围内值。
- 渲染层排版修改立即写入本地 store 并作用于 CSS 变量，持久化 150ms 去抖；持久化失败回退到上一次成功值并在设置页内显示错误。主题切换先经 IPC 落库成功再变 `nativeTheme`；失败保持旧主题并提示。

### 4.9 服务层职责

| 服务 | 主要函数（概念） | 关键要求 |
|---|---|---|
| `worksService` | `list`, `create`, `update`, `delete` | 创建/修改校验、works 排序、级联删除、计数聚合 |
| `volumesService` | `create`, `rename`, `delete`, `reorder` | 最后一个卷保护、排列校验、更新作品时间 |
| `chaptersService` | `getContent`, `create`, `saveDraft`, `rename`, `delete`, `reorder` | 原子保存、字数重算、daily_stats、work_state 清理、跨卷校验 |
| `settingsService` | `getSettings`, `setTheme`, `setTypography`, `setDailyGoal` | 默认值、范围校验、设置落库 |
| `statsService` | `getToday`, 内部 `applyDelta` | 本地日键、upsert 净增、读回今日值 |
| `exportService` | `exportTxt`, `revealLast` | 调系统对话框、读快照、构建文本、原子写入、错误映射 |
| `windowService` | 读取/保存窗口状态、应用主题到 nativeTheme | §3.4 的显示器校验与默认值 |

- 服务构造函数注入 `db`、`now: () => number`（测试用）、`dialog`/文件写入等外部端口，便于不启动 Electron 的集成测试。Electron 对象只出现在 `index.ts`、`window.ts`、`exportService` 的 Electron 适配器和少量 IPC handler 中。
- 所有写服务在抛错前回滚自身事务；服务抛出的 `AppError` 由 IPC envelope 转为 `Result`。

---

## 五、IPC 契约

### 5.1 统一返回与错误

```ts
type ErrorCode =
  | 'VALIDATION_FAILED' | 'NOT_FOUND' | 'CONFLICT'
  | 'PERSISTENCE_FAILED' | 'EXPORT_FAILED' | 'IO_FAILED' | 'INTERNAL_ERROR';

interface AppErrorPayload {
  code: ErrorCode;
  message: string;                         // 面向用户的中文可读说明
  fieldErrors?: Record<string, string>;    // 表单字段错误
}
type Result<T> = { ok: true; data: T } | { ok: false; error: AppErrorPayload };
```

| code | 触发示例 | 渲染层处理 |
|---|---|---|
| `VALIDATION_FAILED` | 标题为空/超长、目标字数非法、内容结构不合规 | 表单字段错误或错误条；不写入 |
| `NOT_FOUND` | 章节/作品已不存在（本地状态陈旧） | 显示错误并重新拉取当前数据 |
| `CONFLICT` | 删除最后一个卷、重排 ID 集合不匹配 | 回退/重拉工作区，显示操作失败说明 |
| `PERSISTENCE_FAILED` | 打开/迁移 DB 失败、读写 SQLite 失败 | 启动错误页或保存失败错误条 + 重试 |
| `EXPORT_FAILED` | 保存对话框异常、文件写入/重命名失败、无权限/磁盘满 | 导出对话框内联错误；保留表单值 |
| `IO_FAILED` | 打开数据目录失败、复制失败 | 数据与关于页内联错误 |
| `INTERNAL_ERROR` | 未预期异常（已记录堆栈） | 通用可读错误；日志里有技术细节 |

- `message` 由主进程映射为中文可读句子；技术细节（SQLite 原始异常、文件路径导致的原因）只写日志，不直接堆给用户。`fieldErrors` 的键为字段名。
- 每个 `ipcMain.handle` 通过同一个 `registerHandler(channel, schema, fn)` 包装：校验 sender → `schema.safeParse(payload)` → 执行 → 返回 `Result`。handler 不抛到 Electron 层。未预期异常统一记录 `logger.error` 并返回 `INTERNAL_ERROR`。
- **sender 校验**：仅接受当前主窗口 `webContents.mainFrame` 发来的请求；其它 frame/窗口的请求返回 `VALIDATION_FAILED` 并记日志。
- 渲染层用薄的 `src/renderer/src/lib/ipc.ts` 封装 `window.stardraft`，只消费共享类型。禁止在渲染层出现通用 `invoke(channel, ...)` 或 Node 访问。

### 5.2 通道清单

> 除标注为 send/event 的条目外，均为 `ipcRenderer.invoke` → `Promise<Result<T>>`。下表中的 `T` 为成功时的 `data` 类型。

| 通道 | 请求 | 成功 T | 说明 |
|---|---|---|---|
| `app:bootstrap` | — | `BootstrapData` | 启动/重试入口；DB 未打开时尝试重新打开并迁移 |
| `works:list` | — | `WorkSummary[]` | 按 `updated_at DESC` 排序 |
| `works:create` | `WorkInput` | `WorkTree` | 事务创建作品 + 第一卷 + 新章节，并设当前章 |
| `works:update` | `{workId,input:WorkInput}` | `WorkSummary` | 校验并更新元信息；刷新列表时间 |
| `works:delete` | `{workId}` | `null` | 永久级联删除；仅从作品列表调用 |
| `workspace:get` | `{workId}` | `WorkTree` | 不含正文；含解析后的 `activeChapterId` |
| `workspace:markChapterOpened` | `{workId,chapterId}` | `null` | 写 `work_state`，不刷新 `updated_at` |
| `chapters:get` | `{chapterId}` | `ChapterContent` | 含 `PmDoc` 正文 |
| `chapters:create` | `{volumeId}` | `WorkTree` | 追加「新章节」并成为当前章 |
| `chapters:saveDraft` | `{chapterId,title,content}` | `SaveDraftResult` | 原子保存标题/正文/字数/时间/每日净增 |
| `chapters:rename` | `{chapterId,title}` | `WorkTree` | 仅用于非当前章节/行内改名；当前章走 `saveDraft` |
| `chapters:delete` | `{chapterId}` | `WorkTree` | 永久删除；渲染层按规则选下一章 |
| `chapters:reorder` | `{volumeId,orderedChapterIds}` | `WorkTree` | ordered 必须为该卷全部章节的排列 |
| `volumes:create` | `{workId}` | `WorkTree` | 追加「新卷」 |
| `volumes:rename` | `{volumeId,title}` | `WorkTree` | 纯文本校验 |
| `volumes:delete` | `{volumeId}` | `WorkTree` | 拒绝删除最后一个卷 |
| `volumes:reorder` | `{workId,orderedVolumeIds}` | `WorkTree` | ordered 必须为该作品全部卷的排列 |
| `stats:getToday` | — | `TodayStats` | 读取当前本地日期的净增值；无记录返回 0 |
| `settings:setTheme` | `{theme: Theme}` | `{theme: Theme}` | 落库并设 `nativeTheme.themeSource` |
| `settings:setTypography` | `{typography: TypographySettings}` | `TypographySettings` | 校验范围/步进；保存整对象 |
| `settings:setDailyGoal` | `{dailyGoal: number或null}` | `{dailyGoal: number或null}` | 正整数或取消目标 |
| `export:txt` | `ExportTxtRequest` | `ExportOutcome` | 打开系统保存对话框、读快照、原子写入 |
| `export:revealLast` | — | `null` | 在资源管理器中显示最近一次成功导出的文件 |
| `app:openDataDir` | — | `null` | `shell.openPath(userData)`，失败返回 `IO_FAILED` |
| `app:copyDataDirPath` | — | `null` | 主进程 `clipboard.writeText` |
| `app:closeRequested` | event（main → renderer） | — | 主进程请求渲染层 flush |
| `app:allowClose` | send（renderer → main） | — | flush 成功/用户放弃后允许关闭 |
| `app:cancelClose` | send（renderer → main） | — | 用户取消关闭，重置主进程状态 |
| `app:quit` | send（renderer → main） | — | 仅启动错误页使用 |

### 5.3 共享类型（节选）

```ts
type Theme = 'system' | 'light' | 'dark';
type FontFamily = 'system' | 'simsun' | 'microsoft-yahei' | 'kaiti';

interface TypographySettings {
  fontFamily: FontFamily;
  fontSizePx: number;         // 14..28
  lineHeight: number;         // 1.4..2.4
  paragraphSpacingPx: number; // 0..32
  firstLineIndentChars: number; // 0..4
  pageWidthPx: number;        // 560..960
}

interface SettingsDto { theme: Theme; typography: TypographySettings; dailyGoal: number | null }
interface AppInfo { name: string; version: string; dataDir: string }
interface TodayStats { day: string; words: number }

interface WorkInput { title: string; genre: string | null; synopsis: string; targetWords: number | null }
interface WorkSummary {
  id: string; title: string; genre: string | null; synopsis: string;
  targetWords: number | null; wordCount: number; createdAt: number; updatedAt: number;
}
interface ChapterMeta { id: string; title: string; wordCount: number; createdAt: number; updatedAt: number }
interface VolumeNode { id: string; title: string; wordCount: number; chapters: ChapterMeta[] }
interface WorkTree { work: WorkSummary; volumes: VolumeNode[]; activeChapterId: string | null }
interface ChapterContent extends ChapterMeta { content: PmDoc }
interface BootstrapData { info: AppInfo; settings: SettingsDto; works: WorkSummary[]; today: TodayStats }

interface SaveDraftResult {
  chapterId: string; title: string; wordCount: number; updatedAt: number; changed: boolean;
  volumeWordCount: number; workWordCount: number; workUpdatedAt: number; today: TodayStats;
}
interface ExportTxtRequest {
  workId: string; selectedChapterIds: string[]; includeVolumeTitles: boolean;
  titleFormat: 'original' | 'numbered';
}
type ExportOutcome = { canceled: true } | { canceled: false; path: string };
```

### 5.4 校验与约束

- **字符串长度按 Unicode 码点计数**（`Array.from(str).length`），标题先去首尾空白（`trim()`）再校验：书名/章名 1–100，卷名 1–50，类型 ≤30，简介 ≤2,000，目标字数若填写为正整数（在 JS 安全整数范围内）。`WorkInput.genre` 的空串归一化为 `null`；`synopsis` 去首尾空白但保留内部换行。
- **ID** 为 UUID；服务对不存在的 ID 返回 `NOT_FOUND`。所有数组输入（重排、导出章节）去重并做集合校验；重排不做排序纠正。
- **内容**：使用 §4.5 的 `PmDoc` Zod 递归校验；不满足则 `VALIDATION_FAILED`，绝不把非法 JSON 写入数据库。标题为本地校验的同一规则（共享 helper）。
- **设置**：theme 枚举；typography 全字段范围与数值类型；dailyGoal 为正整数或 null。IPC 不接受额外字段（Zod `.strict()`）。
- **导出**：`selectedChapterIds` 必须全部属于该作品且非空；顺序由主进程按树顺序重排。`includeVolumeTitles`、`titleFormat` 布尔/枚举校验。
- 不把未校验的 `any` 或 `unknown` 传入服务；preload 只暴露白名单方法，不暴露 `ipcRenderer`、`shell`、`fs`。

---

## 六、核心流程

### 6.1 自动保存（渲染层 SaveManager + 主进程 saveDraft）

**状态：** `saved`（对应「已保存」）、`saving`、`dirty`（「有未保存修改」）、`error`（「保存失败」）；另存 `lastSavedAt`、`errorMessage`、`revision` 与 `chapterId`。跨章节切换时重置状态。

**调度规则：**

1. 正文 `onUpdate` 或合法标题变更 → `markDirty()`：`revision++`、状态 `dirty`、启动 800ms 防抖定时器；若尚无计时，同时记 `maxWait=5s`（从首次未保存修改起算，避免持续输入永不落盘）。
2. 定时器到点且未在保存中 → 捕获快照 `{chapterId, revision, title: 当前有效标题, content: editor.getJSON()}`，状态 `saving`，调用 `chapters:saveDraft`。保存中不并发第二个请求；期间的新修改只增加 `revision` 并置 pending。
3. 成功时：若 `chapterId` 仍是当前章节且 `revision` 与快照相同 → 置 `saved`，更新 `lastSavedAt`、标题为服务返回的 trim 后标题、当前章/卷/全书/今日数值与 `changed`；否则保持 `dirty` 并按防抖调度下一次。保存期间切换章节是不允许的（切换先 `await flush`）；陈旧响应被忽略。
4. 失败时：置 `error` 与可读错误信息；**不清除 dirty、不覆盖正文**。下一轮编辑或用户点「重试」会再次尝试；错误条与顶栏状态保持。重复保存同一内容由主进程 `changed=false` 短路，不产生字数变化。
5. `flush()`：清掉防抖/最长等待定时器；若当前保存中则先 await；若仍有未保存修改立即执行保存并等待结果。返回 `{ok:true}` 或 `{ok:false,error}`。所有依赖保存成功的导航/操作都 `await flush()` 并在失败时中止：切换章节、切换作品、返回作品列表、新建卷/章、重命名、删除、排序、导出、关闭窗口。
6. 窗口 `blur` 调用非阻塞 `flush()`；`Ctrl+S` 直接 `flush()`。关闭握手见 §3.5。
7. **输入法：** 编辑器 `editor.view.composing` 为真时只标记 dirty，不启动/不触发保存；监听 `compositionend` 后再调度。标题输入框用 `compositionstart/end` 期间同样暂停校验与调度。`flush()` 若仍在组合输入，等待 compositionend 后的下一轮再捕获快照，不强行中断输入法。
8. **定时器与范围：** 800ms 防抖满足「停止修改 1.5 秒内发起保存」；maxWait 5s 仅作为持续输入时的上限。`flush()` 可随时提前触发。

**标题字段的校验规则（避免拆坏保存）：**

- 标题输入用本地受控值，经共享校验后才进入 draft store（合法且非空、≤100）。不合法值时只显示字段错误、不更新 store 中「当前有效标题」；正文自动保存继续使用这个有效标题，因此不会保存非法标题，也不会阻断正文落库。
- 字段失焦、Esc、或任何 `flush()` 之前：若本地标题仍不合法 → 回退为 store 中有效标题并清除本地错误。Enter 合法时提交并把焦点移到正文。`titleInvalid` 期间保存指示按 `dirty` 处理，直到回退或修正。
- `saveDraft` 请求中的 `title` 始终是有效标题；主进程再次 `trim` + Zod 校验，结果中的 title 回写 store。侧栏对**当前章**的重命名必须走同一标题状态/保存路径；对非当前章走 `chapters:rename`（不涉及编辑器）。

**保存失败文案：** 主进程 `PERSISTENCE_FAILED` 的 message＋错误条前缀「保存失败：」；不把 SQLite 原文透给用户。保存失败关闭对话框的交互与按钮顺序见 design §7.6。

### 6.2 加载、新建与切换章节

- **加载作品：** `workspace:get(workId)` → 取 `activeChapterId`；若有则 `chapters:get` 取正文并设置编辑器（`emitUpdate:false`），重置 SaveManager、滚动到顶部；若 `activeChapterId=null` 显示「还没有章节」空态。标题输入框初始化为持久标题。
- **新建作品（从列表）：** 表单校验（共享 Zod）→ 提交时按钮忙碌禁用 → `works:create` → 用返回的 `WorkTree` 设置工作区、加载其当前章（空文档）→ 标题输入框聚焦并全选「新章节」。新作品创建是显式表单提交，不是自动保存。
- **新建章节：** `flush()` → `chapters:create(volumeId)` → 用返回树更新 → 加载新章空文档 → 当前章标题进入编辑态并全选默认「新章节」；保存锁已重置为 saved。新建章节操作若失败用顶部 5s 错误条提示。
- **切换章节：** 目标与当前相同则无操作；否则 `await flush()` 成功 → `chapters:get(target)`（失败留在原章并提示）→ 设置编辑器内容（不标脏）、标题、字数；滚动到顶；重置撤销栈与 SaveManager；调用 `workspace:markChapterOpened`（失败仅日志）。保存失败时不切换。
- **打开作品时上次章节不存在/为空：** 服务端 `getWorkTree` 已回退到第一章；没有任何章时返回 null。`activeChapterId` 的最终选择只在主进程服务中做一次，渲染层不重复实现另一套回退逻辑（删除后的邻近选章除外，见 §6.3）。
- **新建卷：** `flush()` → `volumes:create(workId)` → 更新树 → 侧栏新卷行立即进入就地重命名；不改变当前章。**编辑作品信息：** 提交后 `works:update` → 更新 `workTree.work` 与顶栏/列表；若从列表进入，列表更新。
- **非当前章节重命名：** `flush()` → `chapters:rename` → 用返回树更新；当前章重命名走标题输入/保存路径（§6.1）。

### 6.3 删除与删除后的落点

- 删除章节/卷/作品都必须由对应确认对话框触发（design §6.4/§7.3）。确认前先 `await flush()`；保存失败则中止删除并显示保存错误条。
- **删除章节：** 记录删除前扁平化章节顺序与当前章；调用 `chapters:delete` 得新 `WorkTree`。若当前章仍在 → 保持；若不在 → 在新树中取原顺序里当前章之后的第一个剩余章节，否则之前的第一个，否则空态。选中后走 §6.2 的加载（无需再次 flush，删除前已清空修改）；再 `markChapterOpened`。
- **删除卷：** 同上按删除前章序选择当前章；若删除的卷不含当前章 → 当前章保持。最后一卷由 UI 禁用 + 主进程 `CONFLICT` 双重保护。
- **删除作品（仅作品列表）：** `works:delete` 成功后按被删章节字数从今日新增扣除，从列表移除并刷新 `works:list` 与 `stats:getToday`；若当前列表为空显示空态。
- **删除后的编辑器：** 必须立即清空/加载新章节内容，不能保留被删内容或让旧响应写回。所有删除后的刷新以主进程返回的 `WorkTree` 为唯一依据。

### 6.4 主题、排版与设置的落地

- 主进程持有 `nativeTheme`：bootstrap 和 `settings:setTheme` 成功后设 `themeSource = theme`。渲染层 CSS 令牌用 `@media (prefers-color-scheme: dark)` 切换；不使用 `data-theme` class。`nativeTheme.on('updated')` 时同步窗口 `backgroundColor`；跟随系统时 OS 切换自动生效。
- 排版：`typography` 写入渲染层根/编辑器的 CSS 自定义属性：`--editor-font-family`、`--editor-font-size`、`--editor-line-height`、`--editor-paragraph-gap`、`--editor-indent`、`--editor-page-width`。字体映射与回退链见 design §9.1。设置页预览卡与编辑器共用同一个 CSS 变量作用域/类，视觉值一致。
- 设置修改：主题走 IPC 成功后更新 store 并应用；排版先应用本地 store、150ms 去抖落库，失败回退到上一个已成功值并显示设置页内联错误；每日目标合法输入后立即（Enter/失焦）调用 `settings:setDailyGoal`，成功后更新 store。设置并非自动保存草稿，不参与 SaveManager。
- 作品目标字数通过作品信息表单保存（`works:update`）；改目标不改变 `word_count`/每日统计。
- 100%、125% 等系统缩放设置由 Chromium 处理；CSS 尺寸按 CSS px。启动后窗口状态/主题不导致白屏闪烁：`ready-to-show` 后再显示、首帧前已应用主题。

### 6.5 TXT 导出（主进程）

**请求 → 校验 → 保存对话框 → 构建 → 原子写入 → 返回。** 渲染层在打开导出对话框后、调用 `export:txt` 前已 flush（工作台场景）；`export:txt` 不再试图读取渲染层草稿。

1. 渲染层从当前 `WorkTree` 生成勾选项；提交 `selectedChapterIds`（任意选取的章节全集）、`includeVolumeTitles`、`titleFormat`。主进程校验 work、章节归属、非空；按作品树顺序（卷 sort，章 sort）重排所选章节。
2. 主进程调用 `dialog.showSaveDialog`（owner 为主窗口）：
   - 默认目录 `app.getPath('documents')`；默认文件名：多章 → 作品书名的清洗结果；仅选一章 → 该章标题（清洗规则 `core/filename.ts`：替换 `<>:"/\|?*` 与控制字符为 `_`，去尾部点/空格，空值用「未命名作品」，避开 Windows 保留名 CON/PRN/AUX/NUL/COM1-9/LPT1-9，前缀 `_`）；强制 `.txt` 后缀。
   - 筛选器 `{ name: '文本文件', extensions: ['txt'] }`；用户取消 → `{canceled:true}`，不显示错误。对话框异常 → `EXPORT_FAILED`。
3. 用户选定路径后，从数据库读所选章节（与保存后的最新提交一致），用 `core/txt-export.ts` 构建文本。选定后若文件读库/构建失败 → `EXPORT_FAILED`。
4. 写入同目录临时文件（`<target>.tmp-<random>`），`fs.promises.writeFile(temp, text, 'utf8')` 后 `fs.promises.rename(temp, target)`。任何失败清理临时文件，不留半成品、不修改原 DB；目标文件已存在时由系统保存对话框确认覆盖。记录 `lastExportPath` 供 `export:revealLast`。
5. 返回 `{canceled:false, path}`；渲染层切换到成功态显示完整路径与「打开所在文件夹」。若用户点击，调用 `export:revealLast`（`shell.showItemInFolder`）。失败消息映射到导出对话框内联错误条，允许重试「导出…」。

**文本格式（与 PRD FR-08.4/design §八 一致，`core/txt-export.ts` 纯函数，可单测）：**

- 构建块数组：按作品树顺序遍历所选章节；若 `includeVolumeTitles` 且该卷有选中章节，先放卷标题块；每章放标题块（`titleFormat==='numbered'` 时 `第{n}章 ${title}`，n 从 1 开始按最终导出顺序连续递增、跨卷不重置；否则原 `title`），随后按正文段落顺序放段落文本块。
- 输出 = 所有块用 `\n\n` 连接 + 末尾一个 `\n`；编码 UTF-8 **无 BOM**；换行统一 LF。块内不保留首尾空白（标题已 trim；正文保留段内文本，CJK 首行缩进不来自文本）。空章节：只有标题块；若卷标题包含但无选中章不输出卷标题。
- 仅取 `text` 节点文本；不输出 marks、HTML、Markdown 标记；不做额外书名/简介/时间/页码头部。多段连续文本之间只留一个空行。
- 导出不得修改数据库、字数、今日净增或 works.updated_at。

---

## 七、界面实现约定（与 design 对齐）

- **令牌唯一来源：** design §4 的十六进制/语义值落到 `src/renderer/src/styles/tokens.css`；浅色为 `:root`，深色为 `@media (prefers-color-scheme: dark)` 内的同名变量覆盖。Tailwind 4 的 `@theme inline` 只把 token 映射为工具类；组件禁止写颜色字面量。间距、字号、圆角、动效、z-index 同样按 design §四令牌。
- **组件：** Radix AlertDialog/Dialog + 统一 `DialogShell`（焦点陷阱/初始焦点/关闭后回流/Esc 行为按 design §5.1）；DropdownMenu、Tabs、Tooltip、Checkbox、RadioGroup、Slider、Select、Toast 直接使用锁定版本的 Radix 原语；Tailwind 负责样式。不新建通用组件库、不引入第二套 UI 框架。
- **状态：** Zustand 5 + Immer；分 `appStore`（bootstrap、works、settings、today、appInfo）与 `workspaceStore`（tree、activeChapterId、draft/save 状态、focusMode、对话框状态）。TipTap Editor 实例与正文 JSON 只在编辑器组件/SaveManager 中持有，不放入 Zustand，不用 JSON 深拷贝驱动每次输入。派生选择器计算百分比与展示值。
- **页面切换：** 单窗口内状态切换 `library` / `workspace`；不引入路由库。启动/错误态由 `appStore` 的 bootstrap 状态驱动；作品列表加载走骨架，错误态展示重试。
- **编辑器：** 单独封装的 `NovelEditor` 组件，配置见 §4.5；禁用浏览器原生拖放图片/链接；`editorProps.attributes` 设置 `role="textbox"`、`aria-multiline="true"`、`aria-label="正文"`。`onUpdate` 只通知 SaveManager/字数，不直接发 IPC。占位文字用 Placeholder 扩展或等价的空文档占位实现（不可选中，不计字数）。
- **输入与粘贴：** 标题与重命名用 composition 事件；正文粘贴用 `handlePaste` 读取 `text/plain`，按换行拆段并插入纯文本；禁止外部 HTML/CSS/图片。撤销/重做使用 TipTap 的撤销历史（每章独立），切换章节重建编辑器状态。快捷键作用域按 design §十 实现：输入框聚焦时 `Ctrl+B/I` 不拦截，`Ctrl+S`、`Ctrl+Shift+F` 可用。
- **拖拽：** `@dnd-kit` 用 PointerSensor（激活距离阈值）+ KeyboardSensor（仅用于焦点管理，不提供键盘重排）实现同层排序；跨卷无效目标用 `useDroppable` 标记 disabled，不显示落点线。拖拽结束调用 reorder 并等结果；失败回滚。
  - **实现记录（2026-12-18，Stage 4）：** v0.1 实际采用原生 HTML5 Drag and Drop（`draggable` 拖动柄 + `dragstart/dragover/drop`）；同层排序、跨卷不显示落点且不移动、拖拽结束调用同一 reorder 服务的行为不变。`@dnd-kit` 未在运行时使用，依赖仍保留在锁定栈中；E2E 已覆盖同卷章节拖拽排序。
- **设置：** 模态按 design §九；tabs 由 Radix Tabs 管理；滑块值受 design 范围/步进约束；`恢复默认排版` 只重置六个排版值。预览卡使用与编辑器相同的排版 class/CSS 变量。数据目录按钮走 IPC（复制/打开），不直接访问剪贴板或 shell。
- **文案：** 所有用户可见中文文案集中在组件旁的常量/语言资源文件（v0.1 不做 i18n 框架）；不得使用 `alert`/`confirm` 原生浏览器弹窗；所有确认/错误用定义好的组件。
- **滚动与布局：** 按 design §三的尺寸；窗口 1024×640 时顶栏作品名省略并保留按钮，侧栏不压缩到 300px 以下；不引入虚拟滚动（v0.1 不要求数千章列表）。

---

## 八、打包与发布

### 8.1 electron-builder 配置

- `appId: com.stardraft.app`；`productName: 星尘手稿`；`directories.output: release`、`directories.buildResources: build`；`asar: true`；`npmRebuild: false`（better-sqlite3 使用 Node-API 预编译，无需重建）。
- `files: ["out/**/*", "drizzle/**/*", "package.json"]`（不把 tests、docs、scripts 打进应用）。
- electron-vite 的主进程构建使用 `externalizeDepsPlugin()`（或等价的 `rollupOptions.external`）把 `better-sqlite3` 等运行时依赖标记为 external，不把原生模块打进 JS bundle；渲染层依赖由 Vite 打包。打包后用真实安装包验证模块解析。
- `asarUnpack: ["node_modules/better-sqlite3/**"]`（原生 `.node` 与相关文件必须在 asar 外可加载；打包后必须实机冒烟验证）。Stage 0 已改为 hoisted 布局，预期路径为 `node_modules/better-sqlite3/prebuilds/win32-x64.node`；打包后确认 glob 命中实际路径，未命中时调整模式，不改变数据层。
- `win.target: [{ target: "nsis", arch: ["x64"] }]`；应用图标 `build/icon.ico`（至少 256×256；v0.1 可先用简化星芒占位图标，正式品牌资源可后续替换）。
- NSIS：`oneClick:false`、`perMachine:false`（按用户安装，无需管理员）、`allowToChangeInstallationDirectory:true`、`createDesktopShortcut:true`、`createStartMenuShortcut:true`、`shortcutName:"星尘手稿"`、`runAfterFinish:true`、`deleteAppDataOnUninstall:false`。
- v0.1 不配置代码签名、不发布到更新源；安装包未签名，SmartScreen 可能提示，属内部试用可接受项，在 release-plan 记录。`artifactName: "Stardraft-${version}-setup.${ext}"`。
- `package.json` 的 `version` 为唯一版本来源，设置页通过 `app.getVersion()` 经 `AppInfo.version` 显示 `0.1.0`。

### 8.2 构建与验证顺序

1. `pnpm install`（`nodeLinker: hoisted` 与 `allowBuilds` 生效）→ 根 `postinstall` 确保 Electron 运行时已下载；不重建 better-sqlite3。
2. `pnpm typecheck && pnpm lint && pnpm test`。
3. `pnpm build` → `pnpm test:e2e`（用 `out/`）。
4. `pnpm dist:win` → 在 Windows 11 安装、启动、基本写作、导出、卸载重装数据保留检查。
5. Windows 10 x64 实机或 VM 执行安装、启动、基本写作、数据目录/版本显示冒烟（PRD NFR-07）；结果写入 test-report.md / release-plan.md。
6. 记录实际环境（OS build、Node、pnpm、Electron 版本）到 release-plan；不将未执行的平台验证写成通过。

---

## 九、测试与验证计划

### 9.1 测试分层与入口

| 层 | 工具/入口 | 覆盖内容 |
|---|---|---|
| 单元 | Vitest（Node 24）；`tests/unit/` | `core/word-count`、`core/document`、`core/progress`、`core/txt-export`、`core/filename`、`core/local-day`、共享 Zod helper |
| 集成 | Vitest + 临时 SQLite 文件；`tests/integration/` | 迁移、各 service 的事务/不变量、每日统计、级联删除、排序校验、设置默认值；不启动 BrowserWindow |
| 组件 | Vitest + jsdom + RTL/user-event；`tests/unit/renderer/` | 作品表单校验/错误、标题合法/非法状态、保存状态/错误条、进度与字数格式、导出对话框勾选半选逻辑 |
| E2E | Playwright `_electron.launch`；`tests/e2e/` | 真实 Electron 窗口的用户故事主路径与关键失败路径（见 9.2） |
| 手动验收 | 发布前检查单 | Windows 中文输入法组合输入、Windows 10 smoke、安装/卸载/重装、系统主题跟随、显示器变更后的窗口位置、真实打印级字体观感 |

- 所有测试使用隔离的 `STARDRAFT_USER_DATA_DIR`（每个测试临时目录）；测试结束清理。E2E 单 worker 顺序运行（应用单实例 + 共享 Electron 启动开销）。
- E2E 需先 `pnpm build`，通过 `_electron.launch({ args: ['.'], env: { ...process.env, STARDRAFT_USER_DATA_DIR: tempDir } })` 启动；测试通过可见 UI 与文件系统/导出文件断言，不通过内部 store 断言代替用户结果。
- 故障注入：仅在 `process.env.STARDRAFT_E2E === '1'` 时，主进程挂载 `globalThis.__stardraftTest`（如 `failNextSave()`、`failNextExport()`）；Playwright 用 `electronApp.evaluate` 触发。生产打包不启用（环境变量未设置时不挂载），不得把注入逻辑暴露到正常 UI。

### 9.2 必须覆盖的关键场景（对应 PRD 用户故事）

- **US-01/02：** 冷启动空库 → 新建作品 → 默认卷/章 → 修改元信息 → 重启后仍在；空书名/超长/非法目标字的字段错误；作品列表排序与上次章节回退；新建卷、卷内新章、重命名、同层拖拽排序、删除确认、最后一卷禁用、删除后的落点。
- **US-03：** 多段中文/中英混排输入、加粗/斜体、撤销/重做、纯文本粘贴（含 HTML 来源）、专注模式进入/退出、工具栏激活态；空格/换行不增加字数，标点计入。
- **US-04：** 停止输入后 1.5s 内保存；防抖期间切换章节/失焦/关闭窗口的 flush；保存失败（`failNextSave`）不丢编辑态、不切换、关闭弹阻断框；重试恢复；放弃关闭；强制结束后的已提交内容存在；保存原子性。
- **US-05：** 六个排版值改变立即生效与重启保留、恢复默认、主题切换与跟随系统（至少单元 + 手动）、缩进不写入正文。
- **US-06：** 字数样例（中文/英文/数字/标点/空白/全角空格/零宽字符/加粗斜体）、章卷全书汇总、目标与每日目标进度、超过 100% 的展示、今日净增正负、删除章节/卷/作品扣除今日新增（含空章与跨日删除）、跨午夜（服务注入 now 的集成测试；E2E 用测试钩子验证）。
- **US-07：** 全书/指定卷/指定章节导出；卷标题开关；原标题/编号两种标题；空章节；导出前保存失败中止；成功态路径/打开文件夹；写失败/取消；导出不改数据；UTF-8/行尾/空行断言。
- **US-08：** 数据目录显示/复制/打开（成功/失败注入）、窗口状态恢复与越界回退、重复启动聚焦已有实例、卸载重装数据保留（手动/安装包验收）。

### 9.3 覆盖率与质量门控

- 运行 `pnpm test:coverage`；阈值（PRD NFR-06）：**行覆盖率 ≥ 80%**。统计范围：`src/core/**/*.ts`、`src/main/services/**/*.ts`、`src/main/db/{client,repositories}.ts`、`src/main/ipc/{envelope,handlers}.ts`、`src/shared/{schemas,defaults}.ts`。排除：生成迁移、`.d.ts`、`src/main/index.ts` / `window.ts` 等必须启动 Electron 的薄适配器（由 E2E 覆盖）。
- 门槛只在 `pnpm test:coverage` 判定；`pnpm test` 的通过不能代替覆盖率。测试报告 `docs/v0.1/test-report.md` 必须记录命令、环境、通过/失败数、行覆盖率与未覆盖的高风险分支说明。
- 不以覆盖率替代场景：所有 US 至少一个 E2E 主路径；US-04/07 的关键失败路径必须有自动化测试。故障注入与手动项在 test-report 中单列。
- Lint/类型/Build 必须清零错误，不保留 warning 作为豁免；不通过 `eslint-disable` 掩盖类型/安全规则（确需豁免逐条注释理由并由评审确认）。

### 9.4 性能验收方法

- `scripts/perf-seed.mjs` 用临时 userData 生成 30 万字、200 章（以及单独 20,000 字章节）的测试书稿，通过服务/SQL 批量写入；不提交大数据文件。
- 用 Playwright 记录：应用 launch → 作品列表可见（NFR-03 ≤5s）；点击作品 → 编辑器可编辑（≤1.5s）；章节切换点击 → 新标题可见且可编辑（≤500ms）；20,000 字章节末尾用 `keyboard.type` 输入 500 个字符，以 `performance.now` 记录单次输入耗时与主线程长任务，检查无持续卡顿；30 万字 TXT 构建 + 写入耗时 ≤5s。
- 参考机规格按 PRD NFR-03 记录实测环境；若实测机低于参考机，同时给出实际规格并说明，不能把不同机器的数字混用。

---

## 十、实现顺序（在 tech 评审通过后）

| 阶段 | 内容 | 完成判据 |
|---|---|---|
| 0. 工程 spike（最先做） | 初始化依赖与 pnpm 配置；electron-vite 启动窗口；确认 better-sqlite3 Node-API 预编译在 Node 与 Electron 中均可打开临时库；确认 CSP 下生产构建可启动；确认 `pnpm build`、`pnpm test` 可跑 | 环境可行性验证通过；若工具链不兼容，先停下调整依赖并更新 TECH_STACK，不带病继续 |
| 1. 基础设施 | tokens/全局样式、共享 schema/类型、DB client + 迁移 + DDL、core 字数/日期/导出纯函数、IPC envelope + sender 校验 | 单元/迁移测试全绿；空库启动到列表 |
| 2. 数据与主要流程 | works/volumes/chapters 服务与 repositories、work tree、saveDraft/每日统计、设置、bootstrap；作品列表与 CRUD UI | 集成测试覆盖所有不变量；E2E 能新建作品并保存 |
| 3. 编辑器与工作台 | TipTap 配置/纯文本粘贴/专注模式/工具栏；SaveManager/标题校验/flush；目录、拖拽、删除、状态栏 | US-02–06 的 E2E 通过 |
| 4. 导出与关闭保护 | export core + 原子写入 + 对话框；关闭握手；窗口状态；数据目录/设置页 | US-04/07/08 关键路径通过；故障注入通过 |
| 5. 收尾验收 | 覆盖率、性能种子、Windows 11 全量验收、安装包/卸载重装、Windows 10 smoke、测试报告/发布文档 | NFR-06、NFR-03、NFR-07 有证据；人工验收通过 |

- 每个阶段只实现本阶段所需模块；不需要的 v0.2+ 表和抽象不在阶段 1 预建。
- 若阶段 0 失败或需要变更本技术方案的数据模型/IPC，先更新 `tech.md` 并评审，不在代码里悄悄改动契约。

---

## 十一、TECH_STACK 同步项

本次 v0.1 技术方案新增/锁定的依赖与版本已在 [TECH_STACK](../../specs/TECH_STACK.md) 记录：图标库 `lucide-react`、Radix 原语清单、测试/质量工具版本，以及运行时/Electron/TypeScript 的版本取舍。后续任何依赖增删与版本升级，必须先在 TECH_STACK §4 留决策记录。

---

## 十二、风险、未决项与应对

| 风险 / 未决项 | 影响 | 应对 / 验证 |
|---|---|---|
| Electron 45.8.2 + electron-vite 6 + Vite 8 的最新组合没有在本仓库实机验证过 | 可能阻塞初始化 | 阶段 0 先做最小窗口构建/启动/打包；不兼容时使用已验证的相邻稳定版，并更新 TECH_STACK 记录 |
| better-sqlite3 预编译加载失败（未来升级或封包路径问题） | 数据库无法打开 | Stage 0 已测 Node 与 Electron 45 运行时加载成功；若升级后失效，先停下验证并更新 TECH_STACK；不默认加回 ABI 重建脚本 |
| pnpm 自动安装无法下载 Electron 或放行构建脚本 | 新环境无法启动/打包 | 已确认 `nodeLinker: hoisted`、`allowBuilds`（esbuild、electron-winstaller）与根 postinstall；以干净临时 store 验证可重现 |
| 过严 CSP 导致空白页或 HMR 不通 | 应用不能启动 | 生产构建 E2E 验证 CSP；dev 仅允许本地 HMR；出现 CSP 违例首先按报错调整策略并记录 |
| Windows 10 x64 验收环境未准备好 | NFR-07 无法验收 | 在实现前准备实机或 VM；若仍缺，release-plan 标注为未验证，由验收人决定是否发布 |
| 中文输入法自动化覆盖有限 | IME 丢字/误触发可能漏测 | 标题与正文组合输入用 composition 事件处理；发布前人工用微软拼音验收并写入 test-report；自动化测 composition 期间不保存 |
| Windows 字体缺失/回退导致排版差异 | 观感不一致 | 按 design 回退链；Win10/Win11 人工核对系统字体；不打包字体文件 |
| 安装包未签名触发 SmartScreen 提示 | 内部试用安装体验 | v0.1 内部试用接受并说明；不把它写成已验证的签名发布 |
| 应用图标/品牌资源尚未正式提供 | 打包外观 | 先用简化星芒占位图标；正式图标后续替换，不影响功能验收 |
| 当前受限执行环境的 Electron 图形进程 IPC 被拒（Mojo `platform_channel` Access denied 0x5） | 默认沙箱内无法启动 Electron 窗口 | 用户已授权在 Electron 验证时使用更宽执行权限；2026-12-18 探针 BrowserWindow 已成功启动、加载 data URL、读取 DOM 并退出（exit 0）。产品窗口/CSP/E2E 后续在同样授权下验证 |
| 版本/范围蔓延 | 成本超预算、返工 | 按 §十 阶段与 §十一 依赖记录执行；新需求写入候选池，回到 PRD/技术评审 |

**评审后实测修正（2026-12-18，Stage 0）：** 运行时固定为 Node 24.15+（当前 v24.22.3）；better-sqlite3 13.2.0 使用 Node-API 预编译，不重建、不切换测试运行时；Vitest 直接在 Node 24 运行；pnpm 使用 `nodeLinker: hoisted` 并放行 `esbuild`、`electron-winstaller`；根 postinstall 下载 Electron 运行时。`com.stardraft.app`、Electron 45.8.2、TypeScript 5.9.3 等其余已确认项保持不变。

---

## 评审

**状态：** 已评审通过 — 2026-12-18，Rimon（对话确认）。

评审通过后进入 Stage 4：生成 `docs/v0.1/test-cases.md`，先写失败测试桩，再实现代码与测试报告。实施从 `tech.md` §十 的阶段 0 工程 spike 开始。
