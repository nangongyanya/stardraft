# v2.0 发布与回滚计划 — AI 对话式操作（星尘助手）

- 版本：`2.0.0`
- 打包日期：2026-12-26
- 口径：**内部试用安装包**（未签名、应用内更新默认禁用、未对外发布）；**未做人工验收，也未做安装冒烟**。
- 测试证据：[test-report.md](./test-report.md)（自动化门禁全绿，E2E 未执行）。

## 一、安装包

| 项 | 值 |
|---|---|
| 文件 | `release/Stardraft-2.0.0-setup.exe` |
| 大小 | 140,595,010 字节（约 134 MB） |
| SHA-256 | `210B0F6000C7E488297EF509F3C4BE4C0E8668E5B947BB02E372605EE9F6EAD9` |
| 构建 | `pnpm dist:win`（electron-vite build → electron-builder 26.18.0，NSIS，x64，`oneClick=false`、`perMachine=false`） |
| Electron | 45.8.2 |
| 签名 | 未签名（无证书）；SmartScreen 可能提示 |

## 二、校验记录

| 项 | 结果 |
|---|---|
| typecheck / lint / test / coverage / build | 全绿，见 [test-report.md](./test-report.md) §二 |
| 安装包生成 | 已生成，大小与 SHA-256 见上表 |
| **安装 / 启动冒烟** | **未执行**。本机 E 盘 + Electron 运行时的写盘异常会静默失败（v1.5/v1.6 同一限制），建议在 C 盘 `STARDRAFT_USER_DATA_DIR` 或干净机器上装包复核 |
| **E2E** | **未执行**（`tests/e2e/v20.spec.ts` 未编写；既有套件未回归） |
| **人工验收** | **未做** |

## 三、升级与回滚

- **迁移**：本次带两条前向迁移 —— `0014_thick_shiver_man.sql`（`agent_sessions` / `agent_messages` / `agent_runs` / `agent_steps` 四表 + `writing_sessions.ai_chars` + `creation_candidates.agent_run_id`）与 `0015_spooky_sauron.sql`（重建 `writing_sessions`，把 `ai_chars` 上限改为 `max(net_chars, 0)`，不丢数据）。
- **从 1.x 升级**：直接覆盖安装即可，首次启动自动迁移；迁移前备份在 `<数据目录>/backups/`。
- **回滚**：迁移是 forward-only，升到 v2.0 后旧版不保证能打开数据库。要回退请先用备份整目录替换 `%APPDATA%\Stardraft`，再装上一份安装包（`release/Stardraft-1.6.0-setup.exe`）。
- **邀请码**：装完第一次打开会要求输入邀请码（`XCSG` / `STARDRAFT` / `写作愉快` 任一），通过后写本机标记 `invite.activated`；纯本机校验、不联网，老用户升级后也要输一次。

## 四、未做项与已知风险

1. 候选稿卡 / 诊断卡 / 「含 AI 辅助 N 字」标注未实现（`docs/v2.0/test-report.md` §六）。
2. 无 E2E、无安装冒烟、无人工验收 —— 本包只适合内部试用，不能当作对外发布版本。
3. 未签名；无自动更新；`connect-src 'none'` 与「无网络」底线仍成立（助手只调本机已配置的 AI 端点）。
4. `package.json` 已 bump 到 `2.0.0`；`release/` 保持不跟踪，安装包只在本地与本计划里留证。
