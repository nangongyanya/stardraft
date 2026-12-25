import type { SettingEntityType } from '@shared/types'

/**
 * 能进「角色关系」两端的实体类型：人物与生物。
 *
 * 生物（伴侣兽、灵植、虫蛇等）和人物一样有身份、有关系，所以关系图谱的节点、
 * 关系表单的两端都按这份清单取；地点 / 势力 / 物品 / 规则不参与。
 * 数据库层的 type CHECK 见 `src/main/db/schema.ts`（setting_entities_type_valid）。
 */
export const RELATIONSHIP_ENTITY_TYPES: readonly SettingEntityType[] = ['character', 'creature']

export function canJoinRelationship(type: SettingEntityType): boolean {
  return RELATIONSHIP_ENTITY_TYPES.includes(type)
}
