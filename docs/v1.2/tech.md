# v1.2 技术方案 — 章节共创

> 星尘手稿（Stardraft）· 在已锁定的蓝图与已确认故事事实内，让 AI 按场景写候选；作者定稿才成为正文，作者确认才成为记忆

**版本：** v1.2  
**日期：** 2026-12-21  
**阶段：** Stage 3 — 技术方案（已确认）  
**状态：** ✅ 已确认（2026-12-21，项目所有者回复「v1.2 tech 通过」）；Stage 3 关闭，进入 Stage 4：先写 test-cases/测试，后实现

**输入：** [v1.2 PRD](./prd.md)（已确认）· [v1.2 design](./design.md)（已评审通过）· [v1.1 tech](../v1.1/tech.md)（已实现基线）· [架构](../ARCHITECTURE.md) · [技术栈](../specs/TECH_STACK.md) · [数据库](../DATABASE.md)

---

## 一、目标与不可变约束

- 实现已确认的 [v1.1→v1.2 PRD 范围](./prd.md) 与 [design 流程](./design.md)：弧线/蓝图/场景计划与锁定、确定性上下文编译、显式确认的分场景候选、带证据审校、选区定向修订、作者定稿与快照回退、定稿后的记忆提案与下一章承接。
- **候选与正史隔离。** 新表里的 `creation_candidates` 永不直接改 `chapters.content_json`、`story_entries`、`story_summaries`、情节线/承诺/时间线/设定实体；只有 `finalize.commit` 才走正文保存事务，只有作者接受记忆提案才经 v1.1 既有服务入账。
- **作者主权。** 蓝图锁定后普通保存/AI 提案不能改；AI 运行只产生候选/待核对线索/待确认提案；无自动重试、无后台批量、无未经确认的写入。
- **v1.1 零误报口径不变。** `creation_review_findings` 都是 `unverified` 的待核对 AI 线索，不进 `story_findings` 的 hard/risk 统计、不修改 `story_reports`/`story_findings` 的既有门禁；`story_rules` 继续只读已确认事实并只产确定性 hard/risk。
- **既有不变量。** Electron 主进程唯一数据写者；渲染层仅 typed preload/IPC；Zod 校验；SQLite WAL/FULL/外键/事务；自动保存 800ms/5s、切章/导出/关闭 dirty 守卫、关闭握手、快照/备份/恢复/搜索/作品包/回收站不回归。
- **不新增依赖。** 不新增包/服务/配置客户端；复用 v0.6 的 AI provider 读取、加密 Key、fetch/取消/错误映射与 v1.1 的故事/证据/事务/修订模式。若必须新增依赖必须先更新 TECH_STACK 并回所有者确认。
- **建议粗估：** 9–14 人日（task-plan §九）；估算超过 10 人日时按 §十一确认范围/拆分，不做无限扩张。实现以本 tech 为契约；需变更数据模型/IPC/依赖时先修订本文件。

---

## 二、模块划分

| 模块 | 职责 |
|---|---|
| `src/shared/creation.ts` | v1.2 共享 DTO、状态枚举、错误码、上下文 manifest 类型、计划/候选/提案/承接公共类型 |
| `src/shared/creationSchemas.ts` | 所有请求/响应、AI 输出、JSON payload 的严格 Zod schema（单一来源，`.strict()`） |
| `src/core/creation-text.ts` | 纯函数：候选文本规范化、字符计数（码点）、`plainTextToPmDoc`、正文 hash、选区修订拼接校验、上下文指纹 preimage 排序 |
| `src/core/creation-context.ts` | 纯上下文编译器：来源分组排序、必选/可选/预算/截断标记、默认选择与 manifest 生成；不碰数据库/网络/时钟随机 |
| `src/main/db/schema.ts` + `drizzle/0008_v12_chapter_creation.sql` + snapshot/journal | 新表/索引/CHECK/FK；不重建 v1.1 表 |
| `src/main/services/creation.ts` | 弧线/章节蓝图/场景 CRUD 与锁定、候选创建/编辑/软删/组装、规划提案接受/拒绝、定稿预览/提交、承接包读写 |
| `src/main/services/creationContext.ts` | 只读查询并组装 `CreationContextSource[]`（v1.1 故事记忆/设定/情节线/摘要/文风/章节/承接），调用 core 编译；不被 renderer 直接调用 |
| `src/main/services/creationRuntime.ts` | 显式 AI 运行状态机：prepare/start/cancel、短期 token、并发互斥、请求编排、校验、原子落库、事件派发、启动恢复 |
| `src/main/services/creationMemory.ts` | 接受/拒绝待确认记忆提案，按 kind 调用 v1.1 既有服务/事务助手写 canon；evidence/version/lock/revision 校验；冲突跳过/解释 |
| `src/main/services/workPackages.ts` | 作品包 v5：包含规划数据；保留 v1–v4 导入兼容（见 §九） |
| `src/main/ipc/register.ts`、`handlers.ts`、`src/shared/ipc.ts`、`api.ts`、`src/preload/index.ts` | 新 `coCreation` 命名空间 typed IPC、白名单 preload、发送者/工作归属校验 |
| `src/renderer/src/components/ChapterCreationView.tsx` 及子组件 | 「章节共创」全宽居中视图、五个步骤面板、run 确认/审校/修订/定稿/记忆提案交互；复用现有 Dialog/diff/状态样式 |
| `tests/...`、`docs/DATABASE.md` 等 | 单元/集成/E2E/性能、迁移/备份/作品包、数据库字典与测试报告 |

不新增全局状态库/路由库；视图状态用 React 本地 state/hook，服务端为唯一持久化真相。CSS 在现有 `app.css` 增加 `cc-*` 规则并复用 `sb-*` 视觉 tokens；页面居中/表单样式沿用故事圣经修复后的 1280px 居中与全宽可见输入规则。

---

## 三、数据模型与迁移 0008

沿用 v1.1 约定：`text` 主键为 `randomUUID()`、时间为毫秒整数、JSON 经 `json_valid` CHECK、严格类型在 `creationSchemas.ts`、外键 `ON DELETE CASCADE`（除注明外）。**仅新增表/索引/CHECK；不重建 `story_*`、`plot_threads`、`story_commitments`、`chapters` 或其他既有表，不自动回填旧作品。**

### 3.1 `creation_arc_plans` — 卷/弧线规划（每卷至多一版当前计划）

`id text PK`、`work_id FK works CASCADE NOT NULL`、`volume_id FK volumes CASCADE NOT NULL`（与 work 的归属在服务层校验；唯一索引 `volume_id`）、`goal text DEFAULT ''`、`conflict text DEFAULT ''`、`turns_json text DEFAULT '[]'`（字符串数组，≤30 条×每项≤500 字）、`threads_json text DEFAULT '[]'`（`{threadId,intent:'advance'|'resolve',note?}` 数组；thread 属于同 work）、`taboos_json text DEFAULT '[]'`（字符串数组）、`status CHECK ('draft','locked') DEFAULT 'draft'`、`version integer ≥1`、`created_at/updated_at`、`locked_at nullable`。保存/解锁/锁定均校验 `expectedVersion`，成功 `version+1`。

### 3.2 `creation_chapter_plans` 与 `creation_scenes` — 章节蓝图与场景

`creation_chapter_plans`：`id PK`、`work_id FK works CASCADE`、`chapter_id FK chapters CASCADE`（唯一索引）、`goal/pov/time_label/place/entry_state/end_hook text DEFAULT ''`、`target_words integer NULL CHECK ≥0`、`must_happen_json/must_not_happen_json text DEFAULT '[]'`（字符串数组）、`threads_json text DEFAULT '[]'`（同弧线 threads 形状）、`status CHECK ('draft','locked') DEFAULT 'draft'`、`version integer ≥1`、`created_at/updated_at`、`locked_at nullable`。蓝图由章节 CRUD 存在性校验归属 work；章节软删时不自动删蓝图（可随恢复重现），硬删/作品级联才清。

