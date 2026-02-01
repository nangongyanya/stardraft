# 🌟 星尘手稿 (Stardraft)

用结构化灵感，驱动 AI 创作

[![License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-lightgrey)](#)
[![Electron](https://img.shields.io/badge/Electron-36.3.0-47848f?logo=electron)](https://www.electronjs.org/)
[![Vue.js](https://img.shields.io/badge/Vue.js-3.4.0-4fc08d?logo=vue.js)](https://vuejs.org/)
[![Element Plus](https://img.shields.io/badge/Element_Plus-2.7.0-409eff?logo=element)](https://element-plus.org/)

## 📖 项目简介

星尘手稿是一款专为小说创作者设计的桌面应用程序，结合了传统写作工具的结构化管理能力和现代 AI 辅助创作的强大功能。通过清晰的三栏式界面布局，帮助作家更好地组织创作思路，提高写作效率。

## 🎯 核心特性

### 📁 结构化项目管理
- **书籍管理**：支持多本书籍的创建、编辑和分类管理
- **分卷系统**：灵活的分卷管理，支持自定义卷名和描述
- **章节组织**：层次化的章节管理系统，便于大型作品的结构规划
- **项目树导航**：直观的左侧项目资源管理器，快速切换不同内容模块

### ✍️ 多维度内容编辑
- **全局大纲编辑**：统筹整部作品的故事框架和发展脉络
- **章节大纲管理**：详细的章节规划，支持批量编辑和调整
- **人物卡片系统**：完整的人物档案管理，包含外观、性格、背景等详细信息
- **章节内容创作**：专业的文本编辑器，支持实时字数统计

### 🤖 AI 创作助手
- **智能生成功能**：基于上下文的 AI 内容生成
- **多样化模板**：预设多种创作模板（小说大纲、章节内容、角色对话等）
- **历史记录管理**：保存和复用优秀的 AI 生成结果
- **自定义提示词**：支持个性化 Prompt 模板的创建和管理
- **多 API 支持**：可配置不同的 AI 服务商接口

### 📊 进度追踪统计
- **实时字数统计**：精确的字数计算和进度追踪
- **目标管理**：设定写作目标，可视化进度完成情况
- **统计报表**：详细的写作数据分析和趋势图表

## 🛠️ 技术架构

### 前端技术栈
- **Vue 3** + **TypeScript**：现代化的前端框架，提供类型安全和响应式编程
- **Element Plus**：企业级 UI 组件库，美观易用的界面组件
- **SCSS**：CSS 预处理器，支持变量、混合和嵌套样式

### 桌面应用框架
- **Electron 36.3.0**：跨平台桌面应用开发框架
- **Vite**：极速的前端构建工具，提供热重载开发体验

### 数据存储
- **SQLite (better-sqlite3)**：轻量级嵌入式数据库，支持复杂查询和事务处理
- **本地文件存储**：所有数据保存在本地，保障隐私安全

### 开发工具
- **Concurrently**：并行运行多个 npm 脚本
- **Electron Builder**：专业的 Electron 应用打包工具

## 📋 系统要求

- **操作系统**：Windows 10+/macOS 10.15+/Ubuntu 18.04+
- **Node.js**：v18.0.0 或更高版本
- **内存**：建议 4GB RAM 以上
- **存储空间**：至少 500MB 可用空间

## 🚀 快速开始

### 1. 环境准备

确保已安装 Node.js (建议 v18+ 或 v20+)：

```bash
node -v  # 应 ≥ v18.0.0
npm -v   # 应 ≥ 8.0.0
```

### 2. 克隆项目

```bash
git clone https://github.com/yourusername/stardraft.git
cd stardraft
```

### 3. 安装依赖

```bash
# 设置国内镜像源（推荐）
npm config set registry https://registry.npmmirror.com

# 安装项目依赖
npm install

# 安装 Electron 相关依赖
npm install electron@36.3.0 electron-builder@25.1.8 --save-dev
```

### 4. 启动开发环境

```bash
npm start
```

这将同时启动 Electron 主进程和 Vue 开发服务器。

### 5. 构建生产版本

```bash
# 构建 Vue 项目
npm run build:vue

# 构建 Electron 应用
npm run dist
```

## 🎮 使用指南

### 基础操作

1. **创建新书**：在左侧项目树中右键点击空白区域，选择"新建书籍"
2. **编辑大纲**：点击书籍下的"全局大纲"节点，在中央编辑区进行编辑
3. **管理章节**：在"章节目录"中添加分卷和章节
4. **创建人物**：在"人物卡"中添加和管理角色信息
5. **使用 AI 助手**：点击右上角"显示AI"按钮，打开 AI 创作面板

### 快捷键

- `Ctrl + Shift + A`：切换 AI 助手面板显示/隐藏
- `Ctrl + S`：保存当前编辑内容（部分编辑器支持）

### 📸 截图展示

<div align="center">
  <img src="./doc/imgs/readme/01-空白页.png" alt="主界面" width="45%" />
  <img src="./doc/imgs/readme/02-故事大纲.png" alt="AI创作助手" width="45%" />
  <br/>
  <img src="./doc/imgs/readme/04-人物角色.png" alt="角色编辑器" width="45%" />
  <img src="./doc/imgs/readme/03-章节大纲.png" alt="大纲编辑器" width="45%" />
  <br/>
  <img src="./doc/imgs/readme/05-章节目录.png" alt="章节编辑器" width="45%" />
  <img src="./doc/imgs/readme/06-章节生成提示词配置.png" alt="AI提示词配置" width="45%" />
</div>

## 🗃️ 数据结构

项目使用 SQLite 数据库存储所有信息，主要表结构包括：

- `books`：书籍基本信息表
- `volumes`：分卷信息表
- `chapters`：章节内容表
- `characters`：人物卡信息表
- `outlines`：全局大纲表
- `chapter_outlines`：章节大纲表

所有数据均保存在本地 `stardraft.db` 文件中。

## 🚀 待开发功能列表

### 📁 项目管理增强功能
- [ ] 书籍新建、删除、重命名功能
- [ ] 内容树数据绑定和动态加载
- [ ] 右键菜单：编辑、删除、导出功能
- [ ] 书籍封面图片上传和管理
- [ ] 书籍分类标签系统
- [ ] 项目搜索和筛选功能

### ✍️ 编辑功能完善
- [ ] 大纲编辑功能增强
- [ ] 章节大纲批量编辑和调整
- [ ] 人物卡编辑器功能强化
- [ ] 章节内容富文本编辑器
- [ ] 拖拽排序功能（章节、人物卡）
- [ ] 内容模板和片段库
- [ ] 多光标编辑支持

### 🤖 AI 功能扩展
- [ ] 完整的 Prompt 模板引擎
- [ ] 多种 AI 服务接口集成（OpenAI、Claude、通义千问等）
- [ ] 上下文感知功能（前后章节内容关联）
- [ ] 角色对话生成功能
- [ ] 场景描写模板
- [ ] 情景转折设计工具
- [ ] AI 生成内容质量评估
- [ ] 批量内容生成任务

### 📊 统计与分析功能
- [ ] 详细的写作统计报表
- [ ] 写作习惯和节奏分析
- [ ] 目标达成进度可视化
- [ ] 每日/每周写作趋势图表
- [ ] 热力图写作活跃度展示
- [ ] 写作效率分析报告
- [ ] 里程碑提醒和成就系统

### 💡 创作辅助工具
- [ ] 灵感碎片收集池
- [ ] 创意卡片管理系统
- [ ] 灵感与章节关联功能
- [ ] 写作提醒和定时器
- [ ] 创作障碍突破工具
- [ ] 同义词替换和润色建议
- [ ] 写作风格分析工具

### 🔍 版本管理功能
- [ ] 章节版本历史管理
- [ ] 内容变更对比展示
- [ ] 版本回滚功能
- [ ] 差异高亮显示
- [ ] 版本备注和标签
- [ ] 自动版本快照
- [ ] 版本导出和分享

### 📤 导出与分享功能
- [ ] TXT 格式导出
- [ ] DOCX 格式导出
- [ ] PDF 格式导出
- [ ] Markdown 格式导出
- [ ] EPUB 电子书格式导出
- [ ] 自定义导出模板
- [ ] 批量导出支持
- [ ] 导出样式自定义
- [ ] 分享链接生成

### 🎨 界面与交互优化
- [ ] 主题切换功能（浅色/深色模式）
- [ ] 自定义界面配色方案
- [ ] 现代化 UI 设计升级
- [ ] 拖拽功能实现（人物卡到细纲）
- [ ] 流畅的动画效果和过渡
- [ ] 键盘快捷键系统完善
- [ ] 触摸屏手势支持
- [ ] 响应式布局优化
- [ ] 窗口大小记忆功能

### 🔧 系统功能增强
- [ ] 数据备份和恢复功能
- [ ] 云同步支持（可选）
- [ ] 多设备数据同步
- [ ] 自动保存机制优化
- [ ] 崩溃恢复和数据保护
- [ ] 性能监控和优化
- [ ] 插件系统架构
- [ ] 第三方工具集成
- [ ] 多语言界面支持

### 🧪 测试与质量保障
- [ ] 跨平台兼容性测试
- [ ] 性能压力测试
- [ ] 用户体验测试
- [ ] 异常处理机制完善
- [ ] 单元测试覆盖率提升
- [ ] 集成测试自动化
- [ ] 用户反馈收集系统
- [ ] Bug 跟踪和修复流程

## 🤝 贡献指南

欢迎任何形式的贡献！请遵循以下步骤：

1. Fork 本仓库
2. 创建功能分支 (`git checkout -b feature/AmazingFeature`)
3. 提交更改 (`git commit -m 'Add some AmazingFeature'`)
4. 推送到分支 (`git push origin feature/AmazingFeature`)
5. 开启 Pull Request

### 开发规范

- 遵循现有的代码风格和项目结构
- 新增功能请编写相应的单元测试
- 提交前请确保所有测试通过
- 更新相关文档和注释

## 📄 许可证

本项目采用 MIT 许可证 - 查看 [LICENSE](LICENSE) 文件了解详情。

## 🙏 致谢

- [Electron](https://www.electronjs.org/) - 跨平台桌面应用框架
- [Vue.js](https://vuejs.org/) - 渐进式 JavaScript 框架
- [Element Plus](https://element-plus.org/) - Vue 3 组件库
- [SQLite](https://www.sqlite.org/) - 轻量级数据库引擎

## 📞 联系方式

如有问题或建议，请通过以下方式联系：

- 提交 [Issue](https://github.com/yourusername/stardraft/issues)
- 发送邮件至：346525951@qq.com
<!-- - 加入讨论群：[微信群/QQ群链接] -->

---

⭐ 如果你觉得这个项目有用，请给个 Star 支持一下！