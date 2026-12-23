# v1.1 技术方案 — 故事圣经

> 星尘手稿（Stardraft）· 以已确认事实、证据和确定性规则为地基；AI 只提议，不冒充裁判

**版本：** v1.1 / 1.1.0（已确认 2026-12-21；已人工验收，内部试用就绪）  
**日期：** 2026-12-21  
**阶段：** Stage 3–4 — 技术方案已确认，进入测试设计与实现  
**状态：** ✅ 已确认（2026-12-21，项目所有者确认四点取舍并回复「v1.1 tech 通过」）；进入 Stage 4，按本方案实现并验证。

**输入：** [v1.1 PRD](./prd.md)（已确认）· [v1.1 design](./design.md)（已通过）· [v1.0 tech](../v1.0/tech.md) · [v0.6 tech](../archive/v0.6/tech.md) · [DATABASE](../DATABASE.md) · [TECH_STACK](../specs/TECH_STACK.md) · [TEST_STANDARDS](../specs/TEST_STANDARDS.md) · 现有主进程/渲染层代码。

---

## 一、目标与不可变约束

1. **零误报是架构约束，不是给模型的提示词。** 标为「硬矛盾/风险」的发现只能由主进程的确定性规则引擎，在**已确认/已锁定的事实、明确的生效范围与仍可核对的原句**上产生。AI 的语义审查结果只能进入单独的 **「待核对（AI 线索）」**，不进入硬矛盾/风险计数；作者把 AI 提取的事实逐项确认后，确定性规则才能在后续检查中给出硬结论。信息不足、范围未知、来源过期、冲突解释未确认时一律不报硬结论。
2. **AI 只提议。** `canon-extractor`、`memory-steward` 的 AI 输出只能写 AI 运行/候选/摘要草稿；不能直接改 `story_entries`、`setting_entities`、`plot_threads`、正文、已确认摘要。作者确认才走正常事务并留下确认来源。
3. **只读审查，不阻断写作。** 本地规则与 AI 辅助都不改正文/设定/剧情线；报告与处理状态只是本地数据。审查失败不改变任何已确认内容，不阻断自动保存、切章、关闭或导出。
4. **只在显式动作时联网。** 只有用户点确认 Dialog 的「开始抽取/开始 AI 辅助审查/生成摘要草稿」才调用既有 OpenAI 兼容服务；沿用 v0.6 的服务商/模型/加密 Key、`net.fetch`、超时/中止、脱敏规则。不后台定时、不自动重试、不自动续跑；取消/失败/非法输出不落半截候选/报告/摘要。
5. **单写者与安全边界。** 主进程唯一写 SQLite；渲染层仅白名单 typed IPC；不新开任意 URL/凭据/任意请求体。AI 返回的文本/引用按不可信数据处理，不执行 HTML/Markdown 原始标签、不成为 SQL 片段。
6. **不新增依赖。** 继续使用既有 Drizzle/Zod/React/Radix/TipTap、主进程 `crypto` 与 v0.6 AI 客户端；不引入图数据库、向量库、LangChain、状态机库、额外 Markdown/图谱依赖。若实现发现必须新增，先更新 `TECH_STACK` 决策并回评审，不静默安装。
7. **兼容与数据安全。** 新 schema 走 Drizzle 生成的 `0007` 正向迁移；升级先完整性检查与迁移前备份，失败不覆盖原库；v1.0 的所有表/备份/作品包 v1–v3 保持可用。不弱化现有 autosave、snapshot、backup、CSP、sender 校验或 `synchronous=FULL`。
8. **版本与门控。** tech 确认前只写文档；确认后实现时 `package.json` 升 `1.1.0`、生成迁移与测试。没有主进程重构以外的范围扩张，不顺手实现 v1.2+。

---

## 二、模块划分

| 层 | 新增/修改 | 责任 |
|---|---|---|
| `src/core/story-types.ts` / `src/shared/types.ts` | 新增类型 / DTO | Story Bible 的公开实体、状态、候选、运行、报告 DTO 与枚举；不把 DB Row 直接泄漏给渲染层 |
| `src/core/story-schemas.ts` | 新 | Zod：手工输入、AI 结构化输出信封、kind/payload 判别联合、证据/范围/状态转换校验；前后端共享的输入 schema 放 `shared/schemas.ts` 或重导出 |
| `src/core/story-evidence.ts` | 新 | 从 ProseMirror 文档提取纯文本、LF/NFC 规范化、定位原句、精确范围/摘要；证据有效性比较；摘要 source fingerprint；纯函数 |
| `src/core/story-rules.ts` | 新 | 确定性规则引擎（封闭规则集/版本）；输入只读快照，输出硬矛盾/风险/建议及证明引用；不做网络/DB/时间之外的隐式状态 |
| `src/core/story-summary.ts` | 新 | 摘要覆盖范围、source hash/stale 判定、AI 草稿规范化、长度限制 |
| `src/core/story-proposal.ts` | 新 | 候选 payload 规范化、依赖解析（新实体 localKey）、冲突比较/展示旧→新、批量接受计划（不写库） |
| `src/main/services/story/repository.ts` | 新 | 参数化 Drizzle 查询、事务 helper、故事圣经 revision 递增、软删过滤、分页/筛选/索引查询 |
| `src/main/services/story/entries.ts` | 新 | 事实/状态/规则/知识/观察的 CRUD、确认/锁定/解锁/作废/恢复、证据写入校验、并发版本检查 |
| `src/main/services/story/linked.ts` | 新 | 人物/实体/关系/时间线扩展、`plot_threads`+承诺扩展的适配，复用现有 settingLibrary/plotThreads 校验 |
| `src/main/services/story/proposals.ts` | 新 | 候选收件箱查询、逐项/批量接受/拒绝、冲突/依赖检查、作者确认事务 |
| `src/main/services/story/audit.ts` | 新 | 读取已确认快照→调用规则引擎；保存报告/发现；陈旧判定；处理状态；可复现 ruleSetVersion/revision |
| `src/main/services/story/summaries.ts` | 新 | 摘要/文风档案 CRUD、确认/草稿/过期、source hash；AI 草稿合入 |
| `src/main/services/story/ai.ts` | 新 | 复用 `AiProviders`/`ai/client.ts` 的已配置服务发起结构化 JSON/摘要请求；构造受控 Prompt；证据校验、输出大小/批次上限、错误映射；不经过 v0.6 `ai_generations` 历史表 |
| `src/main/services/story/runtime.ts` | 新 | `StoryBibleRuntime`：显式 run 的 per-run AbortController、阶段/进度事件、取消、终态事务、启动恢复 `running→failed/interrupted`；不自动重试/续跑 |
| `src/shared/{types,schemas,ipc,api}.ts`、`src/preload/index.ts`、`src/main/ipc/{handlers,register}.ts`、`src/main/index.ts` | 修改 | `storyBible.*` typed API/通道、update ABI、run 事件监听/注销、main 服务装配、窗口/启动恢复；只有固定白名单 |
| `src/renderer/src/components/StoryBible*.tsx`、`WorkspaceViewBar.tsx`、`WorkspacePage.tsx`、`SettingLibraryView.tsx`、`PlotThreadsView.tsx`、`styles/app.css` | 修改/新增 | 一级入口、八个二级页签、候选收件箱、编辑表单、审查运行 Dialog/报告证据卡、过期/状态/焦点/响应式；保留旧视图可用 |
| `drizzle/0007_v11_story_bible.sql`、`drizzle/meta/*`、`src/main/db/schema.ts` | 新/修改 | 新表/索引/CHECK/FK 与必要扩展列；由 Drizzle 生成，不手改生成元数据 |
| `src/main/services/{workPackages.ts,backups.ts,...}`、`src/main/db/...` | 修改 | 备份/恢复自动含新表；作品包升级 v4（见 §六）；迁移前备份/重启恢复/回收生命周期 |
| `tests/unit/v11-*.test.ts`、`tests/integration/v11-*.test.ts`、`tests/e2e/v11.spec.ts`、`tests/fixtures/story-bible-eval/*` | 新 | 规则正反例、证据/摘要、迁移/备份/包、AI fake 注入、E2E；真实模型 `SB-EVAL` 独立门控 |

