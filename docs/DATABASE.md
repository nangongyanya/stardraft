# 数据库表说明

> 星尘手稿（Stardraft）· 数据模型

**性质：** 长期有效文档，随实现与工具链同步；版本状态与门禁见 [progress](./misc/progress.md)。

---

## 一、文档定位与变更规则

本文回答两个问题：**某张表是干什么的、被谁使用**。

- 改表结构前必读本文（见根 `AGENTS.md` §7：变更表结构须同步更新本文）。
- 表结构与本文不一致时，以代码里的 schema / 迁移文件为准，并立即回填本文。
- 当前状态：v0.1/v0.2 的 `0000_mighty_saracen.sql`、`0001_mushy_the_hand.sql` 与 v0.3 的 `0002_v03_schema.sql`、`0003_search_fts.sql` 已落地为 `src/main/db/schema.ts` 与 `drizzle/` 迁移。v0.3 新增大纲/状态列、`plot_threads`、`plot_thread_chapters`、FTS5 `search_fts`、`search_index_meta`、`search_index_queue`。集成测试用真实 SQLite 临时库执行迁移并验证约束、级联、事务回滚与 v0.2 升级（见 `tests/integration/`、[v0.3 tech](archive/v0.3/tech.md) 与 [v0.3 test-report](archive/v0.3/test-report.md)）。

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

- 启动时先对已有数据库执行 `integrity_check`；未通过则阻止启动，不迁移、不覆盖、不重建，进入启动错误页。
- 存在待应用迁移时，先校验并创建（或复用）`pre_migration` 备份，再按 Drizzle 迁移记录执行未应用迁移；迁移前备份失败则不更新数据库。迁移文件随应用打包（`files` 包含 `drizzle/**`）。
- 迁移/打开失败不删除或覆盖数据库；进入启动错误页并记录日志（错误信息不包含正文）。
- Drizzle 自己维护的迁移记录表不属于业务表，不在下表中展开。

---

## 三、表清单（总览）

| 表名 | 用途 | 主要被谁使用 | 备注 |
|---|---|---|---|
| `works` | 作品元信息、目标字数、最近编辑时间 | `worksService`、作品列表、工作台 | `deleted_at` 为软删除标记；永久删除时级联 |
| `volumes` | 作品内的卷及顺序 | `volumesService`、目录树 | 每作品至少一个有效卷（服务层保证） |
| `chapters` | 章节标题、正文 JSON、字数缓存、顺序 | `chaptersService`、编辑器、导出 | 正文是唯一内容真源；`deleted_at` 为软删除标记 |
| `chapter_snapshots` | 章节历史快照（自动、手动、恢复前） | `snapshotsService`、历史对话框 | 随章节物理删除级联；不属于正文真源 |
| `work_state` | 每部作品上次所在章节 | `workspace:get`、`markChapterOpened` | 章节删除时置 NULL |
| `daily_stats` | 全局按本地自然日的字数净增 | `statsService`、`saveDraft` | 不按作品拆分、无外键 |
| `settings` | 应用设置、排版/主题/每日目标、窗口状态 | `settingsService`、窗口管理 | 键值 JSON；v0.1 无密钥 |
| `plot_threads` | 情节线与伏笔条目 | `plotThreadsService`、情节线与伏笔视图 | 属于一部作品；类型创建后不可改 |
| `plot_thread_chapters` | 条目与章节的多对多关联 | `plotThreadsService`、章节线索反查、回收站生命周期 | 软删除只隐藏关联；永久删除章节时外键级联清关联，条目保留 |
| `search_fts` | 派生全文检索索引（FTS5 trigram） | `SearchIndexService` 内部 | 可重建的派生数据，不属于正文真源 |
| `search_index_meta` | 索引格式版本/最近重建时间 | `SearchIndexService` | 单行；缺失或版本不匹配时触发重建 |
| `search_index_queue` | 待同步的搜索文档队列 | 各写入服务同事务入队；`SearchIndexService` 消费 | 同一文档多次变更合并成一行 |
| `story_*`（v1.1，13 张） | 故事圣经：条目/证据/修订、候选、运行、报告、发现、摘要、文风/样段、承诺扩展、作品修订号 | `story`/`storyRuntime` 服务、IPC、UI | 详见 §十；AI 仅写候选/草稿/线索；hard/risk 由确定性规则与 CHECK 约束 |
| `agent_*`（v2.0，4 张） | 星尘助手：会话、消息、任务、步骤 | `agent` 服务（`session`/`planner`/`executor`/`runtime`）、`agent:invoke` / `agent:event` | 详见 §十五；执行以库里的 `plan_json` 为准，一步一事务，逐条补偿 |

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
| `deleted_at` | INTEGER | NULL | 回收站标记（UTC 毫秒）；NULL 表示有效。回收站中的作品从列表、目录、导出和字数统计中排除 |
| `outline` | TEXT | NOT NULL DEFAULT `''` | v0.3 作品大纲；自由文本，保留换行；保存时刷新 `updated_at` 并入搜索队列，不计字数 |

**索引：** `idx_works_updated_at (updated_at)`（列表按 `updated_at DESC` 查询，SQLite 可反向扫描该索引）；`idx_works_deleted_at (deleted_at)`。

**注意事项：** v0.2 的普通删除为软删除（写 `deleted_at`）；`volumes`、`work_state` 通过外键 `ON DELETE CASCADE` 在永久删除时级联。软删除只扣除当时有效章节的字数；恢复加回恢复当日；永久删除不再次改变统计。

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
| `deleted_at` | INTEGER | NULL | 回收站标记（UTC 毫秒）；NULL 表示有效。父作品在回收站时，其卷也不参与有效查询 |

**索引：** `idx_volumes_work_order (work_id, sort_order)`；`idx_volumes_deleted_at (deleted_at)`；`work_id` 的级联删除路径也依赖外键索引。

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
| `deleted_at` | INTEGER | NULL | 回收站标记（UTC 毫秒）；NULL 表示有效。父作品或卷在回收站时，子章节也不参与有效查询 |
| `status` | TEXT | NOT NULL DEFAULT `'draft'`；CHECK IN (`draft`,`needs_revision`,`completed`,`published`) | v0.3 章节状态；切换不影响字数、今日、顺序、正文、快照或 `updated_at` |
| `outline` | TEXT | NOT NULL DEFAULT `''` | v0.3 章节大纲；可空多行文本；保存时刷新章节/作品 `updated_at` 并入搜索队列，不计字数 |

