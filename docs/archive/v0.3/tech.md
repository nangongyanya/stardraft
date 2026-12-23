# v0.3 技术方案 — 查与排

> 星尘手稿（Stardraft）· v0.3 检索、大纲与进度管理技术设计

**版本：** v0.3  
**更新：** 2026-12-19  
**阶段：** Stage 3 — 技术方案  
**状态：** 已评审通过（2026-12-19，Rimon）

**输入：** [v0.3 PRD](./prd.md) · [v0.3 design](./design.md) · [v0.2 tech](../v0.2/tech.md) · [架构](../../ARCHITECTURE.md) · [技术栈](../../specs/TECH_STACK.md)

> 本方案覆盖已确认的 v0.3 PRD 与 design，不扩大用户可见范围。所有数据库、索引和文件写操作仍只发生在 Electron 主进程；渲染进程继续只通过 preload 白名单 IPC 访问。PRD 确认的单章最长 **50,000 字**、基准 **约 100 万字 / 500 章** 是搜索与性能验证的基线。

---

## 一、目标与不可变约束

1. **v0.1/v0.2 不回退。** 作品/卷/章、编辑与自动保存、保存失败保护、快照、回收站、备份、导入导出、启动完整性继续按已验收行为工作；v0.2 数据无损升级。
2. **查得到且一致。** 中文 2 字词与长短语都能被精确找到；结果能定位到正文/标题/大纲的命中；保存、导入、回收/恢复、快照恢复、大纲保存后，下一次查询看到的必须是当前有效内容。
3. **先守数据安全。** 大纲、状态、情节线/伏笔不改变正文字数或今日新增；大纲保存失败不丢输入；快照仍只覆盖章节标题、正文、字数；这些新数据随本地备份与数据库迁移保存。
4. **索引是派生数据。** 全文索引可以重建，损坏或缺失不能阻止应用启动、不能损坏稿件、不能让自动保存失败。索引更新通过可重放的持久化队列，不把 FTS 写失败变成稿件保存失败。
5. **离线、单写者、最小依赖。** 不引入外部搜索服务、常驻进程、分词服务或新原生模块；搜索与索引全部在 Electron 主进程使用本地 SQLite/Node 完成；不新增网络请求。
6. **可验证。** 核心、持久化与 IPC 行覆盖率门槛保持 ≥80%；搜索正确性、索引一致性、跨章节关联、保存失败保护和性能基准必须有自动化证据。
7. **不越过门控。** 本文件确认前不写 v0.3 业务代码、不生成 v0.3 迁移、不改变依赖锁定；确认后再按 §七顺序实施。

---

## 二、依赖、工具链与检索选型（待随本方案确认）

### 2.1 不新增运行依赖

- 继续使用 `better-sqlite3@13.2.0`（SQLite 3.54.1，已确认编译有 `ENABLE_FTS5`）、Drizzle ORM、React/TipTap、Zod 等现有依赖。**v0.3 不新增 npm 依赖。**
- 不使用 `jieba` 等分词库、不启动外部搜索引擎、不调用云端检索、不打包第二套全文索引服务。实现完成后 `TECH_STACK` 的中文检索 TBD 标记为已解决，TBD 数从 6 降为 5。
- `package.json` 版本号在实现收尾、至少打包验证前改为 `0.3.0`。不改变 Docx/fflate 等既有依赖版本，不触碰 `better-sqlite3` Node-API 策略。

### 2.2 中文全文检索选型：SQLite FTS5 trigram + 主进程精确回退

**采用：**

1. 在同一个 SQLite 数据库内创建 FTS5 虚拟表，分词器 `tokenize = 'trigram'`。对去掉首尾空白后 **≥3 个码点且全部为 Unicode 字母/数字** 的查询，用转义后的 FTS5 短语作为**候选检索**；随后在 Node 中对候选文档做精确字面匹配、生成摘要和命中位置。
2. 对 **2 个码点** 的查询，以及包含空格、标点或其他非字母/数字字符的查询，FTS5 trigram **不能可靠作为候选器**（规划阶段的 SQLite 3.54.1 探测确认：2 字中文在 trigram MATCH 下返回 0；带标点的短语也可能无结果）。这类查询直接从已同步的 `search_fts` 文档列读出候选文档，在 Node 中用转义的 Unicode 正则（`i`/`u` 标志，保留 `g` 遍历）做精确子串匹配。
3. 所有结果无论来自哪条检索路径，都经过相同的 `i`/`u` 精确匹配与摘要生成。FTS 只负责缩小候选集，**不把 FTS 的候选排序或分词直接当作用户结果**。
4. 不承诺拼音、模糊、同义词、分词语义、正则、布尔表达式、通配符或词干还原；中文字面按原样匹配，拉丁字母大小写不敏感。查询的 `trim` 与 2–100 码点校验在主进程再做一次。

**不采用：** `unicode61`/默认 tokenizer（中文整段成词，无法满足 2 字词与长短语子串）、仅 `LIKE`（无法利用索引，且 Unicode 大小写语义不一致）、外部搜索引擎或 jieba 常驻服务（依赖、进程、离线与成本约束）。

**性能验证：** 实现后需在约 100 万字 / 500 章（单章最长 50,000 字）合成基准上验证查询首屏 ≤1 秒。FTS5 候选路径与 2 字/标点回退路径都要测；若回退的 Node 扫描或主进程阻塞不达标，按 §八风险表处理，不静默放宽 PRD 指标。

---

## 三、数据模型与迁移

### 3.1 既有表增量（Drizzle schema + 生成迁移）

| 表 | 新增列 | 类型/约束 | 默认/说明 |
|---|---|---|---|
| `works` | `outline` | `TEXT NOT NULL` | 默认 `''`；整部作品大纲 |
| `chapters` | `outline` | `TEXT NOT NULL` | 默认 `''`；该章章节大纲 |
| `chapters` | `status` | `TEXT NOT NULL`；CHECK 只能为 `draft` / `needs_revision` / `completed` / `published` | 默认 `draft`；对应 UI 草稿 / 待修 / 已完成 / 已发布 |

