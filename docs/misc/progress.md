# 当前进度与后续工作安排

> 星尘手稿（Stardraft）· 项目进度说明

**版本：** v1.2 / v1.3 / v1.4 / v1.5 / v1.6 / v2.0（2.0.1）均已人工验收并打包（内部试用；未对外发布）· 最新安装包 **2.0.1**（2026-12-27 人工验收通过）· v0.1–v1.1 已关闭
**更新：** 2026-12-26

---

## 一、总体进度概览

| 项 | 状态 |
|---|---|
| 当前阶段 | **v2.0「AI 对话式操作（星尘助手）」2.0.1 已于 2026-12-27 人工验收通过**（内部试用，未对外发布）：PRD / design / tech 均已通过，第 1–6 步完成，第 7 步渲染层第一批（侧栏 / 消息流 / 计划卡 / 问询卡 / 悬浮球 / 首启邀请码 / `Ctrl+J`）完成；工具表 **17 条**，侧栏覆盖写作 / 大纲 / 设定 / 共创 / 书库。自动化门禁全绿（test 563 通过、11 skipped；行覆盖 85.35%），证据在 [v2.0 test-report](../v2.0/test-report.md)。**仍未做（随版本留下的已知缺口）**：候选稿卡、诊断卡、「含 AI 辅助 N 字」标注、`tests/e2e/v20.spec.ts` 与既有 E2E 回归（见 [v2.0 test-report](../v2.0/test-report.md) §六） |
| 整体进度 | v0.1–v0.6、v1.0–**v2.0** 均已打包（内部试用口径；未对外发布） |
| 下一个里程碑 | **无在建版本**：对外发布与否待所有者决定（未签名、应用内更新默认禁用）；后续需求只进候选池，不自动立项 |
| 当前版本 | **`package.json` 为 2.0.1**；可用安装包 `release/Stardraft-2.0.1-setup.exe`（140,594,856 字节，SHA-256 `02D1C256…CEADBA`，未签名、应用内更新默认禁用） |
| 下一次投入 | ①对外发布决策（签名 / 更新托管仍在未决表）②v0.7 同步仍在候选池 ③「多标签页 + 设定侧栏」设计已于 2026-12-27 讨论，所有者回「先算了」，暂搁置 |

**变更摘要（倒序；每次改动的详细证据在对应版本的 `test-report.md`，此表只留一行结论）**