**索引：** `idx_chapters_volume_order (volume_id, sort_order)`；`idx_chapters_deleted_at (deleted_at)`。

**注意事项：**

- `content_json` 是正文唯一真源；`word_count` 是可重建的派生缓存，渲染层传入的字数不写库，主进程重新计算。
- 空文档规范值 `{"type":"doc","content":[{"type":"paragraph"}]}`，`word_count=0`。
- 保存 `title`、`content_json`、`word_count`、`updated_at`、`daily_stats` 必须在同一事务内（见 tech.md §6.1）。
- 普通删除只写 `deleted_at`：同一事务内从目录、导出和有效字数中隐藏，并把该章 `word_count` 从删除当日的 `daily_stats.words_delta` 扣除（可为负；0 字不写入）；必要时清理 `work_state`。恢复时清除标记、回到原卷并重排，字数加回恢复当日。
- 永久删除（回收站内单条或清空）才物理删除；`work_state.last_chapter_id` 通过 `ON DELETE SET NULL` 清理，`chapter_snapshots` 通过外键 `ON DELETE CASCADE` 一并删除；不再次改变每日统计。
- 每章自动快照仅保留最近 30 份；手动与恢复前快照不自动清理。

---

### `chapter_snapshots` — 章节历史快照表

**用途：** 保存章节在某个时间点的标题、正文与字数，用于历史对比、恢复及恢复前留档。不属于正文真源。

**被谁使用：** `snapshotsService`、历史对话框；由 `chaptersService.saveDraft` 在保存成功后尝试创建自动快照。

**关键字段：**

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `id` | TEXT | PK | UUID |
| `chapter_id` | TEXT | NOT NULL；FK → `chapters(id)` ON DELETE CASCADE | 所属章节 |
| `kind` | TEXT | NOT NULL；CHECK `IN ('auto','manual','pre_restore')` | 自动 / 手动 / 恢复前 |
| `title` | TEXT | NOT NULL | 该时刻的章节标题 |
| `content_json` | TEXT | NOT NULL；CHECK `json_valid(content_json)` | ProseMirror JSON 快照正文 |
| `word_count` | INTEGER | NOT NULL；CHECK `>= 0` | 该时刻字数（用于恢复差额与展示） |
| `note` | TEXT | NULL | 手动备注；应用限制 ≤100 字符 |
| `created_at` | INTEGER | NOT NULL | UTC 毫秒 |

**索引：** `idx_chapter_snapshots_chapter_created (chapter_id, created_at)`；`idx_chapter_snapshots_chapter_kind (chapter_id, kind, created_at)`。

**注意事项：** 自动快照在保存内容变化且距最近自动快照满 10 分钟或字数绝对差 ≥200 时创建；首次保存非空正文创建第一份。自动快照失败不撤销已保存正文。恢复快照会在同一事务内先插入当前状态为 `pre_restore` 快照，再更新章节与作品时间、以快照字数减当前字数更新当日统计；恢复前的快照可用于撤销恢复。

v0.3 起，恢复快照仍只改标题/正文/字数/时间，**不改变章节的 `outline` 或 `status`，也不改变情节线关联**。大纲不进入快照。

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

- 这是**全局**表：不按作品拆分、没有外键。软删除章节时扣除该章 `word_count`；软删除卷时扣除该卷当时有效章节的字数之和；软删除作品时只扣除其中仍有效章节的字数——均在删除当日的同一事务内 upsert 负 delta，不回溯此前日期。从回收站恢复按恢复当日加回；永久删除/清空不再扣减。改标题/元信息/目标、重复保存相同内容不修改它。
- 每次成功保存正文时 `delta = 新字数 − 该章上次保存字数`，在保存事务内 upsert；`delta=0` 不写。
- 快照恢复按 `快照字数 − 当前字数` 更新恢复当日；TXT/Markdown 导入把新增章节的字数加入导入当日；作品包导入属于迁移，不修改每日统计。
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
| `dailyGoalHistoryStartDay` | `YYYY-MM-DD` 字符串 | 无（首次启动 seed） | 部分：经统计视图使用；仅内部标记 |
| `aiActiveProviderId` | provider id 字符串/null | null | 是（经 provider 列表 `isActive`）；不是密钥 |
| `onboardingSeenV1` | boolean | 按是否存在作品推导 | 是（SettingsDto.onboardingSeen）；v1.0 惰性写入 |

**注意事项：** v0.1 不存任何密钥；v0.6 起 API Key 只存在 `ai_providers.api_key_ciphertext` BLOB，经 Electron `safeStorage` 加密，不放在 `settings` 明文 JSON 中。不得在本文、日志或错误中写入真实凭据。写入采用 upsert，键缺失或值非法时使用默认值并记日志。

---

### `plot_threads` — 情节线与伏笔表

**用途：** 保存属于一部作品的情节线或伏笔条目，包括名称、类型、状态、备注与排序时间。

**被谁使用：** `plotThreadsService`；情节线与伏笔视图、章节线索反查、作品包 v2 导入导出。

**关键字段：**

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `id` | TEXT | PK | UUID |
| `work_id` | TEXT | NOT NULL；FK → `works(id)` ON DELETE CASCADE | 条目只属于一部作品；永久删除作品时级联 |
| `name` | TEXT | NOT NULL；CHECK `length(trim(name)) > 0` | 应用限制去空白后 1–100 码点；允许重名 |
| `type` | TEXT | NOT NULL；CHECK IN (`plot_thread`,`foreshadowing`) | 情节线 / 伏笔；更新接口不接受类型修改 |
| `status` | TEXT | NOT NULL；与 type 组合的 CHECK 约束 | 情节线：`not_started`/`in_progress`/`resolved`；伏笔：`not_planted`/`planted`/`paid_off` |
| `notes` | TEXT | NOT NULL DEFAULT `''` | 可选多行备注 |
| `created_at` | INTEGER | NOT NULL | UTC 毫秒 |
| `updated_at` | INTEGER | NOT NULL | 修改名称/状态/备注/关联时刷新；列表按它降序 |

