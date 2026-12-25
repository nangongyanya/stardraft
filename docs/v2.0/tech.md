# v2.0 tech — AI 对话式操作（星尘助手：计划协议 · 执行器 · 回滚 · 迁移 0014）

**版本：** v2.0 / 2.0.0 · Stage 3 技术设计
**状态：** 已通过（2026-12-26 所有者「tech 通过」）
**日期：** 2026-12-26
**上游：** [v2.0 PRD](./prd.md)（已通过）· [v2.0 design](./design.md)（已通过，D-1…D-9）
**基线：** v0.6 AI 运行时（`services/ai/*`）· v1.2 章节共创（`services/creation*.ts`、`compileCreationContext`）· v1.6 节律（`services/rhythm.ts`）· v1.5 设定图谱

---

## 一、范围与前提

- 只做 PRD §2.5 的四类任务、§4 的 14 个工具；不做跨作品、不做脚本、不做队列。
- **零新依赖**：计划校验复用 Zod，网络复用 `net.fetch` + `services/ai/client.ts`，生成复用 `compileCreationContext` 与 `streamAiChat`。
- 渲染进程仍不联网（`connect-src 'none'` 不变），所有模型调用在 main。
- 单一写入者不变：助手不直接碰 SQLite 或文件，全部走既有 service。
- 模型能力下限：能稳定输出 JSON 的 32B 级或主流闭源模型；能力不足时按 §4.4 降级。

---

## 二、总体架构

```
renderer                          main
┌────────────────────┐   invoke   ┌──────────────────────────────────────────┐
│ AssistantPane      │ ─────────▶ │ ipc/handlers.ts → case 'agent:invoke'    │
│  ├ 会话/消息        │            │   └ AgentRuntime (lass, 单实例)           │
│  ├ PlanCard        │ ◀───────── │        ├ planner   : 规划（模型 → 计划）   │
│  └ ask / candidate │   event    │        ├ executor  : 逐步执行 + 补偿       │
└────────────────────┘  agent:event│        ├ registry  : 工具白名单            │
                                   │        └ journal   : 会话/任务/步骤落库     │
                                   │ 复用：ai/client · ai/providers · services/*│
                                   └──────────────────────────────────────────┘
```

新增三个纯逻辑模块（`src/core/`，可单测、可被渲染层引用）：

| 模块 | 职责 |
|---|---|
| `core/agent-protocol.ts` | 计划 / 问询 / 事件的 Zod schema 与类型；`MAX_STEPS`、`DEFAULT_TOKEN_BUDGET` 等常量 |
| `core/agent-tools.ts` | 14 个工具的静态注册表：名字、参数 schema、`level`、影响范围描述模板 |
| `core/agent-compensate.ts` | 由 journal 的 `before/after` 推出补偿动作序列（纯函数） |

新增四个 main 模块（`src/main/services/agent/`）：

| 模块 | 职责 |
|---|---|
| `agent/session.ts` | 会话与消息读写（`agent_sessions` / `agent_messages`） |
| `agent/planner.ts` | 组 prompt、调模型、解析与校验计划、问询判定、参数重算 |
| `agent/executor.ts` | 步骤执行、事务边界、失败停步、取消、补偿回滚 |
| `agent/runtime.ts` | `AgentRuntime` 类：串起上面三者 + 事件发送 + 崩溃恢复 + 并发锁 |

---

## 三、数据模型与迁移 0014

### 3.1 `agent_sessions`

| 列 | 类型 | 说明 |
|---|---|---|
| `id` | text PK | |
| `work_id` | text null → `works.id` `ON DELETE CASCADE` | 无作品时为 null（只允许建作品类任务） |
| `title` | text not null default '' | 首条用户消息前 18 字，空则「新会话」 |
| `status` | text not null default 'active' | `active` / `archived` |
| `message_count` | integer not null default 0 | |
| `created_at` / `updated_at` / `last_message_at` | integer not null | ms |

索引：`idx_agent_sessions_work (work_id, updated_at)`、`idx_agent_sessions_updated (updated_at)`。

### 3.2 `agent_messages`

| 列 | 类型 | 说明 |
|---|---|---|
| `id` | text PK | |
| `session_id` | text not null → cascade | |
| `seq` | integer not null | 会话内递增，唯一 |
| `role` | text not null | `user` / `assistant` |
| `content` | text not null | 已脱敏（不含 API Key） |
| `run_id` | text null | 该消息关联的计划 |
| `created_at` | integer not null | |

索引：`idx_agent_messages_session (session_id, seq)` 唯一；CHECK `role IN ('user','assistant')`、`length(content) <= 20000`。

### 3.3 `agent_runs`

| 列 | 类型 | 说明 |
|---|---|---|
| `id` | text PK | |
| `session_id` | text not null → cascade | |
| `work_id` | text null → `works.id` cascade | 任务作用域 |
| `intent` | text not null | `build_work` / `write_chapters` / `rewrite_chapter` / `diagnose` / `chat` |
| `plan_json` | text not null | **执行以库里的计划为准** |
| `status` | text not null | `pending` / `running` / `paused` / `completed` / `failed` / `cancelled` / `interrupted` / `rolled_back` |
| `risk` | text not null | `low` / `mid` / `high`（由注册表派生，非模型声明） |
| `total_steps` / `done_steps` | integer not null default 0 | |
| `tokens_in` / `tokens_out` | integer not null default 0 | |
| `error_code` | text null | 六类错误码 |
| `created_at` / `started_at` / `ended_at` | integer | |

