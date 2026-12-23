# v0.4 技术方案 — 设定

> 星尘手稿（Stardraft）· v0.4 设定实体、人物关系、时间线、章节关联与写作速查技术设计

**版本：** v0.4  
**更新：** 2026-12-19  
**阶段：** Stage 3 — 技术方案  
**状态：** 已确认（2026-12-19，Rimon）

**输入：** [v0.4 PRD](./prd.md) · [v0.4 design](./design.md) · [v0.3 tech](../v0.3/tech.md) · [架构](../../ARCHITECTURE.md) · [技术栈](../../specs/TECH_STACK.md)

> 本方案只实现已确认的 v0.4 PRD 与 design，不扩大可见范围。所有数据库、文件和 OS 操作仍只在 Electron 主进程；渲染进程继续只通过 preload 白名单 IPC 访问。v0.1–v0.3 的自动保存、快照、回收站、备份、导入导出、全文搜索、大纲、卡片、状态与情节线行为必须保留。**v0.4 不新增运行依赖，不改全文搜索索引范围。**

---

## 一、目标与不可变约束

1. **结构化但不复杂。** 五类设定实体共用名称、别名、标签、摘要、详细描述；人物关系仅双人无向记录；每作品一条手动排序时间线；正文导出与 v0.3 搜索不发生变化。
2. **双向可查。** 设定实体/时间线事件关联同作品有效章节；实体详情可看出场章节，章节侧能反查本章实体与时间线事件；回收站中的章节只隐藏关联，恢复后重现，永久删除清除关联但保留实体/事件。
3. **显式保存、失败不丢。** 实体/关系/事件表单只有在成功保存后才更新列表、关系端与速查；保存失败保留全部输入和 dirty 状态。切换条目/分区/视图、搜索、返回或关闭前按 design §九提示；不能绕过 v0.1–v0.3 的正文/大纲保存失败保护。
4. **删除不产生悬空。** 实体、关系、时间线事件按 PRD 不进回收站；删除前确认，确认后直接删除，外键级联清理别名/标签/关系/章节关联；章节/作品继续沿用 v0.2 回收站及永久删除级联。
5. **数据安全优先。** v0.3 数据目录升级前仍执行完整性检查与迁移前备份；新数据进本地备份；v0.3 备份可恢复并升级；不出现「实体删了关系还在」「章节永久删了关联还指向旧章」等状态。
6. **性能有界、无网络。** 典型规模约 500 个实体、合计约 1,000 条人物关系与时间线事件、2,000 条章节关联；列表/速查/保存目标 ≤500ms（按 tech 测量方法验证）。不新增常驻进程、账号、遥测、外部服务或网络请求。
7. **门控。** 本文件获批前不写 v0.4 业务代码、不生成 v0.4 迁移、不新增依赖；获批后先产出 test-cases，再按 TDD 实现。

---

## 二、依赖与平台决策（随本方案确认）

- **不新增 npm 依赖。** 继续使用 `better-sqlite3@13.2.0`、Drizzle、React/Radix 已有组件、TipTap、lucide-react 等；不引入图表/图谱/日期解析/拖拽新库。人物和章节选择器沿用 v0.3 的侧栏内联浮层模式（现有 Radix/DOM 组件 + CSS），不新引 popover 包。
- 不新增 FTS/TBD：v0.4 数据不进入 `search_fts`，也不进入 `search_index_queue`；不改变 `SearchIndexService` 或搜索 IPC。`TECH_STACK` TBD 保持 5 项。
- 版本号在实现收尾改为 `0.4.0`。不升级 Electron、React、TipTap、SQLite、TypeScript 等。
- 只使用 SQLite 本地数据库；新数据不写入单独文件或 `settings` 键值表。`settings` 仅指应用设置；本版的设定库在代码/IPC 中命名 **`settingLibrary`**，避免与现有 `settings:*` 混淆。

---

## 三、数据模型与迁移

新增 Drizzle 普通表，沿用现有 `id TEXT` UUID、整数 UTC 毫秒时间、TEXT 时间字段和 SQLite CHECK 风格。所有属于作品的表均 `work_id` FK → `works(id)` ON DELETE CASCADE。

### 3.1 设定实体：`setting_entities`、`setting_entity_aliases`、`setting_entity_tags`

**`setting_entities`**

| 列 | 类型/约束 | 说明 |
|---|---|---|
| `id` | TEXT PK NOT NULL | `crypto.randomUUID()` |
| `work_id` | TEXT NOT NULL；FK → works(id) ON DELETE CASCADE | 设定只属于当前作品 |
| `type` | TEXT NOT NULL；CHECK IN (`character`,`location`,`faction`,`item`,`world_rule`) | 人物/地点/势力/物品/规则；UI 映射见 §五 |
| `name` | TEXT NOT NULL；CHECK `length(trim(name)) BETWEEN 1 AND 100` | 应用层去首尾空白后按码点 1–100 校验；允许同作品重名 |
| `summary` | TEXT NOT NULL DEFAULT `''`；CHECK `length(summary) <= 500` | 摘要；不计字数 |
| `details` | TEXT NOT NULL DEFAULT `''` | 详细描述；保留换行；不设应用级上限 |
| `created_at` | INTEGER NOT NULL | UTC ms |
| `updated_at` | INTEGER NOT NULL | 新建/更新时刷新；实体列表默认按它降序 |

索引：`idx_setting_entities_work_updated (work_id, updated_at)`。类型没有独立筛选索引：列表加载当前作品摘要后在渲染层过滤（典型 ≤500）；见 §4.5。

**`setting_entity_aliases`**

| 列 | 类型/约束 | 说明 |
|---|---|---|
| `entity_id` | TEXT NOT NULL；FK → setting_entities(id) ON DELETE CASCADE | 所属实体 |
| `alias` | TEXT NOT NULL；CHECK `length(trim(alias)) BETWEEN 1 AND 100` | 去首尾空白；同一实体重复别名去重后不入库 |
| `sort_order` | INTEGER NOT NULL；CHECK `>= 0` | 保存用户输入顺序，用于详情/筛选展示 |

主键 `(entity_id, alias)`；索引 `(entity_id, sort_order)` 可通过主键或额外索引支持。应用层最多 20 个别名，超限为字段校验错误；重复项先合并再计数。

**`setting_entity_tags`**

