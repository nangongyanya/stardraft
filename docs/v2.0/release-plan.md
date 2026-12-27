# v2.0 发布与回滚计划 — AI 对话式操作（星尘助手）

- 最新版本：**`2.0.1`**（2026-12-26，修 2.0.0 的迁移事故；**2026-12-27 人工验收通过**）
- 历史版本：`2.0.0`（2026-12-26 首次打包，**装完起不来，已作废**，见 §五）
- 口径：**内部试用安装包**（未签名、应用内更新默认禁用、未对外发布）；2.0.1 已人工验收通过，对外发布与否待所有者决定。
- 测试证据：[test-report.md](./test-report.md)。

## 一、安装包

| 项 | 2.0.1（当前可用） | 2.0.0（作废） |
|---|---|---|
| 文件 | `release/Stardraft-2.0.1-setup.exe` | `release/Stardraft-2.0.0-setup.exe` |
| 大小 | 140,594,856 字节 | 140,595,010 字节 |
| SHA-256 | `02D1C2561C34739554CCF9386E39DF4399A204B1891BC52AFCD7A8468CCEADBA` | `210B0F6000C7E488297EF509F3C4BE4C0E8668E5B947BB02E372605EE9F6EAD9` |
| 状态 | 建议安装这一版 | 从 1.x 升级会卡在迁移，**不要用** |

构建：`pnpm dist:win`（electron-vite build → electron-builder 26.18.0，NSIS，x64，`oneClick=false`、`perMachine=false`，Electron 45.8.2），未签名，SmartScreen 可能提示。

## 二、校验记录

| 项 | 结果 |
|---|---|
| typecheck / lint / test / build | 全绿（typecheck、lint 通过；Vitest 563 通过 / 11 skipped） |
| 迁移在真实库副本上跑通 | **已验**：取本机 `%APPDATA%\Stardraft\library.db` 的副本（已应用 14 条迁移、`writing_sessions` 含 7 行负净增），跑 `0014 + 0015` 成功；升级后 `writing_sessions` 有 `ai_chars`、约束为 `max(net_chars, 0)`、170 行数据完整、四张 `agent_*` 表就位、`quick_check` = ok |
| 包内迁移文件 | 已验：`app.asar` 里 `0014` 的约束是 `max(net_chars, 0)`，`0015` 在包内 |
| **安装 / 启动冒烟** | 2.0.1 已由所有者实机安装并正常启动（2026-12-27 人工验收通过）；2.0.0 的失败记录见 §五 |
| **E2E** | **未执行**（`tests/e2e/v20.spec.ts` 未编写；既有套件未回归；验收前增量补了 `v201-filter-order` 4 例与 `v201-assistant-ball` 1 例） |
| **人工验收** | **已通过（2026-12-27）**，未逐条记录验证路径，仅记录结论 |

## 三、升级与回滚

- **迁移**：`0014_thick_shiver_man.sql`（`agent_sessions` / `agent_messages` / `agent_runs` / `agent_steps` 四表 + `writing_sessions.ai_chars` + `creation_candidates.agent_run_id`）与 `0015_spooky_sauron.sql`（重建 `writing_sessions`，把 `ai_chars` 上限设为 `max(net_chars, 0)`，不丢数据）。
- **从 1.x 升级**：直接覆盖安装，首次启动自动迁移；迁移前备份在 `<数据目录>/backups/`。整份迁移在一个事务里，失败会整体回滚，原库不被改写。
- **从失败的 2.0.0 升到 2.0.1**：2.0.0 启动失败时迁移已整体回滚，库仍是 1.6 状态，直接覆盖安装 2.0.1 即可，**不需要手工恢复备份**。
- **回滚**：迁移 forward-only，升到 v2.0 后旧版不保证能打开数据库。要回退请先用备份整目录替换 `%APPDATA%\Stardraft`，再装 `release/Stardraft-1.6.0-setup.exe`。
- **邀请码**：装完第一次打开要输邀请码（`XCSG` / `STARDRAFT` / `写作愉快` 任一），通过后写本机标记 `invite.activated`；纯本机校验、不联网，老用户升级后也要输一次。

## 四、未做项与已知风险

1. 候选稿卡 / 诊断卡 / 「含 AI 辅助 N 字」标注未实现（[test-report.md](./test-report.md) §六）。
2. 无 E2E 全量回归 —— 自动化只到 Vitest 563 / 覆盖 85.35% + 验收前两条增量 E2E；人工验收已通过（2026-12-27），但对外发布仍需先补 E2E。
3. 未签名；无自动更新；`connect-src 'none'` 与「无网络」底线仍成立（助手只调本机已配置的 AI 端点）。
4. `package.json` 为 `2.0.1`；`release/` 保持不跟踪，安装包只在本地与本计划里留证。

## 五、2.0.0 事故记录（2026-12-26）

**现象**：装完 2.0.0 启动即报「无法启动，已停止更新数据 / 数据库升级未完成」，数据目录 `%APPDATA%\Stardraft`，`logs/startup-error.log` 里是：

```text
DrizzleError: Failed to run the query 'INSERT INTO `__new_writing_sessions`(...) SELECT ..., 0, ... FROM `writing_sessions`;'
SqliteError: CHECK constraint failed: writing_sessions_ai_chars_within_net  (SQLITE_CONSTRAINT_CHECK)
```

**根因**：`0014` 重建 `writing_sessions` 时新加的 CHECK 写成 `ai_chars <= net_chars`。旧库里有 `net_chars < 0` 的合法行（一天里删字多于写字），搬数据时 `ai_chars` 填 0，`0 <= -20` 不成立，整个迁移事务回滚 → 启动失败。开发机当时只复现了「新库/测试库」路径，且修复只落在新加的 `0015`，**没意识到 `0014` 本身才是先执行的那一步**，于是已有的负净增真实数据成了必然踩中的地雷。

**修复**：`0014` 的约束同步改成 `ai_chars <= max(net_chars, 0)`，`0015` 保留（用于修正已应用过旧 `0014` 的库）。drizzle 的 SQLite migrator 只按 `created_at` 判断已应用迁移、不校验文件 hash，所以改 `0014` 不会让已迁移过的库重跑或报错。

**验证**：真实库副本迁移通过（§二）；包内 `0014`、`0015` 均已确认。

**教训**：新增 CHECK 约束必须先对**带脏数据的真实库副本**跑一遍迁移；迁移文件的错误不能靠「后一条迁移」兜底，因为前一条失败时后面的根本跑不到。
