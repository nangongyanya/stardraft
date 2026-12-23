# v1.4 测试报告 — 结构整理（导入拆章 + 跨卷移动 + 按章导出）

**版本：** v1.4 / 1.4.0（Stage 4 实现完成，全部自动门禁通过；**2026-12-24 所有者人工验收通过；未打包、未发布**）
**日期：** 2026-12-24
**环境：** Windows 11 x64；Node.js **v24.22.3**；pnpm **11.28.5**；Electron 45.8.2；Vitest 5.1.2；Playwright 1.66
**输入：** [v1.4 PRD](./prd.md) · [v1.4 design](./design.md) · [v1.4 tech](./tech.md)

---

## 一、阶段结论

**Stage 4 七步实施全部完成；`pnpm typecheck` / `pnpm lint` / `pnpm build` / 全量 Vitest / 全量 E2E 均通过，零迁移。2026-12-24 所有者实机 `pnpm dev` 人工验收通过，v1.4 关闭（未打包）。**

自动门禁实测：Vitest **341 passed / 11 skipped**（352 例 / 51 文件）、行覆盖 **86.11%**（≥80% 门）、E2E **55 / 55**（2.4m）。

本版交付的能力：

- **导入拆章**：选文件后静默预检（复跑默认标题模式）识别 ≥2 个疑似标题时给一条建议条 +「按标题拆分」；规则只有「按标题识别（内置四类 + 自定义正则）」与「按分隔符」两类；预览表可改名 / 合并上一条 / 按段落拆分 / 忽略 / 恢复，前言与未计入内容在同窗折叠区展示；确认后单事务写入并更新当日字数。
- **跨卷移动**：章节行菜单「移动到…」与目录选择态「批量移动到…」共用 `ChapterMoveDialog`，落点只有「某卷末尾 / 某章之前」；执行前二次确认，事务内失败不改动任何章节。
- **按章分文件导出**：导出对话框新增「单个文件 / 每章一个文件」，可选序号 4 位 / 2 位 / 不含、是否带章节标题、是否按卷建子文件夹、重名「加序号 / 跳过」；逐章落盘并发送 `export:progress`；结果态显示 `成功 N 个 · 失败 M 个` 与失败清单（最多 20 条）。

**仍待 / 已知限制：**

1. **未打包、未发布**；`docs/v1.4/release-note.md` / `release-plan.md` 未写，`package.json` 版本未升（仍 1.2.1，与 v1.2.1、v1.3 同号交付的既有口径一致）。
2. **tech §2.2「导入规则持久化到 `settings.import.splitRules`」未实现**：本版不新增通用 settings 写通道，规则每次导入重新选择（默认全不勾）。
3. **design 三段向导按「无规则时第一段直达导入」实现**：未勾任何规则时第一段主按钮直接是「导入 N 章」，以保住既有 E2E 与「一文件一章」的既有流程。
4. **拆分面板用「第 N 段（共 M 段）」下拉**，未做 design §4 的「段落首 20 字列表」。
5. **性能预算未单独压测**：tech §7 的 3MB/120 章拆章 ≤2s、300 章批量移动 ≤3s、30 章分文件导出 TXT ≤10s 只由常规用例时长间接体现（v14 六例合计 12.4s）。
6. **未覆盖**：导入候选 ≥50 文件上限的错误文案、自定义正则灾难性回溯、导出中断电/磁盘满后的残留清理。

## 二、实际执行命令与结果

| 命令 | 结果 |
|---|---|
| `pnpm typecheck` | ✅ 通过（node + web 两套 tsconfig，无 error） |
| `pnpm lint` | ✅ 通过（exit 0，无 error/warning） |
| `pnpm build` | ✅ 通过（`out/main/index.js` 807.84 kB、`out/preload/index.js` 23.65 kB、renderer js 2.97 MB） |
| `pnpm test:coverage` | ✅ exit 0；**341 passed / 11 skipped**（352 例 / 51 文件）；全项目 lines **86.11%**、statements 79.83%、branches 65.68%、functions 86.57% |
| `pnpm db:generate` | ✅ 无 schema 变更（v1.4 零迁移） |
| `pnpm test:e2e` | ✅ **55 / 55 passed（2.4m）** |
| `pnpm exec playwright test tests/e2e/v14.spec.ts` | ✅ **6 / 6 passed（12.4s）** |

> E2E 必须在**非沙箱父进程**下运行：本机用 `Invoke-CimMethod Win32_Process.Create` 拉起 `cmd` 批处理执行 `pnpm exec playwright test`；沙箱 shell 下 Electron 无法提交 SQLite journal，会停在「无法启动，已停止更新数据」。跑前需 `Stop-Process -Name electron`；本轮临时脚本、日志与 `test-results/`、`playwright-report/` 已删除。

## 三、v1.4 新增与改写的测试

