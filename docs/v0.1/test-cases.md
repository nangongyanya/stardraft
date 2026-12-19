# v0.1 测试用例与测试桩

> 星尘手稿（Stardraft）· v0.1「能写」· Stage 4 测试场景主档

**版本：** v0.1  
**更新：** 2026-12-18  
**来源：** [PRD](./prd.md) US-01–US-08 / [tech.md](./tech.md) §9 / [design.md](./design.md)

---

## 一、范围、工具与状态图例

| 层级 | 工具 | 位置 | 本版结果 |
|---|---|---|---|
| 单元测试 | Vitest 5.1.2，Node 24.22.3 | `tests/unit/*.test.ts` | 已实现并通过 |
| 组件测试 | Vitest + jsdom + Testing Library | `tests/unit/renderer/*.test.tsx` | 已实现并通过 |
| 集成测试 | Vitest + 临时 SQLite + 真实 Drizzle 迁移 | `tests/integration/*.test.ts` | 已实现并通过 |
| E2E | Playwright 1.66.1 `_electron.launch`，隔离 `STARDRAFT_USER_DATA_DIR` | `tests/e2e/app.spec.ts` | 10 条已实现并通过 |
| 人工验收 | 真实 Windows 桌面/安装包 | 见 [test-report.md](./test-report.md) | 见报告“待人工”项 |

**状态图例：** `自动化通过` = 已有可执行自动化用例且本次运行通过；`部分自动化` = 主路径有自动化、但有明确缺口（见该场景备注）；`待人工` = 尚未执行或不能自动化的验收项。自动化缺口不会写成“已覆盖”。

**v0.1 不含 AI、网络抓取、外部服务或专项抽样验证；** 本版不设专项抽样层。

---

## 二、BDD 场景（用户故事 → Given / When / Then）

### US-01 安装并创建第一本书

| 编号 | 场景 | 状态 / 对应用例 |
|---|---|---|
| BDD-01-1 | **Given** 空书库，**When** 启动应用，**Then** 显示「我的作品」空态和唯一「新建作品」主入口，不要求登录或联网 | 自动化通过；E2E `writes, autosaves, and reopens…` |
| BDD-01-2 | **Given** 新建作品表单，**When** 书名留空或目标字数填 0 后提交，**Then** 显示中文字段错误、对话框不关闭、不写库 | 自动化通过；E2E `validates work forms…`；组件 `WorkFormDialog.test.tsx` |
| BDD-01-3 | **Given** 合法的书名/类型/简介/目标字数，**When** 创建作品，**Then** 自动出现「第一卷」「新章节」并进入该章节；返回列表可见书名、字数、最后编辑时间 | 自动化通过；E2E `writes, autosaves, and reopens…` |
| BDD-01-4 | **Given** 作品信息，**When** 编辑书名并清空目标字数，**Then** 工作台顶栏和列表卡片同步更新，目标进度隐藏并显示「未设目标」 | 自动化通过；E2E `validates work forms…` |
| BDD-01-5 | **Given** 已保存作品，**When** 完全退出并重新启动，**Then** 作品与元信息仍在 | 待人工/重启 E2E（数据库持久化和重开作品有自动化；完整进程重启验收待补） |

### US-02 管理卷与章目录

