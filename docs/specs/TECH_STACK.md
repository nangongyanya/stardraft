# 技术栈

> 星尘手稿（Stardraft）· 技术选型权威文档

**性质：** 长期有效文档，随实现与工具链同步；版本状态与门禁见 [progress](../misc/progress.md)。

---

## 1. 文档定位

本文是星尘手稿技术栈的唯一权威入口：

- 已确认且可直接执行的默认技术栈
- 尚未确认的 TBD 选型清单与判定标准
- 选型决策记录（留痕机制）
- 禁止误引入的依赖边界

**凡未在「2. § 已确认技术栈」中明确写定的内容，均视为 TBD，不得在代码、文档或部署说明中提前固化。**

本文件记录 v0.1 的技术选型基线；v0.1 的直接依赖精确版本见 [tech.md](../archive/v0.1/tech.md) §2.2，实际安装以 `pnpm-lock.yaml` 为准。版本规划见 [task-plan](../misc/task-plan.md)，系统结构见 [ARCHITECTURE](../ARCHITECTURE.md)。

---

## 2. § 已确认技术栈

| 类别 | 已确认选择 | 约束说明 | 决策日期 |
|------|-----------|---------|---------|
| 产品架构 | 本地优先（Local-first） | 写作、搜索、统计等核心能力离线可用；不依赖账号与自建服务端；AI 与同步均为可选能力，不进入核心数据链路 | 2026-12-18 |
| 发布平台 | Windows 10/11 x64 优先 | v1.0 以 Windows 为发布验收平台；macOS/Linux 保持架构兼容，但不列入 v1.0 验收，发布优先级见 §3 | 2026-12-18 |
| 桌面框架 | Electron 45.8.2（v0.1 锁定） | 主进程独占数据库与文件访问；渲染进程 `nodeIntegration: false`、启用 `contextIsolation` 与 `sandbox` | 2026-12-18 |
| 运行时 | Node.js 24 LTS（最低 24.15；当前 v24.22.3） | 开发与构建使用 Node 24；应用内主进程以 Electron 内置 Node 为准；不使用 Node 22 作为验收基线 | 2026-12-18 |
| 包管理 | pnpm 11.28.5 | 本仓库唯一的依赖管理器；只保留一份 lockfile，禁止混用 npm/yarn；仓库固定 `nodeLinker: hoisted`（Stage 0 实测避免 pnpm symlink 栈溢出） | 2026-12-18 |
| 语言/严格度 | TypeScript 5.9.3，`strict: true` | 类型配置集中在根 `tsconfig.json`；禁止 `as any`、`@ts-ignore`、`@ts-expect-error` | 2026-12-18 |
| 工程形态 | 单应用仓库（single package） | 目录边界代替 workspace 边界；出现第二个独立发布物时再评估拆包，不提前搭 monorepo | 2026-12-18 |
| 构建 | electron-vite 6.0.0 + Vite 8.4.4 | 统一产出 main / preload / renderer 三端产物；不引入 webpack 或 Electron Forge | 2026-12-18 |
| 界面 | React 19 + Tailwind CSS 4 + Radix UI 原语 | 只使用 Radix 原语 + 自有样式，不引入 Element Plus、Ant Design 等整套组件库 | 2026-12-18 |
| 状态管理 | Zustand 5.1.0 + Immer 11.2.15 | 仅管理界面状态与编辑态；作品正文、设定等主数据以主进程数据库为准，不在渲染进程复制一份持久化副本 | 2026-12-18 |
| 编辑器 | TipTap 3.35.2（ProseMirror） | 正文以 ProseMirror JSON 为唯一存储真源，不以 HTML 或纯文本落库；不并行引入第二套编辑器框架 | 2026-12-18 |
| 拖拽排序 | `@dnd-kit` 6.3.1（core） | 仅用于章节树、大纲卡片等列表排序；不自行实现通用拖拽 | 2026-12-18 |
| 图标 | `lucide-react` 1.94.0 | 统一 16/20px 线性图标；不引入图标字体、远程图标或位图图标 | 2026-12-18 |
| 数据存储 | SQLite 3（better-sqlite3 13.2.0），WAL 模式；FTS5 用于 v0.3 检索 | 数据库只在主进程打开；数据目录为 Electron `userData` 下的 `Stardraft`；渲染进程通过 IPC 访问 | 2026-12-18 |
| 数据访问与迁移 | Drizzle ORM 0.45.4 + drizzle-kit 0.31.11 | schema 由 TypeScript 定义；迁移 forward-only；写迁移前必须评估备份策略 | 2026-12-18 |
| 配置与密钥 | 应用设置存 SQLite；密钥经 Electron `safeStorage` 加密后落库 | 不使用 `electron-store`；禁止在配置、日志、源码中出现明文 API Key | 2026-12-18 |
| 进程通信 | `contextBridge` + 类型化 IPC channel + Zod 校验 | channel 契约集中在 `src/shared/`；preload 只暴露最小业务 API，不把 `ipcRenderer` 原样透传 | 2026-12-18 |
| 测试 | Vitest 5.1.2（单元/集成）+ Playwright 1.66.1（Electron E2E）+ React Testing Library（关键组件）；Vitest 直接在 Node 24 运行 | 核心业务逻辑与 IPC 处理必须有单元/集成测试；界面流程走 BDD E2E；覆盖率门控见各版本 tech | 2026-12-18 |
| 打包 | electron-builder 26.18.0（Windows NSIS） | 每个交付版本产出可安装包；代码签名策略在 v1.0 前确认 | 2026-12-18 |
| 代码质量 | ESLint 10.17.0 + Prettier 3.10.3 | 统一配置；类型检查、lint、测试作为交付前必跑项 | 2026-12-18 |
| 日志 | electron-log 5.4.4 | 仅记录技术日志与错误栈；默认不写入正文内容，不记录密钥与完整提示词中的敏感信息 | 2026-12-18 |
| 自动更新 | electron-updater | 只在 v1.0 引入；更新源与签名方案见 §3 | 2026-12-18 |
| 服务端 | 无自建后端 | v0.1–v0.6 不需要服务器；v0.6 的 AI 只连接用户配置的外部服务；原定同步已改为 v1.x+候选、不排期 | 2026-12-20 |
| AI 接入 | 主进程内调用 OpenAI 兼容 HTTP 接口，流式返回 | 只在 v0.6 引入；用户主动触发；默认不自动生成、不自动改写正文；接口与密钥管理不依赖业务库结构 | 2026-12-18 |
| 导出/打包（v0.2） | `docx` 9.18.0 + `fflate` 0.8.4 | 仅主进程使用；MIT、纯 JS、不依赖 Office/Pandoc；DOCX 由 `docx` 生成，EPUB 与作品包 ZIP 由 `fflate` 生成/读取；Markdown 序列化与段级 diff 由项目内实现 | 2026-12-19 |
| 中文全文检索（v0.3） | SQLite FTS5 `tokenize='trigram'` 作为候选索引 + 主进程 Unicode 精确匹配回退；不新增运行依赖 | 2 字词与含标点/空格的查询由回退精确扫描；所有命中都经同一套字面匹配/摘要逻辑。派生索引可重建，持久队列与源数据写入同事务入队 | 2026-12-19 |

