// ============================================================================
// 角色管理系统类型定义
// 定义角色(Character)、关系(Relationship)和相关操作的数据结构
// ============================================================================

/**
 * 角色关系接口定义
 * 描述两个角色之间的关系信息
 */
export interface Relationship {
  /** 关联角色名称 */
  name: string
  /** 关系类型描述 */
  relation: string
}

/**
 * 角色接口定义
 * 包含角色的基本信息、特征描述和AI创作相关配置
 */
export interface Character {
  /** 角色唯一标识符（可为null表示新建角色） */
  id: number | null
  /** 角色姓名 */
  name: string
  /** 角色性别 */
  gender: string
  /** 角色年龄（可为null表示未知） */
  age: number | null
  /** 外貌特征描述 */
  appearance: string
  /** 性格特点描述 */
  personality: string
  /** 背景故事 */
  background: string
  /** 当前处境/状态 */
  currentSituation: string
  /** 人际关系列表 */
  relationships: Relationship[]
  /** AI提示词模板 */
  promptTemplate: string
  /** 所属书籍ID（可选） */
  bookId?: number
  /** 创建时间戳（可选） */
  createdAt?: string
  /** 最后更新时间戳（可选） */
  updatedAt?: string
}

/**
 * 角色保存结果接口定义
 * 用于返回角色保存操作的结果信息
 */
export interface SaveResult {
  /** 保存的角色对象 */
  character: Character
  /** 是否为新创建的角色 */
  isNew: boolean
}

/**
 * 角色表单接口
 * 用于角色编辑页面的数据绑定
 */
export interface CharacterForm {
  /** 角色ID */
  id: number | null
  /** 角色姓名 */
  name: string
  /** 角色性别 */
  gender: string
  /** 角色年龄 */
  age: number | null
  /** 外貌特征 */
  appearance: string
  /** 性格特点 */
  personality: string
  /** 背景故事 */
  background: string
  /** 当前处境 */
  currentSituation: string
  /** 人际关系（JSON字符串形式） */
  relationships: string
  /** AI提示词模板 */
  promptTemplate: string
}