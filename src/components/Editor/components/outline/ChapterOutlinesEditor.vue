<template>
  <div class="chapter-outlines-editor-wrapper">
    <div class="markdown-editor">
      <div class="editor-toolbar">
        <el-button-group>
          <el-button size="small" @click="handleInsertText('## ')">大章节</el-button>
          <el-button size="small" @click="handleInsertText('### ')">小章节</el-button>
          <el-button size="small" @click="handleInsertText('- 角色：')">角色</el-button>
          <el-button size="small" @click="handleInsertText('- 地点：')">地点</el-button>
          <el-button size="small" @click="handleInsertText('- 事件：')">事件</el-button>
          <el-button size="small" @click="handleInsertText('- 冲突：')">冲突</el-button>
          <el-button size="small" @click="handleInsertText('- 解决：')">解决</el-button>
          <el-button size="small" @click="handleInsertText('- 伏笔：')">伏笔</el-button>
        </el-button-group>
        <div class="right-toolbar">
          <div class="text-info">
            <span v-if="hasUnsavedChanges" class="unsaved-indicator">* 未保存</span>
          </div>
          <el-button-group class="action-buttons">
            <el-button size="small" type="warning" @click="handleCopyAll">
              <el-icon><CopyDocument /></el-icon> 复制
            </el-button>
            <el-button size="small" type="danger" @click="handleClearAll">
              <el-icon><Delete /></el-icon> 清空
            </el-button>
            <el-button size="small" type="success" @click="handleSave" :loading="isSaving">
              <el-icon><Check /></el-icon> {{ isSaving ? '保存中...' : '保存' }}
            </el-button>
          </el-button-group>
        </div>
      </div>
      <el-input
        ref="textareaRef"
        v-model="outlineContent"
        type="textarea"
        :rows="25"
        placeholder="请输入章节大纲内容..."
        class="outline-textarea"
        @input="handleContentChange"
        @contextmenu.prevent="handleRightClick"
      />
    </div>
    
    <!-- 右键菜单 -->
    <div 
      v-show="contextMenuVisible" 
      ref="contextMenuRef"
      class="context-menu"
      :style="{ left: contextMenuPosition.x + 'px', top: contextMenuPosition.y + 'px' }"
    >
      <div 
        class="context-menu-item" 
        @click="handleAddChapterFromSelection"
      >
        <el-icon><Plus /></el-icon>
        <span>添加章节</span>
      </div>
      <div 
        class="context-menu-item" 
        @click="handleAddChapterOutlineFromSelection"
      >
        <el-icon><Document /></el-icon>
        <span>添加大纲</span>
      </div>
    </div>

    <!-- 添加章节弹窗 -->
    <el-dialog
      v-model="addChapterDialogVisible"
      title="添加章节"
      width="500px"
    >
      <el-form 
        ref="chapterFormRef"
        :model="newChapterForm" 
        :rules="chapterFormRules"
        label-width="80px"
      >
        <el-form-item label="章节标题" prop="title">
          <el-input 
            v-model="newChapterForm.title" 
            placeholder="请输入章节标题"
            maxlength="100"
            show-word-limit
          />
        </el-form-item>
        <el-form-item label="选择分卷" prop="volumeId">
          <el-select 
            v-model="newChapterForm.volumeId" 
            placeholder="请选择分卷"
            style="width: 100%"
          >
            <el-option
              v-for="volume in volumes"
              :key="volume.id"
              :label="volume.title"
              :value="volume.id"
            />
          </el-select>
        </el-form-item>
      </el-form>
      <template #footer>
        <div class="dialog-footer">
          <el-button @click="addChapterDialogVisible = false">取消</el-button>
          <el-button 
            type="primary" 
            @click="handleCreateChapter"
            :loading="isCreatingChapter"
          >
            创建章节
          </el-button>
        </div>
      </template>
    </el-dialog>

    <!-- 添加大纲弹窗 -->
    <el-dialog
      v-model="addChapterOutlineDialogVisible"
      title="添加大纲"
      width="500px"
    >
      <el-form 
        ref="chapterOutlineFormRef"
        :model="newChapterForm" 
        :rules="chapterOutlineFormRules"
        label-width="80px"
      >
        <el-form-item label="选择分卷" prop="volumeId">
          <el-select 
            v-model="newChapterForm.volumeId" 
            placeholder="请选择分卷"
            style="width: 100%"
            @change="handleVolumeChange"
          >
            <el-option
              v-for="volume in volumes"
              :key="volume.id"
              :label="volume.title"
              :value="volume.id"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="选择章节" prop="id">
          <el-select 
            v-model="newChapterForm.id" 
            placeholder="请选择章节"
            style="width: 100%"
          >
            <el-option
              v-for="volume in chapters"
              :key="volume.id"
              :label="volume.title"
              :value="volume.id"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="大纲内容" prop="outline">
          <el-input
            v-model="newChapterForm.outline"
            type="textarea"
            :rows="5"
            placeholder="请输入大纲内容"
            resize="none"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <div class="dialog-footer">
          <el-button @click="addChapterDialogVisible = false">取消</el-button>
          <el-button 
            type="primary" 
            @click="handleCreateChapterOutline"
            :loading="isCreatingChapterOutline"
          >
            创建大纲
          </el-button>
        </div>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, watch, nextTick } from 'vue'
