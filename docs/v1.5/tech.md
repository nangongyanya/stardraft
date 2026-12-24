# v1.5 tech — 设定图谱（人物关系图谱 · 大纲思维导图）

**版本：** v1.5 / 1.5.0 · Stage 3 技术方案（**2026-12-24 所有者通过**）
**日期：** 2026-12-24
**上游：** [v1.5 PRD](./prd.md)（2026-12-24 确认，2.2 选 A）· [v1.5 design](./design.md)（2026-12-24 通过，D-1 选 A 自动保存）

---

## 一、方案总览与关键取舍

| 编号 | 取舍 | 结论 | 理由 |
|---|---|---|---|
| K-1 | 是否新增数据表 | **零迁移** | 图谱数据全部来自既有 `setting_entities` / `character_relationships`；导图不落库 |
| K-2 | 是否新增 IPC 通道 | **不新增** | 图谱复用「设定」页已加载的 `listEntities` + `listRelationships`；导图复用 `outlines:saveWork` / `outlines:saveChapter`（只加一个可选参数） |
| K-3 | 图渲染技术 | **SVG**（React 直出 `<svg>` / `<g>` / `<text>`） | PRD NFR-04 要求文字可被系统查找与读屏识别；100 节点/300 边在 SVG 下够用 |
| K-4 | 是否引入布局依赖 | **不引入**（手写确定性力导向） | d3-force 会新增依赖、需 TECH_STACK 决策，且默认非确定性；手写 120 行可控且可单测 |
| K-5 | 导图的事实来源 | **渲染层只有一份 `draft: string`**；导图是它的派生视图，编辑即「生成新文本」 | 彻底避免「树与文本两份状态」的漂移，也天然满足 PRD 2.6/2.7 |
| K-6 | 并发冲突校验位置 | **服务层**（`outlines.ts`） | 渲染层校验可被绕过；服务层统一在事务内比较 `updatedAt` |
| K-7 | 拖拽实现 | **Pointer Events + `setPointerCapture`** | 不用 HTML5 DnD（无拖动预览、IME 与触屏表现不一致） |
| K-8 | 图谱详情数据 | 摘要/标签/别名来自列表项；**`chapterIds` 与 `details` 在选中时单条拉取** | `SettingEntitySummary` 已含 aliases/tags/summary，只有「关联 N 章」需要 detail |

**与 PRD FR-01 的一处实现口径修正（不改可见行为）：** PRD 写「一次 IPC 返回实体与关系」，「设定」页的 `loadAll()` 已经用两个既有调用把两者放进同一个状态；图谱分区直接消费这份状态，**进入图谱时不再发任何请求**。语义上仍是「一次加载、无 N+1」，但调用次数是 2 个既有方法而非 1 个新通道——比新增通道更省，也避免同一份数据加载两次。

---

## 二、数据与迁移

### 2.1 零迁移的依据

| 需求 | 现有结构 | 是否够用 |
|---|---|---|
| 节点（人物名、摘要、标签、别名） | `setting_entities`（`type='character'`）+ `SettingEntitySummary`（含 `aliases`/`tags`/`summary`/`updatedAt`） | 够 |
| 关联章节数 | `setting_entity_chapters` → `SettingEntityDetail.chapterIds` | 够（选中时取） |
| 边（一对人物、关系名、描述） | `character_relationships`（无向、`UNIQUE(work_id, low, high, name)`） | 够 |
| 导图 | 不落库，派生自 `works.outline` / `chapters.outline` | 不需要结构 |
| 焦点/筛选/视图位置 | 仅会话内内存，不持久化（design §3.6） | 不需要结构 |

结论：`pnpm db:generate` 应输出 **no changes**；`docs/DATABASE.md` 不改。

### 2.2 快照 / 备份 / 作品包

- 快照（`manual`/`auto`）只覆盖标题/正文/字数，本版不涉及。
- 备份与作品包（v5）导出的是大纲文本，导图不额外产生数据，**格式不变**。
- 图谱分区不写任何「上次筛选」到设置库，避免备份内容出现与本版无关的差异。

---

## 三、`src/core/setting-graph.ts`（纯函数）

