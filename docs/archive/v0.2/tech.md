# v0.2 技术方案 — 不丢

> 星尘手稿（Stardraft）· v0.2 数据安全与迁移技术设计

**版本：** v0.2  
**更新：** 2026-12-19  
**阶段：** Stage 3 — 技术方案  
**状态：** 已确认（2026-12-19，Rimon）

**输入：** [v0.2 PRD](./prd.md) · [v0.2 design](./design.md) · [v0.1 tech](../v0.1/tech.md) · [架构](../../ARCHITECTURE.md) · [技术栈](../../specs/TECH_STACK.md)

> 本方案覆盖 v0.2 PRD 的 8 个用户故事与启动完整性要求，不扩大用户可见范围。所有文件与数据库写操作只发生在主进程；渲染进程继续只通过 preload 白名单 IPC 访问。设计中的界面与文案见 `design.md`。

---

## 一、目标与不可变约束

1. **保留 v0.1 写作体验。** 目录、编辑、自动保存、关闭保护、字号排版和 TXT 行为不回退；v0.1 数据必须无损升级。
2. **数据安全优先。** 正文、回收站状态、字数与每日净增必须在同一事务内变更；恢复前有留档；备份、迁移与恢复失败不得损坏当前库。
3. **单写者与离线。** 主进程独占 SQLite 与文件系统；渲染进程仍无 Node 权限；不新增网络、遥测、远程资源、自动更新。
4. **最小依赖。** 仅新增完成导出/打包所需的纯 JavaScript 库；不引入外部进程（Office/Pandoc）、字体、原生模块或第二套编辑器。
5. **可验证。** 新增核心/持久化/IPC 逻辑保持行覆盖率门槛 ≥ 80%；所有数据安全关键路径有自动化测试，GUI 只做关键流程 E2E。
6. **不越过门控。** 本文件未通过评审前不安装新依赖、不生成迁移、不写 v0.2 业务代码。评审通过后同步 `TECH_STACK.md` 的决策记录并锁定版本。

---

## 二、依赖与工具链决策（待随本方案确认）

### 2.1 新增直接依赖

| 包 | 锁定版本 | 许可证 | 用途 | 结论 |
|---|---|---|---|---|
| `docx` | 9.18.0 | MIT | 生成 DOCX（段落、标题、粗体/斜体、文档属性） | 采用；纯 JS，Node ≥16 |
| `fflate` | 0.8.4 | MIT | 生成/读取 ZIP（EPUB、作品包） | 采用；纯 JS、零依赖、体积小 |

`docx` 自身依赖 `fflate`、`nanoid` 与 `@types/node`；`fflate` 为直接依赖，避免依赖传递版本漂移。`docx@9.18.0` 与 `fflate@0.8.4` 均为 npm 当前 latest 的精确版本，写入 `package.json` 时不带 `^`/`~`，并更新 `pnpm-lock.yaml`。

### 2.2 不引入的方案

- **Pandoc / Microsoft Office 外部进程：** 不采用；要求离线和安装即可用。
- **JSZip 等大依赖：** 不采用；`fflate` 同步 API 足够，依赖面更小。
- **通用 Markdown 库 / Markdown 解析器：** 不新增。导出使用我们自己的 ProseMirror JSON → Markdown 序列化器；导入只承诺把正文按段落读入（见 §4.7），不解析富文本语法。
- **差异对比库（如 `diff`）：** 不新增；章节内容只有段落 + 粗体/斜体，`src/core/` 自行实现段级 LCS（§4.3），行为可测。
- **XML 构建库：** 不新增；EPUB 的 XML 由字符串模板生成并统一走 XML 转义工具，测试断言关键结构与转义。

### 2.3 打包与运行约束

- 新依赖仅在**主进程**导入；不进入渲染 bundle，不暴露给 preload。
- `electron.vite.config.ts` 的 `externalizeDepsPlugin` 继续把主进程依赖作为外部模块；`electron-builder` 现有 `files`/生产依赖收集会带入 `docx`、`fflate` 及其依赖。实施后必须实际打一次 NSIS/unpacked 包并验证导出/导入可运行。
- 两者均无原生模块，不触发 rebuild；不改变 `better-sqlite3` 的 Node-API 策略。
- 实施完成后 `package.json` 版本升为 `0.2.0`（安装包名随 `artifactName` 自动变成 `Stardraft-0.2.0-setup.exe`）；评审前保持不变。

---

## 三、数据模型与迁移

### 3.1 新增 schema（由 `drizzle-kit generate` 生成迁移，禁止手写最终 DDL）

**软删除列**（三张既有表各加一列，NULL 表示有效）：

| 表 | 新增列 | 类型/约束 | 索引 |
|---|---|---|---|
| `works` | `deleted_at` | `INTEGER NULL`（UTC ms） | `idx_works_deleted_at` |
| `volumes` | `deleted_at` | `INTEGER NULL` | `idx_volumes_deleted_at` |
| `chapters` | `deleted_at` | `INTEGER NULL` | `idx_chapters_deleted_at` |

既有行全部为 NULL（升级后仍有效）。不新增 `trash_batches` 表；以「自身 `deleted_at` 非空」的行作为回收站条目，父级 deleted 标记负责隐藏其仍有效的子项。外键与 v0.1 的 `ON DELETE CASCADE` / `SET NULL` 保留；物理删除只由回收站永久删除/清空触发。

**新表 `chapter_snapshots`：**

| 列 | 类型/约束 | 说明 |
|---|---|---|
| `id` | `TEXT PRIMARY KEY NOT NULL` | UUID |
| `chapter_id` | `TEXT NOT NULL REFERENCES chapters(id) ON DELETE CASCADE` | 所属章 |
| `kind` | `TEXT NOT NULL CHECK(kind IN ('auto','manual','pre_restore'))` | 手动/自动/恢复前 |
| `title` | `TEXT NOT NULL` | 保存时的标题 |
| `content_json` | `TEXT NOT NULL CHECK(json_valid(content_json))` | 保存时的 ProseMirror JSON（规范化字符串） |
| `word_count` | `INTEGER NOT NULL CHECK(word_count >= 0)` | 与内容同时记录的字数 |
| `note` | `TEXT NULL` | 手动备注（≤100 字符）或系统说明 |
| `created_at` | `INTEGER NOT NULL` | UTC ms |

索引：`idx_chapter_snapshots_chapter_created (chapter_id, created_at)`、`idx_chapter_snapshots_chapter_kind (chapter_id, kind, created_at)`。

**无数据库表的新增：**

