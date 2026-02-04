// ======================================================================
// Electron 预加载脚本
// 负责在渲染进程中暴露安全的API接口给前端使用
// ======================================================================

const { contextBridge, ipcRenderer } = require('electron');

// ======================================================================
// API 接口暴露
// ======================================================================

contextBridge.exposeInMainWorld('electronAPI', {

  // ====================================================================
  // 书籍管理相关 API
  // ====================================================================
  
  /**
   * 创建新书籍
   * @param {Object} bookData - 书籍数据对象
   */
  createBook: (bookData) => ipcRenderer.invoke('create-book', bookData),
  
  /**
   * 获取所有书籍列表
   * @returns {Promise<Array>} 书籍数组
   */
  getBooks: () => ipcRenderer.invoke('get-books'),
  
  /**
   * 根据ID获取书籍详情
   * @param {number} id - 书籍ID
   * @returns {Promise<Object>} 书籍对象
   */
  getBookById: (id) => ipcRenderer.invoke('get-book-by-id', id),
  
  /**
   * 更新书籍信息
   * @param {number} id - 书籍ID
   * @param {Object} bookData - 更新的书籍数据
   */
  updateBook: (id, bookData) => ipcRenderer.invoke('update-book', id, bookData),
  
  /**
   * 删除书籍
   * @param {number} id - 书籍ID
   */
  deleteBook: (id) => ipcRenderer.invoke('delete-book', id),

  // ====================================================================
  // 分卷管理相关 API
  // ====================================================================
  
  /**
   * 创建新分卷
   * @param {Object} volumeData - 分卷数据对象
   */
  createVolume: (volumeData) => ipcRenderer.invoke('create-volume', volumeData),
  
  /**
   * 根据书籍ID获取分卷列表
   * @param {number} bookId - 书籍ID
   * @returns {Promise<Array>} 分卷数组
   */
  getVolumesByBookId: (bookId) => ipcRenderer.invoke('get-volumes-by-book-id', bookId),
  
  /**
   * 更新分卷信息
   * @param {number} id - 分卷ID
   * @param {Object} volumeData - 更新的分卷数据
   */
  updateVolume: (id, volumeData) => ipcRenderer.invoke('update-volume', id, volumeData),
  
  /**
   * 删除分卷
   * @param {number} id - 分卷ID
   */
  deleteVolume: (id) => ipcRenderer.invoke('delete-volume', id),

  // ====================================================================
  // 章节管理相关 API
  // ====================================================================
  
  /**
   * 创建新章节
   * @param {Object} chapterData - 章节数据对象
   */
  createChapter: (chapterData) => ipcRenderer.invoke('create-chapter', chapterData),
  
  /**
   * 根据书籍ID获取章节列表
   * @param {number} bookId - 书籍ID
   * @returns {Promise<Array>} 章节数组
   */
  getChaptersByBookId: (bookId) => ipcRenderer.invoke('get-chapters-by-book-id', bookId),
  
  /**
   * 根据分卷ID获取章节列表
   * @param {number} volumeId - 分卷ID
   * @returns {Promise<Array>} 章节数组
   */
  getChaptersByVolumeId: (volumeId) => ipcRenderer.invoke('get-chapters-by-volume-id', volumeId),
  
  /**
   * 更新章节信息
   * @param {number} id - 章节ID
   * @param {Object} chapterData - 更新的章节数据
   */
  updateChapter: (id, chapterData) => ipcRenderer.invoke('update-chapter', id, chapterData),
  
  /**
   * 删除章节
   * @param {number} id - 章节ID
   */
  deleteChapter: (id) => ipcRenderer.invoke('delete-chapter', id),

  // ====================================================================
  // 人物卡管理相关 API
  // ====================================================================
  
  /**
   * 创建新人物卡
   * @param {Object} characterData - 人物数据对象
   */
  createCharacter: (characterData) => ipcRenderer.invoke('create-character', characterData),
  
  /**
   * 根据书籍ID获取人物列表
   * @param {number} bookId - 书籍ID
   * @returns {Promise<Array>} 人物数组
   */
  getCharactersByBookId: (bookId) => ipcRenderer.invoke('get-characters-by-book-id', bookId),
  
  /**
   * 更新人物信息
   * @param {number} id - 人物ID
   * @param {Object} characterData - 更新的人物数据
   */
  updateCharacter: (id, characterData) => ipcRenderer.invoke('update-character', id, characterData),
  
  /**
   * 删除人物
   * @param {number} id - 人物ID
   */
  deleteCharacter: (id) => ipcRenderer.invoke('delete-character', id),

  // ====================================================================
  // 故事大纲管理相关 API
  // ====================================================================
  
  /**
   * 创建故事大纲
   * @param {number} bookId - 书籍ID
   * @param {string} content - 大纲内容
   */
  createOutline: (bookId, content) => ipcRenderer.invoke('create-outline', bookId, content),
  
  /**
   * 根据书籍ID获取故事大纲
   * @param {number} bookId - 书籍ID
   * @returns {Promise<Object>} 大纲对象
   */
  getOutlineByBookId: (bookId) => ipcRenderer.invoke('get-outline-by-book-id', bookId),
  
  /**
   * 更新故事大纲
   * @param {number} bookId - 书籍ID
   * @param {string} content - 更新的大纲内容
   */
  updateOutline: (bookId, content) => ipcRenderer.invoke('update-outline', bookId, content),

  // ====================================================================
  // 章节大纲管理相关 API
  // ====================================================================
  
  /**
   * 创建章节大纲
   * @param {number} bookId - 书籍ID
   * @param {string} content - 大纲内容
   */
  createChapterOutline: (bookId, content) => ipcRenderer.invoke('create-chapter-outline', bookId, content),
  
  /**
   * 根据书籍ID获取章节大纲
   * @param {number} bookId - 书籍ID
   * @returns {Promise<Object>} 章节大纲对象
   */
  getChapterOutlineByBookId: (bookId) => ipcRenderer.invoke('get-chapter-outline-by-book-id', bookId),
  
  /**
   * 更新章节大纲
   * @param {number} bookId - 书籍ID
   * @param {string} content - 更新的大纲内容
   */
  updateChapterOutline: (bookId, content) => ipcRenderer.invoke('update-chapter-outline', bookId, content),
  
  /**
   * 获取所有章节大纲
   * @param {number} bookId - 书籍ID
   * @returns {Promise<Array>} 章节大纲数组
   */
  getAllChapterOutlinesByBookId: (bookId) => ipcRenderer.invoke('get-all-chapter-outlines-by-book-id', bookId),

  // ====================================================================
  // 文件导出相关 API
  // ====================================================================
  
  /**
   * 导出书籍为文件
   * @param {number} bookId - 书籍ID
   * @param {string} exportPath - 导出路径
   * @returns {Promise<Object>} 导出结果
   */
  exportBook: (bookId, exportPath) => ipcRenderer.invoke('export-book', bookId, exportPath),

  // ====================================================================
  // 系统路径相关 API
  // ====================================================================
  
  /**
   * 获取系统路径
   * @param {string} name - 路径名称
   * @returns {Promise<string>} 路径字符串
   */
  getPath: (name) => ipcRenderer.invoke('get-path', name),
  
  /**
   * 显示保存对话框
   * @param {Object} options - 对话框选项
   * @returns {Promise<Object>} 对话框结果
   */
  showSaveDialog: (options) => ipcRenderer.invoke('show-save-dialog', options),
  
  /**
   * 获取用户文档目录路径
   * @returns {Promise<string>} 文档目录路径
   */
  getUserDocumentsPath: () => ipcRenderer.invoke('get-user-documents-path')
});