- 不新增索引在 `chapters.status` 上：卡片按状态筛选发生在已加载的当前作品树上；查询/同步仍按主键和作品/卷关系走索引。大纲是自由文本，不加字数或 CHECK 长度约束；编码校验由 Zod 保证。
- `ChapterMeta` 增加 `status: ChapterStatus` 与 `outline: string`；`WorkTree` 增加 `workOutline: string`。所有返回 `WorkTree`/`ChapterContent` 的现有 IPC 自然带上这些字段；`WorkSummary`（作品列表）不加载 outline，避免列表变重。`ChapterContent` 继续继承 `ChapterMeta`。
- `work_outline`/`chapter_outline` 属于内容派生状态：保存时更新所属行的 `outline` 与 `updated_at`；章节大纲保存也刷新 `works.updated_at`。章节状态切换只改 `status`，不改字数、今日新增、排序、快照或 `word_count`。
- 旧行升级默认 `outline=''`、`status='draft'`；不改任何已有字数、快照、回收站、设置或每日统计。

**状态映射：** `draft`=草稿，`needs_revision`=待修，`completed`=已完成，`published`=已发布。`published` 只是本地标签，不产生任何网络/发布动作。

### 3.2 新增业务表：`plot_threads` 与 `plot_thread_chapters`

**`plot_threads`**

| 列 | 类型/约束 | 说明 |
|---|---|---|
| `id` | `TEXT PRIMARY KEY NOT NULL` | UUID |
| `work_id` | `TEXT NOT NULL REFERENCES works(id) ON DELETE CASCADE` | 所属作品 |
| `name` | `TEXT NOT NULL`；CHECK `length(trim(name)) > 0` | 应用层去首尾空白并限制 1–100 个码点；允许重名 |
| `type` | `TEXT NOT NULL`；CHECK `IN ('plot_thread','foreshadowing')` | 情节线 / 伏笔；创建后服务层不接受修改 |
| `status` | `TEXT NOT NULL` | 值与 `type` 的组合由 CHECK 约束：情节线 `not_started` / `in_progress` / `resolved`；伏笔 `not_planted` / `planted` / `paid_off` |
| `notes` | `TEXT NOT NULL DEFAULT ''` | 可选多行备注 |
| `created_at` | `INTEGER NOT NULL` | UTC ms |
| `updated_at` | `INTEGER NOT NULL` | 修改名称/状态/备注/关联时刷新；列表按它倒序 |

索引：`idx_plot_threads_work_updated (work_id, updated_at)`、`idx_plot_threads_work_type_status (work_id, type, status)`。

**`plot_thread_chapters`**

| 列 | 类型/约束 | 说明 |
|---|---|---|
| `thread_id` | `TEXT NOT NULL REFERENCES plot_threads(id) ON DELETE CASCADE` | 条目 |
| `chapter_id` | `TEXT NOT NULL REFERENCES chapters(id) ON DELETE CASCADE` | 关联章节 |
| （联合） | `PRIMARY KEY (thread_id, chapter_id)` | 同一章对同一条目只关联一次 |

索引：`idx_plot_thread_chapters_chapter (chapter_id)`（章节反查、按章统计关联数）。不设置 `work_id` 冗余列；服务层在创建/更新关联时校验 `thread.work_id === chapter.volume.work_id`，并只接受祖父与自身都有效的章节。

**软删除/恢复语义：**

- 作品、卷、章节软删除时，不物理删除 `plot_threads` 或关联行。查询列表/反查/关联计数都要 join 有效作品、有效卷、有效章节；章节进入回收站后其关联从有效视图隐藏，恢复后重新出现（无需重建关联）。
- 永久删除章节由外键 `ON DELETE CASCADE` 清除该章的全部关联；条目本身保留。永久删除作品由 `works` 的级联路径删除该作品的全部 `plot_threads` 与关联。清空回收站沿用同一物理删除路径。
- 删除单个条目由服务层事务删除 `plot_threads` 行，关联随外键级联；不删除章节或正文。

### 3.3 搜索派生结构

**FTS5 虚拟表 `search_fts`（通过自定义迁移创建，不进入 Drizzle schema 的普通表定义）：**

```sql
CREATE VIRTUAL TABLE `search_fts` USING fts5(
  doc_type UNINDEXED,
  work_id UNINDEXED,
  volume_id UNINDEXED,
  chapter_id UNINDEXED,
  title,
  body,
  chapter_outline,
  work_outline,
  tokenize = 'trigram'
);
```

- `doc_type` 取 `chapter` 或 `work_outline`。每个有效章节一行（`title`、由正文派生的纯文本 `body`、`chapter_outline`；`work_outline=''`）；每部有效作品一行（仅 `work_outline`，其余字段为空串/空值）。卷名、作品名、作品元信息、情节线/伏笔备注不进索引；它们不作为本版命中字段。
- `body` 由已保存的 ProseMirror JSON 通过现有 `extractParagraphs`/`docToText` 规则生成（段落之间以 `\n` 连接）。标题/大纲直接使用保存文本。`search_fts` 是重复文本的派生副本，可随时清空重建。
- 固定四个索引列只通过 `MATCH` 检索；`doc_type`/ID 只作过滤和删除定位。`volume_id` 为空的作品大纲行不会出现在指定卷的筛选中——卷筛选生效时结果只来自该卷的有效章；不指定卷时作品大纲也参与。
- `search_fts` 由 SQLite FTS5 自带 shadow tables 维护；不额外创建触发器。

**`search_index_meta`（普通 Drizzle 表）：**

| 列 | 类型/约束 | 说明 |
|---|---|---|
| `id` | `INTEGER PRIMARY KEY`；CHECK `id = 1` | 单行 |
| `version` | `INTEGER NOT NULL` | 索引格式版本；常量 `SEARCH_INDEX_VERSION = 1` |
| `rebuilt_at` | `INTEGER NOT NULL` | 最近成功重建时间（UTC ms） |

行缺失或版本不一致表示索引未完成/需要重建。重建前删除该行；完整重建成功后才 upsert `version`。

**`search_index_queue`（普通 Drizzle 表）：**

| 列 | 类型/约束 | 说明 |
|---|---|---|
| `entity_type` | `TEXT NOT NULL`；CHECK `IN ('chapter','work_outline')` | 待同步的派生文档类型 |
| `entity_id` | `TEXT NOT NULL` | 章节 id 或作品 id |
| （联合） | `PRIMARY KEY (entity_type, entity_id)` | 同一文档多次变更合并为一行 |

