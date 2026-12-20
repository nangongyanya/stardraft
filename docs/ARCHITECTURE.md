# 系统架构

> 星尘手稿（Stardraft）· 技术架构文档

**版本：** v1.1（最新已验收，内部试用就绪）
**更新：** 2026-12-21

---

## 一、文档定位

本文是系统架构的唯一权威入口：模块划分、关键流程、当前状态与演进路线。

- 命名组件或流程前先读本文，避免同物异名（见 §Glossary）。
- 架构变更与本文更新同一次提交。
- 本文描述 v0.1 起的目标架构；逐版本的数据结构、IPC 契约与界面细节写在对应版本的 `docs/{version}/tech.md` 中。

**当前仓库状态：** v0.1、v0.2、v0.3、v0.4、v0.5、v0.6、v1.0 与 v1.1 均已完成并关闭，生成发布文档；**最新已验收版本为 v1.1 / 1.1.0（内部试用就绪，未对外公开发布）**。v1.1 已由所有者在 2026-12-21 确认「人工验收通过」：0007 迁移、`story-rules` 确定性规则/证据（40 例 SB-EVAL 自动零误报基准）、`StoryBibleRuntime` prepare/AI 线索/取消、typed IPC/preload、故事圣经渲染界面、作品包 v4、备份 roundtrip、时间线/承诺扩展、性能与全部门控记录于 [v1.1 test-report](./v1.1/test-report.md)；真实模型 SB-EVAL 已在所有者配置的 DeepSeek `deepseek-chat` 上对 5 章合成夹具实跑（一次完整成功 + 稳定性/质量限制，见 [sb-eval](./v1.1/sb-eval.md)）。已按所有者指示中文提交/推送、构建未签名 `release/Stardraft-1.1.0-setup.exe`（140,303,327 字节，SHA-256 见 [release-plan](./v1.1/release-plan.md)）并通过打包产物冒烟；**未对外公开发布**，应用内更新默认禁用。上一已验收版本为 v1.0 / 1.0.0；其报告见 [v1.0 test-report](./v1.0/test-report.md)。v0.7 同步在 v1.x+候选池，不在排期。

---

## 二、系统全景

```mermaid
flowchart TB
    subgraph R["渲染进程 Renderer"]
        UI["React 界面"]
        ED["TipTap 编辑器"]
        ST["Zustand 状态"]
    end

    subgraph P["预加载 Preload"]
        API["contextBridge API"]
    end

    subgraph M["主进程 Main"]
        IPC["类型化 IPC Handlers"]
        CORE["领域核心 src/core"]
        DB[("SQLite 数据库")]
        FS["导入导出 / 备份 / 文件"]
        AIC["AI 客户端（v0.6）"]
        SYNC["同步模块（v1.x+候选，未实现）"]
    end

    UI --> ST
    ED --> ST
    ST --> API
    API --> IPC
    IPC --> CORE
    CORE --> DB
    CORE --> FS
    CORE -.->|v0.6 用户主动触发| AIC
    CORE -.->|未排期| SYNC
    AIC -.-> NET["外部 AI 服务"]
    SYNC -.-> REMOTE["外部存储（WebDAV/S3，待定）"]
```

**边界原则：**

- 渲染进程只负责界面与编辑体验，不直接访问数据库、文件系统或外部网络。
- 主进程是唯一的数据写入者；AI 与同步同样经由主进程，且只在用户主动操作或启用后发生。
- 领域逻辑集中在 `src/core/`，不依赖 Electron，便于单元测试与复用。

---

## 三、模块划分

> 以下目录自 v0.1 起创建；单应用仓库，不拆 workspace。

| 模块 | 目录 | 职责 | 依赖 |
|---|---|---|---|
| 主进程 | `src/main/` | 窗口生命周期、IPC 注册、数据库连接与迁移、导入导出、备份、AI 请求、自动更新 | Electron、better-sqlite3、Drizzle、electron-log、core、shared |
| 预加载 | `src/preload/` | 通过 `contextBridge` 暴露最小业务 API，不承载业务逻辑 | Electron、shared |
| 渲染进程 | `src/renderer/` | React 界面、TipTap 编辑器、Zustand 状态、交互与快捷键 | React、TipTap、Zustand、dnd-kit、core、shared |
| 领域核心 | `src/core/` | 纯 TypeScript 业务逻辑：字数统计、快照策略、章节排序、导出序列化、备份清单等；不依赖 Electron | shared |
| 共享契约 | `src/shared/` | IPC channel 定义、请求/响应类型、Zod schema、枚举与常量 | Zod |
| 测试 | `tests/` | `unit/` 单元与集成测试、`e2e/` Playwright 场景 | Vitest、Playwright |
| 文档 | `docs/` | 架构、技术选型、版本计划与逐版交付文档 | — |

