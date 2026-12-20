# Stardraft · 星尘手稿

> 面向中文网文作者的本地优先 Windows 桌面写作工具——把灵感、设定、大纲到成稿留在自己的电脑上。

**当前版本：** 1.0.0（内部试用就绪，人工验收通过；Windows x64，安装包未签名，未对外公开发布）

**仓库地址：** [https://gitee.com/nangongyanya/stardraft](https://gitee.com/nangongyanya/stardraft)

## 它能做什么

星尘手稿是一款长篇网文写作工具，作品、正文、历史快照、设定、素材与 AI 生成历史都保存在本机 SQLite 数据库；**不需要注册账号，核心写作可完全离线**。AI 仅在你配置自己的 OpenAI 兼容服务并主动点击生成时才联网。

### 写作与作品管理

- **卷章目录**：创建/编辑作品，以卷、章组织长篇；拖拽排序、就地重命名、章节状态、卡片视图。
- **沉浸式编辑器**：段落、加粗、斜体、撤销/重做；字体、字号、行距、页宽、首行缩进、深浅主题、专注模式与快捷键帮助（F1）。
- **自动保存与字数统计**：800ms 防抖 / 5s 最大等待，切换、导出、关闭前强制保存；保存失败保留草稿并阻止破坏性操作。统计本章 / 卷 / 全书 / 今日新增与每日目标。
- **全文检索**：内置 FTS5 全文检索，基准约 100 万字 / 500 章。

### 大纲、设定与情节

- **作品大纲 / 章节大纲**：分开编辑并自动保存；情节线、伏笔、章节关联与反查。
- **设定库**：人物 / 地点 / 势力 / 物品 / 规则五类实体，别名标签、人物关系、手动时间线，写作侧栏可速查设定。
- **创作中心**：全局素材库与光标插入、离线中文起名器、开书模板、发布前敏感词 / 格式检查与自定义词库、写作统计与每日目标历史。

### 数据安全

- **历史快照与回收站**：误删可找回；本地自动 / 手动备份与校验恢复、异常退出提醒。
- **完整性保护**：数据库完整性检查、迁移前与恢复前备份；失败不覆盖已有数据。
- **导入导出**：UTF-8 TXT / Markdown 批量导入；TXT / Markdown / DOCX / EPUB 导出；`.stardraft` 作品包（含设定数据，兼容 v1 / v2 导入）。

### AI 辅助（可选，手动触发）

- 续写、扩写、缩写、润色、起名、章节大纲、章节正文（大纲成文）共 7 类。
- 支持常用服务商预设 / 自定义 OpenAI 兼容地址、多配置、Key 经系统安全存储加密；内置与自定义 Prompt 模板、上下文来源与字数预算、上一章结尾承接、流式预览 / 取消、差异确认、撤销与历史回退。
- **默认每次手动单次请求**，无自动重试、无整书自动生成；结果未确认不写稿。

### 发布体验（v1.0）

- 全新空库欢迎引导（可跳过、可重开）；内置只读示例《雪落之夜》，复制为我的作品后才计入统计。
- 帮助与更新中心；首页展示开源仓库地址并支持复制 / 打开；轻松自愿的支付宝 / 微信赞助入口（默认折叠、本地静态收款码，无支付 SDK、无统计）。
- 无障碍语义、键盘焦点与减少动效改进。

## 数据、隐私与网络

- **本地优先**：无账号、无遥测、无远程字体 / 统计；正文、快照、设定、素材与 AI 历史只保存在本机。
- **数据位置**：默认 `%APPDATA%\Stardraft\`，备份在 `backups/`；卸载默认不删除数据，可在「设置 → 数据与安全」备份 / 恢复。
- **AI 隐私**：只有配置服务商并明确点击生成，才把所选上下文与 Prompt 发给你填写的 Base URL；远程必须 HTTPS（仅本机回环允许 HTTP）；API Key 只写不读、错误脱敏、可随时取消。
- **更新说明**：内置更新状态机，但当前内部试用包**默认禁用应用内自动更新**，不发起任何更新请求；合规 HTTPS 更新源、签名策略与真实安装验证完成前不启用。

## 界面预览

| 写作工作台 | 作品库首页 |
| --- | --- |
| ![写作工作台](docs/assets/screenshots/writing.png) | ![作品库首页](docs/assets/screenshots/home.png) |

| 大纲模块 | 创作中心 · 素材库 |
| --- | --- |
| ![大纲模块](docs/assets/screenshots/outline.png) | ![创作中心素材库](docs/assets/screenshots/creative-center.png) |

| AI 助手：章节正文 | 首次启动引导 |
| --- | --- |
| ![AI 助手](docs/assets/screenshots/ai-assistant.png) | ![欢迎引导](docs/assets/screenshots/welcome.png) |

> 演示作品、素材与 AI 回复为内置示例 / 本地演示服务的合成内容，不含真实用户稿件。

## 技术栈

- **运行时**：Electron 45.8.2 + Node.js 24
- **界面**：React 19.3.1 + TypeScript 5.9.3；TipTap / ProseMirror、Radix UI、lucide-react
- **数据**：SQLite（better-sqlite3）+ Drizzle ORM；Zod 校验；electron-log；electron-updater（默认禁用）
- **构建与测试**：electron-vite、electron-builder（Windows NSIS）、Vitest、Playwright
- **导出**：docx、fflate；Markdown 与差异比较为自研纯函数

## 本地运行

环境：Windows 10/11 x64，Node.js 24（>=24.15.0，<25），pnpm 11.28.5。

```bash
pnpm install      # 安装依赖
pnpm dev          # 本地开发运行
pnpm build        # 生产构建到 out/
pnpm dist:win     # 生成未签名 NSIS 安装包到 release/
```

测试与质量门禁：

```bash
pnpm typecheck
pnpm lint
pnpm test
pnpm test:coverage
pnpm test:e2e
```

## 当前限制

- 安装包**未签名**，未对外公开发布；未签名包可能触发 SmartScreen，请只从确认的内部渠道获取。
- **真实自动更新未验证**：暂无生产 HTTPS 更新源与 Windows 签名证书，当前包不启用应用内更新。
- 启动耗时、RSS 内存、长流 CPU 与全量无障碍人工审计尚未单独完成。
- 赞助纯自愿，不锁功能、不卖会员；收款码为所有者提供原图，付款与退款由所有者线下处理。

## 许可与贡献

项目采用 [Apache License 2.0](LICENSE)。欢迎提交 Issue / Pull Request，提交前请阅读 [贡献规范](docs/specs/CONTRIBUTING.md)。

如果星尘手稿帮你少卡了几次文，欢迎去仓库点个 Star；应用首页也有自愿赞助入口，一样很香。