**索引：** `idx_plot_threads_work_updated (work_id, updated_at)`；`idx_plot_threads_work_type_status (work_id, type, status)`。

### `plot_thread_chapters` — 条目-章节关联表

**用途：** 条目与章节的多对多关联。

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `thread_id` | TEXT | NOT NULL；FK → `plot_threads(id)` ON DELETE CASCADE | 条目 |
| `chapter_id` | TEXT | NOT NULL；FK → `chapters(id)` ON DELETE CASCADE | 有效章节；应用层校验同作品且祖父/自身有效，并去重 |
| （联合） | — | PRIMARY KEY (`thread_id`, `chapter_id`) | 同章对同条目只一行 |

**索引：** `idx_plot_thread_chapters_chapter (chapter_id)`。

**生命周期：** 列表/反查/计数只 join 有效的作品、卷、章节；章节软删除后隐藏关联，恢复后原行重新可见。永久删除章节由外键清除关联但保留条目；永久删除作品级联条目及关联。

### `search_fts` — 派生全文检索索引（FTS5）

**用途：** 对有效章节的标题、正文、章节大纲及作品大纲做中文字面检索的候选索引。

**结构：** SQLite FTS5 虚拟表；`doc_type`, `work_id`, `volume_id`, `chapter_id` 为 `UNINDEXED` 元数据列，`title`、`body`、`chapter_outline`、`work_outline` 为索引文本列，`tokenize='trigram'`。一章一行（`doc_type='chapter'`）；每部有效作品一行 `doc_type='work_outline'`。

**注意事项：** 是正文/大纲的派生副本，可随时清空重建；不进业务事务的成败。正文列由已保存的 ProseMirror JSON 经 `docToText`（段落以 `\n` 连接）生成；不索引卷名、作品名、回收站/快照或情节线。迁移在 `0003_search_fts.sql`；不是 Drizzle 普通表，不在 schema.ts 中定义。

### `search_index_meta` — 搜索索引状态表

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `id` | INTEGER | PK；CHECK `id = 1` | 单行 |
| `version` | INTEGER | NOT NULL | 索引格式版本；当前 `SEARCH_INDEX_VERSION = 1` |
| `rebuilt_at` | INTEGER | NOT NULL | 最近成功重建时间（UTC 毫秒） |

**注意事项：** 行缺失或版本不一致表示索引未就绪；`SearchIndexService` 启动后异步分批重建；成功末尾才写回。

### `search_index_queue` — 搜索同步持久队列

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `entity_type` | TEXT | NOT NULL；CHECK IN (`chapter`,`work_outline`) | 待同步文档类型 |
| `entity_id` | TEXT | NOT NULL | 章节 id 或作品 id |
| （联合） | — | PRIMARY KEY (`entity_type`, `entity_id`) | 重复变更合并一行 |

**注意事项：** 业务写入在同一事务中 `INSERT ... ON CONFLICT DO NOTHING`；`SearchIndexService` 消费时重建 FTS 行并删除队列项。FTS 写失败不回滚正文保存；重建期间新变更继续留在队列，重建结束再 drain。恢复备份/重新打开数据库后重新创建索引服务。

---

## 五、数据库之外的数据文件

这些文件位于 Electron `userData` 目录，不属于 SQLite schema。

| 路径 | 用途 | 说明 |
|---|---|---|
| `backups/stardraft-<kind>-<createdAt>-<random>.sqlite` | 本地备份数据库文件 | `kind` 为 `auto` / `manual` / `pre_migration` / `pre_restore`；用 SQLite backup API 生成，再由应用执行校验。自动备份只保留最近 10 份；手动、迁移前、恢复前不自动清理 |
| `backups/<同一备份 id>.json` | 备份清单 | 版本 1；含 `kind`、`createdAt`、`appVersion`、`schemaVersion`、`size`、`sha256` 等校验字段。缺失或校验失败时该备份不可用于恢复 |
| `run-state.json` | 运行状态标记 | `active` / `startedAt`；启动时先读取先前标记，写为 active；正常退出写回非 active。上次 active=true 时本次启动给出一次性非阻断“异常退出”提示 |

恢复备份前先生成 `pre_restore` 备份、校验目标备份，再关闭连接并以校验副本替换数据库；成功路径重启应用（E2E 以进程内重载验证）。备份目录可由数据安全面板与 `AppInfo.backupsDir` 获取。

---

## 六、数据字典维护规则

- 新增表 / 字段 → 同一提交更新本文「三、表清单」与「四、表详情」，并同步 `docs/archive/v0.1/tech.md` 的数据模型。
- 删除或重命名 → 本文同步删除/改名，不保留历史残留条目。
- 敏感字段（密钥、身份证号等）只记录“存在且加密存储”，**禁止在本文写入真实值**。
- 任何 schema 改变必须由 drizzle-kit 生成新迁移并评审；本文不单独修改字段含义。

---

## 七、v0.4 设定库表（`0004_v04_settings.sql`）

以下普通表由 drizzle-kit 生成；无 FTS 变更。`work_id` 均 FK `works(id)` ON DELETE CASCADE；章节关联表同时以 `chapter_id` FK `chapters(id)` ON DELETE CASCADE，并以 `entity_id`/`event_id` FK 父表 ON DELETE CASCADE。章节/卷/作品软删除不删关联行，有效读取 JOIN `deleted_at IS NULL`。

| 表 | 列与关键约束 |
|---|---|
| `setting_entities` | `id` PK、`work_id`、`type` CHECK IN (`character`,`location`,`faction`,`item`,`world_rule`)、`name` CHECK trim 1–100 码点、`summary` CHECK ≤500、`details`、`created_at`、`updated_at`；索引 `(work_id, updated_at)`；同作品允许重名 |
| `setting_entity_aliases` | PK `(entity_id, alias)`、`sort_order`；`alias` CHECK trim 1–100；实体级去重/≤20 由服务校验 |
| `setting_entity_tags` | PK `(entity_id, tag)`、`sort_order`；`tag` CHECK trim 1–20；实体级去重/≤20 由服务校验 |
| `character_relationships` | `id` PK、`work_id`、`character_low_id`/`character_high_id`（FK `setting_entities.id` ON DELETE CASCADE）、`name` CHECK trim 1–100、`description`、`created_at`、`updated_at`；CHECK 两端不同；UNIQUE `(work_id, character_low_id, character_high_id, name)`；两端按 UUID 字符串排序规范化，无向重复无法绕过；索引 `(work_id, updated_at)` 与两端 |
| `timeline_events` | `id` PK、`work_id`、`title` CHECK trim 1–100、`time_label` CHECK ≤50（不解析日期）、`description`、`sort_order` CHECK ≥0、`created_at`、`updated_at`；索引 `(work_id, sort_order, id)`；每作品一条手动时间线 |
| `setting_entity_chapters` | PK `(entity_id, chapter_id)`；两 FK 均 ON DELETE CASCADE；索引 `chapter_id` 支持反查 |
| `timeline_event_chapters` | PK `(event_id, chapter_id)`；两 FK 均 ON DELETE CASCADE；索引 `chapter_id` 支持反查 |

