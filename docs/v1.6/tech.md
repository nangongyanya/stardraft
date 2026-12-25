# v1.6 技术方案 — 个性书房与写作节律（主题 · 字体 · 节律 · 统计 · 悬浮条 · 新手引导）

**版本：** v1.6 / 1.6.0
**日期：** 2026-12-24
**上游：** `docs/v1.6/prd.md`（已通过，P-1…P-10）、`docs/v1.6/design.md`（已通过，D-1…D-5）
**基线：** v1.5 已验收并打包；本方案不改任何已验收行为。**不新增依赖**（TECH_STACK 无需新增决策记录）。

---

## 一、方案总览与关键取舍

| 模块 | 落点 | 关键取舍 |
|---|---|---|
| 主题 | `settings` KV（`appearance.themes`、`appearance.activeThemeId`）；渲染层只改 CSS 变量 | **不建表**：主题是应用级设置，跟备份/恢复走既有 KV；内置「纸感」不落库 |
| 字体枚举 | 渲染层 `queryLocalFonts()` + 主进程**只放行 `local-fonts` 一个权限** | 用 Chromium 内建能力，不引第三方字体枚举库；权限处理器必须窄到「只这一个、只本窗口」 |
| 字体导入 | 主进程复制文件到 `userData/fonts/`，清单存 `settings`（`appearance.fonts`），渲染层用 **`stardraft-font://` 自定义协议** 引用 | 不解析字体内部 family name（显示名取文件名，可重命名）；不联网、不子集化；CSP 仅加 `font-src` |
| 计时真相 | **主进程** `src/main/services/rhythm.ts` 持有会话与番茄钟状态，1s 心跳推送快照 | 渲染层只显示、只上报「有输入」，避免切视图/最小化丢事件 |
| 写作时长落库 | 新表 `writing_sessions`（迁移 **0011**），**不建日聚合表**，查询时 `GROUP BY day` | 行数级别是「每年数千行」，实时聚合成本远低于维护两份可能对不上的数据 |
| 净增字数 | 复用 `chapters.saveDraft` 事务里已算好的 `delta`，在**同一事务**内累加到当前段 | 不新起一条「统计心跳」写路径，不按章末总字数相减（切章会假增） |
| 悬浮条 | 渲染层 `WritingHud`，数据来自 `rhythm:tick` 事件快照 | 不做系统级浮窗；**做应用内可拖动浮层**（`position: fixed` + localStorage 位置，不入库）；1s 一帧、`tabular-nums` |
| 统计页 | 改造既有 `WritingStatsPanel`，新增 `stats:getWritingTime` 等三个通道 | 既有 `stats:getWritingStats` 与 `daily_stats` 口径**一个字节都不改** |
| 新手引导 | 渲染层 `TourOverlay` 状态机 + `settings` 进度键；示例作品**复用既有 IPC** | 不新建「引导专用」服务；不代填 Key、不发 AI 请求 |
| 迁移 | 仅 0011（`writing_sessions`） | 主题/字体/节律/引导进度全部落在既有 KV 表 |

**三个新概念（后面反复用，先定义清楚）**

1. **HUD 会话（hudSession）**：一次「进入某作品写作界面」到「换作品 / 回书架 / 关应用」之间的连续写作。跨章不清零、跨空闲不清零（空闲只停表）。存活于主进程内存，不落库。
2. **写作段（segment）**：HUD 会话内部被「连续 60 秒无输入」切开的片段，也跨日切开（午夜一段封一段）。**这是落库单位**，一行 `writing_sessions`。
3. **净增（netChars）**：HUD 会话内所有保存的 `delta` 代数和（新增为正、删除为负），与 `daily_stats.words_delta` 同源同事务。

> 为什么必须分成两个分母：PRD §2.4 要求「今天写第二章、第三章都算」，即 HUD 会话跨章连续；而统计要回答「今天写了几段、最长一段多久」，就必须按空闲切段。两者口径不同且都在 PRD 里写明，不是重复记账。

---

## 二、数据与迁移

### 2.1 迁移 0011（唯一结构变更）

> 2026-12-25 增量（设定速查反向关联）**不新增表、不新增列、不新增迁移**：只复用既有的 `setting_entity_chapters(entity_id, chapter_id)` 与 `timeline_event_chapters(event_id, chapter_id, narrative_role)`，写入走「先删该 (id, chapter) 行、`linked` 为真再插」的幂等写法（tech §8.5）。

```sql
CREATE TABLE writing_sessions (
  id                TEXT PRIMARY KEY NOT NULL,
  hud_session_id    TEXT NOT NULL,
  work_id           TEXT NOT NULL REFERENCES works(id) ON DELETE CASCADE,
  chapter_id        TEXT REFERENCES chapters(id) ON DELETE SET NULL,
  day               TEXT NOT NULL,              -- 本地自然日 YYYY-MM-DD（@core/local-day）
  started_at        INTEGER NOT NULL,           -- 毫秒
  ended_at          INTEGER,                    -- 毫秒；空闲 60s 封段时写，未封段为 NULL
  effective_seconds INTEGER NOT NULL DEFAULT 0, -- 有效（有输入）秒数
  net_chars         INTEGER NOT NULL DEFAULT 0, -- 本段净增（可负）
  updated_at        INTEGER NOT NULL
);
CREATE INDEX idx_writing_sessions_day ON writing_sessions(day);
CREATE INDEX idx_writing_sessions_work_day ON writing_sessions(work_id, day);
CREATE INDEX idx_writing_sessions_hud ON writing_sessions(hud_session_id);
```

