# v0.5 技术方案 — 素材与检查

> 星尘手稿（Stardraft）· 素材库、起名器、开书模板、发布前检查与写作统计

**版本：** v0.5  
**更新：** 2026-12-19  
**阶段：** Stage 3 — 技术方案  
**状态：** 已确认（2026-12-19，Rimon）

**输入：** [v0.5 PRD](./prd.md) · [v0.5 交互与界面设计](./design.md) · [v0.4 tech](../v0.4/tech.md) · [ARCHITECTURE](../../ARCHITECTURE.md) · [DATABASE](../../DATABASE.md) · [TECH_STACK](../../specs/TECH_STACK.md)

> 本方案只实现已确认的 v0.5 PRD 与 design，不扩大可见范围。数据库、文件、系统对话框与长任务只由 Electron 主进程操作；渲染进程继续只通过 preload 白名单 IPC 访问。v0.1–v0.4 的自动保存、快照、回收站、备份、导入导出、搜索、设定库、情节线等行为必须保留。**v0.5 不新增运行/开发依赖，不引入网络请求，不改全文检索索引范围。**

---

## 一、目标与不可变约束

1. **实现边界：** 新材料库/起名器/模板/发布前检查/统计/每日目标历史严格按 [PRD](./prd.md) §二与 [design](./design.md)。不实现错别字检查、AI、云端、整书自动检查队列、自动修复、按作品统计、自定义模板或额外导出。
2. **唯一写入者：** 素材、自定义词、每日目标历史、模板创建的数据写入均在主进程 services + SQLite 事务内；渲染层不写 SQLite、不直接读写文件、不拼 IPC 原始通道。
3. **事务与失败回滚：** 创建/更新素材及标签、模板创建作品、目标修改+历史写入、词库导入合并必须事务化；失败保留旧数据与表单输入。读取/检查/统计不改变任何数据。
4. **主界面不动：** 保留现有 Writing/Tiptap 文档模型、自动保存 800ms/5s 规则、目录、视图栏、搜索、设定库、快扫、导出和回收站。新增以独立组件挂接。
5. **离线与零依赖：** 名称库、模板、基础敏感词为随包内置静态数据；匹配器、姓名生成、日期/统计均为 `src/core` 纯 TypeScript；不新增第三方包或原生模块。
6. **门控：** 本文件评审通过前不写业务代码、不写迁移、不升级 `package.json` 版本。实现时版本随代码变为 `0.5.0`（版本号及 release 文档在 Stage 4/5 更新）。

---

## 二、依赖、平台与静态数据决策

| 项 | 决策 |
|---|---|
| Electron / Node / SQLite / Drizzle / Zod | 沿用 v0.4 锁定版本，不升级 |
| TipTap | 沿用 3.35.2，用已有 `insertContentAt` / 事务/undo 机制；不改编辑扩展或文档格式 |
| 名称生成 | `src/core/name-generator.ts` 纯 TS；生产渲染层用浏览器 Web Crypto `crypto.getRandomValues` 生成随机整数，测试注入可重现的 `randomInt`；不新增 faker/姓名库依赖 |
| 敏感词匹配 | `src/core/preflight.ts` 内自研确定性 Aho–Corasick 多模式匹配（纯 TS，约 100–150 行）+ 显式标点规则；数据库规模 10,000 词，不依赖正则拼接或外部服务 |
| 内置数据 | `src/core/name-data.ts`、`src/core/work-templates.ts`、`src/core/builtin-sensitive-words.ts`；只含本项目建设性整理的中文姓氏/名字、题材骨架与基础词表。来源和许可在 [TECH_STACK](../../specs/TECH_STACK.md) 决策记录中说明；不复制来源不明词库 |
| 本地日期 | 复用 `src/core/local-day.ts` 的 `localDayKey(nowMs)`；纯日期加减用 UTC 构造的日历运算避免 DST 漂移 |
| 剪贴板 | 渲染层复用现有浏览器 Clipboard 写入方式（复制姓名/整批）；无新 IPC、不写正文 |
| 新依赖 | **0 个运行依赖、0 个开发依赖**。若实现中发现必须新增，先回 TECH_STACK 决策，不静默引入 |

> 错别字检查：v0.5 PRD 明确不做；[TECH_STACK](../../specs/TECH_STACK.md) 中该项 TBD 在 tech 确认后的实现阶段标记为延后候选，不因它阻塞 v0.5。

---

## 三、数据模型与迁移

新增 **4 张普通表**（无 FTS、无回收站软删除列；除 `material_tags` 外均为应用级全局）。所有 id 用 `randomUUID()`；时间：`created_at`/`updated_at` 为 UTC 毫秒，`daily_goal_history.day` 与 `daily_stats.day` 一样是本地日 `YYYY-MM-DD`。

### 3.1 素材库：`materials`、`material_tags`

**`materials`（应用级素材条目）**

| 字段 | 类型/约束 | 说明 |
|---|---|---|
| `id` | TEXT PK NOT NULL | UUID |
| `title` | TEXT NOT NULL；`length(trim(title)) BETWEEN 1 AND 100` | 去首尾空白后展示/保存 |
| `body` | TEXT NOT NULL；`length(trim(body)) BETWEEN 1 AND 5000` | 纯文本保留 `\n`，渲染只读为纯文本；业务校验裁剪后保存 |
| `source` | TEXT NOT NULL DEFAULT `''`；`length(source) <= 200` | 单行；UI 输入为 input |
| `created_at` | INTEGER NOT NULL | 创建时刻 |
| `updated_at` | INTEGER NOT NULL | 保存/更新时刻；列表默认 `updated_at DESC, id DESC` |

- 索引：`idx_materials_updated_at (updated_at, id)`。正文/关键词过滤在服务层做（见 §5.1），不建 FTS 索引。
- 业务 Zod 约束与 DB CHECK 双重防护。正文/标题/来源字符上限按 Unicode 码点计数；标签按去首尾空白后原文。

**`material_tags`（素材标签，有序）**

| 字段 | 类型/约束 | 说明 |
|---|---|---|
| `material_id` | TEXT NOT NULL REFERENCES `materials(id)` ON DELETE CASCADE | 删除素材自动清标签 |
| `tag` | TEXT NOT NULL；`length(trim(tag)) BETWEEN 1 AND 20` | 去空白后保存 |
| `sort_order` | INTEGER NOT NULL CHECK `>= 0` | 按作者输入顺序 0..n−1 |

- 主键 `(material_id, tag)` 防重复；索引 `idx_material_tags_tag (tag, material_id)` 支持按标签过滤；最多 10 个由 Zod/service 校验。
- 无 `work_id`、无软删除、无外键到 works；删除作品/章节不影响素材；删除素材不影响作品/正文。

### 3.2 自定义敏感词：`custom_sensitive_terms`

| 字段 | 类型/约束 | 说明 |
|---|---|---|
| `term_key` | TEXT PRIMARY KEY NOT NULL | 规范化 key：去首尾空白、Unicode 小写（`toLowerCase()` 或等价确定性折叠；仅用于去重/匹配索引） |
| `term` | TEXT NOT NULL；`length(trim(term)) BETWEEN 1 AND 32`，不含 `\r`/`\n` | 展示的原始文本 |
| `created_at` | INTEGER NOT NULL | 添加/首次导入时间；列表按 created_at ASC, term_key ASC |