**写入/删除语义：** 实体、关系、时间线事件直接删除（不进回收站），事务内校验/写入，多表替换原子回滚；删除实体级联别名/标签/关系/章节关联，永久删除作品级联全部。`listSettingLibraryForChapter` 返回有效实体摘要（类型固定序→名称→id）与按 `sort_order` 的有效事件。作品包 v3 携带以上实体（含别名/标签/章节 key）、关系（两实体 key）与时间线事件（数组顺序即 sort_order）；v1/v2 旧包保持可导入。代码：`src/main/services/settingLibrary.ts`、`src/main/db/schema.ts`、`drizzle/0004_v04_settings.sql`。

**两张关联表的两个写入口（2026-12-25 起）：** ①设定页整表单保存（`updateEntity` / `updateTimelineEvent`）按提交的 `chapterIds` 整体替换该行所有章节关联；②正文页「设定速查」的勾选（`setEntityChapterLink` / `setTimelineChapterLink`）只增删「这一条 × 这一章」**一行**，不读也不写实体/事件的其它字段，因此两处互不覆盖。速查写入是幂等写法（先删该 `(id, chapter_id)` 行，`linked` 为真再插），实体侧不推 `updated_at`，事件侧推 `updated_at` 并在同一事务 bump `story_work_revisions`；`narrative_role` 取该章原值、缺省 `present`。

## 八、v0.5 素材与检查表（`0005_v05_tools.sql`）

迁移只建表、索引与 CHECK，不修改 v0.1–v0.4 的既有表或数据。四张表均随 SQLite 备份/恢复自动包含；素材和自定义词不进入回收站，也不写作品包。

| 表 | 主键/字段 | 约束与索引 | 写入/生命周期 |
|---|---|---|---|
| `materials` | `id` PK、`title`、`body`、`source`（默认空串）、`created_at`、`updated_at` | `title` trim 1–100；`body` trim 1–5000；`source` ≤200；索引 `idx_materials_updated_at(updated_at, id)` | 全局跨作品，`materialsService` 增改事务写；硬删除级联标签；与作品/章节无外键，不写 `daily_stats` |
| `material_tags` | PK `(material_id, tag)`、`sort_order` | `material_id` 外键 `materials.id ON DELETE CASCADE`；`tag` trim 1–20；`sort_order` ≥0；索引 `(tag, material_id)` | 更新素材时事务内删旧标签并按 draft 顺序重插；标签筛选依据此表 |
| `custom_sensitive_terms` | `term_key` PK、`term`、`created_at` | `term` trim 1–32、无换行；`term_key` 为折叠/规范化的唯一 key | `preflightService` 逐条添加/移除或 TXT 导入；UPSERT/ON CONFLICT DO NOTHING 统计重复；为全局词库，检查只读 |
| `daily_goal_history` | `day` PK、`goal`（可空）、`updated_at` | `goal` 为 null 或 >0；`day` 为 `YYYY-MM-DD`；每日至多一行 | `settingsService.setDailyGoal` 单事务 upsert 当天生效值；历史行不因后续修改回写；升级首次由启动时 `ensureDailyGoalHistoryInitialized` seed |

`settings` 新增内部标记 `dailyGoalHistoryStartDay`（JSON 字符串日期），**不加入** `SettingsDto`；标记缺失时启动初始化把迁移完成当天现有目标写入 `daily_goal_history` 并以该日为起点。早于起点的日期没有可回写历史，统计视图目标状态为 `unrecorded`；起点当天无目标为 `unset`，设置目标后为 `set`。目标历史与当前 `settings.dailyGoal` 同事务写入。代码：`src/main/db/schema.ts`、`src/main/services/{materials,preflight,writingStats,settings}.ts`、`drizzle/0005_v05_tools.sql`。

## 九、v0.6 AI 辅助表（`0006_v06_ai.sql`）

v0.6 迁移只新增以下四张表与索引/CHECK，不改旧业务表。备份/恢复是数据库文件级，自动包含它们；作品永久删除会级联删除 work 关联的 AI 生成记录；历史裁剪按 `(work_id, created_at, id)` 保留最近 200 条终态，未关联作品起名使用 `work_id IS NULL` 桶。

| 表 | 关键字段与约束 | 用途 |
|---|---|---|
| `ai_providers` | `id` PK、`name`、`base_url`、`model`、`reasoning_enabled` INTEGER NOT NULL DEFAULT 1、`api_key_ciphertext` BLOB nullable、`created_at`/`updated_at` | OpenAI 兼容服务商配置；`reasoning_enabled` 控制是否允许对话推理（关闭时 DeepSeek 请求携带 `thinking: disabled`）；API Key 仅 `safeStorage` 密文 BLOB，无明文列，列表只返回 `hasKey`；当前配置 id 存 `settings.aiActiveProviderId` JSON 字符串 |
| `ai_prompt_templates` | `id` PK、`name`、`capability` CHECK（continue/expand/condense/polish/names/chapter_outline/chapter_body）、`prompt_text`、`created_at`/`updated_at` | 自定义 Prompt 模板；内置模板为代码只读静态数据不落库；变量白名单/长度为服务层校验 |
| `ai_generations` | `id` PK、`work_id` FK works cascade nullable、`chapter_id` FK chapters set null nullable、`chapter_title` 快照、`capability` CHECK、服务商/模型/模板快照、`instruction`、`context_json` 摘要、`context_chars`/`context_limit`、模板/说明 chars、`rendered_prompt`、`target_json`、`status` running/completed/cancelled/failed、`output_text`、usage tokens、`error_code`/`error_message`、时间戳 | 每次显式生成的历史快照；中断 running 启动时标 failed interrupted；状态机只记终态可应用。明文不保存 API Key |
| `ai_generation_applications` | `generation_id` PK FK ai_generations cascade、`work_id`/`chapter_id` 文本快照、`target_kind` body/outline、`before_text`/`after_text`、`after_from`/`after_to`、`applied_at`/`reverted_at` | 应用/回退证据；回退仅目标当前仍等于 after（或大纲）时允许，跨章回退自动切回目标章 |

