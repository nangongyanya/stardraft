<template>
  <el-main class="main-editor">
    <el-card class="editor-card" :body-style="{ padding: 0, height: '100%' }">
      <template #header>
        <div class="card-header">
          <div class="header-content">
            <div class="header-left">
              <h2 class="editor-title">{{ getEditorTitle() }}</h2>
              <div v-if="bookInfo" class="book-info">
                <el-tag type="info" size="small">{{ bookInfo.genre }}</el-tag>
                <span class="word-count">目标字数: {{ bookInfo.target_word_count }} 万字</span>
              </div>
            </div>
            <div class="header-right">
              <!-- AI助手切换按钮 -->
              <el-button 
                size="small"
                :type="aiPanelVisible ? 'primary' : 'default'"
                @click="$emit('toggle-ai-panel')"
                class="ai-toggle-btn"
                :title="aiPanelVisible ? '隐藏AI助手' : '显示AI助手'"
              >
                <el-icon v-if="aiPanelVisible"><Close /></el-icon>
                <el-icon v-else><MagicStick /></el-icon>
                {{ aiPanelVisible ? '隐藏AI' : '显示AI' }}
              </el-button>
              
              <!-- 现有按钮 -->
              <el-button 
                v-if="currentNodeType === 'chapters'" 
                type="primary" 
                size="small"
                @click="$emit('add-chapter')"
              >
                <el-icon><Plus /></el-icon>
                新建章节
              </el-button>
              <el-button 
                v-if="currentNodeType === 'characters'" 
                type="primary" 
                size="small"
                @click="$emit('create-character')"
              >
                <el-icon><User /></el-icon>
                新建角色
              </el-button>
              <el-button 
                v-if="currentNodeType === 'progress'"
                type="info"
                size="small"
                @click="$emit('refresh-progress')"
                :loading="refreshingProgress"
              >
                <el-icon><Refresh /></el-icon>
                刷新进度
              </el-button>
            </div>
          </div>
        </div>
      </template>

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
            ref="chapterOutlinesEditorRef"
          />
        </div>
        
        <!-- 人物卡管理器 -->
        <div v-else-if="currentNodeType === 'characters'" class="editor-wrapper">
          <CharactersManager 
            :book-id="bookId"
            @save="$emit('character-saved', $event)"
            @delete="$emit('character-deleted', $event)"
            ref="charactersManagerRef"
          />
        </div>
        
        <!-- 章节目录管理器 -->
        <div v-else-if="currentNodeType === 'chapters'" class="editor-wrapper">
          <VolumeManager
            :book-id="bookId"
            @update:chaptersList="handleChaptersUpdated"
            @chapter-saved="$emit('chapter-saved', $event)"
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
            :chapters="chaptersList || []"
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
import { ref, computed, onMounted, watch, nextTick } from 'vue'
import { ElMessage } from 'element-plus'
import { 
  Plus, 
  Check, 
  User, 
  Refresh, 
  Edit, 
  Close,          
  MagicStick      
} from '@element-plus/icons-vue'

// 子组件导入
import OutlineEditor from './components/outline/OutlineEditor.vue'
import ChapterOutlinesEditor from './components/outline/ChapterOutlinesEditor.vue'
import CharactersManager from './components/characters/CharactersManager.vue'
import VolumeManager from './components/chapter/VolumeManager.vue'
import ProgressStatistics from './components/progress/ProgressStatistics.vue'

// ==================== 类型定义 ====================
interface Book {
  id: number
  name: string
  description?: string
  genre: string
  target_word_count: number
  current_progress: number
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
  volumeId: number | null
  title: string
  outline: string
  content: string
  wordCount: number
  created_at?: string
  updated_at?: string
}

// ==================== Props & Emits ====================
interface Props {
  bookId: number
  bookInfo?: Book | null
  currentNode: TreeNode | null
  chaptersList?: Chapter[] | null
  aiPanelVisible?: boolean 
}

interface Emits {
  (e: 'add-chapter'): void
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
  (e: 'volume-saved', volume: any): void
  (e: 'volume-deleted', volumeId: number): void
  (e: 'toggle-ai-panel'): void
}

const props = defineProps<Props>()
const emit = defineEmits<Emits>()

// ==================== 响应式状态 ====================
const currentNodeType = ref<string>('')
const currentNodeId = ref<string | number>('')

// 编辑状态
const isSavingOutline = ref(false)
const refreshingProgress = ref(false)

// 组件引用
const outlineEditorRef = ref<InstanceType<typeof OutlineEditor>>()
const chapterOutlinesEditorRef = ref<InstanceType<typeof ChapterOutlinesEditor>>()
const charactersManagerRef = ref<InstanceType<typeof CharactersManager>>()
const volumeManagerRef = ref<InstanceType<typeof VolumeManager>>()
const progressStatisticsRef = ref<InstanceType<typeof ProgressStatistics>>()

// 本地数据
const localChaptersList = ref<Chapter[]>([])