| 日期 | 事项 | 结论 |
|---|---|---|
| 2026-12-29 | **写作页左侧目录栏可隐藏（v2.0.1 之后增量，未打包）** | 所有者提出「写作界面，目录栏需要可以隐藏」，并在两版方案里选定「目录栏右缘中间加把手」（工具栏与目录标题行都不放按钮）。落地：`WorkspacePage` 新增 `sidebarCollapsed`（只存本机 `localStorage['stardraft.workspace.sidebarCollapsed']`，与悬浮球/写作悬浮条同一个做法），收起时不渲染 `<aside class="sidebar">`（`workspace-main` 为 `flex:1` 自动占满，正文区无布局改动）；唯一入口是 `.sidebar-handle`——绝对定位在 `.workspace-body` 上、压着目录栏右缘的垂直中线（`left: var(--sidebar-width)` + `translate(-50%,-50%)`，18×44、1px `--color-border-strong` 实边框 + `--shadow-card` 贴在分界线上，悬停转强调色，不占布局宽度），收起后贴到窗口左缘（`left: 2px`）以便同一位置展开，图标随态在 `ChevronsLeft`（收起）/ `ChevronsRight`（展开）间切换（所有者反馈原 `PanelLeftClose` 图标太丑，改双箭头）；专注模式下随 `focus-hidden` 一起隐藏。收起时自动关掉「设定速查」（它替换整个左栏渲染），反过来点「设定速查」会先把目录栏展开再打开。`ChapterEditor` 保持零改动。不新增 IPC、不动数据库、零迁移。**验证**：typecheck / eslint（改动两文件）/ build 绿。未跑 E2E、未打包 |
| 2026-12-27 | **作品包新增「导出可读包（ZIP）」（v2.0 之后增量，未打包）** | 所有者指出「作品包导出之后看不了」（`.stardraft` 本身是 zip，但里面只有 `manifest.json` + `work.json`），选定「可读 ZIP」方案：书库作品菜单新增「导出可读包」，解压后是按卷分目录的 Markdown 正文、`作品信息.md`、`作品大纲.md`、`章节大纲.md`、`设定/<类型>/`、`设定/角色关系.md`、`设定/时间线.md`、`情节线与伏笔.md`、`故事圣经.md` 与 `说明.txt`（明示不含快照/回收站/头像、且不能导入）。落地：`core/readable-package.ts` 纯函数（`buildReadableWorkPackage`）、`core/markdown-export.ts` 抽出 `renderDocMarkdown` 复用、`workPackages:export` 请求加 `format: 'package' \| 'readable'`（默认 `package`，原 `.stardraft` 行为不变）、`collectWorkPackageForExport` 拆出供两种格式共用同一份载荷。**验证**：typecheck / lint / build 绿；Vitest **566 通过 / 11 skipped**（新增 `tests/unit/readable-package.test.ts` 3 例，`handlers.test.ts` 补 readable 派发断言）；另用 fflate 生成的样本 zip 经 Windows `Expand-Archive` 解出中文路径与 UTF-8 内容正常。未跑 E2E、未打包 |
| 2026-12-27 | **v2.0.1 人工验收通过** | 所有者实机验收通过，v2.0「AI 对话式操作（星尘助手）」关闭为**已验收**（内部试用口径，未对外发布）；`package.json` 保持 `2.0.1`。验收前两批增量随版本落地并双推：卷/章筛选下拉与关联章节面板倒序（`8b333f7`）、星尘助手悬浮球可拖动且落点只存本机（`ab4ad20`）。已知缺口不在本版补：候选稿卡 / 诊断卡 /「含 AI 辅助 N 字」标注 / `tests/e2e/v20.spec.ts` 与既有 E2E 回归，见 [v2.0 test-report](../v2.0/test-report.md) §六。「多标签页 + 设定侧栏」方案当日讨论后所有者回「先算了」，只留候选池，不立项 v2.1 |
| 2026-12-26 | **v2.0.1 修 2.0.0 装机迁移失败（已重打包）** | 2.0.0 装完启动即「数据库升级未完成」：`0014` 重建 `writing_sessions` 的 CHECK 写死 `ai_chars <= net_chars`，真实库里有 7 行 `net_chars < 0`（删字多于写字），搬运数据时 `ai_chars=0` 违反约束，整批迁移回滚。上一轮只在新增的 `0015` 改约束，没改真正先跑的 `0014`。现 `0014` 与 `0015` 均为 `ai_chars <= max(net_chars, 0)`；drizzle migrator 只按 `created_at` 判断已应用、不校验 hash，改 `0014` 不会导致已迁移库重跑。**验证**：真实库副本（14 条迁移、7 行负净增、170 行）跑 0014+0015 成功，`ai_chars` 列就位、约束含 `max()`、数据完整、quick_check ok；包内 asar 的 0014 已确认是修正版。`package.json` bump `2.0.1`，`pnpm dist:win` 产出 `release/Stardraft-2.0.1-setup.exe`（140,594,856 字节，SHA-256 `02D1C2561C34739554CCF9386E39DF4399A204B1891BC52AFCD7A8468CCEADBA`）；typecheck / lint / test 563 通过全绿。2.0.0 包作废，见 [v2.0/release-plan.md](../v2.0/release-plan.md) §五 |
| 2026-12-26 | **v2.0 打包 2.0.0（内部试用，未经人工验收，已作废）** | `package.json` bump 到 `2.0.0`；`pnpm dist:win` 产出 `release/Stardraft-2.0.0-setup.exe`（140,595,010 字节，SHA-256 `210B0F6000C7E488297EF509F3C4BE4C0E8668E5B947BB02E372605EE9F6EAD9`）。门禁：typecheck / lint / test（563 通过、11 skipped）/ coverage（行 85.35%）/ build 全绿；**E2E 与安装冒烟未执行，未经人工验收**。修掉两个回归：0014 的 `ai_chars <= net_chars` 让负净增会话写不进（新增 0015 改 `max(net_chars, 0)`）、`v161-creature-type` 关系 A/B 断言 flaky。**装机后迁移失败，已由 2.0.1 取代** |
| 2026-12-26 | **v2.0 首启邀请码 + 助手快捷键 `Ctrl+J`（所有者指示新增）** | ①安装后第一次打开挡一层 `InviteGate`：码表 `XCSG`/`STARDRAFT`/`写作愉快` 三个都算通过（去空白 + 大写），**校验在主进程**、成功写 settings KV `invite.activated`，错码提示「邀请码不对；没有码可关注『星尘手稿』公众号发送『邀请码』获取」，窗口内直接给公众号二维码图；纯本机不联网，老用户也拦一次（只认标记）。②`Ctrl+J` 打开/收起星尘助手，写进 `SHORTCUT_HELP_ITEMS`（F1 帮助可见）：App 层统一收键、弹窗打开时不响应，广播 `TOGGLE_ASSISTANT_EVENT`，作品页与书库页各自翻转助手列；专注模式与页面内对话框打开时不抢键。新增 `tests/unit/invite-code.test.ts`（3 例）与帮助表断言，typecheck / eslint / build 绿 |
| 2026-12-26 | **v2.0 作用域切换 + 两条新工具 + 侧栏放开全宽视图** | 修掉真缺陷：`work.create` 成功后 `scope.workId` 未切换，导致「一句话建书」把卷章写进当前作品（与 PRD P-7 冲突）；现返回 `nextWorkId`，运行时同步切 `agent_runs.work_id`，前端 `refreshWorks()` 后跳进新作。补 `setting.update`（设定替换，补偿 `restore_setting`）与 `candidate.finalize`（确认卡里直接采用候选稿，复用 finalize 乐观校验，补偿 `undo_candidate_finalize` 并让候选回到 `active`）。侧栏不再限定写作页，大纲 / 故事圣经 / 设定 / 共创结案后各自按视图刷新，正文 `dirty` 时只提示不覆盖。工具表 15 → **17**；新增 8 例测试（executor 17/17、compensate 6/6、runtime 14/14），typecheck / eslint / build 绿 |
| 2026-12-26 | **v2.0 design 通过 + tech 起草** | 所有者回「design 通过」；[v2.0/tech.md](../v2.0/tech.md) 首版完成（待评审）：迁移 0014 四表 + `ai_chars` + `agent_run_id`；计划协议 `.strict()` 拒越权字段；15 工具静态注册表 + 执行时二次校验并强制覆盖 `workId`；执行器一步一事务、失败停步、并发锁、崩溃恢复；回滚为逐条补偿 + 章节快照兜底（**与 design「整库快照」的偏差已在 §6.5 申报**）；`streamAiChat` 加 `messages`；`agent:invoke` 18 op、`agent:event` 6 类（delta 200ms 合并）；字数 `(net−ai)/有效时长`；T-1…T-8 定案 |
| 2026-12-26 | **v2.0 design 起草** | [v2.0/design.md](../v2.0/design.md) 首版完成（待评审）：D-1 右侧三列、D-2 计划卡三态同体、D-3 问询卡逐张、D-4 参数白名单四字段可改、D-5 L2 走模态、D-6 候选稿侧栏预览 + 跳共创、D-7 成本行内、D-8 窄窗覆盖抽屉、D-9 与 v0.6 对话框分工；含状态矩阵 20 行与 US-01…US-10 验收映射 |
| 2026-12-26 | **提交并双推代码与文档** | `1263cea` 代码与测试（生物分类 + 分类可编辑 + 迁移 0013 + 迁移期外键修复 + 术语统一 + 写作会话不清零 + Markdown 预览可调大小/全屏）；`7973c24` 文档（v2.0 PRD + INDEX/progress 登记 + 术语回写现行规格）；已推 gitee / github `2d70c12..7973c24` |
| 2026-12-26 | **v2.0 PRD 通过** | 所有者回「PRD 通过」，[v2.0/prd.md](../v2.0/prd.md) 状态置为已通过，进入 Stage 2 design；当前阶段与「三、进行中」已同步 |
| 2026-12-26 | **术语统一：「人物关系 / 人物图谱」→「角色关系 / 关系图谱」（v1.5 之后增量，未打包）** | 所有者拍板：这套历史命名在 UI 与现行文档中统一为「角色关系 / 关系图谱」。落地：设定页四个分区标签、关系列表与详情面板标题/`aria-label`、新建按钮、删除确认、空态、`SettingGraphView` 统计条与空态、作品包校验错误文案、引导文案（`tour-steps.ts`）全部换词；连带把删除确认里的「两个人物」改为「两端的人物或生物」（关系两端自 v1.5 起已放宽，原措辞与语义冲突）。内部标识（`relationships` / `graph` / `character*` / 类名 `.setting-graph-*`）不动，零迁移、零 IPC 变更。现行规格同步：`docs/ARCHITECTURE.md` §Glossary、`docs/specs/TECH_STACK.md` §4 决策行、`docs/misc/task-plan.md`、`docs/INDEX.md`、`README.md`；`docs/v1.5/design.md` 追加「验收后增量：术语统一」注记。**历史版本文档（`docs/v1.1`–`docs/v1.6` 正文、`docs/archive/**`）按验收快照保留原措辞，不作为现行命名依据**。测试断言同步：`v04.spec.ts`、`v15.spec.ts`、`v161-creature-type`（E2E + 集成）。同时确认 v2.0 首批任务就定四类（建作品 / 批量写章 / 单章重写 / 诊断补齐），已写入 [v2.0/prd.md](../v2.0/prd.md) §2.5 |

