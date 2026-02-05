// ============================================================================
// AI助手核心类型定义
// 包含AI生成结果、历史记录、提示词模板、AI设置等核心数据结构
// ============================================================================

/**
 * AI生成结果基础接口
 * 定义AI生成内容的基本信息结构
 */
export interface GenerateResult {
  /** 结果唯一标识符 */
  id: string
  /** 生成类型 */
  type: string
  /** 生成的内容 */
  content: string
  /** 结果标题 */
  title: string
  /** 字数统计 */
  wordCount: number
  /** 创建时间 */
  createdAt: string
  /** 生成模式 */
  mode: 'content' | 'prompt'
  /** 生成参数（可选） */
  params?: Record<string, any>
}

/**
 * 历史记录项接口
 * 扩展GenerateResult，添加预览功能
 */
export interface HistoryItem extends GenerateResult {
  /** 内容预览 */
  preview: string
}

/**
 * 提示词模板接口
 * 定义可复用的AI提示词模板结构
 */
export interface PromptTemplate {
  /** 模板唯一标识符 */
  id: string
  /** 模板名称 */
  name: string
  /** 模板描述 */
  description: string
  /** 模板内容 */
  content: string
  /** 标签数组 */
  tags: string[]
  /** 模板类型 */
  type: string
  /** 模板分类 */
  category: 'outline' | 'content' | 'character' | 'scene'
  /** 是否收藏（可选） */
  favorite?: boolean
  /** 使用次数（可选） */
  usageCount?: number
  /** 是否私有（可选） */
  isPrivate?: boolean
  /** 默认参数配置（可选） */
  defaultParams?: Array<{
    key: string
    label: string
    type: 'text' | 'textarea' | 'number' | 'select' | 'cascader'
    defaultValue: string
    placeholder: string
  }>
  /** 是否共享（可选） */
  isShared?: boolean
  /** 共享状态（可选） */
  shareStatus?: 'local' | 'pending' | 'shared' | 'failed'
  /** 共享时间（可选） */
  shareTime?: string
  /** 共享用户ID（可选） */
  shareUserId?: string
  /** 是否已应用（可选） */
  isApplied?: boolean
}

/**
 * AI助手设置接口
 * 定义AI助手的各项配置参数
 */
export interface AISettings {
  /** AI模型名称 */
  model: string
  /** 温度参数（创造性控制） */
  temperature: number
  /** 最大令牌数 */
  maxTokens: number
  /** 是否自动保存历史记录 */
  autoSaveHistory: boolean
  /** 快捷键设置 */
  hotkey: string
  /** API密钥 */
  apiKey: string
  /** API端点地址 */
  apiEndpoint: string
  /** AI提供商 */
  provider: string
  /** API版本 */
  apiVersion: string
  /** Top-P参数 */
  topP: number
  /** 频率惩罚 */
  frequencyPenalty: number
  /** 存在惩罚 */
  presencePenalty: number
  /** 默认写作风格 */
  defaultWritingStyle: string
  /** 历史记录限制 */
  historyLimit: number
  /** 编辑器主题 */
  editorTheme: string
  /** 字体大小 */
  fontSize: string
  /** 默认模式 */
  defaultMode: string
  /** 请求超时时间 */
  timeout: number
  /** 重试次数 */
  retryCount: number
  /** 代理设置 */
  proxy: string
  /** 请求延迟 */
  requestDelay: number
  /** 是否启用日志 */
  enableLogging: boolean
}

/**
 * 通用生成参数类型
 * 用于传递各种生成任务的参数配置
 */
export type GenerateParams = {
  [key: string]: any
}

/**
 * 章节生成参数接口
 * 定义生成章节内容所需的上下文参数
 */
export interface ChapterParams {
  /** 章节编号 */
  chapterNumber: number
  /** 前一章节内容 */
  prevChapterContent: string
  /** 当前章节大纲 */
  currentChapterOutline: string
  /** 下一章节大纲 */
  nextChapterOutline: string
  /** 故事流向 */
  storyFlow: string
  /** 角色卡片数组 */
  characterCards: any[]
  /** 写作风格 */
  writingStyle: string
  /** 叙述视角 */
  perspective: string
  /** 目标字数 */
  wordCount: number
}

/**
 * 大纲生成参数接口
 * 定义生成小说大纲所需的各种参数
 */
export interface OutlineParams {
  /** 题材类型 */
  genre: string
  /** 主题思想 */
  theme: string
  /** 主要角色数组 */
  mainCharacters: any[]
  /** 故事梗概 */
  storySummary: string
  /** 总章节数 */
  totalChapters: number
  /** 关键事件数组 */
  keyEvents: string[]
  /** 小说名称 */
  novelName: string
  /** 目标字数 */
  targetWordCount: number
  /** 目标受众 */
  targetAudience: string
  /** 世界观类型 */
  worldviewType: string
  /** 时间背景 */
  timeBackground: string
  /** 主要地点 */
  mainLocation: string
  /** 一句话摘要 */
  oneLineSummary: string
  /** 详细摘要 */
  summary: string
  /** 主角 */
  protagonist: string
  /** 配角 */
  supportingCharacters: string
  /** 反派 */
  antagonist: string
  /** 角色关系 */
  characterRelations: string
  /** 卷数 */
  volumeCount: number
  /** 写作风格 */
  writingStyle: string
  /** 叙述视角 */
  perspective: string
  /** 特殊要求 */
  specialRequirements: string
  /** 是否包含角色关系图 */
  includeCharacterChart: boolean
  /** 是否包含世界观设定 */
  includeWorldSetting: boolean
  /** 是否包含章节标题 */
  includeChapterTitles: boolean
  /** 性别导向（可选） */
  genderOrientation?: 'male' | 'female' | 'neutral'
  /** 详细题材分类（可选） */
  detailedGenre?: string
}

/**
 * AI生成请求接口
 * 定义向AI服务发起生成请求的数据结构
 */
export interface GenerateRequest {
  /** 请求名称 */
  name: string
  /** 请求类型 */
  type: string
  /** 请求参数 */
  params: any
  /** 上下文信息 */
  context: string
  /** 生成模式 */
  mode: 'content' | 'prompt'
}