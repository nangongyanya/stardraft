# v1.0 测试报告 — 发布

**版本：** 1.0.0（内部试用就绪）
**日期：** 2026-12-20
**阶段：** Stage 4–5 — 自动化、打包、人工验收与发布文档完成
**结论：** 2026-12-20 项目所有者确认「人工验收通过」，v1.0 关闭为内部试用就绪（未对外公开发布）；真实 HTTPS 更新源/签名与真更新安装未验证，当前内部试用包默认禁用应用内更新，该限制已如实记录。

## 一、最终门控（本次实际执行）

| 门控 | 结果 |
|---|---|
| `pnpm typecheck` | 通过（node + web） |
| `pnpm lint` | 通过 |
| `pnpm test:coverage` | 36 个文件：**223 passed / 9 skipped（232）**；行覆盖 **85.25%**（3387/3973），语句 79.88%，函数 86.18%，分支 66.55% |
| `STARDRAFT_PERF=1 pnpm test` | **36 个文件、232 / 232 通过**（旧基准与 v1.0 新增基准全部通过） |
| `pnpm build` | 通过；renderer JS ~2.51 MB、CSS ~118.6 kB；两张收费码本地资源已打包 |
| `pnpm test:e2e` | **37 / 37 通过**（旧 33 回归 + v1.0 新增 4 综合场景） |
| NSIS 安装包 | `release/Stardraft-1.0.0-setup.exe` 已生成（未签名）：140,253,775 字节，SHA-256 `B66073C74A994DF856DD898B392212744BFBBF9A495DA8CB9B2330EEA9A51B59`；项目所有者人工验收通过，未做独立自动化解包启动冒烟 |
| 真实自动更新源 / 签名 / 真更新安装 | **未验证**：无生产 HTTPS feed 与签名策略；内部试用包默认禁用应用内更新。只验证禁用状态与 fake 适配器路径，不宣称真实自动更新可用 |

## 二、新增自动化覆盖

### Unit / 集成

- `tests/unit/v10-core.test.ts`（7）：Gitee URL 与赞助标题/正文/披露；文档与 renderer 两张收款码字节哈希相同、JPEG/PNG 签名与字节数；只读示例克隆不共享可变数据；快捷键表唯一且包含真实键位；WCAG 对比度函数；更新构建仅 packaged + 显式 flag + required 签名策略 + HTTPS 干净 URL 才启用，拒绝 HTTP/userinfo/query/hash。
- `tests/unit/v10-updates.test.ts`（6，fake adapter）：disabled 零调用、不安装；idle→check→available→download→progress→downloaded；install 仅交接待关闭握手，不直接退出；`quitAndInstallNow` 才调用 updater；重复 check/download 不叠加；取消回 available 并忽略迟到 progress/downloaded/error；网络/磁盘/TLS/签名错误文案脱敏；下载错误仅在有真实可用版本时可重试。
- `tests/integration/v10-services.test.ts`（5）：空库 onboardingSeen=false；写入 `onboardingSeenV1` 幂等；已有作品（即便只在回收站）视为老用户，不要求迁移；只读示例 get 零数据库写入；复制创建 2 章/设定/字数/今日新增/大纲的普通作品并遵循删除减字；数据库 trigger 使第二章插入失败时整部作品/统计/设定全部回滚。
- `tests/integration/v10-upgrade.test.ts`（3）：按真实 journal 建 v0.4/v0.5/v0.6 终点数据库，打开到 v1.0 验证旧正文/大纲/状态/设定/素材/旧 AI provider 密文保留；有迁移的版本先生成可用 pre_migration 备份；已是 v0.6 schema 不伪造迁移备份；再次打开幂等且无重复备份。结合既有 v0.1→最新、v0.2→v0.3 测试，覆盖 v0.1–v0.6 升级路径。
- `tests/integration/v10-perf.test.ts`（1，`STARDRAFT_PERF=1`）：真实 service/DB，1,000,000 字 / 500 章 / 最大单章 50,000 字。
- 既有 26 个文件、旧性能基准全部回归通过；无新数据库迁移/新表，不改变旧字数/统计/搜索/保存口径。

### E2E（`tests/e2e/v10.spec.ts`，真实 Electron + 临时 profile）

