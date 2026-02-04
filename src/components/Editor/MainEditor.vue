<template>
  <!-- 主编辑区域容器 -->
  <el-main class="main-editor">
    <el-card class="editor-card" :body-style="{ padding: 0, height: '100%' }">
      <!-- 卡片头部 - 控制区域 -->
      <template #header>
        <div class="card-header">
          <div class="header-content">
            <!-- 左侧：书籍和节点选择 -->
            <div class="header-left">
              <div class="title-selector">
                <!-- 书籍选择下拉框 -->
                <el-select
                  v-model="selectedBookId"
                  placeholder="请选择书籍"
                  size="small"
                  class="book-selector"
                  @change="handleBookChange"
                >
                  <el-option
                    v-for="book in booksList"
                    :key="book.id"
                    :label="book.name"
                    :value="book.id"
                  />
                </el-select>
                
                <!-- 节点类型选择下拉框 -->
                <el-select
                  v-model="selectedNodeType"
                  placeholder="请选择编辑内容"
                  size="small"
                  class="node-selector"
                  @change="handleNodeTypeChange"
                >
                  <el-option
                    v-for="nodeType in nodeTypes"
                    :key="nodeType.value"
                    :label="nodeType.label"
                    :value="nodeType.value"
                  />
                </el-select>
              </div>
              
              <!-- 书籍信息显示 -->
              <div v-if="bookInfo" class="book-info">
                <el-tag type="info" size="small">{{ bookInfo.genre }}</el-tag>
                <span class="word-count">目标字数: {{ bookInfo.target_word_count }} 万字</span>
              </div>
            </div>
            
            <!-- 右侧：功能按钮 -->
            <div class="header-right">
              <!-- AI助手切换按钮 -->
              <el-button 
                size="small"
                :type="aiPanelVisible ? 'default' : 'primary'"
                @click="$emit('toggle-ai-panel')"
                class="ai-toggle-btn"
                :title="aiPanelVisible ? '隐藏AI助手' : '显示AI助手'"
              >
                <el-icon v-if="aiPanelVisible"><Close /></el-icon>
                <el-icon v-else><MagicStick /></el-icon>
                {{ aiPanelVisible ? '隐藏AI' : '显示AI' }}（Ctrl+Shift+A）
              </el-button>
            </div>
          </div>
        </div>
      </template>

      <!-- 编辑器主体容器 -->
      <div class="editor-container">
        <!-- 大纲编辑器 -->
        <div v-if="currentNodeType === 'outline'" class="editor-wrapper">
          <OutlineEditor 
            :book-id="bookId"
            @save="$emit('outline-saved')"
            ref="outlineEditorRef"
          />
        </div>
        
        <!-- 章节大纲编辑器 -->
        <div v-else-if="currentNodeType === 'chapter_outlines'" class="editor-wrapper">
          <ChapterOutlinesEditor 
            :book-id="bookId"
            @save="$emit('chapter-outlines-saved')"
            @chapter-created="handleChapterCreated"
            @chapter-saved="$emit('chapter-saved', $event); $emit('chapter-updated')"
            ref="chapterOutlinesEditorRef"
          />  
        </div>

        <!-- 人物卡管理器 -->
        <div v-else-if="currentNodeType === 'characters'" class="editor-wrapper">
          <CharactersManager 
            :book-id="bookId"
            @save="$emit('character-saved', $event);"
            @delete="$emit('character-deleted', $event)"
            ref="charactersManagerRef"
          />
        </div>

        <!-- 章节目录管理器 -->
        <div v-else-if="currentNodeType === 'chapters'" class="editor-wrapper">
          <VolumeManager
            :book-id="bookId"
            @update:chaptersList="handleChaptersUpdated"
            @chapter-saved="$emit('chapter-saved', $event);"
            @chapter-deleted="$emit('chapter-deleted', $event)"
            @volume-saved="$emit('volume-saved', $event)"
            @volume-deleted="$emit('volume-deleted', $event)"
            ref="volumeManagerRef"
          />
        </div>
        
        <!-- 项目进度统计 -->
        <div v-else-if="currentNodeType === 'progress'" class="editor-wrapper">
          <ProgressStatistics
            :book-id="bookId"
            @refresh="$emit('refresh-progress')"
            ref="progressStatisticsRef"
          />
        </div>
        
        <!-- 默认编辑器（用于未识别的节点类型） -->
        <div v-else class="default-editor">
          <el-empty description="请选择要编辑的内容">
            <template #image>
              <el-icon :size="64"><Edit /></el-icon>
            </template>
            <p class="empty-hint">
              从左侧项目树中选择一个节点开始编辑
            </p>
          </el-empty>
        </div>
      </div>
    </el-card>
  </el-main>
