// vite.config.js

// 从 Vite 导入 defineConfig 工具函数，用于定义类型安全的配置
import { defineConfig } from 'vite';
// 导入 Node.js 的 path 模块，用于处理文件路径
import { resolve } from 'path';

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
  // 路径别名配置
  // ======================
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src'),
      '@components': resolve(__dirname, 'src/components'),
      '@assets': resolve(__dirname, 'src/assets'),
      '@utils': resolve(__dirname, 'src/utils'),
      '@types': resolve(__dirname, 'src/types')
    }
  },

  // ======================
  // CSS 配置
  // ======================
  css: {
    preprocessorOptions: {
      scss: {
        // 减少 Sass 弃用警告
        silenceDeprecations: ['legacy-js-api', 'import', 'global-builtin'],
        // 添加现代化的 Sass 配置
        api: 'modern-compiler'
      }
    }
  },

  // ======================
  // 构建配置（执行 `vite build` 时生效）
  // ======================
  build: {
    // 指定构建输出目录，默认为 'dist'
    // Electron 主进程会从该目录加载生产版 HTML/JS/CSS
    outDir: 'dist',

    // 构建前清空输出目录，避免旧文件残留
    emptyOutDir: true,

    // 指定相对于构建输出目录的公共基础路径
    // 如果需要将构建产物部署到非根路径，可以在这里设置相对路径
    // publicPath: './',  // 如果需要相对路径部署，取消注释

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

    // Vite 会自动服务 ./index.html 作为根路由
    // root: 'src/index/index.html', // HTML 文件所在目录，已更新为新位置
  },
});