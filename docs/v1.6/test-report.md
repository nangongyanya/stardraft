# v1.6「个性书房与写作节律」测试报告

> 星尘手稿（Stardraft）· 版本 1.6.0（`package.json` 已升）· 测试日期 2026-12-24
> 结论：**自动化门禁全绿 + 人工验收通过（2026-12-24，所有者实机）**；代码 `8e49a5f` 已双推，同日打包为 1.6.0（安装包与 SHA-256、运行时冒烟说明见 [release-plan](./release-plan.md)）。
> 2026-12-24 验收反馈后补三轮修正：①引导每一步自动导航 + 设置页垂直节奏；②六条收尾意见（默认保留示例、回退回到正文、镂空框选设置按钮、镂空首帧、完成后不接高级指南、回首页不误弹表单）；③大纲页页签与设定页统一 + 「数据与关于」页重做。三轮后门禁全部复跑，数字与下表一致；修正内容见 §四 第 7–11 条。

---

## 一、门禁结果

| 项 | 命令 | 结果 |
|---|---|---|
| 类型检查 | `pnpm typecheck` | ✅ 通过（Node / Web 两侧 tsc 无错） |
| Lint | `pnpm lint` | ✅ 通过（无 error / warning） |
| 构建 | `pnpm build` | ✅ 通过（main / preload / renderer 三端产物） |
| 单元 + 组件 + 集成 | `pnpm test` | ✅ **456 passed / 11 skipped**（57 文件通过 / 7 跳过，共 64） |
| 覆盖率 | `pnpm test:coverage` | ✅ 行 **86.38%**、语句 80.81%、函数 87.69%、分支 66.51%（门槛：行 ≥ 80%） |
| E2E | `pnpm build` 后 `pnpm exec playwright test` | ✅ **69 / 69 通过**（2.8 分钟，单 worker） |

对照基线：v1.5 为 392 passed / 11 skipped、行覆盖 86.64%、E2E 60/60。本版新增单测 46 例、集成 18 例、E2E 9 例。

**E2E 运行前提（未满足必挂）**：必须从非沙箱父进程启动（WMI 拉起 `cmd` 批处理），否则 Electron 主进程起 SQLite 日志失败；先 `pnpm build`，Playwright 启动的是 `out/main/index.js`。

---

## 二、交付范围（按 tech §十四 七步）

1. **迁移 0011** `writing_sessions`（`drizzle/0011_luxuriant_mercury.sql` + `meta/0011_snapshot.json`）：4 条 CHECK、3 个索引，`work_id` cascade / `chapter_id` set null；不建聚合表。
2. **核心纯函数**（`src/core/`）：`rhythm-session`（会话与速率）、`writing-time`（段汇总与月历）、`appearance`（主题校验与令牌派生，`BORDER_CONTRAST_MIN = 1.2`）、`pomodoro`、`reminder`、`font-list`（`ttf/otf/ttc`）、`tour-steps`（基础六步 + 高级三步）。
3. **主进程**：`services/rhythm.ts`（计时唯一真相：1s tick / 10s 落盘 / `powerMonitor` 暂停 / 跨日切段）、`services/appearance.ts`（主题与字体）、`services/writingTimeStats.ts`（统计、导出、清空）；`chapters.saveDraft` 增加第 4 参 `hooks.recordSessionChars`，同事务记净增；`ipc/handlers.ts` 15 个新 case、`register.ts` 白名单同步；`index.ts` 注册 `stardraft-font://` 协议，`session.setPermissionRequestHandler` 只放行 `local-fonts`。
4. **共享契约与 preload**：`shared/{types,schemas,ipc,api}.ts`、`preload/index.ts` 全量类型化通道。
5. **渲染层**：设置对话框重写为六页签（外观 / 写作节律 / 每日目标 / 数据安全 / 数据与关于 / 帮助与更新）、`FontPicker` + `ImportedFontList` + `ThemeEditor` + `AppearanceSettings` + `RhythmSettings`、正文上方 `WritingHud`、创作中心统计段两口径切换（`WritingTimePanel`）、`TourOverlay` 引导引擎、`lib/tour-fill.ts` 示例预填、`lib/use-rhythm-heartbeat.ts` 输入心跳；删除旧 `OnboardingDialog.tsx`；`app.css` 新增约 670 行 v1.6 样式。
6. **测试**：`tests/unit/v16-*.test.ts` 46 例、`tests/integration/v16-rhythm-runtime.test.ts` 8 例、`tests/integration/v16-appearance-stats.test.ts` 10 例、`tests/e2e/v16.spec.ts` 9 例。
7. **文档**：本报告、`docs/DATABASE.md` §十三、`docs/specs/DESIGN.md` §九、`docs/RUNBOOKS.md` §四（0011 校验）、tech §3.3 对比度阈值回改。