`creation_scenes`：`id PK`、`chapter_plan_id FK creation_chapter_plans CASCADE`、`work_id FK works CASCADE`、`chapter_id FK chapters CASCADE`、`title text DEFAULT ''`、`goal/obstacle/turn/result text DEFAULT ''`、`target_words integer NULL CHECK ≥0`、`entity_ids_json text DEFAULT '[]'`（同作品设定实体 id 数组）、`threads_json text DEFAULT '[]'`、`sort_order integer ≥0`、`created_at/updated_at`、`deleted_at nullable`。索引 `(chapter_plan_id, sort_order)`；保存场景列表时新增/更新/软删（`deleted_at=now`），不物理删除有候选引用的场景。`chapter_plan.version` 覆盖所有场景变更（一次保存原子递增）。

**蓝图版本：** 任何字段/场景变更、锁定/解锁都使 `version+1`；候选、审校结果、运行与上下文记录保存当时的 `plan_version`。锁定状态下保存/接受规划提案返回 `CONFLICT`；必须先解锁并重新确认。

### 3.3 `creation_candidates` 与 `creation_candidate_scenes` — 候选稿版本

`creation_candidates`：

| 字段 | 约束/说明 |
|---|---|
| `id` | text PK |
| `work_id` / `chapter_id` | FK works/chapters CASCADE；候选归属作品/章节 |
| `kind` | `CHECK ('scene','chapter')` |
| `scene_id` | text NULL；scene 候选必填且属于同 chapter plan 的未删场景（服务校验）；chapter 候选为 NULL |
| `scene_title_snapshot` | text DEFAULT ''；场景候选/组装来源标题快照（场景软删后仍能显示） |
| `version` | integer ≥1；同一 `(chapter_id,kind,coalesce(scene_id,''))` 下按事务 max+1 |
| `content_text` | text NOT NULL，规范化换行；长度 CHECK 1..200000（实际章节/场景上限实现校验：≤50,000 字） |
| `origin_skill` | `CHECK ('scene-drafter','targeted-reviser','manual','assemble')` |
| `status` | `CHECK ('active','applied','deleted') DEFAULT 'active'`；仅 chapter 候选可 applied；applied 只读、不可删 |
| `run_id` | FK creation_runs SET NULL；AI 来源可追溯 |
| `parent_candidate_id` | FK creation_candidates SET NULL；修订/手工编辑的上一版本 |
| `plan_version` / `context_fingerprint` | integer / text nullable；生成时的蓝图版本与上下文指纹 |
| `provider_name` / `model` | text nullable；AI 来源显示，不存 Key |
| `created_at` / `updated_at` / `applied_at` | 整数；applied 必填 `applied_at` |

索引 `(chapter_id,kind,status)`、`(chapter_id,scene_id)`。

`creation_candidate_scenes`：`chapter_candidate_id FK creation_candidates CASCADE`、`scene_id FK creation_scenes`、`scene_candidate_id FK creation_candidates`、`sort_order`、`scene_title_snapshot`；主键 `(chapter_candidate_id, scene_id)`，索引 `scene_candidate_id`。只在 `kind='chapter' AND origin_skill='assemble'` 的章节候选行插入；来源版本被软删仍保留关系，UI 显示「来源已删除」。组装内容按场景 `sort_order` 用 `\n\n` 连接；若不可用/为空则服务返回 `VALIDATION_FAILED`。

**候选编辑：** `candidates.edit` 校验 `expectedUpdatedAt`/当前 hash，要求 active、非 applied/deleted；以同 scope 新 version 插入 `origin_skill='manual'`、`parent_candidate_id=旧 id` 的新候选，旧候选保留。**删除**仅 `active→deleted`；不改正文/正史/历史快照。**不提供直接修改 `content_json` 或已采用候选的 API。**

### 3.4 `creation_plan_proposals` — 蓝图/弧线 AI 规划候选

`id PK`、`work_id FK works CASCADE`、`run_id FK creation_runs CASCADE`、`target_kind CHECK ('arc','chapter')`、`target_id text`（volumeId/chapterId，服务校验存在/归属）、`field text`、`value_json text CHECK json_valid`、`rationale text DEFAULT ''`、`status CHECK ('pending','accepted','rejected') DEFAULT 'pending'`、`created_at`、`decided_at nullable`。索引 `(work_id,status)`、`(run_id)`。

`field` 取值（与手动保存共享同一 Zod 类型）：arc：`goal/conflict/turns/threads/taboos`；chapter：`goal/pov/time_label/place/entry_state/target_words/must_happen/must_not_happen/threads/end_hook/scenes`。接受时：验证 proposal pending、目标存在、目标未锁定、`expectedVersion` 匹配；`value_json` 通过同一字段校验/引用归属；`scenes` 值必须是完整场景数组（替换当前未删场景计划，保留可对应场景 id，新增 id 生成、缺失场景软删；不允许删除已有候选引用场景的软记录）。接受后目标蓝图草稿 `version+1`，proposal accepted；失败整批回滚。**锁定时一律拒绝，必须显式解锁后由作者重新操作/重新生成。**

### 3.5 `creation_runs` — 运行记录（含上下文快照）

`id PK`、`work_id FK works CASCADE`、`skill CHECK ('arc-planner','chapter-planner','scene-drafter','review','targeted-reviser','memory-steward')`（`review` 是编排两个审校 Skill 的内部运行类别，不新增用户可见 Skill 名称）、`status CHECK ('running','completed','cancelled','failed')`、`stage text DEFAULT ''`、`processed/total integer ≥0 DEFAULT 0`、`scope_json text NOT NULL CHECK json_valid`（目标 volume/chapter、sceneIds、candidateId、选区/问题 id、skill 范围、预算与选择等；canonical JSON）、`plan_version integer NULL`、`story_revision integer NULL`、`context_fingerprint text NULL`、`context_manifest_json text NULL CHECK json_valid`（包含所选来源 key/类型/标题/来源定位/revision/完整文本/chars/required/truncated/originalChars；不含 Key）、`context_chars integer ≥0 NULL`、`budget_chars integer ≥0 NULL`、`provider_name/model text NULL`、`estimated_requests integer ≥0 NULL`、`usage_prompt_tokens/usage_completion_tokens/usage_total_tokens integer NULL`、`error_code text NULL`、`error_message text NULL`（脱敏）、`created_at/updated_at/finished_at nullable`、`interrupted boolean DEFAULT false`。索引 `(work_id,status)`、`(created_at)`。

只保存最终入账所需的数据；请求正文/完整模型 Prompt 不写日志/DB（context manifest 是已核对来源快照，不是系统 Prompt）。运行创建时写 running；完成时在同一事务中写 run completed + 所有输出；取消/失败只改 run 状态，不写半截候选/线索/提案/承接。

### 3.6 `creation_review_findings` — 候选 AI 审校线索（unverified）

`id PK`、`work_id FK works CASCADE`、`chapter_id FK chapters CASCADE`、`candidate_id FK creation_candidates CASCADE`、`run_id FK creation_runs CASCADE`、`skill CHECK ('voice-guardian','de-ai-prose-editor')`、`category text`（白名单见 schema：voice/pov/tense/forbidden-phrase/cliche/repetition/summary-tone/over-explanation/metaphor/coincidence/character/continuity/transition/other）、`title/explanation/suggestion` text（长度限制）、`quote_text text NOT NULL`、`quote_start/quote_end integer NULL`（对所属候选 content_text 的 UTF-16 偏移，服务校验；不跨版本定位）、`status CHECK ('open','handled','ignored','false_positive') DEFAULT 'open'`、`note text DEFAULT ''`、`created_at/updated_at`。**不设 hard/risk 严重度；没有 evidence quote 的条目整批校验失败。** 处理状态只改 finding，不改候选/正文/canon。

### 3.7 `creation_memory_proposals` — 定稿后待确认的记忆提案

`id PK`、`work_id FK works CASCADE`、`chapter_id FK chapters CASCADE`（来源定稿章）、`run_id FK creation_runs CASCADE`、`kind CHECK ('summary','entry','timeline','commitment')`、`operation CHECK ('create','update')`、`target_id text NULL`（update 时为既有对象 id）、`payload_json text CHECK json_valid`、`base_snapshot_json text NULL`（目标旧值/版本/锁定状态快照，用于显示与冲突检测）、`evidence_json text NOT NULL CHECK json_valid`（每条 quote 必须在来源定稿章规范化纯文本中可定位；含 chapterId/quote/start/end/digest）、`rationale text DEFAULT ''`、`source_chapter_updated_at integer NOT NULL`、`status CHECK ('pending','accepted','rejected') DEFAULT 'pending'`、`accepted_target_id text NULL`、`decided_at/created_at/updated_at`、`conflict_code text NULL`（读取时计算的冲突原因，不代替实时校验）。索引 `(chapter_id,status)`。

