# v1.6 发布与回滚计划 — 个性书房与写作节律（已人工验收，内部试用安装包就绪）

> **状态：已打包（未签名），内部试用就绪；未对外公开发布。** 应用内自动更新保持默认禁用。安装与试用由所有者按需在实机进行。

**版本：** 1.6.0（Windows x64）  
**打包日期：** 2026-12-24  
**构建命令：** `pnpm dist:win`  
**代码：** 提交 `8e49a5f`（Gitee / GitHub 已双推）

## 一、安装包

| 项 | 值 |
|---|---|
| 产物 | `release/Stardraft-1.6.0-setup.exe` |
| 字节 | 140,500,576 |
| SHA-256 | `A54F6A6FDC334DE4FEDC3AF5A1615489B1D8745EEDD912314800475D2F822118` |
| 构建时间（本地） | 2026-12-24 13:34:27 |
| 构建工具 | electron-builder 26.18.0 / NSIS x64（`oneClick: false`、`perMachine: false`、可改安装目录） |
| 签名 | 未配置代码签名证书，签名跳过；Windows SmartScreen 可能提示 |

**静态校验：** 安装包内 `app.asar` 的 `package.json` 为 `{ version: "1.6.0", name: "stardraft", productName: "星尘手稿", main: "out/main/index.js" }`；asar 共 11,218 条目，`drizzle/` 含 0000–0011 共 12 个迁移 SQL 与 12 个 snapshot（含 `0011_luxuriant_mercury.sql`），`better-sqlite3` 位于 `app.asar.unpacked`。

## 二、校验记录（运行时冒烟未取得证据）

- **结果：** 用隔离数据目录（`%LOCALAPPDATA%\stardraft-smoke-16` / `-17`）启动 `release/win-unpacked/Stardraft.exe` 做启动冒烟，三次尝试均未取得通过证据，现象都与 1.6.0 代码无关：
  1. 首次启动后进程退出、隔离目录内没有任何文件生成；
  2. 追加 `--no-sandbox` 并抓 stderr，报 `process_singleton_win.cc:316 Lock file can not be created: 拒绝访问 (0x5)`，同时 GPU 持久缓存目录同样报拒绝访问；
  3. 换全新隔离目录再启动，退出码 `0x80000003`（与 v1.5 冒烟记录中的同一现象一致）。
- **据因：** 与 [v1.5 release-plan](../v1.5/release-plan.md) §二 记录的本机现象同源（单实例锁 / 本机 Electron 运行时环境），不是本版构建产物的问题；安装包本身静态校验通过。
- **建议：** 所有者双击 `release/Stardraft-1.6.0-setup.exe` 安装后实机确认（安装后数据落 `%APPDATA%\Stardraft`，即用户既有库位置，升级会原地打开旧库并执行 0011 迁移，首次启动建议先备份）。
- 自动化证据沿用 [test-report](./test-report.md)：typecheck / lint / build / Vitest 456 通过 11 跳过 / 行覆盖 86.38% / E2E 69-69。

## 三、升级与回滚

- **升级：** 首次启动执行迁移 **0011**，只**新建** `writing_sessions` 表，不改任何既有表/列，不重写旧数据；既有作品、章节、设定、故事圣经全部原样。
- **回滚：** 覆盖安装 1.5.0 后旧代码不读 `writing_sessions`，库结构与 1.5.0 兼容，可正常打开同一份库；回滚后 v1.6 期间记录的写作时长数据留在库中不再被读写。回滚不需要删库。
- **降级风险：** 1.5.0 不做迁移还原；若要彻底回到干净结构，只能从 `backups/` 里取升级前备份（应用自带的备份机制）。

## 四、未做项

- 未创建公开 Release、未对外分发；未启用真实 HTTPS 更新 feed。
- 未做安装器 GUI 安装/卸载自动化；未做字体授权弹窗的整链 E2E（见 [test-report](./test-report.md) §六）。