**v1.0 数据说明（无新迁移）：** `settings.onboardingSeenV1`（JSON boolean）为惰性引导标记；缺失时读取端以是否存在任意 works（含回收站）判断老用户，示例只读不写库；复制示例用单一事务创建普通作品/章节/设定并计入今日字数/搜索队列。`settings.aiActiveProviderId` 仅存 provider id，不是密钥。更新状态只存主进程内存；`electron-updater` 缓存位于其标准目录，不入备份数据库。代码：`src/main/db/schema.ts`、`drizzle/0006_v06_ai.sql`、`src/main/services/ai/*`、`src/main/services/{settings,sampleWork,updates}.ts`。

## 十、v1.1 故事圣经表与既有表扩展（`0007_v11_story_bible.sql`）

迁移由 Drizzle 生成并整理：新建以下表/索引/CHECK/FK，给 `timeline_events` 增加 `time_kind`（`ordered`/`relative`/`unknown`，默认 `unknown`）与 `timeline_event_chapters.narrative_role`（`present`/`flashback`/`mentioned`，默认 `present`）。两列使用 SQLite `ALTER TABLE … ADD COLUMN … DEFAULT … CHECK`，不重建/不丢旧时间线关联；旧行默认语义保持。全部 story 表随 `works`/`chapters`/`setting_entities` 的删除语义级联或 SET NULL；本地备份/恢复自动包含，作品包 v4 只导出下文注明的子集（不导出候选/运行/报告/发现）。

| 表 | 关键字段与约束 | 用途 / 生命周期 |
|---|---|---|
| `story_entries` | `id` PK、`work_id` FK works cascade、`kind` CHECK fact/state/rule/knowledge/observation、`subject_entity_id` FK setting_entities set null、`predicate_key`、`value_text`、`payload_json` json_valid、`statement` trim 1–2000、`scope_from_chapter_id`/`scope_to_chapter_id` FK chapters set null、`story_time_text`、`status` CHECK confirmed/locked/void、`origin` CHECK manual/ai_confirmed、`notes`、`version`≥1、`confirmed_at`/`locked_at`/`voided_at`/`created_at`/`updated_at`；索引 `(work_id,status,kind)`、`(work_id,subject_entity_id)`、`(work_id,predicate_key)` | 已确认故事记忆（canon）；AI 不直接写。`scope_from` 为 NULL 表示未知边界，不参与需边界的 hard/risk 规则；作废仅软归档 |
| `story_entry_evidence` | `id` PK、`entry_id` FK story_entries cascade、`chapter_id` FK chapters set null、`chapter_title_snapshot`、`quote_text` trim 1–2000、`quote_start`/`quote_end`、`quote_digest`、`created_at`；索引 entry | 原文引句（规范化章节文本定位）；章节变更后按重新定位计算 `evidenceCurrent`，失效证据不用于 hard/risk；`listStoryReports` 也据此标 stale |
| `story_entry_revisions` | `id` PK、`entry_id` FK story_entries cascade、`version`≥1、`changed_at`、`changed_fields_json` json_valid、`actor_kind` CHECK author_manual/author_proposal_accept/author_conflict_resolve、`proposal_id`；索引 `(entry_id, version)` | 作者确认/变更历史；每次创建/编辑/锁定/解锁/作废/恢复/接受候选同事务写入旧→新字段；旧值不覆盖 |
| `story_proposals` | `id` PK、`work_id` FK works cascade、`run_id` FK story_runs cascade、`kind` CHECK entity/fact/state/rule/knowledge/observation/timeline/commitment/voice、`operation` CHECK create/update、`target_id`/`target_version`、`payload_json`/`evidence_json` json_valid、`rationale`、`status` CHECK pending/accepted/rejected/stale、`conflict_json` json_valid nullable、`created_at`/`decided_at`/`updated_at`；索引 `(work_id,status)` | AI 候选收件箱；运行成功终态同事务保存整批；接受走独立服务校验并写 entries/evidence/revision；拒绝不改 canon；不进入作品包 |
| `story_runs` | `id` PK、`work_id` FK works cascade、`skill` CHECK canon-extractor/continuity-auditor/thread-auditor/memory-steward、`mode` CHECK local/ai、`scope_json` json_valid、`status` CHECK running/completed/cancelled/failed、`stage`、`processed`/`total`≥0、`provider_name`/`model`、`error_code`/`error_message` 脱敏、`usage_total_tokens`、`interrupted`、`created_at`/`updated_at`/`finished_at`；索引 work+created | 显式运行记录（不存正文/Prompt/Key）；启动仅将遗留 running 标 failed(interrupted)，不自动重试；不进入作品包 |
| `story_reports` | `id` PK、`work_id` FK works cascade、`run_id`、`parent_report_id` 自 FK set null、`skill` CHECK continuity-auditor/thread-auditor、`mode` CHECK local/ai_tips、`scope_json`/`scope_snapshot_json` json_valid、`rule_set_version`、`story_revision`、`provider_name`/`model`、`created_at`/`completed_at`；索引 work+created | 权威 hard/risk 仅 `mode=local`；AI 线索为 `mode=ai_tips` 且 `parent_report_id` 指向本地报告；读取时按 revision/章节快照/依据引句失效计算 stale，不伪最新 |
| `story_findings` | `id` PK、`report_id` FK story_reports cascade、`work_id` FK works cascade、`kind` CHECK deterministic/ai_tip、`severity` CHECK hard/risk/suggestion/unverified、`rule_id`、`category`、`title`、`explanation`、`suggestion`、`status` CHECK open/handled/ignored/false_positive、`note`、`evidence_json`/`basis_json` json_valid、`dedupe_key`、created/updated；索引 report；CHECK 权威约束 (deterministic⇒rule_id 非空且 severity∈hard/risk/suggestion) OR (ai_tip⇒severity=unverified) | 确定性发现与 AI 待核对线索分层；作者处理只改 finding/report 状态（不改 canon、不增 revision）；AI 线索不能标 handled/false_positive |
| `story_work_revisions` | `work_id` PK FK works cascade、`revision`≥0、`updated_at` | 作品故事 canon 修订号；任何作者确认/锁定/解锁/作废/恢复/候选接受/摘要确认/承诺或时间线扩展/文风确认同事务 +1；纯 AI 运行/报告状态不改 |
| `story_summaries` | `id` PK、`work_id` FK works cascade、`target_kind` CHECK chapter/volume、`target_id`（快照，不设 FK 以保留已删目标历史）、`target_title_snapshot`、`range_from_chapter_id`/`range_to_chapter_id` FK chapters set null、`content` trim 1–4000、`status` CHECK draft/confirmed/superseded、`origin` CHECK manual/ai、`provider_name`/`model`、`source_hash`、`generated_at`/`confirmed_at`/created/updated、`version`；部分唯一索引：每 `(work_id,target_kind,target_id)` 至多 1 条 confirmed、至多 1 条 draft | 摘要草稿/确认/过期；`source_hash` 由稳定 `id/title/updatedAt/contentJson`（卷含卷标题与全部章节）计算，读取时 `hash != current` 即 stale；旧 confirmed 被替换时标 superseded 保留，不物理覆盖 |
| `story_voice_profiles` | `id` PK、`work_id` FK works cascade、`scope` CHECK narrative/character、`entity_id` FK setting_entities set null、`name`、`pov`/`tense`、`style_notes`、`forbidden_phrases_json` json_valid、created/updated、`version`；部分唯一索引：每作品至多 1 个 narrative；每 `(work,entity)` 至多 1 个 character（entity 非空时） | 文风档案（写作参考、不是硬规则）；narrative 必无实体、character 关联有效实体（实体删除后可保留缺省档案）；不进入规则依据 |
| `story_voice_samples` | `id` PK、`profile_id` FK story_voice_profiles cascade、`chapter_id` FK chapters set null、`chapter_title_snapshot`、`quote_text` trim 1–2000、`quote_start`/`quote_end`/`quote_digest`、`note`、`created_at`；索引 profile | 作者认可的原文章句；写入逐字校验；删除不改章节 |
| `story_commitments` | `thread_id` PK FK plot_threads cascade、`work_id` FK works cascade、`expected_from_chapter_id`/`expected_to_chapter_id` FK chapters set null、`tracking_state` CHECK tracking/resolved/abandoned 默认 tracking、`last_progress_chapter_id`/`resolved_chapter_id` FK chapters set null、`reason`、`updated_at`；索引 work | 伏笔/承诺一对一扩展（复用既有 plot_threads，不建平行事实）；无 extension 旧行读作 tracking，旧状态 resolved/paid_off 视为已回收；旧 plotThreads 的状态变更只在显式路径同步 |
| `story_commitment_evidence` | `id` PK、`thread_id` FK plot_threads cascade、`chapter_id` FK chapters set null、`chapter_title_snapshot`、`quote_text` trim 1–2000、`quote_digest`、`quote_start`/`quote_end`、`kind` CHECK progress/resolved、`created_at`；索引 thread | 回收/推进原文证据；逐字校验；删除证据不改状态（后续规则会提示缺证据） |

