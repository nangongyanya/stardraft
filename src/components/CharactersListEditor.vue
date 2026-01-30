<template>
  <div class="characters-list-editor">
    <div class="list-header">
      <div class="header-left">
        <h2 class="list-title">角色列表</h2>
        <span class="list-count">
          {{ pagination.total > 0 ? `共 ${pagination.total} 个角色` : '暂无角色' }}
        </span>
      </div>
      <div class="header-right">
        <el-input
          v-model="searchQuery"
          placeholder="搜索角色..."
          clearable
          prefix-icon="Search"
          class="search-input"
          @input="handleSearch"
        />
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

    <div v-if="loading" class="loading-container">
      <el-skeleton :rows="5" animated />
    </div>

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
                <el-button size="small" type="text">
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

    <div v-if="filteredCharacters.length > 0" class="pagination-container">
      <el-pagination
        v-model:current-page="pagination.currentPage"
        v-model:page-size="pagination.pageSize"
        :page-sizes="[12, 24, 48, 96]"
        :total="pagination.total"
        layout="total, sizes, prev, pager, next, jumper"
        @size-change="handleSizeChange"
        @current-change="handleCurrentChange"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch, onMounted } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { 
  Plus, 
  Search, 
  Edit, 
  Delete, 
  User, 
  More, 
  CopyDocument 
} from '@element-plus/icons-vue'
import type { Character } from './CharacterCardEditor.vue'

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

const props = defineProps<Props>()
const emit = defineEmits<Emits>()

// ==================== 响应式状态 ====================
const characters = ref<Character[]>([])
const loading = ref(false)
const searchQuery = ref('')
const pagination = ref({
  currentPage: 1,
  pageSize: 12,
  total: 0
})

// ==================== 计算属性 ====================
const filteredCharacters = computed(() => {
  if (!searchQuery.value.trim()) return characters.value
  
  const query = searchQuery.value.toLowerCase()
  return characters.value.filter(character => 
    character.name.toLowerCase().includes(query) ||
    character.personality.toLowerCase().includes(query) ||
    character.background.toLowerCase().includes(query) ||
    character.appearance.toLowerCase().includes(query)
  )
})

const paginatedCharacters = computed(() => {
  const start = (pagination.value.currentPage - 1) * pagination.value.pageSize
  const end = start + pagination.value.pageSize
  return filteredCharacters.value.slice(start, end)
})

// ==================== 生命周期 ====================
onMounted(() => {
  if (props.bookId) {
    loadCharacters()
  }
})

watch(() => props.bookId, (newBookId) => {
  if (newBookId) {
    loadCharacters()
  } else {
    characters.value = []
    pagination.value.total = 0
  }
})

// ==================== 数据方法 ====================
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

// ==================== 事件处理 ====================
const handleSelectCharacter = (character: Character) => {
  emit('select', character)
}

const handleEditCharacter = (character: Character) => {
  emit('edit', character)
}

const handleAddNew = () => {
  emit('add')
}

const handleSearch = () => {
  pagination.value.currentPage = 1
  pagination.value.total = filteredCharacters.value.length
}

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

const handleQuickEdit = (character: Character) => {
  // 快速编辑逻辑（可以扩展为抽屉或弹窗编辑）
  handleEditCharacter(character)
}

// ==================== 辅助方法 ====================
const getGenderTagType = (gender: string): string => {
  const map: Record<string, string> = {
    '男': 'primary',
    '女': 'danger',
    '其他': 'info'
  }
  return map[gender] || 'info'
}

const getRelationshipsCount = (character: Character): number => {
  return character.relationships?.length || 0
}

const formatTime = (time: string): string => {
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

const handleSizeChange = (size: number) => {
  pagination.value.pageSize = size
  pagination.value.currentPage = 1
}

const handleCurrentChange = (page: number) => {
  pagination.value.currentPage = page
}

// 暴露刷新方法
defineExpose({
  refresh: loadCharacters
})
</script>

<style scoped lang="scss">
.characters-list-editor {
  height: 100%;
  display: flex;
  flex-direction: column;
}

.list-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 20px;
  flex-shrink: 0;
  
  .header-left {
    display: flex;
    align-items: center;
    gap: 12px;
    
    .list-title {
      margin: 0;
      font-size: 18px;
      font-weight: 600;
      color: #303133;
    }
    
    .list-count {
      font-size: 14px;
      color: #909399;
    }
  }
  
  .header-right {
    display: flex;
    align-items: center;
    gap: 12px;
    
    .search-input {
      width: 200px;
    }
  }
}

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
  
  &:hover {
    transform: translateY(-2px);
    box-shadow: 0 6px 16px rgba(0, 0, 0, 0.12);
    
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
    margin-bottom: 16px;
    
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
    padding-top: 12px;
    border-top: 1px solid #f0f0f0;
    
    .create-time {
      font-size: 12px;
      color: #909399;
    }
  }
}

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

// 响应式调整
@media (max-width: 768px) {
  .list-header {
    flex-direction: column;
    align-items: stretch;
    gap: 12px;
    
    .header-right {
      .search-input {
        flex: 1;
      }
    }
  }
  
  .characters-grid {
    grid-template-columns: 1fr;
  }
}
</style>