```ts
export interface GraphEntityInput {
  id: string
  name: string
  aliases: string[]
  summary: string
  tags: string[]
}
export interface GraphRelationInput {
  id: string
  aId: string
  bId: string
  name: string
  description: string
}
export interface GraphNode {
  id: string
  name: string
  summary: string
  tags: string[]
  aliases: string[]
  degree: number          // 命中的关系条数
  isolated: boolean       // degree === 0
}
export interface GraphEdge {
  id: string
  aId: string
  bId: string
  labels: string[]        // 同一对人物的全部关系名（已排序）
  descriptions: string[]  // 与 labels 一一对应
}
export interface GraphBuildOptions {
  relationNames?: string[]      // 空/未传 = 不筛选
  isolatedOnly?: boolean
  focusIds?: string[]
  focusHops?: 1 | 2
  maxNodes?: number             // 默认 100，仅超阈值时使用
}
export interface GraphStats {
  totalNodes: number
  totalEdges: number
  visibleNodes: number
  visibleEdges: number
  hiddenNodes: number
  capped: boolean
}
export function buildSettingGraph(
  entities: GraphEntityInput[],
  relations: GraphRelationInput[],
  options: GraphBuildOptions,
): { nodes: GraphNode[]; edges: GraphEdge[]; stats: GraphStats }
```

### 3.1 计算顺序（固定，保证可测）

1. **按对聚合**：把 `relations` 按 `(min(aId,bId), max(aId,bId))` 分组为 `GraphEdge`，`labels` 按关系名排序（去重后同名保留全部，因为 `UNIQUE` 已排除同对同名重复）。
2. **关系名筛选**：`relationNames` 非空时，对每个 `GraphEdge` 只保留命中名的 `labels`/`descriptions`；**全部标签都未命中则整条边消失**（design §3.5 的口径：命中后才显示，避免「筛了还显示未选的关系」）。
3. **度数**：`degree` 按筛选后的边计算；`degree === 0` 即 `isolated`（筛选把边筛光的人物也变孤立，符合 design §3.6）。
4. **孤立筛选**：`isolatedOnly` 为真时只保留 `isolated` 节点与零边。
5. **聚焦**：`focusHops` 有值时以 `focusIds` 为起点做 BFS（1 或 2 层），可见节点 = 起点 ∪ 邻居；边仅保留两端都可见的。
6. **上限裁剪**：若可见节点数 > `maxNodes`（默认 100），按 `degree` 降序、`name` 升序、`id` 升序排序取前 `maxNodes`，边再按「两端都存在」过滤；`stats.capped = true`。
7. **稳定排序**：`nodes` 按 `name`（中文按 `localeCompare('zh-Hans-CN')`）、再 `id`；`edges` 按 `(aName, bName, labels[0])` 排。渲染顺序与布局种子都依赖这个顺序，保证同数据同结果。

### 3.2 统计口径

- `totalNodes` / `totalEdges`：未经任何筛选的作品级总数（统计条左段）。
- `visibleNodes` / `visibleEdges`：任何筛选/聚焦/裁剪之后的数量。
- `hiddenNodes = totalNodes - visibleNodes`；为 0 时不显示「（已隐藏 n 人）」。

### 3.3 搜索

`matchGraphNodes(nodes, keyword)`：对 `name` 与 `aliases` 做「去空格 + 小写 + 全半角归一」后的 `includes`；结果按「名称完全相等 > 名称前缀 > 别名命中 > 其他」排序，最多返回 8 条。纯函数，单测覆盖。

---

## 四、`src/core/graph-layout.ts`（确定性布局）

```ts
export interface LayoutOptions { width: number; height: number; seed?: number }
export interface LayoutPoint { id: string; x: number; y: number }
export function layoutGraph(nodes: { id: string; degree: number }[], edges: { aId: string; bId: string }[], options: LayoutOptions): LayoutPoint[]
```