**补充说明：**

- `story_proposals.run_id`、`story_reports.parent_report_id` 等 FK 与 CHECK 定义在 `src/main/db/schema.ts`；`story_findings_authority` CHECK 是应用层权威分层的数据库后备。`story_entry_revisions`、`story_commitment*` 属于 v1.1 新增；`story_proposals.kind` 枚举包含未来可用的 entity/timeline/commitment/voice，但当前运行时只产生/接受条目五类候选（见 v1.1 test-report 已知限制）。
- 既有 `timeline_events.time_kind` 与 `timeline_event_chapters.narrative_role` 的默认值保持旧数据“未知/当前发生”语义；时间线/情节线/实体服务的写入会在同一事务 bump `story_work_revisions`。删除设置实体/章节/回收站恢复等生命周期在服务层与对应测试中覆盖，不由数据库触发器隐式处理。
- 作品永久删除级联清空 story_* 与承诺扩展；作品软删保留；章节软删保留证据快照但 `evidenceCurrent=false`，硬删令引用 SET NULL，删实体令主体 SET NULL。作品包 v4 导出 confirmed/locked/void entries+证据、承诺+证据、时间线扩展、文风+样段、confirmed+draft 摘要（保留 stale 标记），不导出候选/运行/报告/发现；v1/v2/v3 旧包导入后故事圣经为空。代码：`src/main/db/schema.ts`、`drizzle/0007_v11_story_bible.sql`、`src/main/services/{story,storyRuntime,storyRevision,workPackages}.ts`、`src/core/{story-rules,story-evidence,work-package}.ts`。

## 十一、v1.2 章节共创表（`0008_v12_chapter_creation.sql`）

迁移由 Drizzle 生成，**只新增表/索引/CHECK/FK，不修改/重建 v1.1 或更早既有表，不回填旧作品**。所有 `creation_*` 随 `works` 级联；未在本节展开的列/CHECK 以 `src/main/db/schema.ts` 与迁移为准确来源。

