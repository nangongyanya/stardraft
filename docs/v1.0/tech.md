# v1.0 技术方案 — 发布

> 星尘手稿（Stardraft）· 稳定化、升级、可信更新、无障碍；首页显示开源仓库与自愿赞助

**版本：** v1.0
**日期：** 2026-12-20
**阶段：** Stage 4–5 — 实现、测试、内部试用打包与验收关闭
**状态：** 2026-12-20 项目所有者回复「v1.0 tech 通过」，随后确认人工验收通过；已新增精确 `electron-updater@6.8.11`、默认禁用更新/仅合规发布构建启用、无新迁移与性能阈值。实现、自动化与残余限制见 [test-report.md](./test-report.md)；未签名 1.0.0 内部试用安装包见 [release-plan.md](./release-plan.md)，未对外发布、真实更新源/签名未配置

**输入：** [v1.0 PRD](./prd.md)（已确认，含 US-07）· [v1.0 design](./design.md)（已确认）· [架构](../ARCHITECTURE.md) · [TECH_STACK](../specs/TECH_STACK.md) · 现有 v0.6 代码基线。

---

## 一、范围与不可破坏的约束

1. v1.0 只做稳定性、升级、更新、引导、无障碍与发布；不新增创作能力，不同步、不遥测、不做支付流程。
2. 保持 Electron 安全边界：`contextIsolation:true`、`sandbox:true`、`nodeIntegration:false`、单一主进程写 SQLite、白名单 typed IPC + Zod 校验、production CSP 不放宽。既有 AI 只在用户主动发请求；新增外链/更新网络必须限定在明确用户动作与固定配置。
3. 保存不变量不变：800ms 防抖 / 5s 最大等待、flush-before-transition、失败保持 dirty、关闭握手；不因更新、引导或性能优化绕过。
4. 不修改 v0.1–v0.6 的业务表/数据格式；v1.0 **不生成新数据库迁移**。首次引导标记写入既有 `settings` KV；首次完成时若旧库已有作品，视作用户已完成引导（不强制弹给存量用户）。
5. 现有 `release/` 不入 Git；未签名/未配置更新源的构建不得启用更新请求或伪造更新可用。

---

## 二、依赖与构建配置（待 approval 后才执行安装/改动）

### 2.1 新增依赖

| 依赖 | 版本策略 | 范围 | 理由 |
|---|---|---|---|
| `electron-updater` | 精确锁定 **6.8.11**（本次查询 npm registry 当前版本） | production dependency，仅主进程使用 | PRD US-04 指定的更新库；electron-builder 26.18.0 配套。需在 tech 批准后 `pnpm add electron-updater@6.8.11 --save-exact` 并更新 lockfile/TECH_STACK 决策记录 |

- 不新增支付 SDK、WebView、遥测、崩溃上报、axe/新 UI 框架或加密依赖。
- 可访问性验证尽量用已有 Playwright/Testing Library + 自写对比度纯函数；若 discovery 发现必须额外工具，另记 TECH_STACK 决策，不静默加依赖。
- 新增依赖后必须验证 Electron 打包 asar/解包启动，`electron-log` 已有，不另引日志库。

### 2.2 更新源与启用策略（关键约束）

- PRD 已确认方向，但 TECH_STACK 的「托管与 Windows 签名」仍是 TBD；**代码不能假设有托管**。方案是构建时显式提供 `STARDRAFT_UPDATE_URL`（必须是 `https://`，不得包含 userinfo/query/hash）且 `STARDRAFT_UPDATE_ENABLED=1` 才构成 enabled 构建；否则编译/运行时配置为 disabled，`updates.check` 不发请求、UI 显示“此构建未启用应用内自动更新”。
- 开发/内测/未签名构建默认 disabled；不提供“忽略证书”“跳过签名/哈希校验”的开关。生产更新目标与代码签名由所有者提供后在发布构建配置中启用，Stage 5 发布说明需记录实际渠道与指纹；没有该条件时 v1.0 US-04 的真实发布验收不能算完成，只能验证本地 mock feed 的代码路径。
- electron-builder `publish` 配置仅由发布环境生成/注入，不把本机绝对路径、token 或私有托管地址提交进仓库。Release/发布脚本需产出更新元数据（如 `latest.yml`）与 blockmap；普通 `pnpm dist:win` 仍产出不带更新配置的未签名安装包，UI 明确禁用更新。
- 生产更新源须 HTTPS 且证书有效；更新包完整性依赖 electron-updater 的 metadata/hash 校验 + Windows 代码签名（由发布配置决定）；未启用不尝试连接。更新日志不记录 auth token/完整 URL query（若以后允许 query）或本地稿件。