---

## 3. § TBD 选型清单

| 类别 | TBD 项 | 候选方向 | 选型标准 | 目标里程碑 |
|------|--------|---------|---------|-----------|
| 同步 | 同步协议与远端存储 | WebDAV / S3 兼容存储 / 自建服务 | 不要求运营服务器优先；冲突可检测且保留双版本；Windows 文件锁与路径行为可靠。原 v0.7 已移入候选池，不承诺版本 | v1.x+ 候选（不排期） |
| 校验 | 中文错别字检查方案 | 本地词典 / 第三方 API / 只做敏感词 | 离线、误报可控、不阻塞发布；达不到标准则 v0.5 只交付敏感词与基础格式检查 | v0.5 |
| 发布 | 自动更新托管与 Windows 代码签名 | GitHub Releases / 自建静态服务器 / S3；无签名 / OV 或 EV 证书 | 发布权限可控、下载可达；签名成本与用户信任度平衡 | v1.0 |
| 平台 | macOS / Linux 发布范围与签名公证 | 仅 Windows / Windows+macOS / 三端 | 用户分布、维护成本、签名与公证成本 | v1.0 前 |
| 运维 | 崩溃报告与匿名遥测 | 不做 / Sentry 兼容服务 / 自建 | 默认隐私优先；不得上传正文；成本可接受 | v1.0 |

---

## 4. § 选型决策记录