- 备份（§4.5）以 `%APPDATA%\Stardraft\backups\` 下的 `.sqlite` 文件 + `.json` 旁车清单为唯一存储；不建 `backups` 表，避免数据库损坏时连备份列表也读不出来。
- 异常退出标记存 `%APPDATA%\Stardraft\run-state.json`（小 JSON 文件，见 §4.6）；不进业务表。

### 3.2 有效内容与查询口径

**有效（active）** 指祖辈和自身 `deleted_at IS NULL`：
- 有效作品：`works.deleted_at IS NULL`；
- 有效卷：`volumes.deleted_at IS NULL AND work.deleted_at IS NULL`；
- 有效章：`chapters.deleted_at IS NULL AND volume.deleted_at IS NULL AND work.deleted_at IS NULL`。

所有读取与写入必须使用此范围：

- `listWorks`、作品/卷/章字数、`getWorkTree`、`getChapter`、导出与作品包只读取有效内容；被隐藏的子项绝不进入目录、字数合计、目标进度、导出或统计。
- `saveDraft`、`rename`、`reorder`、`create`、`markChapterOpened`、`workspaceGet` 对已移入回收站的自身或祖先返回 `NOT_FOUND`；`markChapterOpened` 只接受有效章。
- `work_state.last_chapter_id` 指向的章若无效，`getWorkTree` 回退到首个有效章；章/卷移入回收站时，若该状态指向受影响的章，显式置 NULL（因为软删除不会触发原外键 `SET NULL`）。
- 最后一卷约束按**有效卷**计数：删除/移入回收站最后一个有效卷仍返回 `CONFLICT`。
- 新建章/卷的 `sort_order` 按有效同级的最大值 +1。删除不重排有效同级；恢复时按删除前 `sort_order` 计算插回位置，并把该父级下的有效同级重排为 `0..n−1`（因此会保留原相对顺序；若删除期间同级被重新排序则按保存的 `sort_order` 重新定位，这是确定性规则）。
- 回收站中「条目包含的章数/字数」只计算该次条目自身为 deleted 后仍随它隐藏的有效子项；已单独 deleted 的子项不重复计入。作品/卷的恢复不会恢复此前已单独移入回收站的子项。

### 3.3 迁移

- 通过修改 `src/main/db/schema.ts` 后运行 `pnpm db:generate` 生成 `drizzle/0001_*.sql` 与 `meta/`（单次前向迁移）。内容为三条 `ALTER TABLE ... ADD`、创建 `chapter_snapshots` 与索引；不重建旧表，不动 v0.1 的数据。
- 迁移不重写既有数据：所有旧行 `deleted_at = NULL`；旧数据库升级后自动有效。升级测试使用只应用 0000 的真实 SQLite 夹具，升级前包含作品、卷章、设置、每日统计。
- **迁移前备份流程**（在 `openDatabase` 自动 migrate 之前进行）：若 `library.db` 已存在，先用独立只读检查/连接执行 `PRAGMA integrity_check`；用 `readMigrationFiles(migrationsFolder)` 和 `__drizzle_migrations` 是否缺少迁移判断 pending。若 pending：以旧连接调用 SQLite 备份 API 生成 `pre_migration` 备份（§4.5），成功后才调用 Drizzle `migrate`。备份失败→不迁移，启动状态为 `PRE_MIGRATION_BACKUP_FAILED`，原库保持可打开；迁移失败→`MIGRATION_FAILED`，保留迁移前备份。
- 同一迁移待应用状态只保留一份可用的迁移前备份（按 `schemaVersion` 去重；重试不无限新增）。成功迁移后下次不再生成 `pre_migration`。
- 对全新数据目录：没有现有库→跳过迁移前备份→正常建库/迁移→无备份历史；不把「首次安装」报成异常。

### 3.4 服务与事务边界

- 沿用 v0.1 的 `asPersistence` + Drizzle `db.transaction` 同步事务；`addDailyWordsDelta`（`src/main/services/stats.ts`）继续作为唯一日净增 upsert 入口。所有删除/恢复/快照恢复/导入的累计与状态变更在同一 `transaction` 内。
- 不建议在 SQL 里重写字数或日期口径：字数由 `src/core/word-count.ts` 计算；本地日由 `core/local-day.ts` 计算。
- 物理删除仅由 `permanentlyDeleteTrashItem`/`emptyTrash` 执行；有效内容上的常规删除入口一律改为软删除。v0.1 的 `works:delete`、`chapters:delete`、`volumes:delete` 通道名保留，但语义改为「移入回收站」，响应形状不变（`works` 仍返回 null；章/卷仍返回新 `WorkTree`）。

---

## 四、核心服务与算法

### 4.1 回收站与软删除

建议服务 `src/main/services/trash.ts`（并在 `chapters.ts`/`volumes.ts`/`works.ts` 复用读取辅助）：

- `trashChapter(db, chapterId, nowMs)`：要求章有效且其卷/作品有效；读取 `wordCount`；`UPDATE chapters SET deleted_at=nowMs`；清 `work_state.last_chapter_id`（若等于该章）；更新所属作品 `updated_at`；调用 `addDailyWordsDelta(db, −wordCount, nowMs)`；返回有效树。
- `trashVolume(db, volumeId, nowMs)`：要求卷/作品有效；有效卷数 ≤1 → `CONFLICT`；汇总卷内 `chapters.deleted_at IS NULL` 的字数；`UPDATE volumes SET deleted_at`；清理指向该卷章节的 `work_state`；更新作品 `updated_at`；对累计字数调用负 delta；返回有效树。
- `trashWork(db, workId, nowMs)`：要求作品有效；汇总其有效卷内有效章节的字数；`UPDATE works SET deleted_at=nowMs, updated_at=nowMs`；对累计字数调用负 delta。子表的 `deleted_at` 保持不变（一起隐藏、恢复时可回来）。
- `listTrash(db)`：从自身 `deleted_at IS NOT NULL` 的 works/volumes/chapters 生成 `TrashItem[]`，按 `deleted_at DESC, id` 排序；按上述规则计算 `wordCount`/`chapterCount`；计算 `restoreBlockedBy`：作品的恢复无需父级；卷的所属作品 deleted → `work`；章的所属卷 deleted → `volume`，否则所属作品 deleted → `work`。返回 `itemType, itemId, displayName, workId, workTitle, deletedAt, wordCount, chapterCount, restoreBlockedBy: null | 'work' | 'volume'`。
- `restoreTrashItem(db, itemType, itemId, nowMs)`：只允许自身 deleted 且父级有效的条目；否则 `CONFLICT`/`NOT_FOUND`。
  - 章：`deleted_at=NULL`；按原 `sort_order` 在同卷有效章中插回并规范化排序；更新作品 `updated_at`；`addDailyWordsDelta(+wordCount)`。
  - 卷：`deleted_at=NULL`；按原 `sort_order` 在同作品有效卷中插回并规范化排序；更新作品 `updated_at`；加回「恢复后新变为有效的章」字数之和（即该卷中自身未 deleted 的章）；已单独 deleted 的章不恢复也不加回。
  - 作品：`deleted_at=NULL`；更新 `updated_at`；加回「恢复后新变为有效的章」字数之和（其有效卷中自身未 deleted 的章）。
  - 返回 `{ today, workId, itemType }`；渲染层再按需 `workspace:get`/`works:list` 刷新。
- `permanentlyDeleteTrashItem(db, itemType, itemId)`：仅对自身 deleted 的条目执行物理 `DELETE`；`changes=0` → `NOT_FOUND`；`chapter_snapshots` 和子树由 FK 级联清除；不写 `daily_stats`（移入时已扣）。
- `emptyTrash(db)`：依次物理删除 `works.deleted_at IS NOT NULL`、`volumes.deleted_at IS NOT NULL`、`chapters.deleted_at IS NOT NULL` 的根行（前一步的 FK 级联可能已清掉子项）；不写 `daily_stats`。
- 所有变更后渲染层刷新有效树、字数、今日新增和回收站列表（删除/恢复/永久删除返回或由 `stats:getToday` 重新读取）。删除/恢复/导入/恢复快照前先 `flush()`；保存失败中止且不改状态。

字数/今日新增对照（实现必须逐项测试）：

| 操作 | 有效合计 | 今日新增（操作当天） |
|---|---|---|
| 移入回收站（章/卷/作品） | 移除实际隐藏的有效章 | 减去该次操作前仍有效、随它隐藏的章字数之和 |
| 恢复回收站条目 | 恢复后变为有效的章计入 | 加回同一次被隐藏、此次恢复的章字数之和 |
| 永久删除 / 清空 | 不变（已无效） | 不变（不重复扣） |
| 恢复前快照 | 按恢复后正文重算 | 恢复后字数 − 恢复前字数 |

### 4.2 快照记录、触发与恢复

- **自动快照捕获点：** `saveDraft` 的事务提交成功后调用 `maybeCreateAutoSnapshot(db, chapterId, nowMs)`（独立事务，try/catch 包裹）。它不参与保存事务，因此快照错误不会回滚正文保存；捕获失败的结果写入 `SaveDraftResult.autoSnapshot = { created:false, warning: string }`，界面用 v0.1 Toast/提示显示一次，下次成功保存重试。成功时 `{ created:true, warning:null }`。
- **触发算法：**
  1. 读保存后的章（要求有效）及最新一份快照（`created_at DESC, id DESC`，不限 kind）；
  2. 若尚无快照：仅当刚保存的正文字数 > 0 时创建一个 `auto`；若字数为 0 则不创建；
  3. 已有快照：若 `title` 与 `content_json` 都与最新快照完全相同 → 不创建；否则若 `nowMs − latest.createdAt >= 10 分钟` 或 `abs(wordCount − latest.wordCount) >= 200` → 创建 `auto`；否则不创建；
  4. 创建后删除该章超出最近 30 份的 `auto`（按 `created_at DESC, id DESC` 保留最新 30；`manual`、`pre_restore` 永不参与删除）。
- **手动快照** `createManualSnapshot(db, {chapterId, note}, nowMs)`：要求章有效；`note` 可选、去除首尾空白后 ≤100 个字符（超长/字段错误返回 `VALIDATION_FAILED`；空串按无备注存 NULL）；插入 `kind='manual'`、当前行的 title/content_json/wordCount；不改变章/作品更新时间和今日新增。界面在调用前 flush。
- **查询/预览：** `listSnapshots(db, chapterId)` 只返回元数据（不含 content），按 `created_at DESC, id DESC`，仅 active 章；`getSnapshot(db, snapshotId)` 返回含 content 的只读详情，快照所属章已回收则 `NOT_FOUND`。`title`/`content_json`/`wordCount` 均以快照记录为准。
- **恢复** `restoreSnapshot(db, snapshotId, nowMs)`（单事务）：
  1. 读快照与当前有效章（快照章必须有效且属同一章）；读取当前正文；
  2. 先插入 `kind='pre_restore'` 的当前状态快照（note 可用固定文案「恢复前自动保存」）；这份快照与手动同级，不自动清理；
  3. 更新该章 `title/content_json/word_count/updated_at=now`；更新作品 `updated_at`；计算 `delta = snapshot.wordCount − current.wordCount`，非零时 `addDailyWordsDelta`；无效内容/写库失败全部回滚；
  4. 返回 `{ tree: getWorkTree(...), chapter: 更新后的 ChapterContent, today, preRestoreSnapshotId, snapshotId }`；不改变当前章选择，不切换章节。
- **差异** `src/core/snapshot-diff.ts`：纯函数输入两份 `PmDoc`（当前已保存内容、所选快照），按 `extractParagraphs` 的段文本做 LCS，输出 `Array<{kind:'unchanged'|'added'|'removed', text:string}>`；`added` 表示该快照相对当前在恢复后会新增的段，`removed` 表示会消失的段；相同文本连续块合并。不引入字符级 diff 依赖。渲染层用 `useMemo` 计算，不落库。若当前有未保存草稿，打开历史前先 flush，再以已保存内容作为比较基线。
- 快照创建/恢复写入属于业务数据，参与备份；但 `manual`/`pre_restore` 不参与自动清理。章被软删除时快照仍在库中；仅永久删除章或作品时由 FK 级联删除。

### 4.3 导出管线

**统一请求与管线：**

```ts
type ExportFormat = 'txt' | 'markdown' | 'docx' | 'epub'
interface ExportRequest {
  workId: string
  format: ExportFormat
  selectedChapterIds: string[]
  includeVolumeTitles: boolean
  titleFormat: 'original' | 'numbered'
  includeWorkInfo: boolean
}
```

- `prepareExport(db, request)`：验证作品有效、所选章全部属于该作品有效树、至少一章；按作品有效树顺序读取所选章（卷→章），拒绝损坏的 `content_json`；得到有序 `ExportChapter[]`（含 volume 信息与 PmDoc）。`selectedChapterIds` 只作集合匹配，不采用其数组顺序。
- `src/core/export/` 的纯函数分别产出 `string` 或 `Uint8Array`；`src/main/services/export.ts` 选择系统保存对话框、补扩展名、原子写入。`export:run` 取代 `export:txt`；`export:revealLast` 含义不变。
- 默认文件名沿用 v0.1：仅选一章以章名、否则以作品名经 `sanitizeWindowsFilename`，扩展名分别为 `.txt/.md/.docx/.epub`。系统保存筛选器按格式：TXT `txt`、Markdown `md`、Word `docx`、EPUB `epub`。取消返回 `{canceled:true}`；写入失败/生成失败返回 `EXPORT_FAILED` 可读消息，不留下半截文件（通用 `writeFileAtomically` 接受 `string | Uint8Array`，临时文件同目录，失败清理）。
- 共用 `includeVolumeTitles`、`titleFormat`（编号按导出序列跨卷连续，1 起）与 `includeWorkInfo`。`includeWorkInfo` 为 false 时 TXT 输出与 v0.1 的 `buildTxtExport` 完全相同（保持现有测试预期）。
- **TXT：** 现有 `buildTxtExport` 结果；当 `includeWorkInfo=true` 时在首个块前加入作品信息块（书名，非空类型「类型：…」，非空简介「简介：…」，块间空行），随后 `\n\n` 连接并末尾换行。空章节/空段落行为沿用 v0.1。
- **Markdown：** UTF-8 无 BOM；块之间空两行（`\n\n`），末尾 `\n`。`includeWorkInfo=true` 时依次输出 `# {书名}`、非空类型一行、非空简介段落；卷标题（若 includeVolumeTitles）用 `## {原卷名}`；章节标题用 `### {格式化后标题}`；正文每段输出一行、空段落跳过。文字中的 Markdown 元字符转义（至少 `\ * _ [ ] < > #` 在行首的歧义），`PmMark`→`**text**`/`*text*`（同时有两者时 `***text***`）。不输出 YAML front matter。标题中的 markdown 也转义，但卷/章层级标题前缀不转义。
- **DOCX：** `docx` 库构造并 `Packer.toBuffer`。文档属性 `title` 始终为作品书名（`includeWorkInfo` 只控制可见信息块），不使用作品类型作作者。`includeWorkInfo=true` 时文首放书名 Title + 可选类型/简介段；卷标题为 Heading 1，章节标题为 Heading 2（`includeVolumeTitles=false` 时不生成卷标题）；正文为普通段，`PmMark` 转 run 的 bold/italic。字体：正文宋体 12pt、标题层级用微软雅黑/加粗；A4 页面、2.5cm 页边距、首行缩进 2 字符；不嵌图片/封面/字体文件。空文档节不生成空占位。
- **EPUB：** 用 `fflate.zipSync` 在内存中生成 EPUB 3 容器；必需条目：`mimetype` 内容严格 `application/epub+zip`、**第一个条目且不压缩**（level 0）；`META-INF/container.xml` 指向 `OEBPS/content.opf`；`OEBPS/content.opf`（`version="3.0"`、`dc:title` = 书名、`dc:language`=`zh-CN`、`dc:identifier`=`urn:uuid:{randomUUID()}`、`meta property="dcterms:modified"`、manifest 与 spine）；`OEBPS/nav.xhtml`（带 `epub:type="toc"` 的嵌套目录）；每卷一个卷标题 XHTML（仅在 includeVolumeTitles 时）与每章一个 XHTML；若 includeWorkInfo 则加入 `titlepage.xhtml` 并在 spine 首位。XHTML 1.1/HTML5 自闭合规范一致、XML 属性/文本全部转义；`PmMark` → `<strong>/<em>`；正文段落 `<p>`。目录层级：书（若无卷标题则章直接列）→卷→章；标题文本按 titleFormat。无封面图、无嵌入字体。
- **共同限制：** 不改变数据库、字数、今日新增、`works.updated_at` 或保存状态；导出范围为空/包含非当前有效章→`VALIDATION_FAILED`。三种富格式只读当前有效内容，不导出回收站；快照/备份不参与导出。

