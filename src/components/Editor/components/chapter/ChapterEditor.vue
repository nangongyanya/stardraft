<template>
  <div class="chapter-editor-container">
    <!-- 编辑器头部 -->
    <div class="editor-header">
      <div class="header-left">
        <h2 class="editor-title">{{ isEditing ? '编辑章节' : '新增章节' }}</h2>
        <div class="save-status" v-if="hasUnsavedChanges">
          <span class="unsaved-indicator">* 未保存</span>
        </div>
      </div>
      <div class="header-actions">
        <el-button @click="handleCancel">
          <el-icon><Close /></el-icon>
          取消
        </el-button>
        <el-button 
          type="warning" 
          @click="handleCopyContent"
        >
          <el-icon><CopyDocument /></el-icon>
          复制内容
        </el-button>
        <el-button 
          type="success" 
          @click="handleSaveAndClose"
          :loading="isSaving"
        >
          <el-icon><Check /></el-icon>
          保存并关闭
        </el-button>
      </div>
    </div>

    <!-- 编辑器主体 -->
    <div class="editor-body">
      <el-form 
        ref="formRef"
        :model="formModel" 
        :rules="formRules"
        label-width="100px"
        label-position="top"
        class="editor-form"
      >
        <div class="form-section">
          <h3 class="section-title">章节信息</h3>
          <el-row :gutter="20">
            <el-col :span="12">
              <el-form-item label="章节标题" prop="title">
                <el-input 
                  v-model="formModel.title" 
                  placeholder="请输入章节标题"
                  clearable
                  maxlength="100"
                  show-word-limit
                  @input="handleFieldChange"
                />
              </el-form-item>
            </el-col>
            <el-col :span="12">
              <el-form-item label="所属分卷" prop="volumeId">
                <el-select
                  v-model="formModel.volumeId"
                  placeholder="请选择所属分卷"
                  clearable
                  class="full-width"
                  :loading="loadingVolumes"
                  @change="handleFieldChange"
                >
                  <el-option 
                    v-for="volume in volumeOptions" 
                    :key="volume.id" 
                    :label="volume.title" 
                    :value="volume.id"
                  />
                  <el-option label="未分卷" :value="-1" />
                </el-select>
              </el-form-item>
            </el-col>
          </el-row>
        </div>

        <div class="form-section">
          <h3 class="section-title">
            章节大纲
            <span class="section-subtitle">(可选)</span>
          </h3>
          <el-form-item prop="outline">
            <el-input
              v-model="formModel.outline"
              type="textarea"
              :rows="4"
              placeholder="请输入本章节的故事大纲或写作要点..."
              maxlength="2000"
              show-word-limit
              resize="vertical"
              @input="handleFieldChange"
            />
          </el-form-item>
        </div>

        <div class="form-section">
          <h3 class="section-title">
            章节内容
            <span class="word-count">({{ wordCount }} 字)</span>
          </h3>
          <el-form-item prop="content">
            <el-input
              ref="contentInputRef"
              v-model="formModel.content"
              type="textarea"
              :rows="20"
              placeholder="在此撰写章节内容..."
              maxlength="50000"
              show-word-limit
              resize="vertical"
              class="content-textarea"
              @input="handleContentChange"
            />
          </el-form-item>
        </div>
      </el-form>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, watch, nextTick, onUnmounted } from 'vue'
import { ElMessage, ElMessageBox, type FormInstance, type FormRules } from 'element-plus'
import { CopyDocument, Close, Check } from '@element-plus/icons-vue'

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

interface Volume {
  id: number
  title: string
  description?: string
}

interface Props {
  chapter: Chapter
  bookId: number
  volumes: Volume[]
}

interface Emits {
  (e: 'save', chapter: Chapter): void
  (e: 'cancel'): void
  (e: 'back'): void
  (e: 'auto-save', chapter: Chapter): void
}

const props = defineProps<Props>()
const emit = defineEmits<Emits>()

