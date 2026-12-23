# v1.4 技术方案 — 结构整理（导入拆章 · 跨卷整理 · 按章导出）

> 星尘手稿（Stardraft）· 技术方案文档 · Stage 3
> **状态：** ✅ 已确认（2026-12-24 起草，三处口径 T-1/T-2/T-3 当日裁定，所有者回「v1.4 tech 通过」）。**Stage 4 实现按 §十一 顺序进行。**上游已确认：[prd.md](./prd.md)（2026-12-24）、[design.md](./design.md)（2026-12-24）。
> **本文档不确定产品范围**；与 PRD 冲突以 PRD 为准，与 design 冲突以 design 为准——发现冲突时按 §十四 列出，等所有者裁定，不自行改产品行为。

**版本：** v1.4 / 1.4.0
**当前基线：** package `1.2.1`，HEAD `40d62b6`；Electron 45.8.2 / React 19.3.1 / TipTap 3.35.2 / better-sqlite3 13.2.0 / TypeScript 5.9.3 / Vitest 5 / Playwright。**本版不新增依赖。**

---

## 一、方案总览与关键取舍

| 能力 | 落点 | 关键取舍 |
|---|---|---|
| 导入拆章 | 新增纯函数 `src/core/import-split.ts`；`src/main/services/imports.ts` 增加「拆章批次」路径，旧路径保留 | 拆章在**主进程内存**里完成，渲染层只拿候选摘要；正文不来回过 IPC |
| 章节跨卷移动 | `src/main/services/chapters.ts` 新增 `moveChapters`（单章/批量同一实现） | 落点只有「卷末 / 某章之前」→ 只需两次 `sortOrder` 重排，不引入分数排序 |
| 按章导出 | `src/main/services/export.ts` 新增分文件准备 + `src/main/index.ts` 目录选择与逐章落盘 | **逐章生成逐章落盘 + 进度事件**，不做「全部生成完再写」（300 章 DOCX 会把内存打满） |
| 数据层 | **零迁移**：`chapters.volumeId` / `sortOrder` 已存在；导入规则存 `settings` 键值 | 不新增表、不改列、不写 snapshot 表结构 |

三条贯穿全篇的取舍：

1. **预览数据留在主进程。** 3 MB 稿拆成 120 章，全文约 3 MB；若整包回传渲染层，每一次规则调整都要搬 3 MB。改为：`imports:preview` 只回传 `{ candidateId, title, firstLine≤80 字, wordCount, flags }`，提交时凭 `batchId + candidateId` 取主进程内存正文。
2. **移动只碰两列。** `volumeId` 与 `sortOrder`，加上 `works.updatedAt`。不碰 `contentJson`、`wordCount`、`status`、`outline`，不写 `today` 统计，不标搜索脏。
3. **导出分两段失败。** 生成前先做一次「预检」（读全部所选章节 row + 校验 contentJson），预检失败一个文件都不写；预检通过后逐章生成+落盘，单章失败进 `failures[]` 继续。

---

## 二、数据与迁移

### 2.1 零迁移的依据

现有 schema（`src/main/db/schema.ts`）：

- `chapters.volumeId` 外键 → `volumes.id`；`chapters.sortOrder` integer，索引 `idx_chapters_volume_order (volume_id, sort_order)`。
- `volumes.sortOrder` 同理。跨卷移动**只需要改这两列**，结构上已经支持。
- 无 `(volume_id, sort_order)` 唯一约束 → 事务内先腾位置再落位不会撞约束。

因此本版 **不生成 Drizzle 迁移**，`pnpm db:generate` 必须输出「无变更」；若出现迁移文件即为方案偏差，需回退。

### 2.2 导入规则的存储

- `settings` 表是通用键值表（`key` / `value_json` / `updated_at`，带 `json_valid` 约束）。
- 新增键 `import.splitRules`，值形如：

```json
{ "heading": { "pattern": "di-nzhang", "custom": "" }, "separator": { "enabled": false, "tokens": ["***", "---"] } }
```

