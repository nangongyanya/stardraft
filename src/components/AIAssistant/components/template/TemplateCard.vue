<template>
  <div 
    class="template-card" 
    @click="handleClick"
    :class="{ 'applied': template.isApplied }"
  >
    <!-- 模板卡片头部区域 -->
    <div class="card-header" :class="{ 'favorite': template.favorite }">
      <div class="header-left">
        <!-- 模板图标 -->
        <div class="template-icon">
          <el-icon v-if="template.favorite"><StarFilled /></el-icon>
          <el-icon v-else-if="type === 'official'"><Collection /></el-icon>
          <el-icon v-else><Folder /></el-icon>
        </div>
        
        <!-- 模板标题和分类 -->
        <div class="template-title">
          <h4>{{ template.name }}</h4>
          <span class="template-category">{{ getCategoryLabel(template.category) }}</span>
        </div>
      </div>
      
      <div class="header-right">
        <!-- 操作下拉菜单 -->
        <el-dropdown @command="handleCommand">
          <el-button size="small" link>
            <el-icon><More /></el-icon>
          </el-button>
          <template #dropdown>
            <el-dropdown-menu>
              <el-dropdown-item 
                v-if="!template.isApplied" 
                command="apply"
              >
                <el-icon><Check /></el-icon>
                应用
              </el-dropdown-item>
              
              <el-dropdown-item 
                v-if="template.isApplied" 
                command="unapply"
              >
                <el-icon><Close /></el-icon>
                取消应用
              </el-dropdown-item>
              
              <el-dropdown-item 
                v-if="type === 'custom'" 
                command="edit"
              >
                <el-icon><Edit /></el-icon>
                编辑
              </el-dropdown-item>
              
              <el-dropdown-item 
                v-if="type === 'official' && !template.favorite" 
                command="favorite"
              >
                <el-icon><Star /></el-icon>
                收藏
              </el-dropdown-item>
              
              <el-dropdown-item 
                v-if="type === 'official' && template.favorite" 
                command="unfavorite"
              >
                <el-icon><StarFilled /></el-icon>
                取消收藏
              </el-dropdown-item>
              
              <el-dropdown-item 
                v-if="type === 'custom' || type === 'favorite'" 
                command="delete"
                divided
              >
                <el-icon><Delete /></el-icon>
                删除
              </el-dropdown-item>
            </el-dropdown-menu>
          </template>
        </el-dropdown>
      </div>
    </div>
    
    <!-- 模板内容区域 -->
    <div class="card-content">
      <p class="template-description">{{ template.description }}</p>
      
      <!-- 模板标签 -->
      <div class="template-tags" v-if="Array.isArray(template.tags) && template.tags.length > 0">
        <el-tag 
          v-for="tag in template.tags" 
          :key="tag" 
          size="small"
          type="info"
          class="tag-item"
        >
          {{ tag }}
        </el-tag>
      </div>
      
      <!-- 使用统计 -->
      <!-- <div class="template-stats" v-if="template.usageCount !== undefined">
        <span class="stat-item">
          <el-icon><DataLine /></el-icon>
          使用 {{ template.usageCount }} 次
        </span>
      </div> -->
    </div>
    
    <!-- 模板底部操作区域 -->
    <div class="card-footer">
      <div class="footer-left">
        <el-tag size="small" :type="getTypeColor(template.type)">
          {{ getTypeLabel(template.type) }}
        </el-tag>
      </div>
      
      <div class="footer-right">
        <el-button 
          v-if="!template.isApplied"
          size="small" 
          type="primary" 
          text 
          @click.stop="handleApply"
          class="apply-btn"
        >
          立即使用
        </el-button>
        
        <el-button 
          v-else
          size="small" 
          type="danger" 
          text 
          @click.stop="handleUnapply"
          class="unapply-btn"
        >
          取消应用
        </el-button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
// ============================================================================
// 导入依赖模块
// ============================================================================