| 列 | 类型/约束 | 说明 |
|---|---|---|
| `entity_id` | TEXT NOT NULL；FK → setting_entities(id) ON DELETE CASCADE | 所属实体 |
| `tag` | TEXT NOT NULL；CHECK `length(trim(tag)) BETWEEN 1 AND 20` | 去首尾空白；同一实体重复标签合并 |
| `sort_order` | INTEGER NOT NULL；CHECK `>= 0` | 展示顺序 |

主键 `(entity_id, tag)`；应用层最多 20 个标签，重复项先合并再计数。同名标签可跨实体共享；没有独立标签表/重命名管理。更新实体时在**同一事务**替换其全部别名、标签和章节关联；失败完整回滚，不能留下旧/混合集合。

### 3.2 人物关系：`character_relationships`

| 列 | 类型/约束 | 说明 |
|---|---|---|
| `id` | TEXT PK NOT NULL | UUID |
| `work_id` | TEXT NOT NULL；FK → works(id) ON DELETE CASCADE | 所属作品 |
| `character_low_id` | TEXT NOT NULL；FK → setting_entities(id) ON DELETE CASCADE | 无向关系中 UUID 字符串较小的一端 |
| `character_high_id` | TEXT NOT NULL；FK → setting_entities(id) ON DELETE CASCADE | 无向关系中较大的一端 |
| `name` | TEXT NOT NULL；CHECK `length(trim(name)) BETWEEN 1 AND 100` | 关系名称 |
| `description` | TEXT NOT NULL DEFAULT `''` | 可选说明，保留换行 |
| `created_at`、`updated_at` | INTEGER NOT NULL | UTC 毫秒；列表按 `updated_at DESC, id DESC` |

约束/索引：

- CHECK `character_low_id <> character_high_id`。
- UNIQUE `(work_id, character_low_id, character_high_id, name)`，名称按保存时 trim 后的原文比较；`character_low_id`/`character_high_id` 在事务中按字符串排序规范化，因此「A—B」与「B—A」被视为同一对。
- 索引 `(work_id, updated_at)`、`(character_low_id)`、`(character_high_id)`；两个 FK 都 ON DELETE CASCADE，删除人物实体时其关系由数据库清理，另一人物保留。
- 服务层在同一事务内校验：两个端点都是当前作品中的有效 `character` 实体、不同、该关系属于有效作品；先检查重复再插入/更新，捕获 UNIQUE 竞态并返回可读字段错误（不会成为 500）。不能仅靠数据库类型 CHECK 验证 `character`，类型的不可变和所有写入路径的事务校验由服务层保证。

### 3.3 时间线：`timeline_events` 与 `timeline_event_chapters`

**`timeline_events`**

| 列 | 类型/约束 | 说明 |
|---|---|---|
| `id` | TEXT PK NOT NULL | UUID |
| `work_id` | TEXT NOT NULL；FK → works(id) ON DELETE CASCADE | 每作品一条时间线 |
| `title` | TEXT NOT NULL；CHECK `length(trim(title)) BETWEEN 1 AND 100` | 事件标题；允许重名 |
| `time_label` | TEXT NOT NULL DEFAULT `''`；CHECK `length(time_label) <= 50` | 自由文本，可空/重复，不解析、不排序 |
| `description` | TEXT NOT NULL DEFAULT `''` | 可选多行文本，保留换行 |
| `sort_order` | INTEGER NOT NULL；CHECK `>= 0` | 手动顺序；列表按 `sort_order ASC, id ASC` |
| `created_at`、`updated_at` | INTEGER NOT NULL | 修改字段时刷新 updated_at；排序不改变它也可，列表不使用 updated_at |

索引：`idx_timeline_events_work_order (work_id, sort_order, id)`。新建事件追加到末尾：`max(sort_order)+1`（空为 0）；删除不强制重编号（允许间隙），重排成功时写 0..n−1。重排校验必须传入当前作品所有有效事件 id 的完整、无重复排列，过期/缺项返回 `CONFLICT` 且不写入；与 v0.3 章节排序同样的完整集合校验。时间线排序和 `updated_at`/未保存表单互不覆盖。

**`timeline_event_chapters`**

| 列 | 类型/约束 | 说明 |
|---|---|---|
| `event_id` | TEXT NOT NULL；FK → timeline_events(id) ON DELETE CASCADE | 事件 |
| `chapter_id` | TEXT NOT NULL；FK → chapters(id) ON DELETE CASCADE | 章节 |

主键 `(event_id, chapter_id)`；索引 `idx_timeline_event_chapters_chapter (chapter_id)`。只保存当前作品有效章节的关联（服务层校验）。

### 3.4 章节关联：`setting_entity_chapters`

| 列 | 类型/约束 | 说明 |
|---|---|---|
| `entity_id` | TEXT NOT NULL；FK → setting_entities(id) ON DELETE CASCADE | 设定实体 |
| `chapter_id` | TEXT NOT NULL；FK → chapters(id) ON DELETE CASCADE | 章节 |

主键 `(entity_id, chapter_id)`；索引 `idx_setting_entity_chapters_chapter (chapter_id)`。章节软删除**不**删除关联行，读取 joins 只返回作品/卷/章节都 `deleted_at IS NULL` 的项；永久删除章节由 FK 清关联。实体永删清自己的关联；作品永删级联实体/关系/事件/关联。

### 3.5 删除与生命周期口径落地

- **实体删除**：服务确认实体所属作品有效；事务删除 `setting_entities` 行，FK 级联清 aliases/tags、`setting_entity_chapters` 与两端涉及的 `character_relationships`。不删除章节、其他实体、时间线事件，也不改今日/字数/快照。
- **关系/事件删除**：服务先确认直属作品有效；关系直接删行（仅关联两端，章节不受影响）；事件直接删行（FK 清章节关联，章节/实体保留）。这三类均**不写回收站**，无需新增回收站条目类型。
- **章节**：软删除不写关联；恢复后有效查询重新含关联；永久删除由 FK 清 `setting_entity_chapters`/`timeline_event_chapters`。章节标题/正文/快照恢复不换 id，关联不断。
- **作品**：软删除后所有设定相关读取按 `works.deleted_at IS NULL` 过滤；恢复可见；永久删除由 FK 级联清除全部新表。新设定操作不改 `works.updated_at`、不写 `daily_stats`、不触发快照、不入搜索队列。
- **迁移**：不猜测或回填任何设定数据；v0.3 旧作品升级后实体/关系/时间线均为空。

