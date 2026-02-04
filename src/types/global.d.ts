// ======================================================================
// Electron API 类型定义
// 定义主进程暴露给渲染进程的所有API接口
// ======================================================================

// ---------------------------------------------------------------------
// 核心数据类型定义
// ---------------------------------------------------------------------

/**
 * 书籍信息接口
 */
interface BookInfo {
  id: number
  name: string
  description?: string
  genre?: string
  target_word_count?: number
  current_progress?: number
  created_at?: string
  updated_at?: string
}

/**
 * 人物卡信息接口
 */
interface CharacterInfo {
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
}

/**
 * 大纲信息接口
 */
interface OutlineInfo {
  id: number
  book_id: number
  content: string
  created_at?: string
  updated_at?: string
}

/**
 * 导出结果接口
 */
interface ExportResult {
  success: boolean
  path?: string
  error?: string
}

// ---------------------------------------------------------------------
// Electron API 接口定义
// ---------------------------------------------------------------------

export interface ElectronAPI {
  
  // ====================================================================
  // 书籍管理相关 API
  // ====================================================================
  
  /**
   * 获取所有书籍列表
   * @returns Promise<BookInfo[]> 书籍数组
   */
  getBooks: () => Promise<BookInfo[]>
  
  /**
   * 根据ID获取书籍详情
   * @param bookId 书籍ID
   * @returns Promise<BookInfo> 书籍对象
   */
  getBookById: (bookId: number) => Promise<BookInfo>
  
  /**
   * 创建新书籍
   * @param book 书籍数据对象
   * @returns Promise<number> 新创建的书籍ID
   */
  createBook: (book: {
    name: string
    description?: string
    genre?: string
    target_word_count?: number
    current_progress?: number
  }) => Promise<number>
  
  /**
   * 更新书籍信息
   * @param id 书籍ID
   * @param updates 更新的数据
   * @returns Promise<boolean> 更新是否成功
   */
  updateBook: (
    id: number, 
    updates: Partial<{
      name: string
      description?: string
      genre?: string
      target_word_count?: number
      current_progress?: number
    }>
  ) => Promise<boolean>
  
  /**
   * 删除书籍
   * @param id 书籍ID
   * @returns Promise<boolean> 删除是否成功
   */
  deleteBook: (id: number) => Promise<boolean>

  // ====================================================================
  // 分卷管理相关 API
  // ====================================================================
  
  /**
   * 根据书籍ID获取分卷列表
   * @param bookId 书籍ID
   * @returns Promise<any[]> 分卷数组
   */
  getVolumesByBookId: (bookId: number) => Promise<any[]>
  
  /**
   * 创建新分卷
   * @param volume 分卷数据对象
   * @returns Promise<number> 新创建的分卷ID
   */
  createVolume: (volume: any) => Promise<number>
  
  /**
   * 更新分卷信息
   * @param id 分卷ID
   * @param volume 更新的分卷数据
   * @returns Promise<boolean> 更新是否成功
   */
  updateVolume: (id: number, volume: any) => Promise<boolean>
  
  /**
   * 删除分卷
   * @param id 分卷ID
   * @returns Promise<boolean> 删除是否成功
   */
  deleteVolume: (id: number) => Promise<boolean>

  // ====================================================================
  // 章节管理相关 API
  // ====================================================================
  
  /**
   * 根据书籍ID获取章节列表
   * @param bookId 书籍ID
   * @returns Promise<any[]> 章节数组
   */
  getChaptersByBookId: (bookId: number) => Promise<any[]>
  
  /**
   * 根据分卷ID获取章节列表
   * @param volumeId 分卷ID
   * @returns Promise<any[]> 章节数组
   */
  getChaptersByVolumeId: (volumeId: number) => Promise<any[]>
  
  /**
   * 创建新章节
   * @param chapter 章节数据对象
   * @returns Promise<number> 新创建的章节ID
   */
  createChapter: (chapter: any) => Promise<number>
  
  /**
   * 更新章节信息
   * @param id 章节ID
   * @param chapter 更新的章节数据
   * @returns Promise<boolean> 更新是否成功
   */
  updateChapter: (id: number, chapter: any) => Promise<boolean>
  