</template>

<script setup lang="ts">
// ======================================================================
// 依赖导入
// ======================================================================

import { ref, onMounted, watch } from 'vue'
import { 
  Edit, 
  Close,          
  MagicStick      
} from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'

// 子组件导入
import OutlineEditor from './components/outline/OutlineEditor.vue'
import ChapterOutlinesEditor from './components/outline/ChapterOutlinesEditor.vue'
import CharactersManager from './components/characters/CharactersManager.vue'
import VolumeManager from './components/chapter/VolumeManager.vue'
import ProgressStatistics from './components/progress/ProgressStatistics.vue'

// ======================================================================
// 类型定义
// ======================================================================

interface Book {
  id: number
  name: string
  description?: string
  genre?: string
  target_word_count?: number
  current_progress?: number
  created_at?: string
  updated_at?: string
}

interface TreeNode {
  id: string | number
  label: string
  type: 'book' | 'outline' | 'chapter_outlines' | 'characters' | 'chapters' | 'progress'
  children?: TreeNode[]
  data?: any
}

interface Chapter {
  id: number | null
  bookId: number | null
  volumeId: number | null | undefined
  title: string
  outline: string
  content: string
  wordCount: number
  created_at?: string
  updated_at?: string
}

// ======================================================================
// 组件接口定义
// ======================================================================

interface Props {
  bookId: number
  bookInfo?: Book | null
  currentNode: TreeNode | null
  chaptersList?: Chapter[] | null
  aiPanelVisible?: boolean 
}

interface Emits {
  (e: 'create-character'): void
  (e: 'refresh-progress'): void
  (e: 'save-outline'): void
  (e: 'outline-saved'): void
  (e: 'chapter-outlines-saved'): void
  (e: 'character-saved', result: any): void
  (e: 'character-deleted', characterId: number): void
  (e: 'chapters-updated', chapters: Chapter[]): void
  (e: 'chapter-saved', chapter: any): void
  (e: 'chapter-deleted', chapterId: number): void
  (e: 'chapter-updated'): void
  (e: 'volume-saved', volume: any): void
  (e: 'volume-deleted', volumeId: number): void
  (e: 'toggle-ai-panel'): void
  (e: 'book-change', bookId: number): void
  (e: 'node-type-change', nodeType: string): void
}

const props = defineProps<Props>()
const emit = defineEmits<Emits>()

// ======================================================================
// 响应式状态管理
// ======================================================================

// 当前节点状态
const currentNodeType = ref<string>('')
const currentNodeId = ref<string | number>('')

// 选择器状态
const selectedBookId = ref<number>(props.bookId || 0)
const selectedNodeType = ref<string>('outline') // 默认选中故事大纲
const booksList = ref<Book[]>([])

// 节点类型选项配置
const nodeTypes = ref([
  { value: 'book', label: '📝 请选择要编辑的内容' },
  { value: 'outline', label: '📋 故事大纲' },
  { value: 'chapter_outlines', label: '📑 章节大纲' },
  { value: 'characters', label: '👥 人物角色' },
  { value: 'chapters', label: '📚 章节管理' },
  { value: 'progress', label: '📊 项目进度' }
])

// 组件引用
const outlineEditorRef = ref<InstanceType<typeof OutlineEditor>>()
const chapterOutlinesEditorRef = ref<InstanceType<typeof ChapterOutlinesEditor>>()
const charactersManagerRef = ref<InstanceType<typeof CharactersManager>>()
const volumeManagerRef = ref<InstanceType<typeof VolumeManager>>()
const progressStatisticsRef = ref<InstanceType<typeof ProgressStatistics>>()

// 本地数据缓存
const localChaptersList = ref<Chapter[]>([])

// ======================================================================
// 核心业务逻辑
// ======================================================================

/**
 * 加载书籍列表数据
 */