不做通用插件/推理框架/向量索引/图数据库/模型路由器；不为未来 v1.2 生成功能预留表。

---

## 三、数据模型与迁移 0007

所有新表沿用 SQLite 外键开启、WAL/FULL、毫秒时间戳、text 主键 UUID；CHECK/json_valid/FK 与索引由 Drizzle schema 定义并生成迁移。**表名/字段以下是实现契约，JSON payload 的精确 TypeScript/Zod 类型以 `story-types.ts`/`story-schemas.ts` 为单一来源。** 既有表明细见 [DATABASE](../DATABASE.md)。

### 3.1 `story_entries` — 已确认故事记忆（事实/状态/规则/知识/观察）

`story_entries` 只存作者确认或手动录入的 canon；AI 候选不写这里。统一表减少平行对象，但 `kind` + `payload_json` 按判别联合强校验，`subject_entity_id/predicate_key/value_text/scope_*` 为可查询的规范化投影，不允许只写自由文本而无法核对。

| 字段 | 类型/约束 | 说明 |
|---|---|---|
| `id` | text PK | `randomUUID()`，主进程生成 |
| `work_id` | text NOT NULL FK works ON DELETE CASCADE | 作品级 |
| `kind` | text NOT NULL CHECK `fact/state/rule/knowledge/observation` | observation 为章节内被作者确认的动作/在场事实（如角色行动、使用某物、运用知识）；UI 可归入事实类。 |
| `subject_entity_id` | text NULL FK setting_entities ON DELETE SET NULL | 状态/知识/观察的主体；无实体事实可为空；删除实体不级联删事实，但规则不再以缺失实体作硬结论 |
| `predicate_key` | text NOT NULL | 稳定语义键（注册表内，如 `life_status`/`location`/`has_item`/`knows`/`ability_rank`/`acts`/`uses_item`/`applies_knowledge`）；自由自定义规则用 `custom:*`，仅展示/提醒不参与硬结论 |
| `value_text` | text NOT NULL DEFAULT '' | 面向查询/相等的文本；结构化值同时进 payload |
| `payload_json` | text NOT NULL CHECK json_valid | 按 kind 校验的结构化值（状态值、规则限制/代价/例外、知识对象/模式、观察动作等）；禁止存可执行代码/SQL |
| `statement` | text NOT NULL CHECK trim 1–2000 | 作者可读完整陈述（中文自然语言） |
| `scope_from_chapter_id` | text NULL FK chapters ON DELETE SET NULL | 生效起始章（含）；NULL 表示最早/未知，按“未知”不用于需要边界的硬规则 |
| `scope_to_chapter_id` | text NULL FK chapters ON DELETE SET NULL | 生效结束章（不含）；NULL 表示无已知结束。两边界同非空必须 from 在前（服务层按作品树顺序校验） |
| `story_time_text` | text NOT NULL DEFAULT '' | 故事内时间（可空/相对/未知） |
| `status` | text NOT NULL CHECK `confirmed/locked/void` | 只能按转换表改；作者保存后 confirmed，可锁定/解锁/作废/恢复；无 AI 直接写 |
| `origin` | text NOT NULL CHECK `manual/ai_confirmed` | 作者手录或从已接受候选创建；审计保留 |
| `notes` | text NOT NULL DEFAULT '' | 作者备注 |
| `confirmed_at` / `locked_at` / `voided_at` / `created_at` / `updated_at` | integer NOT NULL 或 NULL | 时间证据；锁定/作废保留原确认时间 |
| `version` | integer NOT NULL DEFAULT 1 CHECK ≥1 | 乐观并发；每次语义/状态修改+1，候选/表单提交带 expectedVersion，过期返回 CONFLICT 并重载 |

- **kind 判别 payload：** `state` 至少支持受控状态键 `life_status`（alive/dead/unknown/…明确枚举）、`location`、`injury`、`possession`（持有/丢失/毁坏）、`goal`、`stance` 及 `custom:*`；`rule` 存规则键、适用对象、允许/禁止、等级/数值限制、代价、限制条件、逐条例外及每条例外依据；`knowledge` 存 knower/subject、命题或目标 entryId、模式 knows/unaware/believes；`observation` 存观察键/动作对象/明确章内主体；`fact` 存一般可核对断言。`unknown`/未填不是否定，任何规则不把未知当反证。
- **锁定：** `locked` 为作者保护；AI/候选/批量接受不能选择锁定目标。解锁需显式操作并保留记录。作废是软归档，不物理删除；默认查询过滤 void，可在归档筛选查看/恢复。物理删除仅随作品/章节外键或备份恢复；不提供随手硬删 canon。
- **实体/章节删除：** 硬删章节使 scope/evidence 引用置 NULL（不再用旧范围触发硬结论）；软删章节默认不在范围校验/审查活动章内，恢复后按 FK 重新可用；删实体会把主体置 NULL但 `statement` 末尾快照保留，UI 标“来源实体已删除”，规则不据此出硬结论。
- **索引：** `(work_id, status, kind)`、`(work_id, subject_entity_id)`、`(work_id, predicate_key)`、scope 列辅助；全文/大列表筛选用参数化 LIKE+分页，v1.1 不新建 FTS 表，500 实体/数千事实目标见 §九性能。

### 3.2 `story_entry_evidence` — 原文引用

| 字段 | 类型/约束 | 说明 |
|---|---|---|
| `id` | text PK | uuid |
| `entry_id` | text NOT NULL FK story_entries ON DELETE CASCADE | 每条证据归属一个已确认条目 |
| `chapter_id` | text NULL FK chapters ON DELETE SET NULL | 来源章；删除后 no active proof |
| `chapter_title_snapshot` | text NOT NULL DEFAULT '' | 历史可读标题 |
| `quote_text` | text NOT NULL CHECK trim 1–2000 | 从规范化章节纯文本截取的精确原句（LF/NFC，保留标点） |
| `quote_start` / `quote_end` | integer NULL CHECK 范围 | 在提取时规范化文本中的 [start,end) 位置；用于定位；原文改动后不盲信旧偏移，重新定位/标 stale |
| `quote_digest` | text NOT NULL | SHA-256 规范文本摘要；快速判定；以重新定位校验为准 |
| `created_at` | integer NOT NULL | |

- 写入/接受候选/手工证据时必须重新读取该章已保存正文，规范化后验证 quote 精确存在（允许选择连续段落/跨段引用时用换行规范）。找不到→VALIDATION_FAILED/候选仍待处理，不落证据。源文后续变化时读取计算 `evidenceCurrent`（章存在且未删除、quote 仍可定位）；旧偏移失效但 quote 仍存在可重定位，UI 显示“来源已变更可重新核对”，规则只在 `evidenceCurrent=true` 时用该观察作证明。
- 允许作者在无原文依据下手工创建状态/事实吗？PRD 允许来源可空但必须显式标“未提供依据”；此时 `status=confirmed` 仍可供作者阅读/人工推演，但**需要双侧证据的硬矛盾/风险规则不使用无证据或未提供依据的条目作结论**；UI 显示“未提供依据”，AI 不得自动补假引用。作者之后可补证据。锁定亦不能把无证据条目变成机器可证明依据。

