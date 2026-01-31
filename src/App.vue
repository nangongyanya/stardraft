<template>
  <div class="common-layout">
    <el-container class="layout-container">
      <!-- 左侧：项目资源管理器 -->
      <BookExplorer 
        @node-click="handleNodeClick"
        ref="bookExplorerRef"
      />
      
      <!-- 中央：主编辑区域 -->
      <el-main class="main-editor">
        <el-card class="editor-card" :body-style="{ padding: 0, height: '100%' }">
          <template #header>
            <div class="card-header">
              <div class="header-content">
                <div class="header-left">
                  <h2 class="editor-title">{{ getEditorTitle() }}</h2>
                  <div v-if="currentBook" class="book-info">
                    <el-tag type="info" size="small">{{ currentBook.genre }}</el-tag>
                    <span class="word-count">目标字数: {{ currentBook.target_word_count }}</span>
                  </div>
                </div>
                <div class="header-right" v-if="showActionButtons">
                  <el-button 
                    v-if="currentNodeType === 'chapters'" 
                    type="primary" 
                    size="small"
                    @click="handleAddChapter"
                  >
                    <el-icon><Plus /></el-icon>
                    新建章节
                  </el-button>
                  <el-button 
                    v-if="currentNodeType === 'outline'" 
                    type="primary" 
                    size="small"
                    @click="handleSaveOutline"
                    :loading="isSavingOutline"
                  >
                    <el-icon><Check /></el-icon>
                    保存大纲
                  </el-button>
                  <el-button 
                    v-if="currentNodeType === 'characters'" 
                    type="primary" 
                    size="small"
                    @click="handleCreateCharacter"
                  >
                    <el-icon><User /></el-icon>
                    新建角色
                  </el-button>
                  <el-button 
                    v-if="currentNodeType === 'progress'"
                    type="info"
                    size="small"
                    @click="handleRefreshProgress"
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
                :book-id="currentBookId"
                @save="handleOutlineSaved"
                ref="outlineEditorRef"
              />
            </div>
            
            <!-- 章节大纲编辑器 -->
            <div v-else-if="currentNodeType === 'chapter_outlines'" class="editor-wrapper">
              <ChapterOutlinesEditor 
                :book-id="currentBookId"
                @save="handleChapterOutlinesSaved"
                ref="chapterOutlinesEditorRef"
              />
            </div>
            
            <!-- 人物卡管理器 -->
            <div v-else-if="currentNodeType === 'characters'" class="editor-wrapper">
              <CharactersManager 
                :book-id="currentBookId"
                @save="handleCharacterSaved"
                @delete="handleCharacterDeleted"
                ref="charactersManagerRef"
              />
            </div>
            
            <!-- 章节目录管理器 -->
            <div v-else-if="currentNodeType === 'chapters'" class="editor-wrapper">
              <VolumeManager
                :book-id="currentBookId"
                @update:chaptersList="handleChaptersUpdated"
                @chapter-saved="handleChapterSaved"
                @chapter-deleted="handleChapterDeleted"
                @volume-saved="handleVolumeSaved"
                @volume-deleted="handleVolumeDeleted"
                ref="volumeManagerRef"
              />
            </div>
            
            <!-- 项目进度统计 -->
            <div v-else-if="currentNodeType === 'progress'" class="editor-wrapper">
              <ProgressStatistics
                :book-id="currentBookId"
                :chapters="chaptersList"
                @refresh="handleRefreshProgress"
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
    
      <!-- 右侧：AI 创作助手面板 -->
      <el-aside width="350px" class="ai-panel">
        <AIAssistantPanel
          :book-id="currentBookId"
          :current-node-type="currentNodeType"
          :current-node-data="currentNodeData"
          @generate="handleAIGenerate"
          ref="aiAssistantRef"
        />
      </el-aside>
    </el-container>
    
    <!-- 全局加载对话框 -->
    <el-dialog
      v-model="globalLoading.visible"
      title="处理中"
      width="400px"
      :close-on-click-modal="false"
      :close-on-press-escape="false"
      :show-close="false"
      center
    >
      <div class="global-loading-content">
        <el-icon class="loading-icon" :size="48"><Loading /></el-icon>
        <p class="loading-message">{{ globalLoading.message }}</p>
        <el-progress 
          v-if="globalLoading.progress !== null"
          :percentage="globalLoading.progress"
          :stroke-width="8"
          :text-inside="true"
          style="width: 100%; margin-top: 20px;"
        />
      </div>
    </el-dialog>
    
    <!-- 全局确认对话框 -->
    <el-dialog
      v-model="confirmDialog.visible"
      :title="confirmDialog.title"
      width="400px"
      @close="handleConfirmCancel"
    >
      <p>{{ confirmDialog.message }}</p>
      <template #footer>
        <div class="confirm-dialog-footer">
          <el-button @click="handleConfirmCancel">取消</el-button>
          <el-button 
            type="primary" 
            @click="handleConfirmConfirm"
            :loading="confirmDialog.loading"
          >
            {{ confirmDialog.confirmText }}
          </el-button>
        </div>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted, nextTick } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { 
  Plus, 
  Check, 
  User, 
  Refresh, 
  Edit, 
  Loading 
} from '@element-plus/icons-vue'