- 读写走 `src/main/services/settings.ts` 现有机制；**不做自动记忆副作用**：只在用户点「导入」成功提交后写一次，取消/失败不写。
- 校验用 Zod（`src/shared/schemas.ts` 新增 `importSplitRulesSchema`），非法值回落默认。

### 2.3 快照与备份（见 T-1）

`chapter_snapshots` 存的是**单章正文快照**（`title/contentJson/wordCount/note/kind`），它恢复不了「章节属于哪一卷、排第几」。因此「移动前自动建快照、可用历史快照恢复」在现有数据模型下**做不到**，见 §十四 T-1 的修正建议。

---

## 三、导入拆章引擎（`src/core/import-split.ts`）

纯函数、无 IO、无 Node API，可在 Vitest 直接跑。

### 3.1 输入输出

```ts
export type HeadingPattern = 'di-nzhang' | 'chapter-n' | 'markdown-h2' | 'bracket' | 'custom'

export interface SplitRules {
  heading: { pattern: HeadingPattern; custom: string } | null
  separator: { tokens: string[] } | null
}

export type CandidateFlag = 'no_title' | 'title_too_long' | 'duplicate' | 'exists'

export interface SplitCandidate {
  index: number          // 1 起
  title: string          // 已清洗；可能为空串（落库时回退「第 N 章」）
  text: string           // 正文，不含标题行
  wordCount: number
  flags: CandidateFlag[]
}

export interface SplitIgnored {
  line: number           // 原文行号，1 起
  text: string           // 摘要由渲染层截断，核心层给全文
}

export interface SplitResult {
  candidates: SplitCandidate[]
  ignored: SplitIgnored[]
}

export function splitImportText(
  text: string,
  rules: SplitRules,
  existingTitles: ReadonlySet<string>,
): SplitResult
```

### 3.2 算法

1. **归一**：`text.replace(/\r\n?/g, '\n')`，去掉 BOM；按 `\n` 切行。
2. **第一遍（标题切点）**：逐行用规则匹配；命中行 = 新章节起点，标题取该行清洗值，正文从下一行开始。第一条标题之前的所有非空行 → `ignored`（前言/书名）。
3. **第二遍（分隔符）**：在每一章的正文区间内，扫描「整行 trim 后等于某个 token」的行作为切点，切成子段；子段各自成为候选，标题继承 `原标题`（首段保留原标题，后续段用 `原标题（二）`）。若子段正文为空 → 丢弃并计入 `ignored`。
4. **无规则或零命中**：若 `heading === null && separator === null`，整篇作为 1 个候选（标题由文件标题提供，`flags` 含 `no_title`）；若启用了规则但零命中，**返回空候选**，由渲染层走 design §3.4 的空态（不自作主张整篇导入）。默认三类规则全不勾（T-2 已裁定），故默认状态下永远走「整篇 1 个候选」。
5. **字数**：`countText(candidate.text)`（`src/core/word-count.ts` 现有函数），保证与提交后 `countDoc(doc)` 一致——集成测试要断言「预览字数 = 落库章节字数」。
6. **标记**：
   - `no_title`：标题为空或只有占位；
   - `title_too_long`：清洗后 > 120 字；
   - `duplicate`：与本批次其他候选标题重复（大小写与全半角按原样比较，不做模糊）；
   - `exists`：与 `existingTitles` 命中（目标卷已有章节标题）。

### 3.3 标题清洗

`cleanImportedTitle(line)`：

- 去行首 `#` 与后续空格（任意级 Markdown 标题）；
- 去包裹的 `**`、`【】`、`[]`、`（）`；
- 折叠连续空白为单个空格，trim；
- 截断 120 字（保留原值到 120 字，超出部分丢弃并在 `flags` 标 `title_too_long`）；
- 结果为空串时在下游回退 `第 ${index} 章`（落库前完成，核心层不回填）。

### 3.4 内置标题模式（硬编码于 core，便于测试）