- **种子**：未显式传入时由 `nodes.map(n => n.id).sort().join('|')` 的 FNV-1a 哈希生成，喂给 32 位 LCG 伪随机；同数据必须得到同坐标（单测断言两次调用结果逐位相等）。
- **初始化**：按 `degree` 降序把节点放在半径递增的同心圆上，角度用黄金角 + 种子微扰；最高度数的前 8 个放在半径 `R0` 内环。
- **迭代**：固定 **300 次**（不按时间收敛，保证确定性）。每轮：
  - 斥力：对所有节点对，`F = kRep² / d`，`kRep = sqrt(width * height / n) * 0.9`；
  - 弹簧：每条边 `F = kSpring * (d - restLen)`，`kSpring = 0.02`，`restLen = kRep * 0.8`；
  - 向心：`0.008 * (center - p)`，防止离散；
  - 位移上限 `maxStep = 8px`，坐标裁剪在 `[24, width-24] × [24, height-24]`。
- **复杂度**：O(n² × 300)，n ≤ 100 → ≤ 3M 次距离计算，实测预算 50 ms（见 §九）。
- **不做**：不清空已有坐标做增量（每次全量重算），保证「重新布局」结果与首次打开一致；拖动节点只改渲染层的临时偏移，不进 layout 输入。

---

## 五、`src/core/outline-map.ts`（解析 / 格式化）

```ts
export type MapLineKind = 'heading' | 'item' | 'note' | 'blank'
export interface MapNote { text: string; lineNo: number }
export interface MapNode {
  id: string            // 稳定 id：`${首次出现的行号}`
  text: string
  marker: string        // 原列表符（'-'、'*'、'1.'、'一、'…），新增节点默认 '-'
  headingLevel: number | null  // 标题行才有
  notes: MapNote[]      // 挂在该节点前的备注行（原顺序）
  children: MapNode[]
}
export interface OutlineMapModel {
  nodes: MapNode[]       // 根层级
  rootNotes: MapNote[]   // 首个结构行之前的备注
  notesAfterLast: MapNote[]
  unrecognized: number   // 未识别为结构的行数（= 备注行总数）
  lineEnding: '\n' | '\r\n'
  truncated: boolean     // 超过 2000 行时只解析前 2000 行并置真（PRD FR-12）
}
export function parseOutlineMap(text: string): OutlineMapModel
export function formatOutlineMap(model: OutlineMapModel): string
```

### 5.1 行分类（顺序判定，命中即停）

| 顺序 | 判定 | 结果 |
|---|---|---|
| 1 | 处于代码围栏内（上一个 ``` 未闭合） | `note`（原样保留） |
| 2 | 行 trim 后为空 | `blank`（不参与结构，输出时保留空行的相对位置由所属块决定） |
| 3 | 行 trim 后以 ``` 开头 | 围栏切换 + `note` |
| 4 | 行首缩进 + `#+ ` 标题 | `heading`（`headingLevel = #个数`，缩进也记录） |
| 5 | 行首 `#+ ` 标题（无缩进） | `heading` |
| 6 | 行首缩进 + 列表符 + 文字 | `item`（层级由缩进推断） |
| 7 | 行首列表符 + 文字（无缩进） | `item`（0 层） |
| 8 | 其他 | `note` |

- **列表符白名单**（`MARKER_RE`）：`[-*+·•]`、`\d{1,3}[.)、]`、`[（(]\d{1,3}[）)]`、`[一二三四五六七八九十百千]+[、.]`。列表符后必须跟至少一个空白或直接跟文字（`1.文字` 与 `1. 文字` 都识别）。
- **缩进宽度**：制表符 = 4、全角空格 = 2、半角空格 = 1；累加得到 `indentWidth`。
- **层级推断**：把所有 `item` 行的 `indentWidth` 去重排序，`层级 = 该宽度在序列中的下标`。因此 2/4 空格混用、Tab 与空格混用都能正确分层；缩进跳级（0 → 8）不会补出空节点。
- **父级归属**：层级 l 的行挂到「它之前最近的、层级 < l 的行」；没有则为根节点。标题行与列表行共用这套「最近父级」规则，标题的 `headingLevel` 只用于格式化前缀。标题层级按「`#` 个数 − 全文最小 `#` 个数」归一，因此从 `##` 起写的文档不会被整体压平。
- **备注归属**：为保证「无编辑即原样归位」，备注挂到「它**之后**最近的结构行」并作为前置备注随该节点输出（实现口径，2026-12-24 按保序修正）；首个结构行之前的记 `rootNotes`；最后一个结构行之后的记 `notesAfterLast`。备注不参与层级、不可拖动。