队列不设外键：章节/作品被永久删除后，仍需要凭 `entity_id` 删除 FTS 中的旧行。队列与稿件写入在同一 SQLite 事务中入队；FTS 更新由主进程索引服务异步/按查询前同步消费（§4.1）。

### 3.4 迁移

- 修改 `src/main/db/schema.ts` 后运行 `pnpm db:generate`，生成普通表/列/约束的 `drizzle/0002_*.sql` 与 meta 快照。
- FTS5 虚拟表不能用 Drizzle 表 DSL 表达，使用 `pnpm db:generate --custom --name=search_fts` 生成随后一份前向迁移（空迁移骨架），只写入上面的 `CREATE VIRTUAL TABLE ... USING fts5(...)`；不改写/删除已有表。两份迁移一起进 `_journal.json`，按序应用。
- 迁移不重写既有业务数据：旧单章数据保留，只新增默认 `outline=''`/`status='draft'`；新表为空；FTS/meta 尚未就绪，启动后由索引服务建立。作品大纲/章节大纲列可使用 SQLite `ALTER TABLE ... ADD COLUMN ... DEFAULT '' NOT NULL`。
- 复用 v0.2 的完整性检查、`pre_migration` 备份和 Drizzle migrator。v0.2 数据库待应用迁移时，仍先完成迁移前备份且校验成功才迁移；迁移失败保留原库和备份。v0.3 迁移完成后 schemaVersion 会增加 2 条记录。
- 备份是 SQLite 文件级备份，因此 `search_fts`、队列与 meta 一并包含；从 v0.2 备份恢复后没有新表，正常启动迁移并重建索引。恢复后必须重建主进程 `SearchIndexService`（见 §4.1），不能继续用旧连接/旧索引状态。

### 3.5 关系与生命周期口径

- 新增字段沿用 v0.2 active 语义：`getWorkTree`/`getChapterContent` 只返回有效树；回收站查询与恢复不需要特殊迁移。作品/卷/章节软删除时，大纲、状态、关联保留在行里；永久删除由 SQLite 外键级联清掉。章节大纲/状态不在快照表内：`restoreSnapshot` 只改 title/content/word_count/updated_at，必须保持 outline/status 及情节线关联不变。
- 大纲、状态、情节线/伏笔不触发 `addDailyWordsDelta`、不改变 word_count、不创建快照；字数口径仍只有 `src/core/word-count.ts`。大纲保存只改变所属行文本与 `updated_at`；状态切换只改变 `status`。
- 情节线条目只在当前作品内查询；`listPlotThreads`/`get`/`listForChapter` 均须验证作品/章节有效。软删除父级的隐藏规则在查询层集中实现，并以集成测试覆盖嵌套回收。
- v0.2 的 TXT/Markdown/DOCX/EPUB 生成器、导出范围与元信息不改；不输出大纲/状态/情节线。

---

## 四、核心服务与算法

### 4.1 搜索索引服务与队列

新增 `src/main/services/searchIndex.ts`（具体文件名可按实现调整；逻辑集中在此），由主进程持有每个当前数据库 handle 的 `SearchIndexService`。状态在内存中：`phase: 'building' | 'ready' | 'failed'`、`processed`、`total`、`error`。持久化只存 meta/queue。

**写入端（同事务入队）：**

- 提供 `markChapterSearchDirty(tx, chapterIds)` 与 `markWorkSearchDirty(tx, workId)`；内部用 `INSERT ... ON CONFLICT DO NOTHING` 写 `search_index_queue`。不进行 FTS 写入，不让 FTS 异常回滚正文保存。
- `markChapterSearchDirty` 入队 `('chapter', id)`；`markWorkSearchDirty` 入队 `('work_outline', workId)` 并对该作品下全部章节（含已软删除的子项——由消费时判断 active）入队 `('chapter', id)`。

必须在以下写入成功后、同一事务内调用（由服务与集成测试清单核对，不能遗漏）：

| 写入路径 | 入队范围 |
|---|---|
| `works.createWork` | 该作品大纲 + 默认章节 |
| `works.deleteWork`（软删除） | 该作品大纲 + 全部章节 |
| `volumes.deleteVolume` | 该卷全部章节 |
| `chapters.createChapter` / `renameChapter` / `saveDraft` / `deleteChapter` | 该章节 |
| `snapshots.restore` | 被恢复的章节 |
| `trash.restore`（章/卷/作品） | 该章；该卷全部章节；该作品大纲+全部章节 |
| `outlines.saveWork` / `outlines.saveChapter` | 对应作品大纲 / 章节 |
| `imports.commit` | 所有成功导入的章节 |
| `workPackages.commit` | 新作品大纲 + 新作品全部章节 |
| `chapters.setStatus`、卷/章重排、卷改名、作品元信息 | **不**入队（不是搜索文本） |

- 作品名、卷名不索引，搜索结果元信息在查询时从当前有效表读取（因此改名/列表顺序变化无需重建文档）。
- `searchIndex.queue` 的消费入口是幂等的：对 `chapter` 查询 `getChapterRow`/`getChapterWorkId`；有效则解析内容（失败时 body 置空并保留标题/大纲可搜索）并替换 FTS 行，否则删除该章 FTS 行。对 `work_outline` 同理：有效则替换，无效则删除。替换在单个事务内 `DELETE` 按 `doc_type + id` 定位后 `INSERT`；成功后才删除对应队列行。处理队列不修改稿件数据。
- 在 `search:query`/`search:rebuild` 前，服务会先 **drain 队列**（同步 await），以保证下一次查询看到的是最新有效内容。写入后也可由 `setImmediate` 做一次非阻塞的尽力 drain 保持索引温热，但正确性不依赖该时机。

**启动与完整重建：**

