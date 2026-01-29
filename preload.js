const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('electronAPI', {
  // 书籍管理API
  createBook: (bookData) => ipcRenderer.invoke('create-book', bookData),
  getBooks: () => ipcRenderer.invoke('get-books'),
  getBookById: (id) => ipcRenderer.invoke('get-book-by-id', id),
  updateBook: (id, bookData) => ipcRenderer.invoke('update-book', id, bookData),
  deleteBook: (id) => ipcRenderer.invoke('delete-book', id),
  
  // 项目管理API (保留以向后兼容)
  createProject: (projectData) => ipcRenderer.invoke('create-project', projectData),
  getProjects: () => ipcRenderer.invoke('get-projects'),
  getProjectById: (id) => ipcRenderer.invoke('get-project-by-id', id),
  updateProject: (id, projectData) => ipcRenderer.invoke('update-project', id, projectData),
  deleteProject: (id) => ipcRenderer.invoke('delete-project', id),

  // 分卷管理API
  createVolume: (volumeData) => ipcRenderer.invoke('create-volume', volumeData),
  getVolumesByProjectId: (projectId) => ipcRenderer.invoke('get-volumes-by-project-id', projectId),
  updateVolume: (id, volumeData) => ipcRenderer.invoke('update-volume', id, volumeData),
  deleteVolume: (id) => ipcRenderer.invoke('delete-volume', id),

  // 章节管理API
  createChapter: (chapterData) => ipcRenderer.invoke('create-chapter', chapterData),
  getChaptersByProjectId: (projectId) => ipcRenderer.invoke('get-chapters-by-project-id', projectId),
  getChaptersByVolumeId: (volumeId) => ipcRenderer.invoke('get-chapters-by-volume-id', volumeId),
  updateChapter: (id, chapterData) => ipcRenderer.invoke('update-chapter', id, chapterData),
  deleteChapter: (id) => ipcRenderer.invoke('delete-chapter', id),

  // 人物卡管理API
  createCharacter: (characterData) => ipcRenderer.invoke('create-character', characterData),
  getCharactersByProjectId: (projectId) => ipcRenderer.invoke('get-characters-by-project-id', projectId),
  getCharactersByBookId: (bookId) => ipcRenderer.invoke('get-characters-by-book-id', bookId),
  updateCharacter: (id, characterData) => ipcRenderer.invoke('update-character', id, characterData),
  deleteCharacter: (id) => ipcRenderer.invoke('delete-character', id),

  // 大纲管理API
  createOutline: (projectId, content) => ipcRenderer.invoke('create-outline', projectId, content),
  getOutlineByProjectId: (projectId) => ipcRenderer.invoke('get-outline-by-project-id', projectId),
  getOutlineByBookId: (bookId) => ipcRenderer.invoke('get-outline-by-book-id', bookId),
  updateOutline: (projectId, content) => ipcRenderer.invoke('update-outline', projectId, content),
  createChapterOutline: (projectId, chapterId, content) => ipcRenderer.invoke('create-chapter-outline', projectId, chapterId, content),
  getChapterOutlineByChapterId: (chapterId) => ipcRenderer.invoke('get-chapter-outline-by-chapter-id', chapterId),
  updateChapterOutline: (chapterId, content) => ipcRenderer.invoke('update-chapter-outline', chapterId, content)
})