### 5.2 格式化（`formatOutlineMap`）

- 输出行序：`rootNotes` → 逐节点 DFS（`notes` → 自身行 → 子节点）→ `notesAfterLast`。
- `item` 行：`'  '.repeat(depth) + marker + ' ' + text`；`heading` 行：`'#'.repeat(headingLevel) + ' ' + text`（标题行不缩进）。
- **空节点规则**（PRD FR-08）：`text` 为空且有子节点 → 输出 `'  '.repeat(depth) + marker + ' '`（保留为分组）；无子节点 → 整行丢弃。
- 换行符按 `model.lineEnding` 还原；文件末尾不额外加空行。
- **往返不变量**（单测断言）：
  1. `format(parse(x)) === format(parse(format(parse(x))))`（幂等）；
  2. 只读（不编辑）进入导图再退出，文本**字节不变**（实现上：无编辑时根本不会调用 `format`）；
  3. 任何 `note` 行的文本与相对顺序在往返后不变。

### 5.3 2000 行上限

- 超过 2000 行：只解析前 2000 行并 `truncated = true`，界面上禁用结构编辑、只读展示 + 提示「大纲超过 2000 行，导图暂不支持编辑，请先在文本里拆分」（PRD FR-12 的护栏）。

---

## 六、IPC 契约

### 6.1 变更通道（仅两个，均向后兼容）

| 通道 | 变更 |
|---|---|
| `outlines:saveWork` | 请求增加可选 `expectedText: string` |
| `outlines:saveChapter` | 请求增加可选 `expectedText: string` |

`src/shared/schemas.ts`：

```ts
export const workOutlineSaveRequestSchema = z
  .object({ workId: idSchema, text: z.string(), expectedText: z.string().optional() })
  .strict()
export const chapterOutlineSaveRequestSchema = z
  .object({ chapterId: idSchema, text: z.string(), expectedText: z.string().optional() })
  .strict()
```

`src/shared/api.ts`：

```ts
outlines: {
  saveWork(workId: string, text: string, expectedText?: string): Promise<Result<WorkTree>>
  saveChapter(chapterId: string, text: string, expectedText?: string): Promise<Result<WorkTree>>
}
```

- 未传 `expectedText` 时行为与 v1.3 完全一致（既有调用方零改动）。
- 不新增通道、不新增事件；图谱零 IPC。

### 6.2 错误码

冲突复用既有 `CONFLICT`，文案由服务层给出：

```ts
throw new AppError('CONFLICT', '这部大纲在别处刚被修改过，请重新加载后再保存。')
```

渲染层以 `code === 'CONFLICT'` 判定，走 design §4.6 的冲突条，不用文案匹配。

---

## 七、主进程实现

### 7.1 `src/main/services/outlines.ts`

```ts
export function saveWorkOutline(db: Db, workId: string, text: string, expectedText?: string): WorkTree
export function saveChapterOutline(db: Db, chapterId: string, text: string, expectedText?: string): WorkTree
```

- 在既有事务内、`UPDATE` 之前插入比较：`if (expectedText !== undefined && work.outline !== expectedText) throw CONFLICT`。
- 章节版先按 `chapterId` 读该章节的 `outline` 再比较；`expectedText` 指的是**该章节大纲的文本基线**（不是作品大纲，也不是 `updatedAt`）——用文本比对而非时间戳，避免正文保存等无关写操作推进 `updatedAt` 时误判冲突。
- 其余逻辑（刷新 `updatedAt`、bump 作品、搜索队列）一律不动。
- 单测：值相同 → 成功；值不同 → `CONFLICT` 且库里大纲未变；不传 → 成功（旧行为）。

### 7.2 `src/main/ipc/handlers.ts`

两个 handler 透传第三个参数；其余不改。`src/preload/index.ts` 相应加可选参数（签名与 `api.ts` 一致）。

### 7.3 测试桥（仅 E2E）