import { ElMessage, ElInput, ElMessageBox, ElForm } from 'element-plus'
import { Check, CopyDocument, Delete, Plus, Document } from '@element-plus/icons-vue'

interface Props {
  bookId: number
}

interface Volume {
  id: number
  bookId: number
  title: string
  description: string
  created_at?: string
  updated_at?: string
}

interface Emits {
  (e: 'chapter-created', chapterId: number): void
}

const props = defineProps<Props>()
const emit = defineEmits<Emits>()
const textareaRef = ref<InstanceType<typeof ElInput> | null>(null)
const outlineContent = ref<string>('')
const isSaving = ref<boolean>(false)
const hasUnsavedChanges = ref<boolean>(false)
let autoSaveTimer: number | null = null

// 右键菜单相关
const contextMenuVisible = ref<boolean>(false)
const contextMenuPosition = ref({ x: 0, y: 0 })
const contextMenuRef = ref<HTMLElement | null>(null)
const selectedText = ref<string>('')

// 添加章节弹窗相关
const addChapterDialogVisible = ref<boolean>(false)
const addChapterOutlineDialogVisible = ref<boolean>(false)
const isCreatingChapter = ref<boolean>(false)
const isCreatingChapterOutline = ref<boolean>(false)
const chapterFormRef = ref<InstanceType<typeof ElForm> | null>(null)
const chapterOutlineFormRef = ref<InstanceType<typeof ElForm> | null>(null)
const volumes = ref<Volume[]>([])
const chapters = ref<Volume[]>([])

// 表单数据
const newChapterForm = ref({
  id: null as number | null,
  title: '',
  volumeId: null as number | null,
  bookId: props.bookId,
  outline: ''
})

// 表单验证规则
const chapterFormRules = {
  title: [
    { required: true, message: '请输入章节标题', trigger: 'blur' },
    { min: 1, max: 100, message: '长度在 1 到 100 个字符', trigger: 'blur' }
  ],
  volumeId: [
    { required: true, message: '请选择分卷', trigger: 'change' }
  ]
}
const chapterOutlineFormRules = {
  id: [
    { required: true, message: '请选择章节标题', trigger: 'change' }
  ],
  volumeId: [
    { required: true, message: '请选择分卷', trigger: 'change' }
  ],
  outline: [
    { required: true, message: '请输入章节大纲', trigger: 'blur' },
    { min: 1, max: 2000, message: '长度在 1 到 2000 个字符', trigger: 'blur' }
  ]
}