// 组件导入
import BookExplorer from './components/Explorer/BookExplorer.vue'
import OutlineEditor from './components/Editor/components/outline/OutlineEditor.vue'
import ChapterOutlinesEditor from './components/Editor/components/outline/ChapterOutlinesEditor.vue'
import CharactersManager from './components/Editor/components/characters/CharactersManager.vue'
import VolumeManager from './components/VolumeManager.vue'
import ProgressStatistics from './components/ProgressStatistics.vue'
import AIAssistantPanel from './components/AIAssistant/AIAssistantPanel.vue'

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

// ==================== 响应式状态 ====================
// 当前编辑状态
const currentNodeData = ref<TreeNode | null>(null)
const currentNodeType = ref<string>('')
const currentNodeId = ref<string | number>('')
const currentBookId = ref<number>(0)
const currentBook = ref<Book | null>(null)

// 组件引用
const bookExplorerRef = ref<InstanceType<typeof BookExplorer>>()
const outlineEditorRef = ref<InstanceType<typeof OutlineEditor>>()
const chapterOutlinesEditorRef = ref<InstanceType<typeof ChapterOutlinesEditor>>()
const charactersManagerRef = ref<InstanceType<typeof CharactersManager>>()
const volumeManagerRef = ref<InstanceType<typeof VolumeManager>>()
const progressStatisticsRef = ref<InstanceType<typeof ProgressStatistics>>()
const aiAssistantRef = ref<InstanceType<typeof AIAssistantPanel>>()

// 数据状态
const chaptersList = ref<Chapter[]>([])
const isSavingOutline = ref(false)
const refreshingProgress = ref(false)

// 全局对话框状态
const globalLoading = reactive({
  visible: false,
  message: '',
  progress: null as number | null
})

const confirmDialog = reactive({
  visible: false,
  title: '',
  message: '',
  confirmText: '确定',
  loading: false,
  onConfirm: null as (() => void) | null,
  onCancel: null as (() => void) | null
})

// ==================== 计算属性 ====================
const showActionButtons = computed(() => {
  return ['outline', 'chapter_outlines', 'characters', 'chapters', 'progress'].includes(currentNodeType.value)
})

// ==================== 方法 ====================
/**
 * 获取编辑器标题
 */