- 打开数据库并完成迁移后，`SearchIndexService.start()` 检查 `search_index_meta.version === SEARCH_INDEX_VERSION`。缺失/不一致时进入 `building`，在窗口启动后异步重建；一致时 `ready` 并 drain 遗留队列。不得在启动时同步重建整个大库。
- 完整重建在一个事务中清空 `search_fts` 并删除 meta 行，记录当前有效作品/章节的文档列表（总数 = 有效作品数 + 有效章节数）作为进度；随后以 `setImmediate` 分片（默认 20 个文档/片，测试可注入更小批量），每片一个事务复用文档同步逻辑，更新 `processed`。完成所有片后 drain 期间累积的队列，再 upsert meta 的 version/rebuilt_at，切回 `ready`。
- 重建期间正文继续自动保存：保存只入队普通表；`search:query` 立即返回 `building` 与 `processed/total`，不读半成品。重建中发生的变更保留在队列里，重建结束后 drain，不会被清空。
- 任何 FTS 写/读失败把状态置为 `failed`、保留未消费队列和原迁移数据；已完成的稿件保存不受影响。`search:rebuild` 会清空派生 FTS 与 meta 后重跑完整重建，成功后恢复 `ready`。应用退出时 clear timers；不要求重建在退出前完成（meta 未写入，下次继续）。
- 备份恢复/重新打开数据库时，旧服务必须停止并丢弃内存状态，对新 handle 创建新服务并重新检查 meta；应用正常退出前停止定时器。

### 4.2 搜索查询

新增 `src/core/search.ts`（纯函数）与主进程查询函数，流程：

1. 校验：`query` 先 `.trim()`，码点数 2–100；`workId`、`volumeId` 可选，`volumeId` 必须同时有 `workId`；`offset ≥ 0`，`limit` 默认 50、上限 50。空/超限/非法 UUID 返回 `VALIDATION_FAILED`（带字段错误）。主进程再次验证，不信任渲染层输入。
2. 索引未 `ready` 时直接返回 `{phase:'building',processed,total}`；`failed` 时抛 `SearchError`（IPC 错误码 `SEARCH_FAILED`）；ready 则先 drain 队列。
3. **候选：**
   - `ftsEligible = 码点数 ≥ 3 && /^[\p{L}\p{N}]+$/u.test(query)`：用 FTS5 `MATCH ?`，参数是经过 FTS5 双引号转义后的短语（查询中只可能是字母数字，仍统一作为 phrase 参数绑定）。
   - 否则：从 `search_fts` 读取在作用域内的全部文档（不执行 MATCH）；不需要把结果写出到磁盘。
   - 两者都加 SQL 过滤：若请求有 `workId` 则 `work_id = ?`；若有 `volumeId` 则 `volume_id = ?`。先验证筛选作品/卷当前有效，卷属于该作品；作品或卷已在回收站则返回 `NOT_FOUND`/`VALIDATION_FAILED` 的可读错误。卷筛选会自然排除空 `volume_id` 的作品大纲行。
4. **精确匹配：** 对每个候选文档的四个文本列用 `new RegExp(escapeRegExp(query), 'giu')` 查找所有非重叠命中（索引以 UTF-16 码元计）。FTS 候选仅缩小集合，最终以 JS 精确匹配为准。不匹配的候选丢弃。
5. **排序与分页：** 取当前有效作品按 `works.updated_at DESC, works.created_at DESC, id` 的顺序；同一作品内先作品大纲命中，再卷/章顺序（`sort_order, id`）；同一章字段顺序 `title → body → chapter_outline`，每字段按起始偏移升序。统计全部命中的 `total`，只构造 `offset..offset+limit` 页的 `SearchHit`；`hasMore = offset + hits.length < total`。为满足性能，计数循环不创建所有命中对象。
6. **摘要与定位：** 每条命中返回 `fieldOffset`（原字段文本/`docToText` 的 UTF-16 偏移）、`matchLength`、`snippet: {before, match, after}`。摘要前后各取约 24 个码元并对代理对边界回退，换行在摘要中压成空格；`match` 保留原文大小写/字符。命中的正文字段来自 `docToText`（段落间 `\n`），返回的 offset 可由新纯函数映射到 ProseMirror 选区；标题/章节大纲/作品大纲直接使用文本偏移作为输入框/文本域选区。

**结果类型（shared）：**

```ts
type SearchField = 'chapter_title' | 'chapter_body' | 'chapter_outline' | 'work_outline'
interface SearchHit {
  id: string
  workId: string
  workTitle: string
  volumeId: string | null
  volumeTitle: string | null
  chapterId: string | null
  chapterTitle: string | null
  field: SearchField
  fieldOffset: number
  matchLength: number
  snippet: { before: string; match: string; after: string }
}
type SearchQueryResult =
  | { phase: 'ready'; total: number; hasMore: boolean; hits: SearchHit[] }
  | { phase: 'building'; processed: number; total: number }
```

- 搜索结果展示的标题/所属信息由查询时有效表读取，不存冗余标题快照；即使等待队列 flush，也能保持当前名称。作品大纲命中的 `volumeId`/`chapterId`/`chapterTitle` 为 null。
- 渲染层为每次查询递增 `requestId`，忽略乱序返回；`building` 时每约 300–400ms 重发同一请求并在 `ready` 后展示。关闭对话框/更换查询后取消轮询。

### 4.3 大纲、章节状态的保存语义

**主进程服务**（`outlines.ts` 或并入相应服务；统一命名）：

- `saveWorkOutline(db, workId, text, nowMs)`：事务内校验作品有效 → 更新 `works.outline`/`updated_at` → `markWorkSearchDirty(tx, workId)` → 返回 `WorkTree`。
- `saveChapterOutline(db, chapterId, text, nowMs)`：事务内校验章节有效 → 更新 `chapters.outline`/`updated_at`，并更新 `works.updated_at` → `markChapterSearchDirty(tx, chapterId)` → 返回 `WorkTree`。
- `setChapterStatus(db, chapterId, status, nowMs)`：校验合法状态 → 只更新 `chapters.status`（不改 `outline`、字数、`updated_at`、快照、daily）；返回 `WorkTree`。大纲为空/状态相同可成功保存为无操作，响应仍带最新树。
- 任何保存都先经过 IPC Zod 校验；失败时不得部分更新。大纲文本不 trim（保留作者换行与首尾空白）；名称（情节线）才 trim/校验。
- 读取不单独加接口：`getWorkTree` 输出 `workOutline`，`getChapterContent`/`getWorkTree` 输出 `outline`/`status`。`getChapterRow` 仍返回有效行，现有 `toChapterMeta` 补充 `status`/`outline`。列表摘要不选择 outline 列。
- `restoreSnapshot`、`trash.restore`、`permanentlyDeleteTrashItem`、`emptyTrash` 调整后必须保持上述新增字段；快照恢复不得用快照覆盖 outline/status。新增集成测试专门断言。

