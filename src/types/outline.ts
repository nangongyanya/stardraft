// ============================================================================
// 大纲管理系统类型定义
// 定义故事大纲(Outline)和章节大纲(ChapterOutline)的数据结构
// ============================================================================

/**
 * 故事大纲接口定义
 * 用于组织和管理整本书的故事大纲内容
 */
export interface Outline {
  /** 大纲唯一标识符 */
  id: number
  /** 所属书籍ID */
  bookId: number
  /** 大纲内容（Markdown格式） */
  content: string
  /** 创建时间戳（可选） */
  createdAt?: string
  /** 最后更新时间戳（可选） */
  updatedAt?: string
}

/**
 * 章节大纲接口定义
 * 用于组织和管理章节级别的大纲内容
 */
export interface ChapterOutlines {
  /** 章节大纲唯一标识符 */
  id: number
  /** 所属书籍ID */
  bookId: number
  /** 章节大纲内容（Markdown格式） */
  content: string
  /** 创建时间戳（可选） */
  createdAt?: string
  /** 最后更新时间戳（可选） */
  updatedAt?: string
}

/**
 * 大纲表单接口
 * 用于大纲编辑页面的数据绑定
 */
export interface OutlineForm {
  /** 大纲内容 */
  content: string
}