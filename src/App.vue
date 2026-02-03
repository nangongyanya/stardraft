<template>
  <div class="common-layout">
    <el-container class="layout-container">
      <!-- 左侧：项目资源管理器 -->
      <div class="explorer-container" :class="{ 'collapsed': !explorerVisible }">
        <BookExplorer 
          @node-click="handleNodeClick"
          ref="bookExplorerRef"
        />
        
        <!-- 折叠/展开控制条 -->
        <div class="collapse-control" @click="toggleExplorer">
          <el-icon class="collapse-icon" :class="{ 'collapsed': !explorerVisible }">
            <ArrowRight v-if="explorerVisible" />
            <ArrowLeft v-else />
          </el-icon>
        </div>
      </div>
      
      <!-- 中央：主编辑区域（已提取为组件） -->
      <MainEditor
        :book-id="currentBookId"
        :book-info="currentBook"
        :current-node="currentNodeData"
        :chapters-list="chaptersList"
        :ai-panel-visible="aiPanelVisible" 
        @add-chapter="handleAddChapter"
        @create-character="handleCreateCharacter"
        @refresh-progress="handleRefreshProgress"
        @save-outline="handleSaveOutline"
        @outline-saved="handleOutlineSaved"
        @chapter-outlines-saved="handleChapterOutlinesSaved"
        @character-saved="handleCharacterSaved"
        @character-deleted="handleCharacterDeleted"
        @chapters-updated="handleChaptersUpdated"
        @chapter-saved="handleChapterSaved"
        @chapter-deleted="handleChapterDeleted"
        @volume-saved="handleVolumeSaved"
        @volume-deleted="handleVolumeDeleted"
        @toggle-ai-panel="toggleAIPanel"
        @book-change="handleBookChange"
        @node-type-change="handleNodeTypeChange"
        ref="mainEditorRef"
      />
    
      <!-- 右侧：AI 创作助手面板 -->
      <AIAssistantPanel
        v-show="aiPanelVisible"
        :book-id="currentBookId"
        :current-node-type="currentNodeType"
        :current-node-data="currentNodeData"
        @generate="handleAIGenerate"
        ref="aiAssistantRef"
      />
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
import { ref, reactive, onMounted, onUnmounted } from 'vue'
import { ElMessage } from 'element-plus'
import { Loading, ArrowLeft, ArrowRight } from '@element-plus/icons-vue'

// 组件导入
import BookExplorer from './components/Explorer/BookExplorer.vue'
import MainEditor from './components/Editor/MainEditor.vue'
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
  volumeId: number | null | undefined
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
const currentBookId = ref<number>(0)
const currentBook = ref<Book | null>(null)
const explorerVisible = ref<boolean>(true) // 项目资源管理器可见状态

// 组件引用
const bookExplorerRef = ref<InstanceType<typeof BookExplorer>>()
const mainEditorRef = ref<InstanceType<typeof MainEditor>>()
const aiAssistantRef = ref<InstanceType<typeof AIAssistantPanel>>()

// 数据状态
const chaptersList = ref<Chapter[]>([])
// AI面板显示状态
const aiPanelVisible = ref(false) // 默认隐藏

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

// ==================== 方法 ====================
/**
 * 处理节点点击事件
 */
