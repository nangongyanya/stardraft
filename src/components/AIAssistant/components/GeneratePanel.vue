<template>
  <div class="generate-panel">
    <!-- 模式选择 -->
    <div class="mode-selection">
      <el-radio-group v-model="mode" @change="handleModeChange">
        <el-radio-button value="prompt">
          <el-icon><EditPen /></el-icon>
          提示词生成
        </el-radio-button>
        <el-radio-button value="content">
          <el-icon><Document /></el-icon>
          内容生成
        </el-radio-button>
      </el-radio-group>
    </div>

    <!-- 根据模式显示不同面板 -->
    <div class="mode-content">
      <PromptModePanel
        v-if="mode === 'prompt'"
        ref="promptPanelRef"
        :book-id="bookId"
        :current-node-type="currentNodeType"
        :current-node-data="currentNodeData"
        @submit="handleSubmit"
      />
      <ContentModePanel
        v-if="mode === 'content'"
        ref="contentPanelRef"
        :book-id="bookId"
        :current-node-type="currentNodeType"
        :current-node-data="currentNodeData"
        @submit="handleSubmit"
      />
    </div>

    <!-- 生成按钮 -->
    <div class="generate-actions">
      <el-button 
        type="primary" 
        @click="handleGenerate"
        :loading="generating"
        class="generate-btn"
        :disabled="!canGenerate"
      >
        <el-icon><MagicStick /></el-icon>
        {{ generateButtonText }}
      </el-button>
      
      <div class="generate-tips">
        <el-icon><InfoFilled /></el-icon>
        <span>{{ mode === 'content' ? '按 Ctrl+Enter 快速生成' : '此模式只生成提示词，不调用AI' }}</span>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue'
import { Document, EditPen, MagicStick, InfoFilled } from '@element-plus/icons-vue'
import ContentModePanel from './ContentModePanel.vue'
import PromptModePanel from './PromptModePanel.vue'
import type { GenerateRequest } from '../types'

interface Props {
  bookId: number
  currentNodeType: string
  currentNodeData: any
}

interface Emits {
  (e: 'generate', data: GenerateRequest): void
}

const props = defineProps<Props>()
const emit = defineEmits<Emits>()

const mode = ref<'content' | 'prompt'>('prompt')
const generating = ref(false)
const contentPanelRef = ref<InstanceType<typeof ContentModePanel>>()
const promptPanelRef = ref<InstanceType<typeof PromptModePanel>>()

const generateButtonText = computed(() => {
  if (generating.value) return '生成中...'
  return mode.value === 'content' ? '开始生成内容' : '生成提示词'
})

const canGenerate = computed(() => {
  if (mode.value === 'content') {
    return contentPanelRef.value?.canGenerate || false
  } else {
    return promptPanelRef.value?.canGenerate || false
  }
})

const handleModeChange = () => {
  // 切换模式时重置
}

const handleGenerate = async () => {
  if (mode.value === 'content') {
    const data = contentPanelRef.value?.getGenerateData()
    if (data) {
      generating.value = true
      emit('generate', {
        ...data,
        mode: 'content'
      })
      generating.value = false
    }
  } else {
    const data = promptPanelRef.value?.getGenerateData()
    if (data) {
      emit('generate', {
        ...data,
        mode: 'prompt'
      })
    }
  }
}

const handleSubmit = (data: GenerateRequest) => {
  emit('generate', data)
}

// 添加刷新角色列表的方法
const refreshCharactersList = async () => {
  if (promptPanelRef.value) {
    await promptPanelRef.value.refreshCharactersList()
  }
}

// 添加刷新章节列表的方法
const refreshChapterList = async () => {
  if (promptPanelRef.value && typeof promptPanelRef.value.refreshChapterList === 'function') {
    await promptPanelRef.value.refreshChapterList()
  }
}

// 快捷键支持
const handleKeydown = (event: KeyboardEvent) => {
  if (event.ctrlKey && event.key === 'Enter') {
    event.preventDefault()
    handleGenerate()
  }
}

defineExpose({
  refreshCharactersList,
  refreshChapterList
})
</script>

<style scoped lang="scss">
.generate-panel {
  height: 100%;
  display: flex;
  flex-direction: column;
  padding: 16px;
  overflow: hidden; // 防止外部滚动
}

.mode-selection {
  margin-bottom: 20px;
  text-align: center;
  flex-shrink: 0; // 防止被压缩
  
  .el-radio-group {
    width: 100%;
    
    .el-radio-button {
      flex: 1;
      
      :deep(.el-radio-button__inner) {
        width: 100%;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
      }
    }
  }
}

.mode-content {
  flex: 1; // 占据剩余空间
  display: flex;
  flex-direction: column;
  min-height: 0; // 关键：允许弹性容器缩小
  
  // 为两个模式面板设置滚动
  :deep(.content-mode-panel),
  :deep(.prompt-mode-panel) {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
  }
}

.generate-actions {
  padding: 20px 0;
  text-align: center;
  border-top: 1px solid #e4e7ed;
  flex-shrink: 0; // 防止被压缩
  
  .generate-btn {
    width: 100%;
    height: 40px;
    font-size: 14px;
  }
  
  .generate-tips {
    margin-top: 8px;
    font-size: 12px;
    color: #909399;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    
    .el-icon {
      font-size: 14px;
      color: #409eff;
    }
  }
}
</style>