# v1.1 测试用例 — 故事圣经

**版本：** v1.1 / 1.1.0（Stage 4 自动化门禁通过；**2026-12-21 所有者人工验收通过，内部试用就绪**）  
**日期：** 2026-12-21  
**依据：** [PRD](./prd.md)（已确认）· [design](./design.md)（已通过）· [tech](./tech.md)（已确认）

> 本文件记录 Stage 4 的测试设计、已执行结果与仍未验证的事项。自动化通过后，项目所有者于 2026-12-21 回复「人工验收通过」；真实模型 SB-EVAL 已在 DeepSeek 合成夹具实跑（有限结果与限制保留）。

## 一、测试分层与文件

| 层 | 文件 | 覆盖 |
|---|---|---|
| 单元（规则） | `tests/unit/v11-story-core.test.ts` | 死亡后行动、知识边界、物品状态、能力上限正例；未确认/来源失效/范围不覆盖/例外等负向控制；引句规范化定位与 PM 纯文本 |
| 单元（SB-EVAL 自动门禁） | `tests/unit/v11-sb-eval.test.ts` + `tests/fixtures/story-bible-eval/deterministic.ts` | `story-rules-1` 封闭规则集 **40 个合成评测用例**：16 个明确 hard/risk 正例 + 24 个歧义/同章顺序负向控制；零误报、证据完整、按规则类别召回 |
| 真实模型 SB-EVAL | `tests/fixtures/story-bible-eval/real-model.json` + [sb-eval.md](./sb-eval.md) | DeepSeek `deepseek-chat`、5 章合成稿：抽取候选证据有效性/实体绑定/受控键、候选接受→本地规则回放、AI 线索 unverified 初评、摘要草稿、稳定性尝试与 token；**单模型/单样本/执行代理初评，非所有者人工判定** |
| 集成（服务/生命周期） | `tests/integration/v11-story.test.ts`（13 项） | 手工确认/证据/锁定/作废/恢复/修订历史；范围与实体校验；摘要/文风/承诺/时间线；确定性审查与作者处理；章节软删→硬删边界；作品回收/恢复/永久删级联；SQLite 备份可用性与**恢复/重启 roundtrip** |
| 集成（AI 边界） | `tests/integration/v11-story-runtime.test.ts`（13 项） | 未配置拒绝零请求；prepare token 一次性/过期/数据或配置变化 `AI_PREPARATION_STALE`；严格 JSON + schemaVersion；引用伪造/缺证据/非法 JSON/HTTP 失败/响应上限→无半写入；慢速流取消；摘要草稿不覆盖确认、已有草稿不覆盖；AI 线索仅 `ai_tip/unverified` 并挂在本地报告下；启动中断恢复 |
| 集成（作品包/迁移） | `tests/integration/v11-work-package.test.ts`（2 项）；`tests/integration/v10-upgrade.test.ts`（3 项）；`tests/integration/imports-and-work-packages.test.ts` | 作品包 **v4** 导出/导入 roundtrip（条目/证据/状态、时间线扩展、承诺、摘要、文风、样段）；AI 运行/候选/报告不进入作品包；v1/v2/v3 旧包导入为空故事圣经；v0.4/v0.5/v0.6 真实夹具经 0007 升级、迁移前备份与幂等 |
| 集成（IPC） | `tests/integration/handlers.test.ts`（新增 1 项） | `story:*` 全部写入/读取通道的 Zod 校验、归属、冲突与错误码；修订历史、审查、摘要、文风、承诺、时间线扩展、运行 prepare 未配置错误 |
| 性能 | `tests/integration/v11-perf.test.ts`（`STARDRAFT_PERF=1`） | 1M 字 / 500 章 / 500 实体 / 2000 条故事记忆与证据 / 100 个承诺：overview、entries.list、continuity 规则、thread 规则、报告陈旧检查 |
| E2E | `tests/e2e/v11.spec.ts`（6 项） | 真实 Electron 界面：手工记忆→运行审查→双侧证据→误报；受控 AI 抽取候选接受/拒绝；AI 摘要草稿→采用；改稿后摘要/报告过期；运行确认→取消/上游失败且无半候选；时间线叙述角色编辑→规则不再命中；承诺预期窗口 UI→逾期风险；tablist/键盘 Enter、可访问名称 |
| 回归 | 既有 0.1–1.0 全量 Vitest/性能/E2E | 旧数据、自动保存、快照、备份、作品包 v1–v3、搜索、AI 生成、更新中心、恢复横幅等保持通过 |

## 二、核心场景与预期