### 3.6 迁移与版本

- 修改 `src/main/db/schema.ts`，运行 `pnpm db:generate --name v04_settings` 生成 `drizzle/0004_*.sql`；只新增普通表和索引/约束/外键，无需自定义 FTS 迁移（`search_fts` 不变）。迁移应生成 `ALTER`/`CREATE TABLE` 前向脚本；若 Drizzle 对既有表重建产生风险，先验证 SQL 不含不必要的数据重写，必要时像 v0.3 一样手修为等价 ALTER/CREATE 并在测试中从 v0.3 夹具升级。
- 复用 v0.2 的完整性检查/pre_migration 备份和 Drizzle migrator。迁移编号为 0004；v0.3 备份恢复到新版后正常升级，新表为空；v0.4 备份是 SQLite 文件级复制，自动包含全部新表。迁移失败/备份失败仍阻止启动并保留原库。
- `docs/DATABASE.md`、`ARCHITECTURE.md` 状态、`test-report` 在实现后同步。

---

## 四、主进程服务、算法与事务

新增 `src/main/services/settingLibrary.ts`，集中设置库读写；所有函数接受 `Db`、`nowMs`，沿用 `asPersistence`/`notFound`/`validation`/`conflict` 错误约定。可按实体/关系/时间线拆分内部函数，但对外导出统一前缀函数。IPC 使用现有 `deps.db`/`deps.now`，无需新增后台服务/生命周期。

### 4.1 通用校验与规范化

- 共享 Zod 校验限制：`SettingEntityType` 五值；名称 1–100、别名 1–100×≤20、标签 1–20×≤20、摘要 ≤500、时间标签 ≤50、事件标题/关系名称 1–100 码点。使用 `codePointLength` 而非 `.length`；应用层 trim 后存储/比较，`details`/`description` 保留原文换行与空白。
- 别名/标签先去首尾空白，丢弃空值，按原字符串去重并保持首次出现顺序；去重后再检查 ≤20。重复项不报错（PRD 口径是去重/合并）。关系名称 trim；空/超长是字段错误。`type` 创建后不在更新请求 schema 中出现，`.strict()` 拒绝携带 type 的更新 payload。
- 章节关联 helper `validateChapterLinks(db, workId, chapterIds)`：先去重并保持顺序；查询同作品且 `works/volumes/chapters` 都有效的章节，数量不足即抛 `VALIDATION_FAILED`（字段 `chapterIds`）并回滚事务；接受空数组。任何关联写路径都先调用它。跨作品/回收站/不存在章节绝不写入。
- 关系 helper 解析两个端点时必须 `setting_entities.type='character'` 且属于同一有效作品；规范化 pair 为按 UUID 字符串排序后的 low/high。重复关系在事务内用规范化 pair+trimmed name 查，再由 UNIQUE 约束兜底。
- 变更后 `updated_at=nowMs`；实体更新同时重建 aliases/tags/chapter links；关系/事件更新仅替换其自身字段和章节关联（事件不改变 sort_order）。所有多表写入在一个 `db.transaction` 内。

### 4.2 设定实体服务

| 函数 | 事务/行为 |
|---|---|
| `listSettingEntities(db, workId)` | 验证作品有效；查 `setting_entities` 按 `updated_at DESC, id DESC`；批量取 aliases/tags 分组（避免 N+1）返回 `SettingEntitySummary[]`（含别名/标签按 sort_order） |
| `getSettingEntity(db, entityId)` | 验证实体所属作品有效；返回字段 + 有效关联 `chapterIds`（按卷/章现有顺序，不返回回收站章节） |
| `createSettingEntity(db, input, nowMs)` | 验证作品；插入实体（type/name/summary/details）→ aliases/tags → 验证并插入 chapters；事务成功返回 detail；失败不留下部分实体 |
| `updateSettingEntity(db, input, nowMs)` | 验证实体有效/作品有效；不接收 type；校验并更新 scalar/updated_at，事务内替换 aliases/tags、验证并替换章节关联；返回 detail |
| `deleteSettingEntity(db, entityId)` | 验证所属作品有效；删除实体（FK 清 aliases/tags/关系/章节关联）；返回 null |

读取 detail 的 `chapterIds` 按当前有效树顺序；如果章节在事务外被回收站移动，事务提交后下次读取自然只显示有效章节；保存前若输入已含无效章节，整个更新拒绝，不自动丢关联。

### 4.3 人物关系服务

| 函数 | 行为 |
|---|---|
| `listCharacterRelationships(db, workId)` | 验证作品；按 `updated_at DESC, id DESC` 查当前工作区有效关系；JOIN 两次 `setting_entities` 取两端最新名称（只返回有效的 character 关系行） |
| `createCharacterRelationship(db, input, nowMs)` | 验证工作/两端人物不同且有效；规范化 pair；检查重复（相同 low/high+name，字段 name 错误）；事务插入 |
| `updateCharacterRelationship(db, input, nowMs)` | 验证既有关系所属工作有效；同 create 校验；更新端点/名称/description/updated_at；检查重复时排除自身 |
| `deleteCharacterRelationship(db, relationshipId)` | 验证所属工作有效；删除关系；不影响两端人物、章节、事件 |

返回的 `CharacterRelationship` 含 `id,workId,characterAId,characterBId,characterAName,characterBName,name,description,createdAt,updatedAt`。两端按 canonical low/high 或传入顺序显示，不表示方向；渲染层按 ID 显示最新名称。关系更新时两端可更换；失败保留原值。

### 4.4 时间线服务

| 函数 | 行为 |
|---|---|
| `listTimelineEvents(db, workId)` | 验证作品；按 `sort_order ASC, id ASC` 返回事件；批量取有效章节关联（按目录/id 顺序）得到完整 `TimelineEvent[]` |
| `createTimelineEvent(db, input, nowMs)` | 验证作品；`sort_order = coalesce(max+1,0)`；插入事件→有效章节关联；返回事件（追加末尾） |
| `updateTimelineEvent(db, input, nowMs)` | 验证事件所属作品有效；更新 title/time_label/description/updated_at（**不改 sort_order**）→替换章节关联；返回事件 |
| `deleteTimelineEvent(db, eventId)` | 验证归属有效；事务删除事件（FK 清关联）；返回 null |
| `reorderTimelineEvents(db, workId, orderedEventIds, nowMs)` | 验证作品；读当前所有有效事件（按 sort_order,id）；要求传入列表长度/集合完全相等且无重复，否则 `CONFLICT`；事务写 0..n−1；返回新列表；不改变事件字段/updated_at |

