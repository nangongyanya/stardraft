<template>
  <el-aside width="450px" class="ai-panel">
    <el-card class="ai-assistant-card">
      <div class="ai-assistant-panel">
        <!-- AI 助手头部区域 -->
        <div class="panel-header">
          <h3 class="panel-title">
            <el-icon><MagicStick /></el-icon>
            AI 创作助手
          </h3>
          <div class="panel-actions">
            <el-button 
              size="small" 
              :icon="Setting" 
              @click="showSettings = true"
              title="设置"
            />
            <el-button 
              size="small" 
              :icon="Refresh" 
              @click="clearHistory"
              title="清空历史"
            />
          </div>
        </div>

        <!-- AI 功能切换区域 -->
        <div class="ai-functions">
          <el-tabs v-model="activeFunction" class="function-tabs">
            <!-- 智能生成功能 -->
            <el-tab-pane label="智能生成" name="generate">
              <GeneratePanel
                ref="generatePanelRef"
                :book-id="bookId"
                :current-node-type="currentNodeType"
                :current-node-data="currentNodeData"
                @generate="handleGenerate"
              />
            </el-tab-pane>

            <!-- 历史记录功能 -->
            <el-tab-pane label="历史记录" name="history">
              <HistoryPanel
                :history-list="historyList"
                @select-item="selectHistoryItem"
                @clear="clearHistory"
              />
            </el-tab-pane>

            <!-- 提示模板功能 -->
            <el-tab-pane label="提示模板" name="templates">
              <TemplatesPanel 
                @template-applied="handleTemplateApplied"
                @template-unapplied="handleTemplateUnapplied"
              />
            </el-tab-pane>
          </el-tabs>
        </div>

        <!-- 生成结果对话框 -->
        <ResultDialog
          v-model="resultDialogVisible"
          :result="currentResult"
          @apply="applyResult"
          @regenerate="regenerate"
          @copy="copyToClipboard"
          @save-template="saveToTemplate"
          @discard="discardResult"
        />

        <!-- AI 设置对话框 -->
        <SettingsDialog
          v-model="showSettings"
          :settings="aiSettings"
          @save="saveSettings"
        />
      </div>
    </el-card>
  </el-aside>
</template>

<script setup lang="ts">
// ============================================================================
// 导入依赖模块
// ============================================================================

import { ref, reactive, onMounted, onUnmounted } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { MagicStick, Setting, Refresh } from '@element-plus/icons-vue'

// 组件引入
import GeneratePanel from './components/GeneratePanel.vue'
import HistoryPanel from './components/HistoryPanel.vue'
import TemplatesPanel from './components/TemplatesPanel.vue'
import ResultDialog from './components/ResultDialog.vue'
import SettingsDialog from './components/SettingsDialog.vue'

// 类型引入
import type { 
  GenerateResult, 
  HistoryItem, 
  AISettings,
  PromptTemplate 
} from '../../types/assistant'

// ============================================================================
// 接口定义
// ============================================================================

interface Props {
  bookId: number
  currentNodeType: string
  currentNodeData: any
}

interface Emits {
  (e: 'generate', result: GenerateResult): void
}

// ============================================================================
// Props 和 Emits 定义
// ============================================================================

const props = defineProps<Props>()
const emit = defineEmits<Emits>()

// ============================================================================
// 响应式状态管理
// ============================================================================

// UI 状态
const activeFunction = ref('generate')
const resultDialogVisible = ref(false)
const showSettings = ref(false)
const currentResult = ref<GenerateResult | null>(null)
const generatePanelRef = ref<InstanceType<typeof GeneratePanel>>()

// 数据状态
const historyList = ref<HistoryItem[]>([])

// AI 设置配置
const aiSettings = reactive<AISettings>({
  model: 'gpt4',
  temperature: 0.7,
  maxTokens: 2000,
  autoSaveHistory: true,
  hotkey: 'Ctrl+Alt+G',
  apiKey: '',
  apiEndpoint: 'https://api.openai.com/v1/chat/completions',
  provider: 'openai',
  apiVersion: '',
  topP: 0.9,
  frequencyPenalty: 0,
  presencePenalty: 0,
  defaultWritingStyle: 'simple',
  historyLimit: 100,
  editorTheme: 'light',
  fontSize: 'medium',
  defaultMode: 'content',
  timeout: 60,
  retryCount: 3,
  proxy: '',
  requestDelay: 0,
  enableLogging: false
})

// ============================================================================
// 生命周期钩子
// ============================================================================

/**
 * 组件挂载时初始化数据和事件监听
 */
onMounted(() => {
  loadHistory()
  loadSettings()
  window.addEventListener('keydown', handleGlobalHotkey)
})

/**
 * 组件卸载时清理事件监听器
 */