| 编号 | 场景 | 状态 / 对应用例 |
|---|---|---|
| BDD-02-1 | **Given** 作品，**When** 新建卷/章，**Then** 分别追加到末尾，默认名「新卷」「新章节」，新章成为当前章并进入就地命名 | 自动化通过；E2E `creates, renames and deletes…`；集成 `volumes.test.ts`、`chapters.test.ts` |
| BDD-02-2 | **Given** 同卷多个章节，**When** 用拖拽柄把「乙章」拖到首章位置，**Then** 目录顺序更新并按新顺序持久化 | 自动化通过；E2E `reorders sibling chapters with the drag handle…` |
| BDD-02-3 | **Given** 多卷或多章，**When** 卷或章合法重命名，**Then** 目录与当前章标题一致；**When** 重命名为空，则拒绝并保留原名 | 主路径自动化通过；E2E 目录测试；非法重命中的内联错误分支待补 E2E（schema 单元测试覆盖空/超长） |
| BDD-02-4 | **Given** 卷含 1 个章节，**When** 删除该卷并确认，**Then** 卷与章节级联删除，当前章回退到剩余第一个章 | 自动化通过；E2E `creates, renames…`；集成 `volumes.test.ts` 断言级联与回退 |
| BDD-02-5 | **Given** 只有一个卷，**When** 打开该卷菜单，**Then** 「删除卷」不可用并显示「至少保留一个卷」；**Given** 删除当前章，**Then** 编辑器加载按顺序回退的剩余章或空态 | 禁用与原因自动化通过（E2E）；删除当前章回退在集成测试中已断言；「无章节空态」UI 待补 E2E |
| BDD-02-6 | **Given** 多章 / 多卷，**When** 查看目录，**Then** 选中章有高亮，章显示字数、卷显示合计字数 | 自动化通过；E2E / 集成树服务断言 |
| BDD-02-7 | **Given** 卷拖拽，**When** 重排卷；**When** 尝试跨卷拖章，**Then** 卷顺序保存 / 跨卷移动不可用 | 服务层卷重排自动化（`reorderVolumes` 集成测试）；卷拖拽 E2E 与跨卷拖动拒绝的 UI 验证待补 |

### US-03 编辑正文

| 编号 | 场景 | 状态 / 对应用例 |
|---|---|---|
| BDD-03-1 | **Given** 空章节，**When** 输入中文、Enter 分段，**Then** 生成纯文本段落，字数实时反映，无非法节点 | 自动化通过；E2E 首次写作；集成 `pmDocSchema` 单元测试 |
| BDD-03-2 | **Given** 正文，**When** 进入专注模式（快捷键或按钮），**Then** 隐藏顶栏/侧栏/工具条/状态栏，只留纸面、保存状态胶囊与退出入口；**When** Esc，**Then** 恢复且内容不丢 | 自动化通过；E2E `focus mode hides…` |
| BDD-03-3 | **Given** 选区，**When** Ctrl+B / Ctrl+I 或工具栏，**Then** 加粗/斜体可切换；**When** 撤销/重做，**Then** 文字与格式恢复 | 部分自动化：schema 与最小扩展配置由单元测试/代码保证；工具栏、快捷键、撤销/重做与粘贴 E2E 待补（人工验收项） |
| BDD-03-4 | **Given** 带格式外部内容，**When** 粘贴，**Then** 只保留文本与段落，丢弃不允许的格式/节点 | 待人工/待补 E2E（扩展关闭 heading/list/link/hardBreak 等，由 `StarterKit.configure` 保证结构） |
| BDD-03-5 | **Given** 正文编辑，**When** 输入中文输入法组合串，**Then** 组合期间不保存/不误触快捷键，结束组合后正常调度保存 | 待人工 IME 验收；`SaveController.setComposing()` 已实现暂停自动保存，待真实微软拼音验收 |

### US-04 自动保存与失败保护