**渲染层自动保存：**

- 新 `OutlineSaveController`（或通用化的文本草稿控制器，复用 `SAVE_DEBOUNCE_MS=800` / `SAVE_MAX_WAIT_MS=5000` 与现有 `SaveController` 的 single-flight / flush 语义）分别管理工作大纲与章节大纲的本地草稿。
- 输入法 composition 期间不调度；`compositionend` 后重新计时。保存成功只把「发送时的文本」设为已保存基线；若发送后用户继续输入，保留较新的本地文本并继续保存，绝不能被晚到响应覆盖。保存失败保留当前文本、记录错误并允许重试；视图切换、章节选择、打开搜索、返回列表、关闭窗口前都 await flush。
- 当前 `registerActiveDraftFlush` 扩展为 `WorkspacePage` 当前视图的 flush 分发：写作视图 flush 正文控制器；大纲视图 flush 两份大纲控制器；情节线编辑表单为显式保存，离开前用确认（design §十一）处理。关闭窗口时的阻断对话框文案/流程复用 v0.1 并纳入大纲；不能漏掉任一未保存来源。
- 顶栏保存状态胶囊仍只由正文 `SaveController` 驱动；两栏大纲各有自己的保存状态行。章节状态接口失败时回滚本地状态显示并用顶部错误条提示。

### 4.4 情节线与伏笔服务

- `listPlotThreads(db, {workId, type?, status?, chapterId?})`：先验证作品有效；查询 `plot_threads` 并用有效章节 join 计算 `chapterCount`；`chapterId` 提供反查过滤。返回 `PlotThreadSummary[]` 按 `updated_at DESC, id DESC`。类型/状态筛选是服务端过滤。
- `getPlotThread(db, threadId)`：验证所属作品/条目有效，返回含 `notes` 与按当前作品卷章顺序排列的有效 `chapterIds` 的 detail。
- `createPlotThread(db, input, nowMs)`：校验作品有效、名称、type/status 配对、notes、chapterIds 全部属于同一有效作品。事务插入 thread 和去重后的关联行；返回 detail。
- `updatePlotThread(db, input)`：不允许修改 type；校验新状态属于现有 type；校验 chapterIds；事务更新字段、更新时间并 **replace** 关联集合（先删该 thread 的旧关联，再插入去重后的有效章节；不能影响其它 thread）。名称/状态与关联全部一起提交或回滚。
- `deletePlotThread`：仅删除条目（外键级联关联）；成功返回 null。
- 关联写入/读取都过滤活跃章节；章节恢复后因关联行仍在而重新出现在 detail/反查。永久删除章节的外键级联自动清理。`listForChapter` 验证章节有效，按 thread 排序返回 summary。
- 类型/状态枚举与 UI 映射集中于 shared/core 一个来源，服务不接收自由字符串。名称长度按码点 1–100；备注可空字符串，允许换行。章节 `chapterIds` 去重后保存。
- 所有 plot thread 操作都不入搜索队列、不改字数/今日新增/顺序；写事务失败只回滚该操作。

### 4.5 作品包升级（v2）与 v0.2 兼容

按 PRD §九 中「若包含新数据需兼容 v0.2 包」的授权，本方案 **升级作品包以携带 v0.3 新数据**：

- `WORK_PACKAGE_VERSION` 升为 **2**；v0.3 导出新包写 manifest.version=2。解析器接受 v1（原严格 payload，原样映射默认值）和 v2；其他版本拒绝并保留友好错误，原有 20 MiB 压缩 / 100 MiB 解压 / 500 卷 / 5000 章限制不变。
- v2 在保持 `title/genre/synopsis/targetWords/volumes` 的基础上增加：
  - `workOutline: string`；
  - 每章 `{ key, title, content, status, outline }`；`key` 是包内唯一章节标识（导出用原 chapter id，导入不复用原 UUID）；
  - `plotThreads: [{ name, type, status, notes, chapterKeys: string[] }]`，其中每个 `chapterKey` 必须存在于同一包的有效章节 key 集合，重复 key 拒绝，关联去重。笔记/状态与条目类型配对须通过同一校验器。
- 导入 v2 在一个事务中创建新作品、卷、章（新 UUID），建立 key→newChapterId 映射，再插入大纲/状态、情节线及关联；映射/校验失败则整个导入回滚，不产生半截作品，不写每日统计（沿用 v0.2 作品包迁移口径）。导入 v1 仍创建 `draft`/空大纲/无条目。
- 导出只取有效作品内容（不含回收站/快照/备份/设置/统计）；作品包预览仍显示书名、卷/章/字数，不新增可见步骤。v0.2 的作品包测试向量继续通过（v0.3 解析 v1）。解析与 round-trip 必须有单元/集成测试。

### 4.6 渲染层改动概览

- `App.tsx` 持有全局 `SearchDialog` 与搜索结果导航目标；LibraryPage 顶栏搜索入口、WorkspacePage 视图栏/`Ctrl+F` 都打开同一对话框。搜索结果目标含 `hit.field`、offset/length 与作品/章节 id，交由 WorkspacePage 加载目标后切换正确视图并定位。跨作品时沿用现有作品切换，先完成当前正文/大纲保存/离开确认。
- 新增 `WorkspaceViewBar`、`SearchDialog`、`OutlineView`、`ChapterCardsView`、`PlotThreadsView`、`ChapterCluesPopover`（名称可按实现调整）。`WorkspacePage` 增 `view: 'write'|'cards'|'outline'|'threads'`、当前筛选、选中条目/表单草稿与搜索目标处理。视图栏仅非专注模式可见；卡片/大纲/线索视图隐藏目录侧栏、保留状态栏；写作视图保留原 300px 侧栏和编辑区。
- `ChapterEditor` 接收 `status` 与 `onOpenOutline`/`onShowClues` 回调，工具条增加状态下拉、「本章大纲」、「线索 N」；B/I、历史、专注模式不变。`ChapterCardsView` 使用现有 `@dnd-kit` 只能在同卷内拖拽并再次调用 v0.1 `reorderChapters` 语义；筛选中禁用拖动柄。
- 搜索跳转的正文高亮使用 ProseMirror Decoration/一个临时 Tiptap 扩展（不写入文档、不进入撤销栈）；关闭/用户编辑时清除。标题与大纲用输入框/文本域选区定位。新增 `src/core/document.ts` 的文本偏移→ProseMirror 选区 helper，单测覆盖段落/文本节点/粗斜体边界。
- `useAppStore` 不新增持久化业务数据；仅通过 preload 访问新 API。对话框浮层沿用组件模式（Radix Dialog/Popover/DropdownMenu）与 v0.1 焦点生态；不改 CSP、无新网络字体/资源。

