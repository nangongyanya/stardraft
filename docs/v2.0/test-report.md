# v2.0 测试报告 — AI 对话式操作（星尘助手）

- 版本：**`2.0.1`**（`2.0.0` 因迁移 CHECK 事故作废，见 §八）
- 日期：2026-12-26
- 结论：**自动化门禁全绿**；真实库副本迁移已验证通过；E2E 未执行、安装冒烟与人工验收未做（见 §四、§六），候选稿卡 / 诊断卡 / AI 字数标注未实现（见 §六）。

## 一、执行环境

| 项 | 值 |
|---|---|
| 系统 | Windows 11 x64（本机 PC-XIAPU） |
| Node / pnpm | Node 24（nvm 目录加入 PATH）/ pnpm 11.28.5 |
| 数据库 | 迁移 0014（四表 + `ai_chars` + `agent_run_id`）与 0015（修正 `ai_chars` CHECK） |
| 仓库 | `E:\workspace\stardraft`，分支 `main` |

## 二、自动化门禁

| 命令 | 结果 | 备注 |
|---|---|---|
| `pnpm typecheck` | 通过 | `tsc --noEmit`，node + web 两套配置 |
| `pnpm lint` | 通过 | `eslint .` 全仓无告警 |
| `pnpm test` | 通过 | **70 个文件通过 / 7 skipped；563 tests 通过 / 11 skipped** |
| `pnpm test:coverage` | 通过 | 行覆盖 **85.35%**（门槛 80%）；语句 79.97%、分支 65.83%、函数 85.8% |
| `pnpm build` | 通过 | 主进程 / preload / renderer 产物齐全，二维码等静态资源已打进去 |
| `pnpm dist:win` | 通过 | 产出 `release/Stardraft-2.0.0-setup.exe` |
| `pnpm test:e2e` | **未执行** | 见 §四 |

## 三、本轮新增 / 调整的测试

| 文件 | 覆盖内容 |
|---|---|
| `tests/unit/agent-schemas.test.ts` | 计划协议严格校验：越权字段、步数上限、工具名与参数白名单 |
| `tests/unit/invite-code.test.ts` | 邀请码三个合法码、去空白 / 忽略大小写、错码拒绝（3 例） |
| `tests/unit/v10-core.test.ts` | 快捷键帮助表新增 `Ctrl+J`（`assistant`）与 `TOGGLE_ASSISTANT_EVENT` 断言 |
| `tests/integration/v20-agent-runtime.test.ts` | 运行时：作用域切换、会话绑定、事件流、崩溃恢复、并发锁（14 例） |
| `tests/integration/v20-agent-executor.test.ts` | 执行器：一步一事务、失败停步、`setting.update`、`candidate.finalize`、destructive 待确认（17 例） |
| `tests/integration/v20-agent-compensate.test.ts` | 补偿：`restore_setting`、`undo_candidate_finalize`、章节快照兜底（6 例） |

## 四、E2E 未执行的原因

- `tests/e2e/v20.spec.ts` 本轮未编写（第 7 步剩余项）。
- 本机 E2E 需要非沙箱父进程（WMI 拉起 `cmd`），且既有 69 例用例与本轮界面改动（邀请码门、助手悬浮球、快捷键）尚未回归。
- **因此：v2.0 的全部界面行为只做过开发期人工点按与类型/构建校验，没有自动化 E2E 证据。** 打包后的安装冒烟同样未做（见 release-plan §二）。

## 五、本轮修掉的两个回归

| 问题 | 现象 | 处理 |
|---|---|---|
| 迁移 0014 的 `writing_sessions_ai_chars_within_net` 写死 `ai_chars <= net_chars` | 净增为负（一天里删字多于写字）的合法会话写不进去，`v16-appearance-stats` 两例稳定失败；**2.0.0 装机后因此起不来**（见 §八） | `0014` 与新增的 `0015_spooky_sauron.sql` 都改成 `ai_chars <= max(net_chars, 0)`；schema 与 `docs/DATABASE.md` §十五、`docs/v2.0/tech.md` §3.5 同步 |
| `v161-creature-type` 断言 `characterBName === '浅洞'` | 关系两端按 id 字典序存 A/B，不保证等于传入顺序，约 50% 概率失败（既有 flaky，与本版改动无关） | 断言改为比较两端名字集合 `['燃','浅洞']`，不依赖 id 顺序；未改产品行为 |

## 六、未实现 / 已知缺口