- 重复判定：规范化 `term_key` 相同即重复（拉丁大小写不同视为重复）；不同中文/空格形态按原文 key。保存时不允许空串/换行。
- 内置词表不入库、不可编辑；每次检查以 `内置 ∪ 自定义` 去重后构造匹配器。表无更新/软删除列；移除即物理删除该自定义词。

### 3.3 每日目标历史：`daily_goal_history`

采用**生效日快照**（每次变更只在当天落一条；未来无排程）。同一天多次改覆盖当天行。

| 字段 | 类型/约束 | 说明 |
|---|---|---|
| `day` | TEXT PRIMARY KEY NOT NULL；`day` 为 `YYYY-MM-DD` 本地日，业务校验格式 | 生效日 |
| `goal` | INTEGER NULL；CHECK `goal IS NULL OR goal > 0` | 当日生效目标；`NULL` 表示从该日起无目标 |
| `updated_at` | INTEGER NOT NULL | 最近一次写该行时间 |

- 例：12-19 设 500 → row(12-19,500)；12-20 改 1000 → row(12-20,1000)；12-19 仍是 500；12-21 清空 → row(12-21,NULL)。查询生效目标：取 `day <= D` 的最大 `day` 行的 `goal`，无行时为无目标。
- **历史起点标记：** 现有 `settings` 表新增内部键 `dailyGoalHistoryStartDay`（JSON string，如 `"2026-12-19"`）；不加入面向用户的 SettingsDto 必要字段，也不参与主题/排版。它记录 v0.5 开始记录目标历史的本地日。
- 读取规则（纯函数 `resolveGoalForDay(day, startDay, rows)`）：`day < startDay` → `unrecorded`（未记录目标）；`day >= startDay` 且截至该日无快照/值为 NULL → `unset`（未设置目标）；否则 `set` with 目标值。即使设置日当天目标为 null，也会写入 `(day, null)` 行（创建/升级初始化/清除目标都如此），使起点后的第一天就有明确快照。
- v0.4 及更早日期无历史快照：**不补造、不追认达标**。v0.1–v0.4 的 `daily_stats` 原表原样保留，只作为统计的日净增真源。

### 3.4 迁移、升级种子与生命周期

- **迁移：** 新增 Drizzle 正向迁移 `drizzle/0005_v05_tools.sql`（由 `pnpm db:generate` 生成，不手写 DDL 绕过）；只创建以上四表/索引/CHECK，无数据回填。迁移前完整性检查、迁移前备份、失败阻止启动沿用 v0.2 启动链。迁移不修改 `daily_stats`、作品、卷章、设定、快照、回收站等。
- **首次初始化目标历史：** 迁移只建结构。主进程启动完成迁移后、创建窗口/返回 bootstrap 前调用 `ensureDailyGoalHistoryInitialized(db, nowMs)`（幂等、事务）：
  1. 读取 `settings.dailyGoalHistoryStartDay`；已存在 → 什么都不做（包括用户已清空 goal 的情况，不能凭当前 null 重置）；
  2. 不存在 → `day = localDayKey(nowMs)`；读当前 `settings.dailyGoal`（缺失/非法按 null）；写 `(day, goal)`（ON CONFLICT update，仅当 mark 缺失的首次）并把 `dailyGoalHistoryStartDay = day` 写入同一事务；返回当日 day。
  该路径适用于全新 v0.5 空库、v0.4→v0.5 迁移库、恢复 v0.4 旧备份后的启动；恢复 v0.5 备份时标记已存在，不重 seed。初始化前若 `settings.setDailyGoal` 被调用（测试/极端时序），`setDailyGoal` 在自己的事务内先调用同一 ensure 逻辑再写新目标。
- **设置目标事务：** `setDailyGoal(db,dailyGoal,nowMs)` 在一个事务里：ensure initialized → upsert `settings['dailyGoal']` → `localDayKey(nowMs)` 的 `daily_goal_history` upsert（更新 goal/updatedAt）。历史日期行永不因后续修改而更新。返回仍为 `{dailyGoal}`（API 兼容）；`getSettings` 继续只返回当前设置。
- **不改变其他表：** 目标/素材/词库/模板创建不写 `daily_stats`（模板创建的章节 `word_count=0`，不写日统计）；不生成快照（空章节不满足非空快照条件）；不修改 `works.updated_at` 以外的既有语义（模板创建新作品除外）。
- **备份恢复：** 现有备份为本地 SQLite 完整数据库快照，四新表与标记随数据库自动纳入；恢复流程不变。恢复旧 v0.4 库后按上面的首次初始化处理；恢复 v0.5 备份直接保留历史。实现时在备份/恢复集成测试用真实临时 DB 验证新表随备份回来且旧备份升级正确。`DATABASE.md` 在实现时登记新表、字段、索引与归属。

---

## 四、纯核心模块与算法（`src/core/`）

### 4.1 日期与统计核心：`writing-stats.ts`

纯 TypeScript 接收 `nowMs`、`anchorDay`、`dailyStats: {day, wordsDelta}[]`、`goalHistory: {day, goal}[]`、`historyStartDay`，输出 `WritingStatsView`；不做 IO。日期工具：`addDays(day,n)`、`weekday(day)`、`daysInMonth(year,month)`、`weekStart(day)`（周一）、`monthStart(day)`、`monthEnd(day)`，均用 `Date.UTC` 的年月日整数运算/日历表格，避免本地 DST 影响。

**口径实现：**

- `delta(day) = dailyStats.find(day)` 或 0；`sumDays(start,end) = Σ delta`（闭区间含两端，不 clamp）。当前周/月 `effectiveEnd = min(periodEnd, today)`；历史周期使用完整边界。`today = localDayKey(nowMs)`；`anchorDay` 为空取 today，若格式非法/未来日 → 返回校验错误（IPC `VALIDATION_FAILED`）。
- `overview.todayDelta = delta(today)`；`currentWeekNet = sumDays(weekStart(today),today)`；`currentMonthNet = sumDays(monthStart(today),today)`。
- **连续写作天数：**
  ```text
  if delta(today) > 0: cursor = today
  else: cursor = addDays(today, -1)
  count = 0
  while delta(cursor) > 0: count += 1; cursor = addDays(cursor, -1)
  ```
  返回 `streakDays=count`，并标记 `countingFromYesterday = delta(today)<=0 && count>0`。不使用未保存输入；日期缺口即停止。历史 `daily_stats` 行缺失视为 delta=0。
- **周期汇总：** 对所选 `anchorDay`：
  - `day`：`delta(day)`；
  - `week`：`start=weekStart(day), end=min(addDays(start,6),today), net=sumDays(start,end), elapsedDays=天数差+1`；
  - `month`：`start=YYYY-MM-01,end=min(monthEnd,today), net=sum, elapsedDays=天数差+1`；
  - `averagePerDay = net / elapsedDays`（仅两个周期；浮点按 JS number 返回，UI 按 design 格式化，绝不改原始 net）。
  若 anchor 为今天，与概览同值；若过去则取过去周期完整长度自动成立。
- **目标完成：** 用 `resolveGoalForDay` 对区间内每个 `d`（周期 start..end）判定：`goalStatus==='set'` 计入 `goalDays`；其中 `delta(d) >= goal` 计 `achievedDays`；`unrecorded` 不计分母也不计达标。Return `goalStatus`, `goalSet`, `achieved` for selected day; week/month `goalDays/achievedDays`。当前周期只需计到 today；未来日不参与。
- **月历 DTO：** `calendar = {year,month,days:[{day, delta, goalStatus, goal, achieved, isToday}]}` 包含该自然月 1..last 的每天（未来日 `delta:0`，`isFuture:true`，无达标判断）；UI 自行用 `weekday(monthStart)` 排空格。选中的 `anchorDay` 是月历中某日。当前在今天之后的日期不可被选择（主进程对 `anchorDay > today` 拒绝）。
- 所有统计函数无写入/无副作用；主进程读取 errors 交给既有 Result 包装，不以空数组掩盖读取失败。