| 日期 | 决策项 | 候选 | 结论 | 决策人 |
|------|--------|------|------|--------|
| 2026-12-18 | 产品架构 | 本地优先 / 云优先 | 选择本地优先；理由：离线可写、数据归用户、无服务器运维成本，符合作家对稿件的隐私预期 | 项目负责人 |
| 2026-12-18 | 桌面框架 | Electron / Tauri | 选择 Electron；理由：团队与计划均为 TS 单语言栈，SQLite、打包与自动更新生态成熟；接受更大的安装包与内存占用 | 项目负责人 |
| 2026-12-18 | 前端框架 | React 19 / Vue 3 | 选择 React 19；理由：与已选的 TipTap、Zustand、dnd-kit 生态一致，渲染层只维护一套框架 | 项目负责人 |
| 2026-12-18 | 数据存储 | SQLite / 按章 Markdown 文件 / 单个 JSON | 选择 SQLite；理由：事务保证自动保存与快照一致，FTS5 支持全文检索，统计与设定关系查询成本低；可读性与迁移风险用导出/备份弥补 | 项目负责人 |
| 2026-12-18 | 编辑器 | TipTap / CodeMirror 6 / 原生 textarea | 选择 TipTap；理由：所见即所得更适合网文作者，扩展与文档模型足以承载批注等后续能力；CodeMirror 偏向源码编辑，不作为主编辑器 | 项目负责人 |
| 2026-12-18 | 工程形态 | 单应用 / monorepo | 选择单应用；理由：当前只有一个桌面产物，避免 workspace 构建与依赖管理成本；出现第二个独立发布物时再评估拆包 | 项目负责人 |
| 2026-12-18 | 界面方案 | Tailwind + Radix / Element Plus / Ant Design | 选择 Tailwind + Radix；理由：写作界面需要高密度自定义排版与主题，基础控件可控，避免整套组件库的样式约束与包体开销 | 项目负责人 |
| 2026-12-18 | 状态管理 | Zustand + Immer / Redux Toolkit | 选择 Zustand + Immer；理由：界面状态轻量，减少模板代码；主数据以 IPC 查询结果为准，避免双份持久化状态 | 项目负责人 |
| 2026-12-18 | 发布平台 | Windows 优先 / 三端并行 | 选择 Windows 优先；理由：先在一个平台完成数据安全与写作体验验证，减少签名与发布维护成本；架构保持跨平台能力 | 项目负责人 |
| 2026-12-18 | 开发运行时版本 | Node.js 22 LTS / Node.js 24 LTS | 采用 Node.js 24 LTS（当前 v24.22.3；最低 24.15），Node 22 不再作为验收基线；理由：当前工具链（Vitest 5、jsdom 31）需要受支持的较新 24 LTS；主进程仍以 Electron 内置 Node 为准 | 项目负责人 |
| 2026-12-18 | v0.1 依赖版本锁定 | 各包 npm latest / 保守旧版本 | 按 tech.md §2.2 精确锁定（无 `^`/`~`）；TypeScript 取 5.9.3 而非 latest 7.1.2（typescript-eslint 8.76.0 的 peer 要求 `<6.1.0`）；Electron 45.8.2、React 19.3.1、TipTap 3.35.2、Vite 8.4.4、better-sqlite3 13.2.0；按各包 peer 兼容性选定后以 pnpm-lock.yaml 固化 | 项目负责人 |
| 2026-12-18 | 图标库 | lucide-react / 手写 SVG / 图标字体 | 选择 lucide-react 1.94.0；理由：统一线性风格、按需引入、无网络字体依赖；尺寸与描边遵循 design | 项目负责人 |
| 2026-12-18 | better-sqlite3 加载策略（Stage 0 实测） | Node-API 预编译 / 为 Electron 重建 | 13.2.0 自带 win32-x64 Node-API 预编译（`gypfile: false`），在 Node 24.22.3 与 Electron 45.8.2 中均加载成功（SQLite 3.54.1，FTS5 enabled）；不执行 electron-rebuild、不添加 install-app-deps；Vitest 直接用 Node 24 | 项目负责人 |
| 2026-12-18 | pnpm 链接器（Stage 0 实测） | symlink / hoisted | pnpm 11.28.5 的默认 symlink 布局在本机触发 `ERR_PNPM_SYMLINK_FAILED`（symlinkAllModules 栈溢出）；改用 `nodeLinker: hoisted` 后安装成功；`allowBuilds` 放行 esbuild、electron-winstaller；根 postinstall 下载 Electron 运行时 | 项目负责人 |
| 2026-12-19 | v0.2 DOCX/EPUB/Markdown 导出选型 | docx / docxtemplater / Pandoc 外部进程；Epub 生成库；Markdown 库 | 采用 `docx@9.18.0`（MIT，Node ≥16）生成 DOCX；`fflate@0.8.4`（MIT，零依赖）生成 EPUB 与作品包 ZIP；不引入 Markdown 解析库与 diff 库（项目内处理段落与段级 LCS）；不使用 Pandoc/Office；见 [v0.2 tech](../archive/v0.2/tech.md) §二 | 项目所有者（v0.2 tech 评审通过，2026-12-19） |
| 2026-12-19 | v0.3 中文全文检索选型 | SQLite FTS5 trigram + 主进程精确回退 / 分词后建 FTS5 / 外部搜索引擎 | 选择 SQLite FTS5 trigram 候选 + 主进程 Unicode 精确匹配回退；2 字词/含标点查询不能只靠 trigram；**不新增运行依赖、不启动外部服务**；索引为派生数据，使用持久队列 + 可重建状态机，不拖累正文保存；见 [v0.3 tech](../archive/v0.3/tech.md) §二、§四 | 项目所有者（v0.3 tech 评审通过，2026-12-19） |
| 2026-12-23 | v1.3 Markdown 只读预览渲染 | 自研行级解析 / `marked` / `markdown-it` | 采用 `marked@18.4.1`（精确锁定，MIT，零运行时依赖）；只用 `lexer()` 的 token 树，渲染层自写 token→React（不生成 HTML、不用 `innerHTML`/`dangerouslySetInnerHTML`、不引 sanitizer；链接不产出 `<a>`、图片不产出 `<img>`）；**字段内容原样存取，不做任何 Markdown→纯文本转换**，`marked` 仅服务于只读预览；导出侧继续用既有自研段落序列化；`marked` 只允许在渲染层 import（主进程用 `externalizeDepsPlugin` + ESM-only 包有加载风险）；与 2026-12-19「不引入 Markdown 解析库」记录并存，那条约束的是导出侧；见 [v1.3 tech](../v1.3/tech.md) §二 | 项目所有者（v1.3 tech 评审通过，2026-12-23） |
| 2026-12-24 | v1.5 人物关系图渲染与布局 | `d3-force` / `cytoscape` / `vis-network` / `sigma` / `react-flow` / 手写确定性布局 | 不引入任何图可视化或力导向依赖：SVG 直出 + `src/core/graph-layout.ts` 手写 300 轮确定性布局（FNV-1a 种子 + mulberry32），同数据位置可复现；理由：100 人/300 边规模下单库体积与依赖风险大于收益，且节点文字必须可被系统查找与读屏识别（排除 Canvas）；见 [v1.5 tech](../v1.5/tech.md) §二、§九 | 项目所有者（v1.5 tech 评审通过，2026-12-24） |