### 3.3 `story_proposals` — AI 候选收件箱

| 字段 | 类型/约束 | 说明 |
|---|---|---|
| `id` | text PK | uuid |
| `work_id` | text NOT NULL FK works ON DELETE CASCADE | |
| `run_id` | text NOT NULL FK story_runs ON DELETE CASCADE | 批次来源；取消/失败的 run 无候选 |
| `kind` | text NOT NULL CHECK `entity/fact/state/rule/knowledge/observation/timeline/commitment/voice` | 与 `payload_json` 判别联合；摘要草稿直接进 summaries，不太算收件箱候选 |
| `operation` | text NOT NULL CHECK `create/update` | update 必须带 targetId/expectedVersion 并显示旧→新 |
| `target_id` / `target_version` | text NULL / integer NULL | 仅 update；目标必须存在且属于本作品；接受时重新检查锁定/version |
| `payload_json` | text NOT NULL CHECK json_valid | 按 kind Zod 校验；新实体用 `{localKey}` 临时引用，其他候选可引用同 run 的 localKey |
| `evidence_json` | text NOT NULL CHECK json_valid | 非空数组：chapterId、quote、可选定位；必须以章节当前正文验证；无证据不能落候选（摘要草稿除外，摘要不是候选） |
| `rationale` | text NOT NULL DEFAULT '' | 简短解释；非思维链；≤1000 字 |
| `status` | text NOT NULL CHECK `pending/accepted/rejected/stale` | 初始 pending；stale 用于关联实体/章节已删除/版本过期，需作者重新抽取；拒绝不改目标 |
| `conflict_json` | text NULL CHECK json_valid | server 计算的冲突摘要（目标锁定/旧值/新值/依据引用），只读展示；接受时再算一次，不允许只用旧标记绕过 |
| `created_at` / `decided_at` / `updated_at` | integer | 作者操作时间本地记录，不采集身份/遥测 |

- 候选是持久化的「待确认」：run 成功完成时在**同一事务**中保存 run 终态和整批候选；运行失败/取消/中断无新候选。关闭应用未处理候选仍在收件箱。拒绝留档（已拒绝筛选）；不自动清除 pending。批量接受到普通候选可一次事务全成功/全回滚；有依赖 localKey 的新实体先创建再引用；若选中事实依赖未选实体→整批拒绝并提示哪些依赖缺失或者仅对可解析项提交（tech 选：**整批预检失败不写任何数据**，响应列缺失依赖；用户调整勾选后重试）。接受写入对应 canon 表 + evidence，proposal→accepted；失败回滚所有状态。
- 与锁定冲突：在提取时计算 `conflict_json` 标“与已锁定事实冲突”；UI 不能批量接受 conflict 项（需单独“作为变更确认”请求带目标 expectedVersion）。接受冲突变更时：仅在目标未锁定或作者已在同一请求显式解锁/确认时写新 entry 版本（旧值保留 history 或作废旧 entry+新 entry，见 §3.4）；接受后仍不会自动锁新值。

### 3.4 `story_entry_revisions` — 作者确认/变更历史

| 字段 | 类型/约束 | 说明 |
|---|---|---|
| `id` | text PK | uuid |
| `entry_id` | text NOT NULL FK story_entries ON DELETE CASCADE | |
| `version` | integer NOT NULL | 该 entry 的版本号 |
| `changed_at` / `changed_fields_json` | integer NOT NULL / text NOT NULL | 修改字段/旧值→新值（仅文本/结构化快照；含状态转换） |
| `actor_kind` | text NOT NULL CHECK `author_manual/author_proposal_accept/author_conflict_resolve` | 本机单用户，不存账号 PII |
| `proposal_id` | text NULL | 来源候选可选（无 FK 或 SET NULL，保留审计） |

- 手工编辑确认/锁定/解锁/作废/恢复/接受候选/冲突裁决均事务内写新版本/审计；不物理删旧值。版本用于乐观并发与审查可复现，不代替 SQLite 备份。`locked` 变更不放宽成任何 AI 自动写。
- 关联：`setting_entities` 本身沿用现有关系/标签/章节表；v1.1 的 `story_entries` 以 FK 引用实体，不复制人物档案。删除实体的行为见 §3.1，既有 `timeline_events` 和 `plot_threads` 见下。

### 3.5 时间线、伏笔扩展（复用既有表，不另建平行事实）

- **时间线：** 在 `timeline_events` 增 `time_kind text NOT NULL DEFAULT 'unknown' CHECK (time_kind IN ('ordered','relative','unknown'))`（现有 `time_label` 保留为故事时间显示文本；旧行默认 unknown 表示“旧数据未声明”）。在 `timeline_event_chapters` 增 `narrative_role text NOT NULL DEFAULT 'present' CHECK (narrative_role IN ('present','flashback','mentioned'))`；旧关联按 present，迁移不改含义。事件仍属原作品、原排序/拖拽 API；v1.1 的详情/保存可带新列，旧 `chapterIds` API 保持默认兼容。需要 SQLite 重建时由 Drizzle 生成，复制全部旧行并验证外键/行数/内容，不直接 `DROP` 丢数据。
- **伏笔/承诺：** 复用 `plot_threads`（名称/类型/旧状态/备注）与 `plot_thread_chapters`。新增一对一扩展 `story_commitments`：`thread_id PK FK plot_threads ON DELETE CASCADE`、`work_id FK works CASCADE`、`expected_from_chapter_id`/`expected_to_chapter_id` FK chapters SET NULL、`tracking_state text CHECK ('tracking','resolved','abandoned') DEFAULT 'tracking'`、`last_progress_chapter_id FK chapters SET NULL`、`resolved_chapter_id FK chapters SET NULL`、`reason text DEFAULT ''`、`updated_at`。回收/推进证据用 `story_commitment_evidence`：`id PK`、`thread_id FK CASCADE`、`chapter_id FK SET NULL`、`chapter_title_snapshot`、`quote_text/quote_digest/quote_start/quote_end`、`kind CHECK ('progress','resolved')`、`created_at`。
  - 旧情节线行没有 extension 时读为 `tracking`（旧状态已 resolved/paid_off 则视为作者已标记回收）；v1.1 的 `tracking_state` 为承诺追踪的权威；作者在故事圣经确认回收/放弃/延期时同事务更新 extension、必要的旧 `plot_threads.status`（能对应则同步；`abandoned` 只在 extension 表达，旧 UI 读适配后的显示，不破坏原 SQL CHECK）并写证据。AI/thread-auditor 不能直接改这些状态；它们只报告逾期/缺证据等。
  - `未设期限` = expected_from/to 至少一端 NULL；`逾期`只在 expected_to 非空且当前审查章序号已超过该窗口且 tracking=tracking 时由确定性规则产出。expected_to 是作者确认的限制，不以推测补。
- **世界规则/人物档案/关系：** 仍存 `setting_entities` 等原表；新增的规则约束/知识/状态在 story_entries 中以 entity id 引用，不复制实体名称。`setting_entities` 现有角色口吻/关系显示仍由旧 service 负责。

### 3.6 摘要、文风档案