### 4.2 敏感词与格式检测：`preflight.ts`

导出纯函数：`normalizeTerm(term)`、`compileLexicon(terms)`、`scanSensitive(text, matcher)`、`scanPunctuation(text)`、`buildCheckReport(chapters, lexicon)`（可由主进程分章调用）。

- **词条规范化：** `term.trim()`、折叠大小写（`toLowerCase()`）生成 key；先按去空后1..32字符校验；空行忽略。内置与自定义合并时用规范化 key 去重；同 key 以自定义展示原词优先（结果中的 `term` 用作者自定义文本），同一 `[start,end)` 命中只报一次。构造 Aho–Corasick 失败链/输出表；扫描输入 `docToText(doc)`（段落已用 `\n` 连接）返回 `{offset,length,term}` 全部非空匹配（含重叠：每个结束位置沿失败链输出 pattern）。拉丁 fold 若可能改变码元长度时逐字符映射并保序；当前内置/常用中文与 ASCII 拉丁应保持 offset 对应原文字符串，测试覆盖。
- **异常标点规则（v0.5 固定）：**
  1. `duplicate-punctuation`：同一段连续两个及以上相同的中文句读号 `[。，、；：]`，如 `。。`、`，，`；一个匹配范围包含整个连续串。**不**把 `……`（U+2026）、`——`（U+2014）、`！！`、`？？` 当异常。
  2. `halfwidth-punctuation`：半角 `, . ; : ? !` 任一侧紧邻汉字（`\p{Script=Han}`）时报告该标点（连续半角标点串合并为一个范围）；`3.14`、英文句子 `Hello, world` 不命中。
  实现用线性扫描或带 `u` 的正则；规则有固定正反例单测，不加入语义猜测。扫描范围 `docToText`；不跨段匹配（正则不含 `\n`，匹配内容仅标点/邻字检查）。
- **结果结构：**
  - `sensitive`: `{type:'sensitive', chapterId, chapterTitle, term, offset, length, snippet:{before,match,after}, from, to}`（`makeSearchSnippet` 可复用为上下文；`from/to` 用 `proseMirrorRangeForTextOffset(doc,offset,length)` 得出，预期非空；若跨段落无法表示则回退整段提示且不自动选）。
  - `empty_chapter`: `{type:'empty_chapter', chapterId, chapterTitle}`（用已保存 `word_count===0`）。
  - `duplicate_title`: `{type:'duplicate_title', chapterId, chapterTitle, otherChapterTitles:string[], groupTitle:string}`（标题 trimmed 后精确比较；同组每个章节各一条，`otherChapterTitles` 列出同组其他标题；点击打开该章）。
  - `punctuation`: `{type:'punctuation', chapterId, chapterTitle, rule:'duplicate-punctuation'|'halfwidth-punctuation', offset,length,snippet,from,to}`。
- **顺序/计数：** 章节按现有卷/章 `sort_order` 与有效状态排列，段内按 offset 升序、再类型固定顺序（empty→duplicate→sensitive→punctuation）；报告 `counts` 分别统计四类；`totalChapters` 为有效章节数；`checkedAt=nowMs`。结果不含正文全文，只含短上下文。
- 标准词表只用于匹配；不进行词形还原/同音/繁简转换/拼音/语义。规则大小写/规范化细节在实现时与单测锁定。

### 4.3 姓名生成：`name-generator.ts` + `name-data.ts`

- `NameGender='male'|'female'|'neutral'` 数据标签；前台选项 `'any'|'male'|'female'`。`NameStyle='ancient'|'modern'`；前台 `'any'|'ancient'|'modern'`。
- 数据：`SURNAMES: string[]`（含单姓与常见复姓，至少约100项，人工整理常用汉字）与 `GIVEN_NAMES: {ancient:{male:[],female:[],neutral:[]}, modern:{...}}`，每组词条为1–2汉字的名字（至少足够产出10唯一组合；按每性别/风格组合均有若干十以上）。`neutral` 可在任一性别选择中使用；同风格合并。生成完整姓名一律 `surname+given`。数据 license/出处写入 TECH_STACK 与模块注释（自制/通用事实性姓名用字，不复制第三方数据库）。
- `generateNames({gender,style,count:10,randomInt})`：候选池=筛选后姓氏×可用给定名字（或采样组合）；使用无偏 `randomInt(n)` 做部分 Fisher–Yates 抽取（不重复下标），返回正好10个、Set(fullName).size===10；所有组合池必须足够（构建时/单测验证）。若随机函数异常或池不足，抛错由容器显示错误；不在 API 上暴露可配置 count（本版固定10）。生产 `randomInt` 用浏览器 `crypto.getRandomValues` 无偏映射；测试传固定序列。
- 返回 `GeneratedName {name, surname, givenName, gender, style}`（gender/style 为数据标签，可供展示/收藏 source 用）。`name-generator` 不导入 Node/Electron；UI 可同步调用。

### 4.4 开书模板数据：`work-templates.ts`

- `WorkTemplateId = 'eastern-fantasy' | 'urban-mystery' | 'western-fantasy'`；`WORK_TEMPLATES: WorkTemplate[]` 为共享纯数据与类型，主进程和渲染层均可导入。
- 数据形状：
  ```text
  interface WorkTemplate {
    id; name; tagline; genre;
    workOutline: string;
    volumes: { title; chapters: { title; outline? }[] }[]; // 每套2卷×3章；正文不包含
    settingSeeds: { type: SettingEntityType; name; aliases?: string[]; tags?: string[]; summary: string; details: string }[]; // 5项：五类各一
  }
  ```
  每套 name/tagline 与 design §7.1 对应；章节正文由数据库默认 `EMPTY_DOC_JSON`、wordCount=0；不包含关系/时间线/章节关联。所有标题≤100、摘要≤500、标签≤20等符合 v0.4 字段约束；说明文案在模块/预览中可读。`getWorkTemplate(id)` 返回只读 lookup。

### 4.5 素材纯文本转段落：`material-insert.ts`（core）

- `plainTextToParagraphs(text)`：统一 `\r\n`/`\r`→`\n`，按 `\n` 拆行；每行 `{type:'paragraph', content: line.length ? [{type:'text',text:line}] : []}`；不生成 Markdown/HTML/代码块/列表，不丢空行。
- `insertMaterialAtRange(editor, range, body)` 放渲染层 helper：`editor.chain().focus().insertContentAt(range, blocks, {updateSelection:true}).run()`；前校验 range 在当前文档可表示，调用前后 doc 大小/选择检查；返回 `{ok:true}`或错误文本。单次 TipTap 事务→单个 undo 组。若 range 有选区则替换。成功后光标由 Tiptap 放到插入内容末尾；`onUpdate` 触发现有 save controller（不另写 DB）。

---

## 五、主进程服务与事务

### 5.1 `materialsService`（新 `src/main/services/materials.ts`）