---

## 5. § 禁用依赖

- 禁止在渲染进程开启 `nodeIntegration` 或使用 `remote` 模块，禁止在渲染进程直接访问文件系统、数据库与任意 Node API。
- 禁止把 `localStorage`、IndexedDB 作为稿件、设定、快照等业务数据的真源；业务数据一律通过主进程 IPC 访问 SQLite。
- 禁止在 TypeScript 代码中使用类型压制（`as any` / `@ts-ignore` / `@ts-expect-error`）——修类型，不绕过。
- 禁止绕过 pnpm 直接调用 npm/yarn 的安装命令。
- 禁止同时引入第二套前端框架或整套组件库（Vue、Element Plus、Ant Design 等）；界面实现统一使用 React + Tailwind + Radix。
- 禁止在主编辑器之外再引入 CodeMirror、Slate、Lexical 等第二套编辑器；如确有需要，必须在当版本 `tech.md` 留决策记录。
- 禁止同时使用 `better-sqlite3` 与 `sqlite3` 两种 SQLite 驱动。
- 禁止用 `electron-store` 等额外配置存储方案替代 SQLite 设置表；禁止将密钥以明文写入配置文件、日志或数据库。
- 禁止在渲染进程直接发起 AI 或同步网络请求；必须经主进程并保持用户可见、可取消、可追溯。
- 禁止在没有决策记录的情况下升级 Electron、React、TipTap、SQLite 的大版本；补丁版本只做修复，不做无关依赖升级。
- 禁止在 typescript-eslint 未明确支持前将 TypeScript 升到 6/7；v0.1 锁定 5.9.3。
- 禁止为 better-sqlite3 13.2.0 添加 electron-rebuild / electron-builder install-app-deps 等重复 ABI 重建步骤（它使用 Node-API 跨运行时预编译）；也禁止为它另建第二套 Node ABI 的二进制副本。升级大版本前先重新验证预编译策略。
- 禁止每次修改都重新生成整文件、整模块或整仓库；遵守当前版本的边界与最小改动原则（见 [task-plan](../misc/task-plan.md) §四）。

