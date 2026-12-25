# 设计规范

> 星尘手稿（Stardraft）· UI 视觉一致性与设计令牌规范

**性质：** 长期有效文档，随实现与工具链同步；版本状态与门禁见 [progress](../misc/progress.md)。

---

## 一、文档定位

本文记录跨版本有效的视觉决策：颜色、字号、圆角、阴影、间距、应用外壳尺寸、组件模式与可用性规则。**v0.1 的逐页交互、状态与文案以 [docs/archive/v0.1/design.md](../archive/v0.1/design.md) 为准**；本文是其中长期设计令牌与组件规则的提炼，新页面/新组件开始前必读。

- **令牌唯一代码出处：** `src/renderer/src/styles/tokens.css`（v0.1 Stage 4 已创建；值取自 `docs/archive/v0.1/design.md` §4 的已评审基线）。
- **技术栈（见 [TECH_STACK.md](./TECH_STACK.md)）：** React 19.3.1 + Tailwind CSS 4.3.5 + Radix UI 原语 + Zustand 5.1.0 / Immer 11.2.15；编辑器 TipTap 3.35.2；图标 `lucide-react` 1.94.0。
- 规则：
  1. 源码禁止重新硬编码本文列出的颜色、圆角、阴影、布局尺寸；引用令牌或由令牌映射出的类名。
  2. 新可复用视觉值先改本文与 `tokens.css`，再改组件；不允许先写死以后再说。
  3. 令牌变更与引用它的代码、本文与 `docs/archive/v0.1/design.md` 同一变更内同步。
  4. 单个页面新增的纯布局细节（如图标间距）可使用 4px 基准的间距刻度，不必新增语义令牌。

---

## 二、设计令牌（Design Tokens）

### 2.1 颜色令牌

浅色为 `:root`，深色为 `@media (prefers-color-scheme: dark)` 内的同名变量覆盖。主题由主进程设置 `nativeTheme.themeSource = system|light|dark` 驱动，渲染层只响应 `prefers-color-scheme`，不使用 `data-theme` class。

| Token | 浅色 | 深色 | 用途 |
|---|---|---|---|
| `--color-bg-canvas` | `#F2EEE6` | `#161513` | 页面底色、工作台背景 |
| `--color-bg-surface` | `#FAF7F1` | `#1D1C19` | 顶栏、侧栏、状态栏 |
| `--color-bg-raised` | `#FFFCF6` | `#25231F` | 卡片、对话框 |
| `--color-bg-paper` | `#FFFDF9` | `#22201C` | 编辑纸面 |
| `--color-bg-hover` | `#EAE4D8` | `#2B2823` | 悬停背景 |
| `--color-bg-active` | `#DFEBEE` | `#223238` | 当前章节、选中行 |
| `--color-text-primary` | `#2A2723` | `#EDE7DC` | 正文、标题、主要信息 |
| `--color-text-secondary` | `#625B50` | `#B7AE9F` | 次要信息、未选中图标 |
| `--color-text-muted` | `#6A6053` | `#A39A8B` | 时间、字数、占位符 |
| `--color-text-on-accent` | `#FFFFFF` | `#0E2026` | 强调色底上的文字 |
| `--color-border-subtle` | `#E1D9CB` | `#34302A` | 分割线、卡片边线 |
| `--color-border-strong` | `#C9BFAE` | `#4A443B` | 悬停边线、输入框边线 |
| `--color-accent` | `#33657A` | `#7CBED0` | 主操作、焦点、当前状态、链接 |
| `--color-accent-hover` | `#285469` | `#96CFDE` | 强调色悬停 |
| `--color-accent-soft` | `#DFEBEE` | `#1E333A` | 强调浅底（与 `bg-active` 同值） |
| `--color-success` | `#2E6C4F` | `#75BE96` | 已保存、成功 |
| `--color-success-soft` | `#E1EEE5` | `#1D2E25` | 成功提示底 |
| `--color-warning` | `#7C5A1C` | `#D6AB61` | 未保存、提醒 |
| `--color-warning-soft` | `#F5EBD5` | `#332B1B` | 提醒底 |
| `--color-danger` | `#A13E32` | `#E68B80` | 错误、危险操作 |
| `--color-danger-hover` | `#873228` | `#F0A49A` | 危险操作悬停 |
| `--color-danger-soft` | `#F6E2DE` | `#3A2320` | 错误提示底 |
| `--color-focus-ring` | `#33657A` | `#8AC7DA` | 键盘焦点轮廓 |
| `--color-selection` | `rgba(51,101,122,.20)` | `rgba(124,190,208,.26)` | 正文与输入框选区 |
| `--color-scrim` | `rgba(31,27,21,.36)` | `rgba(0,0,0,.55)` | 模态遮罩 |