索引：`idx_agent_runs_session (session_id, created_at)`、`idx_agent_runs_work_status (work_id, status)`。

### 3.4 `agent_steps`

| 列 | 类型 | 说明 |
|---|---|---|
| `id` | text PK | |
| `run_id` | text not null → cascade | |
| `seq` | integer not null | |
| `tool` | text not null | 注册表里的名字 |
| `args_json` | text not null | 校验后的参数（确认后再校验一次） |
| `level` | text not null | `read` / `write` / `destructive`（**取自注册表**） |
| `status` | text not null | `pending` / `running` / `succeeded` / `failed` / `skipped` / `cancelled` |
| `impact_json` | text null | 影响对象清单（executor 执行前生成） |
| `before_json` | text null | 补偿所需旧值（含 `chapterHash`） |
| `result_json` | text null | 产出（新 id / 字数 / 跳转目标） |
| `error_code` / `error_message` | text null | |
| `tokens` | integer not null default 0 | |
| `attempt` | integer not null default 1 | 重试次数 |
| `started_at` / `ended_at` | integer | |

索引：`idx_agent_steps_run (run_id, seq)` 唯一。

### 3.5 既有表的两处增量

1. `writing_sessions.ai_chars integer not null default 0` + CHECK `ai_chars >= 0` + CHECK `ai_chars <= max(net_chars, 0)`（AI 字数只能占净增的一部分；净增可以是负的——一天里删的比写的多——此时上限按 0 算，超限视为记账 bug）。**实施期修正（两次）**：第一版 0014 写成 `ai_chars <= net_chars`，会让 `net_chars < 0` 的合法会话写不进去（v1.6 统计测试当场失败），当时只在新增的 0015 里改约束；2.0.0 装机因此在真实库上迁移失败（旧数据里有 7 行负净增），**0014 与 0015 现已都改为 `max(net_chars, 0)`**，并用真实库副本验证通过（见 `docs/v2.0/test-report.md` §八）。
2. `creation_candidates.agent_run_id text null`（无外键，避免删任务时动稿）。**不重建 `creation_candidates`**：其 `originSkill` CHECK 仍用 `chapter-drafter`，来源差异由 `agent_run_id` 表达（T-1 定案）。

### 3.6 迁移与安全

- `pnpm db:generate` 生成 `drizzle/0014_*.sql`；**纯新增表 + 加列，不重建任何表**。
- `PRAGMA foreign_keys = OFF` 已在 `src/main/db/client.ts` 的 `migrate()` 外层用 `try/finally` 包住（0013 已修），0014 沿用同一路径，无需改动。
- 回滚说明：0014 只增不删，降级到 1.6.0 时新表被忽略；`ai_chars` 列存在但旧版不读，安全。

---

## 四、计划协议

### 4.1 形状（`core/agent-protocol.ts`）

```ts
export const agentPlanSchema = z.object({
  reply: z.string().min(1).max(4000),
  intent: z.enum(['build_work', 'write_chapters', 'rewrite_chapter', 'diagnose', 'chat']),
  assumptions: z.array(z.string().max(120)).max(8).default([]),
  blockers: z.array(z.object({
    field: z.string().max(40),
    question: z.string().min(1).max(60),
    options: z.array(z.string().max(60)).max(3).default([]),
  })).max(3).default([]),
  steps: z.array(z.object({
    tool: z.string(),                       // 名字在注册表里校验
    args: z.record(z.unknown()),            // 由注册表按工具再校验
    why: z.string().max(80).default(''),
  })).max(MAX_STEPS).default([]),
}).strict()
```

- `MAX_STEPS = 12`；`DEFAULT_TOKEN_BUDGET = 60_000`（可在设置里改，存 `settings` KV `agent.settings`）。
- 校验分两层：**协议形状**（上面）→ **工具参数**（注册表里每个工具的 `argsSchema`）。任一层失败都算「计划无效」。

### 4.2 生成与校验流程

1. 组 prompt：系统提示（工具目录 + 输出契约）+ 上下文（§八）+ 最近 8 轮对话 + 本轮用户消息。
2. 调 `streamAiChat(..., { responseFormat: 'json_object' })`。
3. 解析：`JSON.parse` → 协议校验。失败 → **带错误信息重试一次**（第二次用 `responseFormat` 关闭，从文本中抽取首个平衡的 `{...}`）。
4. 工具参数字典序校验：未知工具名 → 记 `unknown_tool` 并拒绝整份计划（**不执行**）；参数不符 → 该步标无效并拒绝整份计划。
5. `blockers` 非空 → 不落 `agent_runs`，只落消息 + 问询卡（`agent_messages` 里 `run_id` 为 null，问询卡由消息 payload 表达）。
6. 通过 → 落 `agent_runs`（`status='pending'`）+ `agent_steps`，返回计划卡数据。

### 4.3 risk 派生（T-3 定案：忽略模型声明）

```
run.risk = max(steps.map(s => registry[s.tool].level))   // read=low, write=mid, destructive=high
```

- 模型若在 JSON 里塞 `risk` 字段：被 `.strict()` 拒绝（视为计划无效），不是静默忽略——避免它以为自己在控制权限。

### 4.4 能力不足的降级

- 连续两次计划无效 → 该回合降级为「对话模式」：只回 `reply` 文本，并在消息上标 `degraded=true`，界面显示「这次没能拆成步骤」。
- 一个会话累计 3 次降级 → 建议用户更换模型（文案在 design §4.3）。