- 约束：`effective_seconds >= 0`、`day` 匹配 `^\d{4}-\d{2}-\d{2}$`（`CHECK`）。
- 不建 `writing_daily` 聚合表：聚合在查询里做（§5.4），避免「两处数字对不上」这种最难查的 bug。
- `chapter_id` 用 `SET NULL`：章节进回收站被彻底删除后，时长仍应算在作品上。
- `docs/DATABASE.md` 必须在同一改动里补本表（数据字典、索引、级联说明）。

### 2.2 `settings` KV 新增键（无迁移）

| key | 值 | 说明 |
|---|---|---|
| `appearance.themes` | `AppearanceTheme[]` | 用户主题数组（含 `tokens`、`typography`、`createdAt/updatedAt`） |
| `appearance.activeThemeId` | `string \| null` | 当前自定义主题；`null` = 用内置「纸感」+ 现有 `theme` 模式 |
| `appearance.fonts` | `ImportedFont[]` | `{id,name,fileName,bytes,importedAt}`；文件在 `userData/fonts/` |
| `writingRhythm` | `WritingRhythmSettings` | 提醒 + 番茄钟 + 悬浮条开关 |
| `tour.base` | `{completed:boolean, stepIndex:number}` | 基础引导进度（替代旧 `onboardingSeenV1`，见 §8.4） |
| `tour.advanced` | `{completed:boolean, stepIndex:number}` | 高级指南进度 |

- 既有 `theme`（`light/dark/system`）、`typography` 保持原样；`typography` 追加两个字段 `fontFamily`、`uiFontFamily`（Zod `.default('system')`，旧数据自动补默认，不用迁移）。

### 2.3 快照 / 备份 / 作品包

- `writing_sessions` 属于**应用级运行数据**，不进作品包（与 `daily_stats` 同等对待）。
- 备份：沿用整库备份（`backups.ts` 直接复制 db 文件），本表自然包含。
- 恢复：整库回滚，统计随之一致；恢复后若内存里还有活跃 hudSession，立刻 `endSession()` 并重建（避免把旧库的段续写）。

---

## 三、核心纯函数（`src/core/`）

所有口径只在这里实现一次，主进程与渲染层都调用同一份；全部无副作用、可单测。

### 3.1 `src/core/rhythm-session.ts`

```ts
interface HudSessionState {
  readonly workId: string
  readonly startedAt: number        // 会话起点（进入写作界面）
  readonly effectiveMs: number      // 有效写作毫秒
  readonly netChars: number         // 净增（可负）
  readonly lastInputAt: number | null
}
```

纯函数：

| 函数 | 语义 |
|---|---|
| `beginHudSession(workId, nowMs)` | 新会话，`effectiveMs=0`、`netChars=0` |
| `applyInput(state, nowMs)` | 记 `lastInputAt`；若与上次输入间隔 ≤ 60_000，把这段间隔计入 `effectiveMs`（单次最大 60_000）；返回新 state 与 `advancedMs` |
| `applyChars(state, delta)` | `netChars += delta` |
| `shouldSealSegment(state, nowMs)` | 距 `lastInputAt` > 60_000 且当前段未封 → true |
| `isReadyForRate(state)` | `effectiveMs >= 60_000` |
| `computeRate(state)` | `isReadyForRate` 为 false → `null`；否则 `Math.round(netChars / (effectiveMs / 60_000))`，**保留符号** |
| `splitAtMidnight(nowMs)` | 段跨日时返回切点，供主进程先封段再开新段 |

**边界（单测必覆盖）**

- 首次输入：不计入时间（没有前一次输入的间隔可算）；`effectiveMs` 从第二次起增长。
- 间隔 59.9s 计入、60.1s 不计入且触发封段（下一次输入开新段）。
- 删字：`netChars` 变小甚至为负；`computeRate` 返回负值（如 `-3`），不夹到 0。
- `< 60s` 一直是 `null`（界面显示「—」）。
- 同一会话跨章：`workId` 不变、`chapterId` 由主进程另记，`netChars` 继续累加。

### 3.2 `src/core/writing-time.ts`

- `sealSegment(state, chapterId, nowMs) → {day, startedAt, endedAt, effectiveSeconds, netChars}`：`day` 取段的 `startedAt` 所在本地日；跨日由主进程先切段。
- `summarize(rows)`：给定 `writing_sessions` 行，产出统计页所需结构（今日 / 本周 / 本月 / 平均每日 / 该日段数 / 最长一段 / 按作品排行），与 `daily_stats` 的现有口径**并列不混合**。
- `formatDuration(seconds)` / `formatRate(rate)`：`1 小时 12 分`、`不到 1 分`、`—`、`−3 字/分`（负号用 U+2212）。

### 3.3 `src/core/appearance.ts`

| 函数 | 说明 |
|---|---|
| `parseHexColor` / `isValidHex` | 只接受 `#RRGGBB`（大小写无关），其它一律非法 |
| `relativeLuminance` / `contrastRatio` | WCAG 2.1 公式，返回保留一位小数的比值 |
| `validateTheme(theme)` | 颜色合法 + 正文字/背景 ≥ 4.5 + 边框与背景 ≥ 1.2（起草时定 1.5，实现时按内置纸感实测下调，`BORDER_CONTRAST_MIN`）；返回 `{ok}` 或 `{code, message, measured}` |
| `deriveTokens(tokens)` | 由强调色派生 `accentHover`（亮度 −8%）、`accentSoft`（混白 88%）、由正文色派生 `textSecondary`/`muted`、由边框色派生 `borderStrong`（−10%） |
| `applyThemeVars(doc, tokens)` | 只写 6 个 CSS 变量 + 2 个派生，不触碰其它令牌 |

