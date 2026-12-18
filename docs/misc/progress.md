# 当前进度与后续工作安排

> 星尘手稿（Stardraft）· 项目进度说明

**版本：** v0.1  
**更新：** 2026-12-18

---

## 一、总体进度概览

| 项 | 状态 |
|---|---|
| 当前阶段 | v0.1 Stage 4（测试与实现）：应用实现完成，自动化门控通过；待人工验收与 Stage 5 发布文档 |
| 整体进度 | 实现与自动化验证已完成：Vitest 72/72、E2E 10/10、行覆盖率 98.12%、构建与 NSIS 安装包生成成功；人工验收尚未完成 |
| 下一个里程碑 | 完成 Windows 11/Windows 10、IME、安装/卸载/重装等人工验收 → 生成 release-note / release-plan → 决定是否发布 v0.1 内部试用 |
| 当前版本 | v0.1（Stage 4 自动化通过，未发布） |
| 下一次投入 | 按 [test-cases.md](../v0.1/test-cases.md) §四 与 [test-report.md](../v0.1/test-report.md) §四执行人工验收并补缺口 |

---

## 二、已完成

| 能力/模块 | 完成时间 | 说明 |
|---|---|---|
| 功能规划与版本拆分 | 2026-12-18 | 版本清单、范围、验收与成本控制规则见 [task-plan](./task-plan.md) |
| 技术选型基线 | 2026-12-18 | 见 [TECH_STACK](../specs/TECH_STACK.md) |
| 系统架构与术语表 | 2026-12-18 | 见 [ARCHITECTURE](../ARCHITECTURE.md) |
| 文档索引 | 2026-12-18 | 见 [INDEX](../INDEX.md) |
| v0.1 版本范围确认 | 2026-12-18 | 用户确认 v0.1 范围，作为 PRD 边界 |
| [v0.1 产品需求文档](../v0.1/prd.md) | 2026-12-18 | PRD 已由 Rimon 确认（文件末尾有签署） |
| [v0.1 交互与界面设计](../v0.1/design.md) | 2026-12-18 | Rimon 于对话中确认评审通过 |
| [v0.1 技术方案](../v0.1/tech.md) | 2026-12-18 | Rimon 于对话中确认评审通过 |
| [AGENTS.md](../../AGENTS.md) | 2026-12-18 | 项目化 Agent 入口（英文）；取代 AGENTS.template.md，已登记到 INDEX |
| Stage 0：依赖安装与原生模块验证 | 2026-12-18 | pnpm 11.28.5 以 `nodeLinker: hoisted` 安装成功；better-sqlite3 13.2.0 的 Node-API 预编译在 Node 24.22.3 与 Electron 45.8.2 中加载成功（SQLite 3.54.1，FTS5 enabled）；据此已修正 tech.md/TECH_STACK 的 ABI 重建方案 |
| Stage 0：Electron 探针窗口 | 2026-12-18 | 经用户授权使用更宽执行权限后，Electron 45.8.2 成功创建 BrowserWindow、加载 data URL、读取 DOM 并退出（exit 0）；Mojo IPC 沙箱限制已绕过 |
| 工程规范模板实例化 | 2026-12-18 | RUNBOOKS、DATABASE、CONTRIBUTING、DESIGN、DOC_STANDARDS、TEST_STANDARDS 已适配本项目并取代全部 `.template.md`；INDEX/AGENTS 导航已更新 |
| v0.1 应用实现 | 2026-12-18 | 主进程（窗口/单实例/关闭握手/安全策略/日志）、数据库 schema 与 Drizzle 迁移、repositories/services/IPC、preload 白名单 API、React 渲染层（作品列表、工作台、TipTap 编辑器、自动保存、设置、导出、目录拖拽、专注模式）已实现；`src/renderer/src/styles/tokens.css` 落地 |
| Stage 4 测试与验证 | 2026-12-18 | [test-cases.md](../v0.1/test-cases.md) 与 [test-report.md](../v0.1/test-report.md) 已生成；Vitest 10 文件 72/72 通过，行覆盖率 98.12%；Playwright Electron 10/10 通过；`electron-vite build` 与 NSIS 打包成功；解包版启动冒烟通过 |

