import type { Character } from '../components/Editor/components/characters/types'
import { ElMessage } from 'element-plus'

/**
 * 复制角色信息到剪贴板
 * @param character 角色对象
 * @returns Promise<boolean> 复制是否成功
 */
export async function copyCharacterInfo(character: Character): Promise<boolean> {
  if (!character) {
    ElMessage.error('角色信息不存在')
    return false
  }
  
  try {
    // 构建要复制的文本内容
    let copyText = ''
    
    // 基本信息
    copyText += `姓名：${character.name || '未设置'}\n`
    if (character.gender) {
      copyText += `性别：${character.gender}\n`
    }
    if (character.age) {
      copyText += `年龄：${character.age}岁\n`
    }
    
    // 外貌描述
    if (character.appearance) {
      copyText += `\n外貌：${character.appearance}\n`
    }
    
    // 性格特征
    if (character.personality) {
      copyText += `\n性格：${character.personality}\n`
    }
    
    // 背景故事
    if (character.background) {
      copyText += `\n背景故事：${character.background}\n`
    }
    
    // 当前状态
    if (character.currentSituation) {
      copyText += `\n当前状态：${character.currentSituation}\n`
    }
    
    // 角色关系
    if (character.relationships && character.relationships.length > 0) {
      copyText += '\n角色关系：\n'
      character.relationships.forEach((relation, index) => {
        copyText += `${index + 1}. ${relation.name || '未知角色'}`
        if (relation.relation) {
          copyText += ` (${relation.relation})`
        }
        copyText += '\n'
      })
    }
    
    // 复制到剪贴板
    await navigator.clipboard.writeText(copyText)
    ElMessage.success('角色信息已复制到剪贴板')
    return true
  } catch (error) {
    console.error('复制失败:', error)
    ElMessage.error('复制失败，请重试')
    return false
  }
}

/**
 * 格式化角色信息为纯文本（用于显示或其他用途）
 * @param character 角色对象
 * @returns 格式化后的文本
 */
export function formatCharacterInfo(character: Character): string {
  if (!character) return ''
  
  const lines: string[] = []
  
  // 基本信息
  lines.push(`姓名：${character.name || '未设置'}`)
  if (character.gender) {
    lines.push(`性别：${character.gender}`)
  }
  if (character.age) {
    lines.push(`年龄：${character.age}岁`)
  }
  
  // 外貌描述
  if (character.appearance) {
    lines.push(`\n外貌：${character.appearance}`)
  }
  
  // 性格特征
  if (character.personality) {
    lines.push(`\n性格：${character.personality}`)
  }
  
  // 背景故事
  if (character.background) {
    lines.push(`\n背景故事：${character.background}`)
  }
  
  // 当前状态
  if (character.currentSituation) {
    lines.push(`\n当前状态：${character.currentSituation}`)
  }
  
  // 角色关系
  if (character.relationships && character.relationships.length > 0) {
    lines.push('\n角色关系：')
    character.relationships.forEach((relation, index) => {
      let relationText = `${index + 1}. ${relation.name || '未知角色'}`
      if (relation.relation) {
        relationText += ` (${relation.relation})`
      }
      lines.push(relationText)
    })
  }
  
  return lines.join('\n')
}