|---|---|---|
| 2026-12-26 | **v2.0「AI 对话式操作（星尘助手）」立项前准备** | 所有者就 8 个决策点回「按推荐执行」，据此起草 [v2.0/prd.md](../v2.0/prd.md)（**草案，待确认**）：P-1 右侧常驻侧栏、P-2 默认候选稿、P-3 整份计划一次确认（L2 单独二次确认）、P-4 严格 JSON 计划（不用原生 tool_calls，risk 由本地注册表决定）、P-5 首批四类任务、P-6 会话入库、P-7 单作品作用域、P-8 AI 字数计入今日但不计入速率（`writing_sessions.ai_chars`）；含 US-01…US-10、FR-01…FR-12、迁移 0014 规划与「不包含」边界；未动代码、未 bump 版本号 |
| 2026-12-26 | **写作会话切视图清零修复 + Markdown 预览框可调大小/全屏（v1.6 之后增量，未打包）** | ① `WritingHud` 的会话 effect 原来依赖 `[workId, chapterId]` 并在 cleanup 里 `endSession`，导致切章、切视图（设定/大纲查资料）、进专注模式都会把本次时长与速率清零。改为「会话只绑 workId」：换章仅补一次心跳，`endSession` 统一收到 `WorkspacePage` 的「离开作品」卸载里。② `MarkdownPreviewButton` 弹窗加右下角拖拽改大小 + 头部全屏/退出全屏，尺寸只在本次打开有效、不落库。门禁：typecheck / lint / build 绿，E2E 15/15（新增 `v161-hud-session-continuity` 1 例，回归 v13 / v16 / v16-thread-notes-markdown） |

