# v1.2 测试报告 — 章节共创

**版本：** v1.2 / 1.2.0（Stage 4 实现中，未人工验收、未发布）  
**日期：** 2026-12-21  
**环境：** Windows 11 x64；Node.js **v24.22.3**；pnpm **11.28.5**；Electron 45.8.2；Vitest 5.1.2；Playwright 1.66  
**输入：** [v1.2 test-cases.md](./test-cases.md) · [v1.2 tech.md](./tech.md) · [v1.2 design.md](./design.md) · [v1.2 PRD](./prd.md)

---

## 一、阶段结论（截至本轮）

**Stage 4 实现与自动化自检已跑到可运行状态，但尚未完成全部原定验证，不能关闭为内部试用或宣称人工验收通过。**

- 已实现：`creation_*` 10 张新表 / `0008_v12_chapter_creation.sql`、弧线与章节蓝图/场景、锁定/解锁与规划提案、确定性上下文编译、`CreationRuntime`（arc/chapter planner、分场景 scene-drafter、review、targeted-reviser、memory-steward）、候选版本/编辑/删除/组装、定稿预览/提交/快照、定稿后记忆提案与冲突拦截、下一章承接、作品包 v5、typed IPC/preload、章节共创五页签 Renderer。
- 已验证：typecheck、lint、build、全量 Vitest、coverage（项目门关闭）、E2E 44/44、性能开启全量回归 275/275。
- **仍待/未达标：**
  1. **内部覆盖率目标未达到**：tech §9.1 要求新增 creation main 模块行覆盖 ≥85%，实际 `creation.ts` 68.24%、`creationContext.ts` 68.75%、`creationMemory.ts` 60.97%、`creationRuntime.ts` 79.61%、`creationHandlers.ts` 0%（E2E 走了 IPC 但 Vitest 未计入）；core 两个文件 ≥93%。全项目行覆盖 84.69%（≥80% 项目门关闭，但为新低）。
  2. **v1.2 专属性能测试未添加**：既有 v0.1–v1.1 perf 基准回归通过；tech §9.1 的 context ≤300ms / 保存 ≤150ms / 定稿 ≤300ms 等 v1.2 阈值尚未单独测量/写自动化断言。
  3. **真实模型 CC-EVAL 未执行**：无本次 v1.2 的真实模型记录，不能以 fake provider 结果替代；`docs/v1.2/cc-eval.md` 尚未创建。
  4. **部分边界未有自动化覆盖**：规划提案接受/拒绝（含锁定拒绝）、取消/超时/过期/重启恢复、编辑/删除候选冲突、手工编辑与定稿竞争、无障碍/窄屏人工检查等未逐一测试。
  5. **UI dirty 守卫尚未完整**：页签内编辑后切换视图/关闭的专门守卫、正文在定稿前的 renderer flush 强制路径未完整实现/验证；设计中的全部交互细节（例如键盘替代选取、Radix 对话框的完整焦点行为）只做了基础实现，不能声称全部实现验收。
  6. 未打包安装程序、未提交/推送、未人工验收、未对外发布。（本轮源码/文档仍在工作区，下一步先修复/补齐再打包。）

## 二、实际执行命令与结果

| 命令 | 结果 |
|---|---|
| `pnpm typecheck` | ✅ 通过（exit 0，无 error） |
| `pnpm lint` | ✅ 通过（exit 0，无 error/warning） |
| `pnpm build` | ✅ 通过（out/main、preload、renderer 构建成功） |
| `pnpm test`（由 `pnpm test:coverage` 执行） | ✅ **265 passed / 10 skipped**；44 files（38 passed + 6 skipped） |
| `pnpm test:coverage` | ✅ 命令 exit 0；全项目 statements 77.71% / branches 63.11% / functions 85.98% / **lines 84.69%**；内部新模块目标见 §一 |
| `pnpm exec playwright test` | ✅ **44 / 44 passed（2.0m）**；新增 `v12.spec.ts` 1/1；v1.1 6/6 回归通过 |
| `STARDRAFT_PERF=1 pnpm test` | ✅ **275 / 275 passed**；既有 v1.1 perf：overview 58.2ms、entries.list 39.7ms、continuity 111ms、thread 120.1ms、reports 39.4ms；v1.2 专属 perf 未添加 |

> `pnpm test` 常规无 perf 环境的 skip 为条件性性能测试；`STARDRAFT_PERF=1` 时全部通过。测试同时用临时 DB/E2E profile；本报告不把它们当作领域质量/人工验收。

### 2.1 新模块覆盖明细（来自 `coverage/coverage-summary.json`）

| 模块 | statements | branches | functions | lines |
|---|---:|---:|---:|---:|
| `src/core/creation-context.ts` | 98.38 | 95.83 | 100 | 97.91 |
| `src/core/creation-text.ts` | 93.75 | 100 | 83.33 | 93.33 |
| `src/main/services/creation.ts` | 56.75 | 41.15 | 74.15 | **68.24** |
| `src/main/services/creationContext.ts` | 61.9 | 33.33 | 43.75 | **68.75** |
| `src/main/services/creationHandlers.ts` | 0 | 0 | 0 | **0** |
| `src/main/services/creationMemory.ts` | 52.83 | 39.25 | 92.85 | **60.97** |
| `src/main/services/creationRuntime.ts` | 69.6 | 54.02 | 83.33 | **79.61** |
| 全项目 All files | 77.71 | 63.11 | 85.98 | **84.69** |

