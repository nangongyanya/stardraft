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
  category: 'outline' | 'chapter' | 'content' | 'character' | 'scene'
}

export interface AISettings {
  model: string
  temperature: number
  maxTokens: number
  autoSaveHistory: boolean
  hotkey: string
  apiKey: string
  apiEndpoint: string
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
}

export interface GenerateRequest {
  type: string
  params: any
  context: string
  mode: 'content' | 'prompt'
}