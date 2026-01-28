// preload.js
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  // 示例：未来可扩展文件保存、系统通知等
  electron: process.versions.electron,
  platform: process.platform,
});