---

## 6. 当前状态总结

**运行时与工程基础：** Node.js 24 LTS（最低 24.15；当前 v24.22.3）+ pnpm 11.28.5（`nodeLinker: hoisted`）+ TypeScript 5.9.3 strict；electron-vite 6.0.0 + Vite 8.4.4 构建，单应用仓库，ESLint 10.17.0 + Prettier 3.10.3 + Vitest 5.1.2 + Playwright 1.66.1；Vitest 直接运行于 Node 24。

**前端/界面：** React 19.3.1 + Tailwind CSS 4.3.5（`@tailwindcss/vite` 引入基础 reset；v0.1 组件使用引用 `tokens.css` 的语义类）+ Radix UI 原语 + Zustand 5.1.0；TipTap 3.35.2 为唯一编辑器，`lucide-react` 1.94.0 提供图标。`@dnd-kit` 6.3.1 与 Immer 11.2.15 仍为已锁定依赖，但 v0.1 的目录拖拽实际使用原生 HTML5 Drag and Drop，Zustand 未接 Immer 中间件（实现偏差记录在案，未来若重做拖拽再评估）。

**主进程/数据：** Electron 45.8.2；better-sqlite3 13.2.0（Node-API 预编译，无需重建）+ Drizzle ORM 0.45.4（WAL、synchronous FULL）；v0.3 起 FTS5 trigram 与主进程精确回退承担全文检索；`contextBridge` + 类型化 IPC + Zod 4.6.7；设置存 SQLite（v0.1 无密钥）；electron-log 5.4.4 记录技术日志。

**业务核心：** 本地优先，无自建后端；写作、搜索、统计离线可用；AI 是 v0.6 的已验收可选外部集成；同步已移入 v1.x+候选池，不在 v0.x 排期。

**部署：** electron-builder 26.18.0 产出 Windows NSIS 安装包；自动更新从 v1.0 开始。

TBD 共 5 项：同步协议与远端、中文错别字检查、自动更新托管与 Windows 签名、macOS/Linux 发布范围、崩溃与匿名遥测。（中文检索分词与 DOCX/EPUB/Markdown 选型已于 2026-12-19 解决，见 §4。）

**v0.5 决策记录（2026-12-19）：** 素材库、起名器、内置模板、Aho–Corasick 敏感词/异常标点检查与写作统计全部使用既有 TypeScript/Web Crypto/Clipboard/SQLite 实现，**新增运行依赖 0、开发依赖 0**。中文错别字检查按已确认 v0.5 PRD 明确不做，TBD 标记为**延后候选**，不阻塞 v0.5；内置词表/姓名/模板为本项目整理的静态数据，不引入来源不明外部词库或联网服务。

**v1.0 决策记录（2026-12-20）：** 所有者回复「v1.0 tech 通过」，批准新增精确运行时依赖 **electron-updater 6.8.11**（仅主进程；配合既有 electron-builder 26.18.0），用于 v1.0 更新检查/下载/安装。未新增其他运行或开发依赖；不接支付 SDK/遥测。更新默认禁用，只有构建显式提供合法 HTTPS `STARDRAFT_UPDATE_URL` 与签名策略才启用；生产托管与 Windows 签名仍由所有者提供，未提供前真实验收保持阻塞。新增 electron-updater 后须复验打包与启动。

**v1.0 关闭记录（2026-12-20）：** 项目所有者确认人工验收通过，v1.0.0 未签名内部试用包关闭。更新托管/代码签名 TBD **未解决**，因此该包内置配置为 disabled、不会请求更新；这是经所有者验收的已知发布限制，不是“自动更新已可用”。平台范围为 Windows x64 内部试用；macOS/Linux、遥测/崩溃上传和同步候选未纳入本次交付。

**v1.1 决策记录（2026-12-21 确认）：** 所有者回复「v1.1 tech 通过，进入 Stage 4」，批准**不新增运行或开发依赖**，沿用 Drizzle/Zod、React/Radix、主进程 `crypto` 与 v0.6 AI 客户端；新增 Drizzle 正向迁移 `0007`（实际为 `drizzle/0007_v11_story_bible.sql`，由 Drizzle 生成后仅将两处 SQLite 重建改为兼容的 ADD COLUMN）与作品包 v4。Stage 4 自动化门禁已通过（见 `docs/v1.1/test-report.md`），待人工验收；若后续实施必须新增包，先更新本决策表并回所有者确认。
