// ============================================================================
// 书籍管理相关类型定义
// 用于定义书籍(Book)的数据结构
// ============================================================================

/**
 * 书籍接口定义
 * 用于组织和管理书籍的容器结构
 */
export interface Book {
  id: number
  name: string
  coverImage?: string
  description?: string
  genre?: string
  targetWordCount?: number
  currentProgress?: number
  createdAt?: string
  updatedAt?: string
}