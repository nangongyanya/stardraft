# Stardraft · 星尘手稿

> 面向中文网文作者的本地优先 Windows 桌面写作工具。

星尘手稿（Stardraft）把长篇创作从灵感、设定、大纲到成稿留在同一台电脑。作品、正文、历史快照、设定、素材与 AI 生成历史保存在本机 SQLite 数据库；不需要账号，核心写作可完全离线。AI 仅在你配置自己的 OpenAI 兼容服务并主动点击生成时联网。

**当前版本：** 1.0.0（内部试用就绪，人工验收通过；Windows x64，未签名，未对外公开发布）

**项目仓库：** [Gitee · nangongyanya/stardraft](https://gitee.com/nangongyanya/stardraft)

## 界面预览

> 截图取自当前版本的真实界面（1480×940）。演示作品、素材与 AI 回复为内置示例/本地演示服务的合成内容，不含真实用户稿件；AI 截图使用本地演示模型服务，不代表真实服务商输出。

### 写作工作台

![写作工作台：卷章目录、正文编辑器、专注写作与发布前检查](docs/assets/screenshots/writing.png)

### 首页：开源仓库与自愿赞助

| 作品库首页：Gitee 地址与可折叠赞助入口 | 展开「投喂作者」：支付宝与微信收款码 |
| --- | --- |
| ![作品库首页](docs/assets/screenshots/home.png) | ![赞助入口展开](docs/assets/screenshots/sponsor.png) |

### 大纲与创作中心

| 章节大纲 / 作品大纲独立全宽标签 | 创作中心 · 素材库（示例素材） |
| --- | --- |
| ![大纲模块](docs/assets/screenshots/outline.png) | ![创作中心素材库](docs/assets/screenshots/creative-center.png) |

### AI 助手：章节正文（大纲成文）

![AI 助手：上下文选择、章节正文流式结果与差异预览](docs/assets/screenshots/ai-assistant.png)

### 首次启动引导

![欢迎来到星尘手稿：本地优先、开始写、不怕写坏、按自己的节奏](docs/assets/screenshots/welcome.png)

## 功能特性

- **作品与目录**：创建/编辑作品，以卷和章组织长篇；拖拽排序、就地重命名、章节状态、全文检索（约 100 万字 / 500 章基准）、卡片视图。
- **沉浸式写作**：段落、加粗、斜体、撤销/重做；字体、字号、行距、页宽、首行缩进、深浅主题、专注模式与快捷键帮助（F1）。
- **自动保存与字数**：800ms 防抖/5s 最大等待、切换/导出/关闭前强制保存；保存失败保留草稿并阻止破坏性操作。本章/卷/全书/今日新增、作品与每日目标。
- **数据安全**：历史快照、回收站、本地自动/手动备份与校验恢复、异常退出提醒、数据库完整性检查、迁移前与恢复前备份。
- **导入导出**：UTF-8 TXT/Markdown 批量导入；TXT/Markdown/DOCX/EPUB 导出；`.stardraft` 作品包（含 v3 设定数据，兼容 v1/v2 导入）。
- **大纲与情节**：作品大纲与章节大纲分开全宽编辑并自动保存；情节线/伏笔、章节关联与反查。
- **设定库**：人物/地点/势力/物品/规则五类实体、别名标签、人物关系、手动时间线；写作侧栏设定速查。
- **创作中心**：全局素材库与光标插入、离线中文起名器、开书模板、发布前敏感词/格式检查与自定义词库、写作统计与每日目标历史。
- **AI 辅助（v0.6，7 类）**：续写、扩写、缩写、润色、起名、章节大纲、章节正文（大纲成文）。支持常用服务商预设/自定义 OpenAI 兼容地址、多配置与系统安全存储加密 Key、只读内置与自定义 Prompt 模板、上下文来源与字数预算、上一章结尾承接（最近约 3000 字）、流式预览/取消、差异确认、Ctrl+Z 与历史回退。默认每次手动单次请求，无自动重试/整书自动生成；结果未确认不写稿。
- **v1.0 发布体验**：全新空库欢迎引导（可跳过/重开）、本地只读示例《雪落之夜》（复制才进入作品与统计）、帮助与更新中心、首页 Gitee 仓库地址与复制/打开、轻松自愿的支付宝/微信赞助入口（默认折叠、本地静态收款码，无支付 SDK/解析/统计）、无障碍语义与焦点改进、reduced-motion。
- **升级中心**：内置更新状态机与 `electron-updater`；**当前内部试用包默认禁用应用内自动更新**，不会发起更新请求。合规 HTTPS 更新源、签名策略与真实更新安装验证完成前不启用，后续升级请手动使用内部安装包与备份。

## 数据、隐私与网络

- **本地优先**：无账号、无遥测、无远程字体/统计。正文、快照、设定、素材与 AI 历史只保存在本机；赞助图片与文案本地打包。
- **数据位置**：默认 `%APPDATA%\Stardraft\`；备份在 `backups/`。卸载默认不删除数据。可在「设置 → 数据与安全」备份/恢复。
- **AI 隐私**：只有配置服务商并明确点击生成，才把所选上下文与 Prompt 发送给你填写的 Base URL；远程必须 HTTPS、仅本机回环允许 HTTP；API Key 经 Electron `safeStorage` 加密、只写不读；错误脱敏；可随时取消，无自动重试。
- **外部链接/更新**：首页仓库仅通过主进程打开固定 Gitee URL；更新构建需显式 HTTPS feed + required 签名策略，否则 disabled 零请求。当前发布包未启用真实更新。
- **升级**：提示先备份；迁移 forward-only，升级后不要用旧版本直接打开已迁移数据库；v1.0 不新增迁移。详见 [发布计划](./docs/v1.0/release-plan.md)。

## 技术栈

- **运行时**：Electron 45.8.2 + Node.js 24
- **界面**：React 19.3.1 + TypeScript 5.9.3；TipTap / ProseMirror、Radix UI、lucide-react
- **数据**：SQLite（better-sqlite3）+ Drizzle ORM；Zod 校验；electron-log；electron-updater 6.8.11（默认禁用）
- **打包与测试**：electron-vite、electron-builder 26.18.0（Windows NSIS）、Vitest 5、Playwright 1.66
- **导出**：docx、fflate；Markdown 与差异比较为自研纯函数

## 快速开始

环境：Windows 10/11 x64，Node.js 24（>=24.15.0，<25），pnpm 11.28.5。

```bash
pnpm install
pnpm dev
pnpm build
pnpm dist:win
```

`pnpm build` 输出 `out/`；`pnpm dist:win` 生成未签名 NSIS 到 `release/`。未配置更新源时生成的包默认禁用自动更新。

```bash
pnpm typecheck
pnpm lint
pnpm test
pnpm test:coverage
pnpm test:e2e
STARDRAFT_PERF=1 pnpm test
```

最终证据：typecheck/lint/build 通过；Vitest **223 passed / 9 skipped**；行覆盖 **85.25%**；性能开启 **232/232**；E2E **37/37**。详见 [v1.0 测试报告](./docs/v1.0/test-report.md)。

## 升级与当前发布限制

- 内部试用安装包：`release/Stardraft-1.0.0-setup.exe`（未签名；指纹与回滚见 [v1.0 发布计划](./docs/v1.0/release-plan.md)）。未对外公开发布。
- **真实自动更新未验证**：没有生产 HTTPS feed、Windows 签名证书与 1.0.1 更新包；当前包显示“此构建未启用应用内自动更新”。请不要把它当成自动更新已可用。
- **未单独测**：应用启动耗时、RSS 内存、长流 CPU；Narrator/125%/150% 缩放人工审计。已有 service 性能基准：100 万字/500 章打开目录最大 18.8ms、保存 8.8ms、搜索回归 23ms。
- 未签名包可能触发 SmartScreen；仅从确认的内部渠道获取。赞助纯自愿，不影响功能、不卖会员；收款码为所有者提供原图，实际付款与退款由所有者线下处理。

## 项目结构

```
src/
├── core/       # 纯业务逻辑：字数、导出、差异、检索、模板、AI/首页/示例/快捷键等
├── main/       # Electron 主进程：DB/迁移、IPC、导入导出、备份、AI、更新、外链
├── preload/    # contextBridge 白名单 API
├── renderer/   # React 界面、组件、状态、样式与本地资源
└── shared/     # 共享类型、IPC 通道与 Zod schema
docs/           # 需求/设计/技术/测试/发布文档，见 INDEX
tests/          # Vitest 单元/集成/条件性能与 Playwright Electron E2E
```

## 文档

- [文档索引](./docs/INDEX.md)
- [版本规划与门控](./docs/misc/task-plan.md) · [当前进度](./docs/misc/progress.md)
- [架构](./docs/ARCHITECTURE.md) · [数据库](./docs/DATABASE.md) · [技术栈](./docs/specs/TECH_STACK.md) · [测试规范](./docs/specs/TEST_STANDARDS.md)
- [v1.0 发布说明](./docs/v1.0/release-note.md) · [发布计划](./docs/v1.0/release-plan.md) · [测试报告](./docs/v1.0/test-report.md)
- [项目介绍文案（Gitee 展示/分享用）](./PROJECT_INTRO.md)

## 贡献与许可

欢迎提交 Pull Request / Issue。请先读 [贡献规范](./docs/specs/CONTRIBUTING.md)。项目采用 [Apache License 2.0](./LICENSE)。

如果星尘手稿帮你少卡了几次文，欢迎在应用首页了解自愿赞助；或者去仓库点个 Star，一样很香。