// 加载指定分卷下的章节
const loadChaptersByVolume = async (volumeId: number | null): Promise<void> => {
  try {
    if (!volumeId || !props.bookId) {
      chapters.value = []
      return
    }
    
    const chapterList = await window.electronAPI.getChaptersByVolumeId(volumeId)
    chapters.value = chapterList || []
  } catch (error) {
    console.error('加载章节列表失败:', error)
    ElMessage.error('加载章节列表失败')
    chapters.value = []
  }
}

const handleVolumeChange = async (volumeId: number | null): Promise<void> => {
  // 重置章节选择
  newChapterForm.value.id = null
  newChapterForm.value.title = ''
  
  // 加载该分卷下的章节
  await loadChaptersByVolume(volumeId)
}

const loadOutline = async (): Promise<void> => {
  try {
    if (!props.bookId) {
      ElMessage.warning('缺少书籍ID')
      return
    }
    
    // 使用章节大纲表来加载数据
    const outline = await window.electronAPI.getChapterOutlineByBookId(props.bookId)
    outlineContent.value = outline?.content || ''
    hasUnsavedChanges.value = false

    // 获取书籍分卷
    volumes.value = await window.electronAPI.getVolumesByBookId(props.bookId)
  } catch (error) {
    console.error('加载章节大纲失败:', error)
    ElMessage.error('加载章节大纲失败，请重试')
  }
}

const handleInsertText = async (text: string): Promise<void> => {
  const textarea = textareaRef.value?.$el?.querySelector('textarea')
  
  if (!textarea) {
    outlineContent.value += text
    return
  }

  const start = textarea.selectionStart
  const end = textarea.selectionEnd
  const currentValue = outlineContent.value
  
  outlineContent.value = 
    currentValue.substring(0, start) + 
    text + 
    currentValue.substring(end)
  
  await nextTick()
  textarea.focus()
  const newPosition = start + text.length
  textarea.setSelectionRange(newPosition, newPosition)
  
  handleContentChange()
}

const handleRightClick = (event: MouseEvent): void => {
  const textarea = textareaRef.value?.$el?.querySelector('textarea')
  if (!textarea) return

  // 获取选中的文本
  const selection = window.getSelection()
  if (selection && selection.toString().trim()) {
    selectedText.value = selection.toString().trim()
    
    // 显示右键菜单
    contextMenuPosition.value = { 
      x: event.clientX, 
      y: event.clientY 
    }
    contextMenuVisible.value = true
    
    // 点击其他地方隐藏菜单
    setTimeout(() => {
      document.addEventListener('click', hideContextMenu)
    }, 0)
  }
}

const hideContextMenu = (): void => {
  contextMenuVisible.value = false
  document.removeEventListener('click', hideContextMenu)
}

const handleAddChapterFromSelection = (): void => {
  if (!selectedText.value) return
  
  // 使用选中的文本作为章节标题
  newChapterForm.value.title = selectedText.value
  newChapterForm.value.outline = ''
  addChapterDialogVisible.value = true

  // 隐藏右键菜单
  hideContextMenu()
}

const handleAddChapterOutlineFromSelection = (): void => {
  if (!selectedText.value) return
  
  // 使用选中的文本作为章节大纲
  newChapterForm.value.outline = selectedText.value
  
  // 重置表单状态
  newChapterForm.value.id = null
  newChapterForm.value.title = ''
  newChapterForm.value.volumeId = null
  chapters.value = []
  
  addChapterOutlineDialogVisible.value = true

  // 隐藏右键菜单
  hideContextMenu()
}

