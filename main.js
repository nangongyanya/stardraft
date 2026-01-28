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
    win.loadURL('http://localhost:5174');  // 更新为新端口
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