| pattern | 正则（示意） | 说明 |
|---|---|---|
| `di-nzhang` | `^\s*第\s*[0-9零一二三四五六七八九十百千两]+\s*[章回节卷]\b?.*$` | 中文数字与阿拉伯数字都吃 |
| `chapter-n` | `^\s*chapter\s+\d+\b.*$`（忽略大小写） | 英文稿 |
| `markdown-h2` | `^\s*#{1,3}\s+\S.*$` | Markdown 标题（1–3 级） |
| `bracket` | `^\s*【[^】]{1,80}】\s*$` | 短标题独占一行 |

### 3.5 自定义正则的安全边界（ReDoS）

- 用户输入长度上限 200 字符；编译失败 → 返回 `validation('正则无效：…')`，不执行。
- 只允许单行匹配：统一以 `m` 标志执行，并**逐行** `test()`，不把整篇稿作为一个字符串跑（3 MB 单串 + 恶意回溯会卡死主进程）。
- 单文件行数上限 200,000 行（≈ 现有 5 MB 上限的合理行数）；超出直接拒绝并提示。
- 每次 `test()` 前不缓存 `lastIndex`（`g` 标志时手动 `lastIndex = 0`）。

### 3.6 拆分点（design §4 的「在此处拆分」）

`splitCandidateAtParagraph(candidate, paragraphIndex)`：把 `candidate.text` 按 `\n` 分组为段落（连续非空行为一段），在指定边界切两段，返回两个候选（标题 `原标题（上）` / `原标题（下）`）。**这是渲染层操作，不需要 IPC**——候选正文已经在渲染层？不，正文在主进程（§1 取舍 1）。因此该操作走 `imports:previewEdit`（见 §四）在主进程完成，渲染层只拿回新的候选摘要。为了少一次往返，`candidateSummary` 不携带全文，但**携带 `preview`（前 30 字）与 `tail`（后 30 字）**，让作者能判断切点位置。

### 3.7 选择文件后的静默预检（design §3.1 建议条）

选完文件后，渲染层用**默认标题模式（`di-nzhang`）+ 分隔符全关**直接调一次既有的 `imports:preview`，只取返回值的 `candidates.length` 与 `candidates[0].title`：

- `count >= 2` → 规则区上方显示建议条「这个文件里识别到 {n} 个疑似章节（如「{首个标题}」），是否按标题拆分？ [ 按标题拆分 ]」；点它＝勾选「按标题识别」并自动进入第二段（等同点「下一步：预览」）。
- `count <= 1` → 不显示建议条，界面与本版之前完全一致（普通 txt 导入零打扰，`app.spec.ts` 既有用例不受影响）。
- **不新增 IPC、不新增主进程状态**：预检就是一次正常 `imports:preview` 调用，其结果同时成为进入第二段时的首屏预览（不重复跑）；再次改规则时照常重跑。
- 预检失败（编码/超限）与主流程用同一套错误码，不额外提示两遍。

---

## 四、IPC 契约

### 4.1 新增通道（`src/shared/ipc.ts`）

| 常量 | 通道名 | 用途 |
|---|---|---|
| `importsPreview` | `imports:preview` | 读文件 + 拆章 + 返回候选摘要（也可用于改规则重跑） |
| `importsPreviewEdit` | `imports:previewEdit` | 预览内编辑：合并 / 拆分 / 重命名 / 忽略 / 恢复 / 重置 |
| `chaptersMove` | `chapters:move` | 单章或批量跨卷移动 |
| `exportRunFiles` | `export:runFiles` | 执行「每章一个文件」导出（目录由主进程弹出选择） |
| `exportProgress`（事件） | `export:progress` | 主进程 → 渲染层进度事件 |

### 4.2 变更通道