`payload_json` 按 kind 使用 `creationSchemas.ts` 的严格判别联合：

- `summary`：`{content:string}`；接受时按 v1.1 摘要规则写 confirmed（旧 confirmed 同事务 superseded；`source_hash` 按当前定稿正文计算；AI 来源标 `origin='ai'` + `provider/model`，作者确认则视为作者采用）。
- `entry`：`StoryEntryInput` 形状（kind/payload/subject/predicate/value/statement/scope/notes/evidence 等），`operation='update'` 必须带 `expectedVersion`/旧条目 id；接受走 v1.1 故事记忆事务（版本+1、修订历史、证据重定位、`story_work_revisions`+1）。锁定/作废/版本不一致→冲突，不能直接接受。
- `timeline`：创建/更新时间线事件（标题/事件描述/故事内时间标签/关联章节与叙述角色等现有字段）；引用/归属/版本校验，接受走既有 timeline 服务/表，不新建平行时间线。
- `commitment`：更新 v1.1 `story_commitments` 的 trackingState/预期窗口/回收证据等授权字段（或创建承诺所需的 thread 关联）；接受走现有 plotThreads/storyBible commitment 服务。

**冲突规则：** 接受前实时校验目标仍存在、未被锁定/作废、`base_snapshot` 的 version/updatedAt 未变、来源章节 `updated_at` 仍等于 `source_chapter_updated_at`；否则返回/标记冲突（`LOCKED_TARGET`、`STALE_TARGET`、`STALE_SOURCE` 等），整条不写。批量接受时对选中 pending 项预校验，冲突项跳过并在结果中列出；非冲突项一个事务成功/全部回滚。拒绝仅 `pending→rejected`，不碰目标。**定稿后若作者再改正文，旧提案显示可能过期；需重新生成/明确处理，不静默接受。**

### 3.8 `creation_carry_packs` — 下一章承接

`id PK`、`work_id FK works CASCADE`、`source_chapter_id FK chapters CASCADE`（唯一索引，一个已定稿章的最新承接包）、`run_id FK creation_runs SET NULL`、`items_json text NOT NULL CHECK json_valid`（`{id,kind:'ending'|'state'|'fact'|'thread'|'hook'|'open',text,sourceRefs[],include:boolean,edited:boolean}` 数组；长度/数量上限 Zod）、`version integer ≥1`、`source_chapter_updated_at integer NOT NULL`、`created_at/updated_at`。作者保存 items 时校验 `expectedVersion` 并 `version+1`。若来源章节 `updated_at` 已变，读时返回 `stale=true`，不静默当最新承接；需重新生成/确认。读取下一章时按当前书稿顺序取前一章的最新承接包（只包含 `include=true` 的项；来源仍展示）。

### 3.9 迁移/生命周期

- Drizzle 生成 **`0008_v12_chapter_creation.sql`**，只 CREATE 新表/索引/CHECK/FK；无 v1.1 表修改/数据回填。迁移前完整性检查 + `pre_migration` 备份；重复打开幂等。启动将遗留 `creation_runs.status='running'` 置 `failed`（`error_code='interrupted'`, `interrupted=1`, `finished_at=now`），不自动续跑。
- **删除语义：** 删作品→所有 `creation_*` 与既有 works 级联；作品软删/恢复保留并重现。章节软删→蓝图/候选/线索/提案保留但不参与新运行；硬删章节→其 plan/scenes/candidates/runs/findings/proposals/carry 通过 FK 清理或 SET NULL（不留下无法解释的 orphan 可用对象）；删设定实体/情节线→服务读取时按缺失处理，旧候选/来源快照保留；不因删来源自动删已确认 canon/报告。场景删除一律软删以保留候选来源，只有章节/作品级联才物理清理。
- **回收站/备份/恢复：** 现有 DB 文件/备份自动包含新表；restore/recycle 不新增特例；新数据的保存/恢复/删除测试需覆盖。

---

## 四、上下文编译器（确定性）

### 4.1 纯编译模型

`src/core/creation-context.ts` 定义：

```ts
type CreationContextGroup = 'canon' | 'plan' | 'summaries' | 'prevEnding' | 'worldThreads' | 'voice' | 'carry'
interface CreationContextSource {
  key: string            // 稳定来源键，如 memory:<id>:<version> / plan:<chapterId>:<version> / summary:<id> / ending:<prevChapterId> / thread:<id>:<updatedAt> / voice:<id> / carry:<chapterId>:<version>
  group: CreationContextGroup
  title: string
  sourceRef: { kind: string; id: string; chapterId?: string; revision?: number | string; updatedAt?: number }
  text: string           // 规范化纯文本（供模型使用）
  chars: number          // Unicode 码点计数
  required: boolean
  truncated: boolean
  originalChars?: number
}
```

`compileCreationContext(sources, { budgetChars, selectedOptionalKeys? })` 返回 `{ manifest, fingerprintPreimage, overBudget }` 或抛纯校验错误。规则：

1. 按固定组顺序：`plan` → `canon` → `worldThreads` → `prevEnding` → `summaries` → `voice` → `carry`；组内按固定来源顺序（章节/场景 sort order、story entry `createdAt,id`、摘要目标/章节顺序、线程 id、承接 item sortOrder）。
2. `required=true` 的全部来源完整纳入；**不静默截断**。若必选合计 > budget：返回 `overBudget` 与超限组别/字数，不生成可用指纹用于运行。
3. `prevEnding` 是定义明确的“上一章结尾节选”：全文≤`CREATION_PREV_ENDING_CHARS`（默认 1,200 字）时取全文；否则只取末尾 1,200 字并 `truncated=true, originalChars=全文码点数`；它总是 `required`（存在时）。
4. 可选来源（摘要、文风、承接项、被选中的可选设定条目等）仅纳入 `selectedOptionalKeys` 中的 key。若该参数未提供，core 按固定顺序在剩余预算内贪心决定 `defaultSelectedKeys`（完整项能放下才选；不把可选项目截断）。`context.preview` 返回默认选择与全部可选 key，作者增减 key 后重新调用编译；`runs.prepare` 使用客户端最终选定 keys 重新编译并在 token 中绑定。
5. 摘要：只取作者已确认且未过期的最近摘要（卷摘要 1 份 + 当前章之前最近 3 章摘要各 1 份）；过期摘要不出现在默认可选集中（作者可在 UI 看到「可能过期」但不纳入本次上下文；避免将过期摘要悄悄送模型）。无摘要显示空态。
6. `canon` 只读 `story_entries` 中 `status IN ('confirmed','locked')` 且按 v1.1 既有章节 scope helper 当前章适用的条目；不复制 evidence 全文进上下文（仅 statement/必要值，保存 sourceRef/revision）。`worldThreads` 取蓝图/场景引用或当前章关联的情节线/承诺 + 相关设定实体摘要；不得重新实现第二套 scope/生效规则。
7. 字符数固定为 `Array.from(normalizedText).length`（Unicode 码点），不估算 token；总字数=`sum(included.chars)`；UI 的“预计请求数”来自 runtime 计划。
8. `fingerprintPreimage` 是 manifest 的 canonical JSON（固定 key 顺序；每个 included item 含 key/group/sourceRef/text/contentDigest/chars/required/truncated/originalChars）；主进程 `createHash('sha256').update(preimage).digest('hex')` 得 `context_fingerprint`。manifest 的 excluded 可选来源只记 key/reason，不进 hash 的 included 文本。**同一数据版本/选择/预算 → 同一来源顺序、文本、manifest 与指纹**；模型输出不作为指纹的一部分。

### 4.2 查询边界与预算

