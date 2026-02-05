// ============================================================================
// 书籍管理核心类型定义
// 定义书籍(Book)及其相关数据结构，用于组织和管理创作项目
// ============================================================================

/**
 * 书籍基础信息接口
 * 用于表示一个完整的书籍项目，包含基本信息和统计信息
 */
export interface Book {
  /** 书籍唯一标识符 */
  id: number
  /** 书籍名称/标题 */
  name: string
  /** 书籍封面图片URL（可选） */
  coverImage?: string
  /** 书籍描述/简介（可选） */
  description?: string
  /** 书籍类型/题材（可选） */
  genre?: string
  /** 目标字数（可选） */
  targetWordCount?: number
  /** 当前写作进度百分比（可选） */
  currentProgress?: number
  /** 创建时间戳（可选） */
  createdAt?: string
  /** 最后更新时间戳（可选） */
  updatedAt?: string
}

/**
 * 书籍树节点接口
 * 用于在项目树中表示书籍及其子节点的层级结构
 */
export interface TreeNode {
  /** 节点唯一标识符 */
  id: string | number
  /** 节点显示标签 */
  label: string
  /** 节点类型 */
  type: 'book' | 'outline' | 'chapter_outlines' | 'characters' | 'chapters' | 'progress'
  /** 子节点数组（可选） */
  children?: TreeNode[]
  /** 节点关联的数据（可选） */
  data?: any
  /** 节点计数信息（可选） */
  count?: number
}

/**
 * 书籍创建表单接口
 * 用于书籍创建对话框的数据绑定
 */
export interface BookForm {
  /** 表单标识符 */
  id: number | string
  /** 书籍名称 */
  label: string
  /** 表单类型 */
  type: string
}

/**
 * 电子书API接口定义
 * 定义与书籍管理相关的Electron API方法签名
 */
export interface BookAPI {
  /** 获取所有书籍列表 */
  getBooks: () => Promise<Book[]>
  /** 根据ID获取书籍详情 */
  getBookById: (bookId: number) => Promise<Book>
  /** 创建新书籍 */
  createBook: (book: Partial<Book>) => Promise<number>
  /** 更新书籍信息 */
  updateBook: (id: number, updates: Partial<Book>) => Promise<boolean>
  /** 删除书籍 */
  deleteBook: (id: number) => Promise<boolean>
}