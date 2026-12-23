# v1.2 测试用例与验收 — 章节共创

**版本：** v1.2  
**日期：** 2026-12-21  
**阶段：** Stage 4 — 测试用例（先于实现编写；执行结果见 `test-report.md`）  
**状态：** ✅ 用例已执行；自动化结果见 [test-report.md](./test-report.md)；2026-12-23 所有者指示随 v1.2 关闭为已验收（部分边界未覆盖，记为已知限制）

**输入：** [v1.2 PRD](./prd.md) · [v1.2 design](./design.md) · [v1.2 tech](./tech.md) · [测试规范](../specs/TEST_STANDARDS.md)

---

## 一、测试策略与数据

- 单元：Vitest + Node 24；核心纯函数无 Electron、无真实网络、无时钟随机依赖。
- 集成：真实 SQLite（Vitest），每个用例独立临时库/迁移到最新，覆盖 0008 迁移、事务、外键、旧数据、备份恢复、作品包 v5。
- AI Runtime：注入确定性 fake provider/本地受控测试响应（只在测试/`STARDRAFT_E2E=1` 下存在，打包运行无测试钩子）；真实模型单独通过所有者配置跑 CC-EVAL，不用 fake 代替真实模型结论。
- E2E：Playwright Electron，隔离 `STARDRAFT_USER_DATA_DIR`；固定合成作品：已确认故事记忆/承诺/设定、章节正文、锁定蓝图、场景计划。
- 性能：`STARDRAFT_PERF=1`、1,000,000 字 / 500 章 / 2,000 story entries 合成基准；与 v0.1–v1.1 既有基准一起跑。
- 命名：用例 id `TC-CC-*`；PRD 用户故事 US-01..08，设计验收表、tech §九 一一映射。

## 二、单元测试（核心纯函数）

| 用例 | 步骤/输入 | 预期 |
|---|---|---|
| TC-CC-CORE-001 上下文确定性 | 同一组 sources、预算、selectedOptionalKeys 连续编译/不同进程/不同对象顺序 | manifest 来源顺序、文本、chars、required/truncated、fingerprint 完全一致；不修改输入 |
| TC-CC-CORE-002 组顺序与组内顺序 | 混合 plan/canon/worldThreads/prevEnding/summaries/voice/carry 与乱序输入 | 固定组顺序；组内章节/场景 sortOrder、entry createdAt/id、承接 sortOrder 稳定 |
| TC-CC-CORE-003 必选不截断与超预算 | 必选合计 > budget、含空文本/大文本 | 返回 overBudget 明细（组别/字数），不生成运行可用结果；必选文本不 slice |
| TC-CC-CORE-004 可选选择/默认选择 | 未给 selectedOptionalKeys；给 subSet；可选项总长>剩余预算 | 默认按固定顺序贪心完整项放入；不截断可选；显式选择受预算校验；可复现相同 selectedKeys |
| TC-CC-CORE-005 上一章结尾节选 | 前章 ≤/ > 1,200 码点、含 emoji/CRLF | 不超过上限时全文；超过取末尾 1,200 码点并 `truncated=true,originalChars`；不切坏代理对 |
| TC-CC-CORE-006 码点计数/预算边界 | 中文、emoji、换行、空串；预算边界相等/差 1 | `Array.from` 码点计数；相等允许，差 1 超限；总 chars 与明细一致 |
| TC-CC-CORE-007 指纹敏感 | 改一个 source 文本/chars/required/truncated/预算/选中 key | fingerprint 必变；改 excluded 可选文本不变（按 tech manifest 规则） |
| TC-CC-CORE-008 候选文本规范化 | CRLF/CR、连续空行、首尾空白、只有空行 | 规范化规则确定；空候选被拒绝；`plainTextToPmDoc(docToText)` 文本往返一致，空行→空段落 |
| TC-CC-CORE-009 选区修订拼接 | [start,end) 在开头/中间/末尾；replacement 空/中文/emoji；越界/负值/end<start | 仅替换选区，其他文本完全不变；越界/负值/非法范围拒绝；结果长度上限校验 |
| TC-CC-CORE-010 AI JSON schema 严格解析 | 未知字段、缺字段、错误 schemaVersion、code fence、坏 JSON、超长、坏 category、缺 quote、非法 action | 合法的单 JSON/整段 code fence 通过；其余拒绝并返回稳定校验错误；不执行/不写半截 |
| TC-CC-CORE-011 证据 quote 定位 | quote 在候选/定稿正文首/中/尾；重复；不存在；跨版本 | 存在返回有序 start/end；不存在→整批失败；引用旧候选不当作新版本证据；偏移按 UTF-16 |