  /**
   * 删除章节
   * @param id 章节ID
   * @returns Promise<boolean> 删除是否成功
   */
  deleteChapter: (id: number) => Promise<boolean>

  // ====================================================================
  // 人物卡管理相关 API
  // ====================================================================
  
  /**
   * 根据书籍ID获取人物列表
   * @param bookId 书籍ID
   * @returns Promise<CharacterInfo[]> 人物数组
   */
  getCharactersByBookId: (bookId: number) => Promise<CharacterInfo[]>
  
  /**
   * 创建新人物卡
   * @param character 人物数据对象
   * @returns Promise<number> 新创建的人物ID
   */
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
  
  /**
   * 更新人物信息
   * @param id 人物ID
   * @param character 更新的人物数据
   * @returns Promise<boolean> 更新是否成功
   */
  updateCharacter: (
    id: number, 
    character: Partial<{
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
    }>
  ) => Promise<boolean>
  
  /**
   * 删除人物
   * @param id 人物ID
   * @returns Promise<number> 删除的人物ID
   */
  deleteCharacter: (id: number) => Promise<number>

  // ====================================================================
  // 故事大纲管理相关 API
  // ====================================================================
  
  /**
   * 根据书籍ID获取故事大纲
   * @param bookId 书籍ID
   * @returns Promise<OutlineInfo | undefined> 大纲对象或undefined
   */
  getOutlineByBookId: (bookId: number) => Promise<OutlineInfo | undefined>
  
  /**
   * 更新故事大纲
   * @param bookId 书籍ID
   * @param content 大纲内容
   * @returns Promise<boolean> 更新是否成功
   */
  updateOutline: (bookId: number, content: string) => Promise<boolean>
  
  /**
   * 创建故事大纲
   * @param bookId 书籍ID
   * @param content 大纲内容
   * @returns Promise<number> 新创建的大纲ID
   */
  createOutline: (bookId: number, content: string) => Promise<number>

  // ====================================================================
  // 章节大纲管理相关 API
  // ====================================================================
  
  /**
   * 创建章节大纲
   * @param bookId 书籍ID
   * @param content 大纲内容
   * @returns Promise<number> 新创建的大纲ID
   */
  createChapterOutline: (bookId: number, content: string) => Promise<number>
  
  /**
   * 根据书籍ID获取章节大纲
   * @param bookId 书籍ID
   * @returns Promise<OutlineInfo | undefined> 章节大纲对象或undefined
   */
  getChapterOutlineByBookId: (bookId: number) => Promise<OutlineInfo | undefined>
  
  /**
   * 更新章节大纲
   * @param bookId 书籍ID
   * @param content 大纲内容
   * @returns Promise<boolean> 更新是否成功
   */
  updateChapterOutline: (bookId: number, content: string) => Promise<boolean>
  
  /**
   * 获取所有章节大纲
   * @param bookId 书籍ID
   * @returns Promise<any[]> 章节大纲数组
   */
  getAllChapterOutlinesByBookId: (bookId: number) => Promise<any[]>

  // ====================================================================
  // 文件导出相关 API
  // ====================================================================
  
  /**
   * 导出书籍为文件
   * @param bookId 书籍ID
   * @param exportPath 导出路径
   * @returns Promise<ExportResult> 导出结果
   */
  exportBook: (bookId: number, exportPath: string) => Promise<ExportResult>

  // ====================================================================
  // 系统路径相关 API
  // ====================================================================
  
  /**
   * 获取系统路径
   * @param name 路径名称
   * @returns Promise<string> 路径字符串
   */
  getPath: (name: string) => Promise<string>
  
  /**
   * 显示保存对话框
   * @param options 对话框选项
   * @returns Promise<any> 对话框结果
   */
  showSaveDialog: (options: any) => Promise<any>
  
  /**
   * 获取用户文档目录路径
   * @returns Promise<string> 文档目录路径
   */
  getUserDocumentsPath: () => Promise<string>
}

// ---------------------------------------------------------------------
// 全局类型扩展
// ---------------------------------------------------------------------

declare global {
  /**
   * 扩展Window接口，添加Electron API访问
   */
  interface Window {
    electronAPI: ElectronAPI
  }
}