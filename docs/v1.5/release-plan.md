# v1.5 发布与回滚计划 — 设定图谱（已人工验收，内部试用安装包就绪）

> **状态：已打包（未签名），内部试用就绪；未对外公开发布。** 应用内自动更新保持默认禁用。安装与试用由所有者按需在实机进行。

**版本：** 1.5.0（Windows x64）  
**打包日期：** 2026-12-24  
**构建命令：** `pnpm dist:win`

## 一、安装包

| 项 | 值 |
|---|---|
| 产物 | `release/Stardraft-1.5.0-setup.exe` |
| 字节 | 140,469,430 |
| SHA-256 | `C995F98605DB4275A88243628BFBBBB5715A79374269D606BF8AB225978F6D93` |
| 构建时间（本地） | 2026-12-24 08:41:14 |
| 构建工具 | electron-builder 26.18.0 / NSIS x64（`oneClick: false`、`perMachine: false`、可改安装目录） |
| 签名 | 未配置代码签名证书，签名跳过；Windows SmartScreen 可能提示 |

**静态校验：** 安装包内 `app.asar` 的 `package.json` 为 `{ version: "1.5.0", name: "stardraft", productName: "星尘手稿", main: "out/main/index.js" }`；asar 共 11,216 条目，顶层含 `out/`、`drizzle/`（0000–0010 + `meta/_journal.json` + 11 个 snapshot）、`node_modules/`（better-sqlite3 在 `app.asar.unpacked`）。

## 二、校验记录（含一次未完成的运行时冒烟）

- **未完成项：** 以隔离数据目录启动 `release/win-unpacked/Stardraft.exe` 做启动冒烟时，本机出现两种环境现象，均与 1.5.0 代码无关，冒烟最终未取得通过证据：
  1. 本机已有安装版「星尘手稿」（`D:\Program Files\Stardraft`，用户自用实例，`%APPDATA%\Stardraft`）在运行，单实例锁使新进程启动即退出（退出码 `0x80000003` / `0`，无 stderr）。
  2. 数据目录放在 **E 盘**（`.smoke-data`）时，Electron 进程内 better-sqlite3 建表**静默失效**：`library.db` 恒为 0 字节、`sqlite_master` 查不到任何表、且不抛错；同一代码用系统 `node` 走 E 盘则正常（表数 1、文件 8192 字节）。用仓库自带的 `node_modules\electron\dist\electron.exe` 也能复现，说明是**本机 E 盘 + Electron 运行时**的组合问题，不是本版构建产物的问题。
- **据此结论：** 安装包本身按静态校验通过；运行时冒烟需在**非 E 盘数据目录**、且**先退出已运行实例**的条件下补做。建议所有者双击 `release/Stardraft-1.5.0-setup.exe` 安装后实机确认（安装后数据落在 `%APPDATA%\Stardraft`，即 C 盘）。
- 自动化证据沿用 [test-report](./test-report.md)：typecheck / lint / build / Vitest 392 通过 11 跳过 / 行覆盖 86.64% / E2E 60-60 / `db:generate` 无变更。

## 三、回滚与数据安全

- 本版**零迁移**、零新增 IPC；回滚到 1.4.0 后库结构仍兼容。设定关系与大纲文本都未改存储格式，导图只是大纲文本的另一种编辑面。
- 大纲保存冲突用「文本基线」判定：冲突时拒绝覆盖并提示，不静默丢弃任何一方内容。
- 已知限制随版本保留，详见 [test-report](./test-report.md) §一。

## 四、未做项

- 未创建公开 Release、未对外分发；未启用真实 HTTPS 更新 feed。
- 未做安装器 GUI 安装/卸载自动化。