新建后由返回事件中选择并加入本地列表末尾；重排成功返回完整列表（或重新查询）用于状态同步。删除事件后右栏回空态；空闲 sort_order 间隙允许，下一次重排规范化为 0..n−1。章节关联的软删除/恢复/永久删除规则同 §3。

### 4.5 读取查询、筛选与性能

- **当前作品**：所有列表/详情均先验证作品（`deleted_at IS NULL`），再过滤子项有效；不提供跨作品设定检索。
- **实体列表**：`listSettingEntities` 返回摘要（不加载 `details`）；别名/标签一次批量读取。渲染层对当前作品摘要做类型/标签/名称（名称或别名）过滤，`matchesSettingEntity` 纯函数放 `src/core/setting-library.ts`，中文用原文子串，拉丁统一 `toLowerCase()`，不做拼音/模糊/描述搜索。此纯函数可单元测试；500 实体规模无需每次 IPC 过滤。
- **筛选标签选项**：从已加载摘要 tags 去重并按展示名称排序；筛选为 AND。列表的空态/清除筛选由组件处理，后端不返回隐藏实体。
- **关系列表**：一次 SQL 查询 JOIN 两端实体名称；在有效作品内按 updated_at；不返回已回收章节信息（关系本身无章节）。
- **章节反查** `listSettingLibraryForChapter(db, chapterId)`：先 `getChapterWorkId` 验证章节有效（否则 NOT_FOUND）；查 `setting_entity_chapters` join 有效实体和工作，返回实体摘要（按 type 固定顺序 `character → location → faction → item → world_rule`，再按名称、id 排序）；查 `timeline_event_chapters` join 有效事件并按 sort_order 返回 `TimelineEvent[]`。返回 `{ entities, timelineEvents }`；章节在回收站时入口不显示有效关联，恢复后重新可查。
- **查询性能**：所有关联读取批量查询并在内存分组；避免为每个实体/事件发 N+1 查询。预期典型基准 ≤500 实体、1,000 关系/事件、2,000 章节关联；列表 API 不做 `details` 大字段选择（仅在 getEntity 返回详情）。实际基准与测量见 §七。

### 4.6 作品包 v3 与兼容

按 PRD 授权，本方案选择 **让 v0.4 作品包携带新设定数据**，并将 `WORK_PACKAGE_VERSION` 升为 3：

- 继续保留 v1/v2 的解析 schema 和导入路径（v0.3 作品包 manifest version=2 必须继续可导入；v0.2 version=1 也继续）；v3 是新的导出格式，manifest.version=3。`parseWorkPackage` 返回带 version 的 union，调用方按版本分支；解析器对 v1/v2 不改变既有行为。
- v3 在 v2 全部字段（大纲、状态、情节线/伏笔、chapter key 及关联）基础上追加：
  - `settingEntities: [{ key, type, name, aliases, tags, summary, details, chapterKeys: string[] }]`；
  - `characterRelationships: [{ characterAKey, characterBKey, name, description }]`；
  - `timelineEvents: [{ title, timeLabel, description, chapterKeys: string[] }]`，数组顺序即手动时间线顺序。
- 包内 `chapterKeys` 引用 v2 已有的章节 key；`characterAKey/BKey` 必须引用 type=`character` 的实体 key；key 唯一/引用不存在/关系自引用/非人物端点由解析器或导入前校验拒绝。沿用现有压缩/解压/卷/章数量上限与 `WorkPackageError` 语义。
- 导出只取有效作品内容：有效实体及有效 aliases/tags、有效关系、有效时间线事件、有效章节链接（回收站章节不进入包，不导出隐藏关联）；章节内容、大纲、状态、情节线仍按 v3 原字段携带。
- 导入 v3 在一个事务中：创建作品/卷/章并建立 chapter key→新章 id；插入 v2 的 plot threads；插入 entities（新 UUID）及 aliases/tags；建立 entity key→新 id 映射；插入 entity chapter links；插入 relationships（规范化新 ID 对）；插入 timeline events 按数组顺序设置 sortOrder 并建事件 chapter links。任何 key/校验/DB 失败整体回滚，不产生半截作品，不写每日统计（沿用作品包迁移口径）。
- v3 解析/round-trip、v2/v1 旧包回归、版本拒绝、无效 key 拒绝都要有单元/集成测试。当前 `workPackages.ts` 的 `WorkPackagePayload`、存储批次与测试 fixture 将随版本更名/补充。

---

## 五、IPC、共享类型与校验契约

新增 `window.stardraft.settingLibrary` 命名空间（不复用现有 `settings` 应用设置 API），preload 仅暴露命名方法。所有 invoke 返回 `Result<T>`，在 `handlers.ts` 用 Zod `parseRequest` 校验并调用服务；channel 注册加进 `register.ts` 的 `INVOKE_CHANNELS`。不新增后台 deps，也不引入新错误码；字段错误复用 `VALIDATION_FAILED` 的 `fieldErrors`，过期排序/重复冲突分别用 `CONFLICT`/`VALIDATION_FAILED`（关系重复为字段错误）。

| Channel | 请求 → 响应 |
|---|---|
| `settingLibrary:listEntities` | `{workId}` → `SettingEntitySummary[]` |
| `settingLibrary:getEntity` | `{entityId}` → `SettingEntityDetail` |
| `settingLibrary:createEntity` | `{workId,type,name,aliases,tags,summary,details,chapterIds}` → `SettingEntityDetail` |
| `settingLibrary:updateEntity` | `{entityId,name,aliases,tags,summary,details,chapterIds}`（无 type）→ `SettingEntityDetail` |
| `settingLibrary:deleteEntity` | `{entityId}` → `null` |
| `settingLibrary:listRelationships` | `{workId}` → `CharacterRelationship[]` |
| `settingLibrary:createRelationship` | `{workId,characterAId,characterBId,name,description}` → `CharacterRelationship` |
| `settingLibrary:updateRelationship` | `{relationshipId,characterAId,characterBId,name,description}` → `CharacterRelationship` |
| `settingLibrary:deleteRelationship` | `{relationshipId}` → `null` |
| `settingLibrary:listTimeline` | `{workId}` → `TimelineEvent[]` |
| `settingLibrary:createTimelineEvent` | `{workId,title,timeLabel,description,chapterIds}` → `TimelineEvent` |
| `settingLibrary:updateTimelineEvent` | `{eventId,title,timeLabel,description,chapterIds}` → `TimelineEvent` |
| `settingLibrary:deleteTimelineEvent` | `{eventId}` → `null` |
| `settingLibrary:reorderTimelineEvents` | `{workId,orderedEventIds}` → `TimelineEvent[]` |
| `settingLibrary:listForChapter` | `{chapterId}` → `{entities: SettingEntitySummary[], timelineEvents: TimelineEvent[]}` |