**对比度（WCAG 2.2 AA）：** 主要文字组合已核对。`text-primary / bg-paper` 14.6:1（深色 13.2:1）、`text-secondary` 6.6:1（7.4:1）、`text-muted` 6.1:1（5.9:1）、`accent` 6.3:1（7.9:1）、`text-on-accent / accent` 6.4:1（8.1:1）、`danger` 6.4:1（6.5:1）。

**规则：**

- 语义色不得只靠颜色传达：状态必须同时使用图标或文字。
- 强调色只用于主操作、当前状态、焦点与链接；不把整页背景染成强调色。
- 危险色只用于删除与失败；成功色只用于「已保存」与成功结果。
- 正文不使用透明度表达层级；禁用态可用 55% 不透明度。不要用纯黑正文或纯白大面积背景。

### 2.2 字体与字号

| Token / 角色 | 值 | 用途 |
|---|---|---|
| `--font-ui` | `"Segoe UI Variable Text", "Segoe UI", "Microsoft YaHei UI", "Microsoft YaHei", sans-serif` | 界面与章节标题 |
| `--font-mono` | `"Cascadia Mono", Consolas, "Courier New", monospace` | 路径、快捷键、版本等 |
| `--font-reading-system` | `"Segoe UI Variable Text", "Segoe UI", "Microsoft YaHei", sans-serif` | 正文字体“跟随系统默认” |
| `--font-reading-song` | `"SimSun", "宋体", serif` | 正文字体“宋体” |
| `--font-reading-hei` | `"Microsoft YaHei", "微软雅黑", sans-serif` | 正文字体“微软雅黑” |
| `--font-reading-kai` | `"KaiTi", "楷体", serif` | 正文字体“楷体” |
| 页面标题 | 28 / 36px，600 | 「我的作品」 |
| 作品卡片标题 | 20 / 28px，600 | 作品列表卡片 |
| 对话框标题 | 18 / 26px，600 | 新建/编辑、删除、导出、设置 |
| 小节标题 / 标签 | 13 / 18px，600 | 分组标题、表单项标签 |
| 界面正文 | 14 / 20px，400 | 说明、列表、菜单 |
| 界面辅助 | 13 / 18px，400 | 表单帮助、次要说明 |
| 元信息 / 状态栏 | 12 / 16px，400 | 时间、字数、版本号、快捷键 |
| 按钮 | 14 / 20px，500 | 所有按钮 |
| 编辑区章节标题 | 28 / 38px，600 | 纸面顶部标题输入框，不随正文排版变化 |
| 纸面正文 | 用户设置，默认 18px / 1.8 | 由下方排版令牌控制 |

- 界面字号不小于 12px；字重只用 400 / 500 / 600；正文斜体仅作为编辑器中的格式，不做 UI 强调。
- 字数、百分比、时间等数字使用 `font-variant-numeric: tabular-nums`；千分位用中文区域格式（`36,820`）。
- 只使用系统字体，不打包字体文件；缺失字体按上面的回退链显示。

**正文排版默认值与范围（用户可调，全局设置）：**

