# v0.4 测试报告 — 设定

> 星尘手稿（Stardraft）· Stage 4 自动化验证记录

**版本：** v0.4  
**更新：** 2026-12-19  
**阶段：** Stage 4 — 测试  
**状态：** 自动化门控与项目所有者人工验收均通过；内部试用就绪

**输入：** [PRD](./prd.md) · [design](./design.md) · [tech](./tech.md) · [test-cases](./test-cases.md)

---

## 一、环境

- Windows 11 x64，Node 24（工作区运行时），pnpm 11.28.5，Vitest 5.1.2，Playwright + Electron。
- 单元/集成使用临时目录真实 SQLite；E2E 使用工作区隔离 `STARDRAFT_USER_DATA_DIR`；未修改真实用户数据。
- 未新增依赖；数据库迁移 `drizzle/0004_v04_settings.sql` 由 Drizzle Kit 生成；版本升级为 `0.4.0`。

## 二、自动化结果

| 命令 | 结果 |
|---|---|
| `pnpm typecheck` | 通过（exit 0） |
| `pnpm lint` | 通过（exit 0） |
| `pnpm test` | **141 passed，2 skipped**（v03-perf、v04-perf 为 `STARDRAFT_PERF=1` 条件执行），24 个测试文件：22 passed / 2 skipped |
| `pnpm test:coverage` | 通过；行覆盖 **92.95%**（1926/2072），语句 89.20%，函数 94.29%，分支 75.80%；`settingLibrary.ts` 行覆盖 95.29% |
| `pnpm test:e2e` | **22/22 passed**（既有 v0.1–v0.3 21 个 + 新 `tests/e2e/v04.spec.ts` 1 个端到端流程） |
| `pnpm build` | 通过；main / preload / renderer 生产构建成功 |
| `pnpm dist:win` | 通过；生成 `release/Stardraft-0.4.0-setup.exe`（未签名，139,581,688 bytes，SHA-256 `09256C345F8601F11209254D46B20169EBC5191F0F0563F71EF2EA981E2E931E`） |
| `STARDRAFT_PERF=1 pnpm exec vitest run tests/integration/v04-perf.test.ts` | 通过，全部反馈 ≤500ms（见 §三） |

**新增自动化：**

- `tests/integration/v04-setting-library.test.ts`（4 tests）：实体 CRUD/去重/校验/统计与作品时间是 invariable；无向关系规范化、重复拒绝、非人物/自关联拒绝、删除人物级联；时间线追加/重排完整集合/更新不改排序；章节软删除隐藏、恢复重现、永久删除清关联；v3 作品包含实体/关系/事件导入 round-trip。
- `tests/unit/import-and-package.test.ts`：v3 携带设定 round-trip、坏端点 key 拒绝、v0.2 v1 / v0.3 v2 旧包兼容；更新版本断言到 3。
- `tests/e2e/v04.spec.ts`：UI 新建两名人物（类型/名称/别名/标签进入/章节选择/保存）、人物关系创建及两端显示、时间线新建两个事件并键盘上移持久化、写作侧栏「设定速查」默认本章显示实体与事件、返回目录、未保存表单切换视图的放弃确认（取消后保留草稿、放弃后切回正文且标题不变）。
- 既有迁移/备份/搜索/导出/回收站/大纲/线索/卡片/正文等全部旧测试通过；新迁移从 v0.1/v0.2/v0.3 fixture 升级路径已跑通。
- 回归还更新 `tests/integration/imports-and-work-packages.test.ts` 对当前导出默认版本 3 的断言；旧版本解析由 v1/v2 fixture 覆盖。

## 三、性能实测（`STARDRAFT_PERF=1`）

数据：临时真实 SQLite，作品 500 章；500 个设定实体（250 人物）、500 条人物关系、500 个时间线事件；`setting_entity_chapters` + `timeline_event_chapters` 共 2,000 条关联。测试含算法测量（冷/热未细分），结果来自本机单次运行：