- `creationContext.ts` 只做必要查询：当前章/前章正文/当前卷与最近摘要/相关 story entries/被引用 threads&commitments/相关 setting entities/voice profiles+samples/承接包；不扫描全作品 1M 字/全书所有章节正文。查询使用现有 work/status/章节索引；按需新增 `(work_id, status, kind)` 已有索引可复用。
- 默认常量：`CREATION_CONTEXT_BUDGET_DEFAULT = 20000` 字、`MIN=2000`、`MAX=50000`（`context.preview`/`runs.prepare` 可传 `budgetChars`，超范围 `VALIDATION_FAILED`）。`CONTEXT_BUDGET` 与 `prevEnding` 上限放在 core 常量并在 UI 显示；预算变更即产生新指纹、需重新确认。
- `context.preview` 是纯本地只读（不调用 AI、不写业务数据）：返回分组、每个来源（含可显示 text）、chars、required/truncated/sourceRef、defaultSelectedKeys、overBudget 明细、fingerprint；UI 只允许取消/选择 optional keys；required 在 renderer 不可取消、服务端再次校验。
- 上下文过期：`prepare` 时计算 fingerprint 并绑定 `plan_version/story_revision/chapter.updatedAt/candidate hash/carry version`；`start` 重新读取并比较，不一致返回 `STALE_PREPARE`。运行后再变更不追溯篡改已完成 run 的 manifest。

---

## 五、服务、事务与 `CreationRuntime`

### 5.1 计划/候选/定稿/承接服务

- **版本与冲突：** arc/chapter plan 请求必须带 `expectedVersion`；不匹配 `CONFLICT`（返回当前版本，UI 重新加载提示）。锁定/解锁通过专用方法，不接受普通 save 顺带改 status。锁定后 save/proposal accept 拒绝；解锁需显式确认请求。
- **保存蓝图与场景：** 单事务写 plan（version+1）+ 新增/更新/软删场景；场景标题/目标等用共享 schema；引用的章节/实体/线程必须属于同作品且未删；删除被候选引用的场景只软删。任何错误整批回滚。
- **规划提案接受：** 按 §3.4 的锁定/版本/字段校验事务执行，仅作者明确操作；不自动锁定/不改既有自由大纲。
- **候选生成落库：** runtime 只在整次 run 完全成功时于一个事务写 run completed + 所有候选/线索/提案/承接（见 §5.3）；中途取消/失败/中断均不写任何半截输出。
- **候选编辑/组装/删除：** 见 §3.3。编辑产生新版本，保留旧版本；组装按场景顺序拼 `\\n\\n`、引用校验、章节候选总字数≤50,000 且不允许空候选；删除只软删 active。候选任何操作不触碰 chapters/正文统计数据/搜索/快照。
- **定稿预览 `finalize.preview({candidateId})`：**
  - 仅 `kind='chapter' AND status='active'` 可预览/定稿；读取当前章保存中的 `content_json`（renderer 在调用前必须先成功 flush 当前正文/切章守卫；保存失败不得预览/定稿）。
  - `beforeText=docToText(currentDoc)`、`afterText=candidate.content_text`；用 `src/core/ai-text.ts` 的 `diffAiText`（或同语义纯 diff，不渲染 HTML）返回完整 before/after 分段；`baseChapterHash=sha256(current contentJson)`、`baseUpdatedAt=updatedAt`、candidateHash、`wordDelta`（`countDoc(textToPmDoc(after)) - current.wordCount`）、blockers。
  - 预览不写库；若当前正文有未保存 dirty 或保存失败，UI 阻断并提示；若候选已被删/非 active，返回 `NOT_FOUND/CONFLICT`。
- **定稿提交 `finalize.commit({candidateId, expectedChapterHash, expectedChapterUpdatedAt, expectedCandidateHash})`：** 单事务内重新读取并验证：candidate active/chapter候选/内容 hash/章节 hash+updatedAt 一致/章节未被删/正文保存路径可执行；不一致 `CONFLICT`（不覆盖新正文）。成功时：① 以 `kind='manual'` 写入 **定稿前快照**（现有 `chapter_snapshots`，note 如「定稿前自动快照 · 章节共创候选 Vn」，包含旧 title/contentJson/wordCount）；② 将候选纯文本转为简单段落 PmDoc（`plainTextToPmDoc`：CRLF→LF，按 `\n` 切段，非空行→text，空行→空段落；保守保留文本可往返）；③ 走与 `saveDraft` 共享的事务内助手更新正文 `contentJson/wordCount/updatedAt`，并执行同一字数/今日新增/搜索队列/保存语义（不得分叉两套计数）；④ candidate `status='applied', applied_at=now`；返回新正文 updatedAt/wordCount/snapshotId。任何一步失败回滚，候选保持 active、旧正文不变。**格式说明：** 候选是纯文本，定稿后当前正文的加粗/斜体等富文本格式不保留（确认对话框必须告知；旧稿可从快照恢复）。不从模型接受标题改写（标题保持不变）。
- **定稿后回退：** 复用现有历史/快照恢复界面与 `pre_restore` 逻辑；不在 v1.2 新建恢复系统。恢复后章节 `updated_at` 变化，旧记忆提案按 stale 处理。
- **承接包 `carry.get/save`：** 读取来源已定稿章最新 carry；保存 items 用 `expectedVersion`、Zod 校验、来源章节归属；作者可编辑/排除；不改正文/canon/蓝图。memory-steward 运行成功时写入初稿（若已有则按 run 保存为新版本/更新，具体冲突按 version）；不覆盖作者已经手工编辑的 carry（run 写入前检查 source chapter/版本并在结果中提示；采用简单规则：当前 carry 仅当无手工编辑或作者确认重新生成才替换，否则保留并标记 stale）。

### 5.2 记忆提案接受/拒绝（`creationMemory.ts`）

- `memory.proposals.resolve({ids, decision:'accept'|'reject'})`：仅对 `pending` 且属于当前 work 的项操作；逐项实时校验 §3.7 的冲突/来源/stale；`accept` 按 kind 调 v1.1 的既有服务和纯函数：
  - summary：写 `story_summaries` confirmed（旧 confirmed→superseded）；source_hash 用当前定稿章节正文；version/修订历史沿用。
  - entry：走 v1.1 故事记忆创建/更新事务，写证据（quote 定位校验）、修订历史、`story_work_revisions+1`；锁定/版本不符拒绝。
  - timeline：走既有 `timelineEvents` 写路径（同一作品、有效章节、narrativeRole 校验）。
  - commitment：走既有 `plotThreads/storyBible` commitment 写路径（只允许 PRD 范围字段/状态；不绕过锁定/证据规则）。
- 接受成功写 proposal accepted + accepted_target_id + decided_at，并在同一事务；批量接受对选中项预校验，冲突项跳过并返回结果，非冲突项一事务；某条非冲突写入失败整批回滚；拒绝只改 proposal 状态。
- **冲突/错误返回：** `LOCKED_TARGET`（故事记忆锁定）、`STALE_TARGET`（目标版本变了）、`STALE_SOURCE`（来源章节已改）、`NOT_FOUND`、`VALIDATION_FAILED`。不能借 memory proposal API 直接 patch 任意 story 表；目标/字段在 `creationSchemas.ts` 白名单内。
- 摘要/事实/状态的**自动接受值为零**：只有 resolve accept 明确请求才写；runtime 只写 `pending` proposal。

### 5.3 `CreationRuntime` 状态机

`idle → preparing → running(request 1..N) → validating → persisting → completed`，任意阶段可 `cancelled`/`failed`；启动恢复 running→failed(interrupted)。进程内 `Map<runId,{controller,workId,skill,pendingOutputs,...}>`。**同一 work 同时只允许 1 个 creation run**（包括准备/运行中），冲突 `BUSY`；与 v1.1 story runs 互斥？两者可同时写不同表但会竞争模型/费用；v1.2 只约束 creation run 自己（tech 确认：不强制阻塞 v1.1 run，但 UI 可提示；若实现简单，做一个全创作运行锁也可，但不能改变 v1.1 既有运行行为）。取消只中止对应 run；关闭/退出 `cancelAll` 不等待网络。