| 项目 | CSS 变量 | 默认 | 范围 / 步进 |
|---|---|---|---|
| 正文字体 | `--editor-font-family` | 跟随系统默认 | 系统默认 / 宋体 / 微软雅黑 / 楷体 |
| 字号 | `--editor-font-size` | 18px | 14–28px，步进 1 |
| 行高 | `--editor-line-height` | 1.8 | 1.4–2.4，步进 0.1 |
| 段间距（段后） | `--editor-paragraph-gap` | 12px | 0–32px，步进 2 |
| 首行缩进 | `--editor-indent` | 2 字符 | 0–4 字符，步进 0.5；仅 `text-indent`，不写入文本 |
| 页宽 | `--editor-page-width` | 720px | 560–960px，步进 20；纸张宽度，含左右各 48px 内边距 |

### 2.3 间距、圆角、阴影、动效与层叠

| 项 | 值 |
|---|---|
| 间距基准 | 4px；常用 4 / 8 / 12 / 16 / 20 / 24 / 32 / 40 / 48 / 64 |
| 页面左右留白 | 32px（作品列表）；编辑区至少 24px（纸面外） |
| 卡片内边距 | 24px |
| 对话框内边距 | 24px |
| 控件高度 | 默认 36px；顶栏/工具条紧凑控件 32px；图标按钮 32 × 32px |
| 圆角 | 输入框 6px；按钮/菜单 8px；卡片/纸面 12px；对话框 16px；胶囊 999px |
| 卡片阴影 | `0 1px 2px rgba(42,39,35,.06), 0 8px 24px -16px rgba(42,39,35,.18)`；深色用更强黑色透明度 |
| 对话框阴影 | `0 24px 64px -16px rgba(20,16,12,.32)` |
| 动效 | 悬停 120ms；菜单/弹窗 160ms；主题切换 150ms；缓动 `cubic-bezier(.2,0,0,1)`；尊重 `prefers-reduced-motion` |
| 层叠 | 顶栏 20；下拉/提示 40；遮罩 60；对话框 70；Toast 80 |
| 图标 | `lucide-react` 线性图标，16 / 20px，描边 1.5px；图标按钮必有 `aria-label` 与 tooltip |

**规则：** 不引入清单外的新圆角值；新代码的颜色只能取上表令牌；状态徽标固定胶囊；阴影不重复拼写等价值。

---

## 三、应用外壳布局（App Shell）

| 区域 | 尺寸 | 说明 |
|---|---|---|
| 窗口 | 默认 1280 × 800；最小 1024 × 640 | 使用 Windows 原生标题栏与窗口按钮；不隐藏系统窗口控件；隐藏 Electron 默认菜单栏 |
| 全局顶栏 | 高 56px | 只有底边 1px 细线；作品列表与工作台共用高度 |
| 作品列表内容 | 最大宽 1120px，左右 32px 留白 | 卡片网格 `auto-fill, minmax(360px, 1fr)`，间距 20px |
| 工作台侧栏 | 宽 300px，固定 | 独立滚动；右侧细线；v0.1 不提供拖拽调宽 |
| 编辑工具条 | 高 44px | 仅在编辑区上方（不含全局顶栏） |
| 状态栏 | 高 32px | 底边贴窗口，三组信息 |
| 纸面（paper） | 默认宽 720px，水平内边距 48px，圆角 12px | 宽度不足时收缩到可用宽度减 40px；在编辑区滚动容器内居中 |
| 设置对话框 | 宽 760px，最大高 `100vh − 64px` | 三个标签：排版与主题 / 每日目标 / 数据与关于 |
| 导出对话框 | 宽 560px，最大高 `100vh − 64px` | 结果态替换内容，不弹新窗口 |
| 作品信息对话框 | 宽 560px | — |
| 确认对话框 | 宽 420px | 初始焦点在「取消」 |
| Toast | 最大宽 420px，右下角距边 24px | 低风险成功反馈 |

**层叠与 portal 规则：**