import { computed, ref } from 'vue'
import { ElMessage } from 'element-plus'
import {
  Collection,
  Folder,
  StarFilled,
  Star,
  More,
  Check,
  Close,
  Edit,
  Delete,
  DataLine,
  Loading
} from '@element-plus/icons-vue'
import type { PromptTemplate } from '../../../../types/assistant'

// ============================================================================
// 接口定义
// ============================================================================

interface Props {
  template: PromptTemplate
  type: 'official' | 'custom' | 'favorite'
}

interface Emits {
  (e: 'apply', template: PromptTemplate): void
  (e: 'unapply', template: PromptTemplate): void
  (e: 'edit', template: PromptTemplate): void
  (e: 'delete', id: string): void
  (e: 'favorite', template: PromptTemplate): void
  (e: 'unfavorite', template: PromptTemplate): void
}

// ============================================================================
// Props 和 Emits 定义
// ============================================================================

const props = defineProps<Props>()
const emit = defineEmits<Emits>()

// ============================================================================
// 计算属性
// ============================================================================

/**
 * 判断是否为自定义模板
 */
const isCustomTemplate = computed(() => {
  return props.type === 'custom'
})

// ============================================================================
// 事件处理方法
// ============================================================================

/**
 * 处理卡片点击事件（触发应用）
 */
const handleClick = () => {
  if (!props.template.isApplied) {
    handleApply()
  }
}

/**
 * 处理应用模板操作
 */
const handleApply = () => {
  // 添加视觉反馈
  // ElMessage.info({
  //   message: `正在应用模板：${props.template.name}`,
  //   duration: 1500
  // })
  
  // 延迟发送应用事件，让用户看到反馈
  setTimeout(() => {
    emit('apply', props.template)
  }, 300)
}

/**
 * 处理取消应用模板操作
 */
const handleUnapply = () => {
  // ElMessage.info({
  //   message: `正在取消应用模板：${props.template.name}`,
  //   duration: 1500
  // })
  
  emit('unapply', props.template)
}

/**
 * 处理下拉菜单命令
 */
const handleCommand = (command: string) => {
  // 阻止事件冒泡，避免触发卡片点击事件
  event?.stopPropagation()
  
  switch (command) {
    case 'apply':
      handleApply()
      break
      
    case 'unapply':
      handleUnapply()
      break
      
    case 'edit':
      if (isCustomTemplate.value) {
        emit('edit', props.template)
      }
      break
      
    case 'favorite':
      emit('favorite', props.template)
      break
      
    case 'unfavorite':
      emit('unfavorite', props.template)
      break
      
    case 'delete':
      if (isCustomTemplate.value || props.type === 'favorite') {
        emit('delete', props.template.id)
      }
      break
  }
}

// ============================================================================
// 工具方法
// ============================================================================

/**
 * 获取分类显示标签
 */
const getCategoryLabel = (category: string): string => {
  const categoryMap: Record<string, string> = {
    'outline': '大纲规划',
    'chapter': '章节生成',
    'content': '内容创作',
    'character': '角色设定',
    'scene': '场景描写'
  }
  return categoryMap[category] || category
}

/**
 * 获取模板类型显示标签
 */
const getTypeLabel = (type: string): string => {
  const typeMap: Record<string, string> = {
    'novel_outline': '小说大纲',
    'chapter_outline_single': '单章节大纲',
    'chapter_outline_multi': '多章节大纲',
    'multi_chapter_outline': '多章节规划',
    'chapter_content': '章节内容',
    'continue_writing': '继续写作',
    'polish': '润色修改',
    'expand': '扩写段落',
    'character_dialogue': '角色对话',
    'character_profile': '角色档案',
    'scene_description': '场景描写',
    'setting_world': '世界观设定',
    'plot_twist': '情节转折'
  }
  return typeMap[type] || type
}

/**
 * 获取模板类型对应的颜色
 */