**依赖方向：** `renderer` / `preload` / `main` → `shared`；`renderer` / `main` → `core`；`core` → `shared`。`shared` 不依赖其他业务模块，`core` 不依赖 Electron 或具体数据库实现。

---

## 四、关键流程

### 4.1 自动保存

```mermaid
sequenceDiagram
    participant U as 作者
    participant E as TipTap 编辑器
    participant R as 渲染进程
    participant M as 主进程
    participant D as SQLite

    U->>E: 输入正文
    E->>R: ProseMirror 文档变更
    R->>M: 防抖后调用 saveChapter(chapterId, contentJson)
    M->>M: Zod 校验 + 字数计算
    M->>D: 事务写入章节内容、字数、更新时间
    D-->>M: 提交成功
    M-->>R: 返回保存时间与字数
    R->>R: 清除 dirty 标记，更新保存指示
    Note over R,M: 关闭窗口前强制 flush；失败时保持 dirty 并阻止静默关闭
```

- **触发：** 编辑停止后防抖保存；切换章节、窗口失焦、关闭窗口前强制 flush。
- **失败分支：** 校验失败不写入并返回类型化错误，渲染进程保留编辑态；数据库或磁盘错误时保持 dirty，提示重试；关闭窗口时若保存失败，必须弹出“重试 / 放弃修改并关闭”选择，不得静默丢失内容。
- **一致性：** 章节内容、字数与更新时间在同一事务内写入；v0.3 的全文索引（`search_fts`）是派生数据，业务写入仅在同一事务内向 `search_index_queue` 入队，`SearchIndexService` 在查询前 drain 并可在后台分批重建/失败重试；FTS 写失败不回滚正文保存。种子来自有效章节标题、正文、章节大纲与作品大纲；`SearchIndexService` 由主进程持有，在打开数据库/恢复后重建、退出时 dispose。

### 4.2 快照恢复（v0.2）

```mermaid
sequenceDiagram
    participant U as 作者
    participant R as 渲染进程
    participant M as 主进程
    participant D as SQLite

    U->>R: 选择快照并确认恢复
    R->>M: restoreSnapshot(snapshotId)
    M->>D: 事务：当前内容先存为恢复前快照（pre_restore），再用目标快照覆盖章节
    D-->>M: 提交成功
    M-->>R: 返回最新章节内容
    R->>R: 刷新编辑器与快照列表
```

- **不可逆操作保护：** 渲染进程先 flush 当前草稿；主进程在同一事务内把当前已保存内容生成 `pre_restore` 快照，再恢复目标快照，保证恢复动作本身可回滚。
- **失败分支：** 事务失败时章节与快照均不改变，返回错误。

### 4.3 网络边界（v0.6 AI；同步为 v1.x+ 候选）

AI 生成的网络请求发生在主进程；渲染进程只发送带有业务语义的 IPC 请求（例如“为选中文本生成润色建议”），无法直接访问密钥。未来若立项同步，也须由主进程按单独评审的 PRD/design/tech 实现；v0.7 已从排期移入 v1.x+候选池，当前没有同步模块或网络请求。

---

## 五、数据与一致性约定

- **唯一真源：** 正文、卷、章节、大纲、设定、快照等业务数据以 SQLite 为唯一真源；渲染进程不持久化业务副本。
- **正文格式：** 章节内容保存为 ProseMirror JSON；纯文本与 HTML 只用于导出或显示。
- **事务：** 多表写入（保存、恢复、导入、删除到回收站等）必须包在事务中。
- **迁移：** 采用 forward-only 迁移；每个版本只通过 drizzle-kit 迁移文件变更 schema；迁移前评估并执行备份（v0.2 起自动执行）。
- **回收站与备份：** 删除默认进入回收站（v0.2 起）；物理删除与清空回收站需二次确认；自动备份保留份数与恢复入口在 v0.2 实现。
- **文档同步：** 首个 schema 落地时创建 `docs/DATABASE.md`，并在每次表结构变更的同一提交内更新。
- **版本边界：** 每个版本只引入本期需要的表和字段；不为未来版本预建空表或空模块。