---

## 三、模块设计

### 3.1 纯 core（renderer/main 共用，无 Electron/DB 依赖）

| 模块 | 内容 |
|---|---|
| `src/core/home-content.ts` | `OPEN_SOURCE_REPOSITORY = 'https://gitee.com/nangongyanya/stardraft'`、展示短地址、赞助标题/正文/说明/图片标签常量；单一来源供首页与测试/文档核对。仓库 URL 固定，不接受用户输入 |
| `src/core/shortcuts.ts` | 已实现快捷键的唯一描述表：动作、组合、适用页面、说明；`ShortcutHelp` 与测试从该表生成。只列代码实际注册的键，不杜撰 |
| `src/core/sample-work.ts` | 内置只读示例《雪落之夜》静态数据：作品简介/大纲、两章标题/正文（PM JSON 或纯文本转段落）/大纲、可选设定示例；类型与普通数据隔离，不给 renderer 可写接口 |
| `src/core/contrast.ts`（测试/样式审查辅助） | sRGB 相对亮度/对比度纯函数，用于 token 组合与无障碍回归；不引入运行依赖 |
| 现有 `src/core/*` | 字数、搜索、统计等口径原样复用，不在 v1.0 改写 |

### 3.2 数据库与设置

- **不新增表、不新增索引/CHECK、不生成迁移。** `onboardingSeen` 作为 `settings` 新 key（值 JSON boolean）惰性写入；不预建数据。
- `src/main/services/settings.ts`：`SETTING_KEYS.onboardingSeen = 'onboardingSeenV1'`；`getSettings` 返回值增 `onboardingSeen: boolean`。缺失该 key 时用 `works` 是否存在任意未删除作品判定：有作品视为已见过（不写库直到用户操作）；空库视为未见。`markOnboardingSeen(db, true, now)` upsert true 幂等；失败返回 persistence 错误，引导仍可关闭但不重复弹到成功写入前（可重试）。
- 新 `src/main/services/sampleWork.ts`：只读示例不写任何表。`createFromSample(db, now)` 在单一事务创建普通作品/卷/两章/正文/大纲，复用既有字数/今日新增/搜索队列一致口径（可抽公共内部 helper，不能双套计数或直接绕过索引/统计）。标题带明确示例来源（如「雪落之夜（我的副本）」）；若事务失败整部不创建。需要集成测试与普通作品创建后列表/字数/统计/搜索/删除规则一致。
- 更新状态（检查结果、下载进度、取消）只保存在主进程内存，不写 `settings`；应用重启回到 `idle/disabled` 并重新检查更新，不把陈旧“可安装”当事实。electron-updater 自己缓存安装包在其标准目录，不进入稿件备份。

### 3.3 主进程服务与 IPC

新 `src/main/services/updates.ts`：`UpdateService` 接受注入的 `UpdaterAdapter`（`electron-updater` 薄包装）与 `isPackaged`/配置/主进程事件 sink，便于单测不联网：

- 适配接口最小能力：查询当前状态、`checkForUpdates()`、下载/取消、`quitAndInstall()`、事件订阅（checking/update-available/not-available/download-progress/update-downloaded/error）。真实包装不得自动下载、不得自动安装退出。
- `getStatus()`：`disabled | idle | checking | latest | available | downloading | downloaded | error`，附当前版本、可选新版本/说明/文件大小/进度/友好错误。只允许单次 check/download；状态机保护并在并发调用时返回当前状态/明确 busy，不叠加请求。默认不设置 timer，绝不启动时检查。
- `autoDownload=false`、`autoInstallOnAppQuit=false`；下载使用取消 token；取消后状态回 `available` 或 `idle`（可重试），不留下半包“downloaded”。无新版本/网络失败不破坏现有内容；错误映射为安全 code/message，原始堆栈只进本地技术日志且不含凭据/查询敏感信息。
- 状态变化通过 `updates:event` 发送到当前主窗口（复用 sender 校验/窗口生命周期，销毁时解绑监听，不泄漏）；渲染层也可 `updates.status` 重新同步。