**共享类型（`src/shared/types.ts`）：**

```ts
type SettingEntityType = 'character' | 'location' | 'faction' | 'item' | 'world_rule'
interface SettingEntitySummary { id; workId; type; name; aliases: string[]; tags: string[]; summary; updatedAt }
interface SettingEntityDetail extends SettingEntitySummary { details: string; chapterIds: string[]; createdAt: number }
interface CharacterRelationship {
  id; workId; characterAId; characterBId; characterAName; characterBName;
  name; description; createdAt; updatedAt
}
interface TimelineEvent { id; workId; title; timeLabel; description; chapterIds: string[]; sortOrder; createdAt; updatedAt }
interface SettingLibraryChapterLookup { entities: SettingEntitySummary[]; timelineEvents: TimelineEvent[] }
```

- 请求 schema 新增：`settingEntityTypeSchema`、`settingEntityAliasesSchema`、`settingEntityTagsSchema`、`settingEntitySummarySchema`、`createSettingEntityRequestSchema`、`updateSettingEntityRequestSchema`、`settingEntityIdRequestSchema`、`listCharacterRelationshipsRequestSchema`、`createCharacterRelationshipRequestSchema`、`updateCharacterRelationshipRequestSchema`、`relationshipIdRequestSchema`、`listTimelineRequestSchema`、`createTimelineEventRequestSchema`、`updateTimelineEventRequestSchema`、`timelineEventIdRequestSchema`、`reorderTimelineEventsRequestSchema`、`listSettingLibraryForChapterRequestSchema`。全部 `.strict()`，枚举/长度按 §4.1；别名标签数组由 schema 限制元素长度/数量，服务去重；update entity 无 `type`。章节 id 列表用 `z.array(idSchema)`（可空 `[]`）。
- 响应类型映射：`SettingEntityType` 的英文存储值 ↔ UI 文案固定为 `character→人物、location→地点、faction→势力、item→物品、world_rule→规则`；`SettingEntitySummary` 列表不返回 details/chapterIds，详情才有 details/chapterIds；`TimelineEvent` 在所有返回中包含有效 `chapterIds`（按当前有效目录顺序）；`CharacterRelationship` 两端名称从数据库实时 JOIN 读取，不存冗余快照。
- `SettingLibraryView` 等组件 props 与 API 类型集中在 `src/shared/api.ts`；不改已发布旧接口字段。`WorkTree`/`ChapterContent` 无需增加设定字段（章节反查走 `listForChapter`/快速速查自取）；`ChapterEditor` 新增 `onToggleSettingLookup` / `settingLookupActive` props。
- 不新增全局快捷键；`Ctrl+F`/`Ctrl+S` 继续由 `WorkspacePage` 现有 handler 路由。搜索对话框范围与 IPC 不变。

---

## 六、渲染层实现与状态整合

### 6.1 视图栏与 `SettingLibraryView`

- `WorkspaceViewBar.tsx`：`WorkspaceView` union 增加 `'settings'`；标签数组追加 `{value:'settings', label:'设定', Icon:Library}`，位置在 `情节线与伏笔` 之后、搜索按钮之前。保持现有 tab/aria-selected/方向键语义与 40px 高度；`WorkspacePage` 渲染 `<SettingLibraryView ref={settingsRef} workId={workId} ... />`。
- 新组件建议：`SettingLibraryView.tsx`（三个分区及表单状态）、`SettingEntitiesPane.tsx`、`CharacterRelationshipsPane.tsx`、`TimelinePane.tsx`、`SettingQuickLookup.tsx`、`ChapterLinkPicker.tsx`、`CharacterPicker.tsx`、`ChipInput.tsx`（文件名可按实现调整）；复用 `ConfirmDialog`、现有按钮/输入/错误条/空态、`formatNumber` 等。
- `SettingLibraryView` 自己持有当前分区、选中 id、各列表、当前表单草案/基线、保存/删除总线与选择器开关；列表数据从服务返回，不在 Zustand 持久化。切到各分区时加载对应列表；每次保存/删除成功后更新本地列表/选中状态（或重新 list；简单可靠优先）。
- 视图不自动选中条目；`section` 切换、条目选择、新建、删除、表单内的章节/人物选择器都按 design §九处理脏表单。dirty 基线与最近保存对象比较（name/type/aliases/tags/summary/details/chapterIds）；类型在 update payload 中无字段，既有表单禁用 type 变更。

### 6.2 实体/关系/时间线表单

- 实体表单：新建无预选 type；五选一 radiogroup（图标+中文，roving tabindex 或等价键盘可达）与不可编辑旧 type；名称/摘要/详细描述/芯片输入；`ChipInput` 用 Enter 添加（非组合输入）、空 Backspace 删最后一个、X 移除、达到上限禁用并显示字段提示；别名按每个输入去重，标签同理；`details` 保持原始换行。
- 关系表单：两个可搜索单选 `CharacterPicker`（内联 320px 面板，使用 `listEntities(workId)` 过滤 type=character 后取有效列表）；搜索按名称/别名；不依赖新 popover 包；显示当前选中名称，打开时焦点搜索/当前选项，Esc 只关闭面板不改草案。表单校验失败时保留字段和值；人物不足 2 个时显示引导按钮并可跳到实体分区新建（预选 type=character 只作用于新建表单）。
- 时间线：左列表拖拽采用现有原生 HTML5 Drag and Drop（v0.3 章节卡片/目录的同一模式，不用新依赖）；只允许手柄发起、拖动态/目标指示复用既有 token；放下后调用 reorder API，成功用返回顺序刷新，失败恢复拖动前列表并显示 inline error。右键/上方 tool 的键盘上移/下移按钮调用同一 API；排序期间不重置当前表单/选择。创建事件追加到列表末尾；删除后重置选择。
- 章节/人物选择器实现为表单内联面板（360/320px，最大高 360/320px），由 `<button>` toggle；只列有效项；已勾选只写表单草案；Esc/点外部只关面板；不新建 modal 依赖。选择器中的 selected counts 和 `清空` 进入草案。焦点/aria 参考 design §九。