### 4.4 导入管线（TXT/Markdown）

**批次模型（主进程内存）：** `imports:pick` 打开多选文件对话框（`.txt`/`.md`，不区分大小写），读取并解码后返回预览数组与 `batchId`；主进程暂时持有解析后的 PmDoc，不把解析逻辑放到渲染层。`imports:commit` 只接受该 `batchId` 的 `clientId` 列表、目标 `volumeId` 和重排后的顺序；`imports:cancel` 或成功/失败提交后清除批次。超过 30 分钟或窗口重载时清理旧批次。同一时刻最多一个活动批次（新 pick 作废旧批次）。

**能力与错误：**

- 每文件校验大小上限 5 MiB、最多 50 个/批；超限→该行 `error`（不加入可导入列表）。文件读取失败、UTF-8 解码失败、全空白文本分别给 `read_failed`/`encoding`/`empty`；错误不出栈，界面逐行展示。
- 严格 `TextDecoder('utf-8', { fatal:true })`；接受 UTF-8 BOM 并去除。CRLF/CR 统一成 LF。按行转换：每个非空行生成一个 `paragraph` 文本节点（保留行内文字；空行不生成节点）。`wordCount = countWords(plainText)`（core 同一口径）。不解析 Markdown 语法，不执行 HTML；不支持其它编码。
- 预览的 `ImportFilePreview`：`clientId, fileName, path, title(去扩展名), wordCount, error?`。不将完整正文返回渲染层；预览不需要正文。
- `imports:commit`：验证 `batchId`、`volumeId` 有效、提交的 `orderedClientIds` 都是该批次且无错误；在单一事务内校验卷/作品有效 → 逐文件 `INSERT chapters`（新 UUID、标题=预览标题、`sort_order` 从当前有效最大+1 递增、`word_count` 用同一算法）→ 更新作品 `updated_at` → 写一次 `addDailyWordsDelta(+totalImportedWords, nowMs)`；任何一步失败全部回滚。返回 `{tree, today, importedChapterIds}`；成功不再改变当前章（渲染层只刷新树/字数/今日）。撤销/取消/错误不产生章节。
- 若预览有任一错误行，UI 禁用导入直到移除该行；主进程仍拒绝提交含错误 ID 的批次。不移动、不改写源文件。