---

## 三、E2E 覆盖（`tests/e2e/v16.spec.ts`，9 例）

| # | 用例 | 覆盖 |
|---|---|---|
| 1 | 外观：新建主题立即生效，删除后回落内置纸感 | 主题 CRUD、内联 CSS 变量写入与清除 |
| 2 | 字体：可搜索本机字体、可手输、可回系统默认 | `#setting-font-family` 组合框、`font-option`、`使用「xxx」`、`--editor-font-family` |
| 3 | 写作节律：提醒开关与星期、悬浮条开关落库 | 开关依赖关系、`aria-pressed`、重开对话框值保持 |
| 4 | 写作悬浮条：计时与净增随输入走，关闭后不再出现 | `本次/速率/净增`、<60s 显示「—」、收起开关回写 |
| 5 | 番茄钟：开始 / 暂停 / 继续 / 结束闭环 | 专注态 `\d{2}:\d{2}`、结束回「未开始」 |
| 6 | 创作中心：字数与写作时长两套口径切换 | `统计口径` tablist、时长页三指标、不混算 |
| 7 | 首启引导：六步走完、每步自动到位、末步完成回首页 | `tour-bubble` / `tour-progress`、**第 2 步自动弹出新建作品**、**第 3/4/5 步自动到正文 / 大纲 / 设定**（不预先点页签）、**回退 5→4→3 也把界面带回正文**、第 6 步镂空与「设置」按钮 4px 对齐、`帮我填好`、末步只有「完成」且完成回首页 |
| 8 | 引导可重看：从第一步开始、跳过就关掉 | `startTour` 重看语义、跳过即关（本版无高级指南入口） |
| 9 | 引导续走：没走完时首屏给确认条 | `shouldPromptResume` 触发 `继续 / 从头开始 / 不再提示`、继续回到第 3 步、放弃后不再弹 |

同时改写了依赖旧「欢迎来到星尘手稿」对话框的两处既有 E2E：`tests/e2e/fixtures.ts` 的首启处理（等 `h1=我的作品` 或 `.tour-bubble`），以及 `tests/e2e/app.spec.ts:807`「未正常退出恢复横幅」用例。

---

## 四、实现期暴露并修掉的真实缺陷

E2E 与集成测试在本轮抓出六个实现缺陷，均属「不跑就看不出来」的问题（第 7–9 条是人工验收反馈后追加的两轮修正）：