## 三、迁移、数据隔离与兼容

| 用例 | 步骤/输入 | 预期 |
|---|---|---|
| TC-CC-MIG-001 fresh 迁移 | 空库迁移到最新 | 0008 全部新表/索引/FK/CHECK 创建；无 v1.1 表重建；`PRAGMA foreign_keys`/WAL/FULL 正常 |
| TC-CC-MIG-002 v1.1 → v1.2 升级 | 用 v1.1 数据/备份打开 | 旧 works/chapters/story/setting/thread/summary/AI 历史不变；新表空；迁移前备份存在；重复打开幂等 |
| TC-CC-MIG-003 启动恢复 | 构造 running creation run 后重启/打开 startup | running→failed(interrupted, finished_at)；不自动续跑；旧候选/正文/提案保留 |
| TC-CC-MIG-004 删除/回收站 | 作品软删→恢复→彻底删除；章软删/硬删；场景软删 | 软删保留并在恢复重现；彻底删除级联；场景软删保留候选来源；硬删文件级联不产生可用 orphan |
| TC-CC-MIG-005 备份/恢复 | 有蓝图/候选/已接受记忆/运行记录/承接时备份→恢复 | 全部数据、版本、外键、候选来源保留；恢复后 running 标记 interrupted |
| TC-CC-MIG-006 旧功能回归 | 运行 v0.1–v1.1 全量/性能/Story 40 例 SB-EVAL | 全部通过，v1.1 零误报硬/风险口径不变；story_runs/report/finding 表未改 |

## 四、服务、事务与 API（集成）

| 用例 | 步骤/输入 | 预期 |
|---|---|---|
| TC-CC-PLAN-001 弧线/蓝图/场景保存 | 创建草稿、编辑字段/场景、新增/修改/软删；引用其他作品章节/实体/线程 | 同作品校验；一次保存事务 version+1；跨作品引用拒绝；锁定后 save 返回 CONFLICT；解锁显式且 version 正确 |
| TC-CC-PLAN-002 version 冲突与锁定 | expectedVersion 过期；锁定保存/锁定竞态；解锁带错 version | CONFLICT 返回当前版本不静默覆盖；锁定蓝图只读；解锁请求显式 |
| TC-CC-PLAN-003 规划提案 | arc/chapter 生成提案；逐项接受；accept 锁定的蓝图；旧 version；scenes 数组替换/软删 | 只有未锁定+version 匹配才接受；接受后 version+1 且仍为草稿；锁定/无效整批回滚；未接受不改计划 |
| TC-CC-CTX-001 预览纯读 | context.preview 各种预算/选择 | 不写 run/计划/候选/正文，不发网络；返回分组/默认选择/超限/指纹；必选不可取消（服务端再校验） |
| TC-CC-CTX-002 来源适用性 | 已确认/锁定/作废条目、范围外条目、过期摘要、未确认文风、无前章/无承接 | 只纳入正确状态/范围/数据；作废/过期摘要默认不送；归属正确；无摘要/前章显示空态而非错误 |
| TC-CC-CTX-003 过期/预算 | 编译后改蓝图/故事/前章/候选/预算 | fingerprint/version 变化，start 返回 STALE_PREPARE 或超限 blocked；不以旧指纹生成 |
| TC-CC-CAND-001 候选版本/编辑/软删 | 生成 scene/chapter 候选；手动编辑；删除 active；编辑已 applied | 新版本保留旧版/父子；soft delete 不改正文/计数/搜索/快照；applied 不可改/删；来源保留 |
| TC-CC-CAND-002 组装 | 逐场景选不同候选、缺失场景、删掉来源候选、总字数>50,000 | 正确按序拼接/映射，缺失/超限拒绝或带 missing 说明；来源软删保留并显示已删除；不写正文 |
| TC-CC-FINAL-001 预览/commit 隔离 | active chapter 候选预览；commit 成功 | 预览不写库；成功后正文=候选转换、snapshot 含旧稿、字数/今日新增/搜索队列走 saveDraft 同路径、候选 applied；scene 候选不能直接定稿 |
| TC-CC-FINAL-002 冲突/失败回滚 | 预览后改正文/标题、正文 hash 变、候选被删、快照写失败、更新失败 | 返回 CONFLICT/失败，不覆盖新正文，候选保持 active，旧正文/旧快照一致；错误信息可读 |
| TC-CC-FINAL-003 回退 | 定稿后通过既有历史/快照恢复 | 旧正文恢复，后续读取/统计正确；旧提案按 STALE_SOURCE 处理 |
| TC-CC-MEM-001 提案接受/拒绝 | 四类 kind 的 pending 提案；逐项/批量 accept/reject；拒绝后重试 | 仅 accept 经 v1.1 服务写 canon（摘要 superseded/条目修订历史/证据/revision+1/时间线/承诺）；reject 不改；非法 payload/target 拒绝 |
| TC-CC-MEM-002 冲突与 stale | 目标锁定/版本变/来源章节改/提案重复接受/批量混合冲突 | 锁定/版本/来源变化返回冲突并跳过；非冲突项按契约事务成功或整批回滚；不静默覆盖；结果可解释 |
| TC-CC-MEM-003 证据校验 | quote 不存在/定位错版本/空/非法字段/模型自报 locked | 整批失败，无半截 proposal/canon；不信任模型自报权限 |
| TC-CC-CARRY-001 承接包 | 定稿后生成/保存/编辑/排除/版本冲突/来源章改/读下一章 | 保存不改 canon/蓝图；stale 正确；下一章上下文能读到 include 项与来源；编辑/排除保留 provenance |
| TC-CC-RUN-001 prepare/start | 每个 run kind 准备→确认→start；token 过期/重复使用/数据变更 | prepare 不写 run/不发网络；token 一次性 TTL；start 校验失败 STALE_PREPARE；成功后异步 run/事件；返回 request count/model/budget 摘要 |
| TC-CC-RUN-002 成功落库 | fake provider 返回所有 skill 合法输出 | 一个 run 完成事务写全部产物；数量/来源/版本正确；plan proposals/candidates/findings/proposals/carry 符合 §3/§五 |
| TC-CC-RUN-003 失败/取消/中断 | 第 1 请求成功、第 2 失败/取消/非法 JSON/无 quote/超长/超时；应用重启 | 整次无半截输出，run 状态正确（failed/cancelled/interrupted），旧数据不变；不自动重试；取消可重复/只中止本 run |
| TC-CC-RUN-004 并发/安全 | 同 work 重复 start、两个窗口、跨 work id/伪造 scope、断网/未配置 | BUSY/拒绝；归属/scope/Zod 校验；未配置提示；不发隐藏请求；不暴露 Key/Prompt/正文事件 |

