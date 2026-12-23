# 贡献规范

> 星尘手稿（Stardraft）· 代码贡献与协作规范

**性质：** 长期有效文档，随实现与工具链同步；版本状态与门禁见 [progress](../misc/progress.md)。

---

## 一、分支策略

### 当前仓库约定

- 默认分支为 `main`；当前是单人维护、按版本门控推进的阶段，不强制每个小改动建分支。
- 如启用分支协作或 PR，使用以下短分支前缀，从 `main` 创建并在合并后删除：

| 前缀 | 用途 | 示例 |
|---|---|---|
| `feat/` | 新功能 | `feat/v0.1-editor` |
| `fix/` | Bug 修复 | `fix/save-close-race` |
| `chore/` | 依赖、构建、配置 | `chore/lock-pnpm` |
| `docs/` | 文档 | `docs/instantiate-standards` |
| `refactor/` | 不改行为的重构 | `refactor/txt-export` |

- 不直接向共享 `main` 强推；有远端协作时通过 PR 合并。
- 当前运行模式是单版本推进：**同一时间只开发一个版本（v0.1）**。不要为未来版本开分支或预建抽象。
- 提交只由人工明确要求时执行；Agent 不擅自 commit、reset、rebase 或覆盖用户改动（见根 `AGENTS.md` §8）。

---

## 二、提交规范