1. **首页（空库）**：显示「星尘手稿是开源项目」与 Gitee 短地址；系统浏览器打开经由 shell spy 验证为唯一 `https://gitee.com/nangongyanya/stardraft`（测试未真的启动浏览器）；复制地址成功并读回剪贴板；赞助默认折叠，展开后显示支付宝/微信原图（naturalWidth>500、渲染宽 ≥180px）与自愿声明；可再次折叠；开源/赞助不要求已有作品。
2. **首次引导/示例/帮助**：全新 profile 自动欢迎；按钮齐全；跳过写入 seen 后同一 profile 重开不再次出现；F1 打开快捷键帮助、Esc 关闭；设置 → 帮助与更新可重开欢迎，点新建作品关闭欢迎并打开新建表单；只读示例可见两章且读取前后 works/今日字数不变；点「复制为我的作品」才创建《雪落之夜（我的副本）》并打开，回列表可见且页脚仍在。
3. **更新中心（fake adapter）**：初始计数全 0，不自动检查；错误场景只显示脱敏断开提示；重试发现 1.0.1 与说明/大小；下载显示 35%→78% 进度；取消后恢复“下载更新”，计数 check2/download1/cancel1/install0；再次下载并完成显示“已下载完成”和「重启并安装」，计数 download2，仍无真实网络/安装。

旧 `app.spec`  unclean-exit 自定义启动在见到恢复横幅前先跳过一次 v1.0 新用户欢迎（仅更新测试步骤，不改变恢复行为）；既有 33 条全部通过。

### 用户读屏/点击反馈修复后的补充断言（2026-12-20）

- 真实主进程 `shell.openExternal` 无 mock 探针实际调用固定 Gitee 地址返回 `{ok:true,data:null}`（探针探测后已关闭）；渲染层打开成功后显示 `role=status` 提示“已请求系统默认浏览器打开仓库…若未弹出请复制地址”，失败仍显示可复制 URL 的错误。若开发者此前一直运行旧的 `pnpm dev` 主进程，需要重启应用以加载新的 openRepository IPC；仅界面热更新不等同于主进程更新。
- 赞助文案不再由浏览器在句末孤字换行：拆成两个语义完整的 `<p>` 行，第一行以“；”结束，第二行完整为“手头紧也没关系：多写两章，或者去仓库点个 Star，一样很香。”；E2E 断言两行文本且第二行单行高度 <40px。
- 两张二维码图片改为等高 320px 的 contain 画框、卡片 300px 基准宽并保持原比例；E2E 断言两图渲染高度差 ≤0.5px、两 `figcaption` 顶部差 ≤0.5px（支付宝与微信标签/说明对齐）。
- 创作中心素材库：标签筛选下拉与“新建素材”统一显式 32px 高、去掉造成差异的纵向 padding；新增 E2E 实测两者 boundingBox 高均为 32px、差 ≤0.5px。
- 本轮最终：typecheck/lint/build 通过；常规 Vitest **223 passed / 9 skipped**，行覆盖 **85.25%**；完整 E2E **37 / 37**。

## 三、v1.0 性能实测（2026-12-20 当前构建机，`STARDRAFT_PERF=1`）

| 基准 | 实测 | tech 阈值 | 结论 |
|---|---|---|---|
| 1M 字/500 章打开作品目录 `getWorkTree`（5 次） | 17.9 / 17.8 / 17.6 / 17.8 / 18.8 ms，最大 18.8ms | ≤150ms | 通过 |
| 同书稿普通章节保存 `saveDraft`（预热后 5 次） | 8.8 / 6.8 / 8.5 / 7.3 / 8.2 ms，最大 8.8ms | ≤150ms | 通过 |
| 既有搜索首屏 1M/500 章回归（本次全量 perf） | FTS 22/18/18/17/19ms；回退 21/22/19/18/23ms，最大 23ms | ≤100ms（v1.0） / 旧≤1000ms | 通过 |
| 既有 v0.3/v0.4/v0.5/v0.6 perf | 全部通过（本次日志见会话验证记录） | 各自旧阈值 | 通过 |

**未单独测量**：Electron 启动到可交互时间、应用工作集/RSS 内存、renderer 长流 CPU 心跳。tech 表中的 ≤3000ms / ≤400MB 是待测目标，本次没有测得数值，**不宣称达标**；没有伪造这些指标。

## 四、实现摘要

- 新增精确依赖 `electron-updater@6.8.11`（仅 production/main）；`TECH_STACK` 已记录决策。未新增其他依赖。
- `src/core/{home-content,shortcuts,sample-work,contrast}.ts`：文案/URL 单一来源、真实快捷键表、只读示例、对比度工具。
- 主进程：`services/updates.ts` 状态机/适配接口；`electronUpdaterAdapter.ts` 真实包装（本机未启用/未联网）；`updateConfig.ts` 构建期配置验证（默认 disabled）；`testUpdaterAdapter.ts` 仅 E2E fake；`sampleWork.ts` 事务复制；`settings.ts` onboardingSeen 惰性 KV（无迁移）；`main/index.ts` 固定仓库外链、更新服务/事件、关闭握手后安装、E2E fake 注入；`close-coordinator.ts` 回调。
- Shared/preload/IPC：`UpdateStatus/UpdateError/UPDATE_FAILED`、settings onboardingSeen、sample、updates、openRepository 白名单通道与 named API；CSP 未放宽；renderer 无 Node。
- Renderer：`HomeFooter`（仓库地址打开/复制、赞助折叠/两本地码）、`OnboardingDialog`、`SampleWorkDialog`、`ShortcutHelpDialog`、`HelpUpdateSettings`；`SettingsDialog` 增「帮助与更新」；`App` 全局 F1/引导状态/示例；`LibraryPage` 页脚与新建信号；抽公共 clipboard helper（navigator clipboard 被拒时用户手势 execCommand，不改 Electron 权限）。
- 样式：页脚/赞助暖色轻盈、响应式窄窗上下排列、QR 始终白底、16px 可读正文、reduced-motion 降低过渡；移动字体/帮助表/更新进度/引导自适应。
- 版本升至 `1.0.0`，已生成未签名内部试用安装包；未对外公开发布，未配置真实更新源/签名，应用内更新默认禁用。

