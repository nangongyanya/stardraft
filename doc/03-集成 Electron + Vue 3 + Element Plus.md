## 一、安装依赖

```bash
# 安装 Vue 3 + Vite + Element Plus
npm install vue@^3.4.0
npm install -D vite @vitejs/plugin-vue concurrently
npm install element-plus
```

---

## 二、项目结构

```
Stardraft/
├── main.js                 ← Electron 主进程
├── preload.js              ← 预加载脚本（安全桥接）
├── package.json
├── vite.config.js          ← vite 配置文件
├── .gitignore
└── src/                    ← Vue 3 渲染进程源码
    ├── main.ts             ← Vue 入口
    ├── App.vue
    └── renderer/           ← 可选：组件目录
```

---

## 三、核心配置文件

### 1. `package.json`（含脚本详解）

```json
{
  "name": "stardraft",
  "version": "1.0.0",
  "main": "main.js",
  "scripts": {
    // 👇【开发】一键启动完整环境（最常用！）
    "start": "concurrently \"npm run dev:electron\" \"npm run dev:vue\"",

    // 👇 启动 Electron 主进程（加载 localhost:5173）
    "dev:electron": "electron .",

    // 👇 启动 Vite 开发服务器（热更新前端）
    "dev:vue": "vite",

    // 👇 构建生产版前端静态资源（输出到 dist/）
    "build:vue": "vite build",

    // 👇 生成可运行的绿色版应用（不打包，用于本地测试）
    "build": "npm run build:vue && electron-builder --dir",

    // 👇 生成最终安装包（.dmg / .exe / .deb，用于发布）
    "dist": "npm run build:vue && electron-builder"
  },
  "devDependencies": {
    "electron": "36.3.0",
    "electron-builder": "25.1.8",
    "vite": "^5.0.0",
    "@vitejs/plugin-vue": "^5.0.0",
    "concurrently": "^8.0.0"
  },
  "dependencies": {
    "vue": "^3.4.0",
    "element-plus": "^2.7.0"
  }
}
```

#### 🔍 脚本作用速查表：
| 脚本 | 用途 | 使用场景 |
|------|------|--------|
| `npm start` | 同时启动 Electron + Vite | **日常开发** |
| `npm run dev:vue` | 仅启动前端服务 | 调试 UI |
| `npm run dev:electron` | 仅启动 Electron | 调试主进程 |
| `npm run build:vue` | 构建前端静态文件 | 打包前置步骤 |
| `npm run build` | 生成可运行文件夹 | **本地测试打包效果** |
| `npm run dist` | 生成安装包 | **正式发布** |

---

### 2. `main.js`（Electron 主进程）

```js
// main.js
const { app, BrowserWindow } = require('electron');
const path = require('path');

function createWindow() {
  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
    },
  });

  // 加载一个本地 HTML 文件
  // win.loadFile('index.html');

  // 开发模式：加载 Vite 服务；生产模式：加载 dist/index.html
  if (app.isPackaged) {
    win.loadFile(path.join(__dirname, 'dist/index.html'));
  } else {
    win.loadURL('http://localhost:5173');
  }

  // 开发时自动打开 DevTools
  if (!app.isPackaged) win.webContents.openDevTools();
}

// 当 Electron 完成初始化时创建窗口
app.whenReady().then(() => {
  createWindow();

  // macOS 特性：即使所有窗口关闭，应用也不退出
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

// 所有窗口关闭时退出（Windows/Linux）
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
```

---

### 3. `preload.js`（安全桥接）

```js
// preload.js
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  // 示例：未来可扩展文件保存、系统通知等
  electron: process.versions.electron,
  platform: process.platform,
});
```

---

### 4. `vite.config.js`