- **prepare：** 输入为与 `runs.prepare` 同形的判别联合（kind/skill、目标、候选/选区、预算、optionalKeys、可选 instruction 等）。主进程校验归属/状态/provider/预算/蓝图锁定/候选 active/选区有效；编译上下文（§四）并计算 fingerprint；返回**短期一次性 token**（内存 Map，TTL 5 分钟）+ 可读摘要 `{kind, providerName, model, requestCount, contextChars, budgetChars, contextFingerprint, targetLabel}`。不写 run/候选/网络。
- **start：** 仅接受 `{token}`；消费 token；重新校验所有关键版本/指纹/hash/provider 仍有效，不匹配 `STALE_PREPARE`；写 `creation_runs(running)` 后异步执行，返回 `{runId}`。不接受 renderer 自定义 URL/模型/Key/Prompt/系统指令。若运行中已有同 work run → `BUSY`。
- **取消：** `runs.cancel({runId})` → AbortController.abort()；不再发后续请求；内存 buffer 丢弃；DB run `cancelled`；不发半截输出；幂等（已终态返回当前状态）。cancel 不自动重试。
- **失败/中断：** 任何 HTTP/网络/超时/空响应/非法 JSON/结构或证据校验失败/目标被删/版本冲突 → run `failed` + 脱敏 error_code/message；无输出；已落库的旧候选/提案不变。进程重启把遗留 running 置 failed interrupted。
- **事件：** 主进程发 `coCreation:runEvent` 给当前窗口，payload `{runId,workId,skill,status,stage,processed,total,error?:{code,message}}`；只含状态/阶段/计数，不含正文/证据全文/Prompt/Key/token。渲染层用 `onRunEvent` 订阅；完成/终态后使相关查询失效/重新读取；不自动切 tab、不刷新正文输入框除非定稿成功的明确刷新路径。

#### 5.3.1 各 Skill 的请求编排与落库

| run skill | 请求数 | 输出（全部成功后同一事务落库） |
|---|---|---|
| `arc-planner` | 1 | `creation_plan_proposals`（target arc；field/value/rationale） |
| `chapter-planner` | 1 | `creation_plan_proposals`（target chapter；可含 `scenes` 完整数组） |
| `scene-drafter` | N = 选中的场景数，按场景 sort order 顺序请求 | N 条 `creation_candidates(kind='scene', origin_skill='scene-drafter', status='active')`，记录 planVersion/contextFingerprint/model/run；每条 content_text 校验/长度≤50,000 |
| `review` | 2：先 `voice-guardian`，再 `de-ai-prose-editor`（固定候选、同一上下文） | 两个 skill 的 `creation_review_findings`（全部带 quote） |
| `targeted-reviser` | 1 | 1 条新 `creation_candidates`（`kind` 与源候选相同），`origin_skill='targeted-reviser'`, `parent_candidate_id=源候选`, content=选区替换拼接结果，版本+1 |
| `memory-steward` | 2：① 摘要；② 变更/承接 | summary `creation_memory_proposals` + entries/timeline/commitment proposals + `creation_carry_packs` 初稿；全部 pending；不写 canon |

请求之间**不并行**（单一顺序、可取消）；`processed/total` 表示已完成请求数/总请求数（不造百分比）。任一请求失败/校验失败，整次 run 丢弃全部缓冲输出，已有候选/提案不变。对 `scene-drafter` 多场景请求采用严格“全有或全无”：不会只保存前几个场景候选；作者可缩小场景选择重试。所有 AI 运行前 `prepare` 已明确列出 requestCount/model/上下文摘要；费用由服务商结算。

#### 5.3.2 真实模型输出契约（`creationSchemas.ts`，`.strict()`）

- 除 `scene-drafter` 候选正文外，所有响应 `schemaVersion:1`；只允许单个 JSON 对象（可剥整段 Markdown code fence），其他解析失败。类型/数量/长度/枚举/未知字段严格校验；模型自报 locked/confirmed 无效。`scene-drafter` 使用纯文本候选输出（见下）以避免服务商 JSON Output 把非 JSON 正文替换为空格。
- `arc-planner` / `chapter-planner`：`{schemaVersion:1, proposals:[{field, value, rationale?}]}`，`field` 限 §3.4 列表；`value` 用对应字段 schema（chapter `scenes` 为完整 scene 数组）。空 proposals 允许（显示「本次没有可用建议」但不写）。超过数量上限/无效 field → run failed。
- `scene-drafter`：请求纯文本场景候选正文（不发送 `response_format`；DeepSeek 思考模式下 JSON Output 可能把不合规正文替换为空格）；服务端也兼容 `{schemaVersion:1,text:string}` JSON 包装并解出 text。正文非空、规范化后≤50,000 字（且不得含控制字符；文本作为纯文本保存/展示）。若响应只有思考过程、content 为空且该 provider 开启了可关闭推理，服务端对同一场景自动关闭本请求推理重发一次（唯一例外；不保存半截输出，重发仍失败则整次 run failed）。
- `voice-guardian` / `de-ai-prose-editor`：`{schemaVersion:1, findings:[{category,title,explanation,suggestion?}]}` 均需带 `quote`（从候选正文逐字引用的字符串）；每 skill findings 数量上限如 30；服务端校验 `quote` 在当前候选规范化文本中可定位，计算 quoteStart/End；不可定位/空/无 quote → 整批失败。其他字段白名单 category。
- `targeted-reviser`：`{schemaVersion:1, replacement:string, rationale?}`；服务端只把 replacement 插入 prepare 绑定的原选区 `[start,end)`（UTF-16 offset；不信任模型给偏移）。最终文本 = before.slice(0,start)+replacement+after.slice(end)，校验非空/≤50,000 字；未选部分字节级保持。`instruction` 作者可选文本长度≤1000，仅作为 data 放入指令位置，不作为系统指令执行。
- `memory-steward` 摘要响应：`{schemaVersion:1, summary:string}` ≤4,000 字；变更/承接响应：`{schemaVersion:1, proposals:[{kind:'entry'|'timeline'|'commitment',operation:'create'|'update',targetId?,payload,...,rationale?}], carry:[{kind,text}]}`；`kind/operation/targetId/base` 严格校验；evidence quote 从当前定稿章规范化纯文本定位，不可定位/超量整批失败。模型不得自行写摘要/接受提案。
- 服务端逐项校验 target 存在/属于 work/章节未删、scene/entity/thread 归属、长度/JSON；校验失败整次 run failed（不部分写）。错误信息不包含底层堆栈/密钥/正文全文。

### 5.4 Provider/调用限制

复用 `aiProviders` 当前活动 provider + 既有解密/客户端/模型选择，不新增配置界面/Key 存储。请求只走主进程现有 fetch；不把 Key 传 renderer。单请求超时/响应字节上限/最大输出适配沿用/略调 v0.6–v1.1（实现常量如 `CREATION_AI_TIMEOUT_MS`、`CREATION_AI_MAX_RESPONSE_BYTES` 并在测试记录）；AbortSignal 贯穿。使用服务商返回的 usage 写 run（无则 NULL，不估算费用/Token）。错误按 `AI_NOT_CONFIGURED / AI_REQUEST_FAILED / VALIDATION_FAILED / CANCELLED` 等映射；无自动重试。日志只留 runId/阶段/耗时/状态/用量，不记正文/Prompt/Key。

---

## 六、Shared contracts / IPC / preload

新命名空间建议 **`coCreation`**（代码中统一的 key；`api.ts` 导出类型），preload 只暴露以下命名方法（具体参数形状以 `creationSchemas.ts` 为准），全部 `Result<T>`；新增通道常量在 `shared/ipc.ts`，handler 校验 sender 为当前主窗口、work/章节归属与 scope：

