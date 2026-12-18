# 数据库表说明

> 星尘手稿（Stardraft）· 数据模型

**版本：** v0.1  
**更新：** 2026-12-18

---

## 一、文档定位与变更规则

本文回答两个问题：**某张表是干什么的、被谁使用**。

- 改表结构前必读本文（见根 `AGENTS.md` §7：变更表结构须同步更新本文）。
- 表结构与本文不一致时，以代码里的 schema / 迁移文件为准，并立即回填本文。
- 当前状态：v0.1 的 schema 已在 [tech.md §4](v0.1/tech.md#四数据层) 通过评审并已落地为 `src/main/db/schema.ts` 与 `drizzle/` 迁移；集成测试用真实 SQLite 临时库执行迁移并验证约束、级联与事务回滚（见 `tests/integration/` 与 `docs/v0.1/test-report.md`）。

---

## 二、存储选型与迁移

| 项 | 值 |
|---|---|
| 数据库引擎 | SQLite 3.54.1（better-sqlite3 13.2.0，Node-API 预编译，WAL 模式） |
| 迁移工具 | drizzle-kit 0.31.11 生成 SQL；Drizzle migrator 启动时执行 |
| 迁移策略 | forward-only；不写降级脚本；只通过迁移变更 schema |
| 连接配置来源 | 主进程唯一连接；数据库文件为 `userData/library.db`，默认 `%APPDATA%\Stardraft\library.db`；无环境变量连接串。测试/自动化可用 `STARDRAFT_USER_DATA_DIR` 覆盖数据目录 |
| 访问边界 | 仅 Electron 主进程打开 SQLite；渲染层经 `Result<T>` IPC 访问；preload 不暴露数据库 |

**连接 PRAGMA（每次打开连接时设置）：**

- `journal_mode = WAL`
- `synchronous = FULL`
- `foreign_keys = ON`
- `busy_timeout = 5000`

**迁移与恢复：**

- 启动时按 Drizzle 迁移记录执行未应用迁移；迁移文件随应用打包（`files` 包含 `drizzle/**`）。
- 迁移/打开失败不删除或覆盖数据库；进入启动错误页并记录日志（错误信息不包含正文）。
- v0.1 没有备份/恢复 UI（v0.2 引入）；本地开发前可自行复制整个 userData 目录留档。
- Drizzle 自己维护的迁移记录表不属于业务表，不在下表中展开。

---

## 三、表清单（总览）

| 表名 | 用途 | 主要被谁使用 | 备注 |
|---|---|---|---|
| `works` | 作品元信息、目标字数、最近编辑时间 | `worksService`、作品列表、工作台 | 删除时级联 |
| `volumes` | 作品内的卷及顺序 | `volumesService`、目录树 | 每作品至少一个卷（服务层保证） |
| `chapters` | 章节标题、正文 JSON、字数缓存、顺序 | `chaptersService`、编辑器、导出 | 正文是唯一内容真源 |
| `work_state` | 每部作品上次所在章节 | `workspace:get`、`markChapterOpened` | 章节删除时置 NULL |
| `daily_stats` | 全局按本地自然日的字数净增 | `statsService`、`saveDraft` | 不按作品拆分、无外键 |
| `settings` | 应用设置、排版/主题/每日目标、窗口状态 | `settingsService`、窗口管理 | 键值 JSON；v0.1 无密钥 |

---

## 四、表详情

### `works` — 作品表

**用途：** 保存书稿项目的基本信息与列表排序依据。

**被谁使用：** `worksService`（作品列表、创建、编辑、删除）；`workspace:get` 返回的 `WorkSummary`。

**关键字段：**

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `id` | TEXT | PK | 主进程 `crypto.randomUUID()` 生成 |
| `title` | TEXT | NOT NULL；数据库 CHECK `length(trim(title)) > 0` | 书名；应用限制去空白后 1–100 码点；允许重名 |
| `genre` | TEXT | NULL | 类型；未填为 NULL，应用限制 ≤30 码点 |
| `synopsis` | TEXT | NOT NULL DEFAULT `''` | 简介；应用限制 ≤2,000 码点 |
| `target_words` | INTEGER | NULL；CHECK `target_words > 0` | 作品目标字数；NULL 表示未设置 |
| `created_at` | INTEGER | NOT NULL | UTC 毫秒时间戳 |
| `updated_at` | INTEGER | NOT NULL | UTC 毫秒；作品列表按它降序；元信息/结构/成功保存时更新，`markChapterOpened` 不更新 |

**索引：** `idx_works_updated_at (updated_at)`（列表按 `updated_at DESC` 查询，SQLite 可反向扫描该索引）。

**注意事项：** 物理删除；`volumes`、`work_state` 通过外键 `ON DELETE CASCADE` 级联。删除作品时，同一事务内把其中全部章节的 `word_count` 之和从删除当日的 `daily_stats.words_delta` 扣除（可为负）。v0.1 没有 `deleted_at`（回收站从 v0.2 开始）。

---

### `volumes` — 卷表

**用途：** 作品下的卷分组与排序。

**被谁使用：** `volumesService`、`getWorkTree`、目录侧栏。

**关键字段：**

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `id` | TEXT | PK | UUID |
| `work_id` | TEXT | NOT NULL；FK → `works(id)` ON DELETE CASCADE | 所属作品 |
| `title` | TEXT | NOT NULL；CHECK `length(trim(title)) > 0` | 卷名；应用限制去空白后 1–50 码点 |
| `sort_order` | INTEGER | NOT NULL；CHECK `>= 0` | 同作品内按 `sort_order ASC, id ASC` 排序；重排后写 0..n−1 |
| `created_at` | INTEGER | NOT NULL | UTC 毫秒 |
| `updated_at` | INTEGER | NOT NULL | UTC 毫秒 |

**索引：** `idx_volumes_work_order (work_id, sort_order)`；`work_id` 的级联删除路径也依赖外键索引。

**注意事项：** “作品至少有一个卷”和“删除最后一个卷返回 `CONFLICT`”由 `volumesService` 在事务内保证；新建卷默认「新卷」并取 `max(sort_order)+1`。不提供跨卷移动章节。

---

### `chapters` — 章节表

**用途：** 保存章节标题、正文 JSON、字数和同卷内顺序。

**被谁使用：** `chaptersService`、`getWorkTree`/`getChapterContent`、TipTap 编辑器、`exportService`。

**关键字段：**

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `id` | TEXT | PK | UUID |
| `volume_id` | TEXT | NOT NULL；FK → `volumes(id)` ON DELETE CASCADE | 所属卷 |
| `title` | TEXT | NOT NULL；CHECK `length(trim(title)) > 0` | 章名；应用限制去空白后 1–100 码点；允许重名 |
| `content_json` | TEXT | NOT NULL；CHECK `json_valid(content_json)` | ProseMirror JSON 文本；应用层校验 `PmDoc` 结构（仅 doc/paragraph/text + bold/italic） |
| `word_count` | INTEGER | NOT NULL DEFAULT 0；CHECK `>= 0` | 正文基础字数的缓存；由主进程根据内容重算 |
| `sort_order` | INTEGER | NOT NULL；CHECK `>= 0` | 同卷内排序；重排后写 0..n−1 |
| `created_at` | INTEGER | NOT NULL | UTC 毫秒 |
| `updated_at` | INTEGER | NOT NULL | UTC 毫秒；成功保存或改名时更新 |

**索引：** `idx_chapters_volume_order (volume_id, sort_order)`。

**注意事项：**

- `content_json` 是正文唯一真源；`word_count` 是可重建的派生缓存，渲染层传入的字数不写库，主进程重新计算。
- 空文档规范值 `{"type":"doc","content":[{"type":"paragraph"}]}`，`word_count=0`。
- 保存 `title`、`content_json`、`word_count`、`updated_at`、`daily_stats` 必须在同一事务内（见 tech.md §6.1）。
- 物理删除；`work_state.last_chapter_id` 通过 `ON DELETE SET NULL` 清理。删除章节时，同一事务内把该章 `word_count` 从删除当日的 `daily_stats.words_delta` 扣除（可为负；0 字不写入）。

---

### `work_state` — 作品当前状态表

**用途：** 记录每部作品上次所在的章节，用于重新打开作品时定位；不影响列表排序。

**被谁使用：** `getWorkTree`（解析 `activeChapterId`）、`chaptersService`/`markChapterOpened`、删除章节后的回退逻辑。

**关键字段：**

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `work_id` | TEXT | PK；FK → `works(id)` ON DELETE CASCADE | 每部作品恰好一行 |
| `last_chapter_id` | TEXT | NULL；FK → `chapters(id)` ON DELETE SET NULL | 上次所在章节；创建作品时为默认「新章节」 |

**注意事项：** 只有 `markChapterOpened` 更新此表；它不更新 `works.updated_at`。读取时须验证 `last_chapter_id` 属于该作品且存在，否则回退到该作品第一个有序章节；没有任何章节时为 NULL。v0.1 不记录更细粒度的阅读状态。

---

### `daily_stats` — 每日字数净增表

**用途：** 记录每个本地自然日所有作品的正文字数净变化，供今日新增与后续统计使用。

**被谁使用：** `statsService.getToday`、`chaptersService.saveDraft`（同一事务 upsert）。

**关键字段：**

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `day` | TEXT | PK | 本地日期键 `YYYY-MM-DD`（`core/local-day.ts` 按系统本地时区计算，不用 UTC 日期） |
| `words_delta` | INTEGER | NOT NULL DEFAULT 0 | 当日净增；可为负；无上限 |
| `updated_at` | INTEGER | NOT NULL | UTC 毫秒 |

**注意事项：**

- 这是**全局**表：不按作品拆分、没有外键。删除章节时扣除该章 `word_count`；删除卷时扣除卷内全部章节 `word_count` 之和；删除作品时扣除该作品全部章节 `word_count` 之和——均在删除当日的同一事务内 upsert 负 delta，不回溯此前日期。改标题/元信息/目标、重复保存相同内容不修改它。
- 每次成功保存正文时 `delta = 新字数 − 该章上次保存字数`，在保存事务内 upsert；`delta=0` 不写。
- 跨本地 0 点的保存计入新日期。保存失败不计数。负值不 clamp，进度展示时才对今日值取 `max(0, today)`。
- 无记录视为 0。v0.1 不提供历史查询 UI；后续统计必须先读此表。

---

### `settings` — 应用设置表

**用途：** 键值存储应用设置，以及主进程内部窗口状态。

**被谁使用：** `settingsService`（bootstrap、主题、排版、每日目标）；`windowService`（`windowState`，不暴露给渲染层）。

**关键字段：**

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `key` | TEXT | PK | 设置键 |
| `value_json` | TEXT | NOT NULL；CHECK `json_valid(value_json)` | JSON 文本；读取时 Zod 校验并回退默认值 |
| `updated_at` | INTEGER | NOT NULL | UTC 毫秒 |

**已定义键：**

| key | 值类型 | 默认 | 暴露给渲染层 |
|---|---|---|---|
| `theme` | `"system"` / `"light"` / `"dark"` | `"system"` | 是；写入同时设置 `nativeTheme.themeSource` |
| `typography` | `TypographySettings`（6 个排版值） | 见 design §9.1 | 是；范围校验后存整对象 |
| `dailyGoal` | 正整数或 `null` | `null` | 是 |
| `windowState` | `{x,y,width,height,isMaximized}` | 无（缺失时用默认窗口） | 否；仅主进程使用 |

**注意事项：** v0.1 不存任何密钥（AI 设置从 v0.6 开始）。以后如加入凭据，只允许通过 Electron `safeStorage` 加密存储，且不得在本文或日志中写入真实值。写入采用 upsert，键缺失或值非法时使用默认值并记日志。

---

## 五、数据字典维护规则

- 新增表 / 字段 → 同一提交更新本文「三、表清单」与「四、表详情」，并同步 `docs/v0.1/tech.md` 的数据模型。
- 删除或重命名 → 本文同步删除/改名，不保留历史残留条目。
- 敏感字段（密钥、身份证号等）只记录“存在且加密存储”，**禁止在本文写入真实值**。
- 任何 schema 改变必须由 drizzle-kit 生成新迁移并评审；本文不单独修改字段含义。
