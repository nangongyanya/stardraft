<template>
  <div class="characters-list-editor">
    <!-- 头部操作区域 -->
    <div class="list-header">
      <div class="header-left">
        <h2 class="list-title">角色列表</h2>
        <span class="character-count">
          {{ pagination.total > 0 ? `共 ${pagination.total} 个角色` : '暂无角色' }}
        </span>
      </div>
      <div class="header-right">
        <div class="search-container">
          <el-select
            v-model="searchField"
            placeholder="搜索范围"
            size="small"
            class="search-field-select"
            @change="handleSearch"
          >
            <el-option label="全部字段" value="all" />
            <el-option label="角色姓名" value="name" />
            <el-option label="角色性别" value="gender" />
            <el-option label="性格特征" value="personality" />
            <el-option label="背景故事" value="background" />
            <el-option label="外貌描述" value="appearance" />
          </el-select>
          <el-input
            v-model="searchQuery"
            placeholder="搜索角色..."
            clearable
            class="search-input"
            @input="handleSearch"
          >
            <template #prefix>
              <el-icon><Search /></el-icon>
            </template>
          </el-input>
        </div>
        <el-button 
          type="primary" 
          size="small" 
          @click="handleAddNew"
        >
          <el-icon><Plus /></el-icon>
          新增角色
        </el-button>
      </div>
    </div>

    <!-- 加载状态 -->
    <div v-if="loading" class="loading-container">
      <el-skeleton :rows="5" animated />
    </div>

    <!-- 空状态 -->
    <div v-else-if="filteredCharacters.length === 0" class="empty-state">
      <el-empty description="暂无角色数据">
        <template #image>
          <el-icon :size="64"><User /></el-icon>
        </template>
        <el-button type="primary" @click="handleAddNew" size="small">
          创建第一个角色
        </el-button>
      </el-empty>
    </div>

    <!-- 角色卡片列表 -->
    <div v-else class="characters-grid">
      <el-card
        v-for="character in paginatedCharacters"
        :key="character.id"
        class="character-card"
        @click="handleSelectCharacter(character)"
      >
        <template #header>
          <div class="card-header">
            <div class="character-basic">
              <span class="character-name">{{ character.name || '未命名角色' }}</span>
              <el-tag 
                v-if="character.gender" 
                :type="getGenderTagType(character.gender)"
                size="small"
              >
                {{ character.gender }}
              </el-tag>
            </div>
            <div class="card-actions">
              <el-button 
                size="small" 
                type="primary" 
                link
                @click.stop="handleEditCharacter(character)"
              >
                编辑
              </el-button>
              <el-dropdown @click.stop>
                <el-button size="small" link>
                  <el-icon><More /></el-icon>
                </el-button>
                <template #dropdown>
                  <el-dropdown-menu>
                    <el-dropdown-item @click="handleEditCharacter(character)">
                      <el-icon><Edit /></el-icon>
                      编辑
                    </el-dropdown-item>
                    <el-dropdown-item @click="handleDuplicateCharacter(character)">
                      <el-icon><CopyDocument /></el-icon>
                      复制
                    </el-dropdown-item>
                    <el-dropdown-item 
                      @click="handleDeleteCharacter(character)"
                      class="dropdown-item-danger"
                    >
                      <el-icon><Delete /></el-icon>
                      删除
                    </el-dropdown-item>
                  </el-dropdown-menu>
                </template>
              </el-dropdown>
            </div>
          </div>
        </template>

        <div class="character-info">
          <div class="info-row">
            <span class="info-label">年龄：</span>
            <span class="info-value">{{ character.age || '未设置' }}</span>
          </div>
          <div class="info-row">
            <span class="info-label">外貌：</span>
            <span class="info-value truncate">{{ character.appearance || '未设置' }}</span>
          </div>
          <div class="info-row">
            <span class="info-label">性格：</span>
            <span class="info-value truncate">{{ character.personality || '未设置' }}</span>
          </div>
          <div class="info-row">
            <span class="info-label">关系：</span>
            <span class="info-value">
              {{ getRelationshipsCount(character) }} 个
            </span>
          </div>
        </div>

        <div class="card-footer">
          <span class="create-time">
            创建于：{{ formatTime(character.created_at) }}
          </span>
          <el-button 
            size="small" 
            type="primary" 
            plain
            @click.stop="handleQuickEdit(character)"
          >
            快速编辑
          </el-button>
        </div>
      </el-card>
    </div>

    <!-- 分页控件 -->
    <div v-if="filteredCharacters.length > 0" class="pagination-container">
      <el-pagination
        v-model:current-page="pagination.currentPage"
        v-model:page-size="pagination.pageSize"
        :page-sizes="[12, 24, 48, 96]"
        :total="pagination.total"
        layout="total, sizes, prev, pager, next, jumper"
        :pager-count="5"
        background
        @size-change="handleSizeChange"
        @current-change="handleCurrentChange"
        size="small"
      />
    </div>

    <!-- 角色详情弹窗 -->
    <CharacterDetailDialog
      v-model="showDetailDialog"
      :character="selectedCharacter"
      @edit="handleDetailEdit"
    />
  </div>
