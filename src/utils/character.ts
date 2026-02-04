// ======================================================================
// 角色信息处理工具函数
// 提供角色数据的格式化、复制等实用功能
// ======================================================================

// ---------------------------------------------------------------------
// 依赖导入
// ---------------------------------------------------------------------

import type { Character } from '../components/Editor/components/characters/types'
import { ElMessage } from 'element-plus'

// ---------------------------------------------------------------------
// 核心工具函数
// ---------------------------------------------------------------------

/**
 * 复制角色信息到系统剪贴板
 * 
 * @param character - 要复制的角色对象
 * @returns Promise<boolean> - 复制操作是否成功
 * 
 * @example
 * ```typescript
 * const success = await copyCharacterInfo(character)
 * if (success) {
 *   console.log('角色信息已复制到剪贴板')
 * }
 * ```
 */
export async function copyCharacterInfo(character: Character): Promise<boolean> {
  // 参数验证
  if (!character) {
    ElMessage.error('角色信息不存在')
    return false
  }
  
  try {
    // 构建要复制的文本内容
    let copyText = ''
    
    // -----------------------------------------------------------------
    // 基本信息部分
    // -----------------------------------------------------------------
    
    copyText += `姓名：${character.name || '未设置'}\n`
    
    if (character.gender) {
      copyText += `性别：${character.gender}\n`
    }
    
    if (character.age) {
      copyText += `年龄：${character.age}岁\n`
    }
    
    // -----------------------------------------------------------------
    // 外貌与性格描述
    // -----------------------------------------------------------------
    
    if (character.appearance) {
      copyText += `外貌：${character.appearance}\n`
    }
    
    if (character.personality) {
      copyText += `性格：${character.personality}\n`
    }
    
    // -----------------------------------------------------------------
    // 背景与现状信息
    // -----------------------------------------------------------------
    
    if (character.background) {
      copyText += `背景故事：${character.background}\n`
    }
    
    if (character.currentSituation) {
      copyText += `当前状态：${character.currentSituation}\n`
    }
    
    // -----------------------------------------------------------------
    // 角色关系网络
    // -----------------------------------------------------------------
    
    if (character.relationships && character.relationships.length > 0) {
      copyText += '角色关系：\n'
      character.relationships.forEach((relation, index) => {
        copyText += `${index + 1}. ${relation.name || '未知角色'}`
        if (relation.relation) {
          copyText += ` (${relation.relation})`
        }
        copyText += '\n'
      })
    }
    
    // 执行复制操作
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
 * 格式化角色信息为纯文本
 * 用于显示、导出或其他文本处理场景
 * 
 * @param character - 要格式化的角色对象
 * @returns string - 格式化后的文本内容
 * 
 * @example
 * ```typescript
 * const formattedText = formatCharacterInfo(character)
 * console.log(formattedText)
 * ```
 */
export function formatCharacterInfo(character: Character): string {
  // 参数验证
  if (!character) return ''
  
  const lines: string[] = []
  
  // -----------------------------------------------------------------
  // 基本信息部分
  // -----------------------------------------------------------------
  
  lines.push(`姓名：${character.name || '未设置'}`)
  
  if (character.gender) {
    lines.push(`性别：${character.gender}`)
  }
  
  if (character.age) {
    lines.push(`年龄：${character.age}岁`)
  }
  
  // -----------------------------------------------------------------
  // 外貌与性格描述
  // -----------------------------------------------------------------
  
  if (character.appearance) {
    lines.push(`外貌：${character.appearance}`)
  }
  
  if (character.personality) {
    lines.push(`性格：${character.personality}`)
  }
  
  // -----------------------------------------------------------------
  // 背景与现状信息
  // -----------------------------------------------------------------
  
  if (character.background) {
    lines.push(`背景故事：${character.background}`)
  }
  
  if (character.currentSituation) {
    lines.push(`当前状态：${character.currentSituation}`)
  }
  
  // -----------------------------------------------------------------
  // 角色关系网络
  // -----------------------------------------------------------------
  
  if (character.relationships && character.relationships.length > 0) {
    lines.push('角色关系：')
    character.relationships.forEach((relation, index) => {
      let relationText = `${index + 1}. ${relation.name || '未知角色'}`
      if (relation.relation) {
        relationText += ` (${relation.relation})`
      }
      lines.push(relationText)
    })
  }
  
  // 返回格式化后的文本
  return lines.join('\n')
}