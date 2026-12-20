# v1.1 真实模型 SB-EVAL 记录（合成夹具，2026-12-21）

> **范围：** 真实模型抽取/线索/摘要的本地评测记录；不是确定性零误报门禁，也不代表真实作者稿的泛化质量。  
> **模型/服务：** DeepSeek · `deepseek-chat` · `https://api.deepseek.com/v1`（由项目所有者在应用内配置，Key 使用 safeStorage 加密；本记录与脚本未读取/打印明文 Key）。  
> **日期：** 2026-12-21  
> **样本：** [tests/fixtures/story-bible-eval/real-model.json](../../tests/fixtures/story-bible-eval/real-model.json) `sb-eval-real-1`（5 章本地合成稿；含 3 个预置设定实体：沈砚、林昭、青铜钥匙）。不包含真实作者稿。  
> **schema：** AI 输出均要求 `schemaVersion: 1`；提示词为 `storyRuntime.ts` 内联版本（本次为加入“受控谓词键/值约定”后的版本）。没有单独的 prompt 版本常量；评测日期与样本版本见上。  
> **执行方式：** 通过本地 Electron 冒烟脚本启动复制出的隔离 profile，从渲染层 `window.stardraft.storyBible.*` 调用正式 IPC/服务；不修改 `.dev-data` 用户数据，临时 profile 用完删除。脚本和临时结果文件已清理；本文件记录结果。

## 一、成功一次完整运行（引导提示词 + 预置实体）

流程：`canon-extractor`（5 章，5 次请求）→ 先跑本地 `continuity-auditor` 生成父报告 → `continuity-auditor` AI 线索（第 4、5 章，2 次请求）→ `memory-steward` 第 1 章摘要草稿（1 次请求）。

| 运行 | 结果 | 请求/进度 | 耗时 | usage tokens |
|---|---|---|---:|---:|
| `canon-extractor` 5 章 | completed | 5/5 | 17.5 s | 1,439 |
| 本地 `continuity-auditor` 父报告 | completed（local；0 findings） | 2 章 | 即时 | — |
| `continuity-auditor` AI 线索（c4/c5） | completed；生成 `ai_tips` 子报告 | 2/2 | 5.4 s | 379 |
| `memory-steward` 第 1 章摘要 | completed；生成 draft | 1/1 | 3.0 s | 184 |

**合计（本次完整运行）：2,002 usage tokens；约 26.2 s 模型/运行时间。**

### 1.1 抽取候选（真实模型输出，运行时校验后全部 pending）

- 返回 **22 条候选**：`state` 7、`observation` 7、`fact` 5、`knowledge` 3。
- **证据有效率：22/22（100%）**——运行时按当前章节规范化原文逐条定位通过后才保留；22 条共 22 个引句，全部可定位且为作者章节原文（没有伪造引句进入候选）。
- **实体绑定：20/22** 带 `subjectEntityId` 且指向预置实体；2 条为无主体的一般事实。
- **受控规则谓词键：14/22**（`life_status`、`location`、`possession`、`acts`、`uses_item` 等）；另 3 条是带 `payload.mode`/`proposition` 的 `knowledge`；5 条 `custom:*` 一般事实。
- 关键受控候选样例：
  - `state / life_status / dead`，主体沈砚，证据引句“沈砚在城北断桥失足坠落，当场身亡。”
  - `state / possession / held`，主体青铜钥匙。
  - `knowledge / knows`，林昭：`payload = { mode: 'unaware', proposition: '钟楼密室的暗号' }`。
  - `observation / acts / present`，主体沈砚（坠落、提壶、说话等），第 3–5 章均有。
- **仍存在的缺口：** `uses_item` 的 `subjectEntityId` 模型填了施事人（沈砚/林昭）而不是物品（青铜钥匙），因此 `possession-use` 的“同物品”条件不会自动命中，作者若要用它需修正或改选主体。少量 `location`/`custom:*` 的语义归类也不稳定。
- 全部候选中 **无自动接受/写入**：22 条保持 `pending`，等待作者逐项确认。

### 1.2 AI 线索（`ai_tips` / `unverified`）

- 生成 **3 条 AI 线索**，全部 `kind=ai_tip`、`severity=unverified`、`ruleId=null`，挂在本地报告 `parentReportId` 下；未进入 hard/risk 计数，未改 canon。
- 引句有效：3/3（运行时逐条校验当前章节原文）。
- 执行代理初评（**不是所有者人工判定**）：
  1. “右手受伤后仍能稳提茶壶，需核对伤势设定” — 命中夹具预置的 c4 疑点，**有用**。
  2. “窗外大雨与石板路干燥并存” — 命中夹具预置的 c5 疑点，**有用**。
  3. “沈砚称从未去过钟楼” — 只提示“仅凭本章无法判断前文铺垫”，没有基于前文事实得出结论；**信息不足/低可用**，不是 hard/risk。
