<template>
  <div class="outline-editor-wrapper">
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
        placeholder="请输入大纲内容..."
        class="outline-textarea"
        @input="handleContentChange"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, watch, nextTick } from 'vue'
import { ElMessage, ElInput, ElMessageBox } from 'element-plus'
import { Check, CopyDocument, Delete } from '@element-plus/icons-vue'

interface Props {
  bookId: number
}

const props = defineProps<Props>()
const textareaRef = ref<InstanceType<typeof ElInput> | null>(null)
const outlineContent = ref<string>('')
const isSaving = ref<boolean>(false)
const hasUnsavedChanges = ref<boolean>(false)
let autoSaveTimer: number | null = null

const loadOutline = async (): Promise<void> => {
  try {
    const outline = await window.electronAPI.getOutlineByBookId(props.bookId)
    outlineContent.value = outline?.content || ''
    hasUnsavedChanges.value = false
  } catch (error) {
    console.error('加载大纲失败:', error)
    ElMessage.error('加载大纲失败，请重试')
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
    ElMessage.success('大纲内容已复制到剪贴板')
  } catch (error) {
    console.error('复制失败:', error)
    ElMessage.error('复制失败，请手动复制')
  }
}

const handleClearAll = async (): Promise<void> => {
  try {
    await ElMessageBox.confirm(
      '确定要清空所有大纲内容吗？此操作不可恢复。',
      '清空确认',
      {
        confirmButtonText: '确定',
        cancelButtonText: '取消',
        type: 'warning'
      }
    )
    
    outlineContent.value = ''
    hasUnsavedChanges.value = true
    ElMessage.success('大纲内容已清空')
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
    const success = await window.electronAPI.updateOutline(props.bookId, outlineContent.value)
    if (success) {
      hasUnsavedChanges.value = false
      console.log('故事大纲已自动保存')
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
    const success = await window.electronAPI.updateOutline(props.bookId, outlineContent.value)
    if (success) {
      ElMessage.success('大纲保存成功')
      hasUnsavedChanges.value = false
    } else {
      ElMessage.error('大纲保存失败')
    }
  } catch (error) {
    console.error('保存大纲失败:', error)
    ElMessage.error('大纲保存失败，请重试')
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

// 暴露方法供父组件调用
defineExpose({
  handleSave,
  loadOutline,
  getContent: () => outlineContent.value,
  setContent: (content: string) => {
    outlineContent.value = content
    hasUnsavedChanges.value = true
  }
})
</script>

<style scoped lang="scss">
.outline-editor-wrapper {
  width: 100%;
  height: 100%;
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
  }
}
</style>