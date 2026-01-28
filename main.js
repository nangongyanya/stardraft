// main.js
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const DatabaseManager = require('./src/sqlite/database');

let dbManager;

function createWindow() {
  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
    },
  });

  // 初始化数据库
  dbManager = new DatabaseManager();

  // IPC处理程序 - 项目管理
  ipcMain.handle('create-project', (event, projectData) => {
    return dbManager.createProject(projectData);
  });

  ipcMain.handle('get-projects', () => {
    return dbManager.getProjects();
  });

  ipcMain.handle('get-project-by-id', (event, id) => {
    return dbManager.getProjectById(id);
  });

  ipcMain.handle('update-project', (event, id, projectData) => {
    return dbManager.updateProject(id, projectData);
  });

  ipcMain.handle('delete-project', (event, id) => {
    return dbManager.deleteProject(id);
  });

  // IPC处理程序 - 分卷管理
  ipcMain.handle('create-volume', (event, volumeData) => {
    return dbManager.createVolume(volumeData);
  });

  ipcMain.handle('get-volumes-by-project-id', (event, projectId) => {
    return dbManager.getVolumesByProjectId(projectId);
  });

  ipcMain.handle('update-volume', (event, id, volumeData) => {
    return dbManager.updateVolume(id, volumeData);
  });

  ipcMain.handle('delete-volume', (event, id) => {
    return dbManager.deleteVolume(id);
  });

  // IPC处理程序 - 章节管理
  ipcMain.handle('create-chapter', (event, chapterData) => {
    return dbManager.createChapter(chapterData);
  });

  ipcMain.handle('get-chapters-by-project-id', (event, projectId) => {
    return dbManager.getChaptersByProjectId(projectId);
  });

  ipcMain.handle('get-chapters-by-volume-id', (event, volumeId) => {
    return dbManager.getChaptersByVolumeId(volumeId);
  });

  ipcMain.handle('update-chapter', (event, id, chapterData) => {
    return dbManager.updateChapter(id, chapterData);
  });

  ipcMain.handle('delete-chapter', (event, id) => {
    return dbManager.deleteChapter(id);
  });

  // IPC处理程序 - 人物卡管理
  ipcMain.handle('create-character', (event, characterData) => {
    return dbManager.createCharacter(characterData);
  });

  ipcMain.handle('get-characters-by-project-id', (event, projectId) => {
    return dbManager.getCharactersByProjectId(projectId);
  });

  ipcMain.handle('update-character', (event, id, characterData) => {
    return dbManager.updateCharacter(id, characterData);
  });

  ipcMain.handle('delete-character', (event, id) => {
    return dbManager.deleteCharacter(id);
  });

  // IPC处理程序 - 大纲管理
  ipcMain.handle('create-outline', (event, projectId, content) => {
    return dbManager.createOutline(projectId, content);
  });

  ipcMain.handle('get-outline-by-project-id', (event, projectId) => {
    return dbManager.getOutlineByProjectId(projectId);
  });

  ipcMain.handle('update-outline', (event, projectId, content) => {
    return dbManager.updateOutline(projectId, content);
  });

  ipcMain.handle('create-chapter-outline', (event, projectId, chapterId, content) => {
    return dbManager.createChapterOutline(projectId, chapterId, content);
  });

  ipcMain.handle('get-chapter-outline-by-chapter-id', (event, chapterId) => {
    return dbManager.getChapterOutlineByChapterId(chapterId);
  });

  ipcMain.handle('update-chapter-outline', (event, chapterId, content) => {
    return dbManager.updateChapterOutline(chapterId, content);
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