- 观察：当前 AI 线索提示词只发送当前章原文（不含已确认故事记忆/相邻章节/本地报告），所以跨章线索能力有限，可能提出“前文是否有交代不明确”这类泛化问题。记录为后续改进项，不冒充语义质量通过。

### 1.3 摘要草稿（`memory-steward`）

- 第 1 章生成 1 份 `status=draft, origin=ai, providerName=DeepSeek, model=deepseek-chat, stale=false`。
- 内容忠实概括第 1 章（赎回青铜钥匙、红绳系内襟、钥匙只开侧门、当夜铜铃自响三次），未改正文/已确认摘要。
- 这仍是草稿，作者需在 UI 采用后才算 confirmed。

### 1.4 接受真实候选 → 确定性规则回放（在全新测试库）

把上述成功运行的 22 条候选（章节/实体 id 重映射到新测试库）通过正式 `resolveStoryProposals(... accept)` 全部接受，再运行 `runLocalStoryAudit`（continuity，全部章节）：

- 22 条全部通过事务校验并写入 canon；
- 本地确定性规则得到 **2 条 hard `life-status-acts/v1`**：分别对应第 4 章（回魂，沈砚活动）与第 5 章（茶馆，沈砚说话/行动）；
- **第 3 章（死亡发生章）不报**：同章内的坠落动作与死亡状态无法确定章内先后，不应算硬矛盾；
- 没有产生其他 hard/risk；该回放说明“真实模型候选 → 作者接受 → 确定性规则”的链路成立，也验证了本轮修复的同章边界零误报问题。

## 二、稳定性尝试（同一夹具、同一模型）

共进行 **6 次 `canon-extractor` 运行尝试**（包括迭代提示词前后）：

| 次数 | 配置（简述） | 结果 | tokens |
|---:|---|---|---:|
| 1 | 无预置实体、初版提示词 | completed，20 条候选 | 1,171 |
| 2 | 预置实体、初版提示词 | **failed**：不支持的候选类型（整批不写入，0 候选） | 1,312 |
| 3 | 预置实体、初版提示词重试 | completed，18 条候选 | 956 |
| 4 | 预置实体、加入受控键/值约定 | completed，22 条候选（上表） | 1,439 |
| 5 | 同 4 重试 | **failed**：模型未返回合法 JSON（0 候选） | 1,349 |
| 6 | 同 4 重试 | **failed**：模型返回的候选缺少依据（processed 3/5，整批不写入，0 候选） | 1,442 |

- 6 次中 **3 次 completed / 3 次 failed**；加入受控键约定后的 4–6 次为 **1 次 completed / 2 次 failed**。
- 所有失败均走既有边界：run `failed`、**零半截候选**、不自动重试、不写 canon；作者可手动重试或缩小范围。
- 失败原因与模型返回内容有关（非法 JSON、候选缺 evidence、不支持的 kind）；不是网络/鉴权故障。仅第 2 次通过错误信息改进后才能看到具体不支持的 kind（已把该 kind 名称加入用户可读错误）。
- 所有评测尝试（含 AI 线索与摘要的重复运行）累计 **llm usage total tokens = 11,580**（DeepSeek 返回的 `usage_total_tokens` 求和；未读取 DeepSeek 账单，费用以服务商账单为准；无估算费用）。

## 三、结论与限制

- **已不再是“没有真实模型数据”。** 在所有者配置的 DeepSeek `deepseek-chat` 上，至少一次完整流程全部 completed，产生了 22 条证据有效的候选、3 条 `unverified` AI 线索与 1 份摘要草稿；接受 22 条真实候选后本地确定性规则正确产生 2 条 hard，且同章不误报。
- **不能宣称真实模型质量已全面通过**：样本只有 1 个 5 章合成夹具、单模型、非所有者人工判定；模型输出稳定性有限（引导提示词后 1/3 完成）；`uses_item` 主体语义仍需提示词/模型改进；AI 线索当前看不到前文/已确认 canon，跨章判断存在局限；摘要每章一次请求、无真实作者稿评测。
- **零误报的发布门禁仍是确定性规则自动门禁**（`sb-eval-deterministic`，40 例合成基准，0 误报）；AI 线索与真实模型候选不进入 hard/risk 或自动写 canon。真实模型结果供所有者人工验收参考并决定是否接受/继续迭代。
- 改进项（本轮已落）：抽取提示词增加受控谓词键/值（`dead/alive`、`held/lost/destroyed`、`acts/present`、知识 `mode/proposition` 等）与禁止实体/时间线等未支持 kind 的约束；`life-status-acts`、`possession-use`、`knowledge-boundary` 增加“事件记录同章不算矛盾”的章内顺序保守边界（同章动作/使用/获知不报 hard）；这些改动后自动化门禁与确定性 SB-EVAL 基准仍通过（见 [test-report.md](./test-report.md)）。
- 仍需所有者按 [test-cases.md](./test-cases.md) §五进行人工验收；特别是核对真实模型输出质量是否符合期望。若不满足，应记录为缺陷/限制并继续迭代，不修改标签/剔除样本规避。