- 所有 Dialog / AlertDialog / DropdownMenu / Toast 等 `position: fixed` 浮层通过 Radix Portal 挂到 `document.body`，不嵌套在长滚动内容内部。
- 顶栏 `z-index: 20`；菜单/提示 40；遮罩 60；对话框 70；Toast 80。对话框按设计覆盖顶栏，因此不使用“顶栏永远最高”的旧模板假设。
- 原生应用窗口内不引入路由库；页面切换由应用状态控制。

**专注模式：** 隐藏顶栏、侧栏、编辑工具条与状态栏，只保留纸面、章节标题、正文与右上角极简胶囊（保存状态 +「退出专注 Esc」）；退出恢复滚动位置、光标与选区。

---

## 四、组件模式

| 模式 | 当前约定 |
|---|---|
| 按钮层级 | 六个变体，见下方「按钮变体与使用规则」。每个页面/对话框最多一个视觉主按钮 |
| 输入框 | `bg-raised` + `border-subtle`；悬停 `border-strong`；聚焦 `border-accent` + 2px focus ring；错误 `border-danger` + 字段下方 13px 危险色文字。标签在上方，13px/600 |
| 表单节奏 | 字段容器 `.form-field` 自身不带外边距，间距由父容器给：`.form-stack` 用 `gap: 16px`；设置面板 `.settings-section` 用 `flex` + `gap: 12px`，节与节之间 `margin-bottom: 32px`。面板内 `.settings-section-title` / `.settings-lead` / `.settings-note` / `.field-error` 的旧外边距一律归零，交给 gap；只允许 `.range-grid`、`.typography-preview`、`.daily-status-card`、相邻 `.form-field` 额外加 4–8px 区分成组 |
| 对话框 | Radix Dialog，`bg-raised`、16px 圆角、遮罩；标题左上，关闭按钮右上；次按钮左、主按钮右。焦点陷阱；打开时按场景设初始焦点；Esc 取消；**点击遮罩不关闭**；关闭后焦点回到触发项 |
| 确认对话框 | 420px；初始焦点「取消」；危险按钮在右；正文写出连带范围与不可恢复提示（v0.1 无回收站） |
| 行内菜单 | Radix DropdownMenu；`⋯` 操作，32px 行高；危险项放分隔线后并用危险色文字；Esc 关闭并把焦点还给触发按钮 |
| Tooltip | 仅用于图标按钮的补充说明，延迟约 400ms；图标按钮自身必须有 `aria-label`；关键信息不只放在 tooltip |
| Toast | Radix Toast，右下角，`role="status"`，约 4 秒自动消失；同一时刻最多 1 条。**错误不使用 Toast**：保存失败用持久错误条，导出失败在导出对话框内联，表单错误在字段旁 |
| 进度 | 4px 高、圆角满；轨道 `border-subtle`/`bg-hover`，填充 `accent`；旁边必须有百分比/实际数值；进度条封顶 100%，数字不封顶 |
| 保存状态 | 图标 + 文字，`aria-live="polite"`：已保存 · HH:mm / 保存中 / 有未保存修改 / 保存失败（可点击重试）。保存失败另有常驻 `danger-soft` 错误条和「重试」 |
| 空态 | 居中：线性图标/简单几何图形 + 标题（18–20px/600）+ 一句说明 + 一个主操作；不用大插画或营销文案 |
| 加载 | 列表加载 >300ms 显示 2 个骨架卡片；按钮内显示忙碌文案并禁用；不使用无限旋转遮罩 |
| 页面级错误 | 占满内容区：错误标题 + 可读原因 +「重试」「退出」，不只显示空白窗口 |
| 编辑器纸面 | `bg-paper`、12px 圆角、细边线、轻阴影；聚焦时边线 accent；正文左对齐、首行缩进只做渲染；空章节占位「从这里开始写正文……」，不参与字数 |
| 专注模式 | 见 §三；`Ctrl+Shift+F` 或工具条按钮进入，Esc 退出 |
| 数据目录 | 设置「数据与关于」内显示绝对路径；提供复制（主进程写剪贴板）与打开文件夹；失败时内联错误 |