自 v0.1 实现起，新提交建议遵循 [Conventional Commits](https://www.conventionalcommits.org/zh-hans/v1.0.0/)；既有历史不追溯改写。

```text
<type>(<scope>): <subject>

[optional body]
```

### 类型（type）

| 类型 | 说明 |
|---|---|
| `feat` | 新功能（必须落在当前版本 PRD 范围内） |
| `fix` | Bug 修复 |
| `test` | 测试、测试夹具、覆盖率配置 |
| `docs` | 文档变更 |
| `refactor` | 不改行为的重构；v0.1 内不鼓励顺手做 |
| `chore` | 构建、依赖、配置、迁移文件 |
| `perf` | 性能优化 |

### 作用域（scope）

| scope | 说明 |
|---|---|
| `main` | Electron 主进程生命周期、窗口、关闭握手 |
| `db` | schema、迁移、repositories、SQLite 设置 |
| `ipc` | 通道契约、校验、envelope、preload |
| `services` | works/volumes/chapters/settings/stats/export 服务 |
| `core` | 不依赖 Electron 的纯逻辑（字数、进度、TXT 导出等） |
| `renderer` | React 页面、组件、状态 |
| `editor` | TipTap 编辑器与保存协调 |
| `export` | TXT 导出对话框与文件写入 |
| `docs` | 文档 |
| `deps` | 依赖与版本锁定 |
| `tests` | 测试基础设施 |

**示例：**

```text
feat(core): add word-count function for ProseMirror documents
fix(editor): flush pending draft before switching chapters
test(services): cover daily net change across local midnight
docs: instantiate project engineering standards
```

---

## 三、代码规范

### 通用

- **严禁** 类型压制：`as any` / `@ts-ignore` / `@ts-expect-error`；修类型，不绕过。
- **严禁** 空 `catch` 块；捕获后要么处理可恢复错误，要么记录日志并映射为用户可读错误。
- 新增文件必须有完整类型；共享类型/Zod schema 放在 `src/shared/`，不要在各处重复定义。
- 不提交 `node_modules/`、`out/`、`release/`、`coverage/`、`test-results/`、`playwright-report/`、`.pnpm-store/`、`.electron-cache/`。
- 不把真实稿件正文、用户数据目录、密钥或 token 写进仓库、截图或测试报告。
- 改动保持最小；不顺手重构无关代码、不做全仓格式化、不升级无关依赖。

### 命令与配置

| 项 | 约定 |
|---|---|
| 类型检查 | `pnpm typecheck`（strict TS，Node 侧/Web 侧分开） |
| Lint | `pnpm lint`（ESLint 10 flat config，`eslint.config.mjs`） |
| 格式化 | `pnpm format:check`（Prettier 3.10.3；辅助项） |
| 测试 | 见 [TEST_STANDARDS.md](./TEST_STANDARDS.md) 与 [RUNBOOKS](../RUNBOOKS.md) §四 |
| 构建 | `pnpm build`（electron-vite 6.0.0 + Vite 8.4.4） |

### 语言/框架特定规范

| 约定 | 要求 |
|---|---|
| 技术栈与版本 | 以 [TECH_STACK.md](./TECH_STACK.md) 和 [tech.md](../archive/v0.1/tech.md) §2.2 为准；精确版本、无 `^`/`~`；升级需在 TECH_STACK §4 留决策记录 |
| 包管理 | 只能用 pnpm 11.28.5；`pnpm-workspace.yaml` 维持 `nodeLinker: hoisted` 与 allowBuilds，不改成 symlink 布局，不混用 npm/yarn |
| 路径别名 | `@shared/*` → `src/shared/*`，`@core/*` → `src/core/*`；在 electron-vite、tsconfig、Vitest 中保持一致 |
| 主进程 | 唯一数据写入者；数据库、文件、系统对话框、剪贴板、窗口操作只在主进程；使用同步 better-sqlite3 + Drizzle 事务 |
| 渲染层 | React 19 + Tailwind CSS 4 + Radix 原语 + Zustand/Immer；不直接访问 Node/fs/DB；业务数据只经 preload 白名单 API |
| IPC | 所有 invoke 返回 `Result<T>`；入参用共享 Zod 校验（主进程二次校验）；校验 sender 为主窗口；不暴露 `ipcRenderer` |
| 编辑器 | TipTap 3.35.2；正文只允许 doc/paragraph/text + bold/italic，落库为 ProseMirror JSON；不引入第二套编辑器 |
| 状态 | 主数据以 SQLite 为准，渲染层 store 只做 UI 投影；不把 Editor 实例或大段正文 JSON 塞进 Zustand |
| 样式 | 遵守 [DESIGN.md](./DESIGN.md) 的令牌与组件模式；不写散落的颜色字面量，不引入第二套 UI 框架 |
| 原生模块 | better-sqlite3 13.2.0 使用 Node-API 预编译，不重建、不添加 electron-rebuild/install-app-deps；测试直接在 Node 24 运行 |
| 数据安全 | 保存走 §tech.md §6.1；事务内同时更新正文、字数、每日净增；失败不静默清除 dirty，不静默关闭 |
| 范围 | 只实现当前版本 PRD/design/tech 已确认内容；新想法写入 task-plan §九候选池，不临时加范围 |

### 包管理

- 安装/删除依赖统一使用 pnpm；禁止 npm、yarn 或手工改 `node_modules`。
- 精确版本写入 `package.json`；提交 `pnpm-lock.yaml`；不要提交 `.pnpm-store/`。
- 安装依赖前先确认已有 `TECH_STACK.md` 记录；没有记录就先补决策记录再安装。

---

## 四、Pull Request 规范

### PR 标题

与提交格式一致：`<type>(<scope>): <subject>`。

### PR 描述模板

```markdown
## 变更内容
<!-- 本次实现了当前版本 PRD 的哪些条目；没有做哪些 -->

## 影响范围
<!-- 模块 / 数据 / IPC / 文档 -->

## 测试方式
<!-- 已运行的命令与结果；对应 test-cases 场景 ID；未执行项及原因 -->

## 注意事项
<!-- 新依赖决策、迁移、需要人工验收的项 -->
```

### 合并前检查清单

- [ ] 变更属于当前版本 PRD 范围，没有 v0.2+ 功能或预留抽象
- [ ] PRD 已确认、design/tech 已通过对应评审（见 task-plan §五）
- [ ] 测试先行：对应 TDD 桩/BDD 场景已存在；`pnpm test` 通过
- [ ] `pnpm typecheck`、`pnpm lint`、`pnpm build` 通过（报告里附命令与结果）
- [ ] 涉及核心/持久化/IPC 的改动满足覆盖率门槛（`pnpm test:coverage`）
- [ ] 无类型压制、无空 catch、无未处理 Promise
- [ ] 没有把密钥、用户正文、测试产物或缓存目录带入提交
- [ ] 相关文档同步更新（TECH_STACK / tech / DATABASE / DESIGN / RUNBOOKS / INDEX / progress）
- [ ] 未执行的验证明确标注“未执行”，不写成通过

---

## 五、发布流程

v0.1 没有服务器部署；发布形态是本机 Windows NSIS 安装包。构建、验证、回滚与数据留档见 [RUNBOOKS §五](../RUNBOOKS.md#五构建发布与回滚)；用户侧说明和团队发布清单见 `docs/archive/v0.1/release-note.md`、`docs/archive/v0.1/release-plan.md`（Stage 5）。

```powershell
pnpm verify
pnpm dist:win
```

> 发布前先完成对应版本的门控；v0.1 内部试用不签名、不自动更新。
