# Stardraft（星尘手稿）· Gitee 项目介绍

> 用于 Gitee 仓库设置中的「项目简介」以及项目主页的介绍文案。当前对应版本：**v0.2.0**。  
> 复制时按 Gitee 页面字数限制取用；短版适合仓库简介，长版适合项目主页/介绍。

## 一、仓库简介（推荐直接复制）

面向中文网文作者的本地优先 Windows 桌面写作工具：自动保存、章节快照、回收站、本地备份、多格式导出，作品数据只保存在本机。

## 二、推荐项目介绍（约 200 字）

星尘手稿（Stardraft）是一款面向中文网文作者的本地优先桌面写作工具。它把作品、卷章、正文与设置都保存在你的电脑里：无需登录、不联网、不上传稿件。写作时有自动保存、排版主题、专注模式、字数目标与每日进度；v0.2「不丢」新增章节历史快照、回收站、自动与手动备份、多格式导入导出和启动保护，让写坏了能找回，换机有备份，写下的内容更不容易丢。当前版本 v0.2.0，已通过自动化与人工验收，Windows x64 内部试用就绪。

## 三、完整项目介绍

### Stardraft · 星尘手稿

**本地优先的中文网文桌面写作工具。**

星尘手稿（Stardraft）为长篇中文小说创作设计。它不要求账号，不产生网络请求，也不收集遥测数据——作品、卷章、正文、排版设置、历史快照与备份全部保存在本机，离线也能写。

v0.2「不丢」在 v0.1 的写作闭环之上，补上了数据安全与迁移能力：写坏了可以从历史快照撤回，误删了可以从回收站找回，升级或有数据变更时自动留备份，还能把作品迁移到常见格式和作品包里。

### 核心特性

- **作品与目录**：以作品、卷、章组织长篇内容，支持同层拖拽排序与就地重命名。
- **沉浸式写作**：TipTap / ProseMirror 富文本编辑器，支持段落、加粗、斜体、撤销/重做、专注模式与可调排版。
- **自动保存与防丢保护**：停止输入后自动保存；切换章节、导出或关闭窗口前强制保存，失败时保留草稿并阻止继续操作。
- **字数与目标**：本章、卷、全书、今日新增；作品目标字数、每日目标与进度。
- **历史快照**：自动或手动留档，查看段落级差异，一键恢复；恢复前自动保存当前版本，可随时撤销恢复。
- **回收站**：作品、卷、章删除后先进入回收站，可恢复、永久删除或清空；恢复回到原顺序并同步今日新增。
- **本地备份**：数据变更时自动备份并保留最近 10 份；也可立即手动备份。恢复前校验备份并在当前数据上先留档。
- **导入导出**：支持 TXT / Markdown 导入，以及 TXT / Markdown / DOCX / EPUB 导出。
- **作品包**：用 `.stardraft` 文件迁移当前有效作品内容；导入为新作品，不覆盖已有作品。
- **启动保护**：数据库完整性检查、迁移前备份、异常退出提示；损坏时不继续写入或覆盖原数据。

### 适合谁

- 在 Windows 上写长篇中文小说、网文或连载作品的作者；
- 重视本地数据、希望离线写作且不想把稿件交给云服务的创作者；
- 需要历史版本、误删恢复和本地备份的写作者。

### 技术与数据

- **桌面运行时**：Electron 45 + Node.js 24
- **界面**：React 19 + TypeScript 5.9 + TipTap / ProseMirror
- **数据**：本地 SQLite（better-sqlite3）+ Drizzle ORM，Zod 做共享校验
- **导出**：docx、fflate；Markdown 序列化与段落差异比较为自研纯函数
- **测试**：Vitest（单元、组件、集成）+ Playwright（Electron E2E）
- **隐私**：无账号、无遥测、无网络请求；数据默认在 `%APPDATA%\Stardraft\`

### 当前状态

- 当前版本：**v0.2.0**，Windows x64；
- 自动化验证：Vitest 17 个文件 114/114、行覆盖率 94.56%、Electron E2E 18/18，构建、NSIS 打包与打包产物启动冒烟通过；
- 2026-12-19 项目所有者确认人工验收通过，内部试用就绪；未对外公开发布；
- 当前安装包未签名、无自动更新；暂不包含云同步、AI 生成与全文检索。

### 快速开始

需要 Windows x64、Node.js 24（>= 24.15.0 < 25）和 pnpm 11.28.5：

```bash
pnpm install
pnpm dev
```

构建与测试：

```bash
pnpm build
pnpm dist:win
pnpm typecheck
pnpm lint
pnpm test
pnpm test:coverage
pnpm test:e2e
```

### 了解更多

- [项目 README](../README.md)
- [文档索引](./INDEX.md)
- [v0.2 发布说明](./v0.2/release-note.md)
- [v0.2 测试报告](./v0.2/test-report.md)
- [v0.2 测试用例](./v0.2/test-cases.md)
- [Gitee 仓库](https://gitee.com/nangongyanya/stardraft)

**许可证：** [Apache License 2.0](../LICENSE)

### 建议标签

`桌面应用` `写作工具` `小说写作` `网文` `本地优先` `Electron` `React` `TypeScript` `SQLite` `Windows`

---

## 四、英文短描述（可选）

Stardraft is a local-first Windows desktop writing app for Chinese web-fiction authors, with autosave, snapshots, a recycle bin, local backups, and multi-format import/export. All manuscript data stays on your machine.
