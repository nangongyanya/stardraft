// ============================================================================
// 角色管理相关类型定义
// 用于定义角色(Character)、关系(Relationship)和保存结果(SaveResult)的数据结构
// ============================================================================

/**
 * 角色关系接口定义
 * 描述两个角色之间的关系信息
 */
export interface Relationship {
  name: string
  relation: string
}

/**
 * 角色接口定义
 * 包含角色的基本信息、特征描述和AI创作相关配置
 */
export interface Character {
  id: number | null
  name: string
  gender: string
  age: number | null
  appearance: string
  personality: string
  background: string
  currentSituation: string
  relationships: Relationship[]
  promptTemplate: string
  bookId?: number
  created_at?: string
  updated_at?: string
}

/**
 * 角色保存结果接口定义
 * 用于返回角色保存操作的结果信息
 */
export interface SaveResult {
  character: Character
  isNew: boolean
}