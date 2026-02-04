// ============================================================================
// 章节管理相关类型定义
// 用于定义分卷(Volume)和章节(Chapter)的数据结构
// ============================================================================

/**
 * 分卷接口定义
 * 用于组织和管理章节的容器结构
 */
export interface Volume {
  id: number
  bookId: number
  title: string
  description: string
  created_at?: string
  updated_at?: string
}

/**
 * 章节接口定义
 * 包含章节的基本信息、内容和统计数据
 */
export interface Chapter {
  id: number | null
  bookId: number | null
  volumeId: number | null | undefined
  title: string
  outline: string
  content: string
  wordCount: number
  created_at?: string
  updated_at?: string
}