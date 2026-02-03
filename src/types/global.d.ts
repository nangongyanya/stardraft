export interface ElectronAPI {
  // 书籍管理API
  getBooks: () => Promise<Array<{
    id: number
    name: string
    description?: string
    genre?: string
    target_word_count?: number
    current_progress?: number
    created_at?: string
    updated_at?: string
  }>>
  getBookById: (bookId: number) => Promise<{
    id: number
    name: string
    description?: string
    genre?: string
    target_word_count?: number
    current_progress?: number
    created_at?: string
    updated_at?: string
  }>
  createBook: (book: {
    name: string
    description?: string
    genre?: string
    target_word_count?: number
    current_progress?: number
  }) => Promise<number>
  updateBook: (id: number, updates: Partial<{
    name: string
    description?: string
    genre?: string
    target_word_count?: number
    current_progress?: number
  }>) => Promise<boolean>
  deleteBook: (id: number) => Promise<boolean>
  
  // 分卷管理API
  getVolumesByBookId: (bookId: number) => Promise<any[]>
  createVolume: (volume: any) => Promise<number>
  updateVolume: (id: number, volume: any) => Promise<boolean>
  deleteVolume: (id: number) => Promise<boolean>
  
  // 章节管理API
  getChaptersByBookId: (bookId: number) => Promise<any[]>
  getChaptersByVolumeId: (volumeId: number) => Promise<any[]>
  createChapter: (chapter: any) => Promise<number>
  updateChapter: (id: number, chapter: any) => Promise<boolean>
  deleteChapter: (id: number) => Promise<boolean>
  
  // 人物卡管理API
  getCharactersByBookId: (bookId: number) => Promise<Array<{
    id: number
    book_id: number
    name: string
    gender: string
    age: number | null
    appearance: string
    personality: string
    background: string
    relationships: string
    prompt_template: string
    created_at?: string
    updated_at?: string
  }>>
  createCharacter: (character: {
    book_id: number
    name: string
    gender: string
    age: number | null
    appearance: string
    personality: string
    background: string
    current_situation: string
    relationships: string
    prompt_template: string
  }) => Promise<number>
  updateCharacter: (id: number, character: Partial<{
    book_id: number
    name: string
    gender: string
    age: number | null
    appearance: string
    personality: string
    background: string
    current_situation: string
    relationships: string
    prompt_template: string
  }>) => Promise<boolean>
  deleteCharacter: (id: number) => Promise<number>
  
  // 故事大纲管理API
  getOutlineByBookId: (bookId: number) => Promise<{ 
    id: number
    book_id: number
    content: string
    created_at?: string
    updated_at?: string
  } | undefined>
  updateOutline: (bookId: number, content: string) => Promise<boolean>
  createOutline: (bookId: number, content: string) => Promise<number>
  
  // 章节大纲API
  createChapterOutline: (bookId: number, content: string) => Promise<number>
  getChapterOutlineByBookId: (bookId: number) => Promise<{ 
    id: number
    book_id: number
    content: string
    created_at?: string
    updated_at?: string
  } | undefined>
  updateChapterOutline: (bookId: number, content: string) => Promise<boolean>
  getAllChapterOutlinesByBookId: (bookId: number) => Promise<any[]>
  
  // 导出API
  exportBook: (bookId: number, exportPath: string) => Promise<{
    success: boolean
    path?: string
    error?: string
  }>
  
  // 路径获取API
  getPath: (name: string) => Promise<string>
  
  // 对话框API
  showSaveDialog: (options: any) => Promise<any>
  
  // 获取用户文档目录
  getUserDocumentsPath: () => Promise<string>
}
declare global {
  interface Window {
    electronAPI: ElectronAPI
  }
}