```js
// vite.config.js

// 从 Vite 导入 defineConfig 工具函数，用于定义类型安全的配置
import { defineConfig } from 'vite';

// 导入官方 Vue 插件，使 Vite 能正确处理 .vue 单文件组件
import vue from '@vitejs/plugin-vue';

// 使用 defineConfig 导出配置对象（支持 TypeScript 类型提示）
export default defineConfig({
  // ======================
  // 插件配置
  // ======================
  plugins: [
    vue(), // 启用 Vue 3 单文件组件（.vue）支持
  ],

  // ======================
  // 构建配置（执行 `vite build` 时生效）
  // ======================
  build: {
    // 指定构建输出目录，默认为 'dist'
    // Electron 主进程会从该目录加载生产版 HTML/JS/CSS
    outDir: 'dist',

    // 构建前清空输出目录，避免旧文件残留
    emptyOutDir: true,

    // （可选）其他常用构建选项：
    // sourcemap: true,        // 生成 source map，便于调试生产代码
    // minify: 'terser',       // 使用 terser 压缩（更强大）
    // rollupOptions: { ... }  // 自定义底层 Rollup 配置
  },

  // ======================
  // 开发服务器配置（执行 `vite` 或 `npm run dev:vue` 时生效）
  // ======================
  server: {
    // 指定开发服务器监听的端口
    // Electron 主进程在开发模式下会加载 http://localhost:5173
    port: 5173,

    // 如果指定端口被占用，是否直接报错退出（而不是自动换端口）
    // 设为 true 可避免端口冲突导致 Electron 加载错误地址
    strictPort: true,

    // 监听的主机地址
    // 'localhost' 表示仅允许本机访问（更安全）
    // 若设为 '0.0.0.0'，则局域网其他设备也可访问（如手机调试）
    host: 'localhost',

    // （可选）其他常用开发服务器选项：
    // open: true,             // 启动时自动打开浏览器（Electron 项目通常不需要）
    // proxy: { ... },         // 配置 API 代理，解决跨域问题
    // cors: true,             // 启用 CORS
  },
});
```

---

### 💡 关键说明（针对 Electron 项目）

| 配置项 | 为什么重要？ |
|-------|-------------|
| `outDir: 'dist'` | Electron 打包时会读取此目录作为应用内容，**必须与主进程中的路径一致** |
| `port: 5173` | Electron 的 `main.js` 中写死了 `http://localhost:5173`，**端口必须匹配** |
| `strictPort: true` | 防止 Vite 自动换端口（如 5173），导致 Electron 加载空白页 |
| `host: 'localhost'` | 限制仅本机访问，提升安全性；若需真机调试可改为 `'0.0.0.0'` |

---

### ✅ 最佳实践建议

- **不要随意更改 `port` 和 `outDir`**，除非同步修改 `main.js` 中的加载逻辑。
- 在 `.gitignore` 中确保包含 `dist/`，避免提交构建产物。
- 如需代理后端 API，可在 `server.proxy` 中配置（开发阶段绕过 CORS）。

> 这个配置已为 **Electron + Vue 3 开发场景优化**，开箱即用！

---

### 5. `src/main.ts`（Vue 入口）

```ts
import { createApp } from 'vue';
import App from './App.vue';
import ElementPlus from 'element-plus';
import 'element-plus/dist/index.css';

createApp(App).use(ElementPlus).mount('#app');
```

---

## 四、工作流说明

### 🧪 开发阶段
```bash
npm start
```
- 自动启动 Vite（`http://localhost:5173`）
- 自动启动 Electron 窗口并加载该地址
- 修改 `src/` 中的代码 → 实时热更新

### 📦 本地测试打包
```bash
npm run build
```
- 生成 `dist/`（前端） + `dist_electron/`（可执行应用）
- 可直接双击运行，无需 Node.js 环境

### 🚀 正式发布
```bash
npm run dist
```
- 生成平台专属安装包（如 `Stardraft-1.0.0.dmg`）
- 包含自动更新元数据（`latest.yml`）

---

## ✅ 验证成功标志

1. 运行 `npm start` → 弹出窗口显示 **Element Plus 风格界面**
2. 控制台无报错，且显示 Electron 版本（如 `v36.3.0`）
3. 修改 `App.vue` → 页面自动刷新