- `listMaterials(db,{query?,tag?})`：读全库材料（含 tags，按 updated_at DESC,id DESC）→ 服务层组合过滤。关键词先 `trim()`；空视为不筛选；在 title/body/source/各 tag 做 Unicode 大小写不敏感（拉丁）字面子串；建议把整体 trimmed query 当子串以符合「字面子串」。`tag` 为 trim 精确匹配（区分原文）。结果返回摘要，不返回完整 body；同时返回所有现有唯一标签（用于下拉，独立于过滤，按字面排序）。标签筛选和关键词 AND。无跨作品过滤（全局）。
- 摘要 `excerpt`: body 合并空白后截取前约120字符（仅显示）；详情 `getMaterial` 返回完整 title/body/tags/source/createdAt/updatedAt，缺失 notFound。
- `createMaterial`: 输入 title/body/tags/source 经 Zod 再规范化（trim title/body；tags trim、保序、去重、>10拒绝；source trim、单行）；uuid/timestamps；事务 insert material + tags(sortOrder)。返回完整 Material。
- `updateMaterial`: 事务确认存在、update title/body/source/updatedAt=now、先删旧 tags 再 insert 新（保持顺序）。`createdAt`不变。返回详情。
- `deleteMaterial`: 事务/语句按 id 删除（FK 清 tags）；不存在 notFound 或幂等 false；返回 `{id}`。不碰其他表。
- 均 `asPersistence` 包装数据库错误成安全结果；不写 settings/daily_stats/search queue/snapshots。
- 取数开销 ≤约1000条/5MB 内存；关键字过滤在 TS 的实现让匹配语义可测、避免 SQL LIKE 的 `_`/`%` 转义差异。

### 5.2 `preflightService`（新 `src/main/services/preflight.ts`）

- **词库 CRUD：** `listCustomTerms` SELECT 排序返回 `CustomTerm[]`；`addCustomTerm(term,now)` trim/规范+validate → normalization key；事务 insert or ignore → 返回 `{outcome:'added'|'duplicate', term}`；`removeCustomTerm(termKey)` DELETE → `{removed:boolean}`。不走回收站、不改其他表。
- **TXT 导入：** 主进程用 Electron `dialog.showOpenDialog` 让用户选择 `.txt`（filter + property openFile，取消返回 `{canceled:true}`）；用 `fs.promises.readFile` + `new TextDecoder('utf-8',{fatal:true}).decode`（去 BOM）→ 按 `/\r?\n/u` 拆行→每行 trim→空行忽略→记 `skippedTooLong` 超过32字符行→规范 key 去重→事务批量 `INSERT ... ON CONFLICT DO NOTHING`，按实际插入数 `added`，已在库或文件内重复计 `duplicates`。返回 `{canceled:false, added, duplicates, skippedTooLong}`；读取/解码失败/没有任何非空合法行（可导入数0且无重复/超长）→ 可读错误、不开启事务或回滚，现有词库不变；只有重复/超长时返回成功汇总（added 可0）。文件安全上限（例如 2 MiB）超限失败且不改库，错误文案说明。不向渲染传递路径或内容给外部。
- **检查任务：**
  - `startCheck(db,workId,nowMs)`：校验 work 有效；读取该作品当前有效卷/章（按目录顺序），解析 contentJson/word_count；同步返回 `{jobId,totalChapters}` 并启动后台异步扫描（`setImmediate`/微任务分章让出事件循环）。任务状态存主进程内存 Map `jobId → {senderId?,state,cancelRequested,report?}`；不持久化。
  - 扫描：每章生成 `docToText`、扫描 sensitive（合并内置与自定义一次编译 matcher；无自定义也要内置）与 punctuation；empty/duplicate 在检查开始时用章元数据/标题分组产生。逐章把结果聚合；更新 `scannedChapters`。每约 10–25ms/每章让出事件循环。
  - `getCheck(jobId)`：返回 `{status:'running',scanned,totalChapters}` 或 `{status:'completed',report}` / `{status:'cancelled',scanned}` / `{status:'failed',message}`。完成后保留报告直到下次 start/cancel 或短 TTL（建议 60s）；无效/过期 jobId → notFound，UI 重新开始并提示。每个窗口同时只保留一个活动任务：新 start 自动取消旧任务，旧状态变 cancelled；`cancelCheck(jobId)` 置取消标记，扫描下一让出点立即结束，返回 `{cancelled:true}`。窗口销毁/应用退出清空 Map；不阻塞数据库关闭。
  - `report` 类型和排序见 §4.2。`nowMs` 为 started/completed time（checkedAt）。**不写任何表**；不修改正文。需要排序使用卷/章 sortOrder + id 稳定 tie；回收站/软删除章节/卷不参与。
- **保存边界：** 检查前 flush 属渲染层工作（与现有 controller 一致）；主进程只读已保存数据，不负责 flush。若任务读取时 DB 被其他操作改动（仅 UI模态阻止编辑，程序性保存可能仍发生），报告只是开始扫描时的已读取数据快照；下次重新检查。

### 5.3 `writingStatsService` 与 `settings.ts`

- 新增 `src/main/services/writingStats.ts`：`getWritingStats(db,anchorDay|null,nowMs)` 只读查询 `dailyStats`（全表或相关范围；建议全表≤约3年）和 `daily_goal_history`、Settings 的内部 start marker，调用纯核心 `buildWritingStatsView` 返回 DTO。启动阶段已负责 ensure；若运行时仍缺少 marker，只读统计返回可读错误，不在读取路径写库。
- 修改 `settings.ts`：增加 internal key `dailyGoalHistoryStartDay`（不放到 SettingsDto 的 theme/typography/dailyGoal 返回，避免暴露 UI 设置）。`ensureDailyGoalHistoryInitialized` 新函数；`setDailyGoal` 改为单事务写 current setting + history + ensure。返回签名与 `getSettings` DTO 不变，既有调用/测试不破坏。
- `startup.ts`（或打开 DB 的启动流程）在迁移完成后调用 `ensureDailyGoalHistoryInitialized(db, nowMs)`，失败按启动/持久化错误处理，不静默继续显示错误历史。recovery restore旧 DB 后也要在下一步初始化。

### 5.4 模板创建：`workTemplatesService` 或 `works.ts`

- 在 `src/main/services/works.ts` 保留现有 `createWork`（空白作品路径完全不变）；新增 `createWorkFromTemplate(db,input,templateId,nowMs)`。或抽内部 common `insertWorkScaffold` 避免重复，事务内：
  1. 校验 `getWorkTemplate(templateId)`，未知抛校验错误；`WorkInput` 已 Zod 校验。
  2. 生成 workId；insert `works`（原字段来自 input，`outline=template.workOutline`、title/genre/synopsis/targetWords 来自 input，时间 now，deletedAt null）；不覆盖表单输入。
  3. 依次 insert `volumes`（sortOrder 0..；title 来自模板），每卷 insert `chapters`（sortOrder0.., contentJson `EMPTY_DOC_JSON`, wordCount0,status default draft,outline 可为`''`或模板可选）, 收集 firstChapterId；insert workState(lastChapterId=第一卷第1章)；`markWorkSearchDirty(tx, workId)`（让新建的章节标题/大纲被现有索引读取；不自定义 FTS 表）。
  4. 每个 settingSeed 生成 uuid，按 `settingLibrary.createEntity` 相同的规范写 `setting_entities`（type/name/summary/details/now)+别名/标签子表（sortOrder）；不写关系/章节关联/时间线。可用内部 `normalizeAliases/normalizeTags` 或抽取共用纯函数，保证 v0.4 校验。
  5. 事务提交后 `getWorkTree(db,workId)` 返回；读取失败按现有 notFound。