**状态覆盖要求：** 所有可点击控件具备 hover、`:focus-visible`、active、disabled 状态；异步操作具备进行中、成功、失败状态；失败错误文案说明原因和下一步。

**按钮变体与使用规则（1.2.1 起全项目统一）：**

`.btn` 是几何基座（36px 高、14px 横向内边距、圆角、无底色无边框），颜色与语义必须由下列六个变体之一给出，不得再自写颜色或新增变体。

| 变体 | 外观 | 语义 | 典型场景 |
|---|---|---|---|
| `.btn-primary` | `accent` 底 + `text-on-accent` 字 | 推进流程 | 新建作品/章节/实体、保存、开始检查、生成、定稿、确认（确认弹窗右键） |
| `.btn-secondary` | `bg-raised` 底 + `border-strong` 边 | 次操作 | 取消、关闭、完成、返回、查看类、去某页 |
| `.btn-ghost` | 透明底 + `text-secondary` 字 | 三级/工具栏/卡内轻动作 | 上移下移、去上下文、导航类、次要入口 |
| `.btn-link` | `accent` 文字、无底无边 | 纯文字链接 | 全选、清空、恢复默认 |
| `.btn-danger` | `danger` 底 + 白字 | 仅确认弹窗内的不可逆动作 | 永久删除、清空回收站、放弃未保存修改并关闭 |
| `.btn-text-danger` | 透明底 + `danger` 字，hover `danger-soft` 底 | 触发危险流程的红字按钮（本身不是最终确认） | 删除单条场景/候选/实体/关系/事件、移除词条、删除素材/模板/配置 |

尺寸三档：默认 36px、`.btn-small` 28px、图标 `.icon-button` 32px / `.icon-button-sm` 28px。危险动作在列表行内一律 `btn-ghost btn-small btn-text-danger`。

六条规则：

1. **一屏一主按钮**：一个页面或对话框只允许一个 `.btn-primary`；页面顶部工具栏与空态、页脚动作行不得同时出现两个主按钮（同一页面里的不同卡片各自只保留一个与其任务对应的主按钮）。
2. **primary 只给推进**：新建、保存、开始、生成、定稿、确认。不给关闭、取消、返回、完成查看、导出、复制。
3. **取消固定 secondary**（弹窗内成对出现在主按钮左侧）；卡片或行内的取消用 `btn-ghost btn-small`。
4. **只读收尾固定 secondary**：关闭、完成、返回列表；预览类弹窗的「关闭」也是 secondary，不得用 primary。
5. **删除分两级**：删除单条 = `btn-ghost btn-small btn-text-danger`（点开确认弹窗）；最终不可逆确认 = 确认弹窗内 `btn-danger` 红底。
6. **CSS 卫生**：禁止用 `!important` 给按钮着色，禁止为同一语义重复定义工具类（如旧的 `.danger-text`、`.btn-danger-text`、`.link-button` 一律不再存在）；新增按钮先查本表再落类名。

---

## 五、可用性与可访问性

- **系统状态可见：** 异步状态必须有明确文案与进度指示；保存状态持续可见，失败不伪装成成功。
- **用户控制与自由：** 浮层同时支持 Esc 与可见关闭按钮；关闭后焦点回到触发元素。
- **一致性与标准：** 相同语义控件（返回、关闭、状态徽标）跨页面同一写法。
- **防止错误 + 帮助恢复：** 删除/覆盖二次确认；错误给出原因与下一步；关闭时保存失败的阻断对话框提供重试、取消关闭、明确放弃三种选择。
- **可访问性底线：** 图标按钮有 `aria-label` 与 tooltip；颜色不是唯一语义；主要表单与对话框键盘可达，焦点可见（2px `--color-focus-ring`，偏移 2px）；对比度按 §2.1；对话框焦点陷阱；尊重 `prefers-reduced-motion`。
- **中文输入法：** 组合输入期间不误触发保存/快捷键/提交；只在 `compositionend` 后校验与调度保存。
- **窗口缩放：** 100% 与 125% 系统缩放；1024×640 起无页面级横向滚动；作品名可截断但操作按钮不消失。v0.1 不做移动端/响应式断点。

