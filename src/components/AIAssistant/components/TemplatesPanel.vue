<template>
  <div class="templates-panel">
    <!-- 模板面板头部区域 -->
    <div class="templates-header">
      <div class="header-left">
        <h4 class="section-title">
          <el-icon><Collection /></el-icon>
          <span>提示词模板库</span>
        </h4>
        <el-tag type="info" size="small">{{ filteredTemplates.length }} 个模板</el-tag>
      </div>
      
      <div class="header-right">
        <!-- 模板搜索框 -->
        <el-input
          v-model="searchText"
          placeholder="搜索模板..."
          size="small"
          clearable
          class="search-input"
          @input="handleSearch"
        >
          <template #prefix>
            <el-icon><Search /></el-icon>
          </template>
        </el-input>
        
        <!-- 分类筛选下拉框 -->
        <el-select
          v-model="selectedCategory"
          placeholder="全部分类"
          size="small"
          clearable
          @change="handleCategoryChange"
          class="category-filter"
        >
          <el-option
            v-for="category in categories"
            :key="category.value"
            :label="category.label"
            :value="category.value"
          />
        </el-select>
        
        <!-- 创建模板按钮 -->
        <el-button
          size="small"
          type="primary"
          @click="showCreateDialog = true"
          class="create-btn"
        >
          <el-icon><Plus /></el-icon>
          创建模板
        </el-button>
      </div>
    </div>

    <!-- 模板内容区域 -->
    <div class="templates-content">
      <el-tabs v-model="activeTab" class="template-tabs">
        <!-- 官方模板标签页 -->
        <el-tab-pane label="官方模板" name="official">
          <div class="template-grid">
            <template-card
              v-for="template in officialTemplates"
              :key="template.id"
              :template="template"
              type="official"
              @apply="handleApplyTemplate"
              @edit="handleEditTemplate"
              @delete="handleDeleteTemplate"
            />
          </div>
        </el-tab-pane>
        
        <!-- 我的模板标签页 -->
        <el-tab-pane label="我的模板" name="custom">
          <div v-if="customTemplates.length === 0" class="empty-templates">
            <el-empty description="暂无自定义模板">
              <el-button size="small" @click="showCreateDialog = true">
                <el-icon><Plus /></el-icon>
                创建第一个模板
              </el-button>
            </el-empty>
          </div>
          
          <div v-else class="template-grid">
            <template-card
              v-for="template in customTemplates"
              :key="template.id"
              :template="template"
              type="custom"
              @apply="handleApplyTemplate"
              @edit="handleEditTemplate"
              @delete="handleDeleteTemplate"
            />
          </div>
        </el-tab-pane>
        
        <!-- 收藏模板标签页 -->
        <el-tab-pane label="收藏模板" name="favorite">
          <div v-if="favoriteTemplates.length === 0" class="empty-templates">
            <el-empty description="暂无收藏模板">
              <el-button size="small" @click="activeTab = 'official'">
                去官方模板库看看
              </el-button>
            </el-empty>
          </div>
          
          <div v-else class="template-grid">
            <template-card
              v-for="template in favoriteTemplates"
              :key="template.id"
              :template="template"
              type="favorite"
              @apply="handleApplyTemplate"
              @edit="handleEditTemplate"
              @delete="handleDeleteTemplate"
            />
          </div>
        </el-tab-pane>
      </el-tabs>
    </div>

    <!-- 创建/编辑模板对话框 -->
    <el-dialog
      v-model="showCreateDialog"
      :title="editingTemplate ? '编辑模板' : '创建新模板'"
      width="600px"
    >
      <template-form
        v-if="showCreateDialog"
        :template="editingTemplate"
        @submit="handleTemplateSubmit"
        @cancel="showCreateDialog = false"
      />
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
// ============================================================================
// 导入依赖模块
// ============================================================================

import { ref, computed, onMounted } from 'vue'
import { ElMessage } from 'element-plus'
import { 
  Collection, 
  Search, 
  Plus 
} from '@element-plus/icons-vue'
import TemplateCard from './template/TemplateCard.vue'
import TemplateForm from './template/TemplateForm.vue'
import { PROMPT_TEMPLATES, SPECIALIZED_TEMPLATES } from '../constants/templateOfficial'
import type { PromptTemplate } from '../../../types/assistant'

// ============================================================================
// 接口定义
// ============================================================================

interface Emits {
  (e: 'apply-template', template: PromptTemplate): void
}

// ============================================================================
// Emits 定义
// ============================================================================

const emit = defineEmits<Emits>()

// ============================================================================
// 响应式状态管理
// ============================================================================

// UI 状态
const activeTab = ref('official')
const searchText = ref('')
const selectedCategory = ref('')
const showCreateDialog = ref(false)
const editingTemplate = ref<PromptTemplate | null>(null)