- 不写 `dailyStats`/snapshots；不更新其他作品；新作品 `workState` active 第一章节。若任一步抛错事务回滚、无 work 残留；IPC 返回 Result 错误，UI 保留输入。
- 新增 IPC `works:createFromTemplate`，不改变旧 `works:create` payload/返回值；`WorkFormDialog` 只在模板非空用新 API，空模板继续旧 API。
- 模板数据改动/增加由代码审阅；类型校验确保三套常量符合计数；不在数据库存模板表。

### 5.5 全局资源与既有生命周期

- 素材/词库/目标历史为应用级表，不挂 `work_id`：作品软删/恢复/永久删与卷章回收站不触碰它们；模板创建的新作品删除时按原规则删该作品数据（包括模板设定等），不影响全局资源。
- `workPackages.ts` v1/v2/v3 解析与导出格式保持原样；不加入素材/词库/目标历史；模板创建的作品就是普通作品（设定实体等随 v3 包已有字段）。全局资源通过完整本地备份迁移。
- 快照仅标题/正文/字数；目标/素材/词库/统计不影响；快照恢复仍会照既有规则更新 `daily_stats`，统计面板读取该变化；不改历史目标。
- 搜索队列/索引不新增用途：素材/词库/目标历史/检查结果不入索引；已插入正文自然由现有保存路径触发索引。模板创建的 `markWorkSearchDirty` 与普通新作品一致。
- 任何新 IPC 都要经过 `register.ts` 的 INVOKE_CHANNELS 白名单、`handlers.ts` 的 Zod parseRequest、可信 sender 检查；不暴露原始 `ipcRenderer`。

---

## 六、IPC、共享类型与 preload 契约

全部新 request channel 均为 `ipcMain.handle` → `Result<T>`，加入 `INVOKE_CHANNELS`；错误用现有 `notFound/conflict/validation` envelope。名称如下（以最终 `src/shared/ipc.ts` 常量为准）：

| Channel（建议） | 请求（Zod） | 成功响应 | 主要语义 |
|---|---|---|---|
| `materials:list` | `{query?: string, tag?: string \| null}` | `{items: MaterialSummary[], total:number, tags:string[]}` | 全局过滤/计数/全部标签；`query` trim≤200、tag≤20 |
| `materials:get` | `{id: id}` | `Material` | 详情含完整正文/标签/来源 |
| `materials:create` | `MaterialInput` | `Material` | title1–100/body1–5000/source≤200/tags≤10 each1–20 |
| `materials:update` | `{id, input: MaterialInput}` | `Material` | 同上，updatedAt=now |
| `materials:delete` | `{id}` | `{id}` | 硬删除+标签级联 |
| `preflight:listCustomTerms` | `{}` | `CustomTerm[]` | `{termKey, term, createdAt}` |
| `preflight:addCustomTerm` | `{term: string}` | `{outcome:'added'\|'duplicate', term: CustomTerm}` | 校验/去重；重复不报错 |
| `preflight:removeCustomTerm` | `{termKey: string}` | `{removed:boolean}` | 删除自定义词 |
| `preflight:importCustomTerms` | `{}` | `{canceled:true} \| {canceled:false, added, duplicates, skippedTooLong}` | 主进程弹文件选择器；非法/超限抛可读错误 |
| `preflight:startCheck` | `{workId: id}` | `{jobId:string,totalChapters:number}` | 启动异步只读扫描；取消旧任务 |
| `preflight:getCheck` | `{jobId: id}` | `PreflightJobState`（running/completed/cancelled/failed） | 渲染层轮询进度/最终报告 |
| `preflight:cancelCheck` | `{jobId: id}` | `{cancelled:boolean}` | 协作取消，不改数据 |
| `stats:getWritingStats` | `{anchorDay?: string \| null}` | `WritingStatsView` | 仅读；null=本地今天；无效/未来日校验错误 |
| `works:createFromTemplate` | `{input: WorkInput, templateId: WorkTemplateId}` | `WorkTree` | 原子创建模板作品；旧 `works:create` 不变 |

**共享类型（`src/shared/types.ts`）：** `Material` / `MaterialSummary` / `MaterialInput`、`CustomTerm`、`PreflightIssue`/`PreflightReport`/`PreflightJobState`、`WritingStatsView`、`WorkTemplateId`/`GeneratedName`（后两者可放各自 core 模块并 export type）。`PreflightReport = {workId, checkedAt, totalChapters, counts:{sensitive,emptyChapter,duplicateTitle,punctuation}, issues: PreflightIssue[]}`。`PreflightJobState` discriminated union：

```text
{status:'running', scanned:number,totalChapters:number}
{status:'completed', report:PreflightReport}
{status:'cancelled', scanned:number,totalChapters:number}
{status:'failed', message:string}
```

**Zod（`src/shared/schemas.ts`）：**新增 `materialInputSchema`（trim 后校验字符上限/正文必填/标签去重上限/来源单行）、`materialsListRequestSchema`、id/update 请求、`customTermInputSchema`（trim 1–32字符无换行）、`preflightJobIdRequestSchema`、`writingStatsRequestSchema`（anchorDay 可空，格式 `^\d{4}-\d{2}-\d{2}$` 且实际日历有效由 core 检查）、`createWorkFromTemplateRequestSchema`。用 `.strict()` 与现有风格一致；不新增任意路径字段。

**Preload（`src/preload/index.ts` 与 `StardraftApi` in `src/shared/api.ts`）**新增：

- `materials: { list(query?: {query?:string,tag?:string|null}), get(id), create(input), update(id,input), delete(id) }`
- `preflight: { listCustomTerms(), addCustomTerm(term), removeCustomTerm(termKey), importCustomTerms(), startCheck(workId), getCheck(jobId), cancelCheck(jobId) }`
- `stats.getWritingStats(anchorDay: string | null)`
- `works.createFromTemplate(input, templateId)`

**轮询与取消（不新增推送事件）：** 渲染层每约 40–60ms 调 `preflight.getCheck(jobId)`，不重叠请求（上轮返回后再定下一轮 timeout）；`scanned` 更新进度；终态停止。取消/关闭对话框/卸载时调 `cancelCheck`；新检查先取消旧或直接 start（主进程自动取消旧）。采用轮询是为了保持现有单次 invoke/preload 事件边界最小，避免为进度新增未授权 webContents 推送通道。

---

## 七、渲染层实现与状态整合

### 7.1 入口、共享对话框与页面状态

- `LibraryPage`、`WorkspacePage` 顶栏各加「创作中心」按钮（触发各自页面本地 state：open + initialTab；组件可为 `CreativeCenterDialog`，Props 含 `open`、`initialTab`、`onClose`、`onInsertMaterial?` 等）。组件在 `src/renderer/src/components/CreativeCenterDialog.tsx`，内部复用 Radix Dialog/Tabs 与令牌。打开默认素材库；从写作 toolbar 打开指定素材库并传 insert 回调。关闭对话框 unmount 内部状态，未保存 dirty 前不走 onClose。
- 页面仅在当前页拥有一个 CreativeCenter 实例；App.tsx 不把素材面板提升成全局路由。两页均提供 topbar 入口：LibraryPage 的 `Library` 按钮位于顶栏；WorkspacePage 的同样按钮位于 workspace-topbar-right。工具栏「素材库」只在写作视图渲染。
- **关闭保护：** 在 `closeBridge.ts` 或一个小的注册表增加活动模态的 close guard（与 WorkspacePage 的 `setCloseHandler` 配合）：CreativeCenter 的素材表单 dirty 时注册 `hasDirty` + `requestDiscardConfirm`；主进程 `appCloseRequested` 到达时先走 guard。若 guard 拒绝（继续编辑）则 `app.cancelClose`，窗口不关；用户选择放弃则清 dirty/关对话框，再继续原有 WorkspacePage close handler（其仍负责 flush 正文/处理保存失败）。LibraryPage 无 activeHandler 时 guard 通过后 ok。guard 在对话框卸载/关闭时 unregister，不能遗留阻塞。具体可把模态保护放在 App 层 prop callback，而不改变现有保存语义。
- `WorkspaceViewBar` 增加 `onOpenPreflight` prop / `发布前检查` button，位于 Search 左侧；`onSelect` 等既有行为不变。

