// ======================================================================
// Electron 主进程入口文件
// 负责创建应用窗口、管理菜单栏和处理IPC通信
// ======================================================================

const { app, BrowserWindow, ipcMain, Menu } = require('electron');
const path = require('path');
const { bookService } = require('./src/services/bookService.js');
const { templateService } = require('./src/services/templateService.js');

// ======================================================================
// 全局变量声明
// ======================================================================

// 数据库管理器实例
let bookManager;
let templateManager;

// ======================================================================
// 工具函数
// ======================================================================

/**
 * 文件名安全处理函数
 * 移除文件名中的非法字符，确保文件系统兼容性
 * @param {string} fileName - 原始文件名
 * @returns {string} 处理后的安全文件名
 */
function sanitizeFileName(fileName) {
  return fileName.replace(/[<>:"/\\|?*\x00-\x1F]/g, '_').trim();
}

// ======================================================================
// 应用生命周期管理
// ======================================================================

/**
 * 当 Electron 完成初始化时创建主窗口
 */
app.whenReady().then(() => {
  createWindow();

  // macOS 特性：即使所有窗口关闭，应用也不退出
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

/**
 * 所有窗口关闭时的处理逻辑
 * Windows/Linux系统退出应用，macOS保持应用运行
 */
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

// ======================================================================
// 窗口创建与配置函数
// ======================================================================

/**
 * 创建主应用窗口并配置相关功能
 */
function createWindow() {
  // ====================================================================
  // 浏览器窗口创建
  // ====================================================================
  
  const win = new BrowserWindow({
    width: 1400,
    height: 800,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true
    },
  });

  // ====================================================================
  // 应用菜单栏配置
  // ====================================================================
  
  const template = [
    {
      label: '文件',
      submenu: [
        { label: '全选', role: 'selectAll' },
        { label: '复制', role: 'copy' },
        { label: '黏贴', role: 'paste' },
        { label: '剪切', role: 'cut' },
        { label: '撤销', role: 'undo' },
        { label: '退出', role: 'quit' }
      ]
    },
    {
      label: '视图',
      submenu: [
        { label: '重新加载', role: 'reload' },
        { label: '强制重新加载', role: 'forceReload' },
        { type: 'separator' },
        { label: '切换开发者工具', role: 'toggleDevTools' }
      ]
    },
    {
      label: '帮助',
      submenu: [
        { label: '文档', click: () => win.webContents.send('menu-docs') },
        // { label: '反馈', click: () => win.webContents.send('menu-feedback') },
        { type: 'separator' },
        { label: '关于', click: () => win.webContents.send('menu-about') }
      ]
    }
  ];

  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);

  // ====================================================================
  // 数据库服务初始化
  // ====================================================================
  
  bookManager = bookService;
  templateManager = templateService;

  // ====================================================================
  // IPC 处理程序注册
  // ====================================================================
  
  registerBookIPC();
  registerTemplateIPC();
  registerSystemIPC();

  // ====================================================================
  // 窗口内容加载配置
  // ====================================================================
  
  // 开发模式：加载 Vite 服务；生产模式：加载 dist/index.html
  if (app.isPackaged) {
    win.loadFile(path.join(__dirname, 'dist/index.html'));
  } else {
    win.loadURL('http://localhost:5173');  
  }

  // 开发时自动打开 DevTools
  if (!app.isPackaged) {
    win.webContents.openDevTools();
  }
}

// ======================================================================
// IPC 处理程序注册函数
// ======================================================================

/**
 * 注册书籍管理相关的 IPC 处理程序
 */
function registerBookIPC() {
  // --------------------------------------------------------------------
  // 书籍基础操作
  // --------------------------------------------------------------------
  
  ipcMain.handle('create-book', (event, bookData) => {
    return bookManager.createBook(bookData);
  });

  ipcMain.handle('get-books', () => {
    return bookManager.getBooks();
  });

  ipcMain.handle('get-book-by-id', (event, id) => {
    return bookManager.getBookById(id);
  });

  ipcMain.handle('update-book', (event, id, bookData) => {
    return bookManager.updateBook(id, bookData);
  });

  ipcMain.handle('delete-book', (event, id) => {
    return bookManager.deleteBook(id);
  });

  // --------------------------------------------------------------------
  // 分卷管理操作
  // --------------------------------------------------------------------
  
  ipcMain.handle('create-volume', (event, volumeData) => {
    return bookManager.createVolume(volumeData);
  });

  ipcMain.handle('get-volumes-by-book-id', (event, bookId) => {
    return bookManager.getVolumesByBookId(bookId);
  });

  ipcMain.handle('update-volume', (event, id, volumeData) => {
    return bookManager.updateVolume(id, volumeData);
  });

  ipcMain.handle('delete-volume', (event, id) => {
    return bookManager.deleteVolume(id);
  });

  // --------------------------------------------------------------------
  // 章节管理操作
  // --------------------------------------------------------------------
  
  ipcMain.handle('create-chapter', (event, chapterData) => {
    return bookManager.createChapter(chapterData);
  });

  ipcMain.handle('get-chapters-by-book-id', (event, bookId) => {
    return bookManager.getChaptersByBookId(bookId);
  });

  ipcMain.handle('get-chapters-by-volume-id', (event, volumeId) => {
    return bookManager.getChaptersByVolumeId(volumeId);
  });

  ipcMain.handle('update-chapter', (event, id, chapterData) => {
    return bookManager.updateChapter(id, chapterData);
  });

  ipcMain.handle('delete-chapter', (event, id) => {
    return bookManager.deleteChapter(id);
  });

  // --------------------------------------------------------------------
  // 人物卡管理操作
  // --------------------------------------------------------------------
  
  ipcMain.handle('create-character', (event, characterData) => {
    return bookManager.createCharacter(characterData);
  });

  ipcMain.handle('get-characters-by-book-id', (event, bookId) => {
    return bookManager.getCharactersByBookId(bookId);
  });

  ipcMain.handle('update-character', (event, id, characterData) => {
    return bookManager.updateCharacter(id, characterData);
  });

  ipcMain.handle('delete-character', (event, id) => {
    return bookManager.deleteCharacter(id);
  });

  // --------------------------------------------------------------------
  // 故事大纲管理操作
  // --------------------------------------------------------------------
  
  ipcMain.handle('create-outline', (event, bookId, content) => {
    return bookManager.createOutline(bookId, content);
  });

  ipcMain.handle('get-outline-by-book-id', (event, bookId) => {
    return bookManager.getOutlineByBookId(bookId);
  });

  ipcMain.handle('update-outline', (event, bookId, content) => {
    return bookManager.updateOutline(bookId, content);
  });

  // --------------------------------------------------------------------
  // 章节大纲管理操作
  // --------------------------------------------------------------------
  
  ipcMain.handle('create-chapter-outline', (event, bookId, content) => {
    return bookManager.createChapterOutline(bookId, content);
  });

  ipcMain.handle('get-chapter-outline-by-book-id', (event, bookId) => {
    return bookManager.getChapterOutlineByBookId(bookId);
  });

  ipcMain.handle('update-chapter-outline', (event, bookId, content) => {
    return bookManager.updateChapterOutline(bookId, content);
  });

  ipcMain.handle('get-all-chapter-outlines-by-book-id', (event, bookId) => {
    return bookManager.getAllChapterOutlinesByBookId(bookId);
  });

  // --------------------------------------------------------------------
  // 章节内容获取
  // --------------------------------------------------------------------
  
  ipcMain.handle('get-chapter-content', async (event, chapterId) => {
    try {
      const chapter = bookManager.getChapter(chapterId);
      return chapter ? chapter.content : '';
    } catch (error) {
      console.error('获取章节内容失败:', error);
      return '';
    }
  });

  // --------------------------------------------------------------------
  // 书籍导出功能
  // --------------------------------------------------------------------
  
  ipcMain.handle('export-book', async (event, bookId, exportPath) => {
    try {
      const fs = require('fs');
      const path = require('path');
      
      // 使用已存在的bookManager实例
      const db = bookManager;
      
      // 获取书籍信息
      const book = db.getBookById(bookId);
      if (!book) {
        throw new Error('书籍不存在');
      }
      
      // 创建书籍根目录
      const bookDir = path.join(exportPath, sanitizeFileName(book.name));
      if (!fs.existsSync(bookDir)) {
        fs.mkdirSync(bookDir, { recursive: true });
      }
      
      // 1. 导出故事大纲 (01_故事大纲.txt)
      const outline = db.getOutlineByBookId(bookId);
      if (outline && outline.content) {
        const outlinePath = path.join(bookDir, '01_故事大纲.txt');
        fs.writeFileSync(outlinePath, outline.content, 'utf8');
      }
      
      // 2. 导出章节大纲 (02_章节大纲.txt)
      const chapterOutline = db.getChapterOutlineByBookId(bookId);
      if (chapterOutline && chapterOutline.content) {
        const chapterOutlinePath = path.join(bookDir, '02_章节大纲.txt');
        fs.writeFileSync(chapterOutlinePath, chapterOutline.content, 'utf8');
      }
      
      // 3. 导出人物角色 (03_人物角色/)
      const characters = db.getCharactersByBookId(bookId);
      if (characters && characters.length > 0) {
        const charactersDir = path.join(bookDir, '03_人物角色');
        if (!fs.existsSync(charactersDir)) {
          fs.mkdirSync(charactersDir, { recursive: true });
        }
        
        characters.forEach((character, index) => {
          const fileName = `${index + 1}_${sanitizeFileName(character.name)}.txt`;
          const filePath = path.join(charactersDir, fileName);
          
          const characterContent = `
角色名称：${character.name}
性别：${character.gender}
年龄：${character.age || '未知'}
外貌特征：${character.appearance}
性格特点：${character.personality}
背景故事：${character.background}
人物关系：${character.relationships}
当前处境：${character.current_situation}`.trim();
          
          fs.writeFileSync(filePath, characterContent, 'utf8');
        });
      }
      
      // 4. 导出章节目录 (04_章节目录/)
      const volumes = db.getVolumesByBookId(bookId);
      const chapters = db.getChaptersByBookIdAsc(bookId);
      
      if (chapters && chapters.length > 0) {
        const chaptersDir = path.join(bookDir, '04_章节目录');
        if (!fs.existsSync(chaptersDir)) {
          fs.mkdirSync(chaptersDir, { recursive: true });
        }
        
        // 收集全本内容
        let fullContent = '';
        
        // 按分卷组织章节
        if (volumes && volumes.length > 0) {
          // 有分卷的情况
          volumes.forEach(volume => {
            const volumeDir = path.join(chaptersDir, sanitizeFileName(volume.title));
            if (!fs.existsSync(volumeDir)) {
              fs.mkdirSync(volumeDir, { recursive: true });
            }
            
            // 获取该分卷下的章节
            const volumeChapters = chapters.filter(ch => ch.volume_id === volume.id);
            volumeChapters.forEach((chapter, index) => {
              const chapterFileName = `${index + 1}_${sanitizeFileName(chapter.title)}.txt`;
              const chapterFilePath = path.join(volumeDir, chapterFileName);
              
              const chapterContent = `${chapter.content || ''}`.trim();
              
              fs.writeFileSync(chapterFilePath, chapterContent, 'utf8');
              
              // 添加到全本内容
              fullContent += `\n\n${chapter.title}\n\n${chapter.content || ''}\n\n`;
            });
          });
        } else {
          // 没有分卷的情况，直接在章节目录下创建章节文件
          chapters.forEach((chapter, index) => {
            const chapterFileName = `${index + 1}_${sanitizeFileName(chapter.title)}.txt`;
            const chapterFilePath = path.join(chaptersDir, chapterFileName);
            
            const chapterContent = `${chapter.content || ''}`.trim();
            
            fs.writeFileSync(chapterFilePath, chapterContent, 'utf8');
            
            // 添加到全本内容
            fullContent += `\n\n${chapter.title}\n\n${chapter.content || ''}\n\n`;
          });
        }
        
        // 创建全本内容文件
        const fullBookPath = path.join(chaptersDir, `${sanitizeFileName(book.name)}.txt`);
        fs.writeFileSync(fullBookPath, fullContent.trim(), 'utf8');
      }
      
      return { success: true, path: bookDir };
    } catch (error) {
      console.error('导出书籍失败:', error);
      return { success: false, error: error.message };
    }
  });
}

/**
 * 注册模板管理相关的 IPC 处理程序
 */
function registerTemplateIPC() {
  // ====================================================================
  // IPC 处理程序 - 模板管理
  // ====================================================================
  
  ipcMain.handle('create-template', (event, templateData) => {
    return templateManager.createTemplate(templateData);
  });

  ipcMain.handle('get-templates', () => {
    return templateManager.getTemplates();
  });

  ipcMain.handle('get-templates-by-type', (event, type) => {
    return templateManager.getTemplatesByType(type);
  });

  ipcMain.handle('get-templates-by-category', (event, category) => {
    return templateManager.getTemplatesByCategory(category);
  });

  ipcMain.handle('get-template-by-id', (event, id) => {
    return templateManager.getTemplateById(id);
  });

  ipcMain.handle('update-template', (event, id, templateData) => {
    return templateManager.updateTemplate(id, templateData);
  });

  ipcMain.handle('delete-template', (event, id) => {
    return templateManager.deleteTemplate(id);
  });

  ipcMain.handle('apply-template', (event, id) => {
    return templateManager.applyTemplate(id);
  });

  ipcMain.handle('unapply-template', (event, id) => {
    return templateManager.unapplyTemplate(id);
  });

  ipcMain.handle('search-templates', (event, keyword) => {
    return templateManager.searchTemplates(keyword);
  });

  ipcMain.handle('get-official-templates', () => {
    return templateManager.getOfficialTemplates();
  });

  ipcMain.handle('batch-create-templates', (event, templates) => {
    return templateManager.batchCreateTemplates(templates);
  });
}

/**
 * 注册系统相关 IPC 处理程序
 */
function registerSystemIPC() {
  ipcMain.handle('get-path', (event, name) => {
    const { app } = require('electron');
    return app.getPath(name);
  });

  ipcMain.handle('show-save-dialog', async (event, options) => {
    const { dialog } = require('electron');
    return await dialog.showOpenDialog(options);
  });

  ipcMain.handle('get-user-documents-path', async () => {
    const { app } = require('electron');
    return app.getPath('documents');
  });
}