onUnmounted(() => {
  window.removeEventListener('keydown', handleGlobalHotkey)
})

// ============================================================================
// 数据加载方法
// ============================================================================

/**
 * 从本地存储加载历史记录
 */
const loadHistory = async () => {
  try {
    const savedHistory = localStorage.getItem('ai_generation_history')
    if (savedHistory) {
      historyList.value = JSON.parse(savedHistory)
    }
  } catch (error) {
    console.error('加载历史记录失败:', error)
  }
}

/**
 * 从本地存储加载AI设置
 */
const loadSettings = async () => {
  try {
    const savedSettings = localStorage.getItem('ai_assistant_settings')
    if (savedSettings) {
      Object.assign(aiSettings, JSON.parse(savedSettings))
    }
  } catch (error) {
    console.error('加载设置失败:', error)
  }
}

// ============================================================================
// 核心业务逻辑
// ============================================================================

/**
 * 处理AI内容生成请求
 */
const handleGenerate = async (data: {
  name: string
  type: string
  params: any
  context: string
  mode: 'content' | 'prompt'
}) => {
  console.log("handleGenerate data = ", data)
  try {
    if (data.mode === 'content') {
      // 内容模式：直接显示结果
      currentResult.value = await generateWithAI(data)
      resultDialogVisible.value = true
    } else {
      // 提示词模式：只显示提示词，不调用AI
      currentResult.value = {
        id: Date.now().toString(),
        type: data.type,
        content: data.context,
        title: data.name + "-" + (data.type === 'chapter_content' ? data.params.chapterTitle || '提示词' : data.params.novelName || '提示词'),
        wordCount: data.context.length,
        createdAt: new Date().toISOString(),
        mode: data.mode
      }
      resultDialogVisible.value = true
    }

    // 保存到历史记录
    if (aiSettings.autoSaveHistory) {
      saveToHistoryList(currentResult.value)
    }

    ElMessage.success(data.mode === 'content' ? '生成成功！' : '提示词已生成！')
  } catch (error) {
    console.error('生成失败:', error)
    ElMessage.error('生成失败，请重试')
  }
}

/**
 * AI内容生成核心方法
 */
const generateWithAI = async (data: any): Promise<GenerateResult> => {
  // TODO: 实现实际的 AI API 调用
  return {
    id: Date.now().toString(),
    type: data.type,
    content: '这是生成的示例内容...',
    title: '生成结果',
    wordCount: 500,
    createdAt: new Date().toISOString(),
    mode: data.mode
  }
}

// ============================================================================
// 结果处理方法
// ============================================================================

/**
 * 应用生成结果到主编辑器
 */
const applyResult = () => {
  if (!currentResult.value) return
  emit('generate', currentResult.value)
  resultDialogVisible.value = false
}

/**
 * 重新生成内容
 */
const regenerate = () => {
  resultDialogVisible.value = false
  // TODO: 重新生成逻辑
}

/**
 * 复制内容到剪贴板
 */
const copyToClipboard = async () => {
  if (!currentResult.value) return
  try {
    await navigator.clipboard.writeText(currentResult.value.content)
    ElMessage.success('已复制到剪贴板')
  } catch (error) {
    console.error('复制失败:', error)
    ElMessage.error('复制失败')
  }
}

/**
 * 丢弃当前结果
 */
const discardResult = () => {
  currentResult.value = null
  resultDialogVisible.value = false
}

// ============================================================================
// 历史记录管理
// ============================================================================

/**
 * 选择历史记录项
 */
const selectHistoryItem = (item: HistoryItem) => {
  currentResult.value = item
  resultDialogVisible.value = true
}

/**
 * 清空所有历史记录
 */
const clearHistory = () => {
  ElMessageBox.confirm('确定要清空所有历史记录吗？', '确认清空', {
    confirmButtonText: '确定',
    cancelButtonText: '取消',
    type: 'warning'
  }).then(() => {
    historyList.value = []
    localStorage.removeItem('ai_generation_history')
    ElMessage.success('历史记录已清空')
  })
}

/**
 * 保存结果到历史记录列表
 */
const saveToHistoryList = (result: GenerateResult) => {
  const historyItem: HistoryItem = {
    ...result,
    preview: result.content.substring(0, 100) + (result.content.length > 100 ? '...' : '')
  }
  historyList.value.unshift(historyItem)
  
  if (historyList.value.length > 50) {
    historyList.value = historyList.value.slice(0, 50)
  }

  localStorage.setItem('ai_generation_history', JSON.stringify(historyList.value))
}

// ============================================================================
// 模板管理
// ============================================================================

/**
 * 保存结果为模板
 */
const saveToTemplate = () => {
  if (!currentResult.value) return
  
  // 这里可以实现保存到模板的逻辑
  // 暂时显示提示信息
  ElMessage.info('保存到模板功能待实现')
}