### 7.2 素材库面板（`MaterialLibraryPanel.tsx`）

- 状态：`list: MaterialSummary[]`, `allTags`, `selectedId|null`, `detail: Material|null`, `draft:{title,body,tags,source}`, `isNew`, `dirty`, `loading/error/saveBusy/deleteConfirm`。首次打开 `materials.list({})`；关键词/标签变更用 debounce 150ms 后调用 `materials.list({query,tag})`，并用 request token 丢弃过期响应（同 v0.4 列表模式）；`list` 失败显示错误+重试，不清旧列表以为空。
- 选中/切换：若 dirty，开 ConfirmDialog；否则 `get(id)`（可缓存已选项）。新建：draft 空，isNew true；save 校验同 Zod（IPC 仍校验）。保存成功用返回 Material 更新 detail/draft、dirty false、刷新列表（仍按当前 filters；若新条目被过滤可不显示但给保存成功；默认可清过滤或保持用户 filter，design 未指定；实现选保持滤镜并提示）；保存失败保留 draft。
- `insert`: 传 `onInsertMaterial(detail.body)` 由页面捕获 selection 真正执行插入；按钮 disabled条件由 `isNew || dirty || !insertionEnabled`。插入成功后由父组件关闭对话框并 focus editor；失败保留对话框 error。删除确认后再调用 `materials.delete`，成功后刷新/清选；无回收站。
- 标签 chip 输入：组合态用 ref 标志（与现有 tags 输入一致），block 组合期间 Enter提交整表；支持点击移除，重复忽略、超过10在输入时提示。

### 7.3 插入 plumbing（`ChapterEditor.tsx`、`WorkspacePage.tsx`）

- 扩展 `ChapterEditorHandle`（在现有 ref assign 中）：
  - `getBodySelection(): {from:number;to:number} | null`：editor 存在时读 `editor.state.selection`（ProseMirror positions）；无 editor 返回 null。
  - `insertPlainTextAtSelection(range, text): {ok:boolean;error?:string}`：校验 range 在 `doc.content.size` 内；调用 `editor.chain().focus().insertContentAt({from:range.from,to:range.to}, plainTextToParagraphs(text), {updateSelection:true}).run()`；返回 bool。使用单个 chain 产生一笔 undo group。
  - 在 `WorkspacePage` 打开素材库（从工具栏或顶栏时若 view==='write' && chapter !=null）调用 `capture` 存 `materialInsertTargetRef = {chapterId, range}`；对话框打开期间章节无法切换（模态），若活动章节改变则失效。`onInsertMaterial(body)` 检查 ref.chapterId===当前 chapter?.id并调用 handle；成功后 `setCreatorCenter({open:false})`，重置 ref；失败留在对话框显示 error。不用新增 IPC、不直接写数据库。
- 光标/选区在 modal 打开期间未必视觉焦点，但 ProseMirror selection state 保留；不用依赖 DOM Range。插入操作会 `focus()` 回 editor，由 onUpdate 触发现有 `controller.updateContent`/保存状态；若 `readOnly`/结构忙碌/缺 editor → error，无正文变更。Ctrl+Z 由 TipTap history 已有实现。

### 7.4 起名器（`NameGeneratorPanel.tsx`）

- 纯前端状态：gender/style 默认 `any`、`results: GeneratedName[]|null`、`batchCaption`、`copiedName`、`collected:Set<string>`、`busy`、`error`。首次空态；点击调用 core `generateNames`，设置 results 和 caption（当前选项），焦点回结果标题。相同批内同按钮收藏后 disabled。
- `copyText` 使用 `navigator.clipboard.writeText`（捕获失败 status 错误）；复制整批 `results.map(r=>r.name).join('\n')`。收藏调用 `materials.create({title:name,body:name,tags:['起名'],source:'起名器'})`，成功加入 collected/显示状态；收集期间 disable 当前按钮；失败保留可重试。组件不缓存跨次 open。

### 7.5 开书模板（`WorkFormDialog.tsx`）

- 只在创建模式加 `templateId: WorkTemplateId | null` state（默认 null 空白）。从 `WORK_TEMPLATES` 渲染 4 选项卡片（radio 语义）和预览，预览纯函数读取模板（不改 metadata）。提交根据 `templateId` 调 `window.stardraft.works.createFromTemplate(input,templateId)` 或旧 `works.create(input)`；保持现有 submit busy/error/onSuccess 回调。编辑模式不渲染也不传模板。失败 `.message` 放现有表单错误区（保留 state），成功后关闭由现有流程；不手动清空用户输入因成功已关闭。
- 可能将预览拆为 `TemplatePicker.tsx` 纯展示；组件测试/渲染无副作用。不要改 WorkInput 模型或 works.update。

### 7.6 发布前检查与词库（`PreflightDialog.tsx`）

- `WorkspacePage.handleOpenPreflight`: 若 view==='write'，`await controller.flush()`，失败则不打开（现有错误条保留）；若其他 view 不 flush 结构化输入，只打开。state `preflightOpen` true；dialog on open runs start.
- Dialog state machine：`idle→starting→running→completed|cancelled|failed`。启动：call `preflight.startCheck(workId)` 取 jobId；用 ref 保存；设置 interval/timeout 轮询 getCheck；收到 completed 存 report，停止；取消/关闭/unmount 调 cancelCheck(jobId) 并清除 timer；每个 jobId 忽略过期响应。清理窗口关闭/切页面时 Component unmount 自动取消。
- 词库 tab：打开时/完成变更后 `listCustomTerms`；add/remove/import 调对应 API，使用 busy/error/notice；成功调用 `refreshTerms` 并在 `report !== null || state==='completed'` 时 `restartCheck()`（新 jobId），确保旧轮询响应被 token 丢弃。import取消不提示错误。
- 结果点击：若 completed report issue 含 `from/to`：关闭 dialog 后如目标非当前 chapter，调用现有 `selectChapter(issue.chapterId)` 并设置 `pendingPreflightSelection={chapterId,from,to}`；如当前章直接 `editorHandleRef.current?.selectRange(from,to)`。`pendingPreflightSelection` 在 `applyLoadedChapter` 或 `chapter?.id` effect 后消费（类似 pendingSearchHit）；失败保留当前草稿并显示现有错误。无 range 的 issue 只打开章节；空章节/重复标题不设选区。关闭 dialog 时清旧 report/pending? 新打开新检查。
- 检查扫描期间不编辑正文因 modal 阻止；点击结果前已经 flush。若保存失败/结构校验失败沿用现有错误与保护；不绕过。