const handleCreateChapter = async (): Promise<void> => {
  if (!chapterFormRef.value) return

  try {
    const valid = await chapterFormRef.value.validate()
    if (!valid) return

    isCreatingChapter.value = true

    try {
      const newChapter = {
        book_id: props.bookId,
        volume_id: newChapterForm.value.volumeId,
        title: newChapterForm.value.title,
        content: '',
        word_count: 0
      }
      
      const chapterId = await window.electronAPI.createChapter(newChapter)
      
      if (chapterId > 0) {
        ElMessage.success('章节创建成功')
        addChapterDialogVisible.value = false
        
        // 清空表单
        newChapterForm.value.title = ''
        newChapterForm.value.volumeId = null
        newChapterForm.value.outline = ''
        
        // 发射事件通知父组件
        emit('chapter-created', chapterId)
      } else {
        ElMessage.error('章节创建失败')
      }
    } catch (error) {
      console.error('创建章节失败:', error)
      ElMessage.error('章节创建失败')
    }
  } catch (error) {
    console.error('表单验证失败:', error)
    ElMessage.warning('请检查表单数据')
  } finally {
    isCreatingChapter.value = false
  }
}

const handleCreateChapterOutline = async (): Promise<void> => {
  if (!chapterOutlineFormRef.value) return

  try {
    const valid = await chapterOutlineFormRef.value.validate()
    if (!valid) return

    isCreatingChapterOutline.value = true

    try {
      // 检查是否是更新现有章节还是创建新章节
      if (newChapterForm.value.id !== null) {
        // 更新现有章节
        const updatedChapter = {
          outline: newChapterForm.value.outline,
        }
        
        // 使用类型断言确保id不为null
        const chapterId = newChapterForm.value.id as number
        const success = await window.electronAPI.updateChapter(chapterId, updatedChapter)
        
        if (success) {
          ElMessage.success('章节大纲更新成功')
          addChapterOutlineDialogVisible.value = false
          
          // 清空表单
          newChapterForm.value.id = null
          newChapterForm.value.title = ''
          newChapterForm.value.volumeId = null
          newChapterForm.value.outline = ''
        } else {
          ElMessage.error('章节大纲更新失败')
        }
      } else {
        // 创建新章节
        const newChapter = {
          book_id: props.bookId,
          volume_id: newChapterForm.value.volumeId,
          title: newChapterForm.value.title,
          outline: newChapterForm.value.outline,
          content: '',
          word_count: 0
        }
        
        const chapterId = await window.electronAPI.createChapter(newChapter)
        
        if (chapterId > 0) {
          ElMessage.success('章节创建成功')
          addChapterOutlineDialogVisible.value = false
          
          // 清空表单
          newChapterForm.value.id = null
          newChapterForm.value.title = ''
          newChapterForm.value.volumeId = null
          newChapterForm.value.outline = ''
          
          // 发射事件通知父组件
          emit('chapter-created', chapterId)
        } else {
          ElMessage.error('章节创建失败')
        }
      }
    } catch (error) {
      console.error('创建/更新章节失败:', error)
      ElMessage.error('操作失败')
    }
  } catch (error) {
    console.error('表单验证失败:', error)
    ElMessage.warning('请检查表单数据')
  } finally {
    isCreatingChapterOutline.value = false
  }
}

const handleContentChange = (): void => {
  hasUnsavedChanges.value = true
  
  // 自动保存功能（可选）
  if (autoSaveTimer) {
    clearTimeout(autoSaveTimer)
  }
  autoSaveTimer = window.setTimeout(() => {
    if (hasUnsavedChanges.value) {
      handleAutoSave()
    }
  }, 3000) // 3秒后自动保存
}

const handleCopyAll = async (): Promise<void> => {
  try {
    await navigator.clipboard.writeText(outlineContent.value)
    ElMessage.success('章节大纲内容已复制到剪贴板')
  } catch (error) {
    console.error('复制失败:', error)
    ElMessage.error('复制失败，请手动复制')
  }
}