</template>

<script setup lang="ts">
// ============================================================================
// 导入依赖模块
// ============================================================================

import { ref, computed, watch, onMounted } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { 
  Plus, 
  Edit, 
  Delete, 
  User, 
  More, 
  CopyDocument,
  Search
} from '@element-plus/icons-vue'
import type { Character } from '@/types/character'
import CharacterDetailDialog from './CharacterDetailDialog.vue'

// ============================================================================
// 类型定义
// ============================================================================

interface Props {
  bookId: number
}

interface Emits {
  (e: 'select', character: Character): void
  (e: 'edit', character: Character): void
  (e: 'delete', characterId: number): void
  (e: 'add'): void
  (e: 'load', characters: Character[]): void
  (e: 'duplicate', character: Character): void
}

// ============================================================================
// Props 和 Emits 定义
// ============================================================================

const props = defineProps<Props>()
const emit = defineEmits<Emits>()

// ============================================================================
// 响应式状态管理
// ============================================================================

// 角色数据和加载状态
const characters = ref<Character[]>([])
const loading = ref(false)

// 搜索相关状态
const searchQuery = ref('')
const searchField = ref('all') // 搜索字段：all/name/personality/background/appearance/gender

// 分页状态
const pagination = ref({
  currentPage: 1,
  pageSize: 12,
  total: 0
})

// 对话框状态
const showDetailDialog = ref(false)
const selectedCharacter = ref<Character | null>(null)

// ============================================================================
// 计算属性
// ============================================================================

/**
 * 过滤后的角色列表
 * 根据搜索关键词和字段进行筛选
 */
const filteredCharacters = computed(() => {
  if (!searchQuery.value.trim()) {
    return characters.value
  }
  
  const query = searchQuery.value.toLowerCase().trim()
  
  return characters.value.filter(character => {
    // 根据选择的搜索字段进行匹配
    switch (searchField.value) {
      case 'name':
        return character.name?.toLowerCase().includes(query) || false
      case 'personality':
        return character.personality?.toLowerCase().includes(query) || false
      case 'background':
        return character.background?.toLowerCase().includes(query) || false
      case 'appearance':
        return character.appearance?.toLowerCase().includes(query) || false
      case 'gender':
        return character.gender?.toLowerCase().includes(query) || false
      case 'all':
      default:
        // 多字段搜索
        const nameAllMatch = character.name?.toLowerCase().includes(query) || false
        const personalityAllMatch = character.personality?.toLowerCase().includes(query) || false
        const backgroundAllMatch = character.background?.toLowerCase().includes(query) || false
        const appearanceAllMatch = character.appearance?.toLowerCase().includes(query) || false
        const genderAllMatch = character.gender?.toLowerCase().includes(query) || false
        return nameAllMatch || personalityAllMatch || backgroundAllMatch || appearanceAllMatch || genderAllMatch
    }
  })
})

/**
 * 分页后的角色列表
 */
const paginatedCharacters = computed(() => {
  const start = (pagination.value.currentPage - 1) * pagination.value.pageSize
  const end = start + pagination.value.pageSize
  return filteredCharacters.value.slice(start, end)
})

// ============================================================================
// 生命周期钩子
// ============================================================================

onMounted(() => {
  if (props.bookId) {
    loadCharacters()
  }
})

// 监听书籍ID变化
watch(() => props.bookId, (newBookId) => {
  if (newBookId) {
    loadCharacters()
  } else {
    characters.value = []
    pagination.value.total = 0
  }
})