### 4.5 参数重算（D-4 白名单）

允许就地改的字段固定为：`count`（数量）、`title`（新对象名）、`chapterRange`（章区间）、`volumeName`（卷名）。改完调用 `runs.revalidate`：只重跑「工具参数校验 + 预算重算」，**不重新问模型**。

---

## 五、工具注册表（`core/agent-tools.ts`）

```ts
export interface AgentToolSpec {
  name: string
  level: 'read' | 'write' | 'destructive'
  argsSchema: z.ZodTypeAny
  describe: (args: unknown, ctx: ToolContext) => string   // 「建 3 章并写入粗纲」这类一句话
  impact: (args: unknown, ctx: ToolContext) => ImpactItem[] // 影响对象清单
}
```

| 工具 | level | 参数要点 | 复用 |
|---|---|---|---|
| `work.tree.get` | read | — | `listWorks` + 卷/章查询 |
| `outline.get` | read | `target: 'work' \| 'chapter'`、`chapterId?` | 作品/章节查询 |
| `chapter.get` | read | `chapterId` | `getChapter` |
| `setting.list` | read | `type?` | `listSettingEntities` |
| `story.list` | read | `status?` | `listStoryEntries` |
| `story.audit` | read | `scope?: 'work'` | `runLocalStoryAudit` + `listStoryReports` |
| `work.create` | write | `title`、`genre?`、`summary?`、`targetWords?` | `createWork` |
| `volume.create` | write | `workId`、`title` | `createVolume` |
| `chapter.create` | write | `volumeId`、`title`、`outline?` | `createChapter` + `saveChapterOutline` |
| `outline.save` | write | `target`、`chapterId?`、`text` | `saveWorkOutline` / `saveChapterOutline` |
| `setting.create` | write | `type`、`name`、`summary?`、`details?` | `createSettingEntity` |
| `setting.update` | write | `entityId`、`type?`、`name?`、`summary?`、`details?`（至少一项） | `getSettingEntity` + `updateSettingEntity`（整条覆盖，未点名项沿用旧值） |
| `candidate.create` | write | `chapterId`、`instruction?` | §5.1 生成通道 |
| `candidate.finalize` | destructive | `candidateId` | §5.4 定稿通道（`previewFinalize` + `commitFinalize`） |
| `chapter.overwrite` | destructive | `chapterId`、`text`、`expectedHash` | `saveDraft`（先 `createManualSnapshot`） |
| `chapter.delete` | destructive | `chapterId` | `deleteChapter` |
| `batchReplace.run` | destructive | `find`、`replace`、`scope` | `batchReplace` service |

> 共 17 条（PRD 表里 `story.list` 与 `story.audit` 合并计数为 14，实现按独立工具登记；`setting.update` 与 `candidate.finalize` 是实施期按所有者指示补的两条能力，不改变 PRD 语义）。
>
> `work.create` 是唯一允许在「已有作品作用域」里执行并**改变作用域**的工具：成功后有 `nextWorkId`，运行时把 `scope.workId` 与 `agent_runs.work_id` 一起切到新作品，同一个事务后把 `agent_sessions.work_id` 也绑到新作品（这段对话属于这本新书，进作品后能接着聊），后续 `volume.create` / `chapter.create` / `outline.save` 落在新作品上（PRD P-7）。

### 5.1 生成通道 `candidate.create` 的实现

1. `compileCreationContext(db, { workId, chapterId, budgetChars: 6000 })` 取上下文。
2. 组 prompt（章节计划 + 场景 + 设定 + 前文结尾 + `instruction`）。
3. `streamAiChat` 流式产出，边生成边推 `delta` 事件。
4. 落 `creation_candidates`：`kind='chapter'`、`originSkill='chapter-drafter'`、`agentRunId=run.id`、`version=nextCandidateVersion(...)`。
5. **不自动 apply**；采用由用户点「采用」触发既有 finalize 通道（`expectedChapterHash`）。

### 5.2 白名单的两道闸

- 执行前：`registry[tool]` 必须存在（否则整份计划在规划阶段已被拒）。
- 执行时：`args` 再校验一次，且**强制覆盖** `workId` 为 run 的 `work_id`（模型给的 `workId` 一律丢弃），杜绝跨作品写。

### 5.3 指代解析：`$step:N`（实现期补充定案）

模型看不到内部 id，也不该被要求背 uuid。约定：

- 参数里的对象 id 只接受两种形态：**uuid**（模型先调 L0 工具查出真实 id）或 **`$step:N` / `$step:N.field` / `$step:N.a.0.b`**（引用计划里第 N 步，1-based，默认取该步产出的 `id`）。
- 路径段支持「字段名」与「数组下标」混写（`$step:1.volumes.0.id`）：模型先用 `work.tree.get` 拿树，再引用新建卷的 id 才能建章，只允许一级字段会把这整份合法计划判死（实现期踩到并修正）。
- 解析在 `core/agent-protocol.ts` 的 `resolveAgentStepRefs(seq, args, bySeq)`：递归遍历参数，**只允许引用更早且已成功的步骤**；前向引用、目标不存在、缺字段、路径走空一律抛 `AgentRefError` 并让该步失败（不改库）。
- 因此 prompt 里明确要求：**写之前先用 `work.tree.get` / `outline.get` 等 L0 工具查出 id，或引用前面步骤的产出**；模型不得编造 uuid。
- `batchReplace.run`、`outline.save` 等带 `scope`/`target` 的工具同理：先把范围定清再执行，不在执行器里猜"当前章"。