|---|---|---|
| 2026-12-25 | **设定速查·反向关联（在 v1.6 之后增量，未打包）** | 所有者三点拍板：勾选即保存、时间线事件顺手做、本章行右侧 × 点击立即生效不弹确认。落地：新增窄通道 `settingLibrary:setEntityChapterLink` / `setTimelineChapterLink`（`{id, chapterId, linked}` 单条布尔、幂等、只重写该章关联行，不走 `updateEntity` 以免与设定页整表单互相覆盖；章节校验复用 `validateChapterIds`，跨作品 / 回收站章节拒绝）；速查面板分「本章 / 关联 / 全部」三档，关联页勾选即写库（成功后本地乐观更新，不重拉接口），本章页每行右侧 `×` 一键摘除。口径：实体关联不动 `updatedAt`（列表不跳位）；事件关联推 `updatedAt` 并 `bumpStoryRevision`，`timeKind` 不动；摘掉再挂回是重新建立关联，叙述角色回默认「现在」，自定义角色（回忆 / 提及）仍在设定页改。门禁：typecheck / lint 绿、Vitest **471/11**（新增 `v16-chapter-links` 3 例）、build 绿、E2E `v16-lookup-links` **1/1**（勾选即存 → 本章立现 → 设定页出场章节同步 → × 摘除且设定页清空）。同日按所有者「写进规格」回写：`docs/v1.6/prd.md`（新增 US-14 / FR-11、§1.5 范围、§十 边界、确认表、变更记录第九轮）、`docs/v1.6/design.md`（§2.1 整节 + §二/§10.1/§10.3/§11/§十二）、`docs/v1.6/tech.md`（§8.5 + 两个通道 + 零迁移注 + 错误码 + 测试条目）、`docs/DATABASE.md`（两张关联表的两个写入口）、`docs/specs/DESIGN.md` §九（速查类登记 + 侧栏三档沿用 `.segmented-button` 的例外说明）、`docs/INDEX.md` |
| 2026-12-24 | **头像显示失败修复 + 写作悬浮条改浮层（在 v1.6 之后增量，未打包）** | ①头像破图根因：自定义协议在 `standard` 下是 `scheme://local/x → host=local、pathname=/x`，原代码按 `pathname.replace(/^\/local\//)` 取文件名拿到 `/x`，`basename` 校验失败 → 一律 404。修法：解析抽成 `core/avatar.ts` 的 `fileNameFromProtocolUrl`（兼容 `/<file>` 与 `/local/<file>`，多级/空/非法转义返回空串），主进程字体与头像两个 handler 共用；**同一 bug 也存在于 `stardraft-font://`**，即已验收版本的导入字体此前一直静默回退默认字体。②`WritingHud` 从「正文上方整行吸顶条」改为 `position: fixed` 浮层：默认贴 `.editor-toolbar` 下方、可拖动（grip 手柄 + pointer capture，位置只存 localStorage）、可收起展开（仍落 `settings.writingRhythm.hud.collapsed`），窗口 resize 重新夹进视口。门禁：typecheck / lint 绿、Vitest **468/11**（头像单测补协议 URL 解析 1 例）、build 绿、E2E **v16 10/10**（新增「上传后表单与列表 `naturalWidth > 0` 且重载后仍显示」一例，用 `STARDRAFT_E2E` 钩子 `setNextAvatarImagePath` 绕过真实文件对话框）；**未打包**；口径已于同日同步到 `docs/v1.6/{prd,design,tech}.md`、`docs/INDEX.md`、`docs/specs/DESIGN.md`（悬浮条＝浮层可拖动不入库、专注模式不渲染），拖动位置持久化无自动化覆盖、归人工验收 |
| 2026-12-24 | **设定实体头像上传（在 v1.6 之后增量，未打包）** | 三处口径由所有者选定：显示在编辑表单 + 实体列表 + 人物图谱节点；头像随作品包与本地备份一起走；统一压成 **256×256 JPEG**，原图 ≤5 MB。落地：迁移 **0012**（`setting_entities.avatar_file`）、`core/avatar.ts` 纯规则、主进程 `services/avatars.ts`（`nativeImage` 居中裁切→缩放→JPEG→sha256 命名）、`stardraft-avatar://` 协议只服务库内引用过的文件名 + CSP `img-src` 放行、启动清孤儿、独立 IPC（`settingLibrary:uploadAvatar` / `clearAvatar`）、作品包升 **v6**（v5 + `avatars[{entityKey,data}]`，导入事务后写文件、单张失败不阻断）、备份额外带 `<id>.avatars/` 与 manifest `avatars{count,bytes}` 并在恢复时整目录替换。零新依赖。门禁：typecheck 绿、`eslint src tests` 绿、Vitest **467/11**（新增 11 例：规则 4 + 服务/包/备份 7）、build 绿；**未跑 E2E、未打包**。旧 1.6.0 安装包读 v6 包会报「格式或版本不受支持」 |
| 2026-12-24 | **v1.6 提交推送 + 打包 1.6.0** | 代码提交 `8e49a5f`（Gitee / GitHub 双推）；`pnpm dist:win` 产出 `release/Stardraft-1.6.0-setup.exe`（140,500,576 字节，SHA-256 `A54F6A6F…822118`，asar 11,218 条目、迁移 0000–0011 齐全）；运行时冒烟在本机仍受单实例锁 / Electron 运行时环境阻碍未取得证据，留实机复核，详见 [v1.6 release-plan](../v1.6/release-plan.md) |
| 2026-12-24 | **v1.6 人工验收通过** | 所有者实机验收「个性书房与写作节律」通过，关闭为**已验收**；`package.json` 保持 1.6.0。验收反馈三轮修正均已落地并复跑门禁（Vitest 456/11、行覆盖 86.38%、E2E 69/69）。已知限制随版本留在 [v1.6 test-report](../v1.6/test-report.md) §六（字体授权弹窗未做整链 E2E、字体体积上限未压测、跨日切段无 E2E、通知呈现依赖系统通知中心） |
| 2026-12-24 | **v1.6 验收反馈三轮修正（门禁复跑全绿）** | ①引导每一步自动到位（`TourStep.enter` 六值）+ 气泡与模态框共存（`.tour-dock`）+ 设置-外观页垂直节奏（`.settings-section` flex+gap）；②六条收尾意见：示例默认保留、收尾只留「完成」、4/6 回退回正文、6/6 镂空改框「设置」按钮、镂空首帧重测、完成回首页不误弹表单；③大纲页页签改用设定页同款 `.setting-library-tabs`（去掉副标题与卡片内重复 h2）、「数据与关于」页重做（路径框通栏 + 按钮下移、`.about-card` 应用信息卡）。复跑：Vitest **456/11**、行覆盖 **86.38%**、typecheck / lint / build 绿、E2E **69/69**。design §8.5/§9.1/§10.2、tech §3.6、`docs/specs/DESIGN.md` §九 已同步；详见 [v1.6 test-report](../v1.6/test-report.md) §四 第 7–11 条 |
| 2026-12-24 | **v1.6 Stage 4 实现完成 + 门禁全绿** | 按 tech §十四 七步落地：迁移 0011 `writing_sessions`（+快照）、7 支核心纯函数、`services/{appearance,rhythm,writingTimeStats}.ts`、`saveDraft` 同事务记净增、15 个新 invoke 通道、`stardraft-font://` 协议与 `local-fonts` 单权限、设置六页签重写、`WritingHud`、`WritingTimePanel`、`TourOverlay` 引导引擎与示例预填，删除旧 `OnboardingDialog`。门禁：Vitest **456/11**、行覆盖 **86.38%**、typecheck / lint / build 绿、E2E **69/69**（新增 v16 九例）。`package.json` 升 **1.6.0**。测试期抓出并修掉六个真实缺陷（正文不发心跳、引导遮罩自锁、示例大纲/人物不刷新、收尾按钮与静默删除、引导进度并发与重看被弹回），详见 [v1.6 test-report](../v1.6/test-report.md) §四；§8.6 续走确认条与 §8.7 键盘/读屏（`aria-modal`、Esc、Enter、`aria-live`）已补齐，仅 tech §3.3 对比度阈值（1.5 → 实测 1.2）作为偏差记录 |
| 2026-12-24 | **v1.6 tech 起草（Stage 3）** | 新建 `docs/v1.6/tech.md`（510 行）：迁移 **0011 `writing_sessions`**（不建聚合表，查询时 GROUP BY）、六类 `settings` KV（主题/字体/节律/引导进度）、七支核心纯函数（会话与速率、段封存与汇总、主题校验与派生、番茄钟、提醒时间、字体过滤、引导步骤）、主进程 `services/rhythm.ts` 为计时唯一真相（1s tick / 10s 落盘 / `powerMonitor` 暂停 / 跨日切段）、`saveDraft` 同事务记净增、字体 `queryLocalFonts` + **只放行 `local-fonts`** + `stardraft-font://` 协议（CSP 仅加 `font-src`）、15 个新 invoke 通道 + `rhythm:tick`、零新依赖、T-1…T-10 裁定、七步实施顺序与测试计划。未动代码，等你确认 tech |
| 2026-12-24 | **v1.6 design 通过（D-1…D-4 定案）** | 所有者指示「D-1…D-4 你决定」，四条按推荐定案并写入裁定理由：设置页只留「外观（主题+字体）/ 写作节律（提醒+番茄钟+悬浮条开关+统计跳转）」、主题选中即就地编辑（内置纸感只读）、自定义主题只在浅色基底生效、悬浮条只放当下三段（今日时长/按作品/导出清空留在创作中心统计）。design 确认表与 §十五 改为通过，Stage 推进到 **Stage 3 起草 tech**（迁移 0011、主进程计时与通知、字体枚举与导入、引导引擎、会话口径纯函数、IPC 与测试计划）；仍未动代码 |
| 2026-12-24 | **v1.6 会话边界定案（跨章）** | 所有者指出「今天写第二章、第三章都要算速率」，定案 **时长与速率按一次写作会话累计，同一作品内切章不清零**：会话起点＝进入该作品写作界面，切设定/故事圣经/章节共创再回来保留（离开不计时），换作品 / 回书架首页 / 关闭应用才归零；净增字数（新增 − 删除）跨章累加。PRD §1.2/§1.4/§2.4/§六 错误表（补三行）/§七 单测·E2E·人工验收/§九 与 design §7.2/§7.5/§11/§13 同步改写（D-5 改为会话口径），估算维持 **12–16 人日**。其余 D-1…D-4 当轮仍待裁定，同日由所有者授权执行者定案（见「v1.6 design 通过」条） |
| 2026-12-24 | **v1.6 速率口径定案（改 PRD/design）** | 所有者否掉「近 5 分钟滚动窗口」，定案 **码字速率 = 本次有效写作时长内累计净增字数（新增 − 删除）÷ 有效写作分钟数**，与「本次时长」同起点、同 60 秒空闲截止（会话边界后来在第七轮改为「跨章累计」，见下条）；有效时长 < 60 秒显示「—」，停手后冻结不衰减，删除多于新增时显示负值；不做滚动窗口、不做多窗口并列、不做速度预测。PRD §2.4/§1.2/§1.4/§1.5/US-13/FR-10/§七/§九 与 design §7.2/§11/§13 同步改写（design 记 D-5 已定），估算维持 **12–16 人日**（滑动窗口改累计后实现量略降）。其余 D-1…D-4 当轮仍待裁定，同日由所有者授权执行者定案（见「v1.6 design 通过」条） |
| 2026-12-24 | **v1.6 PRD 第五轮增补 + design 修订** | 所有者指示「一起并入」两处：①写作时长统计**并入创作中心·写作统计**（新增 P-10，分段切换「净增字数 / 写作时长」、双指标月历、按作品排行、导出与清空；设置页只留「写作节律」）；②新增**写作区悬浮条**（US-13 / FR-10：本次时长 / 码字速率 / 番茄钟，吸顶不遮正文、可折叠可关、专注模式保留；速率当时定为 5 分钟窗口，第六轮已改为本次平均）；估算 11–15 → **12–16 人日**。design 按增补重写为 457 行（`WritingHud` 取代 `PomodoroBar`、新增「创作中心·写作统计升级」章、D-1 收为「外观 / 写作节律」）。**同时修事故**：此前一次 PowerShell 行数组拼接把 `docs/v1.6/prd.md` 写坏成 8 行残片（`$idx` 为 -1 时 `0..-2` 反向区间），已按既定口径整体重建为 432 行（P-1…P-10、US-01…US-13、FR-01…FR-10）并校验无 ESC/反引号残留 |
| 2026-12-24 | v1.6 design 起草 | 按已通过 PRD 起草 `docs/v1.6/design.md`：设置页「外观 / 写作节律」、主题列表 + 就地编辑器（六令牌 + 对比度校验 + 自定义主题只在浅色生效）、`FontPicker` 组合框（浮层 320–480px）+ 已导入字体区（授权/超限/同名/删除回退）、`TourOverlay` 遮罩气泡引擎（基础六步 + 高级三步共用，含逐字文案表）；提出 D-1…D-4 待所有者裁定（该版现已被第五轮修订取代） |
| 2026-12-24 | **v1.6 PRD 通过** | 所有者回「按推荐」，P-1…P-9 全部定案（六令牌 / 字体三条路 / 提醒仅运行时 / 输入心跳 + 60 秒空闲截止 / 新表 0011 / 本版不做深色 / 示例作品 / 六步基础引导 / 三步高级指南不自动弹）；PRD 标记通过，进入 Stage 2 |
| 2026-12-24 | v1.6 PRD 第三轮修订 | 按所有者四条反馈：①字体加**导入字体文件**（ttf/otf/ttc → `userData/fonts`，授权提示、30 MB/200 MB 上限、同名覆盖或另存、删除先回退），P-2 定案三条路并存；②P-7 定案 A（真建「引导示例」作品）；③P-8 定案 A（六步），新增 **P-9 高级指南** 与 FR-09、US-12；④引导入口沿用现状「设置 → 帮助与更新 → 欢迎引导」。估算 10–14 → **11–15 人日** |
| 2026-12-24 | v1.6 PRD 第二轮修订 | 按所有者反馈：①字体改为「本机字体可搜索下拉 + 手动兜底」（应用不预置字体）；②新增 **互动式新手引导**（首次启动自动执行、设置里可重放、锚点气泡 + 示例内容预填、收尾可一键删示例作品），新增 P-7/P-8 与 FR-08、US-09…US-11；估算 7–11 → **10–14 人日** |
| 2026-12-24 | v1.2–v1.5 打包发版 | 所有者指示一次打包发版：已构建 `release/Stardraft-1.5.0-setup.exe`（140,469,430 字节，SHA-256 `C995F986…8F6D93`），与既有的 1.2.1（`464B7607…0D260716`）、1.4.0（`90E74E5F…58194049`）一起构成内部试用安装包；v1.3 无独立包（`package.json` 未单独升 1.3.0，能力并入 1.4.0/1.5.0），四版 `release-plan.md` 已补齐。**运行时冒烟未取得通过证据**：本机已装版占用单实例锁、且 Electron 进程在 E 盘建库静默失效（同代码用系统 `node` 正常，仓库自带 electron 亦复现），已写入 release-plan 并建议实机双击安装复核 |
| 2026-12-24 | v1.6 立项 | 所有者指示立项「个性书房与写作节律」（自定义主题、字体、每日提醒、番茄钟、前台写作时长与字数），进入 Stage 1 起草 PRD |
| 2026-12-24 | v1.5 人工验收通过 | 所有者实机验收「设定图谱」通过，关闭为已验收（未打包）；`package.json` 保持 1.5.0。已知限制随版本留在 [v1.5 test-report](../v1.5/test-report.md)（未打包、冲突校验用文本基线、tech §5.1 备注保序口径、性能未单独压测） |
| 2026-12-24 | v1.5 实现提交 + 版本号升 1.5.0 | 所有者指示 `package.json` 升至 **1.5.0** 并提交推送；提交 `efc94ab`（32 个文件：3 个 core 纯函数、2 个新组件、大纲保存 `expectedText` 全链路、单测/集成/E2E、`docs/v1.5/` 四份文档）已双推 Gitee / GitHub |
| 2026-12-24 | v1.5 Stage 4 实现 | 按 tech §十四 六步完成：`core/outline-map.ts`（解析/格式化 + 层级路径辅助）、`core/setting-graph.ts`、`core/graph-layout.ts`（300 轮确定性布局）、`OutlineMindMap`、`SettingGraphView`，设定页新增「人物图谱」第 4 分区、大纲面板新增「文本 / 导图」切换；Vitest 392/11、行覆盖 86.64%、E2E 60/60、零迁移。实现期修正两处：冲突校验改为 `expectedText` 比对已存大纲文本（时间戳会被正文保存推进而误判，曾打挂既有 `v03` 用例）、tech §5.1 备注归属按保序口径回改。详见 [v1.5 test-report](../v1.5/test-report.md) |
| 2026-12-24 | v1.5 tech 确认 | 所有者回「tech 通过」（§一 取舍含 K-2 零新增 IPC、§五 解析规则、§六 IPC 变更、§十一 测试计划）；tech 表头与确认表改为已通过，进入 Stage 4 实现 |
| 2026-12-24 | v1.5 design 确认 + tech 起草 | 所有者回「design 通过」（§三 图谱页、§四 导图、§七 文案表）；同日起草 `docs/v1.5/tech.md`：零迁移、零新 IPC（图谱复用设定页已加载数据）、三支纯函数、大纲保存加可选 `expectedUpdatedAt` 由服务层抛 `CONFLICT`、导图「编辑即生成新文本」复用既有自动保存、T-1..T-8 全部裁定、含性能预算与六步实施顺序。未动代码 |
| 2026-12-24 | v1.5 PRD 确认 + design 起草 | 所有者回「同意」，PRD §二 七条口径（2.2 选 A 只画人物）与 §八 取舍表整体确认；同日起草 `docs/v1.5/design.md`（图谱第 4 分区骨架、SVG 画布与节点/边规格、导图模式切换与六类结构编辑、逐字文案表、状态矩阵、验收映射）。随后所有者裁定 **D-1 选 A**：导图沿用文本的自动保存，PRD 2.6 / US-06 与 design §1.1/§4.2 同步改写。未动代码 |
| 2026-12-24 | v1.5 PRD 起草 + 版本号升 1.4.0 | 起草 `docs/v1.5/prd.md`：图谱只读（只画人物节点、边无箭头、关系名即标签）、导图按「缩进 + 列表符」解析并整份回写大纲、零迁移、并发冲突拒绝覆盖；列出待确认口径 2.1–2.7 与取舍表。同时 `package.json` 由 1.2.1 升至 **1.4.0**，typecheck / lint / Vitest 341/11 / build 复跑通过。未动业务代码 |
| 2026-12-24 | v1.4 人工验收通过 | 所有者确认 v1.4「结构整理」人工验收通过，关闭为已验收（未打包）；代码已提交 `b50efbe` / `5ef88a8` 双推 Gitee/GitHub；下一版 v1.5「设定图谱」进入 PRD 起草 |
| 2026-12-24 | v1.4 Stage 4 实现 | 按 tech §十一 七步完成：`core/import-split.ts` + `core/export-file-names.ts`、`moveChapters` 单事务、新 IPC 契约（imports preview/edit、chapters move、export runFiles/pickDirectory/progress）、三段导入向导、`ChapterMoveDialog`、导出「每章一个文件」；Vitest 341/11、行覆盖 86.11%、E2E 55/55；修掉 `chapters:move` 漏拼 `tree` 的接口缺陷。三处偏差记入 test-report（规则不持久化、无规则直达导入、拆分面板用段落序号）；已提交（b50efbe）双推、未打包 |
| 2026-12-24 | v1.4 tech 口径裁定 | 所有者裁定 tech 三处口径：**T-1 选 A**（不做移动前快照，单事务 + 失败全不动）、**T-2 选 A + 建议条**（默认三类拆章规则全不勾，大文件靠静默预检给「按标题拆分」按钮）、**T-3** 按建议（仅支持 UTF-8）。PRD §2.2/§2.6/§六、design §3.1/§5.4 与文案表已同步改；tech 标记为「口径已裁定，待『通过』」。未动代码 |
| 2026-12-24 | v1.4 tech 起草 | 起草 `docs/v1.4/tech.md`（零迁移、拆章纯函数与内存批次、移动单事务、分文件导出逐章落盘 + 进度事件）；同时暴露三处与 PRD/design 的口径冲突：T-1 移动快照不可实现、T-2 导入默认规则破坏既有流程、T-3 编码仅 UTF-8（当日已由所有者裁定，见上一行）。未动代码 |
| 2026-12-24 | v1.4 design 起草 | 按已确认 PRD 起草 `docs/v1.4/design.md`：导入三段向导（规则 → 预览校正 → 确认写入）、忽略内容同窗展开、目录选择态与批量移动、单章/批量共用移动对话框（落点仅卷末/某章之前）、导出「每章一个文件」（编号/标题/卷子目录/重名策略 + 命名示例）。未动代码 |
| 2026-12-24 | v1.4 PRD 确认 | 所有者回「v1.4 PRD 通过」；拆分粒度按定稿收窄为「标题识别 + 分隔符」两类（删字数/行数上限与纯字数均分），EPUB 保留在分文件导出内。下一步 Stage 2 design |
| 2026-12-23 | v1.4 PRD 起草 | 按所有者当日四项定调起草 `docs/v1.4/prd.md`：标题默认取文件标题（仅重名/已改名给选项）、拆分粒度初稿含标题/分隔符/字数上限/行数上限（次日收窄为仅标题/分隔符）、移动落点限「卷末｜某章之前」、导出新增「每章一个文件」。未动代码 |
| 2026-12-23 | v1.2 关闭 + v1.4 立项准备 | 所有者指示 v1.2 视为验收通过（以 v1.2.1 + v1.3 轮修复后的实际交付为准，遗留项记入已知限制）；下一版定为 v1.4「结构整理」，先写 PRD |
| 2026-12-23 | 文档瘦身 | v0.1–v0.6 整目录归档到 `docs/archive/`（内容零删改，链接已重写）；长期文档头部去版本号；删除 `docs/promo/` 三份推广稿与一次性脚本 `verify-migration-0010.mjs`；文档 21 个文件净减约 500 行 |
| 2026-12-23 | v1.3 人工验收 | 所有者实机验收「可以验收」；Vitest 307/11、覆盖行 86.94%、E2E 49/49；未打包 |
| 2026-12-23 | v1.3 口径二次改定（当前口径） | 放弃 Markdown→纯文本转换，字段原样保留 + 只读预览（宽字段分屏 / 窄字段弹窗）；删除转换链路与 `markdownPaste` 设置 |
| 2026-12-23 | v1.3 Stage 4 首轮（已被上条取代） | 转换路线落地，曾达 Vitest 337/11、E2E 50/50 |
| 2026-12-23 | 按钮样式统一 + 0010 迁移快照 | 六变体体系写进 DESIGN；补 `0010_snapshot.json`；修 3 条既有 E2E 失败；提交 `77e08f9` |
| 2026-12-23 | v1.2.1 章节共创改造 | 整章直出为默认、提示词单源、粘贴外部正文、记忆 Top-N、服务商随用随切、迁移 0010 |
| 2026-12-23 | 启动期 `SQLITE_CANTOPEN` 修复 | `temp_store = MEMORY` + `logs/startup-error.log`；所有者 `.dev-data` 已迁到 0010 |
| 2026-12-22 | v1.2 阶段反馈 | 工作台全屏、规划按名称选择、定稿自动关联、写作辅助收敛等，详见 [v1.2/design](../v1.2/design.md) 与 [test-report](../v1.2/test-report.md) |
---