// ============================================================================
// 数据加载方法
// ============================================================================

/**
 * 加载角色列表数据
 */
const loadCharacters = async () => {
  if (!props.bookId) return
  
  loading.value = true
  
  try {
    const data = await window.electronAPI.getCharactersByBookId(props.bookId)
    characters.value = data.map((item: any) => ({
      id: item.id,
      name: item.name,
      gender: item.gender,
      age: item.age,
      appearance: item.appearance,
      personality: item.personality,
      background: item.background,
      currentSituation: item.current_situation,
      relationships: JSON.parse(item.relationships || '[]'),
      promptTemplate: item.prompt_template,
      created_at: item.created_at,
      updated_at: item.updated_at,
      bookId: item.book_id
    }))
    
    pagination.value.total = characters.value.length
    pagination.value.currentPage = 1
    
    emit('load', characters.value)
  } catch (error) {
    console.error('加载角色列表失败:', error)
    ElMessage.error('加载角色列表失败，请重试')
    characters.value = []
  } finally {
    loading.value = false
  }
}

// ============================================================================
// 用户交互事件处理
// ============================================================================

/**
 * 选择角色查看详情
 */
const handleSelectCharacter = (character: Character) => {
  selectedCharacter.value = character
  showDetailDialog.value = true
}

/**
 * 编辑角色
 */
const handleEditCharacter = (character: Character) => {
  emit('edit', character)
}

/**
 * 新增角色
 */
const handleAddNew = () => {
  emit('add')
}

/**
 * 搜索处理
 */
const handleSearch = () => {
  pagination.value.currentPage = 1
  pagination.value.total = filteredCharacters.value.length
}

/**
 * 删除角色
 */
const handleDeleteCharacter = async (character: Character) => {
  try {
    await ElMessageBox.confirm(
      `确定要删除角色 "${character.name || '未命名角色'}" 吗？此操作不可恢复。`,
      '删除确认',
      {
        confirmButtonText: '确定删除',
        cancelButtonText: '取消',
        type: 'warning',
        confirmButtonClass: 'delete-confirm-btn'
      }
    )
    
    const success = await window.electronAPI.deleteCharacter(character.id!)
    if (success) {
      // 从列表中移除
      const index = characters.value.findIndex(c => c.id === character.id)
      if (index !== -1) {
        characters.value.splice(index, 1)
      }
      
      // 更新分页
      pagination.value.total = characters.value.length
      if (paginatedCharacters.value.length === 0 && pagination.value.currentPage > 1) {
        pagination.value.currentPage -= 1
      }
      
      ElMessage.success('角色删除成功')
      emit('delete', character.id!)
    } else {
      ElMessage.error('角色删除失败')
    }
  } catch (error) {
    if (error !== 'cancel') {
      console.error('删除角色失败:', error)
    }
  }
}

/**
 * 复制角色
 */
const handleDuplicateCharacter = async (character: Character) => {
  try {
    await ElMessageBox.confirm(
      `确定要复制角色 "${character.name || '未命名角色'}" 吗？`,
      '复制确认',
      {
        confirmButtonText: '确定',
        cancelButtonText: '取消',
        type: 'info'
      }
    )
    
    emit('duplicate', character)
  } catch (error) {
    if (error !== 'cancel') {
      console.error('复制角色失败:', error)
    }
  }
}

/**
 * 快速编辑角色
 */
const handleQuickEdit = (character: Character) => {
  handleEditCharacter(character)
}

/**
 * 详情弹窗中的编辑操作
 */
const handleDetailEdit = (character: Character) => {
  handleEditCharacter(character)
}

// ============================================================================
// 辅助工具方法
// ============================================================================

/**
 * 根据性别获取标签类型
 */
const getGenderTagType = (gender: string): string => {
  const map: Record<string, string> = {
    '男': 'primary',
    '女': 'danger',
    '其他': 'info'
  }
  return map[gender] || 'info'
}

/**
 * 获取角色关系数量
 */
const getRelationshipsCount = (character: Character): number => {
  return character.relationships?.length || 0
}

/**
 * 格式化时间显示
 */
const formatTime = (time?: string): string => {
  if (!time) return '未知'
  
  try {
    const date = new Date(time)
    return date.toLocaleDateString('zh-CN', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    })
  } catch (error) {
    return '未知'
  }
}