### 7.7 写作统计与设置（`WritingStatsPanel.tsx`, `SettingsDialog.tsx`, store）

- `WritingStatsPanel` state：`anchorDay:string|null`（默认 null=主进程今天）、`view:WritingStatsView|null`、`loading/error`、`monthCursor` derives from `view.selected.day`。on mount/new anchor call `window.stardraft.stats.getWritingStats(anchorDay)`；use requestId guard 丢弃 stale。翻月：选择锚点规则按 design（同日或月末）产生新 anchor 并请求；`回到本月` set anchor null/current day。所有计算由主返回，UI 只格式化。
- 渲染四卡、月历、右侧详情严格按 design DTO 字段。正负号/✓/aria-label由 UI helper（可能放 `lib/format.ts` 新 fmtSigned + `lib/statsCalendar.ts`）生成；不修改 store today。
- `SettingsDialog`: 在目标输入下加 `field-help` 和建议关联；保存沿用 `window.stardraft.settings.setDailyGoal` 返回后更新 store/settings 并显示状态（成功时可新增短 status 状态；现有代码仅更新，不影响）。不改设置 DTO。不需在设置内 fetch stats；如加「去写作统计查看」按钮需要 App callback 可留实现细节，不改变核心。

---

## 八、测试、性能与质量门控

### 8.1 单元（Vitest，纯 core）

- `tests/unit/writing-stats.test.ts`：日期区间（跨周/跨月/跨年/闰年、周一/周日边界），空数据全0，正/负/0，日周月合计，今天未正增时 streak 从昨天/断签、今天正增、负日、连续跨年；当前周期 elapsedDays 与历史完整周期；average=net/elapsedDays；目标解析（<start unrecorded、start后无行 unset、NULL unset、set 值）、同日覆盖、目标计数/达标（负/等号）；anchor future/非法日期错误；无写入副作用。
- `tests/unit/preflight-core.test.ts`：term 规范化/大小写/重复、Aho 多模式（重叠/前缀/后缀/空、中文、Latin 大小写）输出 offset/length 精确；标点正例（`，，`、`。。`、中文旁半角`,`等）与反例（`……`、`——`、`！！`、`？？`、`3.14`、`Hello, world`、换段）；重复标题分组/同名跨卷、空章节判定；结果排序与计数；`proseMirrorRangeForTextOffset`/snippet定位。
- `tests/unit/name-generator.test.ts`：所有性别×风格有结果、每批10个唯一、组成是数据中姓氏/名字、neutral 纳入、注入随机确定性、池不足/异常报错。
- `tests/unit/work-templates.test.ts`：恰三套固定 id/名称；每套≥2卷、每卷≥3章、大纲非空、5实体且五类各一、所有字段符合长度/标签去重、无正文预填、`workOutline`可含换行。
- `tests/unit/renderer/...`：如时间可选，用轻量 RTL 对关键格式化 helper 单测；主要交互由 E2E 覆盖。
- `tests/unit/material-insert.test.ts`：`plainTextToParagraphs` 保留 `\r\n`→`\n`、空行、普通行、无 Markdown；若抽纯 range/格式 helper 覆盖边界。

### 8.2 集成（真实临时 SQLite）

新增 `tests/integration/v05-materials.test.ts`、`v05-preflight.test.ts`、`v05-stats-goals.test.ts`、`v05-templates.test.ts`（名称以实现为准）：

- **迁移：** 从 v0.4 夹具复制 upgrade → 0005 表结构/约束存在，迁移前备份，旧表数据逐表未变；素材/自定义词为空；无 daily_goal_history 行；调用 `ensureDailyGoalHistoryInitialized` 后当天行=旧 dailyGoal、marker=本地当天；重复调用无新行无改写；旧 goal null 写 null 行；恢复 v0.4 备份后同样 seed；恢复 v0.5 备份保留历史；迁移/seed 失败回滚。
- **素材：** CRUD + 约束（标题/正文/来源/标签数量长度、trim、去重保序）、更新 createdAt 不变 updatedAt变，排序；关键词/标签/AND/大小写/特殊字符/空态；删除级联 tags；不存在；不改 daily_stats/works/章节/snapshots/search index；全局跨作品独立。
- **目标：** setDailyGoal 同一天改覆盖、不同日多行、历史不变、清空 null 行（过去仍 old goal）；每日统计不变；getSettings 当前值正确；ensure+set 在 fresh DB 的极端顺序；重启持久。
- **统计：** 预置 daily_stats/goal_history，固定 nowMs 调 service 验证 DTO 各字段/边界/未来 anchor 拒绝/读失败错误传播；查询前后所有表不变；跨作品合计（daily_stats 全局）一致。
- **词库/检查：** add/duplicate/remove/import（合法 UTF-8 BOM、CRLF、空行、重复、超长、仅重复、非法 UTF-8、取消/无有效词）计数与库内容；内置∪自定义去重和大小写；真实作品多卷章（含软删除/回收章节、空章、重复标题）生成报告；位置/摘要在保存 doc 上准确；检查前后数据库完全未改；任务 running→completed 轮询、cancel、start新job取消旧、无效job/workId错误；large benchmark separate。
- **模板：** `createWorkFromTemplate` 对三模板逐一写入计数/类型/outlines/空正文0字/第一章节 active/WorkTree；输入元信息完全来自用户；无预置关系/时间/关联；未知 templateId 拒绝；模拟事务失败（例如 DB 触发/依赖注入 failpoint 在临时测试内，无生产后门）不残留；空白 `createWork` 结果/字数统计不变；搜索 dirty 入队/重建后标题可查；daily_stats 不变。
- **兼容/恢复：** v0.1–v0.4既有 141 项回归；v0.5 新表随备份 restore；旧备份恢复；work package v1/v2/v3 roundtrip不含全局数据且仍可用；模板作品包导出/导入后设定、卷章完整；快照恢复/回收站/删除作品不触碰全局素材等。
- **IPC handlers：** 新 channels 全部列入 trustedInvokeChannels，在可信 sender 通过、坏 payload Zod拒绝、notFound/未知错误安全；preload methods 存在；新通道未使用 raw。

### 8.3 E2E（Playwright Electron，隔离 userData）

新增 `tests/e2e/v05.spec.ts`（命名可调整），每个用户故事至少1条 happy path，且旧 `app.spec.ts`/`v03.spec.ts`/`v04.spec.ts` 23 条继续通过：

1. **素材库：** 打开创作中心→新建/保存素材→输入关键词/标签筛选→编辑→重开/刷新仍存；删除确认取消/确认；校验错误保留输入；空态/无匹配与加载失败（如故障注入）区分。
2. **插入/撤销：** 打开作品，在正文中间设选区→工具栏素材库→选中保存素材→插入→关闭对话框，断言文本在正确位置/选区替换/字数更新/保存完成；`Ctrl+Z` 撤销恢复原内容；无章节/非写作时按钮禁用；取消不改正文。
3. **起名器：** 切标签、改性别/风格→生成10个唯一→复制单个/整批（读 clipboard）→收藏→切素材库看到并可编辑；断言正文未变化。
4. **模板：** 新建作品对话框默认空白；选择模板显示预览；取消或切换不写；用模板创建→侧栏2卷各3章（空正文）→作品大纲/设定实体计数/类型；编辑卷名/章/设定成功；创建失败（可用临时测试 hook 或非法输入）保持表单、无残留。
5. **发布前检查：** 通过测试夹具或写入含已知敏感词、空章、重名、异常标点的短作品→点发布前检查→进度/结果计数→点结果跳转并定位（选区/光标）→正文未变→取消/重扫；自定义词添加/删除/导入 `.txt`（file chooser 可用主进程测试 hook setNextPaths 类似）→当前结果即时更新→无问题态、失败态。
6. **统计/目标：** 通过隔离测试 hook/预先写种子 DB 设置多日 `daily_stats` 与升级目标→打开写作统计验证四卡/月历/翻月/选日/负数/连续/速度/目标标记；修改/清空每日目标后看过去不变；设置成功/失败反馈；关闭重开持久。
7. **旧能力回归：** 全部既有 E2E 通过；至少覆盖一次完整写作保存/打开设置/搜索/设定速查与本次新模态同存；window close dirty guard in library/workspace tested via close request。