// ==================== 响应式状态 ====================
const formRef = ref<FormInstance>()
const contentInputRef = ref<InstanceType<typeof import('element-plus').ElInput>>()
const isSaving = ref(false)
const loadingVolumes = ref(false)
const wordCount = ref(0)
const hasUnsavedChanges = ref(false)
let autoSaveTimer: number | null = null

const formModel = reactive<Chapter>({
  id: null,
  bookId: null,
  volumeId: undefined,
  title: '',
  outline: '',
  content: '',
  wordCount: 0
})

// ==================== 方法 ====================
const calculateWordCount = (content: string) => {
  wordCount.value = content.length
}

const handleContentChange = (content: string) => {
  calculateWordCount(content)
  handleFieldChange()
}

const handleFieldChange = () => {
  hasUnsavedChanges.value = true
  
  // 自动保存功能
  if (autoSaveTimer) {
    clearTimeout(autoSaveTimer)
  }
  autoSaveTimer = window.setTimeout(() => {
    if (hasUnsavedChanges.value && formModel.id) {
      handleAutoSave()
    }
  }, 3000) // 3秒后自动保存
}

const handleAutoSave = async () => {
  if (!formModel.id || !props.bookId) return
  
  try {
    const chapterToSave: Chapter = {
      ...formModel,
      volumeId: formModel.volumeId === -1 ? undefined : formModel.volumeId,
      wordCount: wordCount.value
    }

    // 调用Electron API保存章节
    const success = await window.electronAPI.updateChapter(formModel.id, {
      title: chapterToSave.title,
      outline: chapterToSave.outline,
      content: chapterToSave.content,
      volume_id: chapterToSave.volumeId,
      word_count: chapterToSave.wordCount
    })
    
    if (success) {
      hasUnsavedChanges.value = false
      emit('auto-save', chapterToSave)
      console.log('章节已自动保存')
    }
  } catch (error) {
    console.error('自动保存失败:', error)
  }
}

const handleSave = async () => {
  if (!formRef.value) return

  try {
    const valid = await formRef.value.validate()
    if (!valid) return

    isSaving.value = true

    const chapterToSave: Chapter = {
      ...formModel,
      volumeId: formModel.volumeId === -1 ? undefined : formModel.volumeId,
      wordCount: wordCount.value
    }

    emit('save', chapterToSave)
    hasUnsavedChanges.value = false
    
    // 清除自动保存定时器
    if (autoSaveTimer) {
      clearTimeout(autoSaveTimer)
      autoSaveTimer = null
    }
  } catch (error) {
    console.error('表单验证失败:', error)
    ElMessage.warning('请检查表单数据')
  } finally {
    isSaving.value = false
  }
}

const handleSaveAndClose = async () => {
  await handleSave()
  emit('back')
}

const handleCancel = () => {
  emit('cancel')
  emit('back')
}

const handleCopyContent = async () => {
  try {
    let copyContent = formModel.content
    
    // 使用Clipboard API复制内容
    await navigator.clipboard.writeText(copyContent)
    
    ElMessage.success('章节内容已复制到剪贴板')
  } catch (error) {
    console.error('复制失败:', error)
  }
}

// ==================== 计算属性 ====================
const isEditing = computed(() => !!formModel.id)
const volumeOptions = computed(() => props.volumes)

// ==================== 表单验证规则 ====================
const formRules: FormRules = {
  title: [
    { required: true, message: '请输入章节标题', trigger: 'blur' },
    { min: 1, max: 100, message: '长度在 1 到 100 个字符', trigger: 'blur' }
  ],
  content: [
    { max: 50000, message: '内容不能超过 50000 字符', trigger: 'blur' }
  ]
}