---

## 六、组件库与技术约束

沿用 [TECH_STACK.md](./TECH_STACK.md)：

- Radix 原语：Dialog、AlertDialog、Tabs、DropdownMenu、Tooltip、Checkbox、RadioGroup、Slider、Select、Toast；Tailwind 负责布局与样式。禁止引入整套组件库（Element Plus、Ant Design 等）或第二套图标库。
- `tokens.css` 是视觉值的代码唯一出处；`app.css` 中的组件类直接引用这些 CSS 变量。Tailwind 4 通过 `@tailwindcss/vite` 引入基础 reset；未使用的工具类不会被启用。
- 全局样式只保留 token 声明、基础 reset、语义组件类、字体与编辑器 ProseMirror 必要规则。
- 新组件评估顺序：类型完整（strict，无 `any` 泄漏）→ 可访问性 → 主题/CSS 变量定制 → 按需引入与包体积。
- 编辑器样式只作用于 `.stardraft-editor`/ProseMirror 范围，不影响 UI；正文块级元素只有段落。

---

## 七、Do / Don't 清单

### ✅ Do

| 规则 |
|---|
| 颜色、圆角、阴影、应用外壳尺寸一律引用 §二 令牌与 `tokens.css`，不硬编码原始值 |
| 新可复用视觉值先落令牌，再在组件中引用 |
| 固定定位浮层通过 Radix Portal 挂到 `document.body` |
| 图标按钮有 `aria-label` / tooltip；浮层支持 Esc 和可见关闭按钮 |
| 数字用 tabular-nums 与千分位；字数/进度显示实际数值，不仅显示百分比 |
| 状态同时用图标/文字与颜色传达 |
| 删除/覆盖有二次确认；错误说明原因和下一步 |
| 专注模式保留保存状态与退出入口，除此之外不保留控件 |

### ❌ Don't

| 禁止 | 原因 |
|---|---|
| 在组件里写颜色/阴影字面量 | 绕过令牌，改一处漏一处 |
| 引入清单外圆角、透明度或第二套 UI/图标库 | 破坏一致性，增加维护与包体成本 |
| 假设 `position: fixed` 不受祖先影响就直接嵌套渲染 | 深嵌套长页面会错位；统一 portal |
| 仅用颜色区分状态 | 色觉缺失用户无法识别 |
| 用浏览器 `alert`/`confirm` 作为应用对话框 | 无法主题化、不可测；应使用 Radix 对话框组件 |
| 把正文、密钥或 token 写进日志/截图/测试报告 | 隐私与安全 |
| 未经评审引入新的令牌或页面级视觉决策 | 先更新 design/DESIGN 文档并评审 |

---

## 八、已知技术债 / 待收敛项

| 问题 | 现状 | 建议 |
|---|---|---|
| 应用图标/品牌资产未定稿 | v0.1 已创建简化星芒占位图标 `build/icon.ico` | 正式图标在后续版本替换，不影响功能验收 |
| 真实产品窗口的视觉验收 | v0.1 人工验收已由项目所有者确认通过（2026-12-19）；范围见 `v0.1/test-report.md` §四 | 自动化仍不覆盖真实窗口的视觉检查；后续修改界面时继续按清单人工复核 |
| 部分界面控件未逐项走 E2E | 如工具栏加粗/斜体、字体/行高/缩进/页宽控件交互、导出树全选/清空等；详见 `v0.1/test-cases.md` §四 | 后续补自动化或在发布前人工验收，不得视为已覆盖 |
| v0.1 无拖拽侧栏/分栏手柄模式 | 当前侧栏固定 300px，不做可拖拽分栏 | 后续若引入可拖拽分栏，再按“命中区加宽 + 中心常亮细线”模式补充 |

---

## 九、v1.6 新增组件类登记（2026-12-24）

