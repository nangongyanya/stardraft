# v1.0 测试用例 — 发布

**日期：** 2026-12-20 · **阶段：** Stage 4
实际结果/未覆盖项见 [test-report.md](./test-report.md)；本文件为测试设计与验收清单，不把未执行的用例标为通过。

## BDD 场景

- **US-01 引导/示例/空态**：Given 全新空 profile When 启动 Then 欢迎 Dialog 一次；When 跳过/关闭 Then `onboardingSeenV1` 持久化，重启不自动弹；Given 已有作品但无该 key Then 不强制弹；When 设置→帮助与更新→欢迎引导 Then 可重开；When 点新建作品 Then 打开新建表单。Given 只读示例 When 打开/滚动/关闭 Then works/今日统计/DB 不变；When 点复制 Then 事务创建普通作品（两章/设定/字数/索引/今日），失败全回滚。
- **US-02 性能/稳定性**：Given 1M 字/500 章/50k max 合成书稿 When 打开目录/saveDraft Then service 阈值 ≤150ms；既有搜索≤100ms、旧基准无退化；Given 保存失败/异常退出 Then 现有 dirty、重试、恢复横幅保留；启动/RSS 未测项不判通过。
- **US-03 升级/备份**：Given v0.1→最新、v0.2→最新既有夹具、v0.4/v0.5/v0.6 终点数据库 When 打开到 v1.0 Then 旧 data/字数/大纲/设定/素材/密文保留，待迁移先生成有效 pre_migration 备份；已是 v0.6 schema 不伪造迁移；重开幂等、不重复备份；v1.0 不新增迁移。
- **US-04 更新**：Given 未配置/开发/非 packaged/缺签名策略 When 启动或查看 Then disabled、不自动请求；Given fake adapter When 检查错误 Then 脱敏错误；重试→available（版本/说明/大小）→下载 progress→cancel→available→download→complete→downloaded→显式安装交接。下载迟到事件忽略；重复请求不叠加；仅 downloaded 可安装；真实 HTTPS feed/签名/实装未验证为阻塞。
- **US-05 无障碍**：快捷键表/显示与实际 handler 一致；F1/Esc/焦点回归；可访问名称/角色；关键文本/控件对比度（纯函数/人工）；100/125/150% 缩放和系统辅助技术未全自动，列人工验收；减少动效 CSS。
- **US-06 发布物料**：当前实现/自动化/构建报告完成；正式 1.0 NSIS 安装包、打包启动、真实发布说明与回滚待验收/所有者指示，不擅自发布。
- **US-07 首页开源与赞助**：有/无作品首页均见 Gitee 地址；在浏览器打开只调固定 URL（主进程白名单，E2E shell spy），复制读回；赞助摘要可见、默认折叠；展开后支付宝/微信原始图片清晰/完整/有 alt/label；文案轻松且声明完全自愿、不卖功能；不写业务库、无支付 SDK/二维码解析/请求/遥测。

## 自动化映射

- 单元：`tests/unit/v10-core.test.ts`、`tests/unit/v10-updates.test.ts`、`tests/unit/v06-ai-core.test.ts` 等旧套件。
- 集成：`tests/integration/v10-services.test.ts`、`v10-upgrade.test.ts`、`v10-perf.test.ts`（条件）+ 旧 26 文件。
- E2E：`tests/e2e/v10.spec.ts`（3 条）+ 旧 33 条，其中既有 `app.spec` 恢复横幅测试适配“新用户先跳过欢迎”；其它旧 E2E 通过 fixture 首次自动跳过欢迎，`testFresh` 保留首启供 onboarding 场景观察。

## 人工验收（2026-12-20 项目所有者确认通过；已知限制随包披露）

1. 全新安装/升级安装的数据安全与真实启动，无签名 SmartScreen 告知。
2. 用实际手机检查两张收款码清晰、自愿声明可读；点击仓库地址实际打开默认浏览器。
3. **真实更新专项仍为已知限制**：当前未签名内部试用包更新默认禁用、零请求；真实 HTTPS 更新源+签名构建的检查/下载/取消/重启安装未验证，不计为真实更新通过。v1.0 人工验收关闭的是当前已实现范围，该限制在发布说明/计划中明示。
4. Windows 100/125/150% 缩放、高对比/减少动效、Narrator 或键盘全流程人工走查；参考机启动/RSS 记录。
5. v0.5 人工验收仍未单独记录；v1.0 已按项目所有者 2026-12-20 的「人工验收通过」记录关闭为内部试用就绪，未对外发布。