### v1.2 关闭说明（2026-12-23）

所有者指示 v1.2「章节共创」**按验收通过关闭**，不再留在 Stage 4：以 v1.2.1 增量（整章直出、提示词预览复制、外部正文粘贴成候选、记忆 Top-N、服务商随用随切、用量可见、迁移 0010）与 v1.3 轮修复后的实际交付为准。

**随关闭记录的已知限制（不阻塞 v1.4）：** 真实模型 CC-EVAL 只看过一轮、review 引句校验失败未重跑；部分错误态与键盘边界未补；`package.json` 未随 v1.2/v1.3 升号（仍 1.2.1）。细节见 [v1.2 test-report](../v1.2/test-report.md) 与 [cc-eval](../v1.2/cc-eval.md)。

---

## 二、工程基座（长期有效）

- Electron 45 + React + TypeScript 5.9.3（strict）；主进程独占 SQLite（better-sqlite3 13.2.0 Node-API 预编译，无需 rebuild），WAL + `foreign_keys=ON` + `synchronous=FULL`。
- pnpm（`nodeLinker: hoisted`，仅 esbuild / electron-winstaller 允许构建脚本）；Vitest 直接在 Node 24 跑。
- 单实例锁与 profile 初始化前必须先设 userData；E2E 用工作区内独立 profile，且必须由非沙箱父进程启动。
- 各版本能力见其 `prd.md`、实现见 `tech.md`、验证数字与限制见 `test-report.md`；本文件不重复这些内容。
## 三、进行中