### 6.3 写作侧栏 `SettingQuickLookup`

- `WorkspacePage` 添加 `quickLookupOpen` 状态和 `sidebarMode`逻辑：写作视图且 `quickLookupOpen` 时，在 300px 侧栏位置渲染 `<SettingQuickLookup workId={workId} chapterId={activeChapterId} onClose={...} />`，否则原目录。目录与速查切换要保存目录滚动位置并保留 `editing`（行内编辑状态在 WorkspacePage state 中）；关闭后恢复；不改变编辑区 DOM 的宽度/内容。
- `ChapterEditor.tsx` 工具条新增 ghost 按钮 `设定速查`，`onToggleSettingLookup` + `settingLookupActive`；它不改变编辑器内容/焦点管理（按钮 `onMouseDown` 阻止抢焦点同现有工具条做法）；打开面板后焦点到面板，关闭回按钮。现有 `线索 N`/B/I/历史/专注按钮不变。
- `SettingQuickLookup`：内部 `tab: 'chapter'|'all'` 默认 `chapter`；加载 `getEntity` 详情与 `listForChapter`（`entities`/`timelineEvents`）；`all` 需要时调用 `listEntities(workId)` 并客户端过滤（复用 `matchesSettingEntity`）。只读详情使用本地 `selected` 状态，返回列表保留 tab 与滚动位置；不包含保存/删除/选择章节按钮。加载/失败/空态/返回目录按 design §八；不自动写入正文。
- 生命周期：进入/离开写作视图、切换章节、切换作品、打开搜索并跳转、进入专注模式时，WorkspacePage 关闭 `quickLookupOpen` 回目录，丢弃速查自身选中；再次打开回 `本章`。速查只读请求不需要额外后台缓存；在 `workId/chapterId/quickOpen` 变化时重新拉取（取消过期请求/忽略乱序响应，类似 SearchDialog 的 request token）。
- `listForChapter` 的响应只含有效实体/事件；章节回收站后无入口（编辑器不可见），恢复后重新拉取；被软删章节在设置视图中不会显示为可跳转。 

### 6.4 保存、离开与现有全局保护整合

- `SettingLibraryView` 暴露 `hasDirty()` / `saveCurrent(): Promise<boolean>`（`forwardRef`，或等价 command handle）。内部条目/分区/新建切换由它自己通过 `ConfirmDialog` 确认 `放弃未保存的修改？`（取消 `继续编辑`，确认 `放弃修改`）后执行；确认丢弃只重置本次表单到最近保存值/空态，不取消已排队保存请求之外的旧回调（用 request token 防止过期响应污染当前选择）。
- `WorkspacePage` 扩展视图 union 与渲染，并把 `pendingLeave` 从 v0.3 的 `WorkspaceView|'back'` 扩展为可携带 `search` 等受保护 action 的 discriminated union（或封装 `runAfterLeavingSettings(action)`）；当 `view==='settings' && settingsRef.current?.hasDirty()` 时：
  - 点其他视图标签、`handleBack` → 显示 420 确认，确认后切视图/返回（SettingLibraryView 卸载）；取消保持 settings 视图及草稿。
  - 点搜索按钮/`Ctrl+F` → 同样先确认；确认后先丢弃 dirty（`settingsRef` discard 或 unmount/recreate）再打开原 v0.3 搜索对话框；取消不打开。
  - 关闭窗口（`setCloseHandler` 与 close bridge）→ 先检查 settings dirty，显示 `放弃未保存的修改并关闭？`（`继续编辑`/`放弃并关闭`），仅在确认后 `allowClose`/`cancelClose`；不能沿用只检查正文/大纲的逻辑而无提示。
  - `Ctrl+S` 在 settings 视图调用 `settingsRef.saveCurrent()`（不切视图）；成功/失败保持 design 行为。
  - 其他会 flush 的既有结构操作（导出、回收站、导入、清空等）调用 `flushCurrentContent`：settings dirty 时返回 false 并显示可读提示（不静默丢弃）；若后续需要可改为同样确认。`registerActiveDraftFlush` 用于备份恢复时 settings dirty 返回 false（阻止恢复并提示先保存/取消），不自动丢失输入。
- 旧 v0.3 `threads` 守卫与 `outline`/`write` flush 路径不在本版重写，只把 `settings` 分支对称接入现有 pendingLeave/close 机制；`openSearchRef`/`flushCurrentContentRef` 等现有 ref-shim 保持，避免 effect 重注册问题。 
- 类型/表单 dirty 只在本地内存；不写数据库，不覆盖正文；关闭确认丢弃后不插入半截实体。`pendingLeave` 确认与 `SettingLibraryView` 内部 confirm 要防重复触发（busy/one-shot），保存失败、目录/请求出错时留在原处。
- 所有写操作成功后再更新本地列表；失败保留 draft 与 dirty；若删除成功刷新相关列表（删人物后关系列表可能需重新拉取；章节/作品恢复刷新由现有 RecycleBin `onChanged` → `refreshThreadDetails` 类似的 setting refresh 路径补齐：打开 settings 时重新 list；无需让 old components stale）。若从回收站恢复章节，后续 listForChapter 与服务查询自然反映有效关联；必要时 WorkspacePage `refreshAfterRecycle` 清理速查缓存并重取。 

---

## 七、测试、性能与质量门控

### 7.1 单元（Vitest）

- `tests/unit/v04-setting-library.test.ts`：类型/长度校验边界（1/100、别名/标签上限、摘要 500、时间标签 50）、别名/标签去重与顺序、名称/别名筛选纯函数（中文、拉丁大小写）、实体类型映射、canonical pair（A/B 交换后相同）、reorder 完整集合校验的纯 helper。 
- 现有 `import-and-package` 测试扩展 v3 schema/round-trip、v2/v1 旧包 fixture 继续通过、无效 key/类型的拒绝、版本拒绝。 
- v0.4 新 service 如拆分纯 helper，直接单测；UI 键盘/chip helper 如果抽纯函数也覆盖。