新 `app:openRepository` IPC：无 URL 参数；主进程 handler 只在 sender 校验后 `shell.openExternal(OPEN_SOURCE_REPOSITORY)`；固定 https Gitee，不接受 renderer 任意地址。返回 `Result<null>`，失败给 AppError（不崩）。不新增通用 `openExternal`。复制地址在 renderer 本地完成（抽取现有 `copyText` 到 `src/renderer/src/lib/clipboard.ts` 供复用），不改权限。

新增/修改的 typed API（草案，最终名随实现同步 schemas）：

```ts
// shared/types.ts
interface UpdateStatus { state; currentVersion; availableVersion?; notes?; sizeBytes?; progress?; error? }
interface UpdateEvent extends UpdateStatus { ... } // 可以用 status 快照事件
// shared/api.ts
window.stardraft.app.openRepository(): Promise<Result<null>>
window.stardraft.app.onboardingSeen? // 通过 settings.get() 获取 Boolean，设置 setOnboardingSeen 或用 settings.onboardingSeen
window.stardraft.settings.markOnboardingSeen(): Promise<Result<boolean>>
window.stardraft.sample.get(): Promise<Result<SampleWork>>             // 静态只读
window.stardraft.sample.create(): Promise<Result<WorkTree>>            // 事务创建普通作品
window.stardraft.updates.status(): Promise<Result<UpdateStatus>>
window.stardraft.updates.check(): Promise<Result<UpdateStatus>>
window.stardraft.updates.download(): Promise<Result<UpdateStatus>>
window.stardraft.updates.cancelDownload(): Promise<Result<UpdateStatus>>
window.stardraft.updates.install(): Promise<Result<null>>
window.stardraft.updates.onEvent(listener): () => void
```

- shared Zod schema校验请求（多数空参数）与 AI/现有 handler 一致；`invoke` 白名单 `INVOKE_CHANNELS` 增补，事件通道不暴露给 renderer 直接 `ipcRenderer`；preload 只暴露 named methods。`updates.install` 只有在 `downloaded` 且安装待处理时可调用，否则明确错误。
- `settings` / `sample` 命名空间也遵守 `Result<T>` 与 IPC sender 校验；`sample.get()` 可同步静态数据无需 DB 事务，`sample.create()` 唯一写入口。

### 3.4 更新安装与保存握手

- 不建议 `quitAndInstall()` 绕过 renderer。`updates.install()` 由 Settings 用户点击后，主进程记住 `installAfterSafeClose=true`，走现有 `CloseCoordinator` 请求关闭（`app:closeRequested`）；renderer 现有各页面 flush/确认逻辑决定 `allowClose` 或 `cancelClose`。
- `allowClose` 后窗口关闭，主进程在确认关闭路径调用 `autoUpdater.quitAndInstall(false, true)`（静默安装后启动由库参数决定，具体关闭事件后触发须作为集成/手动验证项）；若 renderer 取消（dirty 确认取消、保存失败、AI 生成确认等），主进程清除 pending 安装并保持窗口；更新保持 downloaded 可稍后再安装。正常关闭/无 pending 不触发 updater。
- 更新检查/下载不触碰数据库/稿件；窗口隐藏/切换页面不取消已进行下载（服务在主进程），`cancelDownload` 才取消。应用退出时释放 updater 监听与 token；下次启动重新检查，不自动安装旧 pending。
- 若写测试需实际 `quitAndInstall`，用注入 adapter 断言调用时机，不在测试中真的重启安装。真实更新安装只在所有者提供可用 feed/签名后用安装包人工验收，且保留数据目录备份。

---

## 四、Renderer 设计落点

### 4.1 首页页脚：`src/renderer/src/components/HomeFooter.tsx`