---

## 五、IPC 与共享类型契约

所有 invoke 返回 `Result<T>`，请求/响应 schema 放 `src/shared/schemas.ts`、类型放 `types.ts`、channel 名放 `ipc.ts`；preload 只暴露业务方法。主进程使用 `parseRequest` 校验，不把任意 SQL/路径交给渲染层。新增 `ErrorCode: 'SEARCH_FAILED'`（索引不可用/重建失败；其它新通道复用既有 `VALIDATION_FAILED`、`NOT_FOUND`、`PERSISTENCE_FAILED`、`CONFLICT`）。

| Channel | 请求 → 响应 | 说明 |
|---|---|---|
| `chapters:setStatus` | `{chapterId,status}` → `WorkTree` | 只改状态；状态枚举必须合法 |
| `outlines:saveWork` | `{workId,text}` → `WorkTree` | 保存作品大纲；返回含新 outline/updatedAt 的树 |
| `outlines:saveChapter` | `{chapterId,text}` → `WorkTree` | 保存章节大纲；返回新树；不改状态/字数 |
| `plotThreads:list` | `{workId,type?,status?,chapterId?}` → `PlotThreadSummary[]` | 服务端筛选；chapterId 为章节反查 |
| `plotThreads:get` | `{threadId}` → `PlotThreadDetail` | 含 notes、有效 chapterIds（按卷章顺序） |
| `plotThreads:listForChapter` | `{chapterId}` → `PlotThreadSummary[]` | 等价于 list + chapterId，但接口语义更清晰 |
| `plotThreads:create` | `{workId,name,type,status,notes,chapterIds}` → `PlotThreadDetail` | 同事务创建条目与关联 |
| `plotThreads:update` | `{threadId,name,status,notes,chapterIds}` → `PlotThreadDetail` | 不含 type；校验 status 对应当前 type；事务替换关联 |
| `plotThreads:delete` | `{threadId}` → `null` | 删除条目及关联；不删章节 |
| `search:query` | `{query,workId?,volumeId?,offset?,limit?}` → `SearchQueryResult` | `ready` 含分页 hits/total/hasMore；`building` 含进度；失败抛 `SEARCH_FAILED` |
| `search:rebuild` | `{}` → `{started:boolean}` | 请求重建；已处于 building 时返回 false；随后用 query 观察状态 |

**共享类型/枚举：**

```ts
type ChapterStatus = 'draft' | 'needs_revision' | 'completed' | 'published'
type PlotThreadType = 'plot_thread' | 'foreshadowing'
type PlotThreadStatus =
  | 'not_started' | 'in_progress' | 'resolved'        // plot_thread
  | 'not_planted' | 'planted' | 'paid_off'             // foreshadowing
interface PlotThreadSummary { id; workId; name; type; status; chapterCount; createdAt; updatedAt }
interface PlotThreadDetail extends PlotThreadSummary { notes: string; chapterIds: string[] }
```

- `WorkTree` 新增 `workOutline:string`；`ChapterMeta` 新增 `status` 与 `outline`；`ChapterContent` 继承后自然拥有。`SaveDraftResult` 形状不变（不把索引/大纲错误混入保存结果）。相关现有 service 构造返回值须补字段，现有测试更新预期但不改变行为。
- 请求 schema：`chapterStatusUpdateSchema`、`workOutlineSaveSchema`、`chapterOutlineSaveSchema`、`plotThreadListSchema`、`plotThreadGetSchema`、`plotThreadForChapterSchema`、`plotThreadCreateSchema`、`plotThreadUpdateSchema`、`plotThreadDeleteSchema`、`searchQuerySchema`、`searchRebuildSchema`。类型/状态组合用共享 `isStatusForType(type,status)` 校验（main 与 renderer 用同一来源）；字符串长度按码点校验，未知字段 `.strict()` 拒绝。
- **preload API 形状：** `window.stardraft.chapters.setStatus(request)`；`outlines: { saveWork, saveChapter }`；`plotThreads: { list, get, listForChapter, create, update, delete }`；`search: { query, rebuild }`。其余既有方法保持。
- **main/index.ts：** 在数据库打开/恢复后创建并启动 `SearchIndexService`，退出/关闭或恢复备份换 handle 时 dispose 旧服务；`InvokeDependencies` 增加可注入的搜索服务（或 query/rebuild/kick 函数）供 `dispatchInvoke` 集成测试使用；其它新通道直接用 `deps.db` 调服务。测试中可注入索引批大小/调度器以覆盖 `building` 状态。不暴露重建/搜索状态给未就绪的 DB。
- 作品包IPC 名称/返回类型基本不变（`workPackages:export/pick/commit/cancel`）；`parseWorkPackage` 的内部返回值增加 `version`，服务层据此映射 v1/v2，`WorkPackagePreview` 对 UI 保持现有字段，不新增必须输入的选项。

---

## 六、测试与质量门控

### 6.1 分层与范围

- **单元（Vitest）：** 
  - 查询校验（trim、码点 2–100、可选筛选组合）；FTS eligibility 判定；精确匹配（中文 2 字、长短语、含标点/空格、ASCII 拉丁大小写、正则转义、无重叠遍历）；摘要 `before/match/after` 与偏移；`docToText` 偏移→ProseMirror 选区 helper（段落/粗体/斜体、空段）；状态-类型配对与码点长度；作品包 v1/v2 校验和 round-trip（含 key 映射/错误 key/重复 key）；章节状态/情节线字典。
  - 初稿阶段做一次 SQLite 探测确认的 trigram 行为作为技术依据；正式测试应断言 2 字查询走回退且能命中、3 字以上中文与带标点查询都能命中，避免以后误删回退路径。