// ==================== 计算属性 ====================
const showActionButtons = computed(() => {
  return ['outline', 'chapter_outlines', 'characters', 'chapters', 'progress'].includes(currentNodeType.value)
})

// ==================== 方法 ====================
/**
 * 获取编辑器标题
 */
const getEditorTitle = (): string => {
  if (!props.currentNode) {
    return '📝 编辑区域 - 请选择要编辑的内容'
  }
  
  const typeMap: Record<string, string> = {
    'character': '👤 人物卡编辑',
    'characters': '👥 人物角色',
    'outline': '📋 故事大纲',
    'chapter_outlines': '📑 章节大纲',
    'chapters': '📚 章节管理',
    'progress': '📊 项目进度',
    'book': '📖 书籍信息'
  }
  
  const typeText = typeMap[currentNodeType.value] || props.currentNode.label
  return `${typeText} - ${props.bookInfo?.name || '未命名书籍'}`
}

/**
 * 处理章节列表更新
 */
const handleChaptersUpdated = (chapters: Chapter[]) => {
  localChaptersList.value = chapters
  emit('chapters-updated', chapters)
}

/**
 * 刷新编辑器内容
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

// ==================== 暴露方法 ====================
defineExpose({
  refreshEditor,
  getEditorTitle,
  outlineEditorRef,
  chapterOutlinesEditorRef,
  charactersManagerRef,
  volumeManagerRef,
  progressStatisticsRef
})

// ==================== 生命周期和观察器 ====================
onMounted(() => {
  // 初始化
  if (props.chaptersList) {
    localChaptersList.value = props.chaptersList
  }
})

// 监听当前节点变化
watch(() => props.currentNode, (node) => {
  if (node) {
    currentNodeType.value = node.type
    currentNodeId.value = node.id
    
    // 节点变化时刷新编辑器内容
    nextTick(() => {
      refreshEditor()
    })
  }
}, { immediate: true })

// 监听书籍ID变化
watch(() => props.bookId, () => {
  refreshEditor()
})

// 监听外部章节列表变化
watch(() => props.chaptersList, (chapters) => {
  if (chapters) {
    localChaptersList.value = chapters
  }
}, { immediate: true })

// 添加键盘快捷键支持
const handleKeydown = (e: KeyboardEvent) => {
  // Ctrl+Shift+A 切换AI面板
  if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'a') {
    e.preventDefault()
    toggleAIPanel()
  }
}
</script>

<style scoped lang="scss">
.main-editor {
  padding: 20px;
  height: 100%;
  overflow: hidden;
}

.editor-card {
  height: 100%;
  border-radius: 8px;
  box-shadow: 0 2px 12px 0 rgba(0, 0, 0, 0.1);
  
  :deep(.el-card__header) {
    padding: 16px 20px;
    background-color: #f8f9fa;
    border-bottom: 1px solid #e4e7ed;
  }
}

.card-header {
  .header-content {
    display: flex;
    justify-content: space-between;
    align-items: center;
    
    .header-left {
      .editor-title {
        margin: 0;
        font-size: 18px;
        font-weight: 600;
        color: #303133;
        line-height: 1.4;
      }
      
      .book-info {
        display: flex;
        align-items: center;
        gap: 12px;
        margin-top: 6px;
        
        .word-count {
          font-size: 13px;
          color: #909399;
        }
      }
    }
    
    .header-right {
      display: flex;
      gap: 8px;
      align-items: center;
      
      .ai-toggle-btn {
        // 为AI切换按钮添加特定样式
        margin-right: 8px;
        border-radius: 4px;
        transition: all 0.3s ease;
        
        &:hover {
          transform: translateY(-1px);
          box-shadow: 0 2px 8px rgba(64, 158, 255, 0.2);
        }
        
        .el-icon {
          margin-right: 4px;
        }
      }
    }
  }
}

.editor-container {
  height: calc(100% - 60px);
  overflow: auto;
  padding: 20px;
}

.editor-wrapper {
  height: 100%;
}

.default-editor {
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  
  .empty-hint {
    margin-top: 8px;
    color: #909399;
    font-size: 14px;
  }
}

/* 当AI面板隐藏时，主编辑器区域可以自动扩展 */
:deep(.layout-container) {
  transition: all 0.3s ease;
}

/* 响应式调整 */
@media (max-width: 1200px) {
  .ai-toggle-btn {
    span {
      display: none; 
    }
    
    .el-icon {
      margin-right: 0;
    }
  }
}

@media (max-width: 992px) {
  .card-header {
    .header-content {
      flex-direction: column;
      align-items: stretch;
      gap: 12px;
      
      .header-right {
        justify-content: flex-start;
      }
    }
  }
}

@media (max-width: 768px) {
  .main-editor {
    padding: 10px;
  }
  
  .editor-container {
    padding: 15px;
  }
  
  .editor-title {
    font-size: 16px;
  }
}
</style>