const handleNodeClick = async (data: TreeNode) => {
  try {
    showGlobalLoading('正在加载数据...')
    
    // 更新当前节点信息
    currentNodeData.value = data
    currentNodeType.value = data.type

    console.log('点击节点:', data)
    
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
  // 主编辑器组件内部会处理保存逻辑
  // 这里可以添加一些额外的保存后处理
  await new Promise(resolve => setTimeout(resolve, 500)) // 模拟保存过程
}

/**
 * 处理大纲保存成功事件
 */
const handleOutlineSaved = () => {
  ElMessage.success('大纲已保存')
}

/**
 * 处理章节大纲保存成功事件
 */
const handleChapterOutlinesSaved = () => {
  ElMessage.success('章节大纲已保存')
}

/**
 * 处理新建章节
 */
const handleAddChapter = () => {
  // 主编辑器组件内部会处理
  ElMessage.info('开始新建章节')
}

/**
 * 处理新建角色
 */
const handleCreateCharacter = () => {
  // 主编辑器组件内部会处理
  ElMessage.info('开始新建角色')
}

/**
 * 处理章节列表更新
 */
const handleChaptersUpdated = (chapters: Chapter[]) => {
  chaptersList.value = chapters
}

/**
 * 处理章节保存事件
 */
const handleChapterSaved = (chapter: any) => {
  // ElMessage.success('章节保存成功')
  // 刷新AI助手面板中的章节列表
  if (aiAssistantRef.value && typeof aiAssistantRef.value.refreshChapterList === 'function') {
    aiAssistantRef.value.refreshChapterList()
  }
}

/**
 * 处理章节删除事件
 */
const handleChapterDeleted = (chapterId: number) => {
  // ElMessage.success('章节删除成功')
  // 从本地列表中移除已删除的章节
  const index = chaptersList.value.findIndex(ch => ch.id === chapterId)
  if (index !== -1) {
    chaptersList.value.splice(index, 1)
  }
  // 刷新AI助手面板中的章节列表
  if (aiAssistantRef.value && typeof aiAssistantRef.value.refreshChapterList === 'function') {
    aiAssistantRef.value.refreshChapterList()
  }
}

/**
 * 处理分卷保存事件
 */
const handleVolumeSaved = (volume: any) => {
  // ElMessage.success('分卷保存成功')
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
  // ElMessage.success(result.isNew ? '角色创建成功' : '角色更新成功')
  // 刷新AI助手面板中的角色列表
  if (aiAssistantRef.value && typeof aiAssistantRef.value.refreshChapterList === 'function') {
    aiAssistantRef.value.refreshChapterList()
  }
}

/**
 * 处理角色删除事件
 */
const handleCharacterDeleted = (characterId: number) => {
  // ElMessage.success('角色删除成功')
  // 刷新AI助手面板中的角色列表
  if (aiAssistantRef.value && typeof aiAssistantRef.value.refreshChapterList === 'function') {
    aiAssistantRef.value.refreshChapterList()
  }
}

/**
 * 处理 AI 生成
 */
const handleAIGenerate = (result: any) => {
  console.log('AI 生成结果:', result)
  
  // 根据生成的内容类型，将其插入到相应的编辑器中
  const aiResult = result as AIGenerateResult
  
  // 通知主编辑器应用 AI 生成的内容
  if (mainEditorRef.value) {
    // 这里可以根据需要调用主编辑器的方法来处理 AI 生成的内容
    ElMessage.success(`AI 生成完成：${aiResult.title}`)
    
    // 可以在这里添加逻辑，将 AI 生成的内容应用到当前编辑器
    // 例如：mainEditorRef.value.applyAIContent(aiResult)
  }
}

/**
 * 切换项目资源管理器显示状态
 */
const toggleExplorer = () => {
  explorerVisible.value = !explorerVisible.value
}

/**
 * 切换AI面板显示状态
 */
const toggleAIPanel = () => {
  aiPanelVisible.value = !aiPanelVisible.value
}

/**
 * 处理书籍选择变化
 */
const handleBookChange = async (bookId: number) => {
  try {
    showGlobalLoading('正在切换书籍...')
    
    // 更新当前书籍ID
    currentBookId.value = bookId
    
    // 加载新的书籍信息
    await loadBookInfo(bookId)
    
    // 查找对应的书籍节点并更新当前节点数据
    const books = await window.electronAPI.getBooks()
    const selectedBook = books.find((b: any) => b.id === bookId)
    
    if (selectedBook) {
      // 保持当前的节点类型，只更新书籍相关信息
      const currentType = currentNodeType.value || 'outline' // 如果没有当前类型，默认为outline
      
      currentNodeData.value = {
        id: `${currentType}-${bookId}`,
        label: selectedBook.name,
        type: currentType as any
      }
      // 不再强制设置currentNodeType为'book'，保持原来的类型
    }
    
    hideGlobalLoading()
    // ElMessage.success(`已切换到书籍: ${selectedBook?.name || '未知书籍'}`)
  } catch (error) {
    console.error('切换书籍失败:', error)
    hideGlobalLoading()
    ElMessage.error('切换书籍失败')
  }
}

/**
 * 处理节点类型选择变化
 */
const handleNodeTypeChange = async (nodeType: string) => {
  try {
    showGlobalLoading('正在切换编辑内容...')
    
    // 更新当前节点类型
    currentNodeType.value = nodeType
    
    // 构造新的节点数据
    const typeLabels: Record<string, string> = {
      'outline': '故事大纲',
      'chapter_outlines': '章节大纲',
      'characters': '人物角色',
      'chapters': '章节管理',
      'progress': '项目进度'
    }
    
    const nodeLabel = typeLabels[nodeType] || '未知内容'
    
    // 创建节点数据（使用当前书籍ID）
    currentNodeData.value = {
      id: `${nodeType}-${currentBookId.value}`,
      label: nodeLabel,
      type: nodeType as any
    }
    
    // 如果是大纲类型，加载对应的大纲数据
    if (nodeType === 'outline') {
      // 可以在这里添加加载大纲数据的逻辑
    }
    
    hideGlobalLoading()
    // ElMessage.success(`已切换到: ${nodeLabel}`)
  } catch (error) {
    console.error('切换节点类型失败:', error)
    hideGlobalLoading()
    ElMessage.error('切换编辑内容失败')
  }
}

/**
 * 处理刷新进度
 */
const handleRefreshProgress = async () => {
  // try {
  //   showGlobalLoading('正在刷新进度...')
  //   // 这里可以添加具体的刷新逻辑
  //   await new Promise(resolve => setTimeout(resolve, 1000)) // 模拟刷新过程
  //   hideGlobalLoading()
  //   ElMessage.success('进度刷新完成')
  // } catch (error) {
  //   console.error('刷新进度失败:', error)
  //   hideGlobalLoading()
  //   ElMessage.error('刷新进度失败')
  // }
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
 * 隐藏全局加载对话框
 */
const hideGlobalLoading = () => {
  globalLoading.visible = false
  globalLoading.message = ''
  globalLoading.progress = null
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

// ==================== 类型定义 ====================
interface AIGenerateResult {
  id: string
  type: string
  content: string
  title: string
  wordCount: number
  createdAt: string
  mode: 'content' | 'prompt'
  params?: Record<string, any>
}

// ==================== 生命周期 ====================
// 添加键盘快捷键支持
const handleKeydown = (e: KeyboardEvent) => {
  // Ctrl+Shift+A 切换AI面板
  if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'a') {
    e.preventDefault()
    toggleAIPanel()
  }
}

onMounted(() => {
  window.addEventListener('keydown', handleKeydown)

  // 监听窗口关闭前的事件
  window.addEventListener('beforeunload', (e) => {
    // 可以在这里检查是否有未保存的内容
    // 如果有，可以提示用户保存
    // e.preventDefault()
    // e.returnValue = '您有未保存的更改，确定要离开吗？'
  })
})

onUnmounted(() => {
  window.removeEventListener('keydown', handleKeydown)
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
  box-sizing: border-box;
}

.layout-container {
  height: 100%;
  box-sizing: border-box;
  min-height: 0; /* 重要：修复弹性盒子高度计算 */
  display: flex;
}

/* 项目资源管理器容器 */
.explorer-container {
  position: relative;
  width: 200px;
  min-width: 200px;
  transition: all 0.3s ease;
  display: flex;
  
  &.collapsed {
    width: 0px;
    min-width: 0px;
    
    :deep(.sidebar) {
      opacity: 0;
      pointer-events: none;
    }
  }
}

/* 折叠控制条 */
.collapse-control {
  position: absolute;
  top: 50%;
  right: -10px;
  transform: translateY(-50%);
  width: 10px;
  height: 80px;
  background: #ffffff;
  border: 1px solid #dcdfe6;
  border-radius: 0 20px 20px 0;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 2px 0 8px rgba(0, 0, 0, 0.1);
  z-index: 100;
  transition: all 0.3s ease;
  
  &:hover {
    background: #f5f7fa;
    border-color: #409eff;
    
    .collapse-icon {
      color: #409eff;
      transform: scale(1.1);
    }
  }
  
  .collapse-icon {
    font-size: 16px;
    color: #909399;
    transition: all 0.3s ease;
    
    &.collapsed {
      transform: rotate(180deg);
    }
  }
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

/* 响应式调整 */
@media (max-width: 768px) {
  .explorer-container {
    width: 240px;
    min-width: 240px;
    
    &.collapsed {
      width: 30px;
      min-width: 30px;
    }
  }
  
  .collapse-control {
    right: -15px;
    width: 30px;
    height: 60px;
    
    .collapse-icon {
      font-size: 14px;
    }
  }
}
</style>