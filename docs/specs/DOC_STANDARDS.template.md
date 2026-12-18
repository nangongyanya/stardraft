<!--
模板说明（实例化后删除本注释块）

将本文件复制为目标仓库的 `docs/specs/DOC_STANDARDS.md`（去掉 `.template` 后缀），然后：
  1. 替换全部 `{{...}}` 占位符。
  2. 删除本注释块与各章节中的 `> 📝 填写指引`。
  3. 按本仓库技术栈调整「模块层」自述文件的层级（见 §五）。

占位符：
  {{PROJECT_NAME}}      项目中文名
  {{PROJECT_NAME_EN}}   项目英文名/代号
  {{VERSION}}           当前版本号
  {{DATE}}              更新日期（`YYYY-MM-DD`）
  {{MODULE_PATH}}       主业务模块目录（如 `frontend/`）
-->

# 文档规范

> {{PROJECT_NAME}}（{{PROJECT_NAME_EN}}） · 文档写作与维护准则

**版本：** {{VERSION}}  
**更新：** {{DATE}}

---

## 一、文档类型

| 类型 | 路径 | 语言 | 说明 |
|------|------|------|------|
| 知识库入口 | `AGENTS.md`（各层级） | 英文 | AI Agent 上下文注入，机器可读 |
| 系统文档 | `docs/*.md` | 中文 | 面向人类开发者的架构与操作说明 |
| 规范文档 | `docs/specs/*.md` | 中文 | 技术决策、约定、标准 |
| 版本文档 | `docs/{version}/*.md` | 中文 | 每个版本的交付产物（见下节） |
| 模块自述 | `*/README.md` | 中文 | 模块快速入门（可选） |

---

## 二、版本文档规则

每个开发版本（如 `v1.0`、`v1.1`）在 `docs/{version}/` 目录下维护交付产物。

### 版本文档类型

| 文件 | 阶段 | 说明 | 签入要求 |
|------|------|------|----------|
| `prd.md` | Stage 1 — 产品需求 | 用户故事、验收标准、范围边界 | **必须** — 人工在文件末尾添加 `✅ 已确认 — YYYY-MM-DD 姓名` 后方可开始编码 |
| `design.md` | Stage 2 — 产品设计 | 空态/错误态、交互细节、关键跳转 | 人工 review 即可，无需正式签字；**无新 UI 界面时可跳过** |
| `tech.md` | Stage 3 — 技术方案 | 架构决策、数据模型、API 契约、模块边界、技术风险 | **必须** — 完成 review 后方可开始编码 |
| `test-cases.md` | Stage 4 — 实施 | BDD（Given/When/Then E2E 场景）+ TDD（命名测试桩）合并文件 | 在编码前由 Executor 生成 |
| `test-report.md` | Stage 4 — 实施 | 完整测试套件执行结果，行覆盖率 ≥ 80% | **必须** — 提 PR 前生成，覆盖率达标方可合并 |
| `release-note.md` | Stage 5 — 发布 | 面向用户：功能/修复的白话说明 | 人工 review 后发布 |
| `release-plan.md` | Stage 5 — 发布 | 面向团队：部署步骤、回滚方案、风险核查表 | 人工 review 后发布 |
| `tech-patch-{desc}.md` | 修复/补丁 | 复杂 bug 修复或重要功能调整的补丁说明 | 可选，原始 `tech.md` 无需修改 |

### 补丁版本例外

Bug 修复或小任务（补丁版本）可跳过 Stage 2（设计）和 Stage 5（发布文档）。
所有其他阶段门控仍然适用。

### 版本目录示例

```
docs/
├── v1.0/
│   ├── prd.md            # Stage 1 — 已确认 ✅
│   ├── design.md         # Stage 2 — 可选
│   ├── tech.md           # Stage 3 — 已 review
│   ├── test-cases.md     # Stage 4 — BDD + TDD
│   ├── test-report.md    # Stage 4 — 覆盖率报告
│   ├── release-note.md   # Stage 5
│   └── release-plan.md   # Stage 5
├── v1.1/
│   └── ...
```