```json
{"benchmark":"v0.4 settings / 500 entities / 500 relationships / 500 events / 2000 links / 500 chapters","listEntitiesMs":12.5,"filterEntitiesMs":0.2,"listRelationshipsMs":4.8,"listTimelineMs":50.3,"listForChapterMs":54.5,"createEntityMs":19.1,"reorderTimelineMs":81.4,"counts":{"entities":500,"relationships":500,"events":500,"lookupEntities":2,"lookupEvents":2}}
```

所有测量项 <500ms；阈值写入 `v04-perf.test.ts`，常规 suite 条件跳过。v0.3 1M 字 / 500 章基线测试仍为条件跳过（未在本轮重跑；v0.3 已验收证据保持不变）。

## 四、高风险/未自动化事项

1. **打包产物启动探测与环境差异。** `release/Stardraft-0.4.0-setup.exe` 安装包已生成；本环境用隔离 `STARDRAFT_USER_DATA_DIR` 启动 `release/win-unpacked/Stardraft.exe` 时进程立即以 0 退出，未创建窗口/日志，未产出可记录为通过的自动化冒烟证据。项目所有者于 2026-12-19 已按人工验收流程确认「人工验收通过」，交付确认以该人工验收为准；若试用环境出现启动问题，保留安装包/源码提交并附版本与日志反馈，先定位再继续发放。
2. 关闭窗口时的设定未保存提示、隐私模式下拉框键盘行为、中文 IME 组合 Enter、原生通知/拖拽跨会议等仅部分由代码或服务测试覆盖；人工验收按 PRD §七检查。
3. 作品软删/恢复的设定读取在服务层用 NOT_FOUND/UI 隐藏表达；未单独做浏览器级回收站 E2E，既有回收站回归通过且服务生命周期测试覆盖。
4. 性能是在本机临时合成数据上实测，不代表所有硬件；未覆盖 5000 章节/超大详细描述等超出 v0.4 基线的极端数据。
5. 未进行真实多用户/并发访问测试（单机本地数据库、单进程写入设计）。

## 四之一、人工验收反馈修复

- 2026-12-19：反馈「设定实体 / 人物关系 / 时间线三个分区标签纵向排列、占页面高度」。原因是新增的分区容器复用了应用设置对话框已有的 `.settings-tabs` 类（原类含 `flex-direction: column`）；已将其重命名为独立 `.setting-library-tabs`，显式 `flex-direction: row`，并新增 E2E 断言三个分区的 `getBoundingClientRect().top` 在同一行（差值 <2px）。修复后 `pnpm typecheck`、`pnpm lint`、`pnpm build` 与 `pnpm exec playwright test tests/e2e/v04.spec.ts` 均通过；并重新运行 `pnpm dist:win` 更新 0.4.0 安装包。全量 Vitest/旧 E2E 本轮未重跑（修复仅为样式类名 + 添加测试）。

## 五、人工验收与结论

- 自动化门控（typecheck/lint/test/coverage/E2E/build/NSIS 构建/性能）通过；人工验收前已修复并重新构建横向分区标签问题（见 §四之一）。
- 2026-12-19：项目所有者在对话中确认「人工验收通过」。据此记录 v0.4 / 0.4.0 为**已验收、内部试用就绪**（未对外公开发布）；最新已验收版本为 v0.4 / 0.4.0。关闭前工作区中已有的实体类型文案调整（`世界观规则` → `规则`）已保留并通过 typecheck/lint；重新构建安装包并更新本报告与 release-plan 的指纹。
- Stage 5 产物：[release-note.md](./release-note.md)、[release-plan.md](./release-plan.md) 已生成；安装包指纹与限制记录在 release-plan。自动化解包启动探测的原始结果保留在 §四，未改写为通过；人工验收是本次关闭依据，异常若复现应先定位/修复。