---

## 六、执行器（`agent/executor.ts`）

### 6.1 状态机

```
pending ──confirm──▶ running ──┬─▶ completed
                               ├─▶ failed（某步失败，后续 pending 置「未执行」）
                               ├─▶ cancelled（用户取消）
                               ├─▶ paused（超预算，等「继续/停下」）
                               └─▶ interrupted（进程退出，重启后 recoverInterrupted 置此态）
completed/failed/cancelled ──rollback──▶ rolled_back
```

### 6.2 事务边界（关键）

- **一步一个事务**：单步内的多表写入（如 `chapter.create` + `outline.save`）在同一事务提交；跨步不共享事务。
- 理由：整任务一个长事务会被崩溃、取消、超预算打断，SQLite 回滚整段反而丢已完成部分；且长事务锁 WAL 影响编辑。
- 因此「整体回滚」靠**补偿**而不是事务回滚（§6.5）。

### 6.3 单步执行

1. 读 `agent_steps` 的 `args_json`（以库为准，不信 UI 回传）。
2. `before_json`：先取旧值（`chapter.get` 的 content + hash；`outline.get` 的 text；被删章的完整行）。
3. `impact`：由注册表 `impact()` 生成，用于 L2 的确认文案。
4. L2 步骤：`status='running'` 后暂停，等 `runs.confirmStep`（前端弹 `ConfirmDialog`）；超 5 分钟未确认 → 视作用户取消该步（`skipped`）。
5. 调对应 service，全部落库；`result_json` 记录产出 id 与跳转目标。
6. 更新 `done_steps`、`tokens`，推 `step` 事件。

### 6.4 失败、取消、预算、并发

- 失败：记 `error_code`（沿用 `AiClientError` 的六类 + `unknown_tool` / `invalid_args` / `target_missing` / `conflict`），后续步骤 `pending` 保留但不执行；`run.status='failed'`。
- 取消：`AbortController.abort()`；已完成的保留；`status='cancelled'`。
- 预算：每步结束后累加 `tokens`；超过 `budget * 0.8` 推提示；超过 100% 时 `status='paused'`，等 `runs.resume` 或 `runs.stop`。
- 并发：`agent_runs` 里存在 `work_id = ?` 且 `status IN ('running','paused')` 时，`messages.send` 直接返回 `VALIDATION_FAILED`「先把上一个任务跑完，或点取消。」
- 崩溃恢复：`runtime.recoverInterrupted(now)` 把 `status='running'` 的任务置 `interrupted`，步骤 `running` 置 `failed(error_code='interrupted')`。

### 6.5 补偿回滚（`core/agent-compensate.ts` + `executor.rollback`）

逆序遍历 `steps`（`seq` 倒序），只处理 `status='succeeded'`：

| 工具 | 补偿动作 |
|---|---|
| `work.create` | `deleteWork(newId)`（级联清卷/章/设定） |
| `volume.create` | `deleteVolume(newId)` |
| `chapter.create` | `deleteChapter(newId)` |
| `outline.save` | 用 `before_json.text` 回写，校验 `before_json.updatedAt === 当前 updatedAt`，不等则跳过并记「已被改动」 |
| `setting.create` | `deleteSettingEntity(newId)` |
| `setting.update` | `restore_setting`：用 `before_json` 全字段快照写回（`updateSettingEntity` 整条覆盖） |
| `candidate.create` | `deleteCandidate(newId)` |
| `candidate.finalize` | `undo_candidate_finalize`：先用 `before_json.text` 校验正文 hash（`result_json.appliedHash`），相等才写回，并把候选 `status` 改回 `active`、`appliedAt` 置 null，让它还能被再采用 |
| `chapter.overwrite` | 先校验当前 `chapterHash === result_json.appliedHash`；相等则用 `before_json.text` 写回；不等则跳过 |
| `chapter.delete` | 用 `before_json`（整行）重建章节并回填 sortOrder |
| `batchReplace.run` | 用 `before_json.reversePairs` 反向替换（同章同事务） |

- 全部补偿成功 → `run.status='rolled_back'`，并追加一条 `assistant` 消息「已回滚本次任务写入的 N 处内容。」
- 有跳过项 → `status='rolled_back'` 但消息里列出「这 M 处已被你改过，没有自动回滚」+ 跳转。
- **与 design 的偏差申报**：design §6.2 写的是「恢复到任务前快照」。项目只有**章节级**快照，没有全库快照，所以落地为「逐条补偿 + 覆盖前自动建章节快照」。语义等价（写入的都撤销），但对「用户期间手动改过的对象」不强行覆盖，比整库恢复更安全。

---

## 七、AI 客户端扩展（`services/ai/client.ts`）

- `StreamChatOptions` 增 `messages?: ChatMessage[]`；存在时用它替代 `[{ role:'user', content: prompt }]`（`prompt` 仍保留给既有调用方，二者互斥，同时给则报参数错误）。
- 保持 `responseFormat`、超时三闸（connect / idle / total）、`AI_MAX_RESPONSE_BYTES`、错误六类不变。
- 新增 `onUsage` 已在；助手把 `usage` 累加到 `agent_runs.tokens_in/out`（缺失时按 §7.1 估算）。

### 7.1 token 估算（T-6 定案）

