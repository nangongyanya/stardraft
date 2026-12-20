# v0.6 测试用例 — AI 辅助

**版本：** v0.6 · **更新：** 2026-12-20 · **阶段：** Stage 4 — 测试设计与实现  
**状态：** 主路径已实现并执行；下方已标记未覆盖项不是通过结论。实际证据见 [test-report.md](./test-report.md)。

## 一、BDD 场景

- **US-01 配置与密钥**：Given 无配置 When 填写 loopback URL/模型/Key 保存并测试 Then 连接成功且保存后 Key 输入清空、列表显示当前；Given 已有 Key When 留空编辑 Other fields Then 密文保留；Given 删除当前 Then 当前为空不切其他；Given 远程 http/userinfo Then 保存拒绝。
- **US-02 模板**：Given 首次打开 Then 六内置每能力一个只读；When 新建/更新含合法白名单变量 Then 保存；When 使用未知/未闭合变量 Then 提示并拒绝。
- **US-03 上下文**：Given 已保存章节与选区 Then prepare 摘要列出选中来源/字数上限/canStart；When 取消来源 Then 请求体不含该来源；When 保存内容变化 Then start 返回 stale 不请求。超限/光标截取为待补 E2E。
- **US-04 正文生成**：Given 选区润色 Then SSE 增量、差异两栏；When 确认替换 Then 编辑器保存、commit 通过；When Ctrl+Z Then 原文恢复。取消/401/非法流在集成层测；扩写/缩写独立 E2E、真实超时待补。
- **US-05 起名/大纲**：Given 起名 Then 结果文本可复制且不改稿；Given 章节大纲 Then 确认后只写当前章大纲（空原大纲直接写）；历史回退/大纲 Ctrl+Z 边界未全 E2E。
- **US-06 应用保护**：Given 已完成结果 Then 未点按钮不写；Given 目标已变化 Then 编辑器不匹配/主进程 commit 拒绝；历史回退仅在保存目标仍等于 after 时允许。
- **US-07 历史**：Given 完成/取消/失败与 applied/reverted Then 列表/详情快照/token/回退状态；Given 目标后续改动 Then canRevert false；Given 清空/删除 Then DB 级联应用记录；未关联起名 bucket 可列出。
- **US-08 网络边界**：Given 只 prepare/list/test 以外无动作 Then fake server 计数不增；Given 未配置 Then 生成禁用；Given 只读/写普通正文 Then 无 AI 请求。

## 二、自动化落点

| 层 | 文件 | 覆盖 |
|---|---|---|
| 单元 | `tests/unit/v06-ai-core.test.ts` | 模板、变量、SSE、JSON、规范化、diff、PM 位置、URL |
| 集成 | `tests/integration/v06-ai.test.ts` | 临时 SQLite、fake cipher/HTTP：密钥、模板、prepare/stale、SSE、usage、取消、401/非法、应用/回退、大纲、历史清理、中断恢复 |
| E2E | `tests/e2e/v06.spec.ts` | 配置/测试连接/Key 不回显、起名、润色差异替换、Ctrl+Z、历史回退、章节大纲应用 |
| 回归 | 既有 28 条 E2E、旧 Vitest | v0.1–v0.5 |

## 三、待补验收（不得标通过）

- `STARDRAFT_PERF=1`：200 条历史列表/详情与 50k 上下文 prepare 已由 `tests/integration/v06-perf.test.ts` 实测（见 test-report §二）；SSE 大流事件循环另测未做。
- 扩写、缩写各自独立生成与应用 E2E；真实请求取消、超时、429、空流、超限截取确认、模板 CRUD/未知变量 UI、AI 设置 dirty 窗口关闭确认。
- 历史回退跨章切换、大纲回退后 textarea Ctrl+Z、历史未应用记录不可应用提示、删除作品/旧备份升级含 v0.5→0006。
- 真实 OpenAI 兼容服务六能力、token 用量与输出质量人工验收；NSIS 0.6.0 打包与启动冒烟。