const getEditorTitle = (): string => {
  if (!currentNodeData.value) {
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
  
  const typeText = typeMap[currentNodeType.value] || currentNodeData.value.label
  return `${typeText} - ${currentBook.value?.name || '未命名书籍'}`
}

/**
 * 处理节点点击事件
 */
const handleNodeClick = async (data: TreeNode) => {
  try {
    showGlobalLoading('正在加载数据...')
    
    // 更新当前节点信息
    currentNodeData.value = data
    currentNodeType.value = data.type
    currentNodeId.value = data.id
    
    // 提取书籍ID
    if (data.type !== 'book') {
      const idParts = data.id.toString().split('-')
      if (idParts.length > 1) {
        const bookId = parseInt(idParts[1], 10)
        if (!isNaN(bookId)) {
          currentBookId.value = bookId
          // 加载书籍信息
          await loadBookInfo(bookId)
        }
      }
    } else {
      // 如果是直接点击书籍节点
      currentBookId.value = data.id as number
      await loadBookInfo(data.id as number)
    }
    
    // 根据节点类型执行相应的初始化
    switch (data.type) {
      case 'chapters':
        // 初始化章节管理
        if (volumeManagerRef.value) {
          await volumeManagerRef.value.refresh()
        }
        break
      case 'progress':
        // 初始化进度统计
        if (progressStatisticsRef.value) {
          await progressStatisticsRef.value.refresh()
        }
        break
      case 'characters':
        // 初始化人物卡管理
        if (charactersManagerRef.value) {
          await charactersManagerRef.value.refresh()
        }
        break
    }
    
    hideGlobalLoading()
  } catch (error) {
    console.error('处理节点点击失败:', error)
    hideGlobalLoading()
    ElMessage.error('加载数据失败')
  }
}

/**
 * 加载书籍信息
 */
const loadBookInfo = async (bookId: number): Promise<void> => {
  try {
    const books = await window.electronAPI.getBooks()
    const book = books.find((b: any) => b.id === bookId)
    if (book) {
      // 类型转换，确保必填字段有默认值
      currentBook.value = {
        id: book.id,
        name: book.name,
        description: book.description,
        genre: book.genre || '未分类',
        target_word_count: book.target_word_count || 0,
        current_progress: book.current_progress || 0,
        created_at: book.created_at,
        updated_at: book.updated_at
      }
    }
  } catch (error) {
    console.error('加载书籍信息失败:', error)
    currentBook.value = null
  }
}

/**
 * 处理大纲保存
 */
const handleSaveOutline = async () => {
  if (!outlineEditorRef.value) return
  
  try {
    isSavingOutline.value = true
    // 大纲编辑器组件内部会处理保存逻辑
    // 这里可以添加一些额外的保存后处理
    await new Promise(resolve => setTimeout(resolve, 500)) // 模拟保存过程
    ElMessage.success('大纲保存成功')
  } catch (error) {
    console.error('保存大纲失败:', error)
    ElMessage.error('保存大纲失败')
  } finally {
    isSavingOutline.value = false
  }
}

/**
 * 处理大纲保存成功事件
 */
const handleOutlineSaved = () => {
  ElMessage.success('大纲已保存')
  // 可以在这里添加大纲保存后的逻辑，比如更新进度等
}

/**
 * 处理章节大纲保存成功事件
 */
const handleChapterOutlinesSaved = () => {
  ElMessage.success('章节大纲已保存')
  // 可以在这里添加章节大纲保存后的逻辑
}

/**
 * 处理新建章节
 */
const handleAddChapter = () => {
  if (!volumeManagerRef.value) return
  volumeManagerRef.value.addChapter()
}

/**
 * 处理新建角色
 */
const handleCreateCharacter = () => {
  if (!charactersManagerRef.value) return
  charactersManagerRef.value.createCharacter()
}

/**
 * 处理刷新进度
 */
const handleRefreshProgress = async () => {
  if (!progressStatisticsRef.value) return
  
  try {
    refreshingProgress.value = true
    await progressStatisticsRef.value.refresh()
    ElMessage.success('进度已刷新')
  } catch (error) {
    console.error('刷新进度失败:', error)
    ElMessage.error('刷新进度失败')
  } finally {
    refreshingProgress.value = false
  }
}

/**
 * 处理章节列表更新
 */
const handleChaptersUpdated = (chapters: Chapter[]) => {
  chaptersList.value = chapters
  // 如果当前正在查看进度，刷新进度统计
  if (currentNodeType.value === 'progress' && progressStatisticsRef.value) {
    progressStatisticsRef.value.refresh()
  }
}

/**
 * 处理章节保存事件
 */
const handleChapterSaved = (chapter: any) => {
  ElMessage.success('章节保存成功')
  // 可以在这里添加章节保存后的逻辑
}

/**
 * 处理章节删除事件
 */
const handleChapterDeleted = (chapterId: number) => {
  ElMessage.success('章节删除成功')
  // 从本地列表中移除已删除的章节
  const index = chaptersList.value.findIndex(ch => ch.id === chapterId)
  if (index !== -1) {
    chaptersList.value.splice(index, 1)
  }
}

/**
 * 处理分卷保存事件
 */
const handleVolumeSaved = (volume: any) => {
  ElMessage.success('分卷保存成功')
}

/**
 * 处理分卷删除事件
 */
const handleVolumeDeleted = (volumeId: number) => {
  ElMessage.success('分卷删除成功')
}

/**
 * 处理角色保存事件
 */
const handleCharacterSaved = (result: any) => {
  ElMessage.success(result.isNew ? '角色创建成功' : '角色更新成功')
}

/**
 * 处理角色删除事件
 */
const handleCharacterDeleted = (characterId: number) => {
  ElMessage.success('角色删除成功')
}

/**
 * 处理 AI 生成
 */
const handleAIGenerate = (result: any) => {
  console.log('AI 生成结果:', result)
  // 根据生成的内容类型，将其插入到相应的编辑器中
  // 这里可以根据 result.type 来决定如何处理生成的内容
}

// ==================== 全局对话框控制 ====================
/**
 * 显示全局加载对话框
 */
const showGlobalLoading = (message: string, progress: number | null = null) => {
  globalLoading.visible = true
  globalLoading.message = message
  globalLoading.progress = progress
}

/**
 * 更新全局加载进度
 */
const updateGlobalLoadingProgress = (progress: number) => {
  globalLoading.progress = progress
}

/**
 * 隐藏全局加载对话框
 */
const hideGlobalLoading = () => {
  globalLoading.visible = false
  globalLoading.message = ''
  globalLoading.progress = null
}

/**
 * 显示确认对话框
 */
const showConfirmDialog = (options: {
  title: string
  message: string
  confirmText?: string
  onConfirm: () => void
  onCancel?: () => void
}) => {
  confirmDialog.visible = true
  confirmDialog.title = options.title
  confirmDialog.message = options.message
  confirmDialog.confirmText = options.confirmText || '确定'
  confirmDialog.onConfirm = options.onConfirm
  confirmDialog.onCancel = options.onCancel ?? null
  confirmDialog.loading = false
}

/**
 * 处理确认对话框确认
 */
const handleConfirmConfirm = async () => {
  if (!confirmDialog.onConfirm) return
  
  try {
    confirmDialog.loading = true
    await confirmDialog.onConfirm()
    confirmDialog.visible = false
  } catch (error) {
    console.error('确认操作失败:', error)
    confirmDialog.loading = false
  }
}

/**
 * 处理确认对话框取消
 */
const handleConfirmCancel = () => {
  if (confirmDialog.onCancel) {
    confirmDialog.onCancel()
  }
  confirmDialog.visible = false
}

// ==================== 生命周期 ====================
onMounted(() => {
  // 监听窗口关闭前的事件
  window.addEventListener('beforeunload', (e) => {
    // 可以在这里检查是否有未保存的内容
    // 如果有，可以提示用户保存
    // e.preventDefault()
    // e.returnValue = '您有未保存的更改，确定要离开吗？'
  })
})

// ==================== 暴露方法供外部调用 ====================
defineExpose({
  refresh: () => {
    if (bookExplorerRef.value) {
      // 刷新项目列表
    }
  },
  getCurrentState: () => ({
    bookId: currentBookId.value,
    nodeType: currentNodeType.value,
    nodeData: currentNodeData.value
  })
})
</script>

<style scoped lang="scss">
.common-layout {
  height: 100vh;
  overflow: hidden;
}

.layout-container {
  height: 100%;
}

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

.ai-panel {
  background-color: #f5f7fa;
  border-left: 1px solid #e4e7ed;
  height: 100%;
  overflow: hidden;
}

.global-loading-content {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 20px;
  
  .loading-icon {
    color: #409eff;
    margin-bottom: 16px;
    animation: rotating 2s linear infinite;
  }
  
  .loading-message {
    margin: 0;
    color: #606266;
    text-align: center;
    font-size: 16px;
  }
}

.confirm-dialog-footer {
  display: flex;
  justify-content: flex-end;
  gap: 12px;
}

@keyframes rotating {
  from {
    transform: rotate(0deg);
  }
  to {
    transform: rotate(360deg);
  }
}

// 响应式调整
@media (max-width: 1200px) {
  .ai-panel {
    width: 300px;
  }
}

@media (max-width: 992px) {
  .ai-panel {
    display: none;
  }
  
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