`usage` 缺失（部分兼容端点不返回）时：`tokens ≈ ceil(汉字数 / 1.6 + 非汉字字符数 / 4)`，界面数字前加「约」。估算值也入库，`agent_runs.tokens_estimated INTEGER default 0` 标记。

---

## 八、上下文与历史

- 上下文按**任务类型**取最小集合（不做全库塞入）：
  - `build_work`：无作品上下文，只给「最近作品列表 + 用户原话」。
  - `write_chapters` / `rewrite_chapter`：`compileCreationContext({ workId, chapterId, budgetChars: 6000 })` + 作品大纲（截断到 2000 字）。
  - `diagnose`：不预取正文，只给工具目录（让模型先调 L0 工具自己看）。
- 历史：最近 **8 轮**（user+assistant 各算一轮）原样带入；更早的压成一条本地摘要（**不调模型**，用「用户说过：…（N 条）」拼接），避免额外费用（T-8）。
- 系统提示里**不含**任何密钥；`apiKey` 只在 `headersFor()` 内使用。消息入库前过 `sanitizeMessage`（v0.6 已有）。

---

## 九、字数口径（FR-10）

```
速率 = (net_chars − ai_chars) ÷ effective_seconds
```

- `rhythm.recordChars(tx, workId, delta)` → `recordChars(tx, workId, delta, source: 'human' | 'ai' = 'human')`：
  - `source='human'`：只加 `net_chars`（现状）。
  - `source='ai'`：同时加 `net_chars` 与 `ai_chars`（同一 UPDATE）。
- `saveDraft` 的 `hooks.recordSessionChars` 增加 `source` 参数；助手落稿（`chapter.overwrite` / finalize 采用）调用时传 `'ai'`。
- 查询侧：`writingTimeStats` / `writingStats` 增加 `aiChars` 聚合；速率计算处改公式；界面按 design §12.1 显示「含 AI 辅助 N 字」。
- 今日字数（`daily_stats`）不变，AI 字数照常计入（PRD P-8）。
- 单位测试覆盖：人写 100 字 + AI 200 字、有效 10 分钟 → 今日 300、速率 10 字/分。

---

## 十、IPC 与事件

### 10.1 单通道 + op 联合（沿用 `creation:invoke` 的做法）

`src/shared/ipc.ts` 加：

```ts
agentInvoke: 'agent:invoke',      // invoke
agentEvent: 'agent:event',        // main → renderer
```

`agentInvokeRequestSchema`（`src/shared/agentSchemas.ts`，新增）：

| op | 参数 | 返回 |
|---|---|---|
| `sessions.create` | `{ workId: string \| null }` | `AgentSessionView` |
| `sessions.list` | `{ workId?: string }` | `AgentSessionSummary[]` |
| `sessions.get` | `{ sessionId }` | `AgentSessionDetail`：`{ session, messages, runs }` |
| `sessions.rename` | `{ sessionId, title }` | `AgentSessionView` |
| `sessions.delete` / `sessions.clearAll` | `{ sessionId }` / `{}` | `null` |
| `messages.send` | `{ sessionId, text, viewLabel? }` | `AgentSendResult`：`{ run, session, questions, reply }`（`questions` 非空即「在等作者回答」） |
| `runs.answer` | `{ runId, field, value }` | `{ planned: boolean }` |
| `runs.revalidate` | `{ runId, edits }` | `AgentRunView` |
| `runs.confirm` | `{ runId }` | `AgentRunView` |
| `runs.confirmStep` | `{ runId, stepId, approve }` | `null` |
| `runs.cancel` | `{ runId }` | `null` |
| `runs.retryStep` / `runs.skipStep` | `{ runId, stepId }` | `null` |
| `runs.resume` / `runs.stop` | `{ runId }` | `null` |
| `runs.rollback` | `{ runId }` | `AgentRollbackResult` |
| `runs.get` / `runs.list` | `{ runId }` / `{ workId }` | `AgentRunView` / `AgentRunView[]` |
| `settings.get` / `settings.set` | — | 本版**不做**：助手设置入口沿用 v0.6 `AiAssistantDialog`（design D-9），不再单开一份设置协议 |
| `providers.status` | `{}` | `{ configured: boolean, providerName: string \| null }` |

**实现期定案的 op 语义**（与表格配套，避免渲染层猜）：

- `runs.answer`：paused 的 run 记为 `cancelled`（`error_code='answered'`）并释放并发锁，答案以 `补充：<field> = <value>` 作为一条 user 消息并入对话，然后重新规划；`planned=true` 表示这一次产出了可执行计划。
- `runs.retryStep`：把该步重置为待执行（清掉 error/before/result），**从这一步起**续跑；已成功的步骤保留结果，继续供 `$step:N` 引用。
- `runs.skipStep`：该步标 `skipped`；run 没结束时从下一步续跑，没开始的 run 只标记、等确认。
- `runs.resume`：从第一个非 `succeeded` 的步骤续跑（超预算暂停、失败后重来、崩溃中断都走这条）。
- `runs.stop`：等价 `runs.cancel`（已完成的保留，仍可全部回滚）。

### 10.2 事件
```ts
type AgentEvent =
  | { type: 'run';      run: AgentRunView }
  | { type: 'step';     runId: string; step: AgentStepView }
  | { type: 'delta';    runId: string; text: string }
  | { type: 'usage';    runId: string; tokensIn: number; tokensOut: number; estimated: boolean }
  | { type: 'ask';      runId: string; sessionId: string; questions: AgentAskView[] }
  | { type: 'rollback'; runId: string; applied: number; skipped: { seq: number; label: string; reason: string }[] }
```