- 在 `LibraryPage.tsx` 作品网格/空态之后渲染（有作品和无作品都渲染），不进入 if 的 empty 分支里遗漏；`library-content` 内新增 footer，正常随 `library-main` 滚动。
- 仓库行：`Github/GitBranch`（lucide，aria-hidden）+「星尘手稿是开源项目」+ 地址文本 + 两按钮「在浏览器打开」「复制地址」。调用 `app.openRepository()` / `copyText`；成功/失败 `role=status`/`role=alert` 局部文案，不离开首页。
- 赞助区：默认折叠的原生 `<details className="sponsor-panel">`（或等价受控 button，但必须 `aria-expanded/controls`，键盘可展开/折叠）。`<summary>` 显示标题/小句/咖啡图标；展开内容固定来自 `home-content.ts` 的两段正文与 `sponsor-alipay.jpg`/`sponsor-wechat.png` 本地 import。静态资源实施时从 `docs/v1.0/assets/` 原字节复制到 `src/renderer/src/assets/sponsor/`（保留来源/哈希一致的测试），Vite 打包后 src 为应用内资源，不引用文档路径/不出网。图片 `alt` 明确，白底卡，`loading="lazy"` 可接受但需保证展开即加载（本地哈希小图直接内联也可）。
- CSS 新增 `home-footer/repo-row/sponsor-panel/sponsor-qr-grid`；不覆盖 `.library-content` 已有 max-width/滚动；页脚之间留白、窄窗自适应（>=720 两列，<720 一列），深色主题 QR 白底不反相。细节遵循 design §二，不引入 WebView/支付 SDK。
- 因为纯本地交互，不写业务库、不请求网络；只 `openRepository` 在显式点击时调用 OS。

### 4.2 首次引导与帮助

- 新 `OnboardingDialog.tsx` 由 `App.tsx` 在 bootstrap 完成后读取 settings.onboardingSeen / 作品数量决策；只有 `page==='library'` 且未见才自动打开。Dialog 同上现有 token，四步内容/按钮严格按 design；「先逛逛」/X/Esc/完成调用 `settings.markOnboardingSeen()`，失败保留可重试提示但不要弹回无限循环。按钮回调确保只标记一次。
- 新 `SampleWorkDialog.tsx`（只读）：数据由主进程 `sample.get()` 或共享静态只读 DTO 读取；不调用保存/字数接口、不写 DB。显示两章内容/大纲/设定；顶部只读徽标；「复制为我的作品」调 `sample.create()`，成功后关闭示例并打开新作品/刷新列表；取消不创建。技术须验证明细渲染不把示例正文作为可编辑 TipTap 持久化。
- 扩展现有 `SettingsDialog` 的 `SettingsTab` 增 `help`；新增第 5 个标签「帮助与更新」，含「打开欢迎引导」「查看示例作品」「快捷键列表」「版本与更新」四区；不放宽 Settings dirty 语义（设置 mostly 即时保存，更新按钮不等于表单 dirty）。`F1` 由 `App.tsx` 单一全局 keydown 处理（`!event.isComposing`、非裸输入法组合；若最上层是 Dialog 仍可打开帮助，需保持 Radix 焦点层叠可关闭）。 `ShortcutHelpDialog` 使用 `core/shortcuts.ts` 表，Esc 关闭恢复焦点；CSP/无网络。
- `core/shortcuts.ts` 初始至少核对现有 `Ctrl+S` 保存、`Ctrl+F` 工作区搜索、`Ctrl+Shift+F` 专注模式、`Esc` 退出专注/关闭最上层；编辑器自带的 `Ctrl+Z/Ctrl+Y` 撤销重做由 TipTap history 提供并在表中注明适用编辑区。最终表必须与实际 handler 一致，测试防漂移。

### 4.3 更新中心：`HelpUpdateSettings.tsx` / `src/renderer/src/stores/updateStore.ts`（或局部 hook）

- 设置标签内的版本/当前状态来自 `updates.status()`，订阅 `updates.onEvent` 清理；组件卸载不丢主进程下载，重开设置重新取状态。
- 状态表/按钮/进度/错误严格按 design §四；未启用构建不调用 `updates.check`，仅可复制/打开仓库或外链手动发布页（发布页地址若未配置则只显示禁用说明）。`check`, `download`, `cancelDownload`, `install` 调用均处理 `Result` 失败并恢复可重试状态；安装按钮先确认，成功触发关闭握手（由现有页面 dirty guard 决定取消/允许）。
- 更新说明只按纯文本显示（`white-space:pre-wrap`，如需要受限 Markdown 白名单另评审；默认不做远程 HTML）。进度用 `role=progressbar`，状态用 `role=status`/`alert`。

### 4.4 无障碍与稳定性修订

- 对顶栏图标按钮、主导航/视图 tabs、Dialog 标题/描述/焦点归还、Dropdown 键盘、AI 助手大弹窗、素材/词库/历史列表、首页赞助/仓库、引导/帮助/更新逐一走查；修复无 label、焦点不可见、只靠 hover/颜色、Tab 顺序错、对话框关闭焦点落 body 等 P1。
- 更新 CSS 时保留对比；需要调整 token 先核对全部主题并与 design baseline 同步。所有新交互不依赖动画；CSS `@media (prefers-reduced-motion: reduce)` 禁用新的展开/更新过渡。
- 不重写编辑器/状态管理，不做与验收无关的全仓重构。性能改动只针对基准热点并有测试保护。