- `story_summaries`：`id PK`、`work_id FK CASCADE`、`target_kind CHECK ('chapter','volume')`、`target_id text NOT NULL`（chapter/volume id 快照；写时校验存在且属于本作品，无强制 FK 以保留已删目标的陈旧记录）、`target_title_snapshot text`、`range_from_chapter_id/range_to_chapter_id`（章节摘要为同一章；卷摘要按当时卷顺序范围快照，NULL 兼容旧卷）、`content text CHECK trim 1–4000`、`status CHECK ('draft','confirmed','superseded')`、`origin CHECK ('manual','ai')`、`provider_name/model` nullable（AI 草稿显示来源）、`source_hash text NOT NULL`（生成/确认时的规范化 source fingerprint：适用章节 id/title/updatedAt/content_json 的稳定 SHA-256；不含随机/时间）、`generated_at/confirmed_at/created_at/updated_at`、`version int`。每个目标同一时刻最多一份 confirmed + 一份 draft（唯一部分索引）；历史 confirmed 在替换时置 `superseded` 并保留审计，不物理覆盖。写摘要时计算当前覆盖 hash；`isStale = hash != current` 读时计算。已确认摘要 `confirmed_at` 非空；AI 草稿 `origin='ai'`、`status='draft'`。旧摘要过期仍可读。
- `story_voice_profiles`：`id PK`、`work_id FK CASCADE`、`scope CHECK ('narrative','character')`、`entity_id FK setting_entities SET NULL`（character 必填，narrative 必 NULL）、`name`、`pov`/`tense` 短文本可空、`style_notes text DEFAULT ''`、`forbidden_phrases_json text CHECK json_valid`（字符串数组，≤100 条×≤50 字）、`created_at/updated_at/version`。每个 work 至多一个 narrative profile（部分唯一索引），每个 character 至多一个（entity 存在时唯一；论文/实体删除保留 profile 标缺）。
- `story_voice_samples`：`id PK`、`profile_id FK story_voice_profiles CASCADE`、`chapter_id FK chapters SET NULL`、`chapter_title_snapshot`、`quote_text`（≤2000）、定位/digest 同上、`note text`、`created_at`。手工/AI 候选确认才写；样本不是规则证明，仅文风参考。

### 3.7 运行、报告与发现

- `story_runs`：`id PK`、`work_id FK works CASCADE`、`skill CHECK ('canon-extractor','continuity-auditor','thread-auditor','memory-steward')`、`mode CHECK ('local','ai')`、`scope_json CHECK json_valid`（kind/ chapterIds/range/是否只规则等，canonical JSON）、`status CHECK ('running','completed','cancelled','failed')`、`stage text`、`processed/total integer DEFAULT 0 CHECK ≥0`、`provider_name/model nullable`、`error_code/error_message` 脱敏、`usage_*_tokens` nullable（仅服务商返回）、`created_at/updated_at/finished_at`、`interrupted boolean DEFAULT false`。不存 API Key/完整 Prompt/正文。启动恢复把所有 running 置 failed（`error_code='interrupted'`, `interrupted=1`），无自动续跑。
- `story_reports`：`id PK`、`work_id FK CASCADE`、`run_id FK story_runs CASCADE`、`parent_report_id text NULL FK story_reports ON DELETE SET NULL`、`skill CHECK ('continuity-auditor','thread-auditor')`、`mode CHECK ('local','ai_tips')`、`scope_json`、`rule_set_version text`、`story_revision integer`、`scope_snapshot_json`（每个涉及章节的 id/title/updatedAt/是否删除；仅元数据不含全文）、`provider_name/model nullable`、`completed_at/created_at`。**权威 hard/risk 报告一律 `mode='local'`；可选的 AI 线索结果保存为 `mode='ai_tips'` 且 `parent_report_id` 指向本地报告，只存 unverified tips。** 本地阶段完成即落 local report，AI 阶段失败/取消不使该本地报告失效。最新本地报告由查询选 `ORDER BY created_at DESC`，AI 线索按 parent 关联展示。读时 `stale`：当前 `story_revision` 不同，或 scope 内任一章节 updated_at/存在性变化，或相关证据 `evidenceCurrent=false`。旧报告仍可读，不伪最新。
- `story_findings`：`id PK`、`report_id FK story_reports CASCADE`、`work_id FK works CASCADE`、`kind CHECK ('deterministic','ai_tip')`、`severity CHECK ('hard','risk','suggestion','unverified')`、`rule_id text NULL`（确定性规则如 `life-status-acts/v1`）、`category text`、`title text`、`explanation text`、`suggestion text`、`status CHECK ('open','handled','ignored','false_positive') DEFAULT 'open'`、`note text DEFAULT ''`、`evidence_json text NOT NULL CHECK json_valid`（当前章引用快照+定位/可用性）、`basis_json text NOT NULL CHECK json_valid`（确定的 entry/thread 依据+版本+引用快照；ai_tip 为模型依据/引句，可为空数组但必须有当前章引用）、`dedupe_key text`、`created_at/updated_at`。**严格约束：`severity IN ('hard','risk')` 必须 `kind='deterministic'` 且 `rule_id IS NOT NULL`；`kind='ai_tip'` 只能 `unverified`（应用层+CHECK 双保）。** `ai_tip` 单独展示为“待核对（AI 线索）”，不纳入硬矛盾/风险计数；作者可忽略/标待证，但不能把它改成硬矛盾；只有作者把 AI 提议的事实确认后重跑规则，才会产生确定性 hard/risk。
- `story_work_revisions`：`work_id PK FK works CASCADE`、`revision integer NOT NULL DEFAULT 0`、`updated_at`。任何确认/锁定/解锁/作废/恢复/接受候选/证据变化/摘要确认/承诺状态/时间线/文风确认写入的同事务 +1；纯 AI 运行/报告状态不改 canon revision（报告保存时记录当时 revision）。无热点问题：单用户本地 DB，单行 `INSERT ... ON CONFLICT DO UPDATE SET revision=revision+1`。

### 3.8 迁移、初始化与生命周期

- Drizzle 生成 **`0007_v11_story_bible.sql`**：建新表/索引/FK/CHECK；时间线/情节线如需 ALTER/重建由 Drizzle 生成并经夹具比对；无数据回填（旧数据默认语义由读取适配）。保留旧表原字段与旧 API 形状（可加可选字段）；不自动创建示例故事圣经。
- 启动：迁移前仍完整性检查+ `pre_migration` 备份+幂等；迁移后把 `story_runs.status='running'` 标 failed interrupted；不自动开始 AI/规则审查。v1.0 数据库、回收站/备份/设置、AI provider/templates/history 原样保留。
- **删除语义：** 删作品→所有 story_* 与既有 plot/timeline 关联按 work_id FK cascade；回收站软删作品保留数据，恢复重现，彻底删除才级联；章节软删→不删 evidence/报告快照，规则默认只审未删除章，已删来源标 source unavailable；硬删章节→SET NULL 并按规则不再把缺章当证明；删实体→entry 主体 SET NULL 但保留陈述/历史；删除线程→commitment/evidence cascade；删摘要目标→summary 保留为 stale 快照？建议章节/卷硬删时 summary 目标不存在→ `source_unavailable` 不参与覆盖计数；不因删章自动删历史报告。具体 cascade 与此一致。
- `story_entries` 等 canon 数据只由作者操作或接受已确认候选产生；没有后台清理程序；历史报告/拒绝候选保留直到随作品删除或用户后续 clear（v1.1 不新增全清 UI；体量小）。

---

## 四、确定性审查与零误报设计

### 4.1 结论来源严格分层

```text
作者手工 / AI canon-extractor 候选（带原文）
        ↓ 作者逐项确认
confirmed / locked story_entries + 有效证据 + 已确认 timeline/commitment
        ↓ 主进程纯函数 rule engine（无网络、无模型）
hard / risk / suggestion  (deterministic，可复现)
```

```text
已确认事实 + 选定章节正文 → AI（可选）→ 仅 ai_tip / unverified「待核对」
                                        不改 canon、不进 hard/risk 计数
作者若认可 → 转成候选事实确认入账 → 重跑确定性规则 → 才能成为 hard/risk
```