| 任务 | 负责人 | 预计完成 | 当前状态 |
|---|---|---|---|
| v2.0「AI 对话式操作」Stage 1 PRD | 执行者起草 / 所有者评审 | ✅ 2026-12-26 起草并**通过** | [v2.0/prd.md](../v2.0/prd.md)：P-1…P-8 定案 + US-01…US-10 + FR-01…FR-12；右侧常驻侧栏、严格 JSON 计划 + 工具白名单 L0/L1/L2、候选稿落稿、快照回滚、问询卡、AI 字数口径、迁移 0014；未动代码 |
| v2.0「AI 对话式操作」Stage 2 design | 执行者起草 / 所有者评审 | ✅ 2026-12-26 起草并**通过**（D-1…D-9 落定） | [v2.0/design.md](../v2.0/design.md)：右侧第三列 `AssistantPane`（可拖 360–480、可收成竖标签、≤1100px 覆盖抽屉、专注模式不渲染）；计划卡三态同体、问询卡逐张、参数白名单可改、L2 模态、候选稿卡与采用冲突、诊断卡、历史只读；按钮六变体、新增类与令牌、状态矩阵、验收映射 |
| v2.0「AI 对话式操作」Stage 3 tech | 执行者起草 / 所有者评审 | ✅ 2026-12-26 起草并**通过** | [v2.0/tech.md](../v2.0/tech.md)：迁移 0014 四表 + `ai_chars` + `agent_run_id`；计划协议严格校验、15 工具注册表、一步一事务执行器、逐条补偿回滚（申报与 design 的偏差）；`streamAiChat` 支持 messages；`agent:invoke` 18 op + 6 类事件；字数口径 `(net−ai)/有效时长`；七步实施顺序与测试计划；T-1…T-8 定案；实现期补 §5.3 `$step:N` 指代解析 |
| v2.0「AI 对话式操作」Stage 4 实现 | 执行者实现 / 所有者验收 | 🔄 进行中：第 1–6 步完成；第 7 步渲染层已完成第一半（侧栏 + 消息流 + 计划卡 + 问询卡已接线，候选稿/诊断卡与 AI 字数标注未做） | ①迁移 0014 + 数据层（四表 + `ai_chars` 双 CHECK + `agent_run_id`），修掉 drizzle 重建 `writing_sessions` 时引用旧表不存在列的真实缺陷；集成 3/3。②`core/agent-protocol.ts` + `core/agent-tools.ts`（15 工具、`$step:N` 多段路径引用、双层校验），单测 18/18。③planner（`agent/{context,prompt,planner}.ts`、`streamAiChat` 支持 `messages`），单测 13/13。④executor（一步一事务、作用域锁死、`chapter.overwrite` 哈希校验），集成 12/12。⑤逐条补偿回滚（软删章节可恢复），单测 8/8 + 集成 4/4。⑥runtime（会话 CRUD、`sendMessage` 四分支、`confirmRun`、`confirmStep`、`cancelRun`、`rollbackRun`、`recoverInterrupted`；新增 `answerRun` / `revalidateRun` / `retryStep` / `skipStep` / `resumeRun` / `stopRun`）+ `agent:invoke` 20 op 与 `agent:event` 接线（`shared/agentSchemas.ts`、`services/agent/ipc.ts`、preload `agent.*`、`ensureAgentRuntime`）；集成 13/13、schema 单测 4/4。实现期修掉两处真实缺陷：步骤行重复插入触发 `agent_steps(run_id,seq)` 唯一约束导致整任务必失败；`$step:N` 只支持一级字段把「先查树再建章」的合法计划判死。⑦渲染层第一批：`agentStore`（zustand）、`AssistantPane`（44px 头 + 作用域条 + 可拖 360–480px + 收起 28px 竖标签 + ≤1100px 覆盖抽屉 + 宽度/收起态记 `localStorage`）、`AssistantThread`（自动滚底、用户上滚停跟随 + 「回到最新」、按消息挂计划卡）、`AssistantMessage`（3px 竖线 + 角色小字，助手走 `MarkdownPreview`）、`PlanCard`（三态同体、风险徽标、步骤展开参数表、L2 行标「会再确认」、页脚成本与全部回滚）、`AskCard`（一次一张、选项 + 「我来填…」）、`WorkspacePage` 顶栏 `PanelRight` 开关与第三列；L2 模态按「`running` + `destructive` + `pending`」判定并经 `runs.confirmStep` 回答。typecheck / 改动文件 eslint / build 全绿。剩余：候选稿卡、诊断卡、AI 字数口径与「含 AI 辅助 N 字」、`tests/e2e/v20.spec.ts` |
| v1.4「结构整理」Stage 1 PRD | 执行者起草 | ✅ 2026-12-23 起草 / 2026-12-24 确认 | [v1.4/prd.md](../v1.4/prd.md)：导入拆章（仅标题/分隔符两类）与预览校正、章节跨卷移动、批量选择与批量移动、按章分文件导出（含 EPUB）；未动代码 |
| v1.4「结构整理」Stage 2 design | 执行者起草 / 所有者评审 | ✅ 2026-12-24 起草并确认 | [v1.4/design.md](../v1.4/design.md)：三段导入向导、预览表与校正微交互、目录选择态与批量移动、共用 `ChapterMoveDialog`、导出「每章一个文件」；含按钮落位、逐字文案、状态矩阵；D-1 已定：导出结果态「完成」改 secondary |
| v1.4「结构整理」Stage 3 tech | 执行者起草 / 所有者裁定 | ✅ 2026-12-24 通过（T-1/T-2/T-3 已裁定） | [v1.4/tech.md](../v1.4/tech.md)：零迁移；`core/import-split.ts` 拆章纯函数 + 主进程内存批次；`moveChapters` 单事务改两卷 `sortOrder`；分文件导出预检 + 逐章落盘 + `export:progress`；`core/export-file-names.ts` 命名规则 |
| v1.4「结构整理」Stage 4 实现 + 人工验收 | 执行者实现 / 所有者验收 | ✅ 2026-12-24 实现完成、自动门禁通过，同日人工验收通过（未打包） | 七步全部落地；Vitest 341/11、覆盖 86.11%、E2E 55/55；验收前按反馈修了导出间距、分文件目录流程同构、不可写目录前置报错与吸附页脚、工具栏「作品大纲」入口；偏差与限制见 [v1.4/test-report.md](../v1.4/test-report.md) |
| v0.2 内部试用发放与反馈收集 | 项目所有者 | 由所有者决定 | [release-note.md](../archive/v0.2/release-note.md) 与 [release-plan.md](../archive/v0.2/release-plan.md) 已就绪；不自动对外发布 |
| v0.3 内部试用发放与反馈收集 | 项目所有者 | 由所有者决定 | 可按 [release-plan.md](../archive/v0.3/release-plan.md) 内部发放；未对外发布；有反馈时按实际影响决定补丁或后续版本 |
| v0.4 内部试用发放与反馈收集 | 项目所有者 | 由所有者决定 | 已验收关闭；按 [release-plan.md](../archive/v0.4/release-plan.md) 内部发放，不自动对外发布；有反馈按补丁或后续版本另行评估 |
| 真实自动更新/启动基线与审计（后续可选） | 项目所有者提供条件 | 未排期 | v1.0 已验收关闭，不再阻塞；真实 HTTPS feed、Windows 签名、1.0.1 更新安装、启动/RSS 实测与 Narrator/缩放人工审计留待后续评估；当前包更新默认禁用，不擅自扩期 |