### 8.4 性能（参考机与前版同；`STARDRAFT_PERF=1` 条件用例）

| 基准 | 数据 | 目标 |
|---|---|---|
| 素材筛选 | 1,000 条素材（正文上限或合成约5k/条），关键词/标签过滤调用 | 首轮结果可见 ≤300ms（仅 IPC/service 测量另报告） |
| 名称生成 | 所有选项组合×批次，10个 | 生成+渲染 ≤200ms |
| 模板创建 | 三模板 | 预览读取≤300ms；事务创建≤1s |
| 发布前检查 | 1,000,000 字 /500章 + 内置基础词 + 10,000自定义词 | start→completed≤3s；分片扫描不冻结事件循环（并发 IPC ping）；取消下一让出点生效 |
| 统计 | 3年 daily_stats + 目标历史，加载/切日/翻月 | ≤300ms |
| 回归 | 既有基准/项目 | 不降低；导出/搜索/设定不因新表/组件回退 |

性能测量代码放集成/性能测试，门槛只是在目标机测量；若达不到按 PRD 回退调整，不静默放宽。实现阶段以实际合成数据测得的数字写 `test-report.md`。

### 8.5 自动化门控与人工验收

- `pnpm typecheck`、`pnpm lint`、`pnpm test`（包含新增单测/集成）、`pnpm test:coverage` 核心/持久化/IPC 行覆盖≥80%、`pnpm build`、`pnpm test:e2e` 全部通过。
- 生成 `docs/v0.5/test-cases.md`（BDD + TDD 矩阵 + 人工验收清单）与 `test-report.md`；人工按 PRD §七脚本及 design 走查 1024×640 / 1280×800、键盘/中文输入法、空态错误态与保存失败。

---

## 九、实现顺序（获批后）

1. **数据与纯算法：** schema 四表、0005 迁移；`writing-stats.ts`、`preflight.ts`、`name-generator.ts`、`work-templates.ts`、内置数据与单元测试（先红后绿）。
2. **主进程服务/事务：** materials、preflight/词库、stats/goals/startup seed、template create + works schema；真实 SQLite 集成测试。
3. **IPC/preload/shared：** types/schemas/channels/handlers，新增请求验证测试。
4. **Renderer 基础：** CreativeCenterDialog 外壳、素材库与起名器；ChapterEditor 插入 handle与 Workspace 集成；全局 close guard。
5. **模板与发布前检查：** WorkFormDialog 模板 UI/创建路径；PreflightDialog + polling/cancel/词库；结果定位接入。
6. **统计/目标与验收：** WritingStatsPanel、Settings说明、E2E；性能基准、覆盖、打包冒烟、更新文档；最后请所有者人工验收。

每个子片完成后运行相关测试；不允许先合入半截迁移/不可用入口。若估算超过 10 人日或两项返工仍失败，按 task-plan §六止损回到所有者拆范围，不静默延长。

---

## 十、风险、约束与评审关注点

1. **范围大于前版**：六项功能、多个新对话框+模板创建；按实现顺序切片，任何未完成项不得伪装成完成。主要风险是渲染层状态（模态、dirty、插入位置、轮询）而非数据库。
2. **敏感词性能/正确性**：10k 自定义词与 1M 字；用 Aho + chunk/yield。内置词表需要人工审阅与许可记录；仅作参考，不保证平台审核。错别字不实现，避免误报/外部依赖。
3. **统计口径**：状态只读且来源于 `daily_stats`，不重算历史正文；`daily_goal_history` 升级 seed/历史回写是最易出错处。以 fixed-day 单测覆盖闰年/跨年/DST/负值和 seed 幂等，所有 `Date.UTC` 日历运算不依赖本地时区。
4. **撤销/选区**：TipTap 插入必须一个事务/一个 undo 组并命中捕获 range；模态打开期间不能丢正文选区。自动化以实际编辑器 undo 覆盖，不能只测核心字符串。
5. **模板创建原子性**：作品/卷章/大纲/设定必须同事务；新作品进入搜索队列而空正文不计字数/统计/快照。错误模板不得半建；用户填写的元信息不被覆盖。
6. **应用关闭与未保存素材：** LibraryPage 原来无 active close handler，需要模态 guard 与现有 Workspace close handler 协调；用 E2E 故障验证“取消继续编辑/放弃/正文保存失败”三路，不能引入丢稿路径。
7. **数据迁移安全**：只新增表和settings内部标记；不改旧 rows。迁移前备份/完整性检查失败仍阻断；恢复旧备份后的首次 seed 需验证。不将全局数据误塞入 v3 作品包；完整备份包含。
8. **轮询任务生命周期**：多个 job/过期响应/窗口关闭不会泄漏 timer 或写入；每个窗口只一个活动检查，取消协作退出且不持久化结果；读取失败不伪装完成。
9. **技术取舍待确认：** 无新增依赖；用轮询而非推送事件；模板用新 IPC 保留旧 `works:create`；内置数据自制；不支持按作品统计/精确小时速度。若评审希望不同，请在 tech 评审时提出，不在实现中偏离。

---

## 十一、实现后需同步的文档

- `docs/DATABASE.md`：登记 `materials`、`material_tags`、`custom_sensitive_terms`、`daily_goal_history`、setting 内部标记的用途/字段/索引/生命周期。
- `docs/ARCHITECTURE.md`：模块清单/领域术语（Material、Name Generator、Preflight、Writing Stats、Daily Goal History）与实现状态；`src/core` 新模块。
- `docs/specs/TECH_STACK.md`：无新依赖记录；中文错别字 TBD 标记为 v0.5 延后（依据 PRD 不做）。
- `docs/v0.5/test-cases.md`、`test-report.md`、`release-note.md`、`release-plan.md`；`package.json` 版本 `0.5.0`（Stage4）。
- `docs/misc/progress.md`、`docs/misc/task-plan.md`、`docs/INDEX.md`、`AGENTS.md`（阶段/状态与证据更新）。

---

## 评审

✅ 已确认 — 2026-12-19 Rimon

项目所有者于 2026-12-19 在对话中回复「v0.5 tech 通过」，确认 §三–§七的数据/迁移、IPC、算法与渲染集成，以及 §八测试/性能门控和 §十技术取舍，未提出修改。状态改为已确认，进入 Stage 4 测试设计与实现。

---

## 变更记录

- 2026-12-19：初稿。依据已确认的 [v0.5 PRD](./prd.md) 与已评审通过的 [v0.5 design](./design.md)，结合 v0.4 代码/数据库/测试基线起草；待项目所有者评审。
- 2026-12-19：项目所有者 Rimon 在对话中确认「v0.5 tech 通过」，无修改；状态改为已确认，进入 Stage 4 测试设计与实现。