- **报告可信度声明：** 硬矛盾/风险只来自规则引擎；AI 线索明确标“AI 线索待核对，不是结论”。审查模式 `AI 辅助` = 本地规则结果 + 可选 AI 待核对线索；不把模型自评当验证。`thread-auditor` 纯确定性，无 AI 也完整可用。`continuity-auditor` 的本地规则部分离线可用。
- **规则输入快照：** `{workId, chapterOrder:[{id,title,updatedAt,volumeId,sortOrder,deletedAt}], entries:[active confirmed/locked with versions/evidenceCurrent], timeline..., commitments...}` 在主进程内存只读，不在规则中查网络/读未确认候选。所有比较为 typed/valueText 的明确规则，不做模糊字符串猜测。
- **规则封闭集（v1，`STORY_RULE_SET_VERSION='story-rules-1'`）：** 初版只实现以下类型；任何不在注册表的规则/自由文本永不冒充 hard/risk。
  - `life-status-acts`：锁定/确认的 `life_status=dead` 在章 N 生效、无之后 confirmed alive/复活 transition，且章 N 存在已确认 observation `acts/present` 主体为该人且未标注为回忆/幻象/冒充（observation payload 显式 flags）→ hard。若仅 AI 提“可能是回忆/同名”而未确认，不自行弥补；模型线索只 unverified。
  - `possession-use`：已确认 possession=lost/destroyed 在范围内且 observation uses_item 该物→ hard。
  - `knowledge-boundary`：已确认 knowledge mode=unaware 且 observation applies_knowledge/uses_information 指向同一 proposition/event，无已确认 learning transition→ hard；knows 与 unaware 冲突且范围重叠→ hard/需裁决。`believes` 不等于 knows。
  - `ability-rule-violation`：作者建立并锁定的结构化规则有可比较等级/上限/禁用及 observation requires_rank/ability，且无命中已确认 exception→ hard；纯文字 rule 或没有明确比较条件→不产生 hard。
  - `timeline-order`：已确认有序事件/章范围形成可证明循环或明确 `before` 关系与叙述位置矛盾→ hard；仅有未知/相对标签或倒叙→不报。
  - `overlapping-facts`：同一 work+subject+predicate+scope 同时存在两条 confirmed/locked 且值枚举互斥（如 dead vs alive，无 transition/exception）→ hard，作为需作者裁决的账本冲突；未知/void/候选不算。
  - `thread-overdue`：commitment expected_to 明确、tracking=tracking、当前被审章在其后且无 confirmed resolved/paid_off/abandoned→ risk（仅作者设的预期）；未设期限→ suggestion 或什么也不报；临期/久未推进为 suggestion，由阈值/规则版本固定（具体阈值 tech 实施时写入 `story-rules.ts` 常量并测试）。
  - `thread-resolved-no-evidence`：作者 tracking=resolved 或旧 status 已回收但无任何已确认回收证据/章节→ risk「回收标记缺证据，待补」。不自动把状态改回。
  - 任何 `custom` predicate、未知故事时间、未提供依据/证据过期观察、软删/硬删章节、AI 候选、模型推断均不参与 hard/risk。
- **输出与去重：** 每条 `{ruleId, ruleVersion, severity, category, entityIds, scopeChapterId, premiseEntryIds+versions, evidenceRefs, dedupeKey, message, suggestion}`；message 模板不引入模型猜测。同 dedupeKey 合并保留最强 severity/引用；同一规则对已处理 suppress？报告生成新 findings open；旧报告处理状态不静默搬到有实质变化的新 finding（若 dedupe/证据完全相同可选保留作者 ignored/false_positive 需谨慎，先标“上次处理：忽略”提示，不自动重新标硬矛盾）。作者明确忽略/误报后新报告不应强制反复弹窗；查询默认可隐藏 ignored 但计数可显示未处理/已忽略，不隐瞒总数。 
- **验证规则：** `story-rules.ts` 纯函数单元测试逐条正例/负例（未知、void、候选、回忆、例外、证据 stale、范围不覆盖、人物同名歧义、缺失 scope 等全部不触发）。所有 hard/risk 输出的证明必须可追溯到 confirmed/locked entry + current evidence；缺失则规则不得输出该结论（返回 invariant violation/test fail）。任何作者标记 false_positive 的 deterministic finding 视为 bug 缺陷进入修复/夹具回归，不通过删除样本“修复”。
- **AI 角色：** `continuity-auditor` 的可选 AI 调用只返回 `{category,title,explanation,chapterQuote,basisQuote?}` 的线索包；服务端校验引用后存 `kind='ai_tip',severity='unverified'`。它可以提示“上章结尾与开头可能不接/规则可能被绕过”等无法严格形式化的问题，但只能作者核对。任何模型返回 `severity:'hard'` 或要求直接写 canon 的字段一律 schema 拒绝/忽略（不支持）。`thread-auditor` 不调用模型。`canon-extractor` 输出 proposals。
- **AI 真实质量评测 `SB-EVAL`：** 见 §八，确定性硬/风险零误报 100% 自动门槛；真实模型抽取/线索另行报告，不以 LLM 自行打分作为通过。

---

## 五、服务、事务与接口

### 5.1 关键事务与校验

- 所有写操作使用 `db.transaction`：验证 work/entity/chapter 归属与状态→Zod/领域校验→写 canon/证据/版本→`story_work_revisions` +1→返回 DTO。错误用 `AppError` 稳定错误码：沿用 `VALIDATION_FAILED/NOT_FOUND/CONFLICT/IO_FAILED` 等，新增必要码在 shared types/错误映射集中定义，不把底层 SQL 错误抛给渲染层。
- 写入锁定项被普通 update 请求修改→ `CONFLICT`（含当前 version/需解锁提示）；接受候选/冲突裁决只通过 `ProposalsService` 的明确路径，不能借普通 CRUD 绕过。乐观并发：DTO 带 `version`，请求带 `expectedVersion`；过期重载提示，不静默合并。
- **手工创建**：保存直接 confirmed（origin manual），锁定可单独操作；可先保存再锁；作者输入的证据先验证当前章原文再写 evidence。
- **候选接受**：重新验证 pending、非锁定冲突、target version、引用实体/章节未删、证据仍可定位、依赖 localKey；失败整批回滚不写；冲突需用独立 `resolveConflict({proposalId, expectedVersion, decision:'accept_change'|'keep_original'})`（或对应字段）显式。接受成功后写 target canon（new version + revision history）、复制证据（AI 来源标注 origin ai_confirmed）、proposal accepted，同一事务。
- **拒绝**：proposal pending→rejected，写 decidedAt；不删目标/证据。stale 候选由读取/接受时计算，不假装 pending 可接受。
- **报告处理**：finding status transitions open↔handled/ignored/false_positive 可撤销/重开，note 可选；仅更新 finding/report 状态，不改 canon/正文，不递增 canon revision。记录作者处理的本地时间。
- **摘要**：手工新建/编辑保存为 `confirmed`；已有 confirmed 被作者确认替换或采用 AI 草稿时，旧 confirmed 在同一事务置 `superseded` 保留版本审计，新内容为 confirmed。AI 草稿 `origin=ai,status=draft` 单独存放，不覆盖 confirmed；丢弃草稿只删 draft。source hash 用 content JSON/title/updatedAt/序号，章节变更即 stale；AI 摘要生成为一次 run（skill memory-steward, mode ai）终态连同 draft 写入。
- **时间线/承诺/文风**：沿用原表/服务校验，对新增字段/extension 同一事务更新；旧 API 不提供新字段时用默认，不破坏 v0.3/v0.4 UI 与测试。旧情节线编辑仍可用，不在 v1.1 移除旧视图。