在 `src/main/index.ts` 的 `globalThis.__stardraftTest` 增补一个钩子：`setOutlineText(kind, targetId, text)`（直接写库、bump `updatedAt`，用于制造「别处改过」）。仅 `STARDRAFT_E2E=1` 时暴露。

---

## 八、渲染层

### 8.1 图谱（`SettingGraphView.tsx`）

```
SettingGraphView
├── GraphToolbar        搜索 / 关系筛选 / 孤立开关 / 聚焦 / 图标按钮组
├── GraphCanvas         <svg>：<g class="graph-viewport"> 下挂边、标签、节点
├── GraphDetailPanel    320px（窄窗为底部抽屉）
├── GraphStatsBar       共 N 人 · M 条关系 ｜ 当前显示 X 人 ｜ 缩放 100%
└── GraphEmpty / GraphError
```

- **数据**：props 直接接收 `entities: SettingEntitySummary[]` 与 `relationships: CharacterRelationship[]`（由 `SettingLibraryView` 的 `loadAll()` 提供），组件内 `useMemo` 调 `buildSettingGraph`。不新增请求。
- **选中时补详情**：`onSelect(id)` → 若 `detailCache` 无该项则调 `settingLibrary.getEntity(id)`（单条，带 loading 骨架），失败不影响节点与边显示，只在详情面板显示「详情读取失败，重试」。
- **布局**：`layoutGraph` 只在「首次挂载 / 节点集合变化 / 点重新布局 / 容器尺寸变化（ResizeObserver，120ms 防抖）」时重算；缩放与平移只改变 `<g>` 的 `transform`，不重算、不触发 React 重渲染（用 ref 直写 `setAttribute`）。
- **缩放/平移**：`scale ∈ [0.3, 3]`；滚轮 `scale *= exp(-deltaY * 0.0015)`，以指针为锚点换算平移；拖动空白 `pointerdown` → `setPointerCapture` → `pointermove` 更新 `translate`。
- **淡化**：非邻居用 `opacity: .45`（属性写 SVG `opacity`，CSS 只给 hover/focus 颜色）。
- **边标签**：按 design §3.5 的三条显示策略计算「哪些边常显」；常显时调 `placeEdgeLabels`（贪心避让，见 §四/§十 T-3），冲突超过 3 次偏移则本次不显示该标签（悬停仍可见）。
- **键盘**：节点 `<g tabIndex={0} role="button">`，按 `buildSettingGraph` 的稳定顺序生成 Tab 序；`onKeyDown` 处理 Enter/Space/Esc；
- **空态/错误/护栏**：直接对应 design §3.9 的五个分支；阈值 300 实体 / 1000 关系在 `buildSettingGraph` 外由组件判定后传 `maxNodes: 100`。

### 8.2 导图（`OutlineMindMap.tsx`）

- **输入**：`value: string`（当前 `draft`）、`readOnly: boolean`、`onChange(next: string)`。
- **派生**：`const model = useMemo(() => parseOutlineMap(value), [value])`。
- **编辑**：任何结构操作都作用于 `model` 的一个**浅拷贝**（`cloneModel`），操作完调 `formatOutlineMap(next)` 得到新文本，再 `onChange(newText)`；**组件内不保存第二份文本状态**。
- **保存**：`onChange` 由 `OutlineView` 实现为 `setWorkDraft(next) + armWorkSave()`（章节同理），因此完全复用既有 800 ms 防抖 / 5 s 上限 / flush / 失败保持 dirty 的逻辑，不需要新代码路径。
- **无编辑不重写**：进入导图只解析不格式化；只有发生结构操作才产生新文本——保证「看一眼导图就退出」不改字节。
- **折叠状态**：`Set<string>`（节点 id）存在组件 state，切视图即丢弃（不进文本、不落库）。
- **行内编辑**：受控 `<input>`；`compositionstart/end` 期间不提交、不 arm 保存（沿用既有 IME 规则）。
- **拖拽**：`pointerdown` 记录源行 → `pointermove` 计算「插入到目标行的下一行位置」→ `pointerup` 提交；拖拽过程只画指示线（`<div class="outline-map-drop-line">`），不改 model。
- **只读**：`readOnly` 时全部编辑入口禁用，工具栏按钮 `disabled` 并给 Tooltip 原因。
- **产物约束**：`id` 基于「首次出现行号」，纯前端用，不落库；每次 parse 重建，不做跨解析引用。

