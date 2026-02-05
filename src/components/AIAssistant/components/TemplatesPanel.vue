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
          @click="handleCreateTemplate"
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
        <!-- <el-tab-pane label="官方模板" name="official">
          <div class="template-grid">
            <template-card
              v-for="template in officialTemplates"
              :key="template.id"
              :template="template"
              type="official"
              @apply="handleApplyTemplate"
              @unapply="handleUnapplyTemplate"
              @edit="handleEditTemplate"
              @delete="handleDeleteTemplate"
            />
          </div>
        </el-tab-pane> -->
        
        <!-- 我的模板标签页 -->
        <el-tab-pane label="我的模板" name="custom">
          <div v-if="customTemplates.length === 0" class="empty-templates">
            <el-empty description="暂无自定义模板">
              <el-button size="small" @click="handleCreateTemplate">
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
              @unapply="handleUnapplyTemplate"
              @edit="handleEditTemplate"
              @delete="handleDeleteTemplate"
            />
          </div>
        </el-tab-pane>
        
        <!-- 收藏模板标签页 -->
        <!-- <el-tab-pane label="收藏模板" name="favorite">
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
              @unapply="handleUnapplyTemplate"
              @edit="handleEditTemplate"
              @delete="handleDeleteTemplate"
            />
          </div>
        </el-tab-pane> -->
      </el-tabs>
    </div>

    <!-- 创建/编辑模板对话框 -->
    <el-dialog
      v-model="showCreateDialog"
      :title="editingTemplate ? '编辑模板' : '创建新模板'"
      width="1000px"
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
import { ref, computed, onMounted, onUnmounted, nextTick } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { 
  Collection, 
  Search, 
  Plus 
} from '@element-plus/icons-vue'
import TemplateCard from './template/TemplateCard.vue'
import TemplateForm from './template/TemplateForm.vue'
import type { PromptTemplate } from '../../../types/assistant'
import { PROMPT_TEMPLATES } from '../constants/templateOfficial'
import { TEMPLATE_TYPES } from '../constants/templateConfig'

// ============================================================================
// 接口定义
// ============================================================================

interface Emits {
  (e: 'template-applied'): void
  (e: 'template-unapplied'): void
}

// ============================================================================
// Emits 定义
// ============================================================================

const emit = defineEmits<Emits>()

// ============================================================================
// 响应式状态管理
// ============================================================================

// UI 状态
const activeTab = ref('custom')
const searchText = ref('')
const selectedCategory = ref('')
const showCreateDialog = ref(false)
const editingTemplate = ref<PromptTemplate | null>(null)

// 模板数据 - 从数据库加载
const customTemplates = ref<PromptTemplate[]>([])
const favoriteTemplates = ref<PromptTemplate[]>([])

// ============================================================================
// 计算属性
// ============================================================================

/**
 * 官方模板集合（合并核心模板和专业模板）
 */
const officialTemplates = computed(() => {
  // 标准化TEMPLATE_TYPES数据结构
  const standardizedTemplateTypes = TEMPLATE_TYPES.map(config => ({
    id: config.value,
    name: config.label,
    description: `官方${config.label}模板`,
    content: config.defaultContent,
    tags: Array.isArray(config.tags) ? config.tags : [],
    type: config.value,
    category: config.category as 'outline' | 'content' | 'character' | 'scene',
    favorite: false,
    usageCount: 0,
    isPrivate: false
  }))
  
  return [...standardizedTemplateTypes]
})

/**
 * 动态生成分类选项
 */