### 7.2 集成（真实临时 SQLite）

- **迁移/升级：** 从 v0.3 夹具升级到 v0.4 生成 pre_migration 备份；新表创建/约束/索引存在；v0.3 作品/正文/大纲/状态/情节线/快照/回收站/统计/备份不变；升级后实体/关系/时间线为空；从 v0.3 备份恢复后可升级。迁移重跑幂等/不重复备份。 
- **实体 CRUD：** 五类创建、默认摘要/详情空、类型不可改（update payload 无 type）、名称/别名/标签/摘要边界、重复别名标签去重、别名标签顺序、更新替换子表事务、失败回滚不留下部分数据；create/update/delete 返回正确 detail/list；不存在/回收站/跨作品拒绝；删除实体级联 aliases/tags/关系/章节关联，保留其他实体/章节/时间线。 
- **关系：** 两端必须是同作品有效人物；自关联/非人物/错误类型/重复（A-B 与 B-A 同归）/空名称拒绝；同对多条不同名称允许；更新端点/名称/描述；列表名称随人物改名实时 JOIN；删除关系确认的服务语义；删人物后关系消失另一端保留；作品回收隐藏/恢复重现；永久删除作品清空。 
- **时间线：** 创建追加末尾、标题/时间标签校验、空标签合法、可重复标签；更新不改变 sort_order；删除仅删事件及关联；重排完整集合成功 0..n−1、重复/缺失/过时/跨作品拒绝、失败回滚；空/单事件边界；列表顺序与章节关联。 
- **章节关联/反查：** entity/timeline 链接多对多去重、跨作品/回收站/不存在拒绝；有效列表按目录/排序；章节软删除隐藏、恢复重现、永久删除清关联；实体/事件仍保留；`listForChapter` 只返回有效实体/事件，实体按稳定顺序、时间线按 sort_order；作品软删除全部隐藏、恢复全部回来；永久删除所有级联。 
- **数据边界：** 任何设定写入都不改 word_count/daily_stats/works/volumes/chapters 排序或 updated_at、不写快照、不写 `search_index_queue`；snapshot restore 后设定数据仍在；全文搜索仍不命中 setting 值；TXT/MD/DOCX/EPUB 原有测试回归。 
- **v3 作品包：** 含设置数据导出与全新库导入 round-trip（含别名、标签、详情、实体/事件章节关联、关系端点）、新 UUID、排序保留、v2/v1 旧包仍导入、非法 key/端点类型/重复 key 拒绝且回滚；v3 导入不改今日统计。 
- **备份：** v0.4 手动备份包含 setting 表；恢复后数据一致；v0.3 旧备份升级后表为空。 
- **IPC：** 全部 15 个新 channel 的 schema 接受/拒绝/错误映射与认证参数；新 code 无原始 IPC 泄露。 

### 7.3 E2E（Playwright Electron，隔离 userData）

新增 `tests/e2e/v04.spec.ts`，至少覆盖：
1. 设定实体：新建人物/地点，别名/标签芯片 Enter 添加、中文输入法组合不误提交，保存；筛选类型/标签/名称/别名、无结果/清除筛选；类型锁定；保存失败保持输入；重复保存/取消/关闭未保存确认（至少一个 dirty 离开确认场景）。
2. 人物关系：需要至少两个人物；创建同对多条、重复阻止、自关联/非人物不可选、编辑与删除确认；从两端或列表看到关系；删人物后关系消失。
3. 时间线：新建多个事件（空/重复时间标签）、拖动排序成功持久化（重开后刷新/重载看到顺序）、键盘上移/下移、删除确认；失败注入回滚（若无可注入 UI 则至少集成测试+人工）。 
4. 章节关联与反查：从实体/事件选择多章节（跨卷）、保存后实体/事件详情与写作速查「本章」可见；章节回收/恢复后的关联隐藏/重现（可用已有回收站 UI+重开设定视图验证）；永久删除见集成。 
5. 写作速查：工具条「设定速查」替换 300px 目录，不切章节；默认本章、全部设定筛选、只读详情、返回列表/返回目录；Esc 关闭；正文内容/字数/选择不丢；未保存实体不显示；加载失败/空态至少集成或可注入测试；从设定视图切到写作再打开能看到已保存数据。
6. v0.3 旧 E2E 21/21 + 新增全部通过；1024×640 与 1280×800 无页面级横向滚动（至少对主要 v0.4 页面断言 `scrollWidth <= clientWidth`）。 

### 7.4 性能与门控

- 参照机沿用 v0.3（Windows 11、4 核、8GB、SSD）。在约 100 万字/500 章 + **500 实体、1,000 关系/事件、2,000 章节关联** 的合成基准（不提交数据文件，生成于临时库）中测量：listEntities/listRelationships/listForChapter 经真实 SQL 与服务耗时、内存中过滤纯函数耗时、保存实体/关系/时间线、重排；记录 P50/P95/最大及查询次数。目标按 design：首轮筛选/打开速查/保存/排序反馈 ≤500ms；不达须回报 owner 调整，不静默降低。
- 新增 `tests/integration/v04-perf.test.ts`（`STARDRAFT_PERF=1` 才跑，常规 suite 跳过）；性能数据写入 `docs/v0.4/test-report.md`，与 v0.3 基准并列。
- 质量门控保持：`pnpm typecheck`、`pnpm lint`、`pnpm test`、`pnpm test:coverage`（行 ≥80%，覆盖新 settingLibrary/service/新 core 与 handlers）、`pnpm test:e2e`、`pnpm build`、版本 `0.4.0`、NSIS 打包与打包产物启动冒烟。不为测试添加正常启动启用的故障钩子；若需 UI 故障注入，仅 `STARDRAFT_E2E=1` 挂 `globalThis.__stardraftTest`。 

---

## 八、实现顺序（获批后）

