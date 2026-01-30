import { createApp } from 'vue';
import App from './App.vue';
import ElementPlus from 'element-plus';
import zhCn from 'element-plus/dist/locale/zh-cn.mjs';
import 'element-plus/dist/index.css';

// 确保在 DOM 加载完成后再挂载 Vue 应用
document.addEventListener('DOMContentLoaded', () => {
  createApp(App).use(ElementPlus, { locale: zhCn }).mount('#app');
});