1. **正文输入不发心跳**：只有 `WritingHud` 在切换作品/章节时发心跳，打字过程中不发 → 有效时长不增长、速率永远「—」。新增 `useRhythmHeartbeat`（1s 节流）并由 `ChapterEditor` 的 `onUpdate` 调用；`WritingHud` 的 effect 去掉 `hud.enabled` 早退（关掉悬浮条仍计时），`beginSession` 成功后补一次心跳。
2. **引导第 4/5 步锁死自己**：锚点在别的面板、`rect === null` 时仍渲染全屏遮罩，挡住所有点击。改为锚点不可见时不渲染遮罩，只留居中气泡。
3. **示例大纲填了不显示**：`OutlineView` 的草稿只在挂载时初始化。加外部同步 effect（本地无未保存改动时才覆盖）。
4. **示例人物建了列表不刷新**：`SettingLibraryView` 只在 `workId` 变化时加载。加 `reload()`（`reloadKey` effect，不重置表单）。
5. **引导收尾只渲染一个按钮且删除静默失败**：`handleTourAction` 删示例前未刷新作品列表，找不到就静默返回。修法是先 `refreshWorks()`、找不到给出文案，收尾区按 `TOUR_CLOSING_ACTIONS` 渲染三个按钮。（**该三按钮方案在后续验收反馈中被整体删除**，见第 10 条；现在末步只有「完成」。）
6. **引导进度并发与「重看」被自动弹回**：①重看入口把 `completed` 写回 `false`，关掉浮层后首启逻辑立刻当成没走过又弹一次；②基础引导收尾与高级指南开场在同一帧写两次进度，主进程基于旧快照回写。修法：重看写 `completed: true, stepIndex: 0`；推进不清 `completed`；结束改由独立回调 `onFinish` 关闭（不再用 `completed` 当关闭信号）；进度落库串行化。
7. **引导每一步不把人带到对应界面**（验收反馈）：此前只有点「帮我填好」才有副作用，第 2 步不会开表单、第 3 步不进作品、第 4/5 步不切面板。给 `TourStep` 增 `enter`（`library` / `create-work` / `view-write` / `view-outline` / `view-settings`），`App` 在步号变化时执行一次导航：第 2 步递增 `createSignal` 打开新建作品，第 3 步按标题优先「引导示例」否则第一部打开并切到正文视图，第 4/5 步经 `tourNav` 让 `WorkspacePage` 走 `attemptViewChange` 并把大纲切到「作品大纲」。推进到下一步时用 `closeFormSignal` 收起仍开着的新建表单。E2E 第 7 例已去掉「先点页签」的铺垫，改为直接断言表单/大纲/设定自动出现。
8. **气泡被自己弹出的模态框吞掉**：第 2 步自动开表单后，气泡按钮点不到（Radix 模态层压住），随后即使抬高 `z-index`，Radix 又给对话框以外的节点打 `aria-hidden`，读屏和 `getByRole` 都拿不到气泡按钮。最终做法：气泡 portal 到 `document.body`（`z-index: 100`，高于对话框）；检测到 `.dialog-content[data-state="open"]` 时改为挂进对话框内部并挪到标题栏下方（`.tour-dock` / `.tour-bubble-docked`），既在无障碍树与 focus trap 内，也不遮字段。探针实测确认气泡链路上无 `aria-hidden`。
9. **设置-外观页垂直节奏挤在一起**（验收反馈）：「正文字体 / 界面字体」两个下拉贴死、「恢复默认排版」与「已导入字体」挤在一起、导入说明与按钮之间 0 间距而按钮与空态提示 14px。根因是 `.form-field` 无外边距、`.settings-section` 只有 `margin-bottom: 24px` 无上间距、`.settings-note` 的 `margin: 14px 0 0` 对「上一行」有效对「下一行」无效。改为 `.settings-section` 统一 `flex` + `gap: 12px` + 节间 32px，标题/导语/说明/错误行的旧外边距在面板内归零，只给 `.range-grid`/`.typography-preview`/`.daily-status-card`/相邻 `.form-field` 留 4–8px 区分成组；规则已登记进 `docs/specs/DESIGN.md` §四「表单节奏」。
10. **六条收尾意见**（验收反馈，第二轮）：
    - **示例默认保留**：收尾三按钮（保留 / 删除 / 高级指南）整体删除，`TourAction` 收敛为唯一值 `'fill'`，`TOUR_CLOSING_ACTIONS` 与 `.tour-closing` 样式移除（design §8.5、tech §3.6 已同步）。
    - **4/6 点「上一步」停在设定面板**：回退只改 `stepIndex`，而 base-3 的 `enter` 原是 `open-work`（只保证在作品内，不保证视图）。改为 `view-write`，`App` 对该值执行 `openWork` + `setTourNav({ view: 'write' })`，`WorkspacePage` 的 `tourNav` 扩成三值并直接 `attemptViewChange('write')`。
    - **6/6 镂空框错「Aa 排版」**：`data-tour="settings-entry"` 原挂在 `.typography-button`（Aa 排版）上，挪到顶栏 `aria-label="打开设置"` 的图标按钮；E2E 增加「镂空 rect 与锚点 rect 4px 内对齐」的轮询断言，防再错框。
    - **刚进 3/6–5/6 镂空晚一拍**：`measure` effect 依赖改为 `[measure, index]`，切步后立即测一次，再以 100ms 间隔密集重测 1.6s（之后回落到 400ms 常驻 + resize/scroll 监听）。曾试过在 index effect 里先 `setRect(null)`，因执行顺序会清掉刚测到的正确 rect（多 100ms 居中闪烁）而撤回。
    - **点「完成」后还展示高级指南**：本版不再有入口，`App.onFinish` 只做「关浮层 + 清信号 + 回书库」（design §9.1 已注明数据层保留、无 UI 入口）。
    - **走完 / 跳过回首页误弹新建作品表单**：`createSignal` 单调递增，`LibraryPage` 重新挂载时 effect 见 `> 0` 又开一次表单。`onFinish` 里统一把 `createSignal` / `tourFormClose` / `tourNav` / `tourFill` 清零解决。
