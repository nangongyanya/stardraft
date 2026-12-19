import { Gem, Globe, Landmark, MapPin, UserRound, type LucideIcon } from 'lucide-react'
import type { SettingEntityType } from '@shared/types'

export const SETTING_TYPE_ORDER: SettingEntityType[] = [
  'character',
  'location',
  'faction',
  'item',
  'world_rule',
]

export const SETTING_TYPE_META: Record<SettingEntityType, { label: string; Icon: LucideIcon }> = {
  character: { label: '人物', Icon: UserRound },
  location: { label: '地点', Icon: MapPin },
  faction: { label: '势力', Icon: Landmark },
  item: { label: '物品', Icon: Gem },
  world_rule: { label: '世界观规则', Icon: Globe },
}

export function settingTypeLabel(type: SettingEntityType): string {
  return SETTING_TYPE_META[type].label
}
