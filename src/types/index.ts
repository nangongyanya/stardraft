// ============================================================================
// 类型定义统一导出入口
// 提供项目中所有类型定义的集中访问点
// ============================================================================

// ----------------------------------------------------------------------------
// 核心数据类型
// ----------------------------------------------------------------------------

// 书籍相关类型
export type { Book, TreeNode, BookForm, BookAPI } from './book'

// 章节相关类型
export type { Volume, Chapter, ChapterForm, VolumeForm } from './chapter'

// 角色相关类型
export type { Character, Relationship, SaveResult, CharacterForm } from './character'

// 大纲相关类型
export type { Outline, ChapterOutlines, OutlineForm } from './outline'

// ----------------------------------------------------------------------------
// AI助手相关类型
// ----------------------------------------------------------------------------

export type { 
  GenerateResult, 
  HistoryItem, 
  PromptTemplate, 
  AISettings, 
  GenerateParams, 
  ChapterParams, 
  OutlineParams, 
  GenerateRequest 
} from './assistant'

// ----------------------------------------------------------------------------
// 系统相关类型
// ----------------------------------------------------------------------------

export type { ElectronAPI, ExportResult } from './global.d'