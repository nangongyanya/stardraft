import { createApp } from 'vue';
import App from './App.vue';
import ElementPlus from 'element-plus';
import zhCn from 'element-plus/es/locale/lang/zh-cn';
import 'element-plus/dist/index.css';
import './assets/styles/global.scss'

// 确保在 DOM 加载完成后再挂载 Vue 应用
document.addEventListener('DOMContentLoaded', () => {
  createApp(App).use(ElementPlus, { locale: zhCn }).mount('#app');
});