11. **大纲页页签与「数据与关于」页观感**（验收反馈，第三轮）：
    - 大纲面板的「章节大纲 / 作品大纲」原来是 `span + small` 的大卡片切换器，副标题（章节名、字数、未保存）让它比设定页的纯文字页签更高更宽，且与页头之间是「父 gap 12 + 头 14 = 26px」，看起来空。改为复用设定页的 `.setting-library-tabs` / `.setting-library-tab`（纯文字、下边线页签，顺序改「作品大纲 / 章节大纲」），副标题信息本来就在面板页脚与「当前章节」选择器里，删掉不丢信息；`.outline-view-header` 的 `margin-bottom` 归零交给父级 `gap: 12px`；卡片内与页头重复的 `h2` 与提示行一并收掉，`.outline-panel-header` 只留右上操作区（`justify-content: flex-end`），`.outline-panel-hint`、`.outline-switcher`、`.outline-switch-button` 三处样式随之删除。
    - 「数据与关于」页：数据目录原来是「路径框 + 右侧两按钮」的一行，按钮挤在框外右侧显得偏；改为路径框通栏、按钮行在下方左对齐（与框左边界一致）。「关于」原只有「星尘手稿 / 1.6.0」两行，改为 `.about-card`：应用名 + `v1.6.0` 徽标、一句定位、三条事实（联网 / 版本 / 数据）。两条说明文字合并成一条，`tests/e2e/app.spec.ts:176` 的断言随之改为前缀匹配。

---

## 五、与 design 的偏差（如实记录，未声称已完成）

| design 条目 | 现状 |
|---|---|
| tech §3.3 边框对比度 ≥ 1.5 | 实现为 **1.2**（按内置纸感实测下调），tech 已同步回改 |
| design §8.5 收尾页三按钮 | 按验收反馈删除，改为只有「完成」；design 已同步改 |
| design §9.1 高级指南两条入口 | 本版不开放，`ADVANCED_TOUR_STEPS` 只留数据层；design 已同步改 |

design §8.6（中断续走确认条）与 §8.7（`aria-modal="true"` / `Esc` 跳过 / `Enter` 主按钮 / `aria-live` 步骤播报）已在本版补实现，对应 E2E 第 9 例与 `TourOverlay` 键盘处理。

---

## 六、已知限制

人工验收已于 **2026-12-24** 由所有者实机通过（含三轮验收反馈修正后的观感复核：引导逐步到位、设置页节奏、收尾页、大纲页签、「数据与关于」页）。以下限制随版本保留：

- 主题观感、导入字体渲染、HUD 浮层落点/拖动/收起与专注模式、通知到达属于人工验收范畴，自动化只覆盖到接口与结构；人工验收通过不等于这些边界情况全部穷尽。
- `queryLocalFonts` 依赖系统授权弹窗，E2E 只覆盖「手输字体名」与「列出条目」，未覆盖真实授权通过后的整链渲染。
- 字体导入的体积上限（单文件 30 MB / 总量 200 MB）与同名覆盖策略仅有集成测试，未在真实大字体文件上压测。
- 跨日切段（`day` 变化）只有纯函数单测，未做跨零点的 E2E。
- 提醒与番茄钟通知在 Windows 上的呈现依赖系统通知中心，未做截图级验证。

---

## 七、复现

```text
pnpm typecheck
pnpm lint
pnpm test
pnpm test:coverage
pnpm build
pnpm exec playwright test        # 必须由非沙箱父进程启动，先 build
```

本次实测：`pnpm test` 456/467（11 skipped）、行覆盖 86.38%、E2E 69/69。