| 分组 | 方法（同组可合并/细分，不得暴露 raw IPC） | 要点 |
|---|---|---|
| 弧线 | `plans.arc.get({workId,volumeId})`、`plans.arc.save(request)`、`plans.arc.setLock({volumeId,locked,expectedVersion})` | DTO 含 status/version/lockedAt/可选 threads；请求 Zod strict |
| 章节蓝图 | `plans.chapter.get({workId,chapterId})`、`plans.chapter.save(request)`、`plans.chapter.setLock({chapterId,locked,expectedVersion})` | get 返回 plan+scenes（含 `deletedAt` 隐藏的旧来源元数据）；save 原子替换场景列表 |
| 规划候选 | `planProposals.list({workId,status?})`、`planProposals.resolve({ids,decision,expectedVersions?})` | 接受仅解锁草稿；不能直写 plan |
| 上下文 | `context.preview(request)` | `{workId,chapterId,budgetChars?,selectedOptionalKeys?}` → manifest/分组/overBudget/fingerprint；纯本地 |
| 运行 | `runs.prepare(request)`、`runs.start({token})`、`runs.cancel({runId})`、`runs.get({runId})`、`onRunEvent(listener)` | prepare 的 request 按 skill 判别；start 只 token；返回取消订阅函数 |
| 候选 | `candidates.list({chapterId,kind?,sceneId?})`、`candidates.get({id})`、`candidates.edit({candidateId,expectedUpdatedAt,text})`、`candidates.delete({candidateId})`、`candidates.assemble({chapterId,picks})` | 编辑/组装均产生新版本，旧版保留；不改正文 |
| 审校 | `review.findings.list({candidateId,status?})`、`review.findings.updateStatus({id,status,note?})` | 仅线索状态，不改候选/正文/canon |
| 记忆 | `memory.proposals.list({chapterId,status?})`、`memory.proposals.resolve({ids,decision})` | 仅 pending→accepted/rejected；走 v1.1 服务；冲突返回 |
| 承接 | `carry.get({chapterId})`、`carry.save({chapterId,items,expectedVersion})` | 来源章节的全部承接项；包含 include/edited；不改蓝图 |
| 定稿 | `finalize.preview({candidateId})`、`finalize.commit({candidateId,expectedChapterHash,expectedChapterUpdatedAt,expectedCandidateHash})` | preview 只读；commit 事务+快照；冲突不覆盖 |

DTO 中所有 DTO 包含 `id/workId/chapterId/...`、时间、version、来源/状态显示所需字段；错误用现有 `AppError` 约定：复用 `VALIDATION_FAILED/NOT_FOUND/CONFLICT/BUSY/AI_NOT_CONFIGURED/AI_REQUEST_FAILED/CANCELLED`，新增 `STALE_PREPARE/OVER_BUDGET/LOCKED_TARGET/STALE_TARGET/STALE_SOURCE` 等集中映射。renderer 不传 Prompt/模型/URL/Key/提交令牌以外的控制字段；`runs.start` 只认 prepare token。

---

## 七、Renderer 接入（不改变 design 范围）

- `WorkspaceView` 增加 `coCreation`；`WorkspaceViewBar` 在「故事圣经」后加「章节共创」tab（图标 `Feather`/同线性图标）。`WorkspacePage` 用例与 `storyBible` 同级渲染 `ChapterCreationView`，使用 `workspace-main-wide`；切视图 flush/保存 guard 复用现有逻辑；切章 guard 由 `ChapterCreationView` 调用的现有 dirty 处理。
- `ChapterCreationView` 自持当前 `selectedChapterId`、`activeTab`、各面板表单/查询缓存、run 订阅；步骤页签为 `role=tablist`，箭头/Home/End；章节选择器来自现有工作区 chapters（按卷顺序，含卷/章标题和状态徽标）；无章节空态。
- 五个面板按 design：规划（弧线+蓝图+场景+候选面板）、上下文（来源分组/选择/预算/过期/超限/确认按钮）、候选稿（列表+阅读/编辑/版本/组装）、审校（对象选择/问题卡/定向修订对话框/修订 diff）、定稿与承接（diff/定稿确认/快照恢复链接/记忆提案分组+冲突/承接编辑）。
- Dialog 复用 Radix Dialog/现有按钮/字段样式；运行确认显示 provider/model/上下文/请求数/预算/费用归属；初始焦点安全、Esc 取消、焦点返回。所有异步按钮运行中禁用防重复；错误用 `role=alert`，阶段用 `role=status` 不造百分比。
- 定稿成功后：调用现有 `workspace` 章节重新加载/保存状态更新路径（切回写作时载入新正文与字数；若当前组件只读 DB 则使本地章节缓存失效）；不能覆盖 renderer 的未保存改动——调用 preview/commit 前必须已成功 flush。记忆提案被接受后使故事圣经/摘要相关查询失效；如果用户切到故事圣经会重新读 DB。
- 样式沿用现有 tokens 与 `sb-*` 视觉；新增 `cc-*` 规则；页面 `max-width:1280px` 居中、输入框/textarea 全宽且描边/聚焦可见（按 v1.1 修复后的经验）；两栏候选布局在窄窗折叠；避免全屏遮罩/动画/仅图标按钮。UI 的所有下拉/文本域/多行字段须有 label/可访问名称，便于后续 E2E。

---

## 八、兼容、备份与作品包

- **数据升级：** v1.1 数据库直接 forward 迁移 0008；旧作品/旧章节 unaffected；新表空，首次进入章节共创自动给空态/引导，不预置示例。
- **备份/恢复：** 现有备份/恢复以 DB 文件为单位自动包含新表；`pre_migration` 仍先做；恢复后 `creation_runs.running` 按启动恢复规则 failed interrupted。无新备份 UI。
- **作品包：** 升级到 **v5**（保留解析/导入 v1–v4；v1–v4 导入后新表为空）。v5 只包含**规划数据**：每卷 arc plan、每章 chapter plan 与 scenes（含线程/实体引用经 ID 重映射），**不包含**候选、AI 线索、待确认/已拒绝提案、运行/上下文快照、承接包（它们本地/备份保留，属于未确认或可再生成数据）。导出需校验结构；导入 v5 在事务内校验归属/引用/软删；旧版包仍可导入。作品包/备份往返测试需覆盖规划数据。无新 API 对外发布。
- **旧功能：** v0.6 AI 助手生成/历史、v1.1 故事圣经抽取/审查/摘要、快照/回收站/搜索/自动保存/导出/发布前检查行为全部保持；不修改既有 `story_runs`/`story_reports`/`story_findings` schema/API。v1.1 SB-EVAL 40 例零误报门禁继续绿。

---

## 九、测试、评测与性能

### 9.1 自动化测试

- **纯函数（Vitest）：** context 分组/固定顺序/必选不截断/预算/可选默认选择/prev-ending 截断/字符计数/fingerprint 稳定性、变更即变指纹；`plainTextToPmDoc` 往返与换行边界；targeted revision 只改范围且新文本校验；schema 严格解析（未知字段/坏 JSON/缺 quote/超长）全拒绝；模板边界/Unicode。
- **单元/集成（真实 SQLite + Drizzle 迁移）：** 0008 迁移 fresh/从 v1.1 升级/幂等/旧数据保留；arc/chapter/scenes 保存、锁定/解锁、version 冲突；候选版本/编辑/软删/组装/删除来源保留；AI 规划提案逐项接受仅解锁草稿；context preview 纯读不写/不改；runtime 每个 skill 的 fake-provider 成功/失败/取消/中断/无半写入；审校 finding 状态/引句定位；targeted revision 不改原候选不改正文；finalize preview/commit 的 hash/updatedAt 冲突、快照、word counts/今日新增/搜索队列、plain text 格式说明；记忆提案每种 kind 接受/拒绝/锁定冲突/stale，事务回滚；carry 保存/承接读取；作品包 v5 往返/v1–v4 导入；备份恢复/回收站/永久删除。
- **E2E（Playwright Electron）：** 固定夹具上完整链路（弧线/蓝图/锁定→上下文预算与确认→场景候选→审校/定向修订→定稿→快照回退→记忆提案接受/拒绝→承接→下一章引用）；未定稿候选不改正文/统计/搜索/故事圣经；锁定时 proposal/生成不能覆盖；预算超限/蓝图缺失/未配置 AI/运行取消/上游失败错误状态；窄窗 1024×640、键盘页签/焦点/对话框/无鼠标选择段落范围；可访问名称。
- **性能（`STARDRAFT_PERF=1`）：** 1,000,000 字/500 章/2,000 story entries 合成书稿上：context compile ≤300ms（warm）；蓝图/场景保存 ≤150ms；候选列表 ≤100ms、编辑/组装 ≤150ms；定稿 preview ≤200ms、commit（含快照）≤300ms；其他操作不退化已有 v0.1–v1.1 基准。结果为测试测量记录，超阈值先定位算法/索引/查询，不删除/规避基准。
- **覆盖：** 新 `creation` core/main services/IPC 行覆盖 ≥85%；全项目 core/persistence/IPC 行覆盖仍 ≥80%（目标不低 v1.1 的 86.94% 总体记录）；门槛写入 test-cases/test-report。既有 typecheck/lint/build、Vitest、E2E、perf、Story 40-case SB-EVAL 全绿。