### 5.2 `StoryBibleRuntime` 运行状态机

`idle → preparing → local_rules → ai_request(可选，按章) → validating → completed`；任何阶段可 `cancelled`/`failed`，启动恢复 `failed(interrupted)`。运行内存表 `Map<runId,{controller,phase,...}>`；为避免并发写报告与重复费用，**同一 work 同一时刻只允许 1 个 story run**，冲突返回 `BUSY`。取消只中止对应 run。事件通道 `storyBible:runEvent` payload `{runId, workId, skill, mode, status, stage, processed, total, error?}`，只发当前窗口；不推正文/证据/Prompt/Key/Token 流。完成事件由 renderer 用 `role=status` 适量提示。

- **prepare → start：** `prepare` 从 DB 重新计算 scope/target、输入摘要、预计批次数/字符量与 provider/model，返回短期 confirm token；UI 确认后 `start` 只接受匹配且未过期的 token，数据/配置变更（含模型或所选章节正文变更）返回 `STALE_PREPARE` 重新确认。token 只在主进程内存/短期映射，不接受 renderer 自定义 Prompt、URL、模型或密钥。
- **canon-extractor：** 一次确认后按章节顺序每章一个受控 JSON 请求（默认每请求仅当前章正文 + 已有实体名/别名；单章上限沿用 50k，另有 `STORY_AI_MAX_INPUT_CHARS`；超限返回可读错误并让作者缩小范围，不静默截断半章）。请求前显示总章数/预计请求数/估算字符/模型及“费用由服务商结算”。中途取消/失败/中断：中止当前请求、不调度下一章、丢弃本 run 全部候选；既有收件箱与 canon 不变。全部成功并逐项校验后才在一个事务中写 run completed + 全部候选。作者可手动重试/缩小范围，无自动重试。
- **连续性审查分两阶段：** ① 权威本地阶段同步执行 `story_rules`（离线/纯主进程），本地阶段成功先保存 `story_reports(mode="local", skill="continuity-auditor")` 与其确定性 findings（hard/risk/suggestion）；本地阶段失败则 run failed，不创建假报告。② UI 的「AI 辅助审查」可额外发起一个 `skill="continuity-auditor", mode="ai"` 的 run，按章请求语义线索；成功且校验后保存 `story_reports(mode="ai_tips", parent_report_id=本地报告id)` 与其 `ai_tip/unverified` findings。AI 阶段失败/取消只标该 AI run failed/cancelled，不撤掉已成功的本地报告；AI 线索不进入 hard/risk 计数。报告头同时显示本地报告状态与可选的 AI 线索状态（独立、清楚）。
- **线程审查：** `thread-auditor` 只运行本地规则，生成 `mode="local"` 报告，无 AI 请求、无 AI 运行。本地规则只读快照、无网络。
- **memory-steward：** `mode="ai"`，一章或一卷一次请求生成摘要草稿；成功终态事务写 run completed + `story_summaries(status="draft", origin="ai")`；取消/失败无草稿，不覆盖已确认/草稿/旧版；不产生硬/风险 findings。
- **取消与退出：** 活动 run 的 AbortController 由 `StoryBibleRuntime` 持有，`cancel(runId)` 中止当前请求并不再调度后续；窗口关闭时调用 `cancelAll` 类似既有 AI runtime，不等待网络、不延迟关闭；持久化状态由终态事务/启动恢复收敛。
- **启动恢复：** 启动仅把遗留 `story_runs.status="running"` 置 `failed`（`error_code="interrupted", interrupted=1`, finishedAt=now），无自动重试/续跑/半候选。已 completed 的 local report 和 evidence 保留。
### 5.3 Shared contracts / IPC

在 `src/shared/api.ts` 新命名空间 `storyBible`（实际 key 以代码为准），preload 只暴露命名方法，不暴露 raw ipcRenderer；所有 payload 主进程 `schemas` 验证 + 归属检查。建议分组（具体名称 implement 时统一）：

- `overview(workId)` → counts/stale/recent report/model status（只读）。
- `entries.list({workId,kind?,status?,entityId?,scopeChapterId?,query?,cursor?})` / `entries.get` / `create` / `update` / `setStatus`（lock/unlock/void/restore）。DTO 带 version、evidenceCurrent、display status。
- `proposals.list({workId,status?,kind?,chapterId?,conflictOnly?,cursor?})`、`proposals.resolve({ids, decision})`、`proposals.resolveConflict(...)`；绝不提供通用 patch payload 直写 canon。
- `extraction.prepare/start/cancel`；`audit.prepare/start/cancel`；`summary.generate`、`runs.status`、`runs.cancel`。`prepare` 返回 token 与可读确认摘要；`start` 只接受 token。
- `reports.list/get`, `findings.updateStatus`.
- `summaries.list/get/save/confirm/replaceWithDraft/deleteDraft`；`voice.*` CRUD；timeline/commitment 扩展读写（可经 storyBible API 或扩展现有 settingLibrary/plotThreads API，但只能一条路径写同一表，公开 DTO 包含新字段，旧字段保持兼容）。
- `onRunEvent(listener)` 返回取消订阅；事件只推 run 状态/阶段/进度/终态，不推正文/证据全文/Prompt/Key。
- All invoke Result<T> 沿用；错误 codes集中映射，未知/格式错误不出堆栈。

### 5.4 AI 输出 schema 与调用限制

- `story-schemas.ts` 对 `canon-extractor` 输出：`{schemaVersion:1,proposals:[{kind,operation,localKey?,targetId?,payload,rationale?,evidence:[{chapterId,quote}]}]}`；`memory-steward`摘要：`{schemaVersion:1,summary:string}`；AI 线索：`{schemaVersion:1,tips:[{category,title,explanation,chapterQuote,basisQuote?}]}`。每种有严格对象字段/no unknown fields（Zod strict），长度/数量/枚举检查；剥离可选 Markdown code fence 只允许整段单个 JSON 代码块，其余解析失败。
- 服务端逐项校验：证据 quote 必须在该章规范化正文/适用依据中存在；引用章节必须属于本作品/scope；targetId 必须存在/属于作品；不得包含额外写操作/命令/HTML script；不执行模型输出中的代码。任何 item 校验失败→该 item 不写候选，run 返回结构化 validation error 并保留坏项摘要（不含密钥）；若整个响应非法→无候选/无草稿。不接受模型自报“locked/confirmed”。
- Provider/key：从 `aiProviders` 主进程读取当前活动 provider 并解密；调用只走已有主进程 fetch/客户端，不向 renderer 传 Key；模型调用目标用户现有配置，故事圣经不引入第二套配置。Provider 删除/切换时进行中 run abort→cancelled/failed（类似 v0.6）。
- 超时/取消：单次 call timeout 沿用/略设长于 v0.6 并 tech 实现常量；AbortSignal wiring；取消后不再调度下一批；无自动重试。网络/HTTP/空响应/无效 JSON/无证据/超长各映射友好错误；响应体最大 `STORY_AI_MAX_RESPONSE_BYTES` 例如 2 MiB，超出 fail；最大输出 tokens 请求参数如 provider 兼容则带上，不依赖。
- 计数：字符数/批次/预计调用次数/服务商返回 token usage不估算不虚构；未返回 NULL。原文本地本地处理，日志只留 runId/耗时/状态/用量，不记录正文/quote/Prompt/Key。

---

## 六、兼容：备份、作品包、迁移与旧视图