const categories = computed(() => {
  const allTemplates = [...officialTemplates.value, ...customTemplates.value, ...favoriteTemplates.value]
  const categorySet = new Set<string>()
  
  allTemplates.forEach((template) => {  // 移除类型注解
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
  
  return templates.filter((template) => {  // 移除类型注解
    // 搜索过滤
    if (searchText.value) {
      const searchLower = searchText.value.toLowerCase()
      const matches = 
        template.name.toLowerCase().includes(searchLower) ||  // 改为name字段
        template.description.toLowerCase().includes(searchLower) ||
        template.tags.some((tag: string) => tag.toLowerCase().includes(searchLower))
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
const handleApplyTemplate = async (template: PromptTemplate) => {
  try {
    // 更新模板应用状态
    if (activeTab.value === 'custom') {
      const success = await window.electronAPI.applyTemplate(parseInt(template.id, 10))
      if (success) {
        // 更新本地数据
        const index = customTemplates.value.findIndex(t => t.id === template.id)
        if (index > -1) {
          customTemplates.value[index] = { 
            ...customTemplates.value[index], 
            isApplied: true 
          }
        }
        ElMessage.success(`已应用模板：${template.name}`)
        // 通知父组件刷新PromptModePanel
        emit('template-applied')
      } else {
        ElMessage.error('应用模板失败')
      }
    } else {
      // 对于官方模板，直接应用而不更新数据库
      ElMessage.success(`已应用模板：${template.name}`)
      // 通知父组件刷新PromptModePanel
      emit('template-applied')
    }
  } catch (error) {
    console.error('应用模板失败:', error)
    ElMessage.error('应用模板失败')
  }
}

/**
 * 处理取消应用模板事件
 */
const handleUnapplyTemplate = async (template: PromptTemplate) => {
  try {
    // 更新模板应用状态
    if (activeTab.value === 'custom') {
      const success = await window.electronAPI.unapplyTemplate(parseInt(template.id, 10))
      if (success) {
        // 更新本地数据
        const index = customTemplates.value.findIndex(t => t.id === template.id)
        if (index > -1) {
          customTemplates.value[index] = { 
            ...customTemplates.value[index], 
            isApplied: false 
          }
        }
        ElMessage.success(`已取消应用模板：${template.name}`)
        // 通知父组件刷新PromptModePanel
        emit('template-unapplied')
      } else {
        ElMessage.error('取消应用模板失败')
      }
    } else {
      // 对于官方模板，直接取消应用
      ElMessage.success(`已取消应用模板：${template.name}`)
      // 通知父组件刷新PromptModePanel
      emit('template-unapplied')
    }
  } catch (error) {
    console.error('取消应用模板失败:', error)
    ElMessage.error('取消应用模板失败')
  }
}

/**
 * 处理编辑模板事件
 */
const handleEditTemplate = (template: PromptTemplate) => {
  editingTemplate.value = { ...template }
  showCreateDialog.value = true
}

/**
 * 处理创建新模板事件
 * 确保在创建新模式下清空编辑状态
 */
const handleCreateTemplate = () => {
  // 重置编辑状态
  resetForm()
  showCreateDialog.value = true
}

const handleDeleteTemplate = async (templateId: string) => {
  if (activeTab.value === 'custom') {
    const index = customTemplates.value.findIndex((t: PromptTemplate) => t.id === templateId)
    if (index > -1) {
      try {
        const id = parseInt(templateId, 10)
        const success = await window.electronAPI.deleteTemplate(id)
        if (success) {
          customTemplates.value.splice(index, 1)
          ElMessage.success('模板已删除')
        } else {
          ElMessage.error('删除模板失败')
        }
      } catch (error) {
        console.error('删除模板失败:', error)
        ElMessage.error('删除模板失败')
      }
    }
  } else {
    ElMessage.warning('官方模板无法删除')
  }
}

/**
 * 处理模板提交事件
 */
const handleTemplateSubmit = async (templateData: any) => {
  try {
    if (editingTemplate.value) {
      // 更新现有模板
      console.log('准备更新的数据:', editingTemplate);
      // 通过IPC更新模板
      await window.electronAPI.updateTemplate(parseInt(editingTemplate.value.id), templateData)
      
      // 更新本地数据
      const index = customTemplates.value.findIndex(t => t.id === editingTemplate.value!.id)
      if (index > -1) {
        customTemplates.value[index] = { 
          ...customTemplates.value[index], 
          ...templateData,
          name: templateData.name  
        }
      }
      
      ElMessage.success('模板更新成功')
      editingTemplate.value = null
    } else {
      console.log('准备创建的数据:', templateData);
      // 通过IPC创建模板
      await window.electronAPI.createTemplate(templateData)
      
      // 添加到本地数据（重新构造对象避免类型问题）
      const newTemplate = {
        id: 'custom_' + Date.now(), // 临时ID，实际应该从数据库获取
        name: templateData.name,
        description: templateData.description,
        content: templateData.content,
        type: templateData.type,
        category: templateData.category,
        tags: Array.isArray(templateData.tags) ? [...templateData.tags] : [], // 创建新数组
        isPrivate: Boolean(templateData.isPrivate),
        isShared: Boolean(templateData.isShared),
        shareStatus: templateData.shareStatus || 'local',
        defaultParams: Array.isArray(templateData.defaultParams) 
          ? templateData.defaultParams.map((param: any) => ({
              key: String(param.key || ''),
              label: String(param.label || ''),
              type: (param.type && ['text', 'textarea', 'number', 'select', 'cascader'].includes(param.type)) 
                ? param.type as 'text' | 'textarea' | 'number' | 'select' | 'cascader' 
                : 'text',
              defaultValue: String(param.defaultValue || ''),
              placeholder: String(param.placeholder || ''),
              options: param.options ? [...param.options] : [] // 创建新数组
            }))
          : []
      }
      
      customTemplates.value.push(newTemplate)
      
      ElMessage.success('模板创建成功')
      // 自动切换到自定义标签页
      activeTab.value = 'custom'
    }
    
    showCreateDialog.value = false
  } catch (error) {
    console.error('模板操作失败:', error)
    console.error('错误详情:', {
      message: (error as Error).message,
      stack: (error as Error).stack,
      name: (error as Error).name
    });
    ElMessage.error('操作失败，请重试')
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
 * 重置表单状态
 */
const resetForm = () => {
  // 通过临时设置一个假的template值然后再设为null来强制触发表单重置
  editingTemplate.value = { 
    id: 'temp',
    title: '',
    description: '',
    content: '',
    tags: [],
    type: '',
    category: ''
  } as unknown as PromptTemplate
  nextTick(() => {
    editingTemplate.value = null
  })
}

// ============================================================================
// 生命周期钩子
// ============================================================================

/**
 * 组件挂载时初始化数据
 */
onMounted(async () => {
  try {
    // 尝试通过 IPC 加载模板数据
    const templates = await window.electronAPI.getTemplates()
    customTemplates.value = templates.map((template: any) => ({
      ...template,
      id: template.id.toString(),
      isApplied: template.is_applied || false,  
      defaultParams: template.default_params
    }))
    // console.log('从数据库加载模板:', customTemplates.value)
  } catch (error) {
    console.warn('通过 IPC 加载模板失败，降级到 localStorage:', error)
    loadFromLocalStorage()
  }
})

// 降级到localStorage的方法
const loadFromLocalStorage = async () => {
  const savedCustomTemplates = localStorage.getItem('ai_custom_templates')
  if (savedCustomTemplates) {
    try {
      const localTemplates = JSON.parse(savedCustomTemplates)
      customTemplates.value = localTemplates
      
      // 将localStorage中的模板迁移到数据库
      for (const template of localTemplates) {
        try {
          await window.electronAPI.createTemplate(template)
        } catch (error) {
          console.warn('迁移模板到数据库失败:', template.id, error)
        }
      }
      
      // 清除localStorage（可选）
      // localStorage.removeItem('ai_custom_templates')
      
    } catch (error) {
      console.error('加载本地模板失败:', error)
      customTemplates.value = []
    }
  }
  
  const savedFavoriteTemplates = localStorage.getItem('ai_favorite_templates')
  if (savedFavoriteTemplates) {
    try {
      favoriteTemplates.value = JSON.parse(savedFavoriteTemplates)
    } catch (error) {
      console.error('加载收藏模板失败:', error)
      favoriteTemplates.value = []
    }
  }
}

// 组件卸载时保存收藏模板到localStorage（因为数据库暂时不支持收藏）
onUnmounted(() => {
  localStorage.setItem('ai_favorite_templates', JSON.stringify(favoriteTemplates.value))
})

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