- 判别字段是 `type`（与 `AiStreamEvent` / `StoryRunEvent` 一致），不是 `kind`；`ask` 一次带全部问询（最多 3 条）而不是单条 blocker。

- `delta` 在 main 侧 **200 ms 合并一次**发送（T-3），避免每 token 一次 IPC。
- preload 新增 `agent.onEvent(listener)`，注册进 `register.ts` 的 `INVOKE_CHANNELS` 白名单与 `UNAUTHORIZED` 校验路径（与 `aiEvent` 同款）。

### 10.3 安全

- 沿用 `trusted(event)` 校验发送者为主窗口。
- 所有 payload 走 `parseRequest` + Zod，失败即 `VALIDATION_FAILED`。
- `workId` 由 main 从 run/session 推导，**不采信渲染层**。

---

## 十一、渲染层

| 文件 | 变更 |
|---|---|
| `src/renderer/src/components/AssistantPane.tsx` | 新增：外壳、宽度拖动、收起、抽屉（design §三） |
| `AssistantThread.tsx` / `AssistantMessage.tsx` | 新增：消息流与气泡 |
| `PlanCard.tsx` | 新增：三态同体（design §4.2、§6） |
| `AskCard.tsx` | 新增 |
| `CandidateCard.tsx` / `CandidatePreviewDialog.tsx` | 新增（预览弹窗复用 `.md-preview-*` 观感） |
| `DiagnoseCard.tsx` | 新增 |
| `SessionDrawer.tsx` | 新增 |
| `WorkspacePage.tsx` | 加第三列、`assistantOpen` 状态（`localStorage`）、专注模式收起、≤1100px 抽屉 |
| `WorkspaceViewBar.tsx` / 顶栏 | 加「助手」开关按钮 |
| `WritingHud.tsx` / 创作中心统计 | 加「含 AI 辅助 N 字」 |
| `src/renderer/src/lib/agentStore.ts` | 新增：**用 zustand**（与既有 `appStore` 一致）管「会话 / 消息 / 当前 run / 待回答问询」，事件归并；不新增状态库依赖 |

- 计划卡与步骤状态由事件驱动更新（`step` 事件覆盖对应行），不轮询、不整表重拉。
- 所有写操作只发 `agent:invoke`，不在渲染层拼 SQL 或文件路径。

### 11.1 实现进度与偏差（实施期记录）