### 8.3 `OutlineView.tsx` 改造点

- 新增 `mode: 'text' | 'map'`（作品面板与章节面板各一份，会话内记忆）。
- `mode === 'map'` 时：`md-split` 用 `hidden` 隐藏（保留 DOM 与光标位置，切回即恢复）；`MarkdownSplitToggle` 同样隐藏。
- 面板头部 `outline-panel-actions` 最左插入 `OutlineModeSwitch`。
- 冲突：`saveWork/saveChapter` 的失败若是 `CONFLICT` → 置 `conflict = true` 并渲染冲突条；「重新加载」＝重新拉 `tree` 覆盖 draft（丢弃改动），「留在导图」＝仅关闭提示条。
- 「未识别行」提示条来自 `model.unrecognized`。

### 8.4 样式

新增两段 CSS：`/* v1.5 人物图谱 */`、`/* v1.5 大纲导图 */`，类名以 `.setting-graph-` / `.outline-map-` / `.graph-segmented` / `.outline-mode-switch` 开头；颜色只取 `tokens.css` 变量（DESIGN §2.3 规则）；不新增圆角与阴影值。

---

## 九、性能预算与测量

| 场景 | 预算 | 测量方法 |
|---|---|---|
| `buildSettingGraph`（100 实体 / 300 关系） | ≤ 5 ms | 单测里 100 次取中位数 |
| `layoutGraph`（100 节点 / 300 边，300 轮） | ≤ 50 ms | 单测里跑 10 次取中位数 |
| 图谱首屏（含 React 挂载，50 人/120 边） | ≤ 300 ms（PRD SC-01 的 1.5 s 含数据库读取，留足余量） | E2E 打点：进入分区 → 画布首个节点可见 |
| 缩放/平移单帧 | ≤ 16 ms（只改 transform） | 手动 + Performance 面板抽查 |
| `parseOutlineMap`（2000 行，4 层） | ≤ 15 ms | 单测 |
| `formatOutlineMap`（2000 节点） | ≤ 10 ms | 单测 |
| 导图展开 500 节点 | ≤ 300 ms | E2E 打点（PRD NFR-02） |

- 单测里对时间预算只做「宽松断言」（如 ≤ 3× 预算），避免 CI 抖动误报；真实数字记入 `test-report.md` 并注明机器负载。

---

## 十、T-1..T-8 裁定

| 编号 | 问题 | 裁定 |
|---|---|---|
| T-1 | SVG / Canvas | **SVG**（K-3） |
| T-2 | 布局依赖 | **不引入**，手写确定性力导向（K-4）；在 TECH_STACK §4 记一条否决记录 |
| T-3 | 边标签避让 | 贪心：标签按边中点 y 排序，逐个放入，与已放置矩形相交则沿曲线法线 ±12px 尝试 3 次，仍冲突则本次不显示（悬停可见） |
| T-4 | 解析规则表 | 见 §五（白名单 + 缩进归一 + 围栏 + 最近父级 + 备注归属） |
| T-5 | 冲突校验位置 | **服务层**（K-6），`CONFLICT` 错误码，`expectedText` 可选 |
| T-6 | 拖拽实现 | **Pointer Events**（K-7）；IME 组字期间不响应 Enter 提交 |
| T-7 | 图谱 IPC 结构 | **零新增通道**，复用既有 `listEntities` / `listRelationships`（§一 口径修正），详情单条拉取 |
| T-8 | 布局计算时机 | 挂载 / 节点集变化 / 手动重排 / 容器尺寸变化（ResizeObserver + 120 ms 防抖）；缩放平移不重算 |

---

## 十一、测试计划

### 11.1 单元（`tests/unit/`）