- 内置「纸感」是常量 `BUILTIN_PAPER_THEME`（`#F2EEE6 / #2A2723 / #33657A / #625B50 / #E1D9CB / 16px / 1.8`），**不可写库**。
- 主题导出包格式：`{format:'stardraft-theme', version:1, name, tokens, typography}`；导入时按 `version` 判分支，未知版本拒绝。

### 3.4 `src/core/pomodoro.ts`

状态：`idle | focusing | shortBreak | longBreak`，字段 `rounds`、`remainingMs`、`startedAt`。

| 函数 | 说明 |
|---|---|
| `start(state, config, nowMs)` / `pause` / `resume` / `skip(state, config)` / `stop` | 纯状态迁移 |
| `tick(state, nowMs)` | 返回新 state + `boundary: 'focus-end' \| 'break-end' \| null` |
| `nextPhase(state, config)` | 每 `longBreakEvery` 轮进长休，否则短休 |
| `label(state)` | `未开始` / `专注 24:13` / `休息 04:32` |

- **休眠/休眠唤醒按真实经过时间校正**：`tick` 用 `nowMs - startedAt` 计算，不做「补跑多轮」——一次唤醒最多结算一个边界，剩下的直接舍去并在日志记一条 `pomodoro drift`。

### 3.5 `src/core/reminder.ts`

- `nextOccurrence(config, fromMs)`：由「星期集合 + 时:分」求下一次触发时刻（本地时区，跨日/跨周正确）。
- `shouldFire(config, prevFiredMs, nowMs)`：同一自然日同一时刻只触发一次。
- 星期用 `1..7`（周一=1），与 `Date.getDay()`（周日=0）互转只在这一处做。

### 3.6 `src/core/tour-steps.ts`

- `TOUR_STEPS` / `ADVANCED_TOUR_STEPS` 常量：`{id, anchor, title, body, primary, secondary?, action?}`，**文案与 design §8.3 / §9.2 逐字一致**。实现时 `action` 收敛为唯一值 `'fill'`（「帮我填好」）；原设计的收尾三按钮常量 `TOUR_CLOSING_ACTIONS` 在验收反馈后已删除，末步只有 `primary = '完成'`（design §8.5）。`ADVANCED_TOUR_STEPS` 保留在数据层，本版无 UI 入口（design §9.1）。
- `TourStep.enter: 'library' | 'create-work' | 'open-work' | 'view-write' | 'view-outline' | 'view-settings' | null`：进入某一步时渲染层要把界面带到哪（design §8.2），纯函数只描述意图，不碰 DOM。
- `nextStep(steps, index)` / `prevStep` / `progressLabel(index, steps)`（`2 / 6`）。
- `resolveAnchor(anchor)` 在渲染层实现（`data-tour` 查询），纯函数只负责步骤推进与「找不到锚点 → `anchored:false`」降级标记。

---

## 四、主进程：节律运行时 `src/main/services/rhythm.ts`

### 4.1 职责与状态

```ts
interface RhythmRuntime {
  hud: HudSessionState | null        // 当前会话（内存）
  segment: { id, hudSessionId, chapterId, startedAt, day } | null
  pomodoro: PomodoroState
  lastReminderFireMs: number | null
  lastWorkId: string | null          // 供通知点击回到上次作品
}
```

- 单例，构造时注入 `getDb()`、`getWindow()`、`now`（测试可注入时钟）。
- **唯一计时真相**：渲染层不自己算时长与速率，只发心跳与订阅快照。
- 落盘节流：`effective_seconds` 每 **10s** 或封段时写一次；`net_chars` 随保存事务即时写（§4.4）。崩溃最多丢 10 秒。

### 4.2 时间推进

- 1s 定时器（`setInterval`，`unref()` 以免阻止退出）：
  1. `pomodoro.tick()`；边界命中 → `Notification` + 置 `pendingBoundary`。
  2. 若 `hud !== null` 且 `shouldSealSegment(hud, now)` → `sealSegment()` 并落库。
  3. 若有订阅者且（`hud !== null` 或番茄钟非 idle）→ `webContents.send('rhythm:tick', snapshot)`。
- **不计时**：`powerMonitor` 的 `lock-screen` / `suspend` 期间暂停推进（记录 `pausedAt`，恢复时把这段从间隔里扣掉）；窗口最小化时只要仍有输入事件（不可能有）自然停止累计；切到别的应用时渲染层不再发心跳，间隔 > 60s 自动停表。
- **跨日**：定时器命中本地日切换 → 先 `sealSegment()` 封当日段，下一次输入开新段（`day` 为新日）；hudSession 不变。

### 4.3 HUD 会话生命周期

| 触发（渲染层） | 主进程行为 |
|---|---|
| 进入作品写作界面 → `writing:beginSession {workId}` | 若已有同 `workId` 会话则复用（切视图回来）；否则新会话，返回快照 |
| 有正文输入（≤1 次/秒，节流） → `writing:heartbeat {chapterId}` | `applyInput`；若无活动段则开段；返回快照 |
| 离开写作界面 / 回书架 → `writing:endSession {}` | 封段、落库、清空会话与段 |
| 切作品 | 隐式：`beginSession` 传入不同 `workId` → 先 `endSession()` 再新建 |
| 应用退出 | `close-coordinator` 收尾前调用 `endSession()`（失败只记日志，不阻断关闭） |

- 渲染层节流：`requestAnimationFrame` 合批，最多 1 次/秒；只在真的发生 doc 变化时发送，滚动/选中不算。
- 「输入」的判定沿用既有编辑器的 doc 变化回调，不监听 `keydown`（IME 组字不会误计）。

### 4.4 净增字数写入（与 `daily_stats` 同事务）