const getTypeColor = (type: string): string => {
  const colorMap: Record<string, string> = {
    'novel_outline': 'primary',
    'chapter_outline_single': 'success',
    'chapter_outline_multi': 'success',
    'multi_chapter_outline': 'success',
    'chapter_content': 'warning',
    'continue_writing': 'info',
    'polish': 'info',
    'expand': 'info',
    'character_dialogue': 'info',
    'character_profile': 'info',
    'scene_description': 'info',
    'setting_world': 'info',
    'plot_twist': 'info'
  }
  return colorMap[type] || 'info'
}
</script>

<style scoped lang="scss">
// ============================================================================
// 主卡片样式
// ============================================================================

.template-card {
  background-color: white;
  border-radius: 8px;
  padding: 16px;
  border: 1px solid #e4e7ed;
  cursor: pointer;
  transition: all 0.3s;
  height: 100%;
  display: flex;
  flex-direction: column;
  
  &:hover {
    transform: translateY(-2px);
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.1);
    border-color: #409eff;
  }
  
  &.applied {
    border-color: #67c23a;
    background-color: #f0f9ff;
    
    &:hover {
      border-color: #67c23a;
    }
  }
  
  &.favorite {
    border-color: #e6a23c;
  }
}

// 应用动画
@keyframes applyPulse {
  0% { transform: scale(1); }
  50% { transform: scale(1.02); }
  100% { transform: scale(1); }
}

// ============================================================================
// 头部区域样式
// ============================================================================

.card-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  margin-bottom: 12px;
  
  &.favorite {
    .template-icon {
      color: #e6a23c;
    }
  }
  
  .header-left {
    display: flex;
    align-items: flex-start;
    gap: 12px;
    flex: 1;
    
    .template-icon {
      flex-shrink: 0;
      color: #409eff;
      font-size: 20px;
      margin-top: 4px;
    }
    
    .template-title {
      flex: 1;
      
      h4 {
        margin: 0 0 4px 0;
        font-size: 14px;
        font-weight: 600;
        color: #303133;
        line-height: 1.4;
      }
      
      .template-category {
        font-size: 12px;
        color: #909399;
        background-color: #f0f2f5;
        padding: 2px 8px;
        border-radius: 4px;
      }
    }
  }
  
  .header-right {
    position: relative;
    z-index: 10;
    
    .applied-indicator {
      position: absolute;
      top: 50%;
      right: -20px;
      transform: translateY(-50%);
      color: #67c23a;
      
      .applied-icon {
        font-size: 16px;
        font-weight: bold;
      }
    }
    
    .applying-indicator {
      position: absolute;
      top: 50%;
      right: -20px;
      transform: translateY(-50%);
      color: #67c23a;
      
      .loading-icon {
        animation: spin 1s linear infinite;
      }
    }
  }
}

// 旋转动画
@keyframes spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}

// ============================================================================
// 内容区域样式
// ============================================================================

.card-content {
  flex: 1;
  margin-bottom: 16px;
  
  .template-description {
    font-size: 13px;
    color: #606266;
    line-height: 1.5;
    margin: 0 0 12px 0;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  
  .template-tags {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    margin-bottom: 12px;
    
    .tag-item {
      font-size: 11px;
    }
  }
  
  .template-stats {
    .stat-item {
      display: flex;
      align-items: center;
      gap: 4px;
      font-size: 12px;
      color: #909399;
      
      .el-icon {
        font-size: 12px;
      }
    }
  }
}

// ============================================================================
// 底部区域样式
// ============================================================================

.card-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-top: auto;
  padding-top: 12px;
  border-top: 1px solid #f0f0f0;
  
  .apply-btn {
    padding: 4px 12px;
    font-size: 12px;
  }
  
  .unapply-btn {
    padding: 4px 12px;
    font-size: 12px;
  }
}

// ============================================================================
// 响应式设计
// ============================================================================

@media (max-width: 768px) {
  .template-card {
    padding: 12px;
  }
  
  .card-header {
    .header-left {
      gap: 8px;
      
      .template-icon {
        font-size: 16px;
      }
    }
  }
}
</style>