---

## 三、文件命名

- `docs/` 下顶层文档：**全大写**，如 `ARCHITECTURE.md`、`RUNBOOKS.md`
- `docs/specs/` 下规范文档：**全大写**，如 `TECH_STACK.md`、`CONTRIBUTING.md`
- `docs/{version}/` 下版本文档：**全小写 + 连字符**，如 `prd.md`、`tech.md`、`test-cases.md`、`tech-patch-upload-retry.md`
- `docs/misc/` 下规划文档：**全小写 + 连字符**，如 `task-plan.md`、`progress.md`
- `AGENTS.md`：各层级均使用此固定文件名
- 禁止使用中文文件名
- 禁止空格，使用 `-` 或 `_` 连接多词

---

## 四、文档结构规范

### 必含元素

每份文档顶部必须包含：

```markdown
# 文档标题

> 项目标识 · 文档副标题

**版本：** {version}  
**更新：** YYYY-MM-DD
```

### 章节编号

使用中文序号（一、二、三……）作为顶级章节，阿拉伯数字（1.1、1.2）作为二级节。

### 代码块

- 所有命令示例必须指定语言标识符：` ```bash `、` ```typescript `、` ```python `
- 命令示例必须可直接运行（不使用 `$` 前缀，不含占位符解释文字）
- 占位符用 `<描述>` 格式，如 `<ip>`

### 表格

优先使用表格呈现多维度对比信息（技术选型、命令列表、配置项等）。

---

## 五、AGENTS.md 规范

`AGENTS.md` 是为 AI Agent 提供项目上下文的机器可读文档，与普通文档规范略有不同：

- **语言：英文**（区别于 `docs/` 下的中文文档）
- **结构**：按根 `AGENTS.md` §1 Start Here 规定的阅读顺序组织内容
- **内容要求**：必须包含明确的禁止项（ANTI-PATTERNS），避免 AI 产生错误操作
- **更新触发**：架构变更、新增模块、关键约定变化时必须同步更新
- **层级关系**：
  - 根 `AGENTS.md`：项目全局入口（含完整开发工作流）
  - `{{MODULE_PATH}}AGENTS.md`：主业务模块知识库
  - 待填：其他模块的知识库

> 📝 填写指引：按仓库实际模块列出各层级 `AGENTS.md`，无模块自述的层删掉。

---

## 六、文档维护

### 何时更新文档

> 📝 填写指引：把本仓库真实存在的文档填进右列；左侧变更类型可按项目调整。

| 变更类型 | 需更新的文档 |
|----------|-------------|
| 新增依赖 | `docs/specs/TECH_STACK.md` |
| 修改 CLI 命令或参数 | `docs/RUNBOOKS.md`、相关 `AGENTS.md` |
| 修改部署配置 | `docs/RUNBOOKS.md`、根 `AGENTS.md` |
| 新增路由/模块 | `docs/ARCHITECTURE.md`、对应模块 `AGENTS.md` |
| 修改数据表/字段 | `docs/DATABASE.md` |
| 修改分支/提交约定 | `docs/specs/CONTRIBUTING.md` |
| 新增 `docs/` 下文档 | `docs/INDEX.md`（同一提交） |

### 文档审查清单（PR 时）

- [ ] 变更涉及的文档已同步更新
- [ ] 命令示例已验证可执行
- [ ] 文档顶部的 `**更新：**` 日期已更新
- [ ] 内部链接（`[文档名](./路径.md)`）有效
- [ ] 新版本文档已在 `docs/INDEX.md` 版本文档区注册

---

## 七、禁止事项

- 禁止在文档中记录密码、Token、私钥等敏感信息
- 禁止文档与代码长期不同步（超过 2 个 PR 周期未更新视为欠债）
- 禁止在 `AGENTS.md` 中使用中文（保持英文，确保 AI 上下文解析一致性）
- 禁止创建空文档或仅含标题的占位文档
- 禁止在 `prd.md` 确认门控通过前开始编码
- 禁止在 `tech.md` review 完成前开始编码