---

## 六、安全与隐私

- 渲染进程关闭 Node 集成并启用 `contextIsolation` 与 `sandbox`；preload 仅暴露白名单 API。
- API Key 与同步凭据经 `safeStorage` 加密后存储，日志与错误信息中不得出现明文。
- 核心写作能力不产生网络请求；AI 与同步必须由用户显式配置并触发。
- 日志默认不记录正文内容与完整提示词；崩溃报告（若启用）必须默认不上传稿件内容。
- 数据库、备份与导出文件位于本机用户目录；不静默上传任何数据。

---

## 七、当前状态

| 能力 | 状态 | 说明 |
|---|---|---|
| 方案与架构文档 | 已完成 | 本文、技术栈与版本计划已建立 |
| 应用骨架 | 已实现，v0.1 已验收 | Electron 主进程/预加载/渲染层、SQLite+Drizzle、IPC、构建与 NSIS 打包；人工验收通过，内部试用就绪 |
| 作品 / 卷 / 章管理与编辑 | 已实现，v0.1 已验收 | 作品列表、工作台、目录拖拽、TipTap 正文、设置；人工验收通过 |
| 自动保存与字数统计 | 已实现（自动化通过） | 800ms/5s 自动保存、失败阻止切换与关闭阻断、章节/卷/全书字数、今日新增、目标进度、TXT 导出 |
| 快照、回收站、备份、导入导出 | 已实现，v0.2 已验收（内部试用就绪） | 章节快照与差异/恢复、软删除回收站、本地备份与校验恢复、启动完整性/异常退出提示、TXT/Markdown/DOCX/EPUB 导出、TXT/Markdown 导入、`.stardraft` 作品包；见 [v0.2 测试报告](./v0.2/test-report.md) |
| 全文检索、大纲、情节线 | v0.3 已验收（内部试用就绪） | 新增 `core/search`、`main/services/{search,outlines,plotThreads}` 与 renderer `WorkspaceViewBar/SearchDialog/OutlineView/ChapterCardsView/PlotThreadsView/ChapterCluesPopover`；schema 0002/0003 与 `DATABASE.md` 已更新；见 [v0.3 test-report](./v0.3/test-report.md) 与 [release-plan](./v0.3/release-plan.md) |
| 设定库与关联 | v0.4：已验收关闭（内部试用就绪） | `settingLibrary` 服务/IPC、6 张普通表、作品包 v3、SettingLibraryView、SettingQuickLookup、写作侧栏速查；见 [test-report](./v0.4/test-report.md)、[release-note](./v0.4/release-note.md) |
| 素材、模板、发布前检查与统计 | v0.5 Stage 4：实现及自动化/性能验证通过，已完成关闭 | `src/core/{writing-stats,preflight,builtin-sensitive-words,name-generator,name-data,work-templates,material-insert}.ts`；主进程 `services/{materials,preflight,writingStats,workTemplates}.ts`；集成 `CreativeCenterDialog`、`PreflightDialog`、`WorkFormDialog` 模板选择与 `ChapterEditor` 素材插入；`drizzle/0005_v05_tools.sql`；证据见 [test-report](./v0.5/test-report.md) |
| AI 辅助 | v0.6 已验收关闭（内部试用就绪） | 七个能力、服务商预设与 safeStorage 密钥、模板、上下文（含上一章结尾）、流式/取消、历史/应用/回退、可读性改版；`drizzle/0006_v06_ai.sql`；见 [test-report](./v0.6/test-report.md)、[release-plan](./v0.6/release-plan.md) |
| 同步 | 候选池（原 v0.7，未排期、未实现） | 已移出 v0.x；不承诺进入 v1.0，见 task-plan §九 |
| 发布、自动更新与平台适配 | v1.0 已人工验收，内部试用就绪 | 首次引导/只读示例、F1 快捷键帮助、首页 Gitee/自愿赞助、更新状态机、升级/性能/无障碍；`electron-updater@6.8.11` 已增但内部试用包默认禁用更新；见 [test-report](./v1.0/test-report.md)、[release-plan](./v1.0/release-plan.md) |

---

## 八、演进路线