| 编号 | 场景 | 状态 / 对应用例 |
|---|---|---|
| BDD-04-1 | **Given** 修改正文或章标题，**When** 停止输入 ≤1.5s，**Then** 自动保存；保存状态先「有未保存修改」再「已保存」；状态栏字数更新 | 自动化通过；E2E 首次写作；单元 `SaveController` 逻辑经组件/集成路径覆盖 |
| BDD-04-2 | **Given** 未保存修改，**When** 切换章节/返回作品列表/关闭/导出/结构操作，**Then** 先 flush；成功才继续 | 自动化通过（切换/关闭/导出 E2E）；`withStructure` 与 `handleBack` 实现前置 flush |
| BDD-04-3 | **Given** 保存被注入失败，**Then** 状态持续「保存失败」并显示原因，编辑内容保留 | 自动化通过；E2E `keeps unsaved edits…`（`failNextSave` 仅在 `STARDRAFT_E2E=1` 挂载） |
| BDD-04-4 | **Given** 保存失败，**When** 切换另一章，**Then** 不切换、不丢草稿；**When** 点击重试成功，**Then** 恢复保存并可切换 | 自动化通过；E2E `keeps unsaved edits…` |
| BDD-04-5 | **Given** 保存失败，**When** 关闭窗口，**Then** 阻断并显示「无法保存修改」对话框，初始焦点「重试」，含「放弃未保存修改并关闭」「取消关闭」；**When** 取消关闭，窗口保持、草稿仍在 | 自动化通过（阻断、初始焦点、取消路径）；E2E `close is blocked…`；丢弃关闭/重试后关闭的完整分支待补 E2E |
| BDD-04-6 | **Given** 章节更新已被写入但后续 works 写入失败，**Then** 正文、标题、字数缓存、更新时间、daily_stats 全部回滚到上一次成功状态，无半章 | 自动化通过；集成 `chapters.test.ts` 的 SQLite 触发器注入回滚用例 |
| BDD-04-7 | **Given** Ctrl+S，**When** 任意时刻按下，**Then** 立即 flush 当前章节 | 实现存在；独立 E2E 待补（与自动保存走同一 `flush()`） |
| BDD-04-8 | **Given** 应用窗口失焦，**When** 离开应用，**Then** 调用 flush 保存当前草稿 | 实现存在（`window.blur` → flush）；E2E 待补 |

### US-05 排版与主题

| 编号 | 场景 | 状态 / 对应用例 |
|---|---|---|
| BDD-05-1 | **Given** 设置对话框「排版与主题」，**When** 切换深色，**Then** Electron `nativeTheme.themeSource` 为 `dark`、页面颜色令牌立即切换 | 自动化通过；E2E `settings apply theme…`（Playwright 页面先解除色彩模拟，follow 原生主题） |
| BDD-05-2 | **Given** 字号滑块为 18，**When** 方向键调到 22，**Then** 当前值、DOM CSS 变量 `--editor-font-size=22px` 同步更新；**When** 恢复默认排版，**Then** 六项回默认且不影响主题/目标 | 自动化通过；E2E `settings apply theme…`；六项范围由 schema 单元测试覆盖 |
| BDD-05-3 | **Given** 正文板式设置，**When** 调整字体/行高/段间距/首行缩进/页宽，**Then** 编辑区立即采用；不写作正文文本、不改字数 | 核心样式/变量实现存在；字号与恢复默认已自动化，其余控件交互与“不改正文”待补自动化/人工检查 |
| BDD-05-4 | **Given** 设置已修改，**When** 重启并切换作品，**Then** 设置仍保留且全局一致 | 存储/读取集成测试通过；跨进程重启与跟随系统切换由人工验收覆盖（2026-12-19 项目所有者确认通过） |

### US-06 字数与目标进度

| 编号 | 场景 | 状态 / 对应用例 |
|---|---|---|
| BDD-06-1 | **Given** 中英文、数字、标点、空白、换行、零宽字符混合文本，**Then** 字数严格按 Unicode 码点口径，排除空白/控制/格式字符；标题与元信息不计入 | 自动化通过；单元 `core.test.ts` 17 项 |
| BDD-06-2 | **Given** 编辑正文后，**Then** 状态栏「本章 N 字」实时更新；保存后卷/全书/目录合计一致 | 自动化通过；E2E 状态栏断言；集成 `saveDraft` 返回卷/全书字数、树节点合计断言 |
| BDD-06-3 | **Given** 今日新增与目标，**When** 计算进度，**Then** 四舍五入、封顶 100%、无目标/目标 0 时 0%，负数按 0% 画但实际数值显示负数 | 自动化通过；单元 `core.test.ts` 覆盖进度取整/封顶/无目标/负数，集成 `saveDraft` 覆盖跨日与负数日增 |
| BDD-06-4 | **Given** 同日新增后删正文，**Then** 今日新增净变化；**When** 删除章节，**Then** 从删除当天今日新增扣除该章最后保存字数；**When** 删除卷/作品，**Then** 扣除其中全部章节字数；空章不改、可为负、不回溯此前日期；跨本地日重新累计 | 自动化通过；集成 `chapters.test.ts`、`volumes.test.ts`、`works.test.ts`；E2E `deleting a chapter subtracts…` |
| BDD-06-5 | **Given** 设置每日目标 2000，**Then** 设置状态卡和底栏显示目标、百分比、微型进度；今日新增全局合计 | 主路径自动化通过；E2E `settings apply theme…` 断言底栏；另一部作品共同计入由服务层全局表设计/集成覆盖 |