- `imports:pick` 不变（仍返回路径列表）。
- `imports:commit` 请求扩展：`{ batchId, volumeId, items: [{ candidateId, title }], conflict: 'append' | 'skip' }`；响应保持 `{ tree, today, importedChapterIds }`。**旧字段 `orderedClientIds` 移除**（内部 API，无外部兼容负担），随之更新 `tests/unit`、`tests/integration` 与 `app.spec.ts` 的调用点。
- `export:run` 请求扩展 `mode: 'single' | 'perChapter'`；`perChapter` 时忽略 `prepared.data`，改走 §4.4 流程。旧请求（无 `mode`）按 `single` 处理，保证既有 E2E 不改。

### 4.3 请求/响应形状（Zod 定义在 `src/shared/schemas.ts`）

```ts
// imports:preview
{ paths: string[], rules: SplitRules, volumeId: string | null }

// → 
{
  batchId: string
  files: Array<{
    fileName: string
    error?: { code: 'read_failed' | 'encoding' | 'empty' | 'too_large' | 'regex_invalid'; message: string }
    candidates: Array<{ candidateId: string; title: string; head: string; tail: string; wordCount: number; flags: CandidateFlag[] }>
    ignored: Array<{ line: number; text: string }>
  }>
}

// imports:previewEdit
{ batchId: string, op: 'merge' | 'split' | 'rename' | 'ignore' | 'restore' | 'reset' | 'setIgnoreTarget',
  candidateIds: string[], title?: string, paragraphIndex?: number, ignoredLine?: number, target?: 'prev' | 'next' | null }

// chapters:move
{ chapterIds: string[], targetVolumeId: string, beforeChapterId: string | null }
// → { tree: WorkTree, movedCount: number }

// export:runFiles
{ workId: string, format: ExportFormat, selectedChapterIds: string[],
  nameOptions: { seqWidth: 4 | 2 | 0, includeTitle: boolean, volumeFolders: boolean },
  conflict: 'addSuffix' | 'skip' }
// → { canceled: false, directory: string, written: string[], failures: Array<{ fileName: string, reason: string }> }
```

目录不在请求里：渲染层只发参数，目录由主进程在执行时弹出选择（取消 → `{ canceled: true }`，一个文件都不写），与单文件的另存为同构。

### 4.4 进度事件

```ts
// export:progress payload
{ done: number, total: number, currentTitle: string }
```

- 主进程每写完一个文件 `webContents.send(IPC_CHANNELS.exportProgress, payload)`；渲染层用 `preload.export.onProgress(cb)` 订阅，返回取消订阅函数。
- 事件不落库、不排队；渲染层未订阅时丢弃（`webContents.isDestroyed()` 守卫）。
- E2E 不依赖事件顺序，只看最终结果与结果态文案。

### 4.5 preload 增补（`src/preload/index.ts` + `src/shared/api.ts`）

```ts
imports: { pick, preview, previewEdit, commit, cancel }
chapters: { ..., move }
exportApi: { run, revealLast, runFiles, onProgress }
```

`onProgress` 必须在 preload 内部 `ipcRenderer.off` 清理，禁止把 `ipcRenderer` 暴露给渲染层（违反 `AGENTS.md` §5）。

---

## 五、主进程实现

### 5.1 `services/imports.ts` 改造

- 现有 `textBatches` 结构从「文件级 doc」升级为「文件级候选数组」：

```ts
interface PendingCandidate { id: string; title: string; text: string; ignored: boolean; mergedInto?: string }
interface PendingFile { preview: ImportFilePreview; candidates: PendingCandidate[]; ignored: SplitIgnored[] }
```

