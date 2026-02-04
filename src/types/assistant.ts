// ============================================================================
// AI助手相关类型定义
// 包含AI生成结果、历史记录、提示词模板、AI设置等核心数据结构
// ============================================================================

/**
 * AI生成结果基础接口
 * 定义AI生成内容的基本信息结构
 */
export interface GenerateResult {
  id: string
  type: string
  content: string
  title: string
  wordCount: number
  createdAt: string
  mode: 'content' | 'prompt'
}

/**
 * 历史记录项接口
 * 扩展GenerateResult，添加预览功能
 */
export interface HistoryItem extends GenerateResult {
  preview: string
}

/**
 * 提示词模板接口
 * 定义可复用的AI提示词模板结构
 */
export interface PromptTemplate {
  id: string
  name: string
  description: string
  content: string
  tags: string[]
  type: string
  category: 'outline' | 'content' | 'character' | 'scene'
  favorite?: boolean
  usageCount?: number
  isPrivate?: boolean
  defaultParams?: Array<{
    key: string
    label: string
    type: 'text' | 'textarea' | 'number' | 'select' | 'cascader'
    defaultValue: string
    placeholder: string
  }>
  isShared?: boolean
  shareStatus?: 'local' | 'pending' | 'shared' | 'failed'
  shareTime?: string
  shareUserId?: string
  isApplied?: boolean
}

/**
 * AI助手设置接口
 * 定义AI助手的各项配置参数
 */
export interface AISettings {
  model: string
  temperature: number
  maxTokens: number
  autoSaveHistory: boolean
  hotkey: string
  apiKey: string
  apiEndpoint: string
  provider: string
  apiVersion: string
  topP: number
  frequencyPenalty: number
  presencePenalty: number
  defaultWritingStyle: string
  historyLimit: number
  editorTheme: string
  fontSize: string
  defaultMode: string
  timeout: number
  retryCount: number
  proxy: string
  requestDelay: number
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
  chapterNumber: number
  prevChapterContent: string
  currentChapterOutline: string
  nextChapterOutline: string
  storyFlow: string
  characterCards: any[]
  writingStyle: string
  perspective: string
  wordCount: number
}

/**
 * 大纲生成参数接口
 * 定义生成小说大纲所需的各种参数
 */
export interface OutlineParams {
  genre: string
  theme: string
  mainCharacters: any[]
  storySummary: string
  totalChapters: number
  keyEvents: string[]
  novelName: string
  targetWordCount: number
  targetAudience: string
  worldviewType: string
  timeBackground: string
  mainLocation: string
  oneLineSummary: string
  summary: string
  protagonist: string
  supportingCharacters: string
  antagonist: string
  characterRelations: string
  volumeCount: number
  writingStyle: string
  perspective: string
  specialRequirements: string
  includeCharacterChart: boolean
  includeWorldSetting: boolean
  includeChapterTitles: boolean
  genderOrientation?: 'male' | 'female' | 'neutral'
  detailedGenre?: string
}

/**
 * AI生成请求接口
 * 定义向AI服务发起生成请求的数据结构
 */
export interface GenerateRequest {
  type: string
  params: any
  context: string
  mode: 'content' | 'prompt'
}