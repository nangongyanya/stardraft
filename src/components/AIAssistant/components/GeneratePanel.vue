<template>
  <div class="generate-panel">
    <!-- 模式选择区域 -->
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

    <!-- 模式内容区域 -->
    <div class="mode-content">
      <!-- 提示词生成模式 -->
      <PromptModePanel
        v-if="mode === 'prompt'"
        ref="promptPanelRef"
        :book-id="bookId"
        :current-node-type="currentNodeType"
        :current-node-data="currentNodeData"
        @submit="handleSubmit"
        @refresh-custom-templates="refreshCustomTemplates"
      />
      
      <!-- 内容生成模式 -->
      <ContentModePanel
        v-if="mode === 'content'"
        ref="contentPanelRef"
        :book-id="bookId"
        :current-node-type="currentNodeType"
        :current-node-data="currentNodeData"
        @submit="handleSubmit"
      />
    </div>

    <!-- 生成操作区域 -->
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
// ============================================================================
// 导入依赖模块
// ============================================================================

import { ref, computed } from 'vue'
import { Document, EditPen, MagicStick, InfoFilled } from '@element-plus/icons-vue'
import ContentModePanel from './model/ContentModePanel.vue'
import PromptModePanel from './model/PromptModePanel.vue'
import type { GenerateRequest } from '../../../types/assistant'

// ============================================================================
// 接口定义
// ============================================================================

interface Props {
  bookId: number
  currentNodeType: string
  currentNodeData: any
}

interface Emits {
  (e: 'generate', data: GenerateRequest): void
}

// ============================================================================
// Props 和 Emits 定义
// ============================================================================

const props = defineProps<Props>()
const emit = defineEmits<Emits>()

// ============================================================================
// 响应式状态管理
// ============================================================================

// 生成模式：提示词(prompt) 或 内容(content)
const mode = ref<'content' | 'prompt'>('prompt')

// 生成状态
const generating = ref(false)

// 子组件引用
const contentPanelRef = ref<InstanceType<typeof ContentModePanel>>()
const promptPanelRef = ref<InstanceType<typeof PromptModePanel>>()

// ============================================================================
// 计算属性
// ============================================================================

/**
 * 生成按钮文本
 */
const generateButtonText = computed(() => {
  if (generating.value) return '生成中...'
  return mode.value === 'content' ? '开始生成内容' : '生成提示词'
})

/**
 * 是否可以生成（基于当前模式的验证结果）
 */
const canGenerate = computed(() => {
  if (mode.value === 'content') {
    return contentPanelRef.value?.canGenerate || false
  } else {
    return promptPanelRef.value?.canGenerate || false
  }
})

// ============================================================================
// 事件处理方法
// ============================================================================

/**
 * 处理模式切换
 */
const handleModeChange = () => {
  // 切换模式时重置相关状态
  generating.value = false
}

/**
 * 处理生成请求
 */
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
    console.log('handleGenerate', data)
    if (data) {
      emit('generate', {
        ...data,
        mode: 'prompt'
      })
    }
  }
}

/**
 * 处理子组件提交事件
 */
const handleSubmit = (data: GenerateRequest) => {
  emit('generate', data)
}

// ============================================================================
// 刷新方法（供父组件调用）
// ============================================================================

/**
 * 刷新角色列表
 */
const refreshCharactersList = async () => {
  if (promptPanelRef.value) {
    await promptPanelRef.value.refreshCharactersList()
  }
}

/**
 * 刷新章节列表
 */
const refreshChapterList = async () => {
  if (promptPanelRef.value && typeof promptPanelRef.value.refreshChapterList === 'function') {
    await promptPanelRef.value.refreshChapterList()
  }
}

/**
 * 刷新自定义模板列表
 */
const refreshCustomTemplates = async () => {
  if (promptPanelRef.value) {
    await promptPanelRef.value.loadCustomTemplates()
  }
}

// ============================================================================
// 快捷键处理
// ============================================================================

/**
 * 处理键盘快捷键事件
 */
const handleKeydown = (event: KeyboardEvent) => {
  if (event.ctrlKey && event.key === 'Enter') {
    event.preventDefault()
    handleGenerate()
  }
}

// ============================================================================
// 暴露给父组件的方法
// ============================================================================

defineExpose({
  refreshCharactersList,
  refreshChapterList,
  refreshCustomTemplates
})
</script>

<style scoped lang="scss">
// ============================================================================
// 主容器样式
// ============================================================================

.generate-panel {
  height: 100%;
  display: flex;
  flex-direction: column;
  padding: 16px;
  overflow: hidden; // 防止外部滚动
}

// ============================================================================
// 模式选择区域样式
// ============================================================================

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

// ============================================================================
// 模式内容区域样式
// ============================================================================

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

// ============================================================================
// 生成操作区域样式
// ============================================================================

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