| 文件 | 覆盖 |
|---|---|
| `outline-map.test.ts`（新增） | 两类列表符/四种缩进宽度归一；跳级不补空节点；备注与 `rootNotes`/`notesAfterLast` 归属；代码围栏内不解析；标题与列表混用；空节点有/无子节点的丢弃规则；`format` 幂等；`lineEnding` 保留；2000 行截断 |
| `setting-graph.test.ts`（新增） | 同对多关系聚合与排序；关系名筛选只保留命中标签、全不命中边消失；筛后孤立判定；`isolatedOnly`；聚焦 1/2 跳与边过滤；100 节点裁剪与 `capped`；统计口径；搜索排序 |
| `graph-layout.test.ts`（新增） | 同输入两次布局逐位相等；坐标落在边界内；节点不重叠下限（最小间距 > 8px 的比例 ≥ 90%）；100 节点耗时 |
| `outlines-conflict.test.ts`（新增于 integration 或 unit） | `expectedText` 相同/不同/未传三条路径 |

### 11.2 集成（`tests/integration/`）

| 用例 | 断言 |
|---|---|
| `outlines` 保存带正确 `expectedText` | 返回新 `WorkTree`，`updated_at` 前进，搜索队列被触发 |
| `outlines` 保存带过期 `expectedText` | 返回 `CONFLICT`，库内 `outline` 未变，作品 `updated_at` 未变 |
| 章节大纲冲突 | 同上，且章节 `updated_at` 未变 |
| handler 契约 | 第三个参数透传；schema 拒绝多余字段（`.strict()`） |

### 11.3 E2E（`tests/e2e/v15.spec.ts` 新增）

1. 50 人/120 关系夹具 → 打开「设定 → 人物图谱」→ 统计条数字正确、孤立节点虚线、一对三关系显示 3 行标签。
2. 选中节点 → 详情字段齐全 → 点「在设定中编辑」落到对应人物表单。
3. 关系名筛选 → 边消失、人物变孤立 → 清空筛选恢复；「只看孤立」只剩孤立人物。
4. 聚焦 1 跳 → 非邻居不渲染、统计条显示隐藏数。
5. 大纲切「导图」→ 4 层层级正确、备注灰字 → 改 5 处（含拖拽排序、提升、删除带子节点确认）→ 切回文本核对内容与字数。
6. 导图未保存/保存失败时切作品 → 出现未保存提示。
7. 冲突：用测试钩子从旁改大纲 → 导图保存 → 冲突条出现 → 选「留在导图」内容保留；再选「重新加载」文本被覆盖为库内版本。
8. 只读作品（`readOnly`）下导图与图谱的写入口全部禁用。

### 11.4 门禁

`pnpm typecheck` / `pnpm lint` / `pnpm build` 通过；`pnpm test` 全绿；`pnpm test:coverage` 行覆盖 ≥ 80%（`core/outline-map.ts`、`core/setting-graph.ts`、`core/graph-layout.ts` 目标 ≥ 90%）；`pnpm test:e2e` 全绿；`pnpm db:generate` 输出 no changes。

---

## 十二、文档与配置同步清单

| 文档 | 动作 |
|---|---|
| `docs/DATABASE.md` | **不改**（零迁移） |
| `docs/specs/TECH_STACK.md` §4 | 新增一条决策：v1.5 不引入图布局依赖（手写确定性布局），并记录 SVG 直出的理由 |
| `docs/v1.5/test-report.md` | Stage 4 新建，记录门禁数字、性能实测、已知限制 |
| `docs/INDEX.md` / `task-plan.md` / `progress.md` / `AGENTS.md` | 随阶段推进同步 |
| `package.json` | 已是 `1.4.0`；本版交付后是否升 `1.5.0` 待所有者定（沿用「同号交付」惯例） |

---

## 十三、风险与缓解

| 风险 | 影响 | 缓解 |
|---|---|---|
| 大纲文本形态千奇百怪，解析/回写破坏原文 | 高（数据破坏） | 只重写「入图行」，备注原样归位；无编辑不写；幂等与往返单测；E2E 用真实形态夹具 |
| 首次编辑导图导致缩进被规范化（2 空格） | 中（可见变化） | 在 design/文案层面的提示条与已知限制里写明；`test-report.md` 记为已知行为 |
| SVG 在 100 节点 + 300 边 + 标签下卡顿 | 中 | 缩放只改 transform；标签按策略省略；超阈值裁到 100 人；预算实测 |
| 布局非确定性导致「跳来跳去」 | 中 | 固定种子 + 固定 300 轮 + 稳定排序；单测断言逐位相等 |
| `expectedText` 引入后旧调用方误传 | 低 | 参数可选；只在导图保存时传；schema `.strict()` |
| 图谱与设定页数据不同步（另一窗口改了关系） | 低 | 进入分区时用 `loadAll()` 的当前状态；不加实时同步，重进即一致（PRD §六 已声明） |