- `createSplitPreviewBatch(paths, rules, volumeId, now)`：读文件（沿用 `stat` 上限 5 MB / 50 个文件）→ `decodeImportText` 取 `doc` 与原文 → `splitImportText` → 存内存 → 返回摘要。
- **批次生命周期**：沿用现有 `textBatches` Map，保留 `createdAt`；新增惰性清理（提交/取消即删；进程内最多保留 5 个批次，超出按 `createdAt` 淘汰最旧）。窗口重载后 batchId 失效 → 现有「导入预览已失效，请重新选择文件」文案复用。
- `commitSplitImport(db, request, now)`：单事务内
  1. 校验 `volumeId` 存在且未删除（沿用现有 join 校验）；
  2. 校验每个 `candidateId` 属于该批次且未被 `ignored`；`candidateIds` 去重后数量必须等于提交项；
  3. 目标卷已有标题集合 = 查一次 `chapters.title`（`volumeId` + 未删除）→ 用于 `exists` 二次校验 + `conflict` 策略：
     - `append`：照写，重名候选之间按 `（二）（三）` 加序号；
     - `skip`：跳过同名，返回 `skippedCount`（新增到 `ImportCommitResult`，渲染层只用它显示文案，不改既有字段语义）。
  4. `maxSortOrder` 取当前卷最大值 +1 起，逐条插入（`countDoc` 落 `wordCount`，`createdAt/updatedAt = now`）；
  5. `works.updatedAt = now`；`addDailyWordsDelta(tx, totalWords, now)`；`markChapterSearchDirty(tx, newIds)`。
- **今日新增口径不变**：导入是「新增正文」，与现有导入一致计入 `today`。

### 5.2 `services/chapters.ts` 新增 `moveChapters`

```ts
export function moveChapters(
  db: Db,
  chapterIds: string[],
  targetVolumeId: string,
  beforeChapterId: string | null,
  nowMs: number,
): { workId: string; movedCount: number }
```

事务内步骤：

1. 读所选章节（`inArray`，未删除）→ 必须全部属于**同一作品**，否则 `validation('所选章节不属于同一作品。')`。
2. 读目标卷（未删除、同一作品）、`beforeChapterId`（若给：必须属于目标卷且未删除、且不在被移动集合内）。
3. 计算目标卷现有顺序（排除被移动章节）→ 在 `beforeChapterId` 位置或末尾插入所选章节（保持 `chapterIds` 给定顺序）。
4. **两卷重排**：来源卷（去重后的剩余章节）与目标卷（插入后的完整顺序）各 `sortOrder = index`；若来源卷为空，不删卷、不报错。
5. `works.updatedAt = now`；返回 `movedCount`。

不写：`wordCount`、`status`、`outline`、`contentJson`、`today`、搜索脏标记（标题/正文未变；卷归属不在搜索索引里——若索引含卷名，则不重建也不影响正文命中）。

### 5.3 `services/export.ts` 新增分文件导出

```ts
export interface PerChapterFile { fileName: string; data: string | Uint8Array }

export function preflightPerChapterExport(db: Db, request: ExportRequest): ExportChapter[]  // 读 row + 校验 contentJson
export async function buildOneChapterFile(chapter: ExportChapter, format: ExportFormat, options, workInfo, nowMs): Promise<PerChapterFile>
```

- 复用现有 `buildTxtExportWithInfo` / `buildMarkdownExport` / `buildDocxExport` / `buildEpubExport`：单章 = 长度 1 的 `ExportChapter[]`。**EPUB 单章**复用 `buildEpubExport([chapter], ...)`（每本只含该章，标题沿用章节名）。
- 命名：`formatFileName(index, chapter, nameOptions, ext)`，位于 `src/core/export-file-names.ts`（纯函数，可单测）：
  - `seqWidth`：4 → `0001`；2 → `01`；0 → 不含序号；
  - `includeTitle`：`${seq} ${sanitizeWindowsFilename(title)}.${ext}`；不勾时 `${seq}.${ext}`；
  - 两者都关（`seqWidth === 0 && !includeTitle`）→ 请求层就拒绝（`validation`），不进入导出；
  - 标题为空 → `第 ${index} 章`；
  - 路径长度：`directory + sep + fileName` 超过 240 字符 → 截断标题到能放下，剩余用 `…`（并在 failures 之外的单条 warning 里提示，见下）。