- **备份/恢复：** 备份为数据库文件级复制；新表自动随备份，无需改变备份格式版本（manifest schemaVersion 递增可由 tech 实现沿用现有）。恢复旧 v1.0 备份到 v1.1→启动迁移正常；恢复 v1.1 备份到旧 v1.0 不支持（forward-only 提示），不伪造兼容。恢复前校验/备份/失败保留旧行为。
- **作品包 v4：** 导出含当前作品所有**已确认/已锁定及作废归档** story_entries + evidence、承诺 extension/证据、时间线扩展字段、voice profiles/samples、已确认摘要与最新草稿？建议导出已确认和草稿摘要（草稿标识原样）？迁移到新作品时作者可用。**不导出** AI 待确认 proposals、story_runs、reports/findings、原始 Prompt/模型输出（本地审阅状态/费用记录不属于作品内容；减少隐私与体积）。同作品包仍保留旧字段，版本号4；导入v4恢复这些内容并重映射新 ids/foreign keys、去除或保留审计来源原件标识；v1/v2/v3 旧包导入为空白故事圣经；旧 v1.0 导入 v4 应给友好不支持提示而不是崩溃。精确包 schema tech 实现时写 `WORK_PACKAGE` 文档/共享类型和 tests。
- **搜索：** 故事圣经默认不进入 v0.3 FTS 搜索（PRD未要求，避免污染现有搜索结果/索引）；列表页内自身过滤。大纲/设定原 FTS 行为不变；新表不改变字数/统计/今日新增。扩展时间线/情节线编辑不改变字数。
- **旧 UI 适配：** `SettingLibraryView` 原人物/地点等仍可编辑，新 story_entries 读取引用 id 立即反映；新增 `PlotThreadsView`可能通过扩展 DTO 显示 v1.1 状态提示；v0.4 timeline fields optional no break。`WorkspaceView` union/WorkSpaceViewBar新增 `'storyBible'`，dirty guard 为 StoryBible ref；关闭握手/保存失败不得因故事圣经运行中锁住或丢 typed edits。
- **迁移测试矩阵：** 用真实 v1.0 schema fixture 升级→所有旧表行数/校验值/关联不变；v0.6/v0.4备份 latest；重复启动幂等；迁移失败/迁移前备份失败路径；删除/恢复/回收/永久删级联；作品包 v1/v2/v3导入回归和 v4 roundtrip；备份恢复新数据。
- **安全：** 继续 contextIsolation/sandbox/CSP `connect-src 'none'` renderer；AI仅主进程外连；不新增 `shell.openExternal` 需求。citation/report text 在 React 中按文本节点渲染（禁止 dangerouslySetInnerHTML/不执行 Markdown HTML）；路径/ID 校验/长度上限。

---

## 七、关键错误与用户可见行为

| 错误/边界 | 主进程行为 | UI 表现 |
|---|---|---|
| 未配置 AI/无密钥/安全存储不可用 | prepare 返回 `AI_NOT_CONFIGURED`，不创建 run/不发请求 | 说明并给“打开 AI 服务设置”；手工/本地规则仍可用 |
| stale token / 并发编辑 / version 过期 | 返回 `STALE_PREPARE`/`CONFLICT`，无写入；重算摘要 | 保留用户输入、提示重试/重载；不静默覆盖 |
| 取消/超时/网络/限流/余额/非法输出/过大 | run终态 cancelled/failed，无半写入；不自动重试；旧报告/收件箱保持不变 | 可读原因+重试/缩小范围/检查配置；role=alert/status |
| 证据 quote 已改动/章删除/来源实体删 | entry evidenceCurrent=false；规则不使用该证据作 hard/risk；report stale | 显示来源已变更/已删除，可核对/补证/重跑 |
| 硬结论前提缺失（scope未知、无证据、void、候选、AI tip） | 规则抑制该结论，不生成替补猜测 | 无假警报；如无法判断，AI线索另区标待核对 |
| 与锁定冲突/依赖缺失/重复候选 | 候选标冲突/依赖校验失败整批回滚，不写任何 canon | 逐项/冲突对照说明，保留候选供裁决 |
| 文档/报告过期 | 增量写入时 bumped revision；读取计算 stale | 顶部横幅/可查旧报告；不自动重跑模型 |
| 应用异常退出 run running | 启动恢复 failed interrupted，无自动续跑/无残候选 | 返回故事圣经显示上次中断，旧数据/旧报告可查 |
| 未知倒叙/假死/同名等 | 规则只读已确认范围/flag；不能确定时不报 hard/risk | 可手动确认/忽略；AI可能只给待核对线索，零误报由确定性门禁保证 |

---

## 八、测试、评测与验收计划

### 8.1 自动化测试（Vitest/Playwright）

- **单元 `v11-story-core.test.ts`：** story schemas每个 kind合法/非法；证据定位规范化/偏移/不匹配/跨段；`story-rules`每条规则的 hard/risk/suggestion 正例、全部负向控制（unknown/void/AI候选/无证据/过期/范围不覆盖/回忆/假死复活/exception/同名歧义/章节软硬删）、dedupe/premise invariant；summary hash/stale；proposal依赖/冲突/plan。**规则hard/risk输出必须证明100%有双证据；不存在无 ruleId 的 hard/risk。**
- **集成 `v11-story-bible.test.ts`：** entries CRUD/确认/锁定/解锁/作废/恢复/version并发/事务失败回滚/级联；证据写入与 stale；实体/章节删恢复；review revision；reports/finding状态转换；不泄露 markdown/HTML。
- **集成 `v11-story-ai.test.ts`：** 注入 fake structured AI client（无网络）验证：只显式 start/无自动请求；候选整批完成写入、取消/失败/非法schema/缺证据/过大无写入；锁定冲突不可批量；local report 与 AI tips 分层（硬/risk仅deterministic）；no prompt/Key in logs；provider切换/取消；startup interrupted。
- **集成 `v11-story-migration.test.ts`：** v1.0夹具迁移/预迁移备份/幂等/失败回滚；旧表行/关系/搜索不变；新表约束；备份恢复；work package v4 roundtrip、旧v1-v3导入、v4旧app友好拒绝（在技术允许范围）。
- **性能 `v11-story-perf.test.ts`：** 条件 `STARDRAFT_PERF=1`：1M字/500章 + 500实体/关系/事件 + 2,000 entries/evidence fixture。建议阈值：故事圣经 overview/first page ≤250ms、列表筛选≤200ms、确定性本地规则全量≤1,000ms、报告读取/陈旧检查≤200ms（构建机 warm,记录环境，量测不编造）；不增加启动网络/无审查阻塞自动保存。若实际不达，先优化索引/查询而不是放宽产品正确性；阈值 tech 实施验证后若调整需记录了理由。
- **E2E `v11.spec.ts`（isolated profile）：** 从已有设定迁移到故事圣经总览；手写人物状态/知识并锁定；fake AI抽取生成待确认→逐项接受/拒绝/冲突裁决→已确认；本地规则发现 hard/risk 展开左右证据→定位原文→标忽略/误报/已处理；改稿后报告过期；摘要草稿不覆盖确认、改稿过期；伏笔预期逾期/未设期限不报；未配置 AI 仅本地规则；键盘/对话框焦点/窄窗/空错态。旧 v0.1–v1.0 E2E全回归。
- **门控：** typecheck/lint/build；项目既有覆盖目标（全项目core/persistence/IPC lines≥80%继续满足）；新增 `story-rules`/证据/提案纯核心行/分支高覆盖（hard/risk 判定分支100%由规则表驱动测试，不为数字堆无意义）。无新增依赖若需 debug 仅用现有工具。

### 8.2 `SB-EVAL` 真实模型评测（零误报门禁）