### US-07 导出 TXT

| 编号 | 场景 | 状态 / 对应用例 |
|---|---|---|
| BDD-07-1 | **Given** 一卷一章两段正文，**When** 选择默认全选、包含卷标题、`第N章 原标题` 并导出，**Then** 生成 UTF-8 无 BOM 的 `.txt`，段落/卷/标题顺序与目录一致，无格式标记 | 自动化通过；E2E `exports the selected range…` 读取真实导出文件断言完整文本；单元 `buildTxtExport` |
| BDD-07-2 | **Given** 指定卷/章节勾选，**Then** 只导出所选，顺序按目录树而非勾选顺序，编号跨卷连续 | 服务层自动化通过；`export.test.ts` 传入乱序 ID 断言树序与跨卷编号；复选框 UI 部分选择交互待补 E2E |
| BDD-07-3 | **Given** 导出失败，**Then** 表单保留并显示 `danger-soft` 内联错误「导出失败：…」，不出现成功态，可再次导出 | 自动化通过；E2E `exports…` + `failNextExport`；`writeTextFileAtomically` 集成测试覆盖失败清理 |
| BDD-07-4 | **Given** 导出目标是已有文件，**When** 写入成功，**Then** 原子替换、无遗留 `.tmp`；**When** 写失败，**Then** 返回 `EXPORT_FAILED` 并清理临时文件 | 自动化通过；集成 `export.test.ts` |
| BDD-07-5 | **Given** 系统保存对话框，**When** 用户取消，**Then** 回到表单且不导出；**When** 导出成功，**Then** 打开所在文件夹按钮可用，失败显示原因 | 部分自动化：取消路径/打开文件夹/成功态按钮存在由 E2E 看到，但系统原生保存对话框本身在自动化中由 `STARDRAFT_E2E=1` 测试钩子替代，仍需人工验收 |

### US-08 设置、数据目录与窗口

| 编号 | 场景 | 状态 / 对应用例 |
|---|---|---|
| BDD-08-1 | **Given** 设置「数据与关于」，**Then** 显示当前数据目录绝对路径、复制路径、打开文件夹、说明与「内部试用版」warning | 路径显示/说明由 E2E 断言；复制与打开文件夹的真实 OS 行为待人工/待补（主进程有错误映射，集成 IPC handler 验证成功调用） |
| BDD-08-2 | **Given** 上次窗口位置/大小/最大化，**When** 重启，**Then** 恢复；若不在任何可见显示器内，回退默认尺寸并居中 | 代码实现（`window.ts`，含相交回退）；独立自动化窗口恢复 E2E 待补 |
| BDD-08-3 | **Given** 应用运行中，**When** 再次启动，**Then** 不出现第二个可写实例，已有窗口前置 | 单实例锁实现；待人工/集成验证 |
| BDD-08-4 | **Given** 已设置主题/排版/每日目标，**When** 重启，**Then** 设置保留；关于区显示版本 0.1.0（内部试用） | 设置 read/write 集成测试；E2E 设置即时生效；跨进程重启保留与版本显示待补/人工 |
| BDD-08-5 | **Given** 安装包，**When** 安装/卸载/重装，**Then** 卸载不删除用户数据，重装后作品仍在 | 安装包已生成，待 Windows 11 实机与 Windows 10 x64 安装/卸载人工验收 |

---

## 三、TDD 测试桩矩阵（已落地位置）