1. **候选稿卡 `CandidateCard` 与 `CandidatePreviewDialog`**：候选稿仍只在共创页采用，侧栏里只有 `candidate.finalize` 工具通道，没有可视化卡片。
2. **诊断卡 `DiagnoseCard`**：「去补」跳转未做。
3. **AI 字数口径界面标注**：「含 AI 辅助 N 字」未出现在统计页与 `WritingHud`（列与写入已就绪）。
4. **`tests/e2e/v20.spec.ts`** 未编写；既有 E2E 套件未回归。
5. **邀请码**属所有者指示新增、超出 PRD 既定范围，PRD 未回写；`STARDRAFT_E2E=1` 时 `app:inviteStatus` 直接回已激活。
6. **运行时冒烟**：本机 Electron 单实例 / E 盘写盘异常组合下未取得证据（与 v1.5/v1.6 同一环境限制），建议在 C 盘 `STARDRAFT_USER_DATA_DIR` 或干净机器上装包复核。

## 七、证据命令原文

```text
pnpm typecheck      → 通过
pnpm lint           → 通过（eslint . 无输出）
pnpm test           → Test Files 70 passed | 7 skipped (77)
                      Tests 563 passed | 11 skipped (574)
pnpm test:coverage  → All files 79.97 stmts / 65.83 branch / 85.8 funcs / 85.35 lines
pnpm build          → 通过
pnpm dist:win       → release\Stardraft-2.0.1-setup.exe（140,594,856 字节）
```

## 八、2.0.0 迁移事故与 2.0.1 修复

**现象**：装 2.0.0 后启动即「无法启动，已停止更新数据 / 数据库升级未完成」；`%APPDATA%\Stardraft\logs\startup-error.log`：

```text
DrizzleError: Failed to run the query 'INSERT INTO `__new_writing_sessions`(...) SELECT ..., 0, ... FROM `writing_sessions`;'
SqliteError: CHECK constraint failed: writing_sessions_ai_chars_within_net  (SQLITE_CONSTRAINT_CHECK)
```

**根因**：`0014` 重建表时的 CHECK 是 `ai_chars <= net_chars`，旧库里 `net_chars < 0` 的合法行（一天里删字多于写字）搬运时 `ai_chars` 填 0 直接违反约束，整批迁移回滚。上一轮只在新增的 `0015` 里改约束，**没改真正先执行的 `0014`**，所以凡是库里有负净增行的机器必然升级失败（开发机测试库恰好没有这种行，未暴露）。

**修复**：`0014` 的 CHECK 改为 `ai_chars <= max(net_chars, 0)`，`0015` 保留；drizzle SQLite migrator 只按 `created_at` 判断是否已应用、不比对文件 hash，因此改 `0014` 不会导致已迁移库重跑或报 hash 不一致。

**验证（真实库副本）**：复制本机 `%APPDATA%\Stardraft\library.db`（已应用 14 条迁移，`writing_sessions` 有 7 行负净增、共 170 行）到临时目录，用与主进程相同的 better-sqlite3 + drizzle migrator 跑 `drizzle/` 迁移：

```text
applied before: 14 条（max created_at 1798216669492）
negative rows before: 7
applied after: 16 条（max created_at 1798231185074）
writing_sessions cols: id,hud_session_id,work_id,chapter_id,day,started_at,ended_at,effective_seconds,net_chars,ai_chars,updated_at
has max(net_chars, 0): true
negative rows after: 7    rows total: 170
agent tables: agent_messages, agent_runs, agent_sessions, agent_steps
sqlite integrity: ok（quick_check）
```

原库全程未被修改；装包内 `app.asar` 的 `0014` 已确认为修正版、`0015` 在包内。

## 九、人工验收（2026-12-27）

所有者实机安装 `2.0.1` 后确认人工验收通过，v2.0 关闭为**已验收**（内部试用口径，未对外发布）；`package.json` 保持 `2.0.1`，安装包 `release/Stardraft-2.0.1-setup.exe`（140,594,856 字节，SHA-256 `02D1C2561C34739554CCF9386E39DF4399A204B1891BC52AFCD7A8468CCEADBA`）即验收版本，2.0.0 作废不再使用。本次验收未逐条记录验证路径，仅记录通过结论。

验收前两批增量（同一验收版本内，已提交推送）：

| 提交 | 内容 |
|---|---|
| `8b333f7` | 卷/章筛选下拉与设定实体、时间线事件、情节线与伏笔的关联章节面板一律倒序；默认仍落在当前作品 / 卷 / 章（`tests/e2e/v201-filter-order.spec.ts` 4 例） |
| `ab4ad20` | 星尘助手悬浮球可拖动，落点夹在视口 8px 边距、只存本机 `stardraft.assistant.ballPosition`；拖动不误触打开（`tests/e2e/v201-assistant-ball.spec.ts` 1 例） |

随版本保留的已知缺口（不阻塞本次验收，未在 2.0.1 内补齐）：候选稿卡与诊断卡、「含 AI 辅助 N 字」标注、`tests/e2e/v20.spec.ts` 与既有 E2E 全量回归（见 §六）。