// ============================================================================
// 分页处理方法
// ============================================================================

/**
 * 页面大小改变处理
 */
const handleSizeChange = (size: number) => {
  pagination.value.pageSize = size
  pagination.value.currentPage = 1
}

/**
 * 当前页码改变处理
 */
const handleCurrentChange = (page: number) => {
  pagination.value.currentPage = page
}

// ============================================================================
// 暴露给父组件的方法
// ============================================================================

defineExpose({
  refresh: loadCharacters
})
</script>

<style scoped lang="scss">
// ============================================================================
// 组件容器样式
// ============================================================================

.characters-list-editor {
  height: 100%;
  display: flex;
  flex-direction: column;
}

// ============================================================================
// 头部操作区域样式
// ============================================================================

.list-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 20px;
  gap: 16px;
  
  .header-left {
    display: flex;
    align-items: center;
    gap: 12px;
    
    .list-title {
      font-size: 20px;
      font-weight: 600;
      color: #303133;
      margin: 0;
    }
    
    .character-count {
      font-size: 14px;
      color: #909399;
      background-color: #f5f7fa;
      padding: 2px 8px;
      border-radius: 12px;
    }
  }
  
  .header-right {
    display: flex;
    align-items: center;
    gap: 12px;
    
    .search-container {
      display: flex;
      align-items: center;
      gap: 8px;
      
      .search-field-select {
        width: 120px;
      }
      
      .search-input {
        width: 240px;
      }
    }
  }
}

// ============================================================================
// 状态展示样式
// ============================================================================

.loading-container {
  padding: 40px 0;
  flex: 1;
}

.empty-state {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  
  :deep(.el-empty__image) {
    .el-icon {
      color: #c0c4cc;
    }
  }
}

// ============================================================================
// 角色卡片网格样式
// ============================================================================

.characters-grid {
  flex: 1;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
  gap: 16px;
  overflow-y: auto;
  padding: 4px;
  margin-bottom: 20px;
}

.character-card {
  cursor: pointer;
  transition: all 0.3s ease;
  height: fit-content;
  position: relative;
  z-index: 1;
  
  &:hover {
    transform: translateY(-2px);
    box-shadow: 0 6px 16px rgba(0, 0, 0, 0.12);
    z-index: 10;
    
    .card-actions {
      opacity: 1;
    }
  }
  
  .card-header {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 12px;
    
    .character-basic {
      display: flex;
      flex-direction: column;
      gap: 6px;
      
      .character-name {
        font-weight: 600;
        font-size: 16px;
        color: #303133;
        word-break: break-all;
      }
    }
    
    .card-actions {
      display: flex;
      align-items: center;
      gap: 4px;
      opacity: 0.8;
      transition: opacity 0.3s;
    }
  }
  
  .character-info {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 12px;
    
    .info-row {
      display: flex;
      font-size: 13px;
      line-height: 1.4;
      
      .info-label {
        flex-shrink: 0;
        color: #606266;
        width: 60px;
      }
      
      .info-value {
        flex: 1;
        color: #303133;
        
        &.truncate {
          display: -webkit-box;
          -webkit-line-clamp: 2;
          line-clamp: 2;
          -webkit-box-orient: vertical;
          overflow: hidden;
          text-overflow: ellipsis;
        }
      }
    }
  }
  
  .card-footer {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 12px;
    border-top: 1px solid #f0f0f0;
    
    .create-time {
      font-size: 12px;
      color: #909399;
    }
  }
}

// ============================================================================
// 分页控件样式
// ============================================================================

.pagination-container {
  flex-shrink: 0;
  display: flex;
  justify-content: center;
  padding: 20px 0;
}

.dropdown-item-danger {
  color: #f56c6c;
  
  &:hover {
    background-color: #fef0f0;
  }
}

// ============================================================================
// 响应式设计
// ============================================================================

@media (max-width: 768px) {
  .list-header {
    flex-direction: column;
    align-items: stretch;
    gap: 12px;
    
    .header-right {
      .search-container {
        flex-direction: column;
        align-items: stretch;
        gap: 8px;
        
        .search-field-select,
        .search-input {
          width: 100%;
        }
      }
    }
  }
  
  .characters-grid {
    grid-template-columns: 1fr;
  }
}
</style>