- 冲突处理：导出前读一次目标目录（`readdir`）得到已存在文件名集合；本批次内重名也进集合：
  - `addSuffix`：`名称 (2).ext`、`名称 (3).ext`…
  - `skip`：跳过并计入 `failures`（`reason: '同名文件已存在，已跳过'`）——这是**用户选择的跳过**，不算错误，渲染层用不同措辞展示。

### 5.4 `main/index.ts` 目录选择与逐章落盘

```ts
async function exportFilesWithDialog(db: Db, request: ExportFilesRequest): Promise<ExportFilesOutcome> {
  const chapters = preflightPerChapterExport(db, request)          // 失败 → AppError，一个文件不写
  const directory = await showDirectoryDialog()                     // 取消 → { canceled: true }
  for (const [i, chapter] of chapters.entries()) {
    const file = await buildOneChapterFile(...)
    await writeFileAtomically(join(dir, subdir, file.fileName), file.data)   // 单章失败 → failures.push，继续
    sendProgress({ done: i + 1, total: chapters.length, currentTitle: chapter.title })
  }
  lastExportPath = directory
  return { canceled: false, directory, written, failures }
}
```

- **子目录**：`volumeFolders` 开启时按 `chapter.volumeTitle` 建目录（`mkdir recursive`）；同名卷复用同一子目录。
- E2E 钩子：沿用 `testState.nextExportPath` 的思路，新增 `nextExportDirectory` 与 `failNextExportFile`（第 N 个文件写入失败），全部由 `STARDRAFT_E2E=1` 门控，正常/打包运行不注册。

---

## 六、渲染层

- `ImportChaptersDialog` 改为三段（design §3），状态用 `useReducer`：`step`、`files`、`rules`、`selectedIds`、`conflict`、`busy`。候选摘要常驻内存，正文不落地到渲染层。
- 新增 `ChapterMoveDialog`（受控组件，单章/批量共用）、`DirectorySelectionBar`（目录页局部状态 `selectionMode + selectedIds`，不进全局 store；切换作品时清空）。
- `ExportDialog` 增加 `mode` 分支与 `perChapter` 表单；进度用 `export.onProgress` 订阅，组件卸载时退订。
- 目录页：`WorkspacePage` 增加选择态分支（复选框列、操作条、批量移动），不动既有拖拽逻辑（`dragOverChapter` 的跨卷 return 保持原样，本版不打开跨卷拖拽）。

---

## 七、性能预算与测量

| 场景 | 预算 | 测量方式 |
|---|---|---|
| 3 MB / 120 章 拆章 | ≤ 2 s | `tests/unit/import-split.test.ts` 里的合成夹具 + `performance.now()` 断言（宽松阈值 2000 ms，CI 机器慢时用 3000 ms） |
| `imports:preview` 响应体 | ≤ 200 KB（120 章摘要） | 单元测试断言 JSON 长度 |
| 300 章批量移动（跨卷） | ≤ 3 s | 集成测试计时，写进 v1.4 test-report |
| 30 章分文件导出 TXT | ≤ 10 s | E2E 计时（不设硬断言，记入 test-report） |

---

## 八、测试计划

### 8.1 单元（`tests/unit`）

- `import-split.test.ts`：四类内置模式各 1 例、自定义正则 1 例、分隔符 1 例、两类组合 1 例、零命中 1 例、前言 ignored 1 例、标题清洗表驱动、`duplicate`/`exists`/`title_too_long` 各 1 例、ReDoS 防护（超长 pattern 拒绝、非法正则报错）。
- `export-file-names.test.ts`：序号 4/2/0、含/不含标题、非法字符清洗、重名加序号、路径超长截断。
- 字数口径一致性：`splitImportText` 的 `wordCount` 与 `countDoc(textToPmDoc(text))` 相等（同一夹具）。

### 8.2 集成（`tests/integration`）

- 拆章批次 → 提交：目录顺序、章节数、总字数、`today` 增量、搜索脏标记；重名 `skip` 策略；单事务回滚（注入第二条插入失败）。
- `moveChapters`：单章跨卷、批量跨卷到「卷末」「某章之前」、移到自身卷同位置（幂等）、目标卷被删（失败且不动）、两卷 `sortOrder` 连续无空洞。
- 分文件导出：预检失败不写文件；落盘第 2 个文件失败时其余继续且 `failures` 只有 1 条；`skip` 冲突策略。