// ==================== 监听与初始化 ====================
watch(() => props.chapter, (newChapter) => {
  // 安全处理volumeId，确保不是null，将-1转换为undefined
  let safeVolumeId = newChapter.volumeId;
  if (safeVolumeId === null || safeVolumeId === -1) {
    safeVolumeId = undefined;
  }
  
  Object.assign(formModel, { 
    ...newChapter,
    volumeId: safeVolumeId
  })
  
  calculateWordCount(newChapter.content)
  hasUnsavedChanges.value = false
}, { deep: true, immediate: true })

// 组件卸载时清除定时器
onUnmounted(() => {
  if (autoSaveTimer) {
    clearTimeout(autoSaveTimer)
    autoSaveTimer = null
  }
})

const handleInsertText = (text: string) => {
  const textarea = contentInputRef.value?.$el?.querySelector('textarea')
  if (!textarea) return

  const start = textarea.selectionStart
  const end = textarea.selectionEnd
  const currentContent = formModel.content
  
  let newContent = ''
  let newCursorPos = start + text.length

  if (text === '**' || text === '*') {
    // 对于粗体和斜体，如果有选中文本，则包裹选中文本
    if (start !== end) {
      const selectedText = currentContent.substring(start, end)
      newContent = currentContent.substring(0, start) + text + selectedText + text + currentContent.substring(end)
      newCursorPos = end + text.length * 2
    } else {
      newContent = currentContent.substring(0, start) + text + text + currentContent.substring(start)
      newCursorPos = start + text.length
    }
  } else {
    newContent = currentContent.substring(0, start) + text + currentContent.substring(start)
  }

  formModel.content = newContent
  handleFieldChange()

  nextTick(() => {
    if (textarea) {
      textarea.focus()
      textarea.setSelectionRange(newCursorPos, newCursorPos)
    }
  })
}

// 暴露方法供父组件调用
defineExpose({
  focus: () => {
    nextTick(() => {
      contentInputRef.value?.focus()
    })
  },
  triggerAutoSave: handleAutoSave
})
</script>

<style scoped lang="scss">
.chapter-editor-container {
  height: 100%;
  display: flex;
  flex-direction: column;
  background: #fff;
  border-radius: 8px;
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.1);
  overflow: hidden;
}

.editor-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 16px 24px;
  background: #f8f9fa;
  border-bottom: 1px solid #e4e7ed;
  
  .header-left {
    display: flex;
    align-items: center;
    gap: 16px;
    
    .editor-title {
      margin: 0;
      font-size: 18px;
      font-weight: 600;
      color: #303133;
    }
    
    .save-status {
      .unsaved-indicator {
        color: #e6a23c;
        font-size: 14px;
        font-weight: 500;
      }
    }
  }
  
  .header-actions {
    display: flex;
    gap: 8px;
  }
}

.editor-body {
  flex: 1;
  overflow-y: auto;
  padding: 24px;
}

.editor-form {
  height: 100%;
  display: flex;
  flex-direction: column;
}

.form-section {
  margin-bottom: 24px;
  
  &:last-child {
    flex: 1;
    margin-bottom: 0;
  }
}

.section-title {
  font-size: 16px;
  font-weight: 600;
  color: #303133;
  margin: 0 0 16px 0;
  padding-bottom: 8px;
  border-bottom: 1px solid #e4e7ed;
  
  .section-subtitle {
    font-size: 14px;
    color: #909399;
    margin-left: 8px;
  }
  
  .word-count {
    font-size: 14px;
    color: #409eff;
    margin-left: 12px;
  }
}

.full-width {
  width: 100%;
}

.content-textarea {
  :deep(textarea) {
    font-family: 'Monaco', 'Menlo', 'Ubuntu Mono', 'Consolas', monospace;
    font-size: 14px;
    line-height: 1.6;
  }
}

// 响应式调整
@media (max-width: 768px) {
  .editor-header {
    flex-direction: column;
    align-items: flex-start;
    gap: 16px;
    
    .header-actions {
      width: 100%;
      justify-content: flex-end;
    }
  }
  
  .editor-body {
    padding: 16px;
  }
}
</style>