// 模板数据
const customTemplates = ref<PromptTemplate[]>([
  {
    id: 'custom_1',
    title: '玄幻开场模板',
    description: '适合玄幻小说的开场描写模板',
    content: '在遥远的{世界名}大陆，{主角名}从{起始地点}醒来...',
    tags: ['玄幻', '开场', '自定义'],
    type: 'custom_scene',
    category: 'scene'
  }
])

const favoriteTemplates = ref<PromptTemplate[]>([])

// ============================================================================
// 计算属性
// ============================================================================

/**
 * 官方模板集合（合并核心模板和专业模板）
 */
const officialTemplates = computed(() => {
  return [...PROMPT_TEMPLATES, ...SPECIALIZED_TEMPLATES]
})

/**
 * 动态生成分类选项
 */
const categories = computed(() => {
  const allTemplates = [...officialTemplates.value, ...customTemplates.value, ...favoriteTemplates.value]
  const categorySet = new Set<string>()
  
  allTemplates.forEach(template => {
    if (template.category) {
      categorySet.add(template.category)
    }
  })
  
  return Array.from(categorySet).map(category => ({
    value: category,
    label: getCategoryLabel(category)
  }))
})

/**
 * 根据当前标签页和筛选条件过滤后的模板
 */
const filteredTemplates = computed(() => {
  const templates = (() => {
    switch (activeTab.value) {
      case 'official': return officialTemplates.value
      case 'custom': return customTemplates.value
      case 'favorite': return favoriteTemplates.value
      default: return []
    }
  })()
  
  return templates.filter(template => {
    // 搜索过滤
    if (searchText.value) {
      const searchLower = searchText.value.toLowerCase()
      const matches = 
        template.title.toLowerCase().includes(searchLower) ||
        template.description.toLowerCase().includes(searchLower) ||
        template.tags.some(tag => tag.toLowerCase().includes(searchLower))
      if (!matches) return false
    }
    
    // 分类过滤
    if (selectedCategory.value && template.category !== selectedCategory.value) {
      return false
    }
    
    return true
  })
})

// ============================================================================
// 事件处理方法
// ============================================================================

/**
 * 处理搜索输入
 */
const handleSearch = () => {
  // 搜索时切换到对应的标签页
  if (searchText.value) {
    if (filteredTemplates.value.length === 0) {
      // 如果没有搜索结果，切换到下一个有结果的标签页
      if (officialTemplates.value.length > 0) activeTab.value = 'official'
      else if (customTemplates.value.length > 0) activeTab.value = 'custom'
      else activeTab.value = 'favorite'
    }
  }
}

/**
 * 处理分类筛选变化
 */
const handleCategoryChange = () => {
  // 分类变化处理逻辑
}

/**
 * 处理应用模板事件
 */
const handleApplyTemplate = (template: PromptTemplate) => {
  emit('apply-template', template)
  ElMessage.success(`已应用模板：${template.title}`)
}

/**
 * 处理编辑模板事件
 */
const handleEditTemplate = (template: PromptTemplate) => {
  // 为了编辑，我们需要找到模板的原始来源
  let sourceArray: PromptTemplate[] | null = null
  
  // 检查是否在自定义模板中
  const customIndex = customTemplates.value.findIndex(t => t.id === template.id)
  if (customIndex > -1) {
    sourceArray = customTemplates.value
  } else {
    // 检查是否在收藏模板中
    const favoriteIndex = favoriteTemplates.value.findIndex(t => t.id === template.id)
    if (favoriteIndex > -1) {
      sourceArray = favoriteTemplates.value
    } else {
      // 如果是官方模板，创建一个副本到自定义模板中进行编辑
      const templateCopy: PromptTemplate = {
        ...template,
        id: 'custom_' + Date.now(),
        title: template.title + ' (副本)'
      }
      customTemplates.value.push(templateCopy)
      sourceArray = customTemplates.value
      // 切换到自定义标签页以便用户看到编辑的模板
      activeTab.value = 'custom'
    }
  }
  
  editingTemplate.value = { ...template }
  showCreateDialog.value = true
}

/**
 * 处理删除模板事件
 */
const handleDeleteTemplate = (templateId: string) => {
  if (activeTab.value === 'custom') {
    const index = customTemplates.value.findIndex(t => t.id === templateId)
    if (index > -1) {
      customTemplates.value.splice(index, 1)
      ElMessage.success('模板已删除')
    }
  } else if (activeTab.value === 'favorite') {
    const index = favoriteTemplates.value.findIndex(t => t.id === templateId)
    if (index > -1) {
      favoriteTemplates.value.splice(index, 1)
      ElMessage.success('已取消收藏')
    }
  }
}

