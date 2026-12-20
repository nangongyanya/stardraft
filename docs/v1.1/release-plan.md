# v1.1 发布与回滚计划 — 故事圣经（已人工验收，内部试用就绪）

> **状态：已执行。** Stage 4 自动化门禁已通过；项目所有者于 2026-12-21 回复「人工验收通过」，并指示中文提交说明提交/推送、打包安装程序。未签名安装包已构建、打包产物冒烟通过；**内部试用就绪，未对外公开发布**。应用内自动更新保持默认禁用。

**版本：** 1.1.0（Windows x64 内部试用，已人工验收）  
**日期：** 2026-12-21

## 一、当前已完成的发布前门控

- `pnpm typecheck`、`pnpm lint`、`pnpm test`（258 passed / 10 skipped）、`pnpm test:coverage`（lines 86.94%）、`STARDRAFT_PERF=1 pnpm test`（268/268）、`pnpm test:e2e`（43/43）、`pnpm build` 通过；详见 test-report。
- `package.json` 版本已为 `1.1.0`；无新增依赖。
- 迁移 `drizzle/0007_v11_story_bible.sql` 已由 Drizzle 生成并经过 v0.4/v0.5/v0.6 真实夹具升级/重复打开/备份与恢复测试。
- **安装包已构建（未签名）：** `release/Stardraft-1.1.0-setup.exe`，140,303,327 字节，SHA-256 `418C4312057B7A171E21F3CC3994A8801DC5FA1895987F45DC29CAC3341B7ABB`；build 时间 2026-12-21 03:23:17（本地）。electron-builder 26.18.0 / NSIS x64；未配置代码签名证书，签名跳过。
- **打包产物冒烟通过：** Playwright Electron 以隔离 profile 启动 `release/win-unpacked/Stardraft.exe`；`app.getVersion()`=`1.1.0`；通过渲染层 API 创建作品、保存正文、`storyBible.overview`、`storyBible.audit.run`（rule set `story-rules-1`）均成功；未依赖自动化测试钩子；临时 profile 已删除。未执行独立安装器 GUI 安装/卸载自动化（由所有者按需在实机试用）。

## 二、已执行步骤与记录（2026-12-21）

- [x] 项目所有者确认「人工验收通过」；审阅记录/限制保留在 [test-report.md](./test-report.md) §五/§七、[sb-eval.md](./sb-eval.md)。
- [x] 全部门控实跑通过：typecheck/lint/test（258 passed / 10 skipped）、coverage lines 86.94%、`STARDRAFT_PERF=1` 268/268、E2E 43/43、build。
- [x] `pnpm dist:win` 构建未签名 Windows x64 NSIS 安装包；产物冒烟通过（见上）。
- [x] 安装包字节数/SHA-256/构建时间写入本文件；[test-report.md](./test-report.md) 与 [release-note.md](./release-note.md) 已更新为最终状态。
- [x] 按所有者明确指示以中文提交说明 commit + push；未创建公开 Release、未对外公开发布。
- [ ] 内部试用分发由所有者按需决定；应用内更新默认禁用，不擅自启用真实 HTTPS feed/签名。

## 三、回滚与数据安全

- v1.1 是 **forward-only** 迁移；旧 v1.0 应用不能读取已升级到 0007 的库。回滚到 v1.0 必须使用升级前自动生成的 `pre_migration` 备份（或用户已有 v1.0 备份），先完整退出应用，再恢复数据库文件并保留失败现场。
- 恢复前仍按既有流程：完整性检查、校验备份 sha256/manifest、恢复前备份、失败保留旧库与错误页。章节/作品回收站、快照、普通备份/恢复沿用 v1.0 行为。
- 故事圣经数据随作品回收站软删保留；永久删除作品才级联清空。章节软删使相关 evidence `evidenceCurrent=false`；硬删使引用 SET NULL；恢复后按 FK 重新可用。
- 作品包 v4 不包含 AI proposals/runs/reports/findings/Prompt；旧 v1–v3 作品包仍可导入（故事圣经为空）；不导出模型/API Key。
- 若发现数据丢失或迁移错误：停止继续分发，保留原库/备份/日志（不含正文/Key），用 `pre_migration` 备份恢复，按缺陷记录修复后再评估。
