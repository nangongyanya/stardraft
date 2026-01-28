// preload.js
const { contextBridge, ipcRenderer } = require('electron');

// 安全地将 electron 版本暴露给页面
contextBridge.exposeInMainWorld('versions', {
  electron: process.versions.electron,
});