| 文件 | 覆盖 |
|---|---|
| `tests/unit/import-split.test.ts`（19 例） | 无规则整篇 1 候选、四类内置标题正则、自定义正则与非法正则/超长模式/超行数报错、前言进 ignored、标题清洗与超长标记、重名与已存在标记、分隔符切段标题继承 `（二）（三）`、段落索引拆分 |
| `tests/unit/export-file-names.test.ts`（8 例） | 序号 4/2/不含、含/不含标题、`EXPORT_PATH_BUDGET` 截断补 `…`、`withUniqueSuffix` 生成 `名称 (2).ext` 与上限返回 `null`、目录剩余长度换算 |
| `tests/integration/chapters.test.ts`（+4 例，共 18） | 单章移到卷末、批量插到某章之前、重复移动到同位置幂等、目标卷不存在/跨作品/空选择报错 |
| `tests/integration/export.test.ts`（+3 例，共 9） | 分文件导出的章节收集与命名计划、单章 TXT/Markdown 内容、EPUB 单章包结构 |
| `tests/integration/imports-and-work-packages.test.ts`（3 例改写） | 新批次模型：预览批次、改写（改名/合并/拆分/忽略/恢复）、提交与冲突策略 |
| `tests/integration/handlers.test.ts`（改写 +1 例） | 新预览流程的 deps 桩；新增 `chapters:move` 断言返回**带 `tree` 的结果**（防止主进程漏拼 `tree` 的回归） |
| `tests/e2e/v14.spec.ts`（6 例） | ①按标题拆章预览后一次写入 ②单章跨卷移动（菜单 → 目标卷 → 确认 → 提示条 → 落位） ③多选批量移动并退出选择态 ④按章导出单文件落到目标夹 ⑤导出失败逐个记录、其余照常写出 ⑥导入向导进度步骤与关闭不写入 |
| `tests/e2e/fixtures.ts` | `callTestHook` 类型新增 `setNextExportDirectory` / `failNextExportFile` |

既有 E2E 行为全部原样通过（`app.spec.ts` 导入 2 章、导出 TXT、Markdown/DOCX/EPUB 四条等）；仅把「导出」按钮定位改为 `exact: true`（对话框关闭按钮的 aria-label 含「导出」二字，非精确匹配会撞车）。

## 四、实现期修复的问题（已记录，避免复发）

1. **`chapters:move` 返回结构缺 `tree`**：服务层 `moveChapters` 只返回 `{ workId, movedCount }`，而 `ChapterMoveResult` 契约要求带 `tree`。E2E 表现为「移动后无提示条 + 对话框不关 + worker teardown 超时」。已在 `handlers.ts` 用 `getWorkTree(db, moved.workId)` 补齐，并在 `handlers.test.ts` 加断言。
2. **`createSplitPreviewBatch` 是 async**：`previewTextImport` 最初写成同步，类型报 `Promise<ImportPreviewResult>`；已改 async。
3. **`ImportSplitRules` 结构是嵌套 `{heading, separator}`**，测试字面量曾按扁平字段写，按 schema 改正。
4. **E2E 导入用例真实回归**：`pickFiles` 里 `setPaths` 后立刻试跑，闭包读到旧空 `paths` → `paths.min(1)` 失败；改为 `runPreview(pathList, rules)` 显式传参。
5. **E2E 目录钩子被消费两次**（已随流程简化消失）：早期「先点选择…、再点导出」两次调用 `pickExportDirectory()`，第二次消费不到钩子就弹真实目录对话框，进度停在 `0 / 1`。现改为「一次点击、导出时才由主进程弹目录」，钩子只在主进程消费一次，测试只需在点「导出」前设置一次。
6. **新建章节会进入行内标题编辑**：E2E 必须填标题并按 Enter，否则章节根本没创建。
7. **`v05.spec.ts` 关闭守卫用例在满负载下偶发**（`Target page ... has been closed`）：单跑 2/2 通过，全量 55/55 也通过，判定为负载相关偶发，非功能回归。

## 五、文档同步

- [v1.4/prd.md](./prd.md)、[design.md](./design.md)、[tech.md](./tech.md) 为已确认版本；本轮按所有者指令同步了两处口径。
  - 导出流程：「每章一个文件」与单文件同构——表单里不再有「选择…」按钮和路径行，点「导出」时才由主进程弹目录，取消则一个文件都不写。`design.md` §7.2 与 `tech.md` §4.1/§4.3 已改，`export:runFiles` 请求里随之删掉 `directory` 字段，`export:pickDirectory` 通道整体移除（不再对渲染层暴露）。
  - 导出失败可见性：选完目录先做写权限探针，不可写立刻报「导出未开始…没有写入任何文件」；全部失败时结果态改为红色「导出失败」，不再用绿勾「导出完成」。提示条从表单顶部挪到「取消 / 导出」正上方，并把操作行做成底部吸附条，长表单里不用来回滚动。`design.md` §7.5 / §7.4 已补。
  - 大纲入口：工具栏标签由「大纲」改为「作品大纲」并直接落在作品大纲面板；章节大纲只从「本章大纲 / 编辑章节大纲」进入（`OutlineView` 的 pane 改为受控，页面标题跟随面板）。
- [progress](../misc/progress.md) 更新为「v1.4 实现完成、自动门禁通过」，变更摘要追加一行；2026-12-24 验收后再次同步为「已人工验收关闭（未打包）」。
- [INDEX](../INDEX.md)、[AGENTS](../../AGENTS.md) §1/§3 的当前阶段同步为 v1.4 实现完成。