## 三、已通过用例/自动化证据

- **单元（`tests/unit/v12-creation-core.test.ts`，4 tests）**：上下文固定组序/确定性/必选不截断/可选选择/码点计数/哈希敏感；选区修订只改所选范围；`plainTextToPmDoc` 往返与 CRLF 规范化；负向选区/超长拒绝。
- **集成（`tests/integration/v12-creation.test.ts`，3 tests，临时 SQLite 真实迁移）**：
  1. 完整链路：保存并锁定弧线/章节蓝图与两个场景 → 上下文必选/来源 → fake provider 分场景生成 → 验证正文/故事记忆未变 → 组装章节候选 → 审校 findings + 忽略 → 定向修订得到新版本且旧版本保留、仅选区改变 → 预览/定稿提交 → 快照保存旧正文、正文 JSON/字数更新、候选 applied → 记忆提案（summary + entry）pending → 逐项接受写入故事圣经 → 承接包存在/可编辑 → 锁定条目 update 冲突返回 `LOCKED_TARGET` 且原值不变。
  2. 多场景第二个请求返回非法 JSON → run failed、候选零写入；必选来源超 2,000 字预算 → overBudget 非空。
  3. 作品包 v5 导出/解析 → 全新库导入后弧线/章节蓝图/场景/线程引用重映射正确、无候选/线索泄漏。
- **E2E（`tests/e2e/v12.spec.ts`，1 test）**：真实 Electron + 新视图「章节共创」：手工编辑弧线并锁定 → 章节目标/场景/锁定 → 上下文确认对话框（预计请求数 2）→ 场景候选 → 组装章节候选 → 审校（2 请求）→ 引句选区定向修订（1 请求）→ 定稿来源选择 V2、diff 预览、确认定稿 → 正文实际含修订句 → 生成记忆提案（2 请求）→ 待确认 2 项 → 勾选 summary 接受 → 承接 text 可见。旧 v1.0/v1.1/v0.3–v0.6/主流程 E2E 共 43 项全部回归通过。
- **作品包回归**：原有 v1.1 作品包测试及导入测试更新为 v5 导出并继续通过（16+ tests），证明 v4/v3/v2/v1 导入解析路径保留。
- **工作区/数据路径**：`0008` migration 由 Drizzle 生成，仅新增表/索引（无 ALTER 旧表）；旧 v1.1 测试库迁移后全部回归；已有 v1.1 SB-EVAL 单元测试通过。

## 四、未覆盖/已知风险（不掩盖）

1. **测试覆盖缺口**：新增 main services 大量错误/分支（规划提案、编辑/删除、冲突提示、取消/超时/重启恢复、全部记忆 kind、模板错误路径）没有独立 Vitest 用例；UI 的 dirty/保存失败/键盘/窄屏/取消流程没有专门 E2E。E2E 只跑了一条 fake-provider happy path。
2. **AI 质量未测**：没有真实模型 CC-EVAL；上述 fake provider 只验证协议/UI/事务，不能证明真实模型对蓝图跟随、审校证据质量与定向修订质量。真实评审文案应保留“待核对”，不能做质量宣称。
3. **性能未验证新增目标**：没有 v1.2 专属 perf 基准或大书稿 timing；回归只证明已有基准通过。
4. **实现简化/限制**：AI 规划候选仅测试了结构（未跑实际）；记忆提案的 `timeline`/`commitment` kind 已写代码但未集成测试；候选纯文本转段落、旧格式不保留已实现确认框；UI 版本/合并与全部设计细节可能低于 design 稿完整度；dirty 守卫不完整。
5. **未打包**：版本已在 package.json 升为 1.2.0，但未执行 `pnpm dist:win`、未更新安装包、未执行人工验收、未发布。

## 五、下一步（Stage 4 内）

- 先补强新增代码测试（倾向至少覆盖规划提案、冲突/取消、编辑/删除与记忆 kind；目标达到 tech §9.1 新模块行覆盖 ≥85% 或由所有者确认调整目标）。
- 增加 v1.2 perf 基准并测量实际阈值；运行真实模型 CC-EVAL（需所有者配置/费用确认）并创建 `cc-eval.md`。
- 按 design 补齐 dirty 守卫、键盘/窄屏/焦点细节；打包前跑全量门禁并更新 release/test-cases。
- 在人工验收前不得更新为“已验收/可发布”。

## 六、变更记录

- 2026-12-21：首次实现 v1.2 并执行 typecheck/lint/build、Vitest/coverage、E2E 44/44、perf 275/275；记录未达标的内部覆盖目标与未执行的 CC-EVAL/新 perf/人工验收。