/**
 * 处理模板表单提交
 */
const handleTemplateSubmit = (templateData: any) => {
  if (editingTemplate.value) {
    // 更新现有模板 - 需要在所有可能的数组中查找
    let updated = false
    
    // 检查自定义模板
    const customIndex = customTemplates.value.findIndex(t => t.id === editingTemplate.value!.id)
    if (customIndex > -1) {
      customTemplates.value[customIndex] = { ...editingTemplate.value, ...templateData }
      updated = true
    }
    
    // 检查收藏模板
    if (!updated) {
      const favoriteIndex = favoriteTemplates.value.findIndex(t => t.id === editingTemplate.value!.id)
      if (favoriteIndex > -1) {
        favoriteTemplates.value[favoriteIndex] = { ...editingTemplate.value, ...templateData }
        updated = true
      }
    }
    
    if (updated) {
      ElMessage.success('模板更新成功')
    } else {
      ElMessage.error('未找到要更新的模板')
    }
    
    editingTemplate.value = null
  } else {
    // 创建新模板
    const newTemplate: PromptTemplate = {
      id: 'custom_' + Date.now(),
      ...templateData
    }
    customTemplates.value.push(newTemplate)
    ElMessage.success('模板创建成功')
    // 自动切换到自定义标签页
    activeTab.value = 'custom'
  }
  
  showCreateDialog.value = false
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

// ============================================================================
// 生命周期钩子
// ============================================================================

/**
 * 组件挂载时初始化数据
 */
onMounted(() => {
  const savedCustomTemplates = localStorage.getItem('ai_custom_templates')
  if (savedCustomTemplates) {
    try {
      customTemplates.value = JSON.parse(savedCustomTemplates)
    } catch (error) {
      console.error('加载自定义模板失败:', error)
    }
  }
  
  const savedFavoriteTemplates = localStorage.getItem('ai_favorite_templates')
  if (savedFavoriteTemplates) {
    try {
      favoriteTemplates.value = JSON.parse(savedFavoriteTemplates)
    } catch (error) {
      console.error('加载收藏模板失败:', error)
    }
  }
})

// ============================================================================
// 数据持久化方法
// ============================================================================

/**
 * 保存模板数据到本地存储
 */
const saveTemplates = () => {
  localStorage.setItem('ai_custom_templates', JSON.stringify(customTemplates.value))
  localStorage.setItem('ai_favorite_templates', JSON.stringify(favoriteTemplates.value))
}
</script>

<style scoped lang="scss">
// ============================================================================
// 主容器样式
// ============================================================================

.templates-panel {
  height: 100%;
  display: flex;
  flex-direction: column;
  padding: 16px;
  overflow: hidden; // 防止外部溢出
}

// ============================================================================
// 头部区域样式
// ============================================================================

.templates-header {
  margin-bottom: 20px;
  flex-shrink: 0; // 防止被压缩
  
  .header-left {
    display: flex;
    align-items: center;
    gap: 12px;
    margin-bottom: 16px;
    
    .section-title {
      margin: 0;
      font-size: 14px;
      font-weight: 600;
      color: #303133;
      display: flex;
      align-items: center;
      gap: 8px;
    }
  }
  
  .header-right {
    display: flex;
    gap: 12px;
    align-items: center;
    
    .search-input {
      flex: 1;
      max-width: 300px;
    }
    
    .category-filter {
      width: 150px;
    }
    
    @media (max-width: 768px) {
      flex-direction: column;
      align-items: stretch;
      
      .search-input,
      .category-filter {
        width: 100%;
        max-width: none;
      }
    }
  }
}

// ============================================================================
// 内容区域样式
// ============================================================================

.templates-content {
  flex: 1; // 关键：占据剩余空间
  min-height: 0; // 关键：允许弹性容器缩小
  display: flex;
  flex-direction: column;
  overflow: hidden; // 隐藏溢出
  
  .template-tabs {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-height: 0;
    
    // 确保 el-tabs 组件正确布局
    :deep(.el-tabs) {
      flex: 1;
      display: flex;
      flex-direction: column;
      min-height: 0;
    }
    
    :deep(.el-tabs__content) {
      flex: 1;
      min-height: 0;
      padding: 0 !important; // 移除内边距，让内容完全填充
      
      .el-tab-pane {
        height: 100%;
        display: flex;
        flex-direction: column;
        min-height: 0;
        
        // 确保模板网格能够滚动
        .template-grid {
          flex: 1;
          min-height: 0;
          overflow-y: auto;
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
          gap: 16px;
          padding: 16px;
        }
        
        // 空状态也需要正确布局
        .empty-templates {
          flex: 1;
          min-height: 0;
          display: flex;
          align-items: center;
          justify-content: center;
        }
      }
    }
  }
}
</style>