`src/main/services/chapters.ts` 的 `saveDraft` 事务内，`delta !== 0` 分支追加：

```ts
recordSessionChars(tx, rhythm.currentWorkId, request.chapterId, delta, nowMs)
```

- 实现：若当前有活动段且 `段.workId === 会话.workId` → `UPDATE writing_sessions SET net_chars = net_chars + ?`；否则**什么都不做**（没有活动会话时不计，例如 AI 应用写回、批量替换）。
- 内存 `hud.netChars += delta` 在事务提交后由主进程同步，失败不回滚内存（下一次心跳以 DB 为准的校正见 §11 风险 R-3）。

### 4.5 通知

- `new Notification({ title: '星尘手稿', body, silent: !config.sound }).show()`；不抢焦点。
- 点击：`mainWindow.show()/focus()`，并 `send('app:openLastChapter')` 让渲染层回到上次章节（`lastWorkId` + 上次章节 id 由 `workspaceMarkChapterOpened` 已在库，主进程只传 workId）。
- 权限：Windows 上 Electron 通知走系统 API，不需要浏览器权限；「系统已关闭通知」通过 `Notification.isSupported()` 与发送失败回调判断，失败一次即在设置页显示提示。
- 专注中跳过每日提醒（PRD FR-03）。

---

## 五、字体：枚举与导入

### 5.1 本机枚举（`local-fonts` 权限，唯一放行项）

`src/main/index.ts` 的权限处理器改为**只放行一个**：

```ts
const ALLOWED_PERMISSION = 'local-fonts'
const isTrustedSender = (wc: WebContents) =>
  mainWindow !== null && !mainWindow.isDestroyed() && wc.id === mainWindow.webContents.id

session.defaultSession.setPermissionRequestHandler((wc, permission, callback) => {
  callback(permission === ALLOWED_PERMISSION && isTrustedSender(wc))
})
session.defaultSession.setPermissionCheckHandler((wc, permission) =>
  permission === ALLOWED_PERMISSION && wc !== null && isTrustedSender(wc),
)
```

- **不做通用放行**（不写 `callback(true)`），不新增 `media`/`clipboard`/`notifications` 等权限；这条注释要在代码里写明「唯一例外，改动需新决策记录」。
- 渲染层 `FontProvider`：首次打开字体选择器时 `queryLocalFonts()`；失败（不支持/被拒）→ 降级为「手输字体名 + 已导入字体」，浮层顶部给一行说明（design §4.1）。
- 过滤与排序在纯函数 `src/core/font-list.ts`：`filterFonts(fonts, keyword)` 同时匹配 `family`/`fullName`/`postscriptName`（大小写不敏感），按 `family` 去重、中文名优先展示（`family` 里含 CJK 则排前）。

### 5.2 导入字体（文件复制 + 自定义协议）

- 通道 `appearance:importFont`：主进程 `dialog.showOpenDialog`（`filters: [{name:'字体', extensions:['ttf','otf','ttc']}]`）→ 校验扩展名与大小（单文件 ≤ 30 MB，总量 ≤ 200 MB）→ 复制到 `userData/fonts/<uuid>.<ext>` → 写 `appearance.fonts` → 返回新清单。
- 命名：`<uuid>.<ext>`（不用原文件名，规避中文/空格/路径注入）；清单里保留 `name`（默认原文件名去扩展名）与 `fileName`。
- 引用：`stardraft-font://local/<fileName>`。注册：

```ts
protocol.registerSchemesAsPrivileged([
  { scheme: 'stardraft-font', privileges: { standard: true, secure: true, supportFetchAPI: true } },
])
// app.whenReady 后
protocol.handle('stardraft-font', (request) => { /* 只接受清单内的 fileName，其它 404 */ })
```

- **路径穿越防护**：`path.basename` 后必须与清单里的 `fileName` 精确相等，且解析后的绝对路径以 `fontsDir` 为前缀；否则返回 404 并记日志。
- **CSP 唯一改动**：`electron.vite.config.ts` 的 `PRODUCTION_CSP` 里 `font-src 'self'` → `font-src 'self' stardraft-font:`。`connect-src 'none'`、`script-src 'self'`、`default-src 'self'` 全部不动（不是放宽网络）。
- 渲染层：注入 `@font-face { font-family: 'SD-<id>'; src: url('stardraft-font://local/<fileName>') }` 到一张 `<style id="stardraft-imported-fonts">`；`document.fonts.load()` 成功才算可用，失败回退并提示（design §4.3）。
- 删除：先切回 `system`（写 `typography`），再删文件与清单项，最后清 `@font-face` 规则。
- 不解析字体内部 family name：显示名来自清单 `name`（可重命名），避免引入字体解析依赖。

### 5.3 字体绑定的持久化

- `typography` 扩成：`{ fontFamily, uiFontFamily, fontSize, lineHeight, paragraphSpacing, firstLineIndent, pageWidth }`，前两项为空/`system` 即系统默认。
- 应用：`--font-body` / `--font-ui` 两个 CSS 变量；正文样式表原本直接写 `font-family` 的地方改为引用变量（仅这一处改动，不改字号/行高逻辑）。

---

## 六、主题与外观

- 渲染：`applyThemeVars` 写 `document.documentElement.style`；「纸感」= 清空 inline 变量，回落到 `app.css` 的 `:root`（保证默认像素级一致）。
- 保存：`appearance:upsertTheme` 校验（Zod + `validateTheme`）→ 写 `appearance.themes`；保存当前主题同时写 `typography`（字号/行高）。
- 激活：`appearance:setActiveTheme {id|null}`；非 null 时同时把 `theme` 模式写成 `light`（与 D-3 一致），并让渲染层的外观模式三选一置灰。
- 删除：删正在使用的主题 → 先切回 `null`（纸感）再删。
- 导入/导出：`appearance:themeFile`（`action: 'import' | 'export'`）。导入走 `dialog.showOpenDialog` 读 JSON → 校验 → 同名询问在**渲染层**做（主进程只返回冲突信息，二次调用带 `mode:'overwrite'|'duplicate'`）。