---

## 十四、实施顺序（每步可独立验证）

| 步 | 内容 | 完成判据 |
|---|---|---|
| 1 | `core/outline-map.ts` + `tests/unit/outline-map.test.ts` | 往返/幂等/备注/围栏全绿，无 UI 改动 |
| 2 | `core/setting-graph.ts` + `core/graph-layout.ts` + 单测 | 筛选/聚焦/裁剪/统计/确定性全绿 |
| 3 | `outlines` 服务 + schema + handler + preload 的 `expectedText` + 集成测试 | 冲突路径可测，旧调用不受影响 |
| 4 | `OutlineMindMap` + `OutlineView` 模式切换（读、折叠、选中、就地编辑、结构编辑、保存、冲突条） | `v15.spec.ts` 第 5–7 条通过 |
| 5 | `SettingGraphView` + `SettingLibraryView` 第 4 分区（画布、详情、筛选、搜索、空态） | `v15.spec.ts` 第 1–4、8 条通过 |
| 6 | 全量门禁 + 性能实测 + `docs/v1.5/test-report.md` | 见 §11.4 |

---

## 十五、本方案不引入

- 任何图可视化/布局依赖（cytoscape、vis-network、react-flow、d3-force 等）。
- Canvas / WebGL 渲染、动画循环、物理引擎常驻 rAF。
- 新表、新列、新迁移；图谱状态或导图状态落库。
- 新 IPC 通道与事件（除 §6.1 的参数扩展）。
- 新按钮变体、新颜色字面量、新圆角/阴影值。
- 第二份大纲数据（`.mind`/`.opml`）与导出图片。

---

## 十六、下一步与确认

1. 确认 §一 的 K-1..K-8 与 §十 的 T-1..T-8 裁定（尤其 K-2「图谱零新增 IPC，复用设定页已加载数据」、T-2「不引布局依赖、手写 300 轮确定性布局」）。
2. 确认 §五 的解析规则表与空节点规则（这是数据安全的关键面）。
3. 确认后进入 Stage 4 实现，按 §十四 六步推进。

## 确认

| 项 | 状态 |
|---|---|
| §一 关键取舍 K-1..K-8 | ✅ 已通过（2026-12-24，含 K-2 图谱零新增 IPC） |
| §五 解析规则与格式化 | ✅ 已通过（2026-12-24） |
| §六 IPC 变更（`expectedText`） | ✅ 已通过（2026-12-24） |
| §十一 测试计划与门禁 | ✅ 已通过（2026-12-24） |

## 变更记录

| 日期 | 变更 |
|---|---|
| 2026-12-24 | 首版起草：零迁移 + 零新 IPC；三支纯函数（`outline-map` / `setting-graph` / `graph-layout`）；大纲保存增加可选 `expectedText` 并在服务层校验；导图以「编辑即生成新文本」保证单一事实源；T-1..T-8 全部裁定；含性能预算、测试计划、实施顺序与风险 |
| 2026-12-24 | 所有者回「tech 通过」：§一 取舍（含 K-2 零新增 IPC）、§五 解析规则、§六 IPC 变更、§十一 测试计划整体通过，进入 Stage 4 实现 |
| 2026-12-24 | 实现期修正（K-6 落地口径）：冲突校验由 expectedUpdatedAt（比对 updatedAt）改为 expectedText（比对已存大纲文本）。原因：works.updatedAt / chapters.updatedAt 会被正文保存等无关写操作推进，全量 E2E 中 v03 的既有检索用例因此被误判冲突（保存失败 + 关闭握手阻塞）。参数名、schema（z.string().optional()）、服务层比较、渲染层基线（workSavedRef / chapterSavedRef）与集成测试同步改写，接口仍为可选参数、旧调用方零改动 |
