<template>
  <div class="template-card" @click="handleClick">
    <div class="card-header" :class="{ 'favorite': template.favorite }">
      <div class="header-left">
        <div class="template-icon">
          <el-icon v-if="template.favorite"><StarFilled /></el-icon>
          <el-icon v-else-if="type === 'official'"><Collection /></el-icon>
          <el-icon v-else><Folder /></el-icon>
        </div>
        <div class="template-title">
          <h4>{{ template.title }}</h4>
          <span class="template-category">{{ getCategoryLabel(template.category) }}</span>
        </div>
      </div>
      
      <div class="header-right">
        <el-dropdown 
          trigger="click" 
          @command="handleCommand"
          @click.stop
        >
          <el-button 
            size="small" 
            text 
            class="more-btn"
          >
            <el-icon><MoreFilled /></el-icon>
          </el-button>
          
          <template #dropdown>
            <el-dropdown-menu>
              <el-dropdown-item command="apply">
                <el-icon><Check /></el-icon>
                应用模板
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
                class="delete-item"
              >
                <el-icon><Delete /></el-icon>
                删除
              </el-dropdown-item>
            </el-dropdown-menu>
          </template>
        </el-dropdown>
      </div>
    </div>
    
    <div class="card-content">
      <p class="template-description">{{ template.description }}</p>
      
      <div class="template-tags">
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
      
      <div class="template-stats" v-if="template.usageCount !== undefined">
        <span class="stat-item">
          <el-icon><DataLine /></el-icon>
          使用 {{ template.usageCount }} 次
        </span>
      </div>
    </div>
    
    <div class="card-footer">
      <div class="footer-left">
        <el-tag size="small" :type="getTypeColor(template.type)">
          {{ getTypeLabel(template.type) }}
        </el-tag>
      </div>
      
      <div class="footer-right">
        <el-button 
          size="small" 
          type="primary" 
          text 
          @click.stop="handleApply"
          class="apply-btn"
        >
          立即使用
        </el-button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { ElMessage } from 'element-plus'
import {
  Collection,
  Folder,
  StarFilled,
  Star,
  MoreFilled,
  Check,
  Edit,
  Delete,
  DataLine
} from '@element-plus/icons-vue'
import type { PromptTemplate } from '../../types'

interface Props {
  template: PromptTemplate
  type: 'official' | 'custom' | 'favorite'
}

interface Emits {
  (e: 'apply', template: PromptTemplate): void
  (e: 'edit', template: PromptTemplate): void
  (e: 'delete', id: string): void
  (e: 'favorite', template: PromptTemplate): void
  (e: 'unfavorite', template: PromptTemplate): void
}

const props = defineProps<Props>()
const emit = defineEmits<Emits>()

// 计算属性
const isCustomTemplate = computed(() => {
  return props.type === 'custom'
})

// 方法
const handleClick = () => {
  // 点击卡片时触发应用
  handleApply()
}

const handleApply = () => {
  emit('apply', props.template)
}

const handleCommand = (command: string) => {
  switch (command) {
    case 'apply':
      handleApply()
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

const getTypeLabel = (type: string): string => {
  const typeMap: Record<string, string> = {
    'novel_outline': '小说大纲',
    'chapter_outline_multi': '章节大纲',
    'chapter_content': '章节内容',
    'character_dialogue': '角色对话',
    'scene_description': '场景描写',
    'plot_twist': '情节转折',
    'conflict_design': '冲突设计',
    'foreshadowing': '伏笔设置',
    'custom_scene': '自定义场景'
  }
  return typeMap[type] || type
}

const getTypeColor = (type: string): string => {
  const colorMap: Record<string, string> = {
    'novel_outline': 'primary',
    'chapter_outline_multi': 'success',
    'chapter_content': 'warning',
    'character_dialogue': 'info',
    'scene_description': ''
  }
  return colorMap[type] || 'info'
}
</script>

<style scoped lang="scss">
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
    
    .card-header {
      .more-btn {
        opacity: 1;
      }
    }
  }
  
  &.favorite {
    border-color: #e6a23c;
  }
}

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
    .more-btn {
      opacity: 0;
      transition: opacity 0.3s;
    }
  }
}

.card-content {
  flex: 1;
  margin-bottom: 16px;
  
  .template-description {
    font-size: 13px;
    color: #606266;
    line-height: 1.5;
    margin: 0 0 12px 0;
    display: -webkit-box;
    -webkit-line-clamp: 3;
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
}

// 响应式调整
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
    
    .more-btn {
      opacity: 1 !important;
    }
  }
}
</style>