# Stardraft · 星尘手稿

> 面向中文网文作者的本地优先 Windows 桌面写作工具。

星尘手稿（Stardraft）把长篇创作从灵感、设定、大纲到成稿留在同一台电脑。作品、正文、历史快照、设定、素材与 AI 生成历史保存在本机 SQLite 数据库；不需要账号，核心写作可完全离线。AI 仅在你配置自己的 OpenAI 兼容服务并主动点击生成时联网。

**当前版本：** 1.1.0（Windows x64，Apache-2.0 开源；内部试用就绪）

**项目仓库：** [Gitee · nangongyanya/stardraft](https://gitee.com/nangongyanya/stardraft) · [GitHub · nangongyanya/stardraft](https://github.com/nangongyanya/stardraft)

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

### AI 助手：局部写作辅助

![AI 助手：局部即用的写作辅助、六类快捷能力，以及前往章节共创的入口](docs/assets/screenshots/ai-assistant-quick.png)

### 首次启动引导

![欢迎来到星尘手稿：本地优先、开始写、不怕写坏、按自己的节奏](docs/assets/screenshots/welcome.png)

## 功能特性

- **作品与目录**：创建/编辑作品，以卷和章组织长篇；拖拽排序、就地重命名、章节状态、全文检索（约 100 万字 / 500 章基准）、卡片视图。
- **沉浸式写作**：段落、加粗、斜体、撤销/重做；字体、字号、行距、页宽、首行缩进、深浅主题、专注模式与快捷键帮助（F1）。
- **自动保存与字数**：800ms 防抖/5s 最大等待、切换/导出/关闭前强制保存；保存失败保留草稿并阻止破坏性操作。本章/卷/全书/今日新增、作品与每日目标。
- **数据安全**：历史快照、回收站、本地自动/手动备份与校验恢复、异常退出提醒、数据库完整性检查、迁移前与恢复前备份。
- **导入导出**：UTF-8 TXT/Markdown 批量导入；TXT/Markdown/DOCX/EPUB 导出；`.stardraft` 作品包（v4 含故事圣经已确认数据、承诺、时间线扩展、文风与摘要，兼容 v1–v3 导入）。
- **大纲与情节**：作品大纲与章节大纲分开全宽编辑并自动保存；情节线/伏笔、章节关联与反查。
- **设定库**：人物/地点/势力/物品/规则五类实体、别名标签、人物关系、手动时间线；写作侧栏设定速查。
- **创作中心**：全局素材库与光标插入、离线中文起名器、开书模板、发布前敏感词/格式检查与自定义词库、写作统计与每日目标历史。
- **AI 助手（局部写作辅助，6 类）**：续写、扩写、缩写、润色、起名、章节大纲（快捷事件清单）。适合在编辑器里即用即改；**整章正文生成已迁移到 v1.2「章节共创」**，AI 助手不再显示该入口，并提供「去章节共创写整章」的直达入口。支持常用服务商预设/自定义 OpenAI 兼容地址、多配置与系统安全存储加密 Key、只读内置与自定义 Prompt 模板、上下文来源与字数预算、上一章结尾承接（最近约 3000 字）、流式预览/取消、差异确认、Ctrl+Z 与历史回退；当前服务配置与章节共创共用，调用/运行记录各自保留。默认每次手动单次请求，无自动重试/整书自动生成；结果未确认不写稿。旧版 `chapter_body` 历史、模板与快照仍保留可追溯，不提供新的整章生成入口。
- **v1.0 发布体验**：全新空库欢迎引导（可跳过/重开）、本地只读示例《雪落之夜》（复制才进入作品与统计）、帮助与更新中心、首页 Gitee 仓库地址与复制/打开、轻松自愿的支付宝/微信赞助入口（默认折叠、本地静态收款码，无支付 SDK/解析/统计）、无障碍语义与焦点改进、reduced-motion。
- **v1.1 故事圣经**：作品级故事记忆（事实/状态/规则/知识边界/章节观察）、原文证据与生效范围、锁定/作废/恢复与修订历史；确定性连续性/伏笔审查（`story-rules-1`，40 例 SB-EVAL 零误报自动门禁，双侧证据、误报/忽略/已处理）；AI 只提议——显式确认范围后运行、候选待确认逐项/批量接受或拒绝、AI 线索仅 `unverified` 待核对、摘要只成草稿；时间线故事时间与叙述角色、承诺预期窗口/逾期/缺证据规则与编辑 UI；`story-rules` 自动门禁与真实模型 DeepSeek SB-EVAL 记录见 [v1.1 测试报告](./docs/v1.1/test-report.md) 与 [SB-EVAL](./docs/v1.1/sb-eval.md)。
- **升级中心**：内置更新状态机与 `electron-updater`；应用内自动更新默认关闭，需要在构建时配置合规 HTTPS 更新源与签名策略后才启用；未配置更新源的版本不会发起任何更新请求。

## 数据、隐私与网络

- **本地优先**：无账号、无遥测、无远程字体/统计。正文、快照、设定、素材与 AI 历史只保存在本机；赞助图片与文案本地打包。
- **数据位置**：默认 `%APPDATA%\Stardraft\`；备份在 `backups/`。卸载默认不删除数据。可在「设置 → 数据与安全」备份/恢复。
- **AI 隐私**：只有配置服务商并明确点击生成，才把所选上下文与 Prompt 发送给你填写的 Base URL；远程必须 HTTPS、仅本机回环允许 HTTP；API Key 经 Electron `safeStorage` 加密、只写不读；错误脱敏；可随时取消，无自动重试。
- **外部链接/更新**：首页仓库仅通过主进程打开固定 Gitee URL；更新构建需显式 HTTPS feed + required 签名策略，否则 disabled 零请求。当前版本未启用真实更新。
- **升级**：提示先备份；迁移 forward-only，升级后不要用旧版本直接打开已迁移数据库；v1.1 新增 `0007_v11_story_bible.sql`（启动前生成 `pre_migration` 备份，重复启动幂等）。详见 [v1.1 发布计划](./docs/v1.1/release-plan.md)。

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

`pnpm build` 输出 `out/`；`pnpm dist:win` 生成 NSIS 安装包到 `release/`。未配置更新源时应用内更新保持关闭。

```bash
pnpm typecheck
pnpm lint
pnpm test
pnpm test:coverage
pnpm test:e2e
STARDRAFT_PERF=1 pnpm test
```

最终证据（v1.1）：typecheck/lint/build 通过；Vitest **258 passed / 10 skipped**；行覆盖 **86.94%**；性能开启 **268/268**；E2E **43/43**；确定性 SB-EVAL **40 例**（16 正例/24 负控）零误报、证据完整率 100%；真实模型 SB-EVAL（DeepSeek `deepseek-chat` + 5 章合成夹具）有完整成功与稳定性/质量限制记录。详见 [v1.1 测试报告](./docs/v1.1/test-report.md) 与 [SB-EVAL](./docs/v1.1/sb-eval.md)。

## 升级与已知限制

- Windows 安装包：`release/Stardraft-1.1.0-setup.exe`（未签名；140,301,737 字节；SHA-256 与回滚见 [v1.1 发布计划](./docs/v1.1/release-plan.md)）。
- **自动更新未启用**：暂无生产 HTTPS 更新源与 Windows 签名证书；当前版本显示"此构建未启用应用内自动更新"，不把它当成自动更新已可用。
- **未单独测**：应用启动耗时、RSS 内存、长流 CPU；Narrator/125%/150% 缩放人工审计。已有 service 性能基准：v1.1 故事圣经 overview 58.5ms / entries 40.0ms / continuity 97.9ms / thread 123.2ms / reports 38.7ms（1M 字/500 章/2000 条故事记忆）；旧打开目录 18.8ms、保存 8.8ms、搜索 23ms 仍通过。
- **v1.1 已知限制**：真实模型仅单模型/单 5 章合成夹具、抽取稳定性有限（6 次尝试 3 次完成/3 次验证失败）；`uses_item` 主体与跨章 AI 线索仍有限；AI 候选当前仅五类故事条目，实体/时间线/承诺/文风候选与冲突“接受变更”未实现。详见 [v1.1 发布说明](./docs/v1.1/release-note.md)。
- 安装包可能触发 SmartScreen，请从官方仓库获取。赞助纯自愿，不影响功能、不卖会员；收款码为所有者提供原图，实际付款与退款由所有者线下处理。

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
- [v1.1 发布说明](./docs/v1.1/release-note.md) · [发布计划](./docs/v1.1/release-plan.md) · [测试报告](./docs/v1.1/test-report.md) · [SB-EVAL](./docs/v1.1/sb-eval.md)
- [v1.0 发布说明](./docs/v1.0/release-note.md) · [发布计划](./docs/v1.0/release-plan.md) · [测试报告](./docs/v1.0/test-report.md)

## 贡献与许可

欢迎提交 Pull Request / Issue。请先读 [贡献规范](./docs/specs/CONTRIBUTING.md)。项目采用 [Apache License 2.0](./LICENSE)。

如果星尘手稿帮你少卡了几次文，欢迎在应用首页了解自愿赞助；或者去仓库点个 Star，一样很香。