### 4.5 备份与恢复

**目录与命名：** `backupsDir = join(userDataDir, 'backups')`。数据文件 `stardraft-{kind}-{nowMs}-{shortId}.sqlite`，旁车清单同名 `.json`。`BackupKind = 'auto' | 'manual' | 'pre_migration' | 'pre_restore'`；UI 显示标签：自动/手动/迁移前/恢复前。

**清单 `BackupManifest`：** `{ version:1, kind, createdAt, size, sha256, schemaVersion, appVersion }`；`schemaVersion` 为创建时已应用的迁移数量（`__drizzle_migrations` 行数）。清单中没有用户可编辑路径。

**创建 `createBackup(handle,kind,nowMs,appVersion)`：**

1. 确保目录存在；固定文件生成临时路径（同目录 `.tmp` 后缀，不以最终名出现）。
2. 用 `better-sqlite3` 的在线备份：`await handle.sqlite.backup(tempPath)`（备份期间允许正常保存；同一时刻只允许一个 `createBackup`，用一个 Promise 队列/互斥串行化自动与手动请求；重复自动检查不会并发创建）。
3. 成功后 `stat.size`、对完整文件做 SHA-256，`fs.rename` 到最终名，原子写旁车 `.json`；失败清理临时文件并向调用方抛出可读错误，不改变旧备份。
4. `kind='auto'` 成功后：仅保留最新 10 份自动备份（按 `createdAt` 降序），删除更旧的 `.sqlite` + `.json`；删除失败只记录日志，不把新建备份判失败。手动、迁移前、恢复前不参与这 10 份轮换。
5. `pre_migration` 前若已有同一 `schemaVersion` 的可用迁移前备份，直接复用不重复创建。`schemaVersion`=迁移前已应用迁移数，这样重试不会持续增加。其余种类按每次操作创建。