- `tests/fixtures/story-bible-eval/` 版本化书稿/事实/标签：≥8类确定性硬矛盾各至少? 建议每类≥3正例+不同写法、每类正常反例（倒叙/假死/复活有依据/同名/不可靠叙述/规则例外/未知/近期变更）等；标注真值、期望 ruleId、证据。全部本地合成，不含真实作者稿。
- **自动零误报门禁：** deterministic hard/risk findings on benchmark must all be true positives（误报0，precision100%），evidence completeness100%，每类明确硬矛盾全部检出（漏报任一项不通过），预期 negativies 不产生 hard/risk。任何作者/评审标误报计入 defect regression fixture；不能剔除样本/改标签/把明确正例降为待核对规避。实际报告按规则ID/类别统计召回。
- **真实模型（非自动CI）：** 用所有者确认的 provider/model，通过本地评测脚本/仅本地 run 对抽取/线索做多次固定评测；记录模型、日期、样本版本、prompt/schema版本、证据有效率、候选可用率、AI线索被作者判真/误/无用的统计和耗时/token/费用。AI tips 不进入 hard/risk 精度指标；其乱报由“待核对”明确提示且不得升格硬结论。若用于真实语义质量的指标不达所有者期望，应记录限制/继续改进，不用 fake 或单一 demo 宣称通过。硬/风险 100% precision 是 deterministic 规则加已确认事实的验收，不宣称任意书稿数学保证。
- **人工验收：** 所有者按 [test-cases.md]（Stage4 将生成）走查；无真实模型配置时仅完成本地/fake流程，真实 AI 质量标未验证。

---

## 九、性能、可访问性与实施顺序

### 9.1 性能与资源

- 不在启动时扫描整书生成摘要/审查；无后台轮询/网络；overview counts 可单查询聚合索引/缓存仅内存派生。故事圣经运行时内存只保留活动 run 控制器与事件，不预留永久明文模型输出。渲染层列表分页≤? `50` 行/页（或虚拟，根据实测），引用展开按需；编辑只保存 dirty 字段。
- 大书稿验证沿用 v1.0 基准：不得使打开作品树/保存正文变慢；新表索引按 work/status/kind/subject。确定性规则 O(chapters + entries + obligations) 内存线性，避免逐条 N+1 SQL。AI 请求大小/批次受控，不一次把全本送模型；每章抽取逐章、可选 AI 线索逐章，显示批次/预计调用数，取消及时。
- 摘要 hash 只在读取/保存需要时计算涉及范围，不全书重启扫描；陈旧检查用 revision+scope元数据，必要时对相关证据定位。

### 9.2 可访问性与 UI 边界

- 按 design §四：真实按钮/role tab/checkbox/Dialog，aria-expanded，focus return，IconButton aria-label，role=status/alert 适度，图标+文字状态不只颜色；证据引用保持纯文本，不用图片/HTML。高对比沿用token并测试。
- `prefers-reduced-motion`、1024×640/125%/150%缩放；两栏折叠列表/详情；窄屏证据上下堆叠；Dialog内部滚动sticky操作。E2E/组件测试覆盖键盘路径/焦点/缩放截图人工核查（若需要新自动化工具须先 tech/TECH_STACK决策）。
- 本地审计/查看不启动 AI 请求；不显示虚假进度（本地瞬时用“检查中”/阶段，不造百分比）。

### 9.3 实施顺序（tech 确认后）

1. **M1 数据底座：** shared types/schemas、schema+drizzle 0007、migration/backups验证、repository/entries/evidence CRUD/version/ownership checks。先跑升级/回滚回归，确认旧数据完全保留。
2. **M2 确定性规则与报告：** story-rules + fixtures + audit service/report/finding/status/staleness + IPC/最小 UI 报告与证据跳转；达到自动零误报/证据完整门槛、核心单测。
3. **M3 人物/事实/时间/伏笔/摘要文风 UI：** Workspace入口/dirty guards、手工编辑器与列表、现有所属 API 适配、summary stale、voice、空错态/键盘响应。
4. **M4 AI 候选与摘要：** 复用 provider、strict structured schema、runtime prepare/start/cancel/event、proposal inbox/resolve conflict、summaries draft、startup recovery；fake 服务集成/E2E；真实 `SB-EVAL` 人工门槛。
5. **M5 兼容与收尾：** work package v4、回收/硬删边界、旧全量回归、性能/可访问性、test-cases/test-report/release docs；所有失败/取消/陈旧/并发/零误报核心证据齐全才进入人工验收。
- 每阶段可独立测试/停止；不得在未完成数据正确性时先做激进 AI 自动写入。发现范围/实现与设计冲突，停回所有者/design 更新，不静默扩期。

---

## 十、风险、取舍与请所有者确认

1. **硬矛盾/风险只由确定性规则产生（方案核心，请确认）。** 为满足所有者零误报标准，AI 语义审查只呈现为「待核对（AI 线索，unverified）」。把 AI 线索升级为 hard/risk 的唯一合法路径是作者确认相关事实/规则入账后重跑规则；纯语义“可能不对劲”不会被系统当作确定结论。若希望模型可直接输出 hard/risk，则零误报无法仅凭固定验收外的概率模型保证，需重新评估质量口径，不建议。
2. **初版可机器判定的硬规则是封闭集。** 生死/知识/物品/能力明确规则/时间线/重叠事实/伏笔逾期等可严格判定；复杂自由文本规则、地点瞬移、动机/人物降智等只作为 AI 待核对线索或人工审查，不强制编码成假精确规则。这样较少规则但可信；更多规则后续版本补充。
3. **无新依赖。** 继续既有 Zod/Drizzle/fetch/crypto。作品包从 v3 升 v4，v4 含已确认/锁定/作废 canon、证据、承诺/时间线扩展、文风、摘要草稿/确认；不含 AI 运行/待确认候选/报告（本机审阅记录不进作品包，备份则全库包含）。是否接受此边界请在 tech 评审确认。旧 v1/v2/v3 包可导入为空白/兼容故事圣经。
4. **数据保留：** v1.1 不自动清理已拒绝/已确认候选、报告历史（体量小），随作品彻底删除或后续版本清理；运行中只保留最新/全部历史不增加 UI 清空（可在实现时按设计只读旧报告）。性能若不达标先索引/分页/证据定位，不放宽 hard/risk 零误报。
5. **真实模型验收仍需所有者提供兼容服务与 Key/模型；** `SB-EVAL` 用本地合成数据，不发送真实作者稿。未获得真实模型结果前，只能确认 deterministic/fake 自动化，不能宣称真实抽取/摘要已人工验收。

---

## 十一、下一步

请项目所有者评审本 tech 草稿：确认 schema/迁移 0007、确定性规则与 AI unverified 分层、`StoryBibleRuntime`/IPC、工作包 v4/备份边界、测试/性能与零误报门禁。通过时回复「v1.1 tech 通过」或列出修改项；**未通过前不写业务代码/迁移/依赖，不开始 Stage 4。** 通过后再生成 `docs/v1.1/test-cases.md` 并进入实现（实现时升版本 `1.1.0`）。

## 确认

✅ **已确认 — 2026-12-21，项目所有者**

所有者先逐条确认技术方案的四项取舍：

1. 为落实零误报，AI 只给「待核对」线索，硬矛盾/风险只由确定性规则产生；
2. 初版规则采用明确封闭集，复杂自由文本规则只作待核对；
3. 不新增依赖，使用迁移 `0007`、作品包 v4；
4. 作品包包含已确认故事资料，排除 AI 待确认候选、审查报告与运行记录；本地备份包含全部数据。

随后所有者回复 **「v1.1 tech 通过，进入 Stage 4 测试用例与实现」**。Stage 3 关闭，授权进入 Stage 4，按本文件实现与测试；不授权提交/发布。
