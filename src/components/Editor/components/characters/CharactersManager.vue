<template>
  <div class="characters-manager">
    <!-- 角色列表视图 -->
    <div v-if="viewMode === 'list'" class="list-view">
      <CharactersListEditor
        :book-id="bookId"
        @select="handleSelectCharacter"
        @edit="handleEditCharacter"
        @add="switchToCreateView"
        @load="handleCharactersLoaded"
        @delete="handleCharacterDeleted"
        @duplicate="handleDuplicateCharacter"
        ref="listEditorRef"
      />
    </div>

    <!-- 角色编辑/创建视图 -->
    <div v-else class="editor-view">
      <div class="editor-header">
        <el-button 
          link 
          @click="switchToListView"
          class="back-button"
        >
          <el-icon><ArrowLeft /></el-icon>
          返回列表
        </el-button>
        <h2 class="editor-title">
          {{ isEditing ? '编辑角色' : '新建角色' }}
        </h2>
      </div>

      <CharacterCardEditor
        ref="editorRef"
        :character="currentCharacter"
        :book-id="bookId"
        @save="handleSaveSuccess"
        @cancel="handleCancelEdit"
        @reset="handleResetEdit"
      />
    </div>

    <!-- 全局加载状态对话框 -->
    <el-dialog
      v-model="showLoading"
      title="处理中"
      width="300px"
      :close-on-click-modal="false"
      :close-on-press-escape="false"
      :show-close="false"
    >
      <div class="loading-content">
        <el-icon class="loading-icon" :size="36"><Loading /></el-icon>
        <p>{{ loadingMessage }}</p>
      </div>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
// ============================================================================
// 导入依赖模块
// ============================================================================