const loadBooks = async () => {
  try {
    booksList.value = await window.electronAPI.getBooks()
    
    // 如果书籍列表不为空，设置默认选中项
    if (booksList.value.length > 0) {
      // 如果还没有选中书籍，或者当前选中的书籍不在列表中，则选中第一个
      if (!selectedBookId.value || !booksList.value.some(book => book.id === selectedBookId.value)) {
        selectedBookId.value = booksList.value[0].id
        emit('book-change', selectedBookId.value)
      }
      
      // 确保节点类型有默认值
      if (!selectedNodeType.value) {
        selectedNodeType.value = 'outline'
        emit('node-type-change', selectedNodeType.value)
      }
    } else {
      // 如果没有书籍，清空选择
      selectedBookId.value = 0
      selectedNodeType.value = ''
    }
  } catch (error) {
    console.error('加载书籍列表失败:', error)
    ElMessage.error('加载书籍列表失败')
  }
}

/**
 * 刷新当前编辑器内容
 */
const refreshEditor = async () => {
  if (!props.currentNode) return
  
  try {
    switch (currentNodeType.value) {
      case 'chapters':
        if (volumeManagerRef.value) {
          await volumeManagerRef.value.refresh()
        }
        break
      case 'progress':
        if (progressStatisticsRef.value) {
          await progressStatisticsRef.value.refresh()
        }
        break
      case 'characters':
        if (charactersManagerRef.value) {
          await charactersManagerRef.value.refresh()
        }
        break
    }
  } catch (error) {
    console.error('刷新编辑器失败:', error)
  }
}

/**
 * 获取编辑器标题（保持兼容性）
 */
const getEditorTitle = (): string => {
  console.log('getEditorTitle', selectedBookId.value, selectedNodeType.value)
  if (!selectedBookId.value || !selectedNodeType.value || selectedNodeType.value === 'book') {
    return '📝 编辑区域 - 请选择要编辑的内容'
  }
  
  const typeMap: Record<string, string> = {
    'outline': '📋 故事大纲',
    'chapter_outlines': '📑 章节大纲',
    'characters': '👥 人物角色',
    'chapters': '📚 章节管理',
    'progress': '📊 项目进度'
  }
  
  const selectedBook = booksList.value.find(book => book.id === selectedBookId.value)
  const typeText = typeMap[selectedNodeType.value] || '未知类型'
  return `${typeText} - ${selectedBook?.name || '未命名书籍'}`
}

// ======================================================================
// 事件处理方法
// ======================================================================

/**
 * 处理书籍选择变化
 */
const handleBookChange = (bookId: number) => {
  selectedBookId.value = bookId
  emit('book-change', bookId)
  ElMessage.success(`已切换到书籍: ${booksList.value.find(b => b.id === bookId)?.name}`)
  
  // 保持当前的编辑类型，只更新书籍
  if (selectedNodeType.value) {
    currentNodeType.value = selectedNodeType.value
    currentNodeId.value = `${selectedNodeType.value}-${bookId}`
  }
  
  // 刷新当前编辑器内容
  refreshEditor()
}

/**
 * 处理节点类型选择变化
 */
const handleNodeTypeChange = (nodeType: string) => {
  selectedNodeType.value = nodeType
  emit('node-type-change', nodeType)
  ElMessage.success(`已切换到: ${nodeTypes.value.find(n => n.value === nodeType)?.label}`)
}

/**
 * 处理章节创建事件
 * 当从章节大纲创建新章节后，刷新分卷管理器
 */
const handleChapterCreated = () => {
  if (volumeManagerRef.value) {
    volumeManagerRef.value.refresh()
  }
}

/**
 * 处理章节列表更新
 */
const handleChaptersUpdated = (chapters: Chapter[]) => {
  localChaptersList.value = chapters
  emit('chapters-updated', chapters)
}

// ======================================================================
// 组件生命周期和监听器
// ======================================================================

onMounted(async () => {
  await loadBooks()
  
  // 初始化当前节点类型（如果有的话）
  if (props.currentNode) {
    currentNodeType.value = props.currentNode.type
    currentNodeId.value = props.currentNode.id
    selectedNodeType.value = props.currentNode.type
  } else {
    // 如果没有传入currentNode，使用默认值
    currentNodeType.value = selectedNodeType.value
    currentNodeId.value = `${selectedNodeType.value}-${selectedBookId.value}`
  }
})

// 监听当前节点变化
watch(() => props.currentNode, (newNode) => {
  if (newNode) {
    currentNodeType.value = newNode.type
    currentNodeId.value = newNode.id
    selectedNodeType.value = newNode.type
  }
}, { immediate: true })