---

## 五、升级、性能与稳定性验证

### 5.1 迁移/升级

- 无 0007；重复启动幂等；新 key 不影响老库；AI 加密密文原样保留。新增 `tests/integration/v10-upgrade.test.ts`：构造停在各个历史迁移终点（v0.1 初始、v0.2/0.3、v0.4、v0.5、v0.6 现有迁移夹具）的数据库，再运行现有 open/migrate 流程，验证：
  - 旧数据保留（作品/正文/大纲/设定/素材/统计/回收站/AI 配置密文与历史）；
  - 待迁移时生成校验过的迁移前备份，可恢复；损坏数据库仍阻止且不覆盖；
  - 升到最新后再次启动不重复迁移/不丢 settings；AI 密钥无明文日志/数据库泄漏。
- 若实际无法可靠造出某一旧版本 schema，tech 要求报告缺口并提供真实导出夹具，不用伪造通过的测试。

### 5.2 性能基准与阈值（`STARDRAFT_PERF=1`，参考机记录 CPU/RAM/OS/冷暖）

沿用现有 1,000,000 字/500 章合成书稿（单章≤50,000）并新增 v1.0 用例：

| 指标 | 目标阈值（当前参考机 service/交互测量口径） |
|---|---|
| 搜索首屏（现有 1M/500 基线） | ≤100ms（不退化于已有 19–24ms 数量级；记录冷/热） |
| 打开作品目录（读 500 章树 + 元数据） | ≤150ms |
| 单次保存（正文变更 + 字数/索引队列同事务，不含磁盘重试） | ≤150ms |
| 500 章作品列表/首页呈现（renderer 测量或 app ready → 可见） | 记录实测；目标不出现 >500ms 主线程长任务 |
| 启动到作品库可交互（packaged/dev 同口径单独记录） | 参考机热启动 ≤3000ms；若测不到须记录，不伪造 |
| 打开 1M 字基准作品后的应用工作集/进程总内存 | 记录基线；建议进程总 RSS ≤400MB，超标须定位或由所有者确认放宽 |

- 测的是当前构建环境参考值，不承诺所有低端机；Stage4 记录机器、版本、重复次数（至少 3 次取中位/范围）、异常与是否达标。性能优化不得绕过事务、索引或保存失败处理。
- 自动保存失败/恢复、异常退出采用已有故障注入或新建受 `STARDRAFT_E2E=1` 保护的 E2E hook；恢复/备份集成覆盖。稳定性清单：启动失败恢复、损坏库不覆盖、长流/AI 取消不卡 UI、更新不阻塞写作。

---

## 六、自动化与验收矩阵

| 层 | 新/改测试 | 覆盖 |
|---|---|---|
| unit | `v10-home-content.test.ts` / `v10-shortcuts.test.ts` / `v10-accessibility.test.ts` | 仓库 URL/文案/图片清单；快捷键表唯一；对比度/可访问名称辅助函数；QR 文件哈希/尺寸/格式可被读取 |
| integration | `v10-settings-onboarding.test.ts`、`v10-sample-work.test.ts`、`v10-updates.test.ts`、`v10-upgrade.test.ts`、`v10-open-repository.test.ts`、`v10-perf.test.ts`（条件） | 引导 seen 新/旧用户/幂等；只读示例 get 零 DB 写入、create 事务全有/全无、计数/索引一致；UpdateService 状态机/mock adapter：disabled 零请求、available/download progress/cancel/error/downloaded/install only downloaded、单请求；openRepository 仅固定 URL 调用 shell 替身/拒绝其他；旧库迁移 |
| E2E | `v10-home.spec.ts`（首页有无作品、外链 IPC spy 或 main stub、赞助展开/键盘/QR 可见/不写库）、`v10-onboarding.spec.ts`、`v10-updates.spec.ts`（注入 fake updater 驱动 UI 状态，不真实联网）、`v10-accessibility.spec.ts`、`v10-regression.spec.ts` | 有/无作品页脚；开源打开/复制；赞助折叠/展开/窄窗/焦点；首次引导只一次/跳过/设置重开；示例只读不写库、复制后普通作品；帮助快捷键；更新全部 UI 状态与安装保存取消；键盘 Tab/Esc/F1/更新确认 |
| 真实验收 | 更新检查→下载→重启安装、旧版本升级、基准机器 | 仅在可用测试 feed/签名/安装包条件下执行；记录环境/指纹。无法执行要明确列为未验证，不以 fake 自动化为“真实更新通过” |