| ID | 场景 | 预期/自动化结果 |
|---|---|---|
| SB-U01 | 已锁定死亡状态在第 1 章生效；第 2 章有本人真实行动的已确认观察 | `life-status-acts/v1` hard；当前证据与前文依据双向可追溯（单元、集成、E2E） |
| SB-U02 | 任一前提为候选/void/证据失效/范围未知或未覆盖/明确回忆/幻梦/冒充/已记录复活或例外；死亡/丢失/不知道与动作/使用在同一章（章内顺序不可判定） | 不产生 hard/risk（规则单元 + SB-EVAL 负向控制） |
| SB-U03 | 不知道某命题的角色使用该知识；已毁/丢失物品被使用；超过已锁定能力上限或使用禁用能力；同范围互斥枚举值；有序时间线与叙述角色 contradict | 各对应 hard finding，带 ruleId 与双侧证据（单元 + SB-EVAL + 集成） |
| SB-U04 | 原文 quote 有多余空白或不存在 | 规范匹配；不存在即拒绝证据，不落库（单元、集成） |
| SB-I01 | 手工新建事实/状态并附引用；锁定/解锁/编辑/作废/恢复 | confirmed、origin manual；版本逐次 +1 并记录 `story_entry_revisions`；旧值在修订/旧版本中可查 |
| SB-I02 | 引用 `从未写过的话`；非法范围/跨作品实体 | `VALIDATION_FAILED`，entry/evidence 行数不增加，事务回滚 |
| SB-I03 | AI 候选 pending：接受一条、拒绝一条；AI 线索 | 接受为 `confirmed/origin ai_confirmed`；拒绝不改 canon；AI tips 只 `ai_tip + unverified`，不进 hard/risk 计数 |
| SB-I04 | 改稿/改 canon 后查看旧摘要与旧报告 | 摘要按 source hash 标过期；报告按 `story_revision` + 范围快照 + 依据引句失效标可能过期/来源不可用（集成、E2E） |
| SB-I05 | 章节软删、恢复；作品回收、恢复、永久删 | 软删后证据 `evidenceCurrent=false` 且规则静默；恢复后重新可核对；永久删级联清空故事数据（集成） |
| SB-I06 | 时间线：明确有序 + 都标 `present` 且叙述顺序与故事顺序相反；`flashback/mentioned/relative/unknown` | 前者 hard `timeline-order/v1`；后者不报（单元、SB-EVAL、集成、E2E 编辑角色） |
| SB-I07 | 承诺：设了明确截止章且已超过、仍推进中；未设期限；已回收无有效证据；已回收有证据；已放弃 | 逾期 risk；未设期限不报；缺证据 risk；有证据/放弃不报（单元、集成、E2E 预期窗口） |
| SB-C01 | AI 运行 prepare→start：重复使用 token、章节/模型/父报告变化、确认过期 | `AI_PREPARATION_STALE`/拒绝，不创建 run、不发请求（集成） |
| SB-C02 | 运行中流式取消；上游 503；非法 JSON/缺 evidence/伪造引句/超 2 MiB | run terminated（cancelled/failed），无半截候选/摘要/线索；旧数据不变（集成、E2E） |
| SB-P01 | 作品包 v4 导出→导入新库：条目/证据、锁定/作废状态、时间线扩展、承诺与证据、摘要、文风/样段 | 全部按新 id 重映射；摘要/证据 `stale=false`；本地审查仍能发现 hard（集成） |
| SB-P02 | v1/v2/v3 旧包导入；v0.4–v0.6 真实夹具升级 0007 | 旧数据仍在、故事圣经为空、迁移前备份存在且重复启动幂等 |
| SB-B01 | 真实 SQLite 备份复制到全新数据目录 → 打开 → 关闭 → 再打开 | 故事条目与证据仍在，启动检查/迁移通过（集成） |
| SB-REST | 真实模型 `SB-EVAL`（DeepSeek `deepseek-chat`，合成夹具 `sb-eval-real-1`） | **已实跑**：一次完整成功运行 22 条证据有效候选、3 条 unverified 线索、1 份摘要草稿；真实候选全部接受后本地规则仅命中 c4/c5 两条 hard，同章 c3 不报；稳定性 6 次抽取 3 成功/3 验证失败，详见 [sb-eval.md](./sb-eval.md) 与 §四 |

## 三、2026-12-21 自动化门禁实跑结果

| 命令/门控 | 结果 |
|---|---|
| `pnpm typecheck` | **通过**（0 error） |
| `pnpm lint` | **通过**（0 error / 0 warning） |
| `pnpm test` | **258 passed / 10 skipped（268）**，36 files passed / 6 skipped（42） |
| `pnpm test:coverage` | 同上 258/10；All files：lines **86.94%**，statements **80.41%**，functions **87.25%**，branches **66.68%** |
| `pnpm test:e2e` | **43 / 43 passed**（1.9m；旧 37 + v1.1 6） |
| `STARDRAFT_PERF=1 pnpm test` | **268 / 268 passed**（42 files；旧性能条件用例全部启用并通过） |
| `pnpm build` | **通过**（electron-vite；main/preload/renderer 均产出） |

**v1.1 性能实测（`STARDRAFT_PERF=1`，同机全量运行，warm，毫秒）：**

