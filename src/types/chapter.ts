// ============================================================================
// 章节管理系统类型定义
// 定义分卷(Volume)和章节(Chapter)的数据结构，用于组织和管理创作内容
// ============================================================================

/**
 * 分卷接口定义
 * 用于组织和管理章节的容器结构，支持多卷小说的层次化管理
 */
export interface Volume {
  /** 分卷唯一标识符 */
  id: number
  /** 所属书籍ID */
  bookId: number
  /** 分卷标题 */
  title: string
  /** 分卷描述 */
  description: string
  /** 创建时间戳（可选） */
  createdAt?: string
  /** 最后更新时间戳（可选） */
  updatedAt?: string
}

/**
 * 章节接口定义
 * 包含章节的基本信息、内容和统计数据
 */
export interface Chapter {
  /** 章节唯一标识符（可为null表示新建章节） */
  id: number | null
  /** 所属书籍ID（可为null表示未指定） */
  bookId: number | null
  /** 所属分卷ID（可为null或undefined表示无分卷） */
  volumeId: number | null | undefined
  /** 章节标题 */
  title: string
  /** 章节大纲/概要 */
  outline: string
  /** 章节正文内容 */
  content: string
  /** 字数统计 */
  wordCount: number
  /** 创建时间戳（可选） */
  createdAt?: string
  /** 最后更新时间戳（可选） */
  updatedAt?: string
}

/**
 * 章节表单接口
 * 用于章节编辑页面的数据绑定和表单验证
 */
export interface ChapterForm {
  /** 章节ID */
  id: number | null
  /** 书籍ID */
  bookId: number | null
  /** 分卷ID */
  volumeId: number | null
  /** 章节标题 */
  title: string
  /** 章节大纲 */
  outline: string
  /** 章节内容 */
  content: string
  /** 字数统计 */
  wordCount: number
}

/**
 * 分卷表单接口
 * 用于分卷管理的数据绑定
 */
export interface VolumeForm {
  /** 分卷ID */
  id: number
  /** 分卷标题 */
  title: string
  /** 分卷描述 */
  description?: string
}