- **集成（真实 SQLite 文件 + 服务）：**
  - **迁移：** 只应用 0000+0001 的 v0.2 夹具升级 v0.3；列默认值（outline 空、status draft）、表/CHECK/索引、FTS 表与 meta/queue、迁移前备份可用、重试不重复备份、旧备份可恢复；启动后索引从缺失到 building→ready。
  - **索引一致性：** 对 §4.1 表格逐项触发写入后调用 query，断言新/改文本可搜索、旧标题/旧内容不可再命中、软删除内容不出现、恢复后可命中、永久删除不泄漏；章节改名/大纲保存/快照恢复/导入/作品包导入/批量恢复时都验证。队列在处理后清空；中途失败保留队列并可重建。
  - **搜索查询：** 2 字中文（含常见词）、3 字以上/长短语；带空格/标点/引号/`%`/`_`；拉丁大小写；无结果；1 字/101 码点拒绝；work/volume 过滤（含卷过滤排除作品大纲）；跨作品排序；同章多命中、同字段多命中；total/hasMore/offset 分页无漏无重；作品/卷已回收时错误；目标被删后不返回。
  - **索引状态：** 重建（分批/`setImmediate` 注入）期间 query 返回 building/进度且不读半成品；并行保存成功并最终可搜；FTS 失败（可注入损坏/抛错）不使保存失败、状态 failed、rebuild 恢复；`search:rebuild` 幂等/并发只跑一个。
  - **大纲/状态：** 保存空/多行/换行保留；返回 WorkTree 含最新字段；重复保存同值；无效 id；大纲保存失败回滚且不更新队列；status 合法/非法、类型保持，字数/今日/顺序/快照不变；章节大纲/状态随回收站恢复、永久删除清除；快照恢复不改大纲/状态；工作大纲随作品软删除/恢复。 
  - **情节线/伏笔：** 两类型状态集合全矩阵；名称 1/100/101 码点/空白；创建/编辑/删除；type 不可修改；多章节、跨卷、重复 id 去重/无效跨作品/回收站拒绝；章节进入/退出回收站后关联保留隐藏/恢复；永久删除章节只清关联、条目仍在；作品永久删除级联；反查/筛选/排序；事务失败回滚。
  - **作品包：** v1 旧包仍导入；v2 导出→全新库导入（大纲/状态/情节线/关联一致、不写统计）；错误 key、未知 version、超限、重复 key 拒绝且不产生作品。
  - **IPC：** 所有新 channel 成功/校验失败/错误映射；`search:query` 的 ready/building/SEARCH_FAILED；`search:rebuild`；preload 方法存在且无原始 IPC 泄露。
- **E2E（Playwright Electron，隔离 userData）：** 按 PRD §7.1 和 design 验收映射，至少覆盖：搜索入口（列表/工作台/Ctrl+F）、2 字中文与长短语、筛选、结果高亮、正文/标题/章节大纲/作品大纲定位；大纲两栏编辑→切视图→重启仍在（保存失败注入不丢草稿）；卡片视图摘要/状态切换/筛选/同卷拖拽同步目录与导出口径；情节线/伏笔创建、多章节关联、状态筛选、章节反查、删除确认与回收站关联恢复；v0.2 既有 18 条 E2E 全部继续通过。失败注入以集成测试为主，关键 UI 失败（大纲保存失败阻断、索引 building 状态）走 E2E。
- **测试钩子：** 仅 `STARDRAFT_E2E=1`，新增仅限于索引状态/保存失败最小测试钩子；正常启动与打包不挂载。不得通过 UI/preload 暴露测试注入。

### 6.2 性能与命令

- 生成不提交仓库的基准数据：约 **100 万字 / 500 章**、至少一章接近 **50,000 字**；同时可运行 2 字词、长短语与标点查询。测量 FTS 索引建/重建、2 字回退扫描、查询首屏与分页；PRD 目标：提交查询到首屏 ≤1 秒。记录环境、命令、P50/P95（或明确测量次数）、数据库大小与未覆盖风险到 `docs/v0.3/test-report.md`。
- 自动测试须含一个较小规模的真实 FTS/回退集成测试；大规模基准可以独立 `perf` 脚本/测试运行，不能让常规 `pnpm test` 超时。实现后按需新增 `scripts/perf-seed.mjs` 或测试 helper（不提交 100 万字样本文件）。
- 质量门控：保持 `pnpm typecheck`、`lint`、`test`、`test:coverage`、`test:e2e`、`build`；覆盖率 include 自动覆盖 `src/core/**`、`src/main/services/**`、`src/main/ipc/**` 及 `src/main/db/{client,repositories}`；若新增 DB/索引文件在工作台目录外，更新 `vitest.config.ts`。行覆盖率 ≥80%，目标 ≥95%。新测试至少覆盖 PRD §7.1 全部脚本与 design 验收映射。

---

## 七、实现顺序（评审通过后）

1. **数据模型与迁移：** schema + 生成 0002 + custom search_fts 0003 + v0.2→v0.3 迁移测试 + WorkTree/ChapterMeta 新字段与旧测试适配。先保证旧行为不回退。
2. **搜索索引基础：** `src/core/search.ts`（校验/精确匹配/摘要/位置映射）+ SearchIndexService（queue/drain/分批重建/状态机）+ 主进程生命周期；集成测试覆盖一致性、失败隔离与 2 字回退。
3. **搜索 UI 与 IPC：** `search:query`/`search:rebuild`、preload、全局 SearchDialog、结果定位/临时高亮、列表/工作台入口、`Ctrl+F`、building/failed/空态。
4. **大纲与状态：** schema 已就绪；outlines/status 服务、自动保存控制器与视图栏、大纲两栏视图、卡片/编辑器状态控件和保存失败保护；验证字数/今日不变。
5. **章节卡片视图：** 按卷卡片、摘要、状态筛选/数量、同卷 dnd 排序、失败回滚、卡片打开/大纲入口/线索入口；与目录树和导出顺序联动。
6. **情节线与伏笔：** 服务/校验/回收站生命周期 + 两栏 UI、关联章节选择器、筛选、反查浮层、删除确认。
7. **作品包 v2：** 版本兼容、导出/导入映射与事务、v1 回归。
8. **收尾：** 全量门控、100 万字基准、文档同步、版本号 `0.3.0`、打包与人工验收清单。若某步估算或实现超过版本预算（5–7 人日明显超支），先提交拆分方案由项目所有者决定，不静默扩期或降低验收。

---

## 八、风险、约束与待确认点

