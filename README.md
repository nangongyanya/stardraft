# Stardraft (星稿)

Stardraft 是一款面向创作者的桌面写作应用，支持作品管理、章节编辑、自动保存、排版主题自定义以及 TXT 导出功能。

## 功能特性

- **作品管理**：创建、编辑、删除作品，支持卷和章的层级结构
- **写作工作台**：沉浸式编辑器，支持章节标题和正文编辑
- **自动保存**：编辑内容自动保存，关闭时提供保存失败保护
- **排版与主题**：自定义字体、字号、行间距、主题色（浅色/深色）
- **字数统计**：作品总字数、今日新增字数、每日写作目标与进度展示
- **TXT 导出**：支持按卷/章节选择导出范围，生成纯文本文件
- **数据目录**：可自定义数据存储位置，支持打开数据目录

## 技术栈

- **运行时**：Electron + Node.js
- **前端**：React + TypeScript + ProseMirror (编辑器)
- **后端**：Electron 主进程 + SQLite (Drizzle ORM)
- **构建**：electron-vite + electron-builder
- **测试**：Vitest (单元/集成) + Playwright (E2E)

## 快速开始

### 环境要求

- Node.js 18+
- pnpm 8+

### 安装依赖

```bash
pnpm install
```

### 开发模式

```bash
pnpm dev
```

### 构建打包

```bash
pnpm build
```

打包完成后，可执行文件位于 `release` 目录。

### 测试

```bash
# 运行所有测试
pnpm test

# 运行单元与集成测试
pnpm test:unit

# 运行 E2E 测试
pnpm test:e2e
```

## 项目结构

```
src/
├── core/               # 核心业务逻辑（字数统计、导出、本地日期等）
├── main/               # Electron 主进程
│   ├── db/             # 数据库与仓储
│   ├── ipc/            # IPC 通道注册与处理器
│   ├── services/       # 业务服务（作品、卷、章节、设置、统计）
│   └── index.ts        # 入口与生命周期
├── preload/            # 预加载脚本（桥接 API）
├── renderer/           # React 渲染进程
│   ├── components/     # UI 组件
│   ├── lib/            # 工具库（保存控制器、格式化等）
│   ├── stores/         # 状态管理
│   └── styles/         # 样式（CSS 变量与全局样式）
└── shared/             # 共享类型与 Schema
```

## 文档

详细文档位于 `docs` 目录：

- [项目规划](./docs/misc/task-plan.md)
- [技术栈](./docs/specs/TECH_STACK.md)
- [架构设计](./docs/ARCHITECTURE.md)
- [数据库设计](./docs/DATABASE.md)
- [版本文档](./docs/v0.1/)

## 贡献指南

欢迎提交 Pull Request。请参考 [贡献规范](./docs/specs/CONTRIBUTING.md) 了解分支策略、提交规范以及 PR 流程。

## 许可证

MIT License