### 8.3 E2E（`tests/e2e/v14.spec.ts` 新增）

- US-01/US-03：整本 TXT 用「第N章」拆章 → 预览 5 条 → 改一个标题 → 导入 → 目录 5 章。
- US-05：多选 3 章 → 批量移到第二卷卷末 → 目录顺序正确。
- US-06：选 2 章 → 每章一个文件 → 目录下 2 个文件，文件名符合规则。
- 失败路径：导出到只读目录（`failNextExportFile` 钩子）→ 结果态出现失败清单。
- **既有用例不得改动**：`app.spec.ts` 的「导入 2 章」「导出 TXT」「Markdown/DOCX/EPUB」三条必须原样通过（这也是 T-2 要确认的原因）。

### 8.4 门禁

`pnpm typecheck` / `pnpm lint` / `pnpm test` / `pnpm test:coverage`（core 与 persistence 行覆盖 ≥ 80%）/ `pnpm test:e2e`（全量，非沙箱父进程启动）/ `pnpm build`，证据写 `docs/v1.4/test-report.md`。

---

## 九、文档与配置同步清单

- `docs/DATABASE.md`：**不改**（无新表/新列）；若有「导入一文件一章」的描述需补一句「v1.4 起可按规则拆章」。
- `docs/specs/DESIGN.md`：不变（不新增变体）；导出结果态「完成」改 secondary 是组件用法，不涉及令牌。
- `docs/ARCHITECTURE.md`：模块表补 `core/import-split.ts`、`core/export-file-names.ts` 两行。
- `docs/RUNBOOKS.md`：不变（无新命令）。
- `docs/misc/progress.md` + `docs/misc/task-plan.md` + `docs/INDEX.md`：Stage 3 完成后按既有规则更新一行。
- `package.json`：本版是否升号 `1.4.0` 由所有者决定（v1.2/v1.3 都未升号）。

## 十、风险与缓解

| 风险 | 影响 | 缓解 |
|---|---|---|
| 自定义正则灾难性回溯 | 主进程卡死、界面无响应 | 逐行 test + 200 字符上限 + 行数上限 + 编译期捕获 |
| 批次内存泄漏（3 MB × 多次试跑） | 内存增长 | 每次 `imports:preview` 覆盖同批次的旧候选；最多 5 个批次 FIFO |
| 大批量移动遗漏来源卷重排 | 目录出现重复 `sortOrder`，排序抖动 | 集成测试断言两卷 `sortOrder` 均为 `0..n-1` 连续 |
| 分文件导出部分失败 | 作者以为全成功 | 结果态强制显示 `成功/失败` 计数与失败清单，`skip` 与 `error` 分开表述 |
| 同名卷子目录 | 文件混在一起 | 同名卷复用同一子目录并在结果里说明「两个同名卷合并到同一文件夹」 |
| `chapters:commit` 契约变更漏改调用点 | 类型检查通过但运行时报错 | 先改 `shared/schemas.ts` 与 `api.ts`，让 typecheck 报出全部调用点 |

## 十一、实施顺序（每步可独立验证）

1. `core/import-split.ts` + 单元测试（不接 UI、不接 DB）。
2. `core/export-file-names.ts` + 单元测试。
3. `services/chapters.ts#moveChapters` + 集成测试（先做移动，因为它最小且独立）。
4. `shared/ipc.ts` / `schemas.ts` / `api.ts` / `preload` 契约 + `chapters:move` 打通，渲染层加「移动到…」与批量操作条。
5. `services/imports.ts` 拆章批次 + `imports:preview`/`previewEdit`/`commit` 改造；`ImportChaptersDialog` 三段化。
6. 分文件导出：`export.ts` + `main/index.ts` + `ExportDialog` 分支 + 进度事件。
7. E2E `v14.spec.ts` 与全量门禁；`test-report.md`。