const handleClearAll = async (): Promise<void> => {
  try {
    await ElMessageBox.confirm(
      '确定要清空所有章节大纲内容吗？此操作不可恢复。',
      '清空确认',
      {
        confirmButtonText: '确定',
        cancelButtonText: '取消',
        type: 'warning'
      }
    )
    
    outlineContent.value = ''
    hasUnsavedChanges.value = true
    ElMessage.success('章节大纲内容已清空')
  } catch (error) {
    if (error !== 'cancel') {
      console.error('清空操作失败:', error)
      ElMessage.error('清空操作失败')
    }
  }
}

const handleAutoSave = async (): Promise<void> => {
  if (!props.bookId) return
  
  try {
    // 使用全局章节大纲更新方法
    const success = await window.electronAPI.updateChapterOutline(props.bookId, outlineContent.value)
    if (success) {
      hasUnsavedChanges.value = false
      console.log('章节大纲已自动保存')
    }
  } catch (error) {
    console.error('自动保存失败:', error)
  }
}

const handleSave = async (): Promise<void> => {
  if (!props.bookId) {
    ElMessage.error('缺少书籍ID，无法保存')
    return
  }

  if (!hasUnsavedChanges.value) {
    ElMessage.info('没有需要保存的更改')
    return
  }

  isSaving.value = true
  
  try {
    // 使用全局章节大纲保存方法
    const success = await window.electronAPI.updateChapterOutline(props.bookId, outlineContent.value)
    if (success) {
      ElMessage.success('章节大纲保存成功')
      hasUnsavedChanges.value = false
    } else {
      ElMessage.error('章节大纲保存失败')
    }
  } catch (error) {
    console.error('保存章节大纲失败:', error)
    ElMessage.error('章节大纲保存失败，请重试')
  } finally {
    isSaving.value = false
  }
}

// 监听 bookId 变化重新加载大纲
watch(() => props.bookId, () => {
  if (props.bookId) {
    loadOutline()
  }
}, { immediate: true })

onMounted(() => {
  if (props.bookId) {
    loadOutline()
  }
  
  // 监听页面卸载前是否有未保存的更改
  window.addEventListener('beforeunload', (e) => {
    if (hasUnsavedChanges.value) {
      e.preventDefault()
      e.returnValue = '您有未保存的更改，确定要离开吗？'
    }
  })
})
</script>

<style scoped lang="scss">
.chapter-outlines-editor-wrapper {
  width: 100%;
  height: 100%;
  position: relative;
}

.markdown-editor {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
}

.editor-toolbar {
  margin-bottom: 12px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-shrink: 0;
  
  .right-toolbar {
    display: flex;
    align-items: center;
    gap: 16px;
    
    .text-info {
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      font-size: 12px;
      color: #6c757d;
      
      .unsaved-indicator {
        color: #f56c6c;
        font-weight: 500;
      }
    }
  }
}

.action-buttons {
  margin-left: 10px;
}

.outline-textarea {
  flex: 1;
  min-height: 0;
  
  :deep(.el-textarea__inner) {
    font-family: 'Monaco', 'Menlo', 'Consolas', monospace;
    line-height: 1.6;
    resize: none;
    user-select: text;
    -webkit-user-select: text;
    -moz-user-select: text;
    -ms-user-select: text;
  }
}

// 右键菜单样式
.context-menu {
  position: fixed;
  z-index: 9999;
  background: white;
  border: 1px solid #e4e7ed;
  border-radius: 4px;
  box-shadow: 0 2px 12px 0 rgba(0, 0, 0, 0.1);
  min-width: 150px;
  padding: 4px 0;
}

.context-menu-item {
  display: flex;
  align-items: center;
  padding: 8px 16px;
  font-size: 14px;
  color: #606266;
  cursor: pointer;
  transition: background-color 0.2s;
  
  &:hover {
    background-color: #f5f5f5;
  }
  
  .el-icon {
    margin-right: 8px;
    font-size: 16px;
  }
}

// 弹窗底部按钮样式
.dialog-footer {
  display: flex;
  justify-content: flex-end;
  gap: 12px;
}
</style>