---

## 四、后续工作安排

| 优先级 | 事项 | 目标版本 | 备注 |
|---|---|---|---|
| P1 | 按需内部发放 v0.4 / 0.4.0 并收集反馈 | v0.4 | 已验收关闭；按 [release-plan](../archive/v0.4/release-plan.md) 执行，未对外发布 |
| P2 | 视需要发放 v0.3 内部试用并收集反馈 | v0.3 | 按 [v0.3 release-plan](../archive/v0.3/release-plan.md) 执行；仅在内部渠道分发，不自动对外发布 |

---

## 五、风险与阻塞

| 风险/阻塞 | 影响 | 应对 | 状态 |
|---|---|---|---|
| v0.2 范围大（快照、回收站、备份、多格式导出、导入、作品包、完整性） | 单版本超出估算、延期或质量下降 | 8 个用户故事的边界已写明；技术评审若估计超过 10 人日，先提交拆分方案由所有者决定，不静默扩期 | 跟踪中 |
| 自动备份/快照/恢复处理不当导致二次损坏 | 稿件丢失或覆盖 | 同一事务/先备份再恢复/文件校验/故障注入测试；完整性检查失败时阻止启动并保留数据 | 自动化与人工验收通过；持续关注使用反馈 |
| DOCX/EPUB/Markdown 导出质量 | 导出质量、许可证、包体与成本不确定 | 选定 docx@9.18.0、fflate@0.8.4（Markdown/差异不引库）；XML/EPUB 拆包已验证 | 已解决；自动化与人工验收通过 |
| 回收站、快照与「今日新增」的交互增加口径复杂度 | 字数和统计不一致 | PRD §2.1 已定义删除/恢复/永久删除/快照恢复/导入的增减；集成与 E2E 覆盖主要口径 | 自动化与人工验收通过 |
| 范围蔓延导致单次生成成本上升 | 版本无法收敛、返工增加 | 每版先确认 PRD 与「不包含项」，按版本门控与止损规则执行 | 跟踪中 |
| 中文全文检索召回/性能不达标 | v0.3 无法验收 | 已按 FTS5 trigram + 精确回退实现；135 项 Vitest 与 21 项 E2E 通过；合成 1M 字/500 章/50k 单章查询 19–24ms、重建 688ms | 自动化与人工验收通过；持续关注真实书稿试用反馈 |
| v0.3 新增字段/关联在回收站、快照、备份、作品包升级中的一致性 | 丢数据或旧备份不能恢复 | 集成用例覆盖 v0.2 夹具升级与默认值、迁移前备份、快照/回收站生命周期、作品包 v1/v2、v0.3 备份含新字段；既有 114 项测试与 18 条 E2E 继续通过 | 自动化与人工验收通过 |
| v0.4 设定范围膨胀（关系图谱、自定义字段、AI 自动抽取等） | 单版成本超出 5–7 人日或无法收敛 | PRD/design/tech 固定五种实体、双人关系、单条时间线，未引入图谱/自动抽取/新依赖；最终实现与验收完成 | 已验收；不扩范围 |
| v0.4 设定/关系/时间线删除与章节回收关联不一致 | 悬空关联、误删设定或数据不一致 | 集成测试与 E2E 覆盖事务/回滚、关系去重、章节软删隐藏/恢复/硬删清关联与作品级联；人工验收通过 | 自动化与人工验收通过 |
| v0.4 设定库性能或表单过大 | 实体/关系/时间线在实际书稿中卡顿或越写越大 | 构建机基准 500 实体/500 关系/500 事件/2,000 关联/500 章：列表/筛选/速查/保存/重排均 <82ms；发布说明保留合成基线限制 | 自动化与人工验收通过 |
| v0.5 范围大（素材库、起名器、模板、发布前检查、统计、每日目标历史） | 单版成本超出 5–7 人日或无法收敛 | PRD 固定六项范围与不包含项；四张新表/0005 迁移、核心算法、服务、IPC、渲染层已实现并通过自动化/性能/E2E；已完成关闭 |
| 中文错别字/敏感词误报或不完整 | 影响信任、拖延或错误承诺审核通过 | PRD 不纳入错别字检查；敏感词仅本地字面匹配、内置基础库非权威、结果只读不自动修复；tech 方案明确 Aho+线性标点规则与自制内置词表；已实现并通过测试 |
| 统计口径/目标历史与既有字数记录不一致 | 历史被改、目标回写或 UI 数值对不上 | tech 定义 `Date.UTC` 日历运算、纯统计函数、`daily_goal_history` 与幂等 seed；集成测试锁定口径；已实现并通过测试 |
| 同步等候选范围不可控 | 成本与复杂度超预期 | 已按所有者要求移出 v0.7 排期放候选池，不承诺版本，不阻塞 v1.0；v0.6 仅手动 AI，不做批量与自动生成 | 已移出排期 |
| Windows 签名与更新托管成本 | v1.0 发布时间延后 | 在 v1.0 前完成 TBD 决策，接受无签名或延后发布 | 未开始 |
| 旧 Vue 3 原型与新实现混用 | 维护成本与架构混乱 | 已随提交 `ce18b3e 完全重构` 清理；新实现从空仓库开始，不恢复旧代码 | 已解除 |
| Node/pnpm 不在系统 PATH | 直接执行 `pnpm` 命令会失败 | 用户已确认 Node v24.22.3 与 pnpm 11.28.5；当前会话运行时可用，实现时使用完整路径调用 | 已确认 |