---

## 七、IPC 契约

命名沿用 `domain:action`，全部走 `ipcMain.handle` + `Result<T>` 信封 + Zod 校验 + `trusted()` 来源校验（`register.ts` 的 `INVOKE_CHANNELS` 数组追加）。

### 7.1 新增 invoke 通道（15 个 + 2026-12-25 增量 2 个）

| 通道 | 请求 | 响应 |
|---|---|---|
| `appearance:upsertTheme` | `{theme: AppearanceThemeInput}` | `{theme: AppearanceTheme}` |
| `appearance:deleteTheme` | `{id}` | `{activeThemeId: string\|null}` |
| `appearance:setActiveTheme` | `{id: string\|null}` | `{activeThemeId, typography}` |
| `appearance:themeFile` | `{action:'import'\|'export', id?, mode?:'overwrite'\|'duplicate'}` | `{theme?, path?, conflict?:boolean}` |
| `appearance:importFont` | `{}` | `{font: ImportedFont, fonts: ImportedFont[]}` |
| `appearance:renameFont` | `{id, name}` | `{fonts}` |
| `appearance:deleteFont` | `{id}` | `{fonts, typography}` |
| `writing:beginSession` | `{workId}` | `RhythmSnapshot` |
| `writing:heartbeat` | `{chapterId}` | `RhythmSnapshot` |
| `writing:endSession` | `{}` | `{ok:true}` |
| `rhythm:pomodoro` | `{action:'start'\|'pause'\|'resume'\|'skip'\|'stop'}` | `RhythmSnapshot` |
| `settings:setWritingRhythm` | `WritingRhythmSettings` | `WritingRhythmSettings` |
| `settings:setTourProgress` | `{tour:'base'\|'advanced', completed:boolean, stepIndex:number}` | `{tour}` |
| `stats:getWritingTime` | `{anchorDay: string\|null}` | `WritingTimeStatsView` |
| `stats:exportWritingTime` | `{}` | `{path: string\|null, rows: number}` |
| `stats:clearWritingTime` | `{}` | `{deleted: number}` |
| `settingLibrary:setEntityChapterLink`（增量） | `{entityId, chapterId, linked: boolean}` | `SettingEntityDetail`（回带最新 `chapterIds`） |
| `settingLibrary:setTimelineChapterLink`（增量） | `{eventId, chapterId, linked: boolean}` | `TimelineEvent`（回带 `chapterIds` / `chapterRoles` / `timeKind`） |

### 7.2 新增推送事件（1 个）

| 通道 | 载荷 | 频次 |
|---|---|---|
| `rhythm:tick` | `RhythmSnapshot {hud: {effectiveSeconds, netChars, rate, ready}|\null, pomodoro: {phase, remainingSeconds, round}, lastTickAt}` | ≤ 1 次/秒，仅在有会话或番茄钟运行时 |
| `app:openLastChapter` | `{workId}` | 通知被点击时 |

`RhythmSnapshot` 只带显示所需字段，**不带任何正文**，不进日志。

### 7.3 既有通道的变更（向后兼容）

| 通道 | 变更 |
|---|---|
| `app:bootstrap` | 返回体追加 `appearance: {themes, activeThemeId, fonts}`、`writingRhythm`、`tour`（全部带默认值，旧渲染层可忽略） |
| `settings:setTypography` | 请求体接受新增的两个字体字段（可选，缺省不改） |

### 7.4 错误码（沿用既有 `AppError`）

| code | 场景 |
|---|---|
| `VALIDATION_FAILED` | 主题颜色非法 / 对比度不足 / 主题包版本未知 / 常量超范围 / 星期全空；速查关联传了**别的作品的章节或已进回收站的章节** |
| `PERSISTENCE_FAILED` | 写 settings、写 writing_sessions、复制字体文件失败 |
| `NOT_FOUND` | 主题 id、字体 id、会话不存在 |
| `LIMIT_EXCEEDED` | 字体超 30 MB 或总量超 200 MB（新增码，保护性） |
| `BUSY` | 番茄钟在专注中再次 `start`（无害，直接返回当前快照亦可，实施取返回快照） |

---

## 八、渲染层

### 8.1 设置页

- `SettingsDialog.tsx`：`SettingsTab` 枚举 `typography|daily|safety|about|help` → `appearance|rhythm|daily|safety|about|help`；`typography` 的中文标签改「外观」，新增「写作节律」。
- `AppearanceSettings`（由现有排版区块拆分重写）：外观模式三卡（现状保留）+ `ThemeList` + `ThemeEditor` + `FontPicker` + `ImportedFontList` + 五个排版滑块 + `typography-preview`。
- `RhythmSettings`：`ReminderSettings` + `PomodoroSettings` + `HudToggleRow`（含「查看写作统计 →」，点击 `onCloseSettings()` 后 `openCreativeCenter('writingStats')`）。

### 8.2 悬浮条 `WritingHud.tsx`