| 模块 / 契约 | 测试文件 | 覆盖要点 |
|---|---|---|
| 字数、文档辅助、进度、本地日、文件名清洗、TXT 拼接 | `tests/unit/core.test.ts` | 混合字符计数；bold/italic 标记不计入；空文档；进度取整/封顶/无目标/负数；本地零点；Windows 保留名与 80 码点上限；导出块顺序/空章节/无卷标题/跨卷编号 |
| Zod 校验、字段错误、PM 文档白名单、排版范围 | `tests/unit/schemas.test.ts` | trim、Unicode 码点长度、目标字数、文档仅 doc/paragraph/text + bold/italic、字号等边界 |
| 确认/阻断对话框、作品表单 | `tests/unit/renderer/ConfirmDialog.test.tsx`、`WorkFormDialog.test.tsx` | 取消/确认不串线、busy 禁用、空书名错误、非法目标字数、规范化输入、编辑回填 |
| DB 建立/迁移、works 生命周期、默认卷章 | `tests/integration/works.test.ts` | 默认「第一卷」「新章节」与 work_state；按 updatedAt 排序；更新元信息不改字数；物理删除与级联 |
| 卷 CRUD、最后卷保护、排序校验 | `tests/integration/volumes.test.ts` | 创建默认「新卷」/追加；重命名；级联；最后卷 CONFLICT；完整排列/重复/缺项拒绝且不落库 |
| 章节 CRUD、active 回退、saveDraft、跨日净增、事务回滚 | `tests/integration/chapters.test.ts` | 新建/读取/重命名/删除；active 回退；word_count 由内容重算；changed=false；标题单独保存；负增量；跨本地日；删除从删除当日扣减（跨日删除计入删除日、可为负）；空章不扣；缺章；SQLite 触发器注入失败后章节/字数/时间/daily_stats 全部回滚 |
| HTML settings 表、窗口状态、损坏值回退 | `tests/integration/settings.test.ts` | 默认值、主题/排版/目标写入读取、清空目标、非法存储回退默认、windowState 内部键 |
| TXT 准备、导出原子写入 | `tests/integration/export.test.ts` | 树序而非选区序、卷标题开关/原标题/编号、默认文件名清洗、空/跨作品/缺作品/损坏内容拒绝；UTF-8 原子替换、失败包 EXPORT_FAILED、无 tmp 残留 |
| IPC envelope / handlers | `tests/integration/handlers.test.ts` | 所有 invoke 通道走真实校验+服务；Zod → VALIDATION_FAILED+字段错误；NOT_FOUND；未知异常日志且不泄漏堆栈；导出/打开目录等依赖注入调用 |
| Electron 用户流程、失败注入、保存状态 | `tests/e2e/app.spec.ts`、`fixtures.ts` | 10 条：首次写作与重开；表单校验/编辑/删除；主题/字号/每日目标；卷章增删改与最后卷禁用；TXT 成功/失败（读取真实文件）；保存失败阻断切换与重试；专注模式；关闭失败对话框与取消；拖拽排序；删除当前有字章节后全书与今日新增同步扣减并回退剩余章节。测试钩子只在 `STARDRAFT_E2E=1` 挂载 |

---

## 四、人工验收清单（自动化不覆盖）

以下项目不属于自动化覆盖范围；**2026-12-19 项目所有者（Rimon）在对话中确认 v0.1 人工验收通过**：

- Windows 11 x64：安装、启动、卸载后重装数据保留。
- Windows 10 x64 的安装、启动、基本写作 smoke。
- 微软拼音输入法候选阶段行为与真实 `compositionend` 后保存。
- 工具栏加粗/斜体、Ctrl+B/Ctrl+I、Ctrl+Z/Ctrl+Y、HTML 粘贴纯文本化、Ctrl+S 的独立验证。
- 系统主题跟随真实 Windows 切换、高 DPI / 125% 缩放视觉检查。
- 真实系统保存对话框取消/覆盖确认、打开所在文件夹。
- 窗口位置/大小/最大化恢复、屏幕外回退、单实例激活。
- 卷拖拽 UI、跨卷拖章拒绝的 UI 验证。
- 关闭失败对话框的「重试成功后关闭」与「放弃未保存修改并关闭」分支。
- 导出选择/全选/清空的 UI 分支。
- `%APPDATA%\Stardraft` 默认数据目录下的普通 Windows 用户环境。
- `pnpm dist:win` 单脚本端到端执行（本运行器用等价 CLI 验证）。

> 人工验收结论为项目所有者确认；逐项记录与自动化缺口说明见 [test-report.md](./test-report.md) §四。自动化未覆盖的项目不得记为自动通过。