- **状态管理偏差**：`agentStore` 实现为 `zustand` 的 `useAgentStore`，不是本表最初写的 `useReducer`——理由是与 `appStore` 同一套写法，且 `AssistantThread` / `AssistantPane` 需要多处订阅同一份事件流；不新增依赖。
- **会话切换不在抽屉里**：`SessionDrawer.tsx` 本期未单建文件，历史会话做成侧栏头 `⟲` 下拉浮层（`.agent-history`），支持列出与切换；重命名/删除的 `sessions.rename|delete` 通道已实现，界面入口留到后续批次。
- **L2 二次确认的触发口径**：`AskCard` 只承担「缺参问询」（`agent:event` 的 `ask`）；L2 不走问询卡，渲染层凭「run 为 `running` 且存在 `level='destructive' && status='pending'` 的步骤」判定该步在等确认，弹 `ConfirmDialog`，同一 `runId:stepId` 只问一次（`askedConfirms` state），确认/取消都经 `runs.confirmStep`。
- **作用域可在建书时切换（实施期补正）**：`work.create` 成功后返回 `nextWorkId`，运行时把 `scope.workId` 与 `agent_runs.work_id` 一起切过去，同一任务的后续步骤（卷、章、大纲、设定）落在新作品上；这是 PRD P-7「新建作品属于创建动作，创建后自动把作用域切到新作品」的落地，不是作用域锁的例外——其余工具仍一律锁死当前作品。
- **实施期按所有者指示补的两条能力**：`setting.update`（设定替换，level `write`，整条覆盖但未点名项沿用旧值，补偿为 `restore_setting`）与 `candidate.finalize`（在确认卡里直接采用候选稿，level `destructive`，复用 §5.4 的 `previewFinalize` + `commitFinalize`，补偿为 `undo_candidate_finalize`）。共创页仍保留「生成 → 候选 → 点采用」的人工通道；助手只在作者确认后走 finalize。
- **任务结案后的视图刷新**：助手侧栏在大纲 / 设定 / 共创这些全宽视图也显示（写作页外不再限定 `view === 'write'`）。任务结案时 `AssistantPane` 回调 `onSettled(run)`，`WorkspacePage` 按当前视图分流：建了新作 → `refreshWorks()` 后切到新作品（P-7）；大纲 → 先 `flush()` 本地草稿，成功才 `externalRevision + 1` 并重读树；故事圣经 → `refreshToken + 1`；设定 → `reload()` + 重读树；共创 → 有未保存改动只提示，否则以 `key` 重挂载；写作页 → 本章 `dirty|saving` 时只提示，绝不覆盖用户正在写的段落。
- **书库首页也有入口（补正）**：`LibraryPage` 右侧常驻同一条助手列（`work_id = NULL` 的会话），收起态与作品页一样是右下角悬浮球，展开态与作品页共用同一个 `AssistantPane`；书库模式下作用域条写「书库模式 · 可以让我新建一部书；进作品后我才能改稿」，因为不绑作品时其余工具都拿不到 `workId`。在书库建完书：`onSettled` → `refreshWorks()` → 直接进新作品，会话同时被绑到新作品（回书库不再列它，进书能接着聊）。
- **收起态改为悬浮球（所有者定案）**：收起时不再占右侧一列，改成右下角 `AssistantBall`（48px 圆球 + `Sparkles` 图标，`--z-popover` 层级，低于窄窗抽屉遮罩 `--z-scrim`），作品页与书库共用同一个组件；顶栏原来的「星尘助手」开关按钮（`PanelRight` 图标）已删除，入口只留悬浮球与展开后的侧栏头。这样正文 / 书库在收起态都是整幅宽度。
- **首启邀请码激活（所有者指示新增，实施期补记）**：安装后第一次打开先挡一层 `InviteGate`，没有激活标记就不进书库。码表 `INVITE_CODES = ['XCSG','STARDRAFT','写作愉快']`（`src/shared/invite.ts`，比对前去空白 + 大写），校验在**主进程**做（`app:redeemInvite` → `isInviteCodeValid`，错码抛 `VALIDATION_FAILED`），成功后写 settings KV `invite.activated`；`app:inviteStatus` 只读这个标记。**纯本机、不联网**（守住「无网络」红线），也不放行老用户——只认标记不看数据历史。渲染层 `App.tsx` 在 `status === 'ready'` 之后先等 `inviteStatus`（未查到时继续显示启动屏，避免书库闪一下），未激活只渲染 `InviteGate`，不挂载任何书库 / 工作区界面。`STARDRAFT_E2E=1` 时 `app:inviteStatus` 直接回已激活，免得每个用例都要先输码（与既有测试钩子同口径，正常与打包运行不受影响）。窗口内附「关注『星尘手稿』公众号发送『邀请码』」说明与二维码图（`assets/sponsor/invite-qrcode.png`，由 1710×624 物料等比缩到 720 宽，46 KB）。**此项超出 v2.0 PRD 既定范围，PRD 未回写**。
- **助手开关快捷键（所有者指示新增）**：`Ctrl+J` 打开 / 收起星尘助手，已登记进 `src/core/shortcuts.ts` 的 `SHORTCUT_HELP_ITEMS`（id `assistant`，F1 帮助里可见）。收键只在 App 层做一次——`settingsOpen / searchOpen / shortcutsOpen / batchReplaceOpen` 任一打开时不响应，其余情况广播 `TOGGLE_ASSISTANT_EVENT`（`@core/shortcuts` 导出的事件名），`WorkspacePage` 与 `LibraryPage` 各自监听后翻转自己的助手列并沿用原来的 localStorage 收起态；专注写作模式与页面内 `role="dialog"` 打开时两处监听都直接返回，不抢键。收起态翻转走 `toggleAssistant(!assistantOpen)`，与点击悬浮球同一条路径，不新增状态。
- **尚未落地**：`CandidateCard` / `CandidatePreviewDialog` / `DiagnoseCard` 三个卡片、`WritingHud` 与创作中心统计的「含 AI 辅助 N 字」、AI 字数口径（`net_chars / ai_chars`）与 `tests/e2e/v20.spec.ts`。

---

## 十二、性能与资源

| 项 | 预算 |
|---|---|
| 计划解析 + 校验 | < 10 ms（纯函数，单测覆盖） |
| 事件吞吐 | `delta` 合并后 ≤ 5 条/秒 |
| 侧栏展开对正文输入延迟 | p95 增幅 ≤ 5%（仅多一列 flex，不触发正文重排） |
| 会话加载（50 条消息 + 5 个 run） | < 80 ms |
| 回滚（10 步） | < 500 ms（事务内逐条补偿） |

---

## 十三、测试计划

### 13.1 单元（Vitest）

- `agent-protocol`：合法计划通过；未知工具、超 12 步、`risk` 字段越权、`blockers` > 3 全部拒绝。
- `agent-tools`：每个工具 `argsSchema` 正反例；`risk` 由 level 派生（含「模型声明 high、实际 read」）。
- `agent-compensate`：六类工具的补偿序列与跳过判定（hash 已变）。
- 速率口径：`ai_chars` 排除（三组数据）。
- token 估算：中文/英文/混合三例。

### 13.2 集成（Node + better-sqlite3）

- 迁移 0013 → 0014：既有作品/章节/候选稿/写作会话数据保全；`ai_chars` 默认 0；`creation_candidates.agent_run_id` 为空。
- `saveDraft` 传 `source='ai'` 时同事务写 `net_chars` 与 `ai_chars`。
- executor 用假 `AiFetch`（返回固定 JSON 计划 + 固定正文）跑「建作品 → 写大纲 → 建卷 → 建 3 章」：步骤全 `succeeded`，作品树正确。
- 失败停步：第 2 步 `target_missing` → 后续「未执行」。
- 回滚：新建类全撤销；`chapter.overwrite` 后手动改正文再回滚 → 该步跳过并列入 skipped。
- 并发锁：同作品第二个 `messages.send` 被拒。
- `recoverInterrupted`：`running` → `interrupted`。

### 13.3 E2E（`tests/e2e/v20.spec.ts`）