| 版本 | 目标 | 状态 |
|---|---|---|
| v0.1 | 可写作的最小闭环：作品/卷/章、编辑器、自动保存、字数、TXT 导出 | 人工验收通过，内部试用就绪（未对外发布） |
| v0.2 | 数据安全与迁移：快照、回收站、备份、导入导出 | 人工验收通过，内部试用就绪（未对外发布） |
| v0.3 | 可查可排：全文检索、大纲与章节卡片、情节线与伏笔 | 已验收 · 内部试用就绪（未对外发布） |
| v0.4 | 设定库：人物、地点、势力、物品、时间线与章节关联 | 已验收关闭（内部试用就绪）；自动化门控通过，人工验收通过；自动化解包启动探测原始记录保留 |
| v0.5 | 素材与质量：素材库、起名、模板、发布前检查、统计 | Stage 4：实现、自动化、性能与未签名打包完成；人工验收仍未记录 |
| v0.6 | AI 辅助：续写、扩写、缩写、润色、起名、大纲/章节正文生成 | 已人工验收通过，内部试用就绪；未对外发布 |
| v1.0 | 发布：首次引导/空态、稳定性性能、升级、更新服务、无障碍、发布物料、首页仓库/赞助 | 已人工验收通过，内部试用就绪；真实 HTTPS 更新源/签名未配置，应用内更新默认禁用 |

> 原 v0.7「同步」已于 2026-12-20 按所有者要求移入 v1.x 及以后候选池，不占版本排期，不阻塞 v1.0。

详细范围、门控与成本控制规则见 [task-plan](./misc/task-plan.md)。

---

## Glossary

> 术语表：全仓唯一权威术语定义。中英文文档必须使用同一组术语，不得出现同义词漂移。

| 术语（中文） | Term (EN) | 定义 |
|---|---|---|
| 作品 | Work | 一部小说项目，是导出、备份与同步的基本单位 |
| 卷 | Volume | 作品内的章节分组，可包含多章 |
| 章节 | Chapter | 作品的最小编辑与发布单元，归属于一个卷 |
| 章节内容 | Chapter Content | 章节对应的 ProseMirror JSON 文档，作为正文的唯一真源 |
| 作品大纲 | Work Outline | 整部作品的故事框架文档 |
| 章节大纲 | Chapter Outline | 对单章剧情与节奏的规划 |
| 章节状态 | Chapter Status | 草稿 / 待修 / 已完成 / 已发布 |
| 情节线 | Plot Thread | 贯穿多章的故事线索，可关联章节 |
| 伏笔 | Foreshadowing | 有埋设与回收状态的情节线索，可独立管理 |
| 设定实体 | Setting Entity | 人物、地点、势力、物品、规则等结构化条目 |
| 人物关系 | Character Relationship | 同一作品两个不同人物实体之间的无向关系记录，含关系名称与说明 |
| 时间线事件 | Timeline Event | 当前作品时间线中的一个事件条目，含时间标签、描述并可关联章节 |
| 关联 | Link | 设定实体或时间线事件与章节之间的多对多关系 |
| 快照 | Snapshot | 某一时刻的章节内容副本，用于恢复与对比，不可变 |
| 回收站 | Trash | 软删除的作品、卷或章集合 |
| 备份 | Backup | 数据库或作品包的时间点副本，用于灾难恢复 |
| 素材 | Snippet | 可复用的灵感、描写、金句等片段 |
| 素材库 | Material Library | 跨作品的全局可复用文字素材集合，带标题、正文、来源与标签；不归属单部作品，可插入当前章节 |
| 起名器 | Name Generator | 使用随包内置静态姓名数据与本地随机源离线生成候选姓名，不写入正文或设定 |
| 开书模板 | Work Template | 仅在新建作品时使用的内置卷章/大纲/设定骨架，创建后与普通作品数据相同、可编辑 |
| 发布前检查 | Pre-publish Check | 手动触发的只读本地检查，覆盖内置与自定义敏感词、空章节、重复标题和异常标点，可定位结果 |
| 自定义敏感词 | Custom Sensitive Term | 用户维护的全局词条，按规范化字面匹配并即时参与后续检查，不进入回收站 |
| 写作统计 | Writing Stats | 跨作品按本地自然日汇总的净增与目标达成视图，不依赖小时级输入速度 |
| 每日目标历史 | Daily Goal History | 以生效日快照记录每日目标，修改只影响当天及未来，升级前日期为未记录 |
| AI 生成 | AI Generation | 用户主动触发的单次模型输出及其历史记录 |