| 测量 | 实测 | 阈值（tech §8.1） |
|---|---:|---:|
| `overview` | 58.5 ms | ≤ 250 ms |
| `entries.list`（2000 条含证据） | 40.0 ms | ≤ 250 ms |
| `runLocalStoryAudit`（continuity，全部章节） | 97.9 ms | ≤ 1000 ms |
| `runLocalStoryAudit`（thread-auditor，全部章节） | 123.2 ms | ≤ 1000 ms |
| `listStoryReports`（含 finding + 陈旧检查） | 38.7 ms | ≤ 200 ms |

**SB-EVAL 确定性门禁（`story-rules-1`）：** 40 例（16 正例 + 24 负向控制，含 3 条同章顺序不可判定负控）；actual hard/risk 与期望逐例完全一致；**误报 0，precision 100%，证据完整率 100%，16/16 正例全检出**；8 个规则 ID 均至少两类不同夹具。该门禁只评测确定性规则 + 已确认事实，不评测真实模型语义质量。

**其他记录：** 一次全量 E2E 首次运行出现既有 v0.5「素材库未保存修改关闭确认」的 click/close 竞态（测试单独重跑与随后全量重跑都通过；不是 v1.1 改动文件）；最终记录为一次干净的全量 43/43。E2E 中 v1.1 定向 6/6 通过。

## 四、仍未验证 / 已知限制（不得算作已通过）

1. **真实模型 `SB-EVAL` 已实跑但有限制。** DeepSeek `deepseek-chat` + 单套 5 章合成夹具的一次完整成功运行（22 条证据有效候选；3 条 unverified 线索；1 份摘要草稿；真实候选接受后 2 条 hard 回放）记录在 [sb-eval.md](./sb-eval.md)。抽取稳定性仍不足（6 次抽取尝试 3 完成 / 3 验证失败；加受控键约定后 3 次中 1 完成 / 2 失败，无半写入/无自动重试）；`uses_item` 主体语义、AI 线索缺少前文 canon、跨章判断与真实作者稿泛化仍是限制；初评为执行代理而非所有者人工判定，费用未读取 DeepSeek 账单（累计 11,580 usage tokens）。若期望不达，应记录缺陷/限制并继续迭代，不能改标签/剔除样本规避。
2. **人工验收已通过（2026-12-21）。** 项目所有者回复「人工验收通过」；记录见 [test-report.md](./test-report.md) §七。已知限制仍保留，不因验收豁免。
3. **无障碍人工核查未做。** 自动 E2E 验证了真实 tablist/role、可访问名称与键盘 Enter 激活；未进行 Narrator/读屏、125%/150% 缩放与全流程键盘人工审计。
4. **AI 抽取候选类型边界。** 运行时当前只产出并支持接受 `fact/state/rule/knowledge/observation` 五类故事条目候选；实体/时间线/承诺/文风候选与「更新既有条目」的冲突接受变更未实现，冲突候选只会标待裁决并由作者拒绝/保留原值。没有把未实现项当作通过。
5. **摘要范围：** 卷摘要要求选择同一卷的全部当前章节（运行时拒绝部分卷选择）；AI 摘要草稿已存在时不会覆盖。
6. 已构建未签名 `release/Stardraft-1.1.0-setup.exe`（140,301,737 字节；SHA-256 见 [test-report.md](./test-report.md) §七）并完成打包产物冒烟；已按所有者指示提交/推送；未对外公开发布，应用内更新默认禁用。

## 五、人工验收清单（2026-12-21 所有者已确认「人工验收通过」）

1. 升级已有 v1.0 数据：确认迁移前备份、旧数据完整、可打开故事圣经总览。
2. 手工建立死亡状态 + 行动观察（带原文）→ 运行本地审查 → 展开双侧证据 → 标记误报/忽略/已处理；编辑章节后确认报告过期。
3. 建立时间线（设为有序/当前发生且顺序矛盾）→ 运行审查看到 hard；把后发生事件改为 `回忆 flashback` → 重新审查不再报。
4. 建立伏笔提交（设预期截止章在当前审查章之前）→ 运行伏笔审查看到 risk；改为已回收且无证据→ `thread-resolved-no-evidence`；添加回收证据或放弃→ 不再报。
5. 配置 AI（可选）：运行前确认章数/字符/请求数/模型；取消、失败、重复确认、改稿后确认的提示；抽取候选逐项接受/拒绝；AI 摘要只成草稿；AI 线索只在“待核对（AI 线索）”区域且不进 hard/risk 数量。
6. 导出作品包 v4 并导入新作品；浏览摘要/文风/承诺证据；回收站软删/恢复/永久删后检查数据。
7. 审阅 [sb-eval.md](./sb-eval.md) 的真实模型结果与限制，确认是否可接受或需继续迭代；完成后决定是否进入 Stage 5 打包/发布。