---
## 六、已关闭版本（一句话 + 证据链接）

| 版本 | 关闭 | 关键结论 | 证据 |
|---|---|---|---|
| v0.1 | 2026-12-19 | Vitest 72/72、E2E 10/10、行覆盖 98.12% | [test-report](../archive/v0.1/test-report.md) |
| v0.2 | 2026-12-19 | Vitest 114/114、E2E 18/18、行覆盖 94.56% | [test-report](../archive/v0.2/test-report.md) |
| v0.3 | 2026-12-19 | 135+1 skip、E2E 21/21、94.69%、1M 字查询 19–24ms | [test-report](../archive/v0.3/test-report.md) |
| v0.4 | 2026-12-19 | 141+2 skip、E2E 22/22、92.95% | [test-report](../archive/v0.4/test-report.md) |
| v0.5 | 2026-12-19 | 183+6 skip、E2E 28/28、91.25% | [test-report](../archive/v0.5/test-report.md) |
| v0.6 | 2026-12-20 | 202+8 skip、E2E 33/33、87.29% | [test-report](../archive/v0.6/test-report.md) |
| v1.0 | 2026-12-20 | 223+9 skip、E2E 37/37、85.25%、perf 232/232 | [test-report](../v1.0/test-report.md) |
| v1.1 | 2026-12-21 | 258+10 skip、E2E 43/43、perf 268/268、SB-EVAL 确定性 40 例零误报 | [test-report](../v1.1/test-report.md) · [sb-eval](../v1.1/sb-eval.md) |

均已人工验收、内部试用就绪；未对外公开发布，应用内更新默认禁用；安装包与 SHA-256 见各自 `release-plan.md`。