| 类名 | 用途 | 约束 |
|---|---|---|
| `.writing-hud` / `.writing-hud-grip` / `.writing-hud-value` / `.writing-hud-pomodoro` | 写作悬浮条（浮层）：本次时长 / 会话平均速率 / 番茄钟 | **`position: fixed` 浮层、默认贴章节工具栏下方、可拖动可收起**（不占正文排版、不改页宽）；拖动位置只记本机 localStorage、不入库；专注模式不渲染；关掉悬浮条仍计时；速率 < 60s 显示「—」 |
| `.tour-layer` / `.tour-bubble` / `.tour-spotlight` / `.tour-progress` | 互动引导浮层（基础六步） | 锚点不可见时**不铺遮罩**只留居中气泡；末步只有「完成」（示例默认保留，不再有保留 / 删除 / 高级指南三个收尾按钮）；`aria-modal="true"`，Esc = 跳过；层 `z-index: 100`（高于对话框） |
| `.tour-dock` / `.tour-bubble-docked` | 引导第 2 步自己打开新建作品时，气泡作为卡片嵌在对话框标题栏下方 | 必须挂在 `.dialog-content` 内（Radix 会把对话框外的节点 `aria-hidden`，挂 body / 遮罩上读屏读不到）；不覆盖表单字段 |
| `.tour-resume` / `.tour-resume-text` / `.tour-resume-actions` | 上次引导没走完时的首屏确认条（继续 / 从头开始 / 不再提示） | **非模态**，贴顶居中，不拦下方点击；层级低于对话框 |
| `.theme-card` / `.theme-card-main` / `.theme-swatches` | 外观页主题卡片与六令牌色块 | 内置纸感只读；自定义主题只在浅色基底生效 |
| `.font-picker` / `.font-option` / `.imported-font-row` | 正文字体组合框与已导入字体列表 | 浮层宽度 320–480px，必须放得下全名；选中项显示 `使用「xxx」` |
| `.chip` / `.chip-accent` | 星期与筛选小胶囊（`aria-pressed` 表达选中） | 单字标签（一…日），选中用强调色描边，不靠纯色填满 |
| `.about-card` / `.about-head` / `.about-badge` / `.about-tagline` / `.about-facts` | 「数据与关于」页的应用信息卡 | 名字 + `vX.Y.Z` 徽标同行，下接一句定位与三条事实（`dt` 40px 固定列）；卡片用 `bg-paper` + `border-subtle`，不放大插画 |
| `.settings-lookup-row` / `.settings-lookup-name` / `.settings-lookup-unlink` / `.settings-lookup-open` | 设定速查「本章」行：详情按钮 + 行内 `×` 摘除；关联页开详情 | 行 `gap: 2px`，名称省略号；`×` 与开详情均为 22×22 纯图标按钮、默认 `text-muted`，`×` hover 转 `danger`，**不弹确认**（2026-12-25） |
| `.settings-link-hint` / `.settings-link-row` / `.settings-link-check` | 设定速查「关联」页：提示行与「复选框 + 类型 + 名称」整行可点 | 复选框 `flex: 0 0 auto; margin: 0`，行 hover `bg-hover`；勾选即保存，写库期间复选框禁用（2026-12-25） |

**页内页签统一（2026-12-24 起）**：同一内容区里「切分区」一律用 `.setting-library-tabs` + `.setting-library-tab`（纯文字、下边线 2px、选中 `accent`），不再另造卡片式切换器；设定页与作品大纲页共用这一套。页签不放副标题（章节名、字数、未保存属于页脚状态行或章节选择器）。**例外**：左侧栏 300px 内的「设定速查」三档（本章 / 关联 / 全部）沿用既有 `.segmented-button`，窄栏放不下下边线页签；这是沿用旧组件，不算新造切换器。

**设置页数据目录行**：路径框通栏一行（等宽字体、可选中），操作按钮在下方左对齐，不与路径框并排（并排会把按钮挤到框外右侧）。
