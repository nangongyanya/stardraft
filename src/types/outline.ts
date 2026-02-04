// ============================================================================
// 大纲管理相关类型定义
// 用于定义故事大纲(Outline)和章节大纲(ChapterOutline)的数据结构
// ============================================================================

/**
 * 故事大纲接口定义
 * 用于组织和管理故事大纲的容器结构
 */
export interface Outline {
  id: number
  bookId: number
  content: string
  createdAt?: string
  updatedAt?: string
}

/**
 * 章节大纲接口定义
 * 用于组织和管理章节大纲的容器结构
 */
export interface ChapterOutlines {
  id: number
  bookId: number
  content: string
  createdAt?: string
  updatedAt?: string
}