// 监听书籍ID变化
watch(() => props.bookId, (newBookId) => {
  if (newBookId) {
    selectedBookId.value = newBookId
  }
})

// 监听外部章节列表变化
watch(() => props.chaptersList, (chapters) => {
  if (chapters) {
    localChaptersList.value = chapters
  }
}, { immediate: true })

// ======================================================================
// 暴露方法供外部调用
// ======================================================================

defineExpose({
  refreshEditor,
  getEditorTitle,
  outlineEditorRef,
  chapterOutlinesEditorRef,
  charactersManagerRef,
  volumeManagerRef,
  progressStatisticsRef
})
</script>

<style scoped lang="scss">
// ======================================================================
// 样式导入
// ======================================================================

@use "sass:color";
@use '../../assets/styles/variables' as *;

// ======================================================================
// 布局基础样式
// ======================================================================

.main-editor {
  padding: 20px;
  height: 100%;
  overflow: hidden;
  background-color: $bg-color;
}

.editor-card {
  height: 100%;
  border-radius: $border-radius;
  box-shadow: $box-shadow;
  background-color: white;
  
  :deep(.el-card__header) {
    padding: $spacing-md $spacing-lg;
    background-color: $bg-color-light;
    border-bottom: 1px solid $border-color-light;
  }
  
  :deep(.el-card__body) {
    height: calc(100% - 60px);
    padding: 0;
  }
}

// ======================================================================
// 头部控制区域样式
// ======================================================================

.card-header {
  .header-content {
    display: flex;
    justify-content: space-between;
    align-items: center;
    width: 100%;
    
    .header-left {
      flex: 1;
      
      .title-selector {
        display: flex;
        gap: $spacing-sm;
        align-items: center;
        margin-bottom: $spacing-xs;
        
        .book-selector,
        .node-selector {
          width: 200px;
          
          :deep(.el-input__wrapper) {
            border-radius: $border-radius-sm;
          }
        }
        
        .node-selector {
          width: 160px;
        }
      }
      
      .book-info {
        display: flex;
        align-items: center;
        gap: $spacing-md;
        margin-top: $spacing-xs;
        
        .el-tag {
          font-size: 12px;
        }
        
        .word-count {
          font-size: 13px;
          color: $text-secondary;
        }
      }
    }
    
    .header-right {
      display: flex;
      gap: $spacing-sm;
      align-items: center;
      flex-shrink: 0;
      
      .ai-toggle-btn {
        margin-right: $spacing-sm;
        border-radius: $border-radius-sm;
        transition: all 0.3s ease;
        
        &:hover {
          transform: translateY(-1px);
          box-shadow: 0 2px 8px color.adjust($primary-color, $alpha: -0.8);
        }
        
        .el-icon {
          margin-right: 4px;
        }
      }
    }
  }
}

// ======================================================================
// 编辑器主体样式
// ======================================================================

.editor-container {
  height: 100%;
  padding: $spacing-lg;
  overflow-y: auto;
}

.editor-wrapper {
  height: 100%;
  display: flex;
  flex-direction: column;
}

.default-editor {
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  
  .empty-hint {
    margin-top: $spacing-sm;
    color: $text-secondary;
    font-size: 14px;
    text-align: center;
  }
}

// ======================================================================
// 响应式样式调整
// ======================================================================

@media (max-width: 1200px) {
  .ai-toggle-btn {
    span {
      display: none;
    }
    
    .el-icon {
      margin-right: 0;
    }
  }
  
  .title-selector {
    .book-selector {
      width: 160px !important;
    }
    
    .node-selector {
      width: 140px !important;
    }
  }
}

@media (max-width: 992px) {
  .main-editor {
    padding: $spacing-sm;
  }
  
  .card-header {
    .header-content {
      flex-direction: column;
      align-items: stretch;
      gap: $spacing-md;
      
      .header-right {
        justify-content: flex-start;
        flex-wrap: wrap;
      }
      
      .title-selector {
        flex-direction: column;
        align-items: flex-start;
        gap: $spacing-xs;
        
        .book-selector,
        .node-selector {
          width: 100% !important;
        }
      }
    }
  }
}

@media (max-width: 768px) {
  .editor-container {
    padding: $spacing-md;
  }
  
  .book-info {
    flex-direction: column;
    align-items: flex-start !important;
    gap: $spacing-xs !important;
  }
}
</style>