/**
 * 处理模板应用事件
 */
const handleTemplateApplied = () => {
  // 通知GeneratePanel刷新模板数据
  if (generatePanelRef.value && typeof generatePanelRef.value.refreshCustomTemplates === 'function') {
    generatePanelRef.value.refreshCustomTemplates()
  }
  activeFunction.value = 'generate'
}

/**
 * 处理模板取消应用事件
 */
const handleTemplateUnapplied = () => {
  // 通知GeneratePanel刷新模板数据
  if (generatePanelRef.value && typeof generatePanelRef.value.refreshCustomTemplates === 'function') {
    generatePanelRef.value.refreshCustomTemplates()
  }
  activeFunction.value = 'generate'
}

// ============================================================================
// 设置管理
// ============================================================================

/**
 * 保存AI设置
 */
const saveSettings = (settings: AISettings) => {
  Object.assign(aiSettings, settings)
  localStorage.setItem('ai_assistant_settings', JSON.stringify(aiSettings))
  showSettings.value = false
  ElMessage.success('设置已保存')
}

// ============================================================================
// 快捷键处理
// ============================================================================

/**
 * 处理全局快捷键事件
 */
const handleGlobalHotkey = (event: KeyboardEvent) => {
  const hotkey = aiSettings.hotkey.toLowerCase().split('+')
  const pressed = []
  
  if (event.ctrlKey) pressed.push('ctrl')
  if (event.altKey) pressed.push('alt')
  if (event.shiftKey) pressed.push('shift')
  pressed.push(event.key.toLowerCase())
  
  if (hotkey.sort().join('+') === pressed.sort().join('+')) {
    // TODO: 触发生成
  }
}

// ============================================================================
// 刷新方法（供父组件调用）
// ============================================================================

/**
 * 刷新角色列表
 */
const refreshCharactersList = async () => {
  const activeTabComponent = activeFunction.value === 'generate' 
    ? generatePanelRef.value 
    : null
    
  if (activeTabComponent && typeof activeTabComponent.refreshCharactersList === 'function') {
    await activeTabComponent.refreshCharactersList()
  }
}

/**
 * 刷新章节列表
 */
const refreshChapterList = async () => {
  const activeTabComponent = activeFunction.value === 'generate' 
    ? generatePanelRef.value 
    : null
    
  if (activeTabComponent && typeof activeTabComponent.refreshChapterList === 'function') {
    await activeTabComponent.refreshChapterList()
  }
}

// ============================================================================
// 暴露给父组件的方法
// ============================================================================

defineExpose({
  refreshCharactersList,
  refreshChapterList
})
</script>

<style scoped lang="scss">
// ============================================================================
// 主容器样式
// ============================================================================

.ai-panel {
  height: 100%;
  overflow: hidden;
}

.ai-assistant-card {
  height: 100%;
  display: flex;
  flex-direction: column;
  
  :deep(.el-card__header) {
    padding: 18px 20px;
    border-bottom: 1px solid #e4e7ed;
    flex-shrink: 0;
  }
  
  :deep(.el-card__body) {
    flex: 1;
    padding: 0;
    overflow: hidden;
    display: flex;
    flex-direction: column;
  }
}

.ai-assistant-panel {
  height: 100%;
  display: flex;
  flex-direction: column;
  background-color: white;
  overflow: hidden;
}

// ============================================================================
// 头部区域样式
// ============================================================================

.panel-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 16px 20px;
  border-bottom: 1px solid #e4e7ed;
  background-color: white;
  flex-shrink: 0;
  
  .panel-title {
    margin: 0;
    font-size: 16px;
    font-weight: 600;
    color: #303133;
    display: flex;
    align-items: center;
    gap: 8px;
    
    .el-icon {
      color: #409eff;
    }
  }
  
  .panel-actions {
    display: flex;
    gap: 8px;
  }
}

// ============================================================================
// 功能区域样式
// ============================================================================

.ai-functions {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-height: 0;
  
  .function-tabs {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-height: 0;
    
    :deep(.el-tabs__header) {
      margin: 0;
      padding: 0 20px;
      background-color: white;
      flex-shrink: 0;
    }
    
    :deep(.el-tabs__nav-wrap) {
      &::after {
        height: 1px;
      }
    }
    
    :deep(.el-tabs__content) {
      flex: 1;
      min-height: 0;
      overflow: hidden;
      
      .el-tab-pane {
        height: 100%;
        display: flex;
        flex-direction: column;
        min-height: 0;
      }
    }
  }
}

// ============================================================================
// 面板组件通用样式
// ============================================================================

:deep(.generate-panel),
:deep(.history-panel),
:deep(.templates-panel) {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
</style>