import { ref, reactive, computed, onMounted, nextTick, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { 
  Plus, 
  ArrowLeft, 
  Refresh, 
  Loading 
} from '@element-plus/icons-vue'
import CharactersListEditor from './CharactersListEditor.vue'
import CharacterCardEditor from './CharacterCardEditor.vue'
import type { Character, SaveResult } from '@/types/character'

// ============================================================================
// 类型定义
// ============================================================================

interface Props {
  bookId: number
}

interface Emits {
  (e: 'save', payload: SaveResult): void
  (e: 'delete', characterId: number): void
  (e: 'load', characters: Character[]): void
  (e: 'close'): void
}

// ============================================================================
// Props 和 Emits 定义
// ============================================================================

const props = defineProps<Props>()
const emit = defineEmits<Emits>()

// ============================================================================
// 响应式状态管理
// ============================================================================

// 视图模式控制
const viewMode = ref<'list' | 'editor'>('list')

// 加载状态
const refreshing = ref(false)
const showLoading = ref(false)
const loadingMessage = ref('')

// 组件引用
const listEditorRef = ref<InstanceType<typeof CharactersListEditor>>()
const editorRef = ref<InstanceType<typeof CharacterCardEditor>>()

// ============================================================================
// 角色数据管理
// ============================================================================

/**
 * 当前编辑的角色数据
 */
const currentCharacter = ref<Character>({
  id: null,
  name: '',
  gender: '',
  age: null,
  appearance: '',
  personality: '',
  background: '',
  currentSituation: '',
  relationships: [],
  promptTemplate: ''
})

/**
 * 空角色模板，用于初始化新角色
 */
const emptyCharacter: Character = {
  id: null,
  name: '',
  gender: '',
  age: null,
  appearance: '',
  personality: '',
  background: '',
  currentSituation: '',
  relationships: [],
  promptTemplate: ''
}

// ============================================================================
// 计算属性
// ============================================================================

/**
 * 判断是否处于编辑模式
 */
const isEditing = computed(() => {
  return currentCharacter.value.id !== null && currentCharacter.value.id !== undefined
})

// ============================================================================
// 视图切换方法
// ============================================================================

/**
 * 切换到新建角色视图
 */
const switchToCreateView = () => {
  if (!props.bookId) {
    ElMessage.warning('请先选择书籍')
    return
  }
  
  currentCharacter.value = { ...emptyCharacter }
  viewMode.value = 'editor'
  
  nextTick(() => {
    editorRef.value?.$el?.scrollTo(0, 0)
  })
}

/**
 * 切换到列表视图
 */
const switchToListView = async () => {
  viewMode.value = 'list'
  currentCharacter.value = { ...emptyCharacter }
  
  nextTick(() => {
    listEditorRef.value?.refresh()
  })
}

// ============================================================================
// 角色操作处理方法
// ============================================================================

/**
 * 处理角色选择事件
 */
const handleSelectCharacter = (character: Character) => {
  // 可以在这里添加选中角色的预览逻辑
  console.log('选中角色:', character)
}

/**
 * 处理角色编辑事件
 */
const handleEditCharacter = (character: Character) => {
  currentCharacter.value = {
    ...character,
    relationships: Array.isArray(character.relationships) 
      ? character.relationships 
      : JSON.parse(character.relationships || '[]')
  }
  viewMode.value = 'editor'
  
  nextTick(() => {
    editorRef.value?.$el?.scrollTo(0, 0)
  })
}

/**
 * 处理角色复制事件
 */
const handleDuplicateCharacter = async (character: Character) => {
  try {
    showLoading.value = true
    loadingMessage.value = '正在复制角色...'
    
    // 创建新的角色对象，清除ID
    const duplicatedCharacter = {
      ...character,
      id: null,
      name: `${character.name} (副本)`,
      created_at: undefined,
      updated_at: undefined
    }
    
    const newCharacterId = await window.electronAPI.createCharacter({
      book_id: props.bookId,
      name: duplicatedCharacter.name,
      gender: duplicatedCharacter.gender,
      age: duplicatedCharacter.age,
      appearance: duplicatedCharacter.appearance,
      personality: duplicatedCharacter.personality,
      background: duplicatedCharacter.background,
      current_situation: duplicatedCharacter.currentSituation,
      relationships: JSON.stringify(duplicatedCharacter.relationships),
      prompt_template: duplicatedCharacter.promptTemplate
    })
    
    if (newCharacterId) {
      ElMessage.success('角色复制成功')
      await refreshList()
    } else {
      ElMessage.error('角色复制失败')
    }
  } catch (error) {
    console.error('复制角色失败:', error)
    ElMessage.error('复制角色失败')
  } finally {
    showLoading.value = false
  }
}

/**
 * 处理保存成功事件
 */
const handleSaveSuccess = async (result: SaveResult) => {
  showLoadingMessage('正在保存...')
  
  try {
    emit('save', result)
    
    // 返回列表视图
    await switchToListView()
  } catch (error) {
    console.error('保存角色失败:', error)
  } finally {
    hideLoadingMessage()
  }
}

/**
 * 处理取消编辑事件
 */
const handleCancelEdit = () => {
  switchToListView()
}

/**
 * 处理表单重置事件
 */
const handleResetEdit = () => {
  // 重置表单时的额外逻辑
  console.log('表单已重置')
}

/**
 * 处理角色删除事件
 */
const handleCharacterDeleted = (characterId: number) => {
  emit('delete', characterId)
}

/**
 * 处理角色列表加载完成事件
 */
const handleCharactersLoaded = (characters: Character[]) => {
  emit('load', characters)
}

// ============================================================================
// 辅助工具方法
// ============================================================================

/**
 * 处理刷新操作
 */
const handleRefresh = async () => {
  refreshing.value = true
  
  try {
    await listEditorRef.value?.refresh()
    ElMessage.success('刷新成功')
  } catch (error) {
    console.error('刷新失败:', error)
    ElMessage.error('刷新失败')
  } finally {
    refreshing.value = false
  }
}

/**
 * 刷新角色列表
 */
const refreshList = async () => {
  if (listEditorRef.value) {
    await listEditorRef.value.refresh()
  }
}

/**
 * 显示加载消息
 */
const showLoadingMessage = (message: string) => {
  loadingMessage.value = message
  showLoading.value = true
}

/**
 * 隐藏加载消息
 */
const hideLoadingMessage = () => {
  showLoading.value = false
  loadingMessage.value = ''
}

// ============================================================================
// 生命周期钩子
// ============================================================================

onMounted(() => {
  if (props.bookId) {
    refreshList()
  }
})

// 监听书籍ID变化
watch(() => props.bookId, (newBookId) => {
  if (newBookId) {
    if (viewMode.value === 'list') {
      refreshList()
    } else {
      // 如果在编辑视图，询问用户是否保存
      switchToListView()
    }
  } else {
    currentCharacter.value = { ...emptyCharacter }
  }
})

// ============================================================================
// 暴露给父组件的方法
// ============================================================================

defineExpose({
  createCharacter: switchToCreateView,
  refresh: refreshList,
  switchToListView
})
</script>

<style scoped lang="scss">
// ============================================================================
// 组件容器样式
// ============================================================================

.characters-manager {
  height: 100%;
  display: flex;
  flex-direction: column;
}

.list-view,
.editor-view {
  height: 100%;
  display: flex;
  flex-direction: column;
}

// ============================================================================
// 编辑器头部样式
// ============================================================================

.editor-header {
  display: flex;
  align-items: center;
  margin-bottom: 24px;
  padding-bottom: 16px;
  border-bottom: 1px solid #e4e7ed;
  flex-shrink: 0;
  
  .back-button {
    margin-right: 16px;
    font-size: 14px;
    
    .el-icon {
      margin-right: 4px;
    }
  }
  
  .editor-title {
    margin: 0;
    font-size: 18px;
    font-weight: 600;
    color: #303133;
  }
}

// ============================================================================
// 加载状态样式
// ============================================================================

.loading-content {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 20px;
  
  .loading-icon {
    color: #409eff;
    margin-bottom: 12px;
    animation: rotating 2s linear infinite;
  }
  
  p {
    margin: 0;
    color: #606266;
    text-align: center;
  }
}

@keyframes rotating {
  from {
    transform: rotate(0deg);
  }
  to {
    transform: rotate(360deg);
  }
}

// ============================================================================
// 响应式设计
// ============================================================================

@media (max-width: 768px) {
  .editor-header {
    .back-button {
      flex-shrink: 0;
    }
    
    .editor-title {
      font-size: 16px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  }
}
</style>