- 挂在 `WorkspacePage` 正文区（章节存在且非专注模式时渲染），订阅 `rhythm:tick`（preload 暴露 `onRhythmTick(cb)`，返回取消函数）。
- 渲染为 `position: fixed` 浮层：`useLayoutEffect` 里优先读 localStorage（`stardraft-writing-hud-position`），否则以 `.editor-toolbar` 的 `getBoundingClientRect().bottom + 8` 作默认落点；位置始终经 `clampPosition` 夹在视口内（边距 8px），`resize` 时重新夹取。拖动由 `.writing-hud-grip` 的 pointerdown/move/up/cancel + `setPointerCapture` 实现，松手写回 localStorage（`positionRef` 保证 pointerup 读到最新值）。**位置不入库、不加迁移**：它没有作品语义。
- 提交输入：编辑器 doc 变化 → `useRhythmHeartbeat`（节流 1s）→ `writing:heartbeat`；忽略返回值（数据以 tick 为准），避免每秒渲染两次。
- 生命周期：`WorkspacePage` 进入/切换作品时 `beginSession`，返回书架/卸载时 `endSession`；视图切换（设定/故事圣经/章节共创）**不调用** end（切视图保留会话）。
- 收起状态走 `writingRhythm.hud.collapsed`；开关关闭时 `return null`（但仍保留心跳，统计继续按 §4.4 写）。专注模式下整条不渲染（专注模式自带 `.focus-capsule`）。

### 8.3 创作中心统计

- `WritingStatsPanel` 顶部加 `.segmented`（`净增字数` / `写作时长`）；时长口径走 `stats:getWritingTime`，渲染独立子组件 `WritingTimePanel`（卡片 + 月历 + 详情 + 排行 + 操作行），**不复用**字数口径的数据结构，避免两套字段混在一处。
- 分段状态是组件内 state，每次打开回到「净增字数」（design §6.1）。

### 8.4 新手引导 `TourOverlay.tsx`

- 状态机在渲染层：`{tour, stepIndex, pendingAction}`；进度用 `settings:setTourProgress` 持久化。
- 锚点：在既有控件上加 `data-tour="home-new-work"` 等属性（只加属性，不改行为）；`resolveAnchor` 用 `querySelector` + `getBoundingClientRect`，配合「大盒子阴影挖洞」。
- 「帮我填好」逐步骤调用既有 IPC（`worksCreate` + `chaptersSaveDraft` + `outlinesSaveWork` + `settingLibraryCreateEntity/CreateRelationship`），**不新增引导专用写通路**；示例作品名常量 `引导示例 · 可随时删除`，检测到同名且来源标记匹配则复用。
- `onboardingSeenV1` 兼容：读 `tour.base` 缺省时用 `onboardingSeen` 初始化 `completed`，避免老用户突然被弹引导。
- 遮罩期间 `pointer-events: none` 于主界面、气泡内焦点陷阱；`Esc` = 跳过。

### 8.5 设定速查反向关联 `SettingQuickLookup.tsx`（2026-12-25 验收后增量）

- 面板仍在左侧栏内渲染（`WorkspacePage` 用 `quickLookupOpen` 控制），**不改宽度、不改入口按钮**。`LookupTab = 'chapter' | 'link' | 'all'`，页签用既有 `.segmented-button`。
- 初始加载一次 `Promise.all`：`listEntities(workId)` + `listTimeline(workId)` + `listForChapter(chapterId)`；**勾选不重拉接口**，用返回值本地更新 `lookup`。
- 勾选/取消调 `settingLibrary.setEntityChapterLink` / `setTimelineChapterLink`（§7.1），请求体是单条 `{id, chapterId, linked}`；`linkingKey` 非空时全表复选框禁用，失败在面板内出 `.inline-error`，不回写本地状态。
- 本章行右侧 `×` 是独立按钮，`onClick` 直接调同一个接口的 `linked: false`，**不弹确认、不等二次点击**。
- 实体 summary 的展示顺序与主进程 `listSettingLibraryForChapter` 对齐：`SETTING_TYPE_ORDER` 索引 + `name.localeCompare(…, 'zh-CN')`，避免乐观更新后列表跳位。

---

## 九、性能预算

| 指标 | 预算 | 测量方式 |
|---|---|---|
| `rhythm:tick` 序列化 | < 0.2 ms/次 | 单测直接调用 snapshot 构造 |
| `saveDraft` 增量成本 | < 1 ms（一次 UPDATE） | 集成测：1000 次保存的耗时上限 |
| `stats:getWritingTime`（2 年 5000 段） | < 60 ms | 集成测造 5000 行后计时 |
| 字体浮层打开（200 个本机字体） | < 120 ms | E2E 计时（暖机后） |
| 主题切换 | < 16 ms（只写 8 个变量） | 手工 + E2E 断言无重排闪烁 |
| 启动增量 | < 60 ms（无迁移外的额外查询） | 手工观察启动日志 |

---

## 十、技术裁定（T-1…T-10）

| 编号 | 问题 | 结论 |
|---|---|---|
| T-1 | 计时真相放哪 | **主进程**持有 hudSession / segment / 番茄钟；渲染层只上报输入与显示 |
| T-2 | 状态存内存还是库 | 会话与番茄钟运行态**只在内存**（关应用即结束）；只有封好的段落库 |
| T-3 | 落盘频率 | 每 10s + 封段 + 会话结束；崩溃最多丢 10 秒 |
| T-4 | 为什么不建聚合表 | 行数小、查询可接受，换来「不存在第二份真相」；若未来破 10 万行再议 |
| T-5 | 净增字数怎么算 | 复用 `saveDraft` 的 `delta`，同事务写段；**永不**用章末总字数相减 |
| T-6 | 字体枚举方式 | `queryLocalFonts()` + 只放行 `local-fonts`；失败降级手输 + 已导入 |
| T-7 | 导入字体怎么被渲染层引用 | `stardraft-font://` 协议 + `font-src` 追加；不做 base64 内联（200 MB 内存不可接受） |
| T-8 | 是否解析字体 family name | 不解析；显示名取文件名，可重命名（不引依赖） |
| T-9 | 深色模式与自定义主题 | 自定义主题只写浅色变量；选自定义主题即把 `theme` 置 `light`（D-3） |
| T-10 | 通知失败怎么办 | 发送失败/不支持 → 设置页就地提示 + 应用内提示条，绝不弹阻断式对话框 |