1. 未配置供应商：侧栏空态 + 输入禁用 + 「去设置」可点。
2. 一句话建书（假模型）：计划卡 4 步 → 开始执行 → 作品树出现 1 卷 3 章、大纲非空。
3. 缺参问询：只给「帮我建一部玄幻」→ 问询卡 → 选候选名 → 出计划卡。
4. 写章 + 采用：候选稿卡「采用」→ 正文更新、字数变化、HUD 出现「含 AI 辅助」。
5. 取消 + 回滚：执行中取消 → 全部回滚 → 作品回到初始。
6. 单步失败重试：注入 `network` 错误 → 失败行文案 → 重试成功。

（假模型经 `STARDRAFT_E2E=1` 的测试钩子注入固定响应，沿用既有 `AiFetch` 注入方式，不进生产包。）

---

## 十四、实施顺序

1. **迁移 0014 + 数据层**（四表、`ai_chars`、`agent_run_id`）+ 集成测试。
2. **协议与注册表**（`core/agent-protocol.ts`、`core/agent-tools.ts`）+ 单测。
3. **planner**（prompt、校验、重试、问询、降级）。
   - 实现注记（2026-12-26）：`prompt.ts` 把工具目录由注册表的 `argsHint` 生成；`context.ts` 的卷章树按 `AGENT_CONTEXT_BUDGET_CHARS` 一半截断并回报 `truncated`。
   - 「一次重试」的落法是：第一次 `responseFormat: 'json_object'`，失败后把上一份输出（截 4000 字）当 `assistant` 消息 + 一条纠错 `user` 消息再要一次纯 JSON。
   - `extractAgentPlanJson` 在「整段话找不到 JSON」时抛 `AgentRefError`，planner 统一按 `bad_json` 处理（不向 UI 冒泡）。
   - 模型同时给 `blockers` 与 `steps` 时**以 blockers 为准**并清空 steps（少做比错做安全），不视为 schema 失败、不重试。
4. **executor**（单步执行、事务、失败、取消、预算、并发）。
5. **补偿回滚**（`core/agent-compensate.ts` + `executor.rollback`）+ 集成测试。
6. **IPC/事件 + preload**（`agent:invoke` / `agent:event`）。
7. **渲染层**（侧栏、计划卡、问询、候选稿、诊断、历史）+ 字数标注 + E2E。

---

## 十五、风险

| 风险 | 影响 | 缓解 |
|---|---|---|
| 兼容端点不支持 `response_format` | 计划解析失败率高 | 首次失败即回退「无 response_format + 抽 JSON」（§4.2） |
| 模型编造不存在的章节/卷 | 任务中途失败 | `target_missing` 明确文案；不改已有内容 |
| 长任务被中断 | 半成品 | 每步一事务 + `interrupted` 态 + 可回滚 |
| 补偿遇到用户手改 | 无法完全回到初始 | 跳过并列出，不强行覆盖（§6.5） |
| token 估算偏差 | 预算误判 | 标注「约」，估算标记入库 |
| 侧栏挤窄正文 | 阅读体验 | ≤1100px 抽屉（design D-8） |

---

## 十六、T-1…T-8 决策点（已按推荐定案，如不同意请指出编号）

| 编号 | 决策 | 定案 |
|---|---|---|
| T-1 | 候选稿来源标记 | 不重建 `creation_candidates`，加 `agent_run_id`，`originSkill` 沿用 `chapter-drafter` |
| T-2 | 回滚实现 | 逐条补偿（非整库快照）；覆盖前自动建章节快照 |
| T-3 | 模型声明的 risk | 整份计划拒绝（`.strict()`），不是静默忽略 |
| T-4 | 多轮对话 | 扩展 `streamAiChat` 支持 `messages`，不用拼单条 prompt |
| T-5 | 计划重试 | 首次失败带错误重试一次；第二次关 `response_format` 抽 JSON |
| T-6 | token 计量 | 优先 usage，缺失按公式估算并标「约」 |
| T-7 | 预算与步数 | 60k / 12 步，存 `settings` KV，可改 |
| T-8 | 历史压缩 | 超 8 轮本地拼接压缩，不调模型 |

---

## 十七、本设计不引入

- 不引入 agent/flow/状态机类依赖；不引入向量库；不引入新 UI 库。
- 不做跨作品、不做后台常驻、不做工具动态加载（注册表静态）。
- 不改 v0.6 生成/模板/撤销流程，不改章节共创六步流水线。

---

## 十八、下一步与确认

1. 所有者确认本 tech → Stage 4 按 §十四 七步实施。
2. 实施完成跑改动范围门禁 + 人工验收五段脚本（PRD §7.2）。

**待裁定**：§十六 T-1…T-8 已按推荐定案；§6.5 的「设计偏差申报」（回滚由「整库快照」改为「逐条补偿」）需你确认接受。

## 确认

- [x] 所有者已阅读并同意本 tech（T-1…T-8、§6.5 偏差、§十四 实施顺序）—— 2026-12-26 回「tech 通过」

## 变更记录

| 日期 | 变更 |
|---|---|
| 2026-12-26 | 实现期补充 §5.3「指代解析 `$step:N`」：模型只给 uuid 或 `$step:N` 引用，执行器解析且禁止前向引用；prompt 要求写之前先用 L0 工具查 id |
| 2026-12-26 | 首版起草：迁移 0014 四表 + `ai_chars` + `agent_run_id`；计划协议严格校验与两级风险派生；15 个工具注册表与白名单双闸；执行器一步一事务 + 逐条补偿回滚；`streamAiChat` 支持 messages；`agent:invoke` 单通道 18 个 op + 6 类事件；字数口径 `(net−ai)/有效时长`；七步实施顺序与测试计划；T-1…T-8 定案 |
