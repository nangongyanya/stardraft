const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('electronAPI', {
  // 书籍管理API
  createBook: (bookData) => ipcRenderer.invoke('create-book', bookData),
  getBooks: () => ipcRenderer.invoke('get-books'),
  getBookById: (id) => ipcRenderer.invoke('get-book-by-id', id),
  updateBook: (id, bookData) => ipcRenderer.invoke('update-book', id, bookData),
  deleteBook: (id) => ipcRenderer.invoke('delete-book', id),

  // 分卷管理API
  createVolume: (volumeData) => ipcRenderer.invoke('create-volume', volumeData),
  getVolumesByBookId: (bookId) => ipcRenderer.invoke('get-volumes-by-book-id', bookId),
  updateVolume: (id, volumeData) => ipcRenderer.invoke('update-volume', id, volumeData),
  deleteVolume: (id) => ipcRenderer.invoke('delete-volume', id),

  // 章节管理API
  createChapter: (chapterData) => ipcRenderer.invoke('create-chapter', chapterData),
  getChaptersByBookId: (bookId) => ipcRenderer.invoke('get-chapters-by-book-id', bookId),
  getChaptersByVolumeId: (volumeId) => ipcRenderer.invoke('get-chapters-by-volume-id', volumeId),
  updateChapter: (id, chapterData) => ipcRenderer.invoke('update-chapter', id, chapterData),
  deleteChapter: (id) => ipcRenderer.invoke('delete-chapter', id),

  // 人物卡管理API
  createCharacter: (characterData) => ipcRenderer.invoke('create-character', characterData),
  getCharactersByBookId: (bookId) => ipcRenderer.invoke('get-characters-by-book-id', bookId),
  getCharactersByBookId: (bookId) => ipcRenderer.invoke('get-characters-by-book-id', bookId),
  updateCharacter: (id, characterData) => ipcRenderer.invoke('update-character', id, characterData),
  deleteCharacter: (id) => ipcRenderer.invoke('delete-character', id),

  // 大纲管理API
  createOutline: (bookId, content) => ipcRenderer.invoke('create-outline', bookId, content),
  getOutlineByBookId: (bookId) => ipcRenderer.invoke('get-outline-by-book-id', bookId),
  getOutlineByBookId: (bookId) => ipcRenderer.invoke('get-outline-by-book-id', bookId),
  updateOutline: (bookId, content) => ipcRenderer.invoke('update-outline', bookId, content),
  createChapterOutline: (bookId, chapterId, content) => ipcRenderer.invoke('create-chapter-outline', bookId, chapterId, content),
  getChapterOutlineByChapterId: (chapterId) => ipcRenderer.invoke('get-chapter-outline-by-chapter-id', chapterId),
  updateChapterOutline: (chapterId, content) => ipcRenderer.invoke('update-chapter-outline', chapterId, content)
})