---

## 十一、测试计划

### 11.1 单元（`tests/unit/`）

- `rhythm-session.spec.ts`：§3.1 全部边界（首次输入、59.9/60.1、删字负值、<60s 为 null、跨章累计、跨日切段）。
- `writing-time.spec.ts`：`sealSegment` 的 day 归属、`summarize` 的今日/周/月/平均/段数/最长/排行。
- `appearance.spec.ts`：颜色校验、对比度（含 4.49/4.5 边界）、派生令牌、主题包版本拒绝、往返序列化。
- `pomodoro.spec.ts`：状态机全迁移、长休间隔、唤醒只结算一个边界。
- `reminder.spec.ts`：跨日/跨周/星期全空/同日只响一次。
- `font-list.spec.ts`：中英文名过滤、去重、排序。
- `tour-steps.spec.ts`：步骤推进、末尾完成、锚点缺失降级。

### 11.2 集成（`tests/integration/`）

- `migration-0011.spec.ts`：v1.5 库（0001–0010）打开 → 迁移 → 表/索引/约束存在；再写一条段并读回。
- `writing-sessions.spec.ts`：`saveDraft` 写入段净增、封段、跨日、章节删除后 `chapter_id` 置空、作品删除级联。
- `writing-time-stats.spec.ts`：造 5000 段后查询耗时、按作品排行、清空只动 `writing_sessions`（`daily_stats` 不变）。
- `appearance-settings.spec.ts`：主题/字体清单读写、`setActiveTheme` 连带写 `theme=light` 与 `typography`、删除在用主题先回退。
- `fonts-fs.spec.ts`：导入（临时目录）、30 MB/200 MB 拒绝、同名处理、协议 handler 的路径穿越拒绝。
- `v16-chapter-links.spec.ts`（2026-12-25 增量，3 例）：实体挂上/摘掉/重复挂不产生重复行且不动 `updatedAt` 与其它字段；跨作品章节与回收站章节被拒；事件挂上默认 `present`、摘掉即从本章消失、重挂回默认角色且不影响另一章原有 `mentioned`、`timeKind` 不变。

### 11.3 E2E（`tests/e2e/v16.spec.ts`，新增九例 + 2026-12-25 增量一例）

1. 换主题 → 重启保持 → 一键回纸感。
2. 非法颜色/低对比度被拒（保存按钮禁用 + 行内错误）。
3. 字体选择器搜索命中并选中；手输不存在的字体回退提示。
4. 导入测试字体文件（`tests/fixtures/fonts/*.ttf`）→ 选中 → 生效（断言 `document.fonts.check`）。
5. 番茄钟开始 → 暂停 → 停止；到点不抢焦点（断言无 modal、输入框焦点仍在）。
6. 悬浮条：写 3 秒出现数值、切到同作品第二章数值不归零、换作品归零、关开关条体消失；拖动位置持久化暂无自动化覆盖（无组件测试层），归人工验收。
7. 统计页：分段切换到「写作时长」、有数据、导出 CSV 生成文件、清空后 `daily_stats` 仍在。
8. 引导：首次启动自动进入 → 走到第 3 步关闭 → 重启提示继续 → 跳过不再弹 → 设置重放 → 收尾删示例后作品列表无残留。
9. 高级指南：三步走完，**断言零 AI 请求**（沿用既有 E2E 的网络阻止钩子）且未写库。
10. 设定速查反向关联（`tests/e2e/v16-lookup-links.spec.ts`，2026-12-25 增量）：速查「关联」页勾一个实体 + 一条事件 → 切「本章」立即可见 → 设定页该实体「出场章节」同步出现 → 行内 `×` 摘除后本章消失、无 alertdialog、设定页回到「尚未关联章节」。

### 11.4 门禁

`pnpm typecheck` / `pnpm lint` / `pnpm test` / `pnpm test:coverage`（core/persistence/IPC ≥ 80%）/ `pnpm test:e2e` / `pnpm build`，并 `pnpm db:generate` 确认 `0011` 之后无漂移。E2E 仍按既有约束：**非沙箱父进程 + `.e2e-run.bat` + 先 build + 数据目录放 C 盘**。

---

## 十二、文档与配置同步清单

| 文件 | 必改内容 |
|---|---|
| `docs/DATABASE.md` | 新增 `writing_sessions` 数据字典（字段、索引、级联、口径注） |
| `docs/specs/DESIGN.md` | 登记新类（`.segmented`、`.writing-hud*`、`.tour-*`、`.font-*`、`.theme-*`、`.chip`）与 `--font-body/--font-ui` 两变量；说明 `font-src` 追加 |
| `docs/RUNBOOKS.md` | 0011 迁移校验命令（表存在/索引存在）；字体目录位置与清理方式 |
| `docs/INDEX.md`、`docs/misc/progress.md`、`docs/misc/task-plan.md`、`AGENTS.md` | tech 通过 → Stage 4；实现完成 → 升 1.6.0 与 test-report |
| `electron.vite.config.ts` | `font-src 'self' stardraft-font:`（唯一 CSP 变更） |
| `docs/specs/TECH_STACK.md` | 只加一条「不新增依赖」的说明性记录（`queryLocalFonts` 为 Electron 内建） |

---

## 十三、风险与缓解