**自动备份调度：** 主进程 `BackupScheduler`（`src/main/services/backups.ts` 或同层模块）在数据库成功启动/迁移后立即 `checkDue()`，此后每 30 分钟检查一次；窗口销毁/退出时停止定时器。`checkDue(now)` 条件：无正在运行的自动备份、距最新成功 `auto.createdAt` 满 24 小时（从未有 auto 则为真），且数据库有变化——`max(mtime(library.db), mtime(library.db-wal)) > latestAuto.createdAt`（没有 auto 时以数据库有实际数据或 mtime 存在为准；可为空库做一次 auto）。无变化则不备份。失败仅记录日志，下次周期重试；`backups:list` 的可用性/时间让用户看到过期/异常。手动备份由 `backups:createManual` 立即调用同一 `createBackup`。

**列表 `listBackups(backupsDir)`：** 扫描 `stardraft-*.sqlite`，校验旁车清单并补 `size`；跳过 `.tmp`；按时间倒序。清单缺失/损坏/文件大小与清单不符时仍返回 `{available:false, unavailableReason}`（不能恢复）；如连 manifest 都缺失只显示文件名与 mtime。`BackupSummary = {id, kind, createdAt, size, available, unavailableReason?: string}`。`id` 用最终文件名（不含扩展名）或清单 id，统一由清单/文件生成。

**校验与恢复 `restoreBackup`：**

1. 验证清单 `version`、`sha256`、`size`；读取备份文件为 `Uint8Array` 计算 SHA-256 与清单比对；用只读 SQLite 连接打开备份做 `PRAGMA integrity_check`；核对其迁移记录是本机已知迁移的前缀（未知/未来 schema 拒绝）；全部通过才可继续。
2. 渲染层在恢复前先 `flush()` 当前草稿；失败则不调用恢复。
3. 创建当前数据的 `pre_restore` 备份（失败即中止；原库仍可用）。然后用预复制协议：在未关闭当前库前把已验证备份复制到 `library.db.restoring.tmp`（同目录）并验证大小；设置主进程 `restoreInProgress`（此后除退出外拒绝写操作/timer 自动备份）；`wal_checkpoint(TRUNCATE)`；关闭 `DatabaseHandle`；删除旧的 `library.db-wal/-shm`（如存在）；用 `rename` 将 tmp 换为 `library.db`（Windows 上如目标存在，先改名为 `library.db.old`，成功后删除 old；失败则恢复 old 并抛错）。
4. 成功后写入干净退出标记、关闭连接，`app.relaunch()`；在 `setImmediate`/短延迟后 `app.exit(0)`（确保 `backups:restore` 的 `Result<null>` 能回到渲染层，重置或退出进程）。下次启动走正常完整性检查/迁移（恢复的是旧 schema 时自动走迁移前备份）。失败时若旧库仍在则重新打开并返回可读错误；恢复前的 `pre_restore` 备份始终留在 `backups/`。
5. 被替换后的备份文件本身不删除，列表仍在；恢复成功后界面等于备份时状态（包括 `daily_stats`、设置、快照、回收站）。

**完整性与信息：** 备份写入不修改 `works.updated_at`/字数/今日新增。若最近自动备份缺失/超过 24 小时且有数据变更，或最近备份恢复校验失败，数据安全标签显示 PRD §2.7 要求的 warning 状态（具体文案由 design 既有样式承载）；不阻断写作。

### 4.6 启动完整性、异常退出标记

**`run-state.json`（`src/main/services/startup.ts`）：** `{ active: boolean, startedAt: number }`。成功打开并迁移数据库后：读取旧文件 → 记下 `previousActive`（用于异常退出提示）→ 原子写 `{active:true, startedAt:now}`。`app.on('will-quit')` 在数据库正常关闭后、且非恢复重启路径时原子写 `{active:false}`。第一次运行无文件时 `previousActive=false`；正常退出后下次 false；崩溃/强制结束留下 active=true，下次为异常退出。恢复备份重启前显式写 clean 标记，避免把它误报为异常退出。写标记失败只记日志、不阻止启动；启动失败时不覆盖旧标记（以免抹去上次异常退出事实）。

**启动顺序（`src/main/services/startup.ts` + `db/client.ts` 调整）：**

1. `configureUserDataDir` 之后、创建窗口前，确保 `backupsDir` 存在。
2. 若 `library.db` 存在：打开独立 SQLite 连接（不走 migrate）→ 设置 busy_timeout → `PRAGMA integrity_check` 必须返回 `ok`（否则 `INTEGRITY_FAILED`，不继续、不建新库）。
3. 用 `readMigrationFiles(migrationsFolder)` 与 `__drizzle_migrations` 的已应用记录判断是否存在待应用迁移；若有，按要求先创建/复用 `pre_migration` 备份，再做 Drizzle `migrate`。备份失败 → `PRE_MIGRATION_BACKUP_FAILED` 且不迁移；迁移异常→`MIGRATION_FAILED`；其余打开错误→`DB_OPEN_FAILED`。
4. 打开成功后读取旧 run-state 得 `recoveryNotice`，写 active；再创建窗口、注册 IPC；自动备份调度在数据库就绪后启动。
5. 任一失败：保留 `userDataDir` 与失败状态（`StartupFailure`），仍创建可显示错误页的窗口；`app:bootstrap` 返回 `{ok:false,error:{code:'STARTUP_FAILED',message}}`。`app:startupStatus` 返回 `{dataDir, backupsDir, failure:{code,title,message}|null}`，始终可用。错误页重试时渲染层再次调用 `bootstrap`，主进程重新执行完整 preflight（不要复用半打开句柄）。数据库未就绪时允许 `app:startupStatus`、`app:openDataDir`、`app:copyDataDirPath` 等窗口/路径通道；写业务通道拒绝。

**错误分类：** `StartupErrorCode = 'INTEGRITY_FAILED' | 'PRE_MIGRATION_BACKUP_FAILED' | 'MIGRATION_FAILED' | 'DB_OPEN_FAILED'`；每类有固定中文 `title` + 可读 `message`（不向前端输出堆栈）。`StartupFailure` 只放在独立状态通道，不混入普通 `Result` 的堆栈字段。

### 4.7 作品包