### 9.2 真实模型与新评测（`CC-EVAL`）

- 用固定合成夹具（v1.1 账本/承诺 + 已定稿章节 + 锁定蓝图 + 3 场景）按完整链路跑**一次真实模型**（所有者配置的兼容服务；记录模型/服务商/日期/版本/耗时/tokens/费用是否读取），重点记录：蓝图建议可用性、候选场景跟随度、审校 evidence 有效性/误报/漏报、定向修订是否局部且保留其他文本、记忆提案/承接正确性；写入 `docs/v1.2/cc-eval.md`（实现后新建）并在 test-report 引用。
- AI 语义质量不设“100% 正确”保证，不以单个 demo 或 fake 输出宣称质量达标；失败/限制/采纳率如实记录，不改样本/标签规避。确定性上下文编译、hash、隔离、锁定、事务、事务回滚、零误报 v1.1 规则由自动测试把关。

---

## 十、实施顺序（tech 确认后）

1. 共享契约/纯函数：`creation-text.ts`、`creation-context.ts`、`creationSchemas.ts` + 单测（上下文 fingerprint/预算/选区/文本转换先绿）。
2. Drizzle schema/生成 `0008` 迁移/snapshot/journal + 迁移/旧数据/启动恢复测试。
3. `creation.ts` 的 arc/chapter/scenes CRUD/锁定/version、候选版本/组装/软删；`finalize.preview/commit` 与 saveDraft 共享写路径助手；事务/隔离/快照/统计/搜索测试。
4. `creationMemory.ts`、carry、context 查询服务；记忆提案各 kind 接受/拒绝/冲突/stale 与事务测试；v1.1 服务兼容。
5. `creationRuntime.ts` prepare/start/cancel/events、fake provider 全覆盖所有 skill 的成功/失败/取消/重启恢复；真实模型后置验证。
6. IPC/preload/`api.ts`/handlers 全量接入；类型/安全/归属校验测试。
7. Renderer `ChapterCreationView` 五面板与对话框/样式；接入 WorkspaceView/Guard；E2E、键盘/窄屏、错误空态。
8. 作品包 v5/备份、性能基准、真实 `CC-EVAL`、文档/测试报告/release 文档；全部门控后交由所有者验收。

---

## 十一、风险、取舍与请所有者确认

1. **数据面较大但隔离：** 新增 10 张 `creation_*` 表（设计/计划、候选、规划提案、运行、线索、记忆提案、承接等），不修改 v1.1 canon 表；所有 AI 输出只在候选/pending 区，作者接受才经 v1.1 服务写入。预计 0008 迁移较 0007 更宽，但不重建旧表。
2. **上下文预算与选择：** 默认 12,000 字（2,000–50,000 可调）；必选来源不截断，超限阻止生成；上一章结尾节选最多 1,200 字并显式标 `truncated`；可选摘要/文风/承接按作者勾选；同一输入/选择/预算可复现 fingerprint。请确认这些默认值/上限（可在 tech 评审时调整）。
3. **运行请求拆分与原子性：** `scene-drafter` 每个场景 1 请求；`review` 固定 2 请求（Voice Guard + 去 AI 腔）；`memory-steward` 2 请求（摘要 + 变更/承接）；任一请求失败/取消整次 run 不落任何候选/线索/提案/承接（旧数据不变）。同一 work 同时只 1 个 creation run；无自动重试（唯一例外：scene-drafter 空 content 且推理开启时，自动关闭本请求推理重发一次，其余错误不重试）。请确认这一费用/稳定性取舍。
4. **候选纯文本与格式：** 候选按纯文本/段落保存；定稿用简单段落替换正文，现有加粗/斜体等富文本格式不保留（确认对话框必须说明；旧稿在快照可恢复）。若要求保留既有行内格式，需要另增设计/技术范围（v1.2 不默认做）；请确认。
5. **记忆提案范围为 4 类：** `summary`、`entry`（故事记忆事实/状态/规则/知识/观察）、`timeline`、`commitment`；逐项/批量接受或拒绝，与锁定/版本/来源冲突时跳过/解释，不自动接受。计划/候选/审校本身不进记忆提案。
6. **作品包 v5 仅含规划数据**（arc/chapter plan/scenes），不含候选、AI 线索、提案、运行上下文、承接包；备份/恢复包含全部本地表；旧 v1–v4 包继续可导入。请确认这一便携性取舍。
7. **不新增依赖/不修改 v1.1 运行表/结果口径；** 真实模型只用于评测记录，不替代确定性门禁；不做自动发布/更新/签名。

请项目所有者确认以上取舍与 §三/§五/§六/§九 的技术边界。若无修改，请回复「**v1.2 tech 通过**」；确认后执行者补记并进入 Stage 4（先写 test-cases/测试，后实现）。若需调整（例如预算默认值、是否保留格式、作品包范围、请求拆分），请直接列出。

---

## 确认

✅ **已确认 — 2026-12-21，项目所有者（Rimon）**

项目所有者回复「**v1.2 tech 通过**」，确认本技术方案的数据模型/0008 迁移、上下文编译与预算、`CreationRuntime`、逐 Skill 请求与校验、候选/定稿事务、记忆提案/承接、IPC/preload、作品包 v5、测试/性能口径与 §十一取舍；Stage 3 关闭，授权进入 Stage 4（先 test-cases/测试，后实现）。

## 变更记录

- 2026-12-21：项目所有者回复「v1.2 design 通过」后创建 Stage 3 tech 草稿，定义新表/迁移 0008、确定性上下文编译、`CreationRuntime`、逐 Skill 请求与严格输出校验、IPC/preload、定稿事务/记忆提案、作品包 v5、测试/性能/CC-EVAL 与待确认取舍。
- 2026-12-21：项目所有者回复「v1.2 tech 通过」；Stage 3 确认关闭，进入 Stage 4 测试与实现。
- 2026-12-22：按所有者指示完成 AI 助手定位收窄，不新增依赖、不新增迁移、不改 IPC/数据库。`src/core/ai-templates.ts` 新增 `AI_ASSISTANT_CAPABILITIES`（六类局部快捷能力）与 `isAiAssistantCapability`；`AiAssistantDialog` 的写作辅助与模板能力只展示六类，新增定位说明及「去章节共创写整章 →」入口（经 `AiAssistantContext.openChapterCreation` 复用 `WorkspacePage.attemptViewChange('coCreation')` 的保存/dirty 守卫）。旧 `chapter_body` 仍在 `AI_CAPABILITIES`、内置模板、历史 DTO 与回退逻辑中保留，仅不再作为新生成入口；关联测试已更新为「入口不提供 `chapter_body`、整章引导到章节共创」，历史/回退仍由原集成测试覆盖。

---

## 附：v1.2.1 实现补充（2026-12-23）

> 相对 v1.2 tech 的增量实现说明；表结构变化仅 0010 一例，其余为服务/契约/UI 层。

### 附-1 迁移 0010（`creation_candidates.kind`、`origin` 扩展）
- `creation_candidates.kind` 增加 `chapter`；`origin_skill` 增加 `chapter-drafter`、`manual`；`scene_id` 允许为空（整章候选与外部粘贴候选不属于单一场景）。
- 迁移实现要点（踩坑记录）：SQLite 不支持直接改 CHECK，必须先重建父表。直接 `CREATE __new → copy → DROP 旧表` 会因 `ON DELETE CASCADE` 清空 `creation_candidate_scenes`、`creation_review_findings`、`creation_memory_proposals` 等子表；`ALTER TABLE ... RENAME` 在 CHECK 使用自限定列名（`"creation_candidates"."kind"`）时会报表重命名解析错误。最终方案：`PRAGMA defer_foreign_keys=ON` → `CREATE TABLE hold_* AS SELECT *` 备份 5 张子表并 `DELETE` → 备份父表 → `DROP` 父表 → 以最终表名重建（CHECK 用非限定列名）→ 回填 → 重建索引 → 恢复子表 → `DROP hold_*`。
- 校验脚本：`node scripts/verify-migration-0010.mjs [library.db]`（默认读 `.dev-data/library.db`，只读源库、在临时副本上迁移）。实测 14 候选 / 8 关联 / 66 线索 / 9 提案 / 11 规划建议 / 1 承接包 行数不变，`foreign_key_check` 无问题，新枚举可插入、非法枚举仍被拒。
- **已知缺口：** `drizzle/meta` 未生成 0010 snapshot；后续若执行 `pnpm db:generate` 需先补齐快照，否则生成的迁移会以旧快照为基准。