| 表 | 关键字段 | 用途 |
|---|---|---|
| `creation_arc_plans` | `id` PK、`work_id`/`volume_id` FK cascade、`volume_id` 唯一、`goal/conflict`、`turns_json`、`threads_json`、`taboos_json`、`status CHECK draft/locked`、`version`、`created_at/updated_at/locked_at` | 每卷弧线规划；作者锁定；AI 仅候选 |
| `creation_chapter_plans` | `id` PK、`work_id`/`chapter_id` FK cascade、`chapter_id` 唯一、`goal/pov/time_label/place/entry_state/end_hook`、`target_words`、`must_happen_json/must_not_happen_json/threads_json`、`status`、`version`、时间戳 | 每章结构化蓝图；锁定由服务层拦截修改 |
| `creation_scenes` | `id` PK、`chapter_plan_id` FK cascade、`work_id`/`chapter_id` FK cascade、`title/goal/obstacle/turn/result`、`target_words`、`entity_ids_json`、`threads_json`、`sort_order`、`deleted_at` nullable、时间戳 | 场景计划；删除做软删以保留候选来源快照 |
| `creation_runs` | `id` PK、`work_id` FK cascade、`skill CHECK arc-planner/chapter-planner/scene-drafter/review/targeted-reviser/memory-steward`、`status running/completed/cancelled/failed`、`stage`、`processed/total`、`scope_json`、`context_fingerprint/context_manifest_json/context_chars/budget_chars`、provider/model、usage tokens、error/interrupted、时间戳 | 章节共创 AI 运行与上下文来源快照；中断启动置 failed(interrupted)；不保存 Key |
| `creation_candidates` | `id` PK、`work_id/chapter_id` FK cascade、`kind CHECK scene/chapter`、`scene_id`、`scene_title_snapshot`、`version`、`content_text`、`origin_skill CHECK scene-drafter/targeted-reviser/manual/assemble`、`status CHECK active/applied/deleted`、`run_id` SET NULL、`parent_candidate_id`、`plan_version`、`context_fingerprint`、provider/model、`created_at/updated_at/applied_at` | 候选稿版本，与正文隔离；只有定稿将 chapter 候选置 applied；删除只软删 active |
| `creation_candidate_scenes` | 主键 `(chapter_candidate_id, scene_id)`、`scene_candidate_id`、`sort_order`、`scene_title_snapshot` | 组装章节候选时逐场景来源版本（旧版本仍保留） |
| `creation_plan_proposals` | `id` PK、`work_id` FK cascade、`run_id` FK cascade、`target_kind CHECK arc/chapter`、`target_id`、`field`、`value_json`、`rationale`、`status CHECK pending/accepted/rejected`、`created_at/decided_at` | AI 规划建议；接受需目标已解锁且 schema 校验通过 |
| `creation_review_findings` | `id` PK、`work_id/chapter_id` FK cascade、`candidate_id` FK cascade、`run_id` FK cascade、`skill CHECK voice-guardian/de-ai-prose-editor`、category/title/explanation/suggestion、`quote_text/quote_start/quote_end`、`status CHECK open/handled/ignored/false_positive`、note、时间戳 | 只属于候选稿的 AI 待核对线索（unverified），不进 v1.1 hard/risk 或 story_findings |
| `creation_memory_proposals` | `id` PK、`work_id/chapter_id` FK cascade、`run_id` FK cascade、`kind CHECK summary/entry/timeline/commitment`、`operation create/update`、`target_id`、`payload_json/base_snapshot_json/evidence_json`、`rationale`、`source_chapter_updated_at`、`status pending/accepted/rejected`、`accepted_target_id/conflict_code`、`decided_at/created_at/updated_at` | 定稿后待确认记忆提案；接受时经 v1.1 服务写 canon，锁定/版本/来源变化记冲突并跳过 |
| `creation_carry_packs` | `id` PK、`work_id` FK cascade、`source_chapter_id` FK cascade（唯一）、`run_id` SET NULL、`items_json`、`version`、`source_chapter_updated_at`、时间戳 | 定稿后下一章承接包；来源章节变化读时 stale |

**生命周期与作品包：** 本地 DB/备份/恢复自动包含全部 `creation_*`；回收站软删保留，作品/章节永久删除按 FK 级联。作品包升级为 **v5**，仅导出规划数据（弧线规划、章节蓝图、场景；线程/实体引用重映射），不导出候选、AI 线索、规划/记忆提案、运行上下文与承接包。v1–v4 包继续可导入；导入 v5 在事务中校验引用并重建规划表。代码：`src/main/db/schema.ts`、`drizzle/0008_v12_chapter_creation.sql`、`src/core/creation-{context,text}.ts`、`src/main/services/creation*.ts`、`src/shared/creation*.ts`、`src/renderer/src/components/ChapterCreationView.tsx`。

## 十二、v1.2.1 迁移 `0010_v121_chapter_drafter.sql`

**变更：** `creation_candidates.kind` 增加 `chapter`（整章候选）；`origin_skill` 增加 `chapter-drafter`（整章直出）与 `manual`（作者粘贴外部正文）；`scene_id` 允许 `NULL`（这两类候选不归属单一场景）。`creation_runs.skill` 增加 `chapter-drafter`。**无新增表、无新增列。**

**实现方式（必须遵守）：** SQLite 不能修改 CHECK，只能重建父表。因为 `creation_candidate_scenes`、`creation_review_findings`、`creation_memory_proposals`、`creation_plan_proposals`、`creation_carry_packs` 对父表是 `ON DELETE CASCADE`，所以迁移先用 `CREATE TABLE hold_* AS SELECT *` 把 5 张子表内容与两张父表内容备份并清空，再 `DROP` 父表、用**最终表名**重建（CHECK 使用**非限定列名**）、回填、重建索引、恢复子表、删除 `hold_*`。整个迁移依赖 drizzle 的单事务包裹，首行 `PRAGMA defer_foreign_keys = ON` 才生效。**不要**改成 `ALTER TABLE RENAME`（自限定 CHECK 会触发 `no such column` 错误），也**不要**直接 `DROP` 旧表不备份子表（会清空线索与提案）。

**校验：** 0010 的迁移前校验脚本已按所有者要求删除（2026-12-23）。当时的实测结论——14 候选 / 8 关联 / 66 线索 / 9 提案 / 11 规划建议 / 1 承接包行数不变、`foreign_key_check` 无问题、新枚举可插入而非法枚举被拒——记录在 [v1.2 test-report](./v1.2/test-report.md)。需要复跑时从 git 历史 `02b9e27` 取回该脚本。

**已知缺口：** 无（`0010_snapshot.json` 已于 2026-12-23 补齐）。

## 十三、v1.6 写作会话表（`0011_luxuriant_mercury.sql`）

| 表 | 关键列 | 用途 |
|---|---|---|
| `writing_sessions` | `id` PK、`hud_session_id`（同一次写作会话的段内标识）、`work_id` FK cascade、`chapter_id` FK set null、`day`（`YYYY-MM-DD`，跨日切段）、`started_at` / `ended_at`、`effective_seconds`（有效秒，只累计两次输入之间的间隔）、`net_chars`（净增字数，可负）、`updated_at` | 前台写作时长与码字速率的唯一来源；**不建日/作品聚合表**，统计页按 `day` / `work_id` 现算 |