- **格式：** `.stardraft` ZIP（`fflate`）。两个期望条目：`manifest.json`（`{format:'stardraft-work-package',version:1,exportedAt,appVersion}`）与 `work.json`（`{title,genre,synopsis,targetWords,volumes:[{title,chapters:[{title,content:PmDoc}]}]}`）。`work.json` 不含快照、回收站、备份、统计、设置、内部 ID；不压缩或普通 deflate 均可（由 `fflate.zipSync` 生成）。`content` 经现有 `pmDocSchema` 校验；标题长度/目标字数用共享 work schema 约束。
- **导出：** 读取当前有效作品树与全部有效章正文，按卷/章顺序序列化；不包含回收站/快照。保存对话框默认 `{sanitizeWindowsFilename(work.title)}.stardraft`；原子写二进制；成功后使用与导出相同的完成态/`export:revealLast`。无章节的作品也可导出（空卷结构合法）。
- **导入：** 选择 `.stardraft` 文件后解压到内存，不落地解压；限制压缩文件 ≤20 MiB、解压总大小 ≤100 MiB、章节数 ≤5000、卷数 ≤500，且只允许这两个条目；校验失败或版本不支持→可读错误且不写任何数据。预览用 `WorkPackagePreview = { title, genre, synopsis, targetWords, volumeCount, chapterCount, wordCount }`，由解析后的内容重算字数。确认在一个事务内新建作品（新 UUID/标题/元信息）、按原顺序插入卷和章、计算每章 `word_count`、写入 `work_state`（若有章节则第一章），`created_at=updated_at=now`；**作为迁移导入，不修改 `daily_stats`（不把整本导入算成今天新写）**。同名允许、绝不覆盖已有作品。现有 `createWork` 的默认卷/章逻辑不可直接复用（会多建默认项），应新写 `importWorkPackage` 事务。
- 导入批次与 TXT/MD 相似：主进程保存 `batchId` + 解析后的作品数据，`workPackages:commit` 只提交批次 id；`cancel`/成功/失败清理。导出与导入 UI 状态由 design §十定义。

### 4.8 渲染层改动概览

- 新增组件：`HistoryDialog`、`RecycleBinDialog`、`ImportChaptersDialog`、`WorkPackagePreviewDialog`；扩展现有 `ExportDialog`（格式/作品信息）、`SettingsDialog`（数据安全标签、数据与关于文案）、`LibraryPage`（回收站/导入作品包/导出作品包/软删除文案）、`WorkspacePage`（历史入口、回收站入口、导入入口、软删除确认/刷新、快照恢复加载、今日与树刷新）。
- 新增 `useAppStore` 字段/方法：`backups` 可选本地 state、`refreshWorks` 已有；在 bootstrap 失败时读取 `app:startupStatus` 的 `failure`，展示完整性/迁移错误页。`BootstrapData` 增加 `recoveryNotice: 'unclean-exit' | null`。
- **保存前置：** 在 `WorkspacePage` 的 `withStructure` 及新入口（打开历史、导入提交、回收站恢复/永久删除、恢复快照）使用 `flush()`；失败时显示 v0.1 保存错误条并中止。设置中的备份恢复需要从 App 层触发 flush：增加一个仅渲染层的「活动草稿 flush 注册器」（例如 `activeDraftFlush` 模块/store，由 WorkspacePage 在挂载时注册、卸载时清除）；无工作台时视为已保存。成功 flush 后才调用 `backups:restore`。E2E 不依赖该注册器的内部实现，只测行为。
- 新对话框沿用 Radix Dialog/Tabs/menus；CSS 使用 v0.1 tokens，不新增主题。新增 4 个主区域入口的文字/图标见 design §四–§十。错误、忙碌、空态、确认焦点与 Esc 行为按 design §3/§5–§11 映射。
- 所有新的读取都通过 preload 命名方法，不暴露 `ipcRenderer`；Zod 校验在主进程进行。

---

## 五、IPC 与共享类型契约

所有 invoke 返回 `Result<T>`（除启动状态详情的预检路径也通过同一封装返回 `StartupStatus` 数据）。主进程继续用 `parseRequest(zodSchema, payload)`；新请求 schema 放 `src/shared/schemas.ts`，类型放 `types.ts`，channel 名放 `ipc.ts`，preload 只暴露业务方法。

| Channel | 请求 → 响应 | 说明 |
|---|---|---|
| `chapters:delete` / `volumes:delete` | `{id}` → `WorkTree` | 语义改为移入回收站；形状不变 |
| `works:delete` | `{workId}` → `null` | 语义改为移入回收站；列表后续刷新 |
| `chapters:saveDraft` | 原请求 → `SaveDraftResult` **新增** `autoSnapshot: {created:boolean; warning:string 或 null}` | 自动快照独立事务，不阻断保存 |
| `snapshots:list` | `{chapterId}` → `SnapshotMeta[]` | 不含正文 |
| `snapshots:get` | `{snapshotId}` → `SnapshotDetail` | 含 `content:PmDoc`，只读 |
| `snapshots:createManual` | `{chapterId,note?:string}` → `SnapshotMeta` | 由主进程读取当前已保存内容；renderer 先 flush |
| `snapshots:restore` | `{snapshotId}` → `SnapshotRestoreResult` | 含 `tree/chapter/today/preRestoreSnapshotId`；先建恢复前快照 |
| `trash:list` | `{}` → `TrashItem[]` | 全局、按 deleted_at 倒序 |
| `trash:restore` | `{itemType,itemId}` → `{today:TodayStats;workId:string;itemType}` | 父级无效时 `CONFLICT` |
| `trash:deleteForever` | `{itemType,itemId}` → `null` | 仅 deleted 行，物理删除；不写 daily |
| `trash:empty` | `{}` → `null` | 清空全部回收站条目 |
| `backups:list` | `{}` → `BackupSummary[]` | 从 backups 目录与 manifest 读取 |
| `backups:createManual` | `{}` → `BackupSummary` | 成功后新备份列表项，可刷新列表 |
| `backups:restore` | `{backupId}` → `null` | 成功后主进程重载/重启；失败返回错误；renderer 先 flush |
| `export:run` | `ExportRequest` → `ExportOutcome` | **替换** `export:txt`；TXT/Markdown/DOCX/EPUB |
| `export:revealLast` | `{}` → `null` | 打开最近成功导出（含作品包）所在文件夹 |
| `imports:pick` | `{}` → `{canceled:true}` 或 `{canceled:false,batchId,files:ImportFilePreview[]}` | 主进程打开多选文件对话框并解析 |
| `imports:commit` | `{batchId,volumeId,orderedClientIds:string[]}` → `{tree,today,importedChapterIds}` | 单事务；失败无半截 |
| `imports:cancel` | `{batchId}` → `null` | 清理内存批次 |
| `workPackages:export` | `{workId}` → `ExportOutcome` | `.stardraft` ZIP |
| `workPackages:pick` | `{}` → `{canceled:true}` 或 `{canceled:false,batchId,preview:WorkPackagePreview}` | 打开单文件并解析到内存 |
| `workPackages:commit` | `{batchId}` → `WorkSummary`（或 `{workId}`） | 新建作品，永不覆盖 |
| `workPackages:cancel` | `{batchId}` → `null` | 清理批次 |
| `app:startupStatus` | `{}` → `{dataDir,backupsDir,failure: StartupFailure}`（无失败时 `failure=null`） | 即使库未打开也可用；错误页/重试使用 |
| `app:bootstrap` | 原行为 + `BootstrapData` 新增 `recoveryNotice:'unclean-exit'`（无提示时为 null） | 库未就绪时返回 `STARTUP_FAILED`；重试会完整 preflight |