1. **确认技术方案与测试设计：** 更新 docs 状态，写 `docs/v0.4/test-cases.md`；不改代码。 
2. **共享契约与 schema：** `types.ts` / `schemas.ts` / `ipc.ts` / `api.ts` / `preload` 增加 settingLibrary 类型与通道；先写 schema/validation 单元测试。 
3. **数据库迁移 0004：** Drizzle schema 新表/索引/约束，生成并审查迁移；实现 `settingLibrary.ts` 实体、别名/标签、关系、时间线、章节选择校验、listForChapter；先用真实 SQLite 集成测试覆盖事务/回滚/回收站生命周期；补 v0.3→v0.4 迁移与备份测试。 
4. **IPC handlers/register：** 接通 15 个 channel，handler 集成测试；确认旧接口零变更。 
5. **作品包 v3：** schema/parse/build、导出/导入、v1/v2 回归与新数据 round-trip。 
6. **渲染层设定视图：** viewbar 设定 tab、`SettingLibraryView` 三分区、表单/芯片/选择器/删除确认、dirty guard 内部实现；再接入 WorkspacePage view 切换/搜索/Ctrl+S/关闭保护。 
7. **写作侧栏速查：** ChapterEditor 工具条按钮 + `SettingQuickLookup` 本章/全部/详情/空态/错误；验证不改变正文/选区/字数；回收站刷新路径。 
8. **全量门控与收尾：** E2E、性能、手工验收脚本、文档、版本 `0.4.0`、NSIS 打包/冒烟。若明显超过 5–7 人日版本预算，按 task-plan 止损规则先报告并拆分，不静默扩期或降验收；不开始 v0.5。

---

## 九、风险、约束与待确认点

| 风险/约束 | 应对 |
|---|---|
| 多张 child 表（别名/标签/关联/关系/事件章节）导致更新半截或 N+1 | 所有替换在单个事务；读取按 entity/event id 批量查询分组，避免逐条查询；集成测试注入失败验证原子性 |
| 无向人物关系重复（A-B 与 B-A）或人物改名后显示旧名 | 存储 canonical low/high + work_id + trimmed name 唯一；名称列表 JOIN 最新实体名；服务用同一规范化 helper |
| 章节软删除/恢复/硬删除与作品删除的悬空关联 | 软删除保留关联读时 join active；硬删除 FK CASCADE；作品级联；§七生命周期矩阵逐项测 |
| 设定表单 dirty 与既有正文/大纲保存/关闭/搜索保护冲突或绕过 | 统一 workspace guard 路径；settings `hasDirty/saveCurrent`；关闭/搜索/视图切换都有确认；测试取消/确认/失败/并发 |
| 写作侧栏替换目录导致正文、目录滚动或行内编辑丢失 | 300px 固定宽度、编辑区不重排；保留目录 state/滚动；关闭回原位置；不改正文/选区/撤销栈；E2E 覆盖 |
| 实体/关系/时间线规模增大导致列表/筛选/选择器卡顿 | 摘要列表不取 details；批量关系/链接查询；客户端过滤纯函数 O(N×小fields)；性能基准实测；不足回 PRD 调基线 |
| 数据迁移/旧备份/旧作品包不兼容 | 复用迁移前备份/完整性检查；v1/v2 包 fixture 回归；新表空默认；v3 key 校验/事务回滚；备份包含新表 |
| 与 v0.3 全文搜索语义混淆或误索引 | 明确不写 `search_fts`/queue、不改搜索结果/范围/界面提示；回归搜索与索引测试；设置详情不进入导出 |
| 表单字段限制和 IME/Unicode 边界不一致 | 共享 Zod/码点计数；别名/标签去重顺序确定；组合输入处理；单元/组件测试覆盖 Enter/IME/Backspace |
| 性能基线或范围超出版本估算 | 按实现顺序先完成核心/数据/查询，再 UI；主进程/渲染端基准在收尾前实测；超 5–7 人日按止损规则报告，不擅自扩范围 |

**需在 tech 评审确认的取舍（本方案已按可实现规则写定）：**

- 采用规范化 child 表（aliases/tags/entity chapters/timeline chapters）、canonical low/high 人物关系表和时间线表；不把别名/标签存 JSON，不建关系图谱/自动日期解析。
- 设定实体/关系/事件直接删除并按 FK 级联；不扩展 v0.2 回收站条目类型。章节/作品回收站继续原规则，章节关联读时过滤；本版不把设定写入快照/全文索引/四种导出。
- 表单使用显式保存 + WorkspacePage dirty guard；时间线重排独立持久化；设置侧栏速查沿用 300px 左栏替换目录，不新增第二侧栏或新快捷键。
- 作品包升级 v3 携带全部新设定数据，并继续解析 v1/v2；若不实施 v3 而是沿用 v2，需要回到 PRD 确认并在 UI 明示不携带新数据（本方案不采用）。
- 不新增依赖、迁移只有 0004 普通表、无搜索索引/服务改动；目标性能按 500 实体/1,000 关系与事件/2,000 关联、≤500ms 反馈验证。 

---

## 十、实现后需同步的文档

- `docs/v0.4/test-cases.md`、`docs/v0.4/test-report.md`（自动化结果，人工验收记录单独写）。
- `docs/DATABASE.md`（新表/列/约束/删除生命周期）；`docs/ARCHITECTURE.md`（settingLibrary 模块/状态/路线）；`docs/specs/TECH_STACK.md` 仅在新增/升级依赖时按流程更新（本方案无新增依赖，TBD 不变）；`docs/INDEX.md`、`progress.md`、`task-plan.md`、`AGENTS.md`、`RUNBOOKS.md` 按实际阶段回填。
- v0.4 人工验收通过后才生成 `release-note.md` 与 `release-plan.md`；未通过不标记已验收、不对外发布。版本号收尾时改 `0.4.0`。

---

## 评审

**状态：** 已确认 — 2026-12-19 Rimon 在对话中回复「v0.4 tech 通过」。

评审范围：§三 schema/外键/删除生命周期、§四 canonical 关系/重排/章节校验及性能方案、§4.6 作品包 v3、§五 IPC/类型、§六 dirty guard 与 300px 速查侧栏整合、§七测试和性能门控。确认后进入 Stage 4 测试设计与实现。

---

## 变更记录

- 2026-12-19：初稿。基于已确认的 v0.4 PRD/design 与 v0.3 实现基线整理；待项目所有者评审。
- 2026-12-19：项目所有者 Rimon 在对话中确认「v0.4 tech 通过」；进入 Stage 4 并开始实现与自动化验证。