**约束与索引：** 4 条 CHECK（`day` 格式、`effective_seconds >= 0`、`started_at > 0`、`ended_at` 不早于 `started_at`）；索引 `idx_writing_sessions_day`、`idx_writing_sessions_work_day`、`idx_writing_sessions_hud`。
**生命周期：** 会话随作品软删保留、随永久删除级联；清空统计只删本表行，不动 `works` / `chapters` 的字数。口径（会话跨章累计、60 秒空闲截止、速率 = 会话净增 ÷ 会话有效分钟）见 [v1.6 PRD](./v1.6/prd.md) §2.4 与 [tech](./v1.6/tech.md) §六。代码：`src/main/services/rhythm.ts`、`writingTimeStats.ts`、`src/core/rhythm-session.ts`。

## 十四、v1.6 设定头像（`0012_messy_hedge_knight.sql`）

**变更：** `setting_entities` 增加 `avatar_file`（`text`，可空）。迁移只有一句 `ALTER TABLE setting_entities ADD avatar_file text;`，不改既有表结构与旧数据；旧行 `NULL` 表示沿用默认类型图标。

**口径：** 文件名是该头像内容的 sha256 前 32 位 + `.jpg`，落在 `userData/avatars/`；原图只接受 `png/jpg/jpeg/webp/bmp` 且不超过 5 MB，落盘统一为 256×256 JPEG（quality 82，上限 512 KB），由主进程 `nativeImage` 居中裁切。渲染层通过自定义协议 `stardraft-avatar://local/<fileName>` 读取，协议只服务库内实体引用过的文件名（防路径穿越与任意文件读取）；启动时清理无人引用的孤儿文件。

**生命周期：** 头像不进入 `SaveEntity` 请求，走独立通道（`settingLibrary:uploadAvatar` / `clearAvatar`）只更新 `avatar_file` 与 `updated_at`。随 `setting_entities` 级联删除，删除实体时同步删文件；作品本地备份额外带 `<id>.avatars/` 目录（manifest 记 `avatars: {count, bytes}`），恢复时整目录替换；作品包升级为 **v6**（v5 + `avatars: [{entityKey, data(base64)}]`），导入在事务提交后写文件，单张失败只丢该头像。代码：`src/core/avatar.ts`、`src/main/services/{avatars,workPackages,backups}.ts`、`src/renderer/src/components/{SettingLibraryView,SettingGraphView}.tsx`。

## 十五、v2.0 星尘助手表（`0014_thick_shiver_man.sql`、`0015_spooky_sauron.sql`）

| 表 | 关键列 | 用途 |
|---|---|---|
| `agent_sessions` | `id` PK、`work_id`（FK `works` cascade，可空=书库模式会话）、`title`、`status`（`active`/`archived`）、`message_count`、`created_at` / `updated_at` / `last_message_at` | 一段助手对话；在书库建的会话 `work_id` 为空，建完作品后绑到新作品 |
| `agent_messages` | `id` PK、`session_id`（FK cascade）、`seq`（会话内递增，唯一）、`role`（`user`/`assistant`）、`content`（≤20000 字，已脱敏）、`run_id`（可空）、`created_at` | 消息流；问询卡也落成消息（`run_id` 为 null），不改表结构 |
| `agent_runs` | `id` PK、`session_id`（FK cascade）、`work_id`（FK cascade，可空）、`intent`（`build_work`/`write_chapters`/`rewrite_chapter`/`diagnose`/`chat`）、`plan_json`（**执行以库里的计划为准**）、`status`（`pending`/`running`/`paused`/`completed`/`failed`/`cancelled`/`interrupted`/`rolled_back`）、`risk`（由工具注册表派生）、`total_steps` / `done_steps`、`tokens_in` / `tokens_out`、`error_code`、`created_at` / `started_at` / `ended_at` | 一次任务（一份计划）；执行状态、风险等级与用量都在这里 |
| `agent_steps` | `id` PK、`run_id`（FK cascade）、`seq`（唯一）、`tool`（注册表名字）、`args_json`（校验后参数）、`level`（`read`/`write`/`destructive`，取自注册表）、`status`（`pending`/`running`/`succeeded`/`failed`/`skipped`/`cancelled`）、`impact_json`、`before_json`（补偿旧值，含 `chapterHash`）、`result_json`、`error_code` / `error_message`、`tokens`、`attempt`、`started_at` / `ended_at` | 逐步执行与逐条补偿的依据；一步一事务，失败停步 |

**既有表增量：** `writing_sessions.ai_chars`（`integer` 默认 0，CHECK `ai_chars >= 0` 与 `ai_chars <= max(net_chars, 0)`）、`creation_candidates.agent_run_id`（`text` 可空，无外键）。

**索引：** `idx_agent_sessions_work (work_id, updated_at)`、`idx_agent_sessions_updated (updated_at)`、`idx_agent_messages_session (session_id, seq)` 唯一、`idx_agent_runs_session (session_id, created_at)`、`idx_agent_runs_work_status (work_id, status)`、`idx_agent_steps_run (run_id, seq)` 唯一。

**0015 的作用：** `0014` 一开始把 `writing_sessions.ai_chars` 的 CHECK 写成了 `ai_chars <= net_chars`，净增为负（删字多于写字）时旧数据搬运会违反约束、整批迁移回滚（2.0.0 装机即起不来的原因）。现 `0014` 已同步改为 `max(net_chars, 0)`，`0015` 保留用于修正已经应用过旧 `0014` 的库；两条迁移都只重建该表，其余列、索引与旧数据不变（`INSERT … SELECT` 原样搬运）。

**生命周期：** 会话/任务/步骤随 `works` 级联删除；`writing_sessions.ai_chars` 只统计 AI 代写产生的正字数，不计入速率（速率 = `(net − ai) / 有效时长`）。对话与计划只落库、不联网留存。口径见 [v2.0 PRD](./v2.0/prd.md) §2 与 [tech](./v2.0/tech.md) §三。代码：`src/main/services/agent/{session,planner,executor,runtime,compensate,generate,cleanup,ipc}.ts`、`src/core/agent-{protocol,tools,compensate}.ts`。