---

## 三、进行中

| 任务 | 负责人 | 预计完成 | 当前状态 |
|---|---|---|---|
| v0.1 人工验收与发布准备 | 执行者/项目所有者 | 待安排 | 自动化门控通过；需在真实 Windows 10/11 桌面完成 IME、安装/卸载/重装、系统主题、窗口恢复等验收（清单见 test-report §四），之后再做 Stage 5 文档 |

---

## 四、后续工作安排

| 优先级 | 事项 | 目标版本 | 备注 |
|---|---|---|---|
| P0 | 完成 v0.1 人工验收（Windows 10/11、IME、安装/卸载/重装、系统主题、窗口恢复、真实保存对话框等） | v0.1 | 清单与未覆盖风险见 [test-report.md](../v0.1/test-report.md) §四；未完成前不得对外称已发布 |
| P0 | 生成 Stage 5 `release-note.md` 与 `release-plan.md`，决定是否发布内部试用 | v0.1 | 人工验收后执行；安装包 `release/Stardraft-0.1.0-setup.exe` 已生成但未签名、未实机安装 |
| P1 | 补自动化缺口（工具栏格式/撤销、粘贴纯文本、卷拖拽 UI、窗口恢复、单实例、关闭失败重试成功/放弃分支等） | v0.1 | 见 [test-cases.md](../v0.1/test-cases.md) §四；可在人工验收并行推进 |
| P1 | 启动 v0.2（数据安全） | v0.2 | 第一个可对外试用版本 |
| P2 | 评估是否继续 v0.3–v0.7 与 v1.0 | 未定 | v0.5–v0.7 可按价值取舍 |

---

## 五、风险与阻塞

| 风险/阻塞 | 影响 | 应对 | 状态 |
|---|---|---|---|
| 范围蔓延导致单次生成成本上升 | 版本无法收敛、返工增加 | 每版先确认 PRD 与“不包含项”，按版本门控与止损规则执行 | 跟踪中 |
| 稿件数据丢失或损坏 | 用户信任受损 | 自动保存、WAL、失败阻止关闭；v0.2 补齐快照、回收站、备份与恢复 | 待 v0.2 验证 |
| 中文全文检索召回/性能不达标 | v0.3 无法验收 | v0.3 技术方案先做分词与性能基准，必要时切换方案 | 未开始 |
| 旧 Vue 3 原型与新实现混用 | 维护成本与架构混乱 | 已随提交 `ce18b3e 完全重构` 清理；新实现从空仓库开始，不恢复旧代码 | 已解除 |
| Node/pnpm 不在系统 PATH | 直接执行 `pnpm` 命令会失败 | 用户已确认 Node v24.22.3 与 pnpm 11.28.5；当前会话运行时可用，实现时使用完整路径调用 | 已确认 |
| 当前受限执行环境的 Electron 图形进程 IPC 被拒（Mojo `platform_channel` Access denied 0x5） | 默认沙箱内无法启动 Electron 窗口 | 用户已授权在 Electron 验证时使用更宽执行权限；探针窗口已通过。后续 E2E/窗口验证继续按此执行；不将环境错误当成产品缺陷 | 已解除（已授权） |
| Windows 10 x64 验收环境未就绪 | 阻塞 v0.1 的 Windows 10 安装/启动冒烟验收 | 准备 Windows 10 实机或虚拟机；在启动实现前确认 | 待处理 |
| AI/同步范围不可控 | 成本与复杂度超预期 | 作为可跳过版本，单独评审；v0.6 不做批量与自动生成，v0.7 不做实时协作 | 未开始 |
| Windows 签名与更新托管成本 | v1.0 发布时间延后 | 在 v1.0 前完成 TBD 决策，接受无签名或延后发布 | 未开始 |