| 风险/约束 | 应对 |
|---|---|
| FTS5 trigram 不能命中 2 字词/带标点短语 | 实现双路径：≥3 字纯字母数字走 FTS 候选；2 字/含标点/空格走主进程精确扫描。测试明确断言两种路径都命中，不能只测 FTS |
| 100 万字下回退扫描/高亮超过 1 秒或阻塞 UI | 在主进程只对作用域文档计算；缓存每工作作品文档列表；分页计数不构造全部对象；如果仍不达标，先报告实测并提出索引辅助列/分片等方案，由所有者决定是否调整成本，不悄悄放宽指标 |
| 索引同步遗漏导致搜到旧内容或已删内容 | 队列与写入同事务；§4.1 路径表逐项集成测试；`search:query` 前 drain；启动/恢复后自动重建或 drain；FTS 损坏可 rebuild |
| FTS 失败拖垮自动保存 | 保存事务只写 queue/业务表；FTS 在独立服务/事务；失败仅把索引状态置 failed。队列持久化、重启可重试 |
| 重建阻塞自动保存/输入 | 分批 `setImmediate` 事务，每批小；building 时 query 返回进度；保存继续入队；重建完成 drain 队列。基准验证事件循环延迟 |
| 大纲保存失败/竞态丢输入 | 新自动保存控制器遵循 800ms/5s、single-flight、flush；晚到响应不覆盖新草稿；view/chapter/搜索/关闭前 flush，失败阻断 |
| 章节文本偏移→ProseMirror 选区错位 | `docToText`/文本节点映射用同一纯函数并单元测试；高亮仅 Decoration 不入文档；无法定位时仍打开章节并显示提示，不定位到错误文字 |
| 大纲/状态误影响字数/快照/回收站 | 服务只在 outline/status/updated_at 写入；不调用 daily/stats；`restoreSnapshot`/trash 测试显式断言字段保留；WorkTree 默认值迁移测试 |
| 作品包 v2 破坏 v0.2 包 | v1/v2 分流解析；旧 fixture 回归；key 映射校验/事务；测试不依赖真实用户数据 |
| 情节线关联跨作品或悬空 | 服务层验证同作品/active；外键 CASCADE；软删除仅隐藏；测试跨作品/回收站/永久删除 |
| 迁移新增 FTS 虚拟表不被 drizzle 跟踪 | 0002 生成普通表/列；0003 用 `drizzle-kit generate --custom` 仅写 FTS DDL；迁移测试从 v0.2 夹具验证真实文件；TECH_STACK/DATABASE 同步记录其为派生索引 |
| 性能/范围超出版本预算 | 先把搜索、索引、UI、情节线分别做集成验收；若超 5–7 人日约 50%，按 task-plan 止损，拆分由所有者决定，不擅自增加依赖或跳过安全测试 |

**需要在 tech 评审时确认的取舍（均已反映为可实现规则）：**

- 选 SQLite FTS5 trigram 作为候选索引 + Node 精确回退，不新增依赖/外部进程；搜索索引是派生数据，通过持久队列异步同步，不参与稿件写入事务的成败。
- FTS5 虚拟表通过自定义迁移创建，普通表/列由 Drizzle 生成；迁移完成后后台分批建立索引，首次打开已升级库可能短暂显示 building 状态。
- 大纲、状态分别挂在 `works.outline`、`chapters.outline`、`chapters.status`（不建独立大纲历史表）；`WorkTree` 返回大纲以支持卡片摘要与搜索定位（作品列表 Summary 不带上）；状态切换不提升 updated_at，不改字数/今日。
- 情节线/伏笔为独立表 + 多对多关联；类型不可修改；软删除保留关联、硬删除由级联清理。
- 作品包升级到 v2 携带大纲/状态/情节线及章节 key 关联，解析器继续支持 v0.2 的 v1 包；不改变作品包 UI 步骤。
- 不改变 v0.2 的导出文件内容、快照范围、备份格式；版本号在收尾升 `0.3.0`。

---

## 九、TECH_STACK 与文档同步（评审通过后执行）

- 评审通过后更新 `docs/specs/TECH_STACK.md`：将「中文检索分词方案」TBD 标记为解决（SQLite FTS5 trigram + 主进程精确回退，无新增依赖），TBD 总数 6→5，新增 2026-12-19 决策记录（候选、结论、理由与验证方式）；不修改 v0.1/v0.2 历史技术方案正文。
- 实现后同步 `docs/DATABASE.md`（works.outline、chapters.outline/status、plot_threads/plot_thread_chapters、search_fts/search_index_meta/search_index_queue 为派生索引及队列；备份包含新表、排序/查询规则）、`docs/ARCHITECTURE.md`（搜索索引、队列与可重建边界）、`docs/misc/progress.md`、`docs/misc/task-plan.md`、`docs/INDEX.md`、`docs/specs/TEST_STANDARDS.md`（v0.3 基准与性能样本说明）与 `docs/v0.3/test-report.md`。
- 实现前先按本方案 §六生成 `docs/v0.3/test-cases.md`；实现完成后写 test-report。未完成自动化和人工验收前不创建 v0.3 release conclusions。
- 版本号在收尾、至少打包前改为 `0.3.0`；不修改依赖版本。
- 人工验收项由 PRD/design 给出（真实 Word/WPS、EPUB 阅读器、真实文件对话框、真实重启、旧数据升级、大作品 UI），自动化不能替代。

---

## 评审

**状态：** 已评审通过 — 2026-12-19，Rimon 在对话中回复「v0.3 tech 通过」。

评审范围：§二搜索选型（无新依赖、FTS5 trigram + 精确回退）、§三 schema/FTS 派生表与迁移方式、§4.1 可重放队列和重建边界、§4.2 搜索结果/分页/定位模型、§4.5 作品包 v2、§六测试与 100 万字性能基准。通过后按门控解决 TECH_STACK 检索 TBD、生成前向迁移、先写测试再实现；实现与自动化结果见 [test-report.md](./test-report.md)。

---

## 变更记录

- 2026-12-19：初稿。基于已确认的 v0.3 PRD 与 design、已关闭的 v0.2 实现基线整理；待项目所有者评审。
- 2026-12-19：项目所有者 Rimon 在对话中回复「v0.3 tech 通过」；状态改为已评审通过，进入 Stage 4 实现与自动化验证。
