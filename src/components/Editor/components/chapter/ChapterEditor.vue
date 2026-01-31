<template>
  <el-dialog
    v-model="dialogVisible"
    :title="isEditing ? '编辑章节' : '添加章节'"
    width="80%"
    :before-close="handleDialogClose"
    class="chapter-editor-dialog"
  >
    <el-form 
      ref="formRef"
      :model="formModel" 
      :rules="formRules"
      label-width="100px"
      label-position="top"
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
              >
                <el-option 
                  v-for="volume in volumeOptions" 
                  :key="volume.id" 
                  :label="volume.title" 
                  :value="volume.id"
                />
                <el-option label="未分卷" :value="null" />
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
            maxlength="1000"
            show-word-limit
            resize="vertical"
          />
        </el-form-item>
      </div>

      <div class="form-section">
        <h3 class="section-title">
          章节内容
          <span class="word-count">({{ wordCount }} 字)</span>
        </h3>
        <el-form-item prop="content">
          <!-- <div class="editor-toolbar">
            <el-button-group>
              <el-button 
                size="small" 
                @click="handleInsertText('# ')">
                <el-icon><Document /></el-icon>
                标题
              </el-button>
              <el-button 
                size="small" 
                @click="handleInsertText('**')">
                <el-icon><Edit /></el-icon>
                粗体
              </el-button>
              <el-button 
                size="small" 
                @click="handleInsertText('*')">
                <el-icon><Operation /></el-icon>
                斜体
              </el-button>
              <el-button 
                size="small" 
                @click="handleInsertText('> ')">
                <el-icon><Collection /></el-icon>
                引用
              </el-button>
              <el-button 
                size="small" 
                @click="handleInsertText('- ')">
                <el-icon><Menu /></el-icon>
                列表
              </el-button>
            </el-button-group>
          </div> -->
          <el-input
            ref="contentInputRef"
            v-model="formModel.content"
            type="textarea"
            :rows="20"
            placeholder="在此撰写章节内容..."
            maxlength="50000"
            show-word-limit
            resize="vertical"
            @input="handleContentChange"
          />
        </el-form-item>
      </div>
    </el-form>
    
    <template #footer>
      <div class="dialog-footer">
        <el-button @click="handleCancel">取消</el-button>
        <el-button 
          type="primary" 
          @click="handleSave"
          :loading="isSaving"
        >
          {{ isSaving ? '保存中...' : '保存' }}
        </el-button>
        <el-button 
          type="success" 
          @click="handleSaveAndClose"
          :loading="isSaving"
        >
          保存并关闭
        </el-button>
      </div>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { ref, reactive, computed, watch, nextTick } from 'vue'
import { ElMessage, ElMessageBox, type FormInstance, type FormRules } from 'element-plus'
// import { Document, Edit, Operation, Collection, Menu } from '@element-plus/icons-vue'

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

interface Volume {
  id: number
  title: string
  description?: string
}

interface Props {
  visible: boolean
  chapter: Chapter
  bookId: number
  volumes: Volume[]
}

interface Emits {
  (e: 'update:visible', visible: boolean): void
  (e: 'save', chapter: Chapter): void
  (e: 'cancel'): void
  (e: 'close'): void
}

const props = defineProps<Props>()
const emit = defineEmits<Emits>()

// ==================== 响应式状态 ====================
const formRef = ref<FormInstance>()
const contentInputRef = ref<InstanceType<typeof import('element-plus').ElInput>>()
const isSaving = ref(false)
const loadingVolumes = ref(false)
const wordCount = ref(0)

const formModel = reactive<Chapter>({
  id: null,
  bookId: null,
  volumeId: null,
  title: '',
  outline: '',
  content: '',
  wordCount: 0
})

// ==================== 计算属性 ====================
const dialogVisible = computed({
  get: () => props.visible,
  set: (value) => emit('update:visible', value)
})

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
  Object.assign(formModel, { ...newChapter })
  calculateWordCount(newChapter.content)
}, { deep: true })

watch(() => props.visible, (visible) => {
  if (visible) {
    nextTick(() => {
      calculateWordCount(formModel.content)
      formRef.value?.clearValidate()
    })
  }
})

// ==================== 方法 ====================
const calculateWordCount = (content: string) => {
  // 简单的中文字数计算
  const chineseChars = content.match(/[\u4e00-\u9fa5]/g) || []
  const englishWords = content.match(/\b\w+\b/g) || []
  wordCount.value = chineseChars.length + englishWords.length
}

const handleContentChange = (content: string) => {
  calculateWordCount(content)
}

// const handleInsertText = (text: string) => {
//   const textarea = contentInputRef.value?.$el?.querySelector('textarea')
//   if (!textarea) return

//   const start = textarea.selectionStart
//   const end = textarea.selectionEnd
//   const currentContent = formModel.content
  
//   let newContent = ''
//   let newCursorPos = start + text.length

//   if (text === '**' || text === '*') {
//     // 对于粗体和斜体，如果有选中文本，则包裹选中文本
//     if (start !== end) {
//       const selectedText = currentContent.substring(start, end)
//       newContent = currentContent.substring(0, start) + text + selectedText + text + currentContent.substring(end)
//       newCursorPos = end + text.length * 2
//     } else {
//       newContent = currentContent.substring(0, start) + text + text + currentContent.substring(start)
//       newCursorPos = start + text.length
//     }
//   } else {
//     newContent = currentContent.substring(0, start) + text + currentContent.substring(start)
//   }

//   formModel.content = newContent

//   nextTick(() => {
//     if (textarea) {
//       textarea.focus()
//       textarea.setSelectionRange(newCursorPos, newCursorPos)
//     }
//   })
// }

const handleSave = async () => {
  if (!formRef.value) return

  try {
    const valid = await formRef.value.validate()
    if (!valid) return

    isSaving.value = true

    try {
      const chapterToSave: Chapter = {
        ...formModel,
        wordCount: wordCount.value
      }

      emit('save', chapterToSave)
      
      ElMessage.success(isEditing.value ? '章节更新成功' : '章节创建成功')
    } catch (error) {
      console.error('保存章节失败:', error)
      ElMessage.error('保存章节失败')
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
  dialogVisible.value = false
}

const handleCancel = () => {
  emit('cancel')
  dialogVisible.value = false
}

const handleDialogClose = (done: () => void) => {
  if (formModel.title.trim() || formModel.content.trim()) {
    ElMessageBox.confirm('您有未保存的更改，确定要关闭吗？', '提示', {
      confirmButtonText: '确定',
      cancelButtonText: '取消',
      type: 'warning'
    }).then(() => {
      done()
      emit('close')
    }).catch(() => {
      // 取消关闭
    })
  } else {
    done()
    emit('close')
  }
}

// 暴露方法供父组件调用
defineExpose({
  focus: () => {
    nextTick(() => {
      const textarea = contentInputRef.value?.$el?.querySelector('textarea')
      if (textarea) {
        textarea.focus()
      }
    })
  }
})
</script>

<style scoped lang="scss">
.chapter-editor-dialog {
  :deep(.el-dialog__body) {
    padding: 20px;
  }
}

.form-section {
  margin-bottom: 24px;
  
  &:last-child {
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

.editor-toolbar {
  margin-bottom: 12px;
  
  .el-button-group {
    .el-button {
      .el-icon {
        margin-right: 4px;
      }
    }
  }
}

.dialog-footer {
  display: flex;
  justify-content: flex-end;
  gap: 12px;
}
</style>