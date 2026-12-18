# 文档索引

> 星尘手稿（Stardraft）· 技术文档体系

**版本：** v0.1（规划中）  
**更新：** 2026-12-18

---

## 工程规范（永久有效，不随版本变化）

| 文档 | 说明 | 适用场景 |
|------|------|----------|
| [ARCHITECTURE](./ARCHITECTURE.md) | 系统架构、模块边界、关键流程、当前状态与演进路线 | 理解整体设计、命名组件、规划版本 |
| [specs/TECH_STACK](./specs/TECH_STACK.md) | 技术选型、TBD 清单、决策记录与禁用依赖 | 技术决策、引入新依赖前必读 |

> 以下模板尚未实例化：`specs/DOC_STANDARDS`、`specs/CONTRIBUTING`、`specs/TEST_STANDARDS`、`specs/DESIGN`、`RUNBOOKS`、根目录 `AGENTS.md`。在对应规范启用前，版本门控与成本规则以 [task-plan](./misc/task-plan.md) 为准。

---

## 版本交付文档

尚无已启动版本。每个版本在 `docs/{version}/` 下维护交付产物，类型和门控规则见 [task-plan](./misc/task-plan.md) §五。

### v0.1 — 能写（待启动）

| 文档 | 状态 | 说明 |
|------|------|------|
| v0.1/prd.md | 未创建 | Stage 1：产品需求，人工确认后才能编码 |
| v0.1/design.md | 未创建 | Stage 2：UI 交互设计 |
| v0.1/tech.md | 未创建 | Stage 3：技术方案（数据模型、IPC 契约、快捷键、字数口径） |
| v0.1/test-cases.md | 未创建 | Stage 4：BDD 场景 + TDD 测试桩 |
| v0.1/test-report.md | 未创建 | Stage 4：测试报告 |
| v0.1/release-note.md | 未创建 | Stage 5：用户侧发布说明 |
| v0.1/release-plan.md | 未创建 | Stage 5：发布与回滚计划 |

> 以上文件在版本启动后创建；文件名不带链接，避免当前指向不存在的文档。

---

## 项目规划

| 文档 | 说明 | 适用场景 |
|------|------|----------|
| [项目任务拆解与倒排计划](./misc/task-plan.md) | 版本清单、功能范围与验收、开发门控、成本控制规则 | 按版本开发、评估范围与排期 |
| [当前进度与后续工作安排](./misc/progress.md) | 整体进度、下一步与风险 | 进度汇报、恢复上下文 |

---

## 项目全景

```
stardraft/
├─ docs/
│  ├─ INDEX.md                       # 文档入口
│  ├─ ARCHITECTURE.md                # 系统架构与术语表
│  ├─ specs/TECH_STACK.md            # 技术选型权威文档
│  ├─ misc/task-plan.md              # 版本清单与开发计划
│  ├─ misc/progress.md               # 当前进度
│  ├─ v0.1/                          # v0.1 启动后创建版本文档
│  └─ *.template.md                  # 尚未实例化的模板
├─ src/                              # v0.1 起创建：main / preload / renderer / core / shared
├─ tests/                            # v0.1 起创建：unit / e2e
└─ package.json                      # v0.1 起创建
```

> **当前阶段：** 规划完成，等待 v0.1 范围确认。详见 [current progress](./misc/progress.md) 与 [ARCHITECTURE](./ARCHITECTURE.md)。
