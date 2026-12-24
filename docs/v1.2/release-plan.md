# v1.2 发布与回滚计划 — 章节共创（已人工验收，内部试用安装包就绪）

> **状态：已打包（未签名），内部试用就绪；未对外公开发布。** 应用内自动更新保持默认禁用。发布前未做独立安装器 GUI 安装/卸载自动化，安装与试用由所有者按需在实机进行。

**版本：** 1.2.1（Windows x64）  
**打包日期：** 2026-12-23  
**记录补齐：** 2026-12-24（v1.2–v1.5 一次打包发版时统一补写）

## 一、安装包

| 项 | 值 |
|---|---|
| 产物 | `release/Stardraft-1.2.1-setup.exe` |
| 字节 | 140,361,014 |
| SHA-256 | `464B7607031A719FD4A7829098B8BFBB7AC98DC1B63C9EACC63A1A2E0D260716` |
| 构建时间（本地） | 2026-12-23 21:01:18 |
| 构建命令 | `pnpm dist:win`（先 `electron-vite build`，再 electron-builder 26.18.0 / NSIS x64） |
| 签名 | 未配置代码签名证书，签名跳过；Windows SmartScreen 可能提示 |

**校验：** 安装包内 `app.asar` 的 `package.json` 版本为 `1.2.1`；`out/`、`drizzle/`（0000–0010 及 meta）、`node_modules`（含 `app.asar.unpacked` 内的 better-sqlite3）齐全。

## 二、回滚与数据安全

- v1.2 引入迁移 `0008_v12_chapter_creation`、`0009_v12_ai_reasoning`、`0010_v121_chapter_drafter`，是 **forward-only**：旧版本应用不能读取已升级的库。
- 回滚方式：完整退出应用 → 用迁移前自动生成的 `pre_migration` 备份（`<userData>/backups/`）恢复 → 保留失败现场。
- 验收时已知限制（CC-EVAL 仅跑一轮、部分错误与键盘边界）随版本保留，详见 [test-report](./test-report.md)。

## 三、未做项

- 未创建公开 Release、未对外分发；未启用真实 HTTPS 更新 feed。
- 未单独为 1.2.0 与 1.2.1 分别出包，1.2.0 的安装包为过程中产物，不作为交付件。