**新增/调整类型（主进程与 shared 同步）：**

- `SnapshotKind = 'auto'|'manual'|'pre_restore'`；`SnapshotMeta = {id,chapterId,kind,title,wordCount,note:string|null,createdAt}`；`SnapshotDetail = SnapshotMeta & {content:PmDoc}`；`SnapshotRestoreResult = {tree: WorkTree; chapter: ChapterContent; today: TodayStats; snapshotId:string; preRestoreSnapshotId:string}`。
- `TrashItemType = 'work'|'volume'|'chapter'`；`TrashItem = {itemType,itemId,displayName,workId,workTitle,deletedAt,wordCount,chapterCount,restoreBlockedBy: null | 'work' | 'volume'}`。`restoreBlockedBy` 只表示阻断恢复的父级类型，UI 映射为「请先恢复所属作品/卷」；`TrashRestoreResult` 如上表。
- `BackupKind`、`BackupSummary = {id,kind,createdAt,size,available,unavailableReason?:string}`。
- `ImportFilePreview = {clientId,fileName,path,title,wordCount,error?: {code:'read_failed'|'encoding'|'empty'|'too_large',message:string}}`；`ImportPickResult`、`ImportCommitRequest/Result` 如上表。
- `WorkPackagePreview` 与 `ExportFormat`/`ExportRequest` 如上；`ExportTxtRequest` 被通用 `ExportRequest` 替代，`exportTxt` preload 方法换成 `export.run`。
- `ErrorCode` 增加 `STARTUP_FAILED`（用于 bootstrap 失败）；快照/回收站/备份服务继续使用既有 `VALIDATION_FAILED`/`NOT_FOUND`/`CONFLICT`/`PERSISTENCE_FAILED`/`IO_FAILED`/`EXPORT_FAILED` 与可读中文消息。`app:startupStatus` 的 `StartupFailure` 为独立结构化状态（含 `code,title,message`），不要求放进通用 `Result` 错误。
- **preload API 形状：** `window.stardraft` 增加 `snapshots: {list,get,createManual,restore}`、`trash: {list,restore,deleteForever,empty}`、`backups: {list,createManual,restore}`、`imports: {pick,commit,cancel}`、`workPackages: {export,pick,commit,cancel}`；`exports.run(request)` 替换 `exports.exportTxt`；`app.startupStatus()`。所有入参用 Zod schema，禁止透传任意频道/路径。

**IPC 辅助：** 测试用 `InvokeDependencies` 扩展为可注入的对话框/路径函数：`exportWithDialog(request)`（按 format 保存）、`workPackageExportWithDialog`、`pickImportFiles`、`pickWorkPackage`、`restoreBackup`/`restartForRestore` 调度。非测试运行使用 Electron `dialog.showSaveDialog/showOpenDialog`；E2E 使用 `STARDRAFT_E2E=1` 的路径测试钩子替代真实对话框；测试进程的路径/故障注入绝不进入正常构建路径。

---

## 六、测试与质量门控

### 6.1 分层与范围

- **单元（`tests/unit/`）：** Markdown 序列化（标题/编号/卷标题/粗体/斜体/转义/空段/作品信息）；DOCX 生成的 ZIP 结构、核心 XML 文本/样式/元数据/中文；EPUB 的 entry 顺序/mimetype 存储方式/container/opf/nav/xhtml/转义；段级 LCS diff（相同、增删、块合并）；导入文本解码/换行/段落/字数/错误（BOM、非法 UTF-8、空文件、大小上限）；作品包 manifest/zip 校验；备份文件名/清单选择/过期与自动保留策略纯函数。
- **集成（`tests/integration/`，真实 SQLite 文件 + 服务）：**
  - v0.1→v0.2 迁移夹具：数据完整、新列/表/索引存在、迁移前备份存在且可用、重试不重复备份。
  - 软删除/恢复全部组合：章/卷/作品的嵌套 deleted 标记、父级在回收站时恢复被拒、空章节、最后一卷冲突、字数与今日新增正/负/跨日、同一天多次删除/恢复、永久删除/清空不二次扣减、快照级联清除。查询必须不泄露被隐藏的内容。
  - 快照：首次非空保存创建、10 分钟与 200 字阈值（注入 now）、相同内容不重复、30 份自动清理但 manual/pre_restore 保留、手动备注校验、恢复生成 pre_restore、恢复成功/失败回滚、字数与今日差额、失败快照不影响已保存正文。
  - 备份：创建成功/失败、mtime 变更判断与 24h、自动仅保留 10、手动/迁移前/恢复前不轮换、校验失败/损坏拒绝、pre_restore 创建与恢复成功结果、恢复失败保持当前库（用临时目录，不碰用户数据）。
  - 导出：四格式生成、范围/顺序/标题编号/元信息、校验失败、临时文件清理；真实文件写出与取消模拟。DOCX/EPUB 以拆包结果与关键 XML 证据断言。
  - 导入：读取/预览/批次、顺序调整传入、单事务全成/全败、目标卷校验、非法编码/空/超限、今日新增与字数；工作包导出→全新数据目录导入等值、重名不覆盖、坏包拒绝。
  - IPC：每个新通道经 `dispatchInvoke` 验证请求/返回/错误；app bootstrap 失败状态与重试；未就绪时允许的路径通道。
- **E2E（`tests/e2e/`，Playwright Electron，隔离 userData）：** 按 PRD §7.1 人工脚本的自动化版本：v0.1 数据升级后的首屏/迁移备份（可集成 + E2E fixture）；章节自动/手动快照→对比→恢复→用恢复前快照撤销；回收站删除/恢复/永久删除/清空危险确认；备份/恢复（含重启后的数据一致，必要时用测试钩子绕过文件对话框）；TXT/Markdown/DOCX/EPUB 导出及作品信息/范围；TXT/MD 导入预览与成功/失败；作品包导出→空库导入；异常退出提示与完整性失败页。至少每个 PRD 用户故事一条 E2E happy path；失败路径优先集成注入，关键界面失败仍 E2E。
- **故障注入（仅 `STARDRAFT_E2E=1`）：** 沿用 `failNextSave`/`failNextExport`/`setNextExportPath`，新增必要的 `setNextExportPath` 多格式复用、`setNextImportPaths`（绕过打开对话框）、`setNextWorkPackagePath`、`failNextBackup` 等最小钩子；生产/正常启动不挂载。备份恢复的重启路径可在 E2E 用主进程测试状态跳过 relaunch 后重启 fixture，或按真实 relaunch 验证。
- **命令与覆盖率：** 保持 `pnpm typecheck`、`lint`、`test`、`test:coverage`、`test:e2e`、`build`；`vitest.config.ts` 覆盖面加入新 `src/core/**`、`src/main/services/**`、`src/main/db/startup|client|repositories`（或新 startup 模块）及 IPC 新文件；门槛仍为行 ≥80%，目标 ≥95%。每次实现后记录到 `docs/v0.2/test-report.md`（测试通过后新建）。v0.1 的 `test-report.md` 保留为历史。
- **性能/兼容：** 备份/恢复/导出读取 500 章级作品应在合理时间完成，主进程导出不阻塞可感知的输入（考虑异步 Packer）；复制备份/恢复不占满 UI。真实 Word/WPS、标准 EPUB 阅读器打开验证作为人工验收项记录，自动化仅保证结构。