## 十二、留待实现阶段决定（不改变产品范围）

- 预览批次用「Map + FIFO」还是写入临时文件（后者可跨窗口重载，但引入磁盘状态；倾向 Map）。
- 候选摘要是否携带 `head/tail` 各 30 字（现方案带，为了拆分点面板可读）。
- 目录选择对话框的默认路径（上次导出目录 vs 文档目录；倾向上次）。
- 移动后目录滚动定位用 `scrollIntoView({ block: 'center' })` 还是 `nearest`。

## 十三、本方案不引入

- 不新增依赖、不新增表/列、不生成迁移。
- 不引入 worker 线程、不做流式解析（3 MB 同步解析在预算内）。
- 不改既有拖拽跨卷行为、不改搜索索引结构、不改导出格式实现（只复用）。
- 不做「可撤销批次」机制（见 T-1）。

## 十四、三处口径修正（均已裁定）

**T-1（已裁定 2026-12-24，业主选 A）** 「移动前自动建快照、可用历史快照恢复」做不到：`chapter_snapshots` 只存单章正文，恢复不了卷归属与顺序。**定案：不做快照**，移动在单个事务内完成、失败不改动任何章节；确认框改为「移动在单个事务内完成，失败不会改动任何章节；如需可恢复点，请先在『数据与关于』里立即备份」。PRD §2.6 与 US-05、design §5.4 已同步改。

**T-2（已裁定 2026-12-24，业主选 A + 大文件建议条）** 若「按标题识别」默认勾选，无标题的普通 txt 会命中 0 条而进空态，`app.spec.ts` 既有「导入 2 章」用例也会失败。**定案：默认三类规则全不勾**（= 现有「一文件一章」）；大文件不靠默认值解决，改由 §3.7 **静默预检 + 建议条**：识别到 ≥2 个疑似标题时给一个「按标题拆分」按钮，点一下才启用规则并进预览。空态只出现在「勾了规则但 0 命中」时。design §3.1 与文案表、PRD §2.2 已同步改。

**T-3（已裁定 2026-12-24，按建议执行）** 现有 `decodeImportText` 只用 `TextDecoder('utf-8', {fatal:true})`，**只支持 UTF-8**；PRD 原文写的「支持 UTF-8 / UTF-16 / GBK」与代码不符，已改为「不是 UTF-8 就提示另存」。本版不扩展编码识别（要引检测库，超出范围）。

## 十五、下一步与确认

1. T-1 / T-2 / T-3 已全部裁定、tech 已通过（2026-12-24）；进入 Stage 4 实现。
2. 通过后按 §十一 顺序实现；PRD / design 的口径修正已在确认当日改完，实现提交时在 `progress.md` 记一行「口径修正」。
3. tech 未过不动代码。

## 确认

- [x] 所有者确认 tech（2026-12-24 回复「v1.4 tech 通过」）
- [x] T-1 已定（2026-12-24 业主选 A）：取消「移动前自动快照」，改为单事务 + 失败全不动
- [x] T-2 已定（2026-12-24 业主选 A + 建议条）：默认不启用任何拆章规则；大文件靠 §3.7 静默预检给「按标题拆分」按钮
- [x] T-3 已定（2026-12-24 业主「按建议来」）：编码口径统一为「仅 UTF-8」，PRD §六 已同步改

## 变更记录

- 2026-12-24：裁定记录——T-1 选 A（不做快照，单事务）、T-2 选 A + §3.7 静默预检建议条、T-3 按建议（仅 UTF-8）；相应 PRD/design 文案同步改。
- 2026-12-24：首版。零迁移；拆章纯函数 + 主进程内存批次；移动只改 `volumeId/sortOrder`；分文件导出逐章生成落盘 + 进度事件；新增 `core/export-file-names.ts`；列出 T-1/T-2/T-3 三处与 PRD/design 的口径冲突及建议。