- 既有 E2E/集成全部必须回归；预计不降低现有 87%+ 覆盖率；核心新增 service/IPC 目标行覆盖 ≥85%，整体行覆盖保持 ≥85%（PRD 最低 80% 不退化）。
- E2E fake updater 通过仅测试环境/DI；生产构建不能接受 renderer 指定 feed/路径或任意安装包。故障注入仅 `STARDRAFT_E2E=1`。

## 七、人工验收清单（Stage4 交付时执行）

1. 全新数据目录：欢迎引导出现→跳过→重启不再自动出现→设置重开；新建作品；F1 帮助与 Esc 焦点。
2. 空库/有作品库：Gitee 地址完整可见，点击仅打开固定仓库；复制成功；赞助标题可见；展开两码原图清晰可辨、键盘可折叠；不改变任何作品/统计。
3. 示例只读预览不进入作品/字数/今日新增；点「复制为我的作品」生成普通作品、内容正确；回作品列表可删。
4. 已有一份 v0.6 数据：启动升级不丢 AI 配置密文/历史/设定/素材等；升级前备份可用。
5. 更新中心：未配置源构建禁用且零请求；如启用真实源：发现→确认下载→进度→取消→重下→可安装→保存 dirty 时取消重启保留窗口→无 dirty 后重启安装；断网/坏签名/失败有恢复提示。真实源/签名未就绪时记录为阻塞而非通过。
6. 键盘主要路径、100/125/150% 缩放、深浅主题对比；大书稿基准实测记录。

## 八、风险与开放项

| 项 | 现状/处理 |
|---|---|
| 生产更新源与 Windows 签名 | TECH_STACK TBD，本方案以构建配置禁用默认；所有者需提供合法 HTTPS feed、可验证签名/发布渠道才能关闭 US-04 真实验收。若无法提供，v1.0 只能带“禁用更新”的构建或需重新决策，不能偷偷启用未验证更新 |
| electron-updater 自动安装与保存握手 | 与现有 CloseCoordinator 集成风险高；用注入 adapter/集成测调用时序，真实安装最后人工验证，不用测试真的退出 |
| 示例复制统计一致 | 必须复用现有口径/事务，不能直接 SQL 跳过搜索队列/今日新增；集成测试覆盖 |
| 新依赖升级 | 精确锁定 6.8.11，记录 TECH_STACK；不得为解决打包问题升级 Electron/其他既有库 |
| 性能/内存阈值 | 先在参考机测，未达标列数据与优化项，不把合成结果当所有设备体验 |
| 无障碍工具 | 不用一次自动扫描替代人工键盘走查；本轮以既有工具+自写检查，如加工具需记录决策 |
| QR 资产/隐私 | 原图本地静态且明确自愿；不接支付 SDK/解析码/网络统计。用户日后更换码须同步源码资产重新构建，不远程拉取（避免被篡改） |

## 九、实施顺序（tech 通过后）

1. 依赖锁定与更新服务/TECH_STACK 记录；无 DB 迁移。
2. core 内容/快捷键/示例 + settings/sample/update/openRepository IPC/preload；集成测试。
3. Renderer：HomeFooter 与 CSS、图片资产；Onboarding/Sample/HelpUpdate/UpdateStore；无障碍修订。
4. 升级/性能/故障测试与 E2E；更新 disabled 与 fake adapter 自动化；能提供真实源时人工更新验收。
5. 全套门控、test-cases/test-report、发布物料、Stage5 后按所有者指示发布；未确认前不打包正式 1.0.0。

## 十、确认记录

2026-12-20 项目所有者回复「v1.0 tech 通过」，确认：新增精确版本 `electron-updater@6.8.11`（仅运行时依赖）；更新构建默认禁用、只有提供 HTTPS feed + 签名策略的发布构建启用，真实源/证书未提供前 US-04 真实验收保持阻塞并如实记录；不新增表/迁移（仅 settings KV）与只读示例方案；接受 §5.2 性能/内存阈值。进入 Stage 4 实现与测试，不擅自发布或打正式 1.0 包。