| 编号 | 风险 | 缓解 |
|---|---|---|
| R-1 | `queryLocalFonts()` 在部分 Windows/Electron 版本不可用 | 失败即降级（手输 + 已导入），设置页给一行说明；E2E 不依赖真实枚举（注入桩） |
| R-2 | 放行 `local-fonts` 被质疑破坏「权限全拒」不变量 | 只放行这一个、只对本窗口、代码注释 + AGENTS 登记；E2E 断言其它权限仍被拒 |
| R-3 | 内存 `netChars` 与库不一致 | 每次封段/会话结束以库值校正内存；tick 显示以内存为准但在校正后立刻刷新 |
| R-4 | 跨零点/休眠导致时长虚增 | 段以「输入间隔」累加，锁屏/休眠暂停；跨日强制切段；单次间隔上限 60s |
| R-5 | 1s tick 引起掉帧 | 只在有会话或番茄钟时推送；数字等宽；渲染层 `useSyncExternalStore` 订阅，避免整树重渲染 |
| R-6 | 引导遮罩挡住用户操作导致「卡住」 | `Esc` 随时退出、锚点缺失降级居中、每步都可「跳过引导」 |
| R-7 | 示例作品被改名/删除后重放 | 按「名称 + 来源标记」匹配，找不到就重建并提示（PRD 错误表已定） |
| R-8 | 统计页新增分段让老口径回归 | `stats:getWritingStats` 零改动；集成测保留原断言 |

---

## 十四、实施顺序（每步可独立验证）

1. **迁移 + 纯函数**：`drizzle/0011`、`core/rhythm-session`、`core/writing-time`、`core/appearance`、`core/pomodoro`、`core/reminder`、`core/font-list`、`core/tour-steps` + 全部单测（此时业务零接入）。
2. **主进程节律运行时**：`services/rhythm.ts`、`saveDraft` 同事务记净增、IPC 15 通道 + `rhythm:tick`、`bootstrap` 扩展、通知（含 `powerMonitor` 暂停）。
3. **设置页外观**：`AppearanceSettings`（模式 + 主题列表 + 编辑器 + 校验）、主题导入导出、`applyThemeVars`。
4. **字体**：权限处理器收窄、`FontPicker`、`ImportedFontList`、协议 handler、CSP、导入/删除流程。
5. **写作节律 + 悬浮条**：`RhythmSettings`、`WritingHud`（浮层 + 拖动）、心跳接线、专注模式不渲染。
6. **统计升级**：`WritingTimePanel` 与分段控件、导出 CSV、清空。
7. **引导**：`TourOverlay` + 六步 + 高级三步 + 示例数据 + 入口替换；E2E 补齐、门禁全跑、写 `test-report.md`。

> 第 1、2 步跑完即可验证「口径」这一最贵的部分；界面在第 3 步之后陆续可见，任一步失败都能停在这一步而不留半成品数据路径。

---

## 十五、本方案不引入

- 新依赖（含字体解析、图表、状态管理库）。
- 旧的 `onboardingSeenV1` 之外的第二套引导开关；引导专用数据库表。
- 统计聚合表、统计缓存、把字数与时长混在一条口径里。
- 系统级浮窗、托盘常驻计时、跨设备同步、遥测。
- 深色令牌重制、字体子集化、在线字体下载。

---

## 十六、下一步与确认

1. 所有者确认本 tech（重点看 §2.1 表结构、§4 计时真相、§5.1 权限收窄、§7 IPC）。
2. tech 通过后进入 Stage 4 实现，按 §十四 七步推进，每步门禁可独立验证。
3. 实现完成：`package.json` 升 **1.6.0**，写 `docs/v1.6/test-report.md`，再请人工验收。

---

## 确认

| 项 | 状态 | 日期 |
|---|---|---|
| §一 方案总览与两个分母 | ✅ 已通过（2026-12-24） | 2026-12-24
| §二 迁移 0011 与 KV 键 | ✅ 已通过（2026-12-24） | 2026-12-24
| §三 纯函数口径 | ✅ 已通过（2026-12-24） | 2026-12-24
| §四 主进程节律运行时 | ✅ 已通过（2026-12-24） | 2026-12-24
| §五 字体枚举与导入（含权限收窄、CSP） | ✅ 已通过（2026-12-24） | 2026-12-24
| §七 IPC 契约 | ✅ 已通过（2026-12-24） | 2026-12-24
| T-1…T-10 | ✅ 已通过（2026-12-24） | 2026-12-24
| §8.5 + 两个关联通道（2026-12-25 增量） | ✅ 已实现并过门禁（所有者「写进规格」） | 2026-12-25

## 变更记录

- 2026-12-25（速查反向关联，验收后增量）：补 §8.5 渲染层实现要点、§7.1 两个新通道（`settingLibrary:setEntityChapterLink` / `setTimelineChapterLink`，单条 `{id, chapterId, linked}`、幂等、只重写该章关联行）、§2.1 注「零迁移」、§7.4 错误码补速查场景、§11.2 与 §11.3 补测试条目。口径：实体关联**不推** `updatedAt`（设定列表不跳位）；事件关联推 `updatedAt` + `bumpStoryRevision`，`timeKind` 不动，叙述角色取该章原有值、缺省 `present`。

- 2026-12-24：**所有者确认通过**（「行，同意」）→ 进 Stage 4 实现。`package.json` 在实现完成后升 1.6.0。
- 2026-12-24：Stage 3 起草（依据已通过的 PRD / design；确定迁移 0011、HUD 会话与写作段两个分母、主进程计时真相、字体权限收窄与自定义协议、15 个新 invoke 通道 + 1 个推送事件、零新依赖、七步实施顺序）。