### 附-2 提示词单一来源 `src/main/services/creationPrompts.ts`
所有模型请求（scene-drafter / chapter-drafter / planner / review / revision / memory）的提示词拼装集中到该模块，导出 `formatCreationContext`、`tailOf`、`buildSceneDrafterPrompt`、`buildChapterDrafterPrompt`、`buildPlannerPrompt`、`buildReviewPrompt`、`buildRevisionPrompt`、`buildMemorySummaryPrompt`、`buildMemoryProposalPrompt`、`buildJsonRepairPrompt`、`joinPromptParts` 及 `REVIEW_SKILLS`、`PREVIOUS_TAIL_CHARS=400`、`CONTINUITY_SUMMARY_MAX=12`。`run()` 与 `prompt.preview` 调用同一函数，因此预览与真实请求必然一致（A4 的前提）。

### 附-3 `chapter-drafter` 运行路径（A3）
- 新 run kind `chapter-drafter`：`sceneId=null`，`sceneTitleSnapshot = 整章 · <章节标题>`，一次请求、一次校验、一次落库，产出 `kind='chapter'`、`origin='chapter-drafter'` 的候选。
- 逐场景路径保留：后一场景的请求包含前一场景**结尾原文**（`PREVIOUS_TAIL_CHARS=400`）与已完成场景落点清单，减少跨场景断裂与重复。
- 两种路径的候选都不写正文，定稿仍走既有 `finalize.preview/commit`。

### 附-4 契约与 IPC 增量
`CreationRunKind`、`CreationCandidateOrigin` 扩枚举；`CreationPrepareRequest.providerId?`；`CreationRunPrepared.providerId`；新增 `CreationPromptPreview`/`CreationPromptPreviewPart`/`CreationProviderOption`/`CreationProviderConfig`/`CreationTokenUsage`；`CreationContextManifest.notes?`；creation op 增 `prompt.preview`、`providers.get`、`providers.setTask`、`candidates.createManual`、`stats.tokens`。故事圣经新增 `story:providers:get`、`story:providers:setTask` 两个通道（含 zod `storyTaskProviderSchema`）。

### 附-5 功能级服务商绑定（A8）
`src/main/services/ai/providers.ts` 新增 `taskProviderKey/getTaskProviderId/setTaskProviderId/resolveTaskProviderId`，键名 `aiTaskProviderId.<task>`（当前为 `creation`、`story`），值为 `providerId` 或 `null`（表示继承全局 `aiActiveProviderId`）。解析优先级：单次运行 `providerId` → 功能绑定 → 全局默认。章节共创在 run 成功完成后把本次实际使用的服务商写回功能配置（`request.providerId` 非空时），实现「随时临时选，成功后覆盖原配置」。

### 附-6 上下文预算收紧（A6/A10）
- `memoryScore` 确定性打分（场景实体命中、名称/别名命中、计划关键字命中、章节距离、锁定/规则加权），`CREATION_MEMORY_TOP_N=12`、`CREATION_MEMORY_ALWAYS_STATE_CHAPTERS=2`；强制项不参与截断，被裁条目写入 `manifest.notes`。
- `planText` 改为紧凑场景清单（`N. 标题：目标 …；落点 …`），不再在上下文里重复六遍场景六要素；摘要窗口 3→2 章、文风样段 3→2 条。

### 附-7 失败与重试边界（A9/A12）
`askValidated` 只在 `VALIDATION_FAILED`（JSON 不可解析/形状不符）时用 `buildJsonRepairPrompt` 修复重试**一次**；网络、鉴权、超时、空内容等错误不重试，保持「失败即整批原子回滚」。审校引句无法定位时逐条丢弃并计数（A7），不整批失败。

### 附-8 UI
- `ChapterCreationView`：上下文页加「生成方式」选择（整章一次直出默认 / 逐场景打磨），`RunDialog` 加「查看/复制提示词」并内嵌 `PromptPreviewDialog`（分段 `<details>` + 复制全部/单段，`navigator.clipboard` 失败时回退 `execCommand`）；候选页加「粘贴外部正文」对话框；头部加服务商内联选择与本书 token 用量徽标；上下文页展示 `manifest.notes`。
- `AiAssistantDialog`：当前服务区加内联服务商下拉（走既有 `ai.providers.setActive`）。
- `StoryBibleView`：故事圣经专用服务商下拉从头部移到总览页「当前 AI 服务」面板，面板内只有这个下拉（`#sb-provider-select`，选项含「跟随全局默认（<全局服务商> · <模型>）」+ 各服务商），不再显示服务商名称/模型那一行，也没有可见标签（用 `aria-label="故事圣经用哪个模型"` 提供无障碍名）；无任何服务商时显示「尚未配置 AI 服务」提示；切换走 `storyBible.providers.setTask`。
- `ChapterCreationView`：头部服务商下拉（`#cc-provider-select`）与故事圣经写法对齐——首项「跟随全局默认（<全局服务商> · <模型>）」，有选中服务商时显示 `<名称> · <模型>`；下拉宽度按内容自适应（`width: auto; max-width: 360px`，不再是 240px 固定裁剪）；头部操作行不再渲染内容为「章节共创」的占位徽标，只有 `usage.runs > 0` 时才显示「本书 AI 用量 … tokens / … 次」；切换走 `coCreation.providers.setTask`。

### 附-9 测试
新增 `tests/integration/v121-creation-improvements.test.ts`（5 例）：整章直出单请求并记账 token、预览与真实请求同源且不落库、外部粘贴候选版本号递增、功能级服务商切换与单次覆盖优先级、记忆 Top-N 截断与 notes。`tests/integration/v12-creation.test.ts` 两处断言按新行为调整（记忆可选、普通事实可被预算裁掉）。

### 附-10 启动期临时目录依赖修复（0010 实机踩坑）
- **现象：** 所有者本机 `pnpm dev` 打开 `.dev-data` 报「无法启动，已停止更新数据／数据库升级未完成」，`logs/main.log` 只有 `MIGRATION_FAILED`；把同一 `library.db` 复制后用 `node` 跑同一 `drizzle/` 迁移却成功。
- **根因：** 0010 的表重建（`CREATE TABLE hold_* AS SELECT` + 多行 `DELETE` + `DROP`）需要 SQLite 把临时 b-tree 落到系统临时目录；该目录在 Electron 主进程上下文不可用时，SQLite 在迁移中途抛 `SQLITE_CANTOPEN`（`unable to open database file`），被启动层统一翻译成「数据库升级未完成」。同一 `%TEMP%` 用 `node` 写文件正常，因此不能靠「先试写一个临时文件」来判定。
- **改动：** `src/main/db/client.ts` 的 `openDatabase` 固定 `PRAGMA temp_store = MEMORY`（迁移与运行期都不再依赖系统临时目录）；`src/main/services/startup.ts` 新增 `logStartupError`，把原始异常、`cause` 链、`TEMP/TMP`、`os.tmpdir()` 写入 `<数据目录>/logs/startup-error.log`，对外仍返回原有稳定文案。
- **回归用例：** `tests/integration/backups-and-startup.test.ts` 的「migrates a fresh database with temp storage in memory even when the OS temp dir is missing」（`TEMP/TMP` 指向不存在目录仍能完成全量迁移，且连接 `temp_store` 为 `MEMORY`）。
- **口径：** 不引入新依赖、不新增迁移；`temp_store` 只影响临时 b-tree，作品库规模下内存开销可忽略。
