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
        <!-- 章节基本信息 section -->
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

        <!-- 章节大纲 section -->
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

        <!-- 章节内容 section -->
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
// ============================================================================
// 导入依赖模块
// ============================================================================

import { ref, reactive, computed, watch, nextTick, onUnmounted } from 'vue'
import { ElMessage, ElMessageBox, type FormInstance, type FormRules } from 'element-plus'
import { CopyDocument, Close, Check } from '@element-plus/icons-vue'
import type { Volume, Chapter } from '@/types/chapter'

// ============================================================================
// 类型定义
// ============================================================================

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

// ============================================================================
// Props 和 Emits 定义
// ============================================================================

const props = defineProps<Props>()
const emit = defineEmits<Emits>()

// ============================================================================
// 响应式状态管理
// ============================================================================

// 表单引用和状态
const formRef = ref<FormInstance>()
const contentInputRef = ref<InstanceType<typeof import('element-plus').ElInput>>()
const isSaving = ref(false)
const loadingVolumes = ref(false)

// 数据状态
const wordCount = ref(0)
const hasUnsavedChanges = ref(false)

// 自动保存定时器
let autoSaveTimer: number | null = null

// 表单数据模型
const formModel = reactive<Chapter>({
  id: null,
  bookId: null,
  volumeId: undefined,
  title: '',
  outline: '',
  content: '',
  wordCount: 0
})

// ============================================================================
// 计算属性
// ============================================================================

/**
 * 判断是否为编辑模式
 */
const isEditing = computed(() => !!formModel.id)

/**
 * 分卷选项列表
 */
const volumeOptions = computed(() => props.volumes)

// ============================================================================
// 表单验证规则
// ============================================================================

const formRules: FormRules = {
  title: [
    { required: true, message: '请输入章节标题', trigger: 'blur' },
    { min: 1, max: 100, message: '长度在 1 到 100 个字符', trigger: 'blur' }
  ],
  content: [
    { max: 50000, message: '内容不能超过 50000 字符', trigger: 'blur' }
  ]
}

// ============================================================================
// 辅助工具方法
// ============================================================================

/**
 * 计算字数统计
 */
const calculateWordCount = (content: string) => {
  wordCount.value = content.length
}

// ============================================================================
// 数据监听与初始化
// ============================================================================

/**
 * 监听章节数据变化，同步到表单模型
 */
watch(() => props.chapter, (newChapter) => {
  // 安全处理 volumeId，确保不是 null，将 -1 转换为 undefined
  let safeVolumeId = newChapter.volumeId;
  if (safeVolumeId === null || safeVolumeId === -1) {
    safeVolumeId = undefined;
  }
  
  Object.assign(formModel, { 
    ...newChapter,
    volumeId: safeVolumeId
  });
  
  calculateWordCount(newChapter.content || '');
  hasUnsavedChanges.value = false;
}, { deep: true, immediate: true });

// ============================================================================
// 表单事件处理
// ============================================================================

/**
 * 处理内容变化事件
 */
const handleContentChange = (content: string) => {
  calculateWordCount(content)
  handleFieldChange()
}

/**
 * 处理字段变化事件（触发自动保存）
 */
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

// ============================================================================
// 保存相关方法
// ============================================================================

/**
 * 自动保存章节
 */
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
    }
  } catch (error) {
    console.error('自动保存失败:', error)
  }
}

/**
 * 保存章节数据
 */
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

/**
 * 保存并关闭编辑器
 */
const handleSaveAndClose = async () => {
  await handleSave()
  emit('back')
}

// ============================================================================
// 用户操作方法
// ============================================================================

/**
 * 取消编辑
 */
const handleCancel = () => {
  emit('cancel')
  emit('back')
}

/**
 * 复制章节内容到剪贴板
 */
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

/**
 * 插入文本到光标位置
 */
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

// ============================================================================
// 生命周期钩子
// ============================================================================

/**
 * 组件卸载时清除定时器
 */
onUnmounted(() => {
  if (autoSaveTimer) {
    clearTimeout(autoSaveTimer)
    autoSaveTimer = null
  }
})

// ============================================================================
// 暴露给父组件的方法
// ============================================================================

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
// ============================================================================
// 组件容器样式
// ============================================================================

.chapter-editor-container {
  height: 100%;
  display: flex;
  flex-direction: column;
  background: #fff;
  border-radius: 8px;
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.1);
  overflow: hidden;
}

// ============================================================================
// 编辑器头部样式
// ============================================================================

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

// ============================================================================
// 编辑器主体样式
// ============================================================================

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

// ============================================================================
// 表单区块样式
// ============================================================================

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

// ============================================================================
// 内容编辑区域样式
// ============================================================================

.content-textarea {
  :deep(textarea) {
    font-family: 'Monaco', 'Menlo', 'Ubuntu Mono', 'Consolas', monospace;
    font-size: 14px;
    line-height: 1.6;
  }
}

// ============================================================================
// 响应式设计
// ============================================================================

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