// renderer.js - 渲染进程专用脚本
document.addEventListener('DOMContentLoaded', () => {
  // 使用 preload.js 中暴露的 API 获取 Electron 版本
  if (window.electronAPI) {
    document.getElementById('electron-version').textContent = window.electronAPI.electron;
  } else {
    document.getElementById('electron-version').textContent = '无法获取';
  }
});