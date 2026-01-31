// main.js
const { app, BrowserWindow, ipcMain, Menu } = require('electron');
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

  // 创建原生菜单栏
  const template = [
    {
      label: '文件',
      submenu: [
        { label: '新建项目', click: () => win.webContents.send('menu-new-project') },
        { label: '打开项目', click: () => win.webContents.send('menu-open-project') },
        { type: 'separator' },
        { label: '保存项目', click: () => win.webContents.send('menu-save-project') },
        { type: 'separator' },
        { label: '退出', role: 'quit' }
      ]
    },
    {
      label: '编辑',
      submenu: [
        { label: '撤销', role: 'undo' },
        { label: '重做', role: 'redo' },
        { type: 'separator' },
        { label: '剪切', role: 'cut' },
        { label: '复制', role: 'copy' },
        { label: '粘贴', role: 'paste' }
      ]
    },
    {
      label: '视图',
      submenu: [
        { label: '重新加载', role: 'reload' },
        { label: '切换全屏', role: 'togglefullscreen' },
        { type: 'separator' },
        { label: '切换开发者工具', role: 'toggleDevTools' }
      ]
    },
    {
      label: 'AI',
      submenu: [
        { label: 'AI 设置', click: () => win.webContents.send('menu-ai-settings') },
        { type: 'separator' },
        { label: '生成内容', click: () => win.webContents.send('menu-generate-content') }
      ]
    },
    {
      label: '帮助',
      submenu: [
        { label: '文档', click: () => win.webContents.send('menu-docs') },
        { label: '反馈', click: () => win.webContents.send('menu-feedback') }
      ]
    }
  ];

  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);

  // 初始化数据库
  dbManager = new DatabaseManager();

  // IPC处理程序 - 书籍管理
  ipcMain.handle('create-book', (event, bookData) => {
    return dbManager.createBook(bookData);
  });

  ipcMain.handle('get-books', () => {
    return dbManager.getBooks();
  });

  ipcMain.handle('get-book-by-id', (event, id) => {
    return dbManager.getBookById(id);
  });

  ipcMain.handle('update-book', (event, id, bookData) => {
    return dbManager.updateBook(id, bookData);
  });

  ipcMain.handle('delete-book', (event, id) => {
    return dbManager.deleteBook(id);
  });

  // IPC处理程序 - 分卷管理
  ipcMain.handle('create-volume', (event, volumeData) => {
    return dbManager.createVolume(volumeData);
  });

  ipcMain.handle('get-volumes-by-book-id', (event, bookId) => {
    return dbManager.getVolumesByBookId(bookId);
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

  ipcMain.handle('get-chapters-by-book-id', (event, bookId) => {
    return dbManager.getChaptersByBookId(bookId);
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

  ipcMain.handle('get-characters-by-book-id', (event, bookId) => {
    return dbManager.getCharactersByBookId(bookId);
  });

  ipcMain.handle('update-character', (event, id, characterData) => {
    return dbManager.updateCharacter(id, characterData);
  });

  ipcMain.handle('delete-character', (event, id) => {
    return dbManager.deleteCharacter(id);
  });

  // IPC处理程序 - 故事大纲管理
  ipcMain.handle('create-outline', (event, bookId, content) => {
    return dbManager.createOutline(bookId, content);
  });

  ipcMain.handle('get-outline-by-book-id', (event, bookId) => {
    return dbManager.getOutlineByBookId(bookId);
  });

  ipcMain.handle('update-outline', (event, bookId, content) => {
    return dbManager.updateOutline(bookId, content);
  });

  // IPC处理程序 - 章节大纲管理（全局章节规划）
  ipcMain.handle('create-chapter-outline', (event, bookId, content) => {
    return dbManager.createChapterOutline(bookId, content);
  });

  ipcMain.handle('get-chapter-outline-by-book-id', (event, bookId) => {
    return dbManager.getChapterOutlineByBookId(bookId);
  });

  ipcMain.handle('update-chapter-outline', (event, bookId, content) => {
    return dbManager.updateChapterOutline(bookId, content);
  });

  ipcMain.handle('get-all-chapter-outlines-by-book-id', (event, bookId) => {
    return dbManager.getAllChapterOutlinesByBookId(bookId);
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