## 五、未覆盖 / 风险 / 需所有者决定

1. **真实更新不可用待外部条件**：构建默认 disabled（自动化和开发均如此）；需要合法 HTTPS feed、签名策略/证书、真实发布元数据后才能验 `check→download→restart install`。`electron-updater` 真实适配器未在联网/签名安装包中实测。
2. **真实更新打包链路未验证**：基础 NSIS 1.0.0 安装包已生成并获人工验收，但新增依赖后的自动化解包启动冒烟未单独通过证据；未配置 feed 时没有可用于生产的 `latest.yml`/启用态 `app-update.yml`，不能声称自动更新可用。
3. **启动/内存/长流性能未测**：仅 service 基准通过；参考机启动≤3s、RSS≤400MB 等未取得实测，不宣称通过。
4. **无障碍为手工/结构改进与部分自动化**：已增语义标签、焦点、对比度辅助测试、减少动效；未完成系统 Narrator/全量 WCAG 审计，也未逐项验证 125%/150% Windows 缩放；旧界面可能仍有低对比/焦点问题（P1 待人工验收清单）。
5. **更新安装成功路径的 E2E 未真关闭应用**：unit 验证状态机/调用时序，E2E 只到 downloaded+安装按钮；现有 CloseCoordinator 的取消/保存守卫继承旧测试，成功安装由真实更新人工验收完成。
6. **赞助/外链**：E2E 的 shell 用 spy 验证 URL/调用，复制读回剪贴板通过；未实际验证各系统默认浏览器打开。收款码清晰度按原图尺寸/资源哈希校验，真实手机扫码支付未执行（所有者提供原图，付款属自愿线下行为）。
7. v0.5 人工验收仍未记录；v1.0 的 README、发布说明与发布计划已在关闭阶段更新。v1.0 安装包未签名，代码签名/更新源仍为所有者后续提供的外部条件。

## 六、人工验收清单（Stage4 收尾）

1. 全新 profile 欢迎面板/跳过/重开/F1/示例复制；已有作品老用户不弹首次引导。
2. 首页页脚：点击 Gitee 在默认浏览器打开正确仓库、复制地址；折叠/展开赞助、实际用手机识别两张码（或仅检查清晰度，不实际付款）；检查不影响作品操作。
3. 如果提供真实更新 feed+签名安装包：检查更新→下载进度→取消→重下→安装，保存失败/取消时不退出；未提供则记录 disabled 构建零请求并保持 US-04 真实更新阻塞。
4. 更新源未提供前可做剩余人工验收（引导/首页/示例/旧数据升级/键盘焦点）；发布与正式 1.0 包须待真实更新条件满足并获所有者明确指示。

## 七、人工验收与关闭

2026-12-20，项目所有者在对话中确认 **「人工验收通过」**，并指示整理全部文档、查漏补缺、提交推送。验收依据包含此前的交互反馈修复：仓库打开反馈、赞助文案完整行/等高二维码、素材库筛选与新建按钮等高。人工验收确认关闭 v1.0 为内部试用就绪；不补记 v0.5 人工验收，也不将未执行的真实 HTTPS 更新安装写成通过。

- 发布说明：[release-note.md](./release-note.md)；发布计划与回滚：[release-plan.md](./release-plan.md)。
- 安装包：`release/Stardraft-1.0.0-setup.exe`（未签名，140,253,775 字节，SHA-256 见 §一及 release-plan）；`release/` 不入 Git。
- 最终自动化证据：typecheck/lint/build 通过；常规 Vitest **223 passed / 9 skipped**；行覆盖 **85.25%**；性能开启 **232 / 232**；完整 E2E **37 / 37**。
- 已知限制：更新中心在内部试用包显示“此构建未启用应用内自动更新”，不会发更新请求；真实 feed、签名证书、1.0.1 安装验证和启动/RSS 实测留待后续。发布范围仅 Windows x64 内部试用，未对外公开发布。
