<!--
模板说明（实例化后删除本注释块）

将本文件复制为目标仓库的 `docs/specs/CONTRIBUTING.md`（去掉 `.template` 后缀），然后：
  1. 替换全部 `{{...}}` 占位符，按本仓库真实约定调整 scope 与代码规范。
  2. 删除本注释块与各章节中的 `> 📝 填写指引`。

占位符：
  {{PROJECT_NAME}}      项目中文名
  {{PROJECT_NAME_EN}}   项目英文名/代号
  {{VERSION}}           当前主干版本号（如 `v1.0`）
  {{DATE}}              更新日期（`YYYY-MM-DD`）
  {{PACKAGE_MANAGER}}   包管理器（如 `pnpm`）
-->

# 贡献规范

> {{PROJECT_NAME}}（{{PROJECT_NAME_EN}}） · 代码贡献与协作规范

**版本：** {{VERSION}}  
**更新：** {{DATE}}

---

## 一、分支策略

### 分支命名

| 前缀 | 用途 | 示例 |
|------|------|------|
| `feat/` | 新功能 | `feat/<feature-name>` |
| `fix/` | Bug 修复 | `fix/<bug-name>` |
| `chore/` | 依赖更新、配置变更 | `chore/<change>` |
| `docs/` | 文档变更 | `docs/<doc-name>` |
| `refactor/` | 重构（不改行为） | `refactor/<scope>` |

### 主干分支

- `{{VERSION}}`：当前版本主干，所有开发基于此分支
- 不直接 push 到主干，通过 PR 合并

> 📝 填写指引：若按功能分支 + 合并到 `main` 的方式协作，改写本节。

---

## 二、提交规范

遵循 [Conventional Commits](https://www.conventionalcommits.org/) 格式：

```
<type>(<scope>): <subject>

[optional body]
```

### 类型（type）

| 类型 | 说明 |
|------|------|
| `feat` | 新功能 |
| `fix` | Bug 修复 |
| `docs` | 文档变更 |
| `style` | 格式调整（不影响逻辑） |
| `refactor` | 重构 |
| `chore` | 构建/依赖/配置变更 |
| `perf` | 性能优化 |

### 作用域（scope）

> 📝 填写指引：按本仓库真实模块划分填写，与 `docs/ARCHITECTURE.md` §三 的模块表保持一致。

| scope | 说明 |
|-------|------|
| `待填` | 待填 |

### 示例

```
feat(<scope>): add <feature> to <area>
fix(<scope>): correct <bug> in <area>
chore: upgrade <dependency> to <version>
docs: update ARCHITECTURE with <topic>
```

---

## 三、代码规范

### 通用

- **严禁** 类型压制：`as any` / `@ts-ignore` / `@ts-expect-error`
- **严禁** 空 `catch` 块 `catch (e) {}`
- 新增文件必须有完整的类型覆盖
- 共享类型/工具定义放在共享目录，禁止各处重复定义

> 📝 填写指引：若使用语言级 linter/formatter，在此写明命令与配置位置。

### 语言/框架特定规范

> 📝 填写指引：把本技术栈的硬性约定写进这里（目录约定、状态管理方式、数据获取方式、路径别名规则等）。原则是：**能被 linter 强制的写进配置，不能强制的写在这里**。

| 约定 | 要求 |
|------|------|
| 待填 | 待填 |

### 包管理

- 依赖安装统一使用 `{{PACKAGE_MANAGER}}`
- 安装依赖：`{{PACKAGE_MANAGER}} add <package>`
- 安装 devDeps：`{{PACKAGE_MANAGER}} add -D <package>`
- **禁止** 混用其他包管理器的安装命令

---

## 四、Pull Request 规范

### PR 标题

与提交格式一致：`<type>(<scope>): <subject>`

### PR 描述模板

```markdown
## 变更内容
<!-- 简述本次改动 -->

## 影响范围
<!-- 涉及的模块 / 数据 / 接口 / 文档 -->

## 测试方式
<!-- 执行了哪些命令？手动操作步骤？单元测试？ -->

## 注意事项
<!-- 上线前需要的特殊操作、依赖项变更等 -->
```

### 合并前检查清单

- [ ] 构建通过（有构建产物的改动）
- [ ] 类型检查无新增错误
- [ ] PR 描述填写完整
- [ ] 不含被 gitignore 的文件
- [ ] 不含类型压制
- [ ] 相关文档已同步更新（如有）

---

## 五、部署流程

> 📝 填写指引：写明推送/部署的实际链路。部署方式未定则明确写 TBD，不要留空。

```bash
git push origin {{VERSION}}
```

部署形态与回滚方式见 [RUNBOOKS §五 部署](../RUNBOOKS.md#五部署)。
