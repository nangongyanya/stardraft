// ======================================================================
// Electron API 类型定义
// 定义主进程暴露给渲染进程的所有API接口
// ======================================================================

// ---------------------------------------------------------------------
// 核心数据类型定义
// ---------------------------------------------------------------------

import { Book } from './types/book'
import { Outline, ChapterOutlines } from './types/outline'
import { Character } from './types/character'
import { Volume, Chapter } from './types/chapter'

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
   * @returns Promise<Book[]> 书籍数组
   */
  getBooks: () => Promise<Book[]>
  
  /**
   * 根据ID获取书籍详情
   * @param bookId 书籍ID
   * @returns Promise<Book> 书籍对象
   */
  getBookById: (bookId: number) => Promise<Book>
  
  /**
   * 创建新书籍
   * @param book 书籍数据对象
   * @returns Promise<number> 新创建的书籍ID
   */
  createBook: (book: Partial<Book>) => Promise<number>
  
  /**
   * 更新书籍信息
   * @param id 书籍ID
   * @param updates 更新的数据
   * @returns Promise<boolean> 更新是否成功
   */
  updateBook: (
    id: number, 
    updates: Partial<Book>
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
   * @returns Promise<Character[]> 人物数组
   */
  getCharactersByBookId: (bookId: number) => Promise<Character[]>
  
  /**
   * 创建新人物卡
   * @param character 人物数据对象
   * @returns Promise<number> 新创建的人物ID
   */
  createCharacter: (character: Partial<Character>) => Promise<number>
  
  /**
   * 更新人物信息
   * @param id 人物ID
   * @param character 更新的人物数据
   * @returns Promise<boolean> 更新是否成功
   */
  updateCharacter: (
    id: number, 
    character: Partial<Character>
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
   * @returns Promise<Outline | undefined> 大纲对象或undefined
   */
  getOutlineByBookId: (bookId: number) => Promise<Outline | undefined>
  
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
   * @returns Promise<Outline | undefined> 章节大纲对象或undefined
   */
  getChapterOutlineByBookId: (bookId: number) => Promise<Outline | undefined>
  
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
  // 模板管理相关 API
  // ====================================================================
  
  /**
   * 创建新模板
   * @param templateData 模板数据对象
   * @returns Promise<number> 新创建的模板ID
   */
  createTemplate: (templateData: any) => Promise<number>
  
  /**
   * 获取所有模板列表
   * @returns Promise<any[]> 模板数组
   */
  getTemplates: () => Promise<any[]>
  
  /**
   * 根据类型获取模板列表
   * @param type 模板类型
   * @returns Promise<any[]> 模板数组
   */
  getTemplatesByType: (type: string) => Promise<any[]>
  
  /**
   * 根据分类获取模板列表
   * @param category 模板分类
   * @returns Promise<any[]> 模板数组
   */
  getTemplatesByCategory: (category: string) => Promise<any[]>
  
  /**
   * 根据ID获取模板详情
   * @param id 模板ID
   * @returns Promise<any> 模板对象
   */
  getTemplateById: (id: number) => Promise<any>
  
  /**
   * 更新模板信息
   * @param id 模板ID
   * @param templateData 更新的模板数据
   * @returns Promise<boolean> 更新是否成功
   */
  updateTemplate: (id: number, templateData: any) => Promise<boolean>
  
  /**
   * 删除模板
   * @param id 模板ID
   * @returns Promise<boolean> 删除是否成功
   */
  deleteTemplate: (id: number) => Promise<boolean>
  
  /**
   * 应用模板
   * @param id 模板ID
   * @returns Promise<boolean> 应用是否成功
   */
  applyTemplate: (id: number) => Promise<boolean>
  
  /**
   * 取消应用模板
   * @param id 模板ID
   * @returns Promise<boolean> 取消应用是否成功
   */
  unapplyTemplate: (id: number) => Promise<boolean>
  
  /**
   * 搜索模板
   * @param keyword 搜索关键词
   * @returns Promise<any[]> 匹配的模板数组
   */
  searchTemplates: (keyword: string) => Promise<any[]>
  
  /**
   * 获取官方模板
   * @returns Promise<any[]> 官方模板数组
   */
  getOfficialTemplates: () => Promise<any[]>
  
  /**
   * 批量创建模板
   * @param templates 模板数组
   * @returns Promise<number[]> 插入成功的ID数组
   */
  batchCreateTemplates: (templates: any[]) => Promise<number[]>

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
   * 直接引用已定义的ElectronAPI接口避免重复定义
   */
  interface Window {
    electronAPI: ElectronAPI
  }
}