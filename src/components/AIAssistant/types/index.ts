export interface GenerateResult {
  id: string
  type: string
  content: string
  title: string
  wordCount: number
  createdAt: string
  mode: 'content' | 'prompt'
}

export interface HistoryItem extends GenerateResult {
  preview: string
}

export interface PromptTemplate {
  id: string
  title: string
  description: string
  content: string
  tags: string[]
  type: string
  category: 'outline' | 'content' | 'character' | 'scene'
  favorite?: boolean
  usageCount?: number
  isPrivate?: boolean
}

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

export type GenerateParams = {
  [key: string]: any
}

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
  genderOrientation?: 'male' | 'female' | 'neutral'  // 男频、女频、中性
  detailedGenre?: string  // 详细分类
}

export interface GenerateRequest {
  type: string
  params: any
  context: string
  mode: 'content' | 'prompt'
}