## 五、E2E（真实渲染 + Electron + 隔离 profile / fake provider）

1. **TC-CC-E2E-001 完整链路**：创建/导入固定作品→章节共创「规划」编辑弧线/蓝图/场景并锁定→「上下文」预览/勾选/预算→运行确认→fake `scene-drafter` 生成各场景候选→「审校」fake findings 带引句→定向修订（问题/选区，键盘段落范围）→采用新候选版本→差异/定稿确认→正文与字数更新→快照恢复→生成记忆提案→接受/拒绝/锁定冲突→生成承接→下一章规划/上下文引用。
2. **TC-CC-E2E-002 隔离与锁定**：修改变量后未定稿时正文/字数/今日新增/搜索/故事圣经不变；锁定蓝图被 AI 候选指向时不能采用，解锁后才可；未接受记忆提案不改 canon。
3. **TC-CC-E2E-003 空错与费用**：无章节/无蓝图/无候选/无摘要空态；未配置 AI 按钮禁用并可去配置；必选超预算/缺必选字段阻塞并显示原因；fake provider 上游失败/取消/超时无半截；确认框显示模型/上下文/请求数/费用提示。
4. **TC-CC-E2E-004 交互/可访问性**：五页签 `role=tablist`、方向/Home/End；键盘操作 run dialog（Esc/焦点返回/初始安全焦点）；dirty 切章/视图/关闭守卫；1040×640 单列/无横向溢出；字段 label/状态文字+图标不只颜色；无鼠标「段落范围」选区可用。
5. **TC-CC-E2E-005 旧功能回归**：原有 v1.1 故事圣经 E2E 6 项与关键 v1.0/写作/搜索/导出回归保持绿；新视图切回写作能加载定稿后的最新正文。

## 六、性能与评测

| 用例 | 场景 | 目标 |
|---|---|---|
| TC-CC-PERF-001 上下文 | 1M 字/500 章/2,000 story entries，预算 12,000，warm | compile ≤300ms；不做全库正文扫描/无 N+1 |
| TC-CC-PERF-002 计划/候选 | 同样基准，保存蓝图/场景、列表、编辑、组装、预核定稿 | 保存 ≤150ms；列表 ≤100ms；编辑/组装 ≤150ms；preview ≤200ms；commit 含快照 ≤300ms；既有 v0.1–v1.1 perf 不退化 |
| TC-CC-EVAL-001 确定性门禁 | v1.1 SB-EVAL 40 例 + v1.2 隔离/hash/schema/事务测试 | 全绿；v1.1 precision 100%/误报 0 不放宽；所有 AI findings 仅 unverified，不进 hard/risk |
| TC-CC-EVAL-002 真实模型 CC-EVAL | 所有者配置兼容服务 + 固定夹具完整链路（至少 1 次真实模型成功/失败记录；模型/日期/版本/tokens/耗时/证据/采用率） | 记录真实结果与限制，非“保证正确”；失败/稳定性如实写入 `docs/v1.2/cc-eval.md`；不替换为 fake 记录 |

## 七、人工验收（所有者）

- 按 [design §三](./design.md) 走一遍：规划/锁定→上下文费用确认→候选→审校→定向修订→定稿/回退→记忆提案（含锁定冲突）→下一章承接。
- 核对：正文与正史不被未确认内容修改；AI 线索仅待核对；锁定/费用/取消/离线行为；宽屏/窄屏/键盘/读屏/缩放（Narrator、125%/150% 仍按 v1.1 口径人工核查）。
- 记录所有者的验收原话/日期/缺陷/限制到 test-report；未通过不得宣称验收或发布。

## 八、执行结果

待实现与运行后更新 [test-report.md](./test-report.md)；本文件由 Stage 4 执行时按实际用例增减并记录偏差。

---

## 九、v1.2.1 新增/调整用例（2026-12-23）

| 编号 | 场景 | 步骤 | 期望 |
|---|---|---|---|
| TC-121-01 | 整章直出（A3） | 上下文页生成方式选「整章一次直出」，确认生成 | 只发 1 次模型请求；产出 1 份 `kind=chapter`、`origin=chapter-drafter`、`sceneId=null` 的候选；正文、字数、快照不变 |
| TC-121-02 | 逐场景打磨（A3 保留项） | 生成方式选「逐场景打磨」 | 请求数=场景数；后一场景请求含前一场景结尾原文 |
| TC-121-03 | 提示词预览一致性（A4） | 运行确认框点「查看/复制提示词」 | 分段文本与真实请求逐字一致；`preview` 不产生候选、不写运行记录 |
| TC-121-04 | 复制与外部闭环（A4） | 复制全部提示词→外部模型生成→候选页「粘贴外部正文」 | 生成结果可作为章节候选收入，参与审校/定稿/记忆提案 |
| TC-121-05 | 外部粘贴版本号（A4） | 连续粘贴两次 | 版本号递增（V1→V2），旧版本保留 |
| TC-121-06 | 记忆 Top-N（A6） | 造 24 条可选记忆 + 1 条强制项后编译上下文 | 强制项全部纳入，可选按分数取 12 条；`manifest.notes` 说明被裁原因与「可锁定」指引 |
| TC-121-07 | 预算收紧（A10） | 查看上下文来源 | 摘要窗口 ≤2 章、文风样段 ≤2 条、蓝图不再重复六要素 |
| TC-121-08 | 服务商随用随切（A8） | 章节共创头部切换服务商→运行→再运行 | 切换后 prepare 立即用新服务商；成功后写回功能配置；单次 `providerId` 覆盖优先级最高且不改配置 |
| TC-121-09 | 故事圣经服务商（A8） | 故事圣经头部切换 | 抽取/审校/摘要运行使用所选服务商；「跟随全局默认」恢复旧行为 |
| TC-121-10 | AI 写作辅助切换（A8） | 生成页当前服务下拉切换 | 立即生效，后续续写/润色使用新服务商 |
| TC-121-11 | 用量可见（A9） | 完成一次运行 | 头部显示本书累计 tokens 与运行次数（来自 usage 字段） |
| TC-121-12 | 审校引句丢弃（A7） | 模型返回 2 条线索，其中 1 条引句不在候选正文 | 仅丢弃该条并计数提示，另一条正常入库，不整批失败 |
| TC-121-13 | 坏 JSON 重试边界（A12） | 首次返回不可解析 JSON，第二次合法 | 仅修复重试一次后成功；网络/空内容错误不重试 |
| TC-121-14 | 迁移 0010 | 一次性校验脚本（已删除，结果见 test-report 迁移校验行） | 子表行数不变、`foreign_key_check` 无问题、新枚举可插入、非法枚举被拒 |