---

## 七、实现顺序（评审通过后）

1. **基础迁移与读路径：** schema + `drizzle/0001` + 启动 preflight/迁移前备份 + active 过滤/软删除基础 + 核心/集成测试；确认 v0.1 数据升级和现有 E2E 不回退。
2. **回收站：** 服务与 IPC + 今日/字数口径 + UI（列表/恢复/永久删除/清空/确认/Toast）及 E2E；同时改写删除确认与入口。
3. **快照：** `chapter_snapshots` 服务/自动捕获/保留/手动/恢复/diff core + 历史对话框与编辑区加载；更新 `saveDraft` 返回的最小附加字段。
4. **备份与启动保护：** BackupService、清单/调度/恢复协议、run-state、startupStatus、数据安全标签、异常提示条、完整性错误页与故障测试。
5. **导出：** 统一 ExportRequest + core 四个生成器 + docx/fflate 安装与锁文件 + 导出对话框扩展 + 文件写入/错误注入/E2E；验证打包态。
6. **导入/作品包：** 主进程批次、解析/校验、导入 UI、作品包导出/导入 UI/E2E。
7. **收尾：** 全量门控、文档同步（DATABASE/TECH_STACK/TEST_STANDARDS/INDEX/progress/test-report/release docs）、安装包重建与人工验收清单；版本号 0.2.0。任何阶段失败优先缩小该阶段的实现而非跳过事务/校验。

---

## 八、风险、约束与待确认点

| 风险/约束 | 应对 |
|---|---|
| 忘记过滤 `deleted_at` 导致回收站内容出现在字数/导出/树中 | 将 active 条件集中成共享 SQL 条件/helper；每个读路径加集成断言；测试嵌套删除组合 |
| 软删除后 `work_state`/sort_order/最后一卷约束失效 | 在同一事务显式清状态、按 active 重算 sort_order 与卷数；集成测试覆盖恢复/重排/删除交叉 |
| 自动保存与快照/备份并发冲突 | 自动快照独立事务且失败不阻断保存；备份用在线 API + 互斥队列；恢复前 flush、恢复期间 quiesce；测试注入失败验证回滚 |
| 备份恢复半途崩溃/覆盖当前库 | 先校验并完成 pre_restore 备份，再同目录 staging + 原子替换；失败回滚原库；重启路径走完整性检查；测试覆盖损坏/失败 |
| DOCX/EPUB 阅读器兼容/中文排版 | 纯 JS `docx` + 手写 EPUB 3 结构，ZIP/XML 严格转义；拆包自动化 + 真实 Word/WPS/阅读器人工验收；不承诺高级排版 |
| ZIP/导入恶意输入或超大文件 | 仅解析内存，限制条目/大小/章节数量，拒绝未知条目和 schema；不将包内容写入磁盘或执行 |
| 外部库进入打包态失败 | `externalizeDepsPlugin` 下验证 main 外部依赖被 electron-builder 收集；打包后启动 + DOCX/EPUB/作品包烟雾；失败时检查依赖打包列表 |
| 旧 v0.1 数据丢失或迁移前备份失败 | 先 integrity_check，pending 时 backup 成功才 migrate；失败状态明确、原库保持；用真实旧 schema 夹具测试 |
| 自动备份在数据未变时空转/重复 | 以最新 auto 时间与 DB/WAL mtime 判定；24h 且变化才跑；互斥队列和测试可注入 now |
| 备份目录无限增长（手动/迁移/恢复前） | PRD 取舍：自动仅 10 份，手动/其他不自动删；数据安全标签展示列表，用户可自行清理数据目录（本版不提供删除备份 UI），接受范围 |

**需要在 tech 评审时确认的取舍（已反映为可实现规则）：**

- 作品包导入视为迁移，不写 `daily_stats`（PRD 只把 TXT/MD 导入列为今日新增来源）。
- 自动备份的「有数据变更」以 DB/WAL mtime 与最近自动备份时间判定；无 auto 且已有数据时会在启动后创建首份。
- Markdown 导入按纯文本/段落处理，不解析 Markdown 强调/标题语法（PRD 明确不保证富文本往返）。
- `.stardraft` 作品包与 EPUB 使用 ZIP 容器（`fflate`）；DOCX 使用 `docx` 生成，不引入 Pandoc/Office。
- 恢复备份后调用 `app.relaunch()` 重启；恢复成功后会先写干净退出标记。

---

## 九、TECH_STACK 与文档同步（评审通过后执行）

- 在 `docs/specs/TECH_STACK.md` §2 增加 `docx 9.18.0`、`fflate 0.8.4`（主进程），§3 把 DOCX/EPUB/Markdown 选型从 TBD 标为已解决（Markdown 不引入解析库）；§4 增加 2026-12-19 的决策记录（候选、结论、许可证/纯 JS/无外部进程/验证方式）；`docs/v0.1/tech.md` 是历史基线，不回写其版本数据。
- 实现后更新 `docs/DATABASE.md`（deleted_at、chapter_snapshots、备份文件/ run-state 文件说明）、`docs/specs/TEST_STANDARDS.md`（如需要补 v0.2 测试范围）、`docs/INDEX.md`、`docs/misc/progress.md`、`docs/misc/task-plan.md`、`docs/ARCHITECTURE.md` 对应状态与 `docs/v0.2/test-report.md`（实现时创建）。新增的 `test-cases.md` 在编码前按本方案 §6 生成。
- 版本号在实现收尾（至少打包验证前）改为 `0.2.0`；未发布前不得把本版标记为已验收。

---

## 评审

**状态：** 已确认 — 2026-12-19，Rimon 在对话中回复「v0.2 tech 通过」。确认范围：§二依赖选型（`docx@9.18.0` + `fflate@0.8.4`，Markdown/diff 不引库）、§三数据模型/迁移前备份、§四恢复与快照/备份事务口径、§六测试范围。确认后同步 TECH_STACK、安装依赖并进入 v0.2 测试设计与实现。
