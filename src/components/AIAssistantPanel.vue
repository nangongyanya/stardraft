<template>
  <div class="ai-assistant-panel">
    <!-- AI 助手头部 -->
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

    <!-- AI 功能选择 -->
    <div class="ai-functions">
      <el-tabs v-model="activeFunction" class="function-tabs">
        <el-tab-pane label="智能生成" name="generate">
          <div class="function-content">
            <!-- 生成类型选择 -->
            <div class="generate-type">
              <el-select
                v-model="selectedGenerateType"
                placeholder="选择生成类型"
                class="type-selector"
                size="small"
              >
                <el-option-group label="基于当前内容">
                  <el-option label="继续写作" value="continue_writing" />
                  <el-option label="润色修改" value="polish" />
                  <el-option label="扩写段落" value="expand" />
                  <el-option label="章节标题" value="chapter_title" />
                  <el-option label="章节大纲" value="chapter_outline" />
                </el-option-group>
                <el-option-group label="创意生成">
                  <el-option label="角色对话" value="character_dialogue" />
                  <el-option label="场景描写" value="scene_description" />
                  <el-option label="冲突设计" value="conflict_design" />
                  <el-option label="伏笔设置" value="foreshadowing" />
                </el-option-group>
              </el-select>
            </div>

            <!-- 生成参数设置 -->
            <div class="generate-params" v-if="selectedGenerateType">
              <h4 class="params-title">生成参数</h4>
              
              <div class="param-item">
                <span class="param-label">风格：</span>
                <el-select
                  v-model="generateParams.style"
                  placeholder="选择写作风格"
                  size="small"
                  class="param-input"
                >
                  <el-option label="文学优美" value="literary" />
                  <el-option label="通俗易懂" value="simple" />
                  <el-option label="悬疑紧张" value="suspense" />
                  <el-option label="幽默风趣" value="humorous" />
                  <el-option label="史诗宏大" value="epic" />
                </el-select>
              </div>

              <div class="param-item">
                <span class="param-label">字数：</span>
                <el-input-number
                  v-model="generateParams.wordCount"
                  :min="100"
                  :max="2000"
                  :step="100"
                  size="small"
                  class="param-input"
                />
              </div>

              <div class="param-item">
                <span class="param-label">视角：</span>
                <el-select
                  v-model="generateParams.perspective"
                  placeholder="选择叙述视角"
                  size="small"
                  class="param-input"
                >
                  <el-option label="第一人称" value="first_person" />
                  <el-option label="第三人称" value="third_person" />
                  <el-option label="上帝视角" value="omniscient" />
                </el-select>
              </div>

              <div class="param-item" v-if="selectedGenerateType === 'character_dialogue'">
                <span class="param-label">角色：</span>
                <el-select
                  v-model="generateParams.character"
                  placeholder="选择角色"
                  size="small"
                  class="param-input"
                >
                  <el-option 
                    v-for="character in availableCharacters" 
                    :key="character.id" 
                    :label="character.name" 
                    :value="character.id"
                  />
                </el-select>
              </div>
            </div>

            <!-- 上下文输入 -->
            <div class="context-input">
              <h4 class="context-title">上下文 / 提示词</h4>
              <el-input
                v-model="contextText"
                type="textarea"
                :rows="6"
                placeholder="输入上下文或补充提示词..."
                resize="none"
                @keydown.ctrl.enter="handleGenerate"
              />
              <div class="context-tips">
                <el-icon><InfoFilled /></el-icon>
                <span>可粘贴当前编辑的内容作为上下文，按 Ctrl+Enter 快速生成</span>
              </div>
            </div>

            <!-- 生成按钮 -->
            <div class="generate-actions">
              <el-button 
                type="primary" 
                @click="handleGenerate"
                :loading="generating"
                class="generate-btn"
                :disabled="!selectedGenerateType"
              >
                <el-icon><MagicStick /></el-icon>
                {{ generating ? '生成中...' : '开始生成' }}
              </el-button>
            </div>
          </div>
        </el-tab-pane>

        <el-tab-pane label="历史记录" name="history">
          <div class="history-content">
            <div v-if="historyList.length === 0" class="empty-history">
              <el-empty description="暂无生成历史">
                <el-button size="small" @click="activeFunction = 'generate'">
                  去生成内容
                </el-button>
              </el-empty>
            </div>
            
            <div v-else class="history-list">
              <div 
                v-for="item in filteredHistory" 
                :key="item.id" 
                class="history-item"
                @click="selectHistoryItem(item)"
              >
                <div class="history-header">
                  <span class="history-title">{{ item.title }}</span>
                  <span class="history-time">{{ formatTime(item.createdAt) }}</span>
                </div>
                <div class="history-preview">
                  {{ item.preview }}
                </div>
                <div class="history-tags">
                  <el-tag size="small" type="info">{{ getTypeLabel(item.type) }}</el-tag>
                  <el-tag size="small">{{ item.wordCount }}字</el-tag>
                </div>
              </div>
            </div>

            <div v-if="historyList.length > 5" class="history-pagination">
              <el-pagination
                v-model:current-page="historyPage"
                :page-size="5"
                :total="historyList.length"
                layout="prev, pager, next"
                small
              />
            </div>
          </div>
        </el-tab-pane>

        <el-tab-pane label="提示模板" name="templates">
          <div class="templates-content">
            <div class="templates-list">
              <div 
                v-for="template in promptTemplates" 
                :key="template.id"
                class="template-item"
                @click="applyTemplate(template)"
              >
                <div class="template-header">
                  <el-icon><StarFilled /></el-icon>
                  <span class="template-title">{{ template.title }}</span>
                </div>
                <p class="template-description">{{ template.description }}</p>
                <div class="template-tags">
                  <el-tag 
                    v-for="tag in template.tags" 
                    :key="tag" 
                    size="small"
                    type="info"
                  >
                    {{ tag }}
                  </el-tag>
                </div>
              </div>
            </div>
          </div>
        </el-tab-pane>
      </el-tabs>
    </div>

    <!-- 生成结果展示 -->
    <el-dialog
      v-model="resultDialogVisible"
      :title="resultDialogTitle"
      width="70%"
      fullscreen
      :before-close="handleResultClose"
    >
      <div class="result-container">
        <div class="result-header">
          <div class="result-info">
            <span class="result-type">{{ getTypeLabel(currentResult?.type) }}</span>
            <span class="result-word-count">{{ currentResult?.wordCount }}字</span>
            <span class="result-time">{{ formatTime(currentResult?.createdAt) }}</span>
          </div>
          <div class="result-actions">
            <el-button size="small" @click="copyToClipboard">
              <el-icon><CopyDocument /></el-icon>
              复制
            </el-button>
            <el-button size="small" type="primary" @click="applyResult">
              <el-icon><Check /></el-icon>
              应用到编辑区
            </el-button>
          </div>
        </div>
        
        <div class="result-content">
          <el-input
            :value="currentResult?.content"
            type="textarea"
            :rows="20"
            readonly
            class="result-textarea"
          />
        </div>

        <div class="result-actions-bottom">
          <el-button-group>
            <el-button @click="regenerate">
              <el-icon><Refresh /></el-icon>
              重新生成
            </el-button>
            <el-button @click="saveToHistory">
              <el-icon><Star /></el-icon>
              收藏到模板
            </el-button>
            <el-button type="danger" @click="discardResult">
              <el-icon><Delete /></el-icon>
              丢弃
            </el-button>
          </el-button-group>
        </div>
      </div>
    </el-dialog>

    <!-- AI 设置对话框 -->
    <el-dialog
      v-model="showSettings"
      title="AI 助手设置"
      width="500px"
    >
      <div class="settings-content">
        <el-form label-width="120px">
          <el-form-item label="AI 模型">
            <el-select v-model="aiSettings.model" placeholder="选择 AI 模型">
              <el-option label="GPT-4 Turbo" value="gpt4" />
              <el-option label="GPT-3.5 Turbo" value="gpt3.5" />
              <el-option label="Claude 3" value="claude3" />
              <el-option label="文心一言" value="ernie" />
              <el-option label="通义千问" value="qwen" />
            </el-select>
          </el-form-item>

          <el-form-item label="生成温度">
            <el-slider
              v-model="aiSettings.temperature"
              :min="0"
              :max="1"
              :step="0.1"
              show-stops
            />
            <span class="slider-value">{{ aiSettings.temperature }}</span>
          </el-form-item>

          <el-form-item label="最大生成长度">
            <el-input-number
              v-model="aiSettings.maxTokens"
              :min="100"
              :max="4000"
              :step="100"
            />
          </el-form-item>

          <el-form-item label="自动保存历史">
            <el-switch v-model="aiSettings.autoSaveHistory" />
          </el-form-item>

          <el-form-item label="快捷键">
            <el-input
              v-model="aiSettings.hotkey"
              placeholder="例如: Ctrl+Alt+G"
              @keydown.native="captureHotkey"
            />
          </el-form-item>
        </el-form>
      </div>
      <template #footer>
        <div class="settings-footer">
          <el-button @click="showSettings = false">取消</el-button>
          <el-button type="primary" @click="saveSettings">保存设置</el-button>
        </div>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, watch, onMounted, onUnmounted } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import {
  MagicStick,
  Setting,
  Refresh,
  InfoFilled,
  StarFilled,
  CopyDocument,
  Check,
  Star,
  Delete
} from '@element-plus/icons-vue'

interface Props {
  bookId: number
  currentNodeType: string
  currentNodeData: any
}

interface Emits {
  (e: 'generate', result: GenerateResult): void
}

interface GenerateResult {
  id: string
  type: string
  content: string
  title: string
  wordCount: number
  createdAt: string
}

interface PromptTemplate {
  id: string
  title: string
  description: string
  content: string
  tags: string[]
  type: string
}

interface HistoryItem {
  id: string
  type: string
  title: string
  content: string
  preview: string
  wordCount: number
  createdAt: string
}

interface GenerateParams {
  style: string
  wordCount: number
  perspective: string
  character?: number
}

interface AISettings {
  model: string
  temperature: number
  maxTokens: number
  autoSaveHistory: boolean
  hotkey: string
}

const props = defineProps<Props>()
const emit = defineEmits<Emits>()

// ==================== 响应式状态 ====================
const activeFunction = ref('generate')
const selectedGenerateType = ref('')
const generating = ref(false)
const resultDialogVisible = ref(false)
const showSettings = ref(false)

// 生成参数
const generateParams = reactive<GenerateParams>({
  style: 'literary',
  wordCount: 500,
  perspective: 'third_person',
  character: undefined
})

// 上下文文本
const contextText = ref('')

// 生成结果
const currentResult = ref<GenerateResult | null>(null)

// 历史记录
const historyList = ref<HistoryItem[]>([])
const historyPage = ref(1)

// AI 设置
const aiSettings = reactive<AISettings>({
  model: 'gpt4',
  temperature: 0.7,
  maxTokens: 2000,
  autoSaveHistory: true,
  hotkey: 'Ctrl+Alt+G'
})

// 提示词模板
const promptTemplates = ref<PromptTemplate[]>([
  {
    id: '1',
    title: '角色对话生成',
    description: '生成符合角色性格的对话场景',
    content: '请以{{角色名}}的视角，生成一段对话，体现其{{性格特点}}...',
    tags: ['对话', '角色', '场景'],
    type: 'character_dialogue'
  },
  {
    id: '2',
    title: '场景描写模板',
    description: '生成详细的场景环境描写',
    content: '请描写以下场景：{{场景描述}}，需要包含视觉、听觉、嗅觉等多感官描写...',
    tags: ['场景', '描写', '环境'],
    type: 'scene_description'
  },
  {
    id: '3',
    title: '章节大纲生成',
    description: '基于现有情节生成章节大纲',
    content: '基于以下情节：{{情节概述}}，请生成一个章节大纲，包含起承转合...',
    tags: ['大纲', '章节', '结构'],
    type: 'chapter_outline'
  },
  {
    id: '4',
    title: '冲突设计模板',
    description: '设计戏剧性的冲突情节',
    content: '请设计一个冲突场景，涉及以下要素：{{要素列表}}，需要体现紧张感和戏剧性...',
    tags: ['冲突', '情节', '戏剧'],
    type: 'conflict_design'
  }
])

// 可用角色列表（从人物卡中获取）
const availableCharacters = ref<any[]>([])

// ==================== 计算属性 ====================
const resultDialogTitle = computed(() => {
  if (!currentResult.value) return '生成结果'
  return `${getTypeLabel(currentResult.value.type)} - ${currentResult.value.title}`
})

const filteredHistory = computed(() => {
  const start = (historyPage.value - 1) * 5
  const end = start + 5
  return historyList.value.slice(start, end)
})

// ==================== 生命周期 ====================
onMounted(() => {
  loadHistory()
  loadCharacters()
  
  // 监听全局快捷键
  window.addEventListener('keydown', handleGlobalHotkey)
})

onUnmounted(() => {
  // 清理事件监听器
  window.removeEventListener('keydown', handleGlobalHotkey)
})

watch(() => props.bookId, () => {
  if (props.bookId) {
    loadCharacters()
  }
})

// ==================== 数据加载方法 ====================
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

const loadCharacters = async () => {
  if (!props.bookId) return
  
  try {
    const characters = await window.electronAPI.getCharactersByBookId(props.bookId)
    availableCharacters.value = characters.map((char: any) => ({
      id: char.id,
      name: char.name
    }))
  } catch (error) {
    console.error('加载角色列表失败:', error)
    availableCharacters.value = []
  }
}

// ==================== 生成相关方法 ====================
const handleGenerate = async () => {
  if (!selectedGenerateType.value) {
    ElMessage.warning('请选择生成类型')
    return
  }

  generating.value = true

  try {
    // 模拟 AI 生成过程
    await new Promise(resolve => setTimeout(resolve, 2000))

    // 生成示例结果
    const result: GenerateResult = {
      id: Date.now().toString(),
      type: selectedGenerateType.value,
      content: generateExampleContent(selectedGenerateType.value),
      title: getTypeLabel(selectedGenerateType.value),
      wordCount: generateParams.wordCount,
      createdAt: new Date().toISOString()
    }

    currentResult.value = result
    resultDialogVisible.value = true

    // 保存到历史记录
    if (aiSettings.autoSaveHistory) {
      saveToHistoryList(result)
    }

    ElMessage.success('生成成功！')
  } catch (error) {
    console.error('生成失败:', error)
    ElMessage.error('生成失败，请重试')
  } finally {
    generating.value = false
  }
}

const generateExampleContent = (type: string): string => {
  const examples: Record<string, string> = {
    'continue_writing': '夜色渐深，月光如水银般洒在庭院中。林风站在窗前，心中思绪万千。方才的对话仍在耳边回荡，每一个字都像是重锤敲击在他的心上。\n\n他深吸一口气，试图平复内心的波澜。窗外，一株老梅在月光下投下斑驳的影子，仿佛也在诉说着什么。',
    'character_dialogue': '林风（语气坚定）: "这件事我必须做，不管有多危险。"\n\n李青（担忧地）: "可是对方势力太大，你一个人怎么应付得了？"\n\n林风（微微一笑）: "不是还有你们吗？我们不是早就说好要并肩作战吗？"\n\n李青（感动地）: "你这家伙...好吧，我陪你！"',
    'scene_description': '清晨的雾气还未完全散去，阳光透过薄雾洒在山间小径上。露珠在草叶上闪烁着晶莹的光芒，远处的山峰在雾气中若隐若现，宛如仙境。\n\n空气清新而湿润，带着泥土和青草的气息。偶尔有几声鸟鸣从林间传来，打破了山间的宁静。一条小溪从山涧中流淌而下，水声潺潺，清澈见底。',
    'chapter_outline': '## 第三章：灵根觉醒\n\n### 一、测灵大会前夜\n- 林风内心忐忑\n- 回忆起师父的嘱托\n- 与李青的对话\n\n### 二、测灵大会开始\n- 各大家族齐聚\n- 赵天宇的挑衅\n- 林风上台测试\n\n### 三、灵根觉醒\n- 测试石发出异光\n- 全场震惊\n- 长老的惊讶\n\n### 四、新的开始\n- 被宗门重点培养\n- 赵家的嫉妒\n- 新的挑战即将开始',
    'conflict_design': '深夜，藏书阁内灯火通明。林风正在翻阅古籍，突然听到外面传来一阵急促的脚步声。\n\n他警觉地抬起头，只见几个黑影已经堵住了门口。为首之人正是白天在测灵大会上出言嘲讽的赵天宇。\n\n"林风，没想到你还有这种天赋。"赵天宇冷笑道，"不过，天赋再好，也得有命享受才行。"\n\n林风冷静地合上书："你想怎样？"\n\n"很简单，"赵天宇眼中闪过一丝狠厉，"交出你在藏书阁找到的东西，否则..."\n\n话音未落，他身后的几人已经亮出了兵器。'
  }

  return examples[type] || '生成的内容将显示在这里...'
}

// ==================== 结果处理方法 ====================
const applyResult = () => {
  if (!currentResult.value) return

  emit('generate', currentResult.value)
  resultDialogVisible.value = false
  ElMessage.success('已应用到编辑区')
}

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

const regenerate = () => {
  resultDialogVisible.value = false
  handleGenerate()
}

const discardResult = () => {
  currentResult.value = null
  resultDialogVisible.value = false
  ElMessage.info('已丢弃生成结果')
}

const handleResultClose = (done: () => void) => {
  ElMessageBox.confirm('确定要关闭吗？生成结果将被保存到历史记录中。', '提示', {
    confirmButtonText: '确定',
    cancelButtonText: '取消'
  }).then(() => {
    if (currentResult.value && aiSettings.autoSaveHistory) {
      saveToHistoryList(currentResult.value)
    }
    done()
  }).catch(() => {
    // 取消关闭
  })
}

// ==================== 历史记录方法 ====================
const saveToHistoryList = (result: GenerateResult) => {
  const historyItem: HistoryItem = {
    id: result.id,
    type: result.type,
    title: result.title,
    content: result.content,
    preview: result.content.substring(0, 100) + (result.content.length > 100 ? '...' : ''),
    wordCount: result.wordCount,
    createdAt: result.createdAt
  }

  historyList.value.unshift(historyItem)
  
  // 限制历史记录数量
  if (historyList.value.length > 50) {
    historyList.value = historyList.value.slice(0, 50)
  }

  // 保存到本地存储
  localStorage.setItem('ai_generation_history', JSON.stringify(historyList.value))
}

const selectHistoryItem = (item: HistoryItem) => {
  currentResult.value = {
    id: item.id,
    type: item.type,
    content: item.content,
    title: item.title,
    wordCount: item.wordCount,
    createdAt: item.createdAt
  }
  resultDialogVisible.value = true
}

const clearHistory = () => {
  ElMessageBox.confirm('确定要清空所有历史记录吗？', '确认清空', {
    confirmButtonText: '确定',
    cancelButtonText: '取消',
    type: 'warning'
  }).then(() => {
    historyList.value = []
    localStorage.removeItem('ai_generation_history')
    ElMessage.success('历史记录已清空')
  }).catch(() => {
    // 取消操作
  })
}

// ==================== 模板方法 ====================
const applyTemplate = (template: PromptTemplate) => {
  selectedGenerateType.value = template.type
  contextText.value = template.content
  activeFunction.value = 'generate'
  ElMessage.success(`已应用模板：${template.title}`)
}

// ==================== 设置方法 ====================
const saveSettings = () => {
  localStorage.setItem('ai_assistant_settings', JSON.stringify(aiSettings))
  showSettings.value = false
  ElMessage.success('设置已保存')
}

const captureHotkey = (event: KeyboardEvent) => {
  event.preventDefault()
  
  const keys = []
  if (event.ctrlKey) keys.push('Ctrl')
  if (event.altKey) keys.push('Alt')
  if (event.shiftKey) keys.push('Shift')
  
  // 排除修饰键本身
  if (!['Control', 'Alt', 'Shift'].includes(event.key)) {
    keys.push(event.key.toUpperCase())
  }
  
  aiSettings.hotkey = keys.join('+')
}

const handleGlobalHotkey = (event: KeyboardEvent) => {
  const hotkey = aiSettings.hotkey.toLowerCase().split('+')
  const pressed = []
  
  if (event.ctrlKey) pressed.push('ctrl')
  if (event.altKey) pressed.push('alt')
  if (event.shiftKey) pressed.push('shift')
  pressed.push(event.key.toLowerCase())
  
  if (hotkey.sort().join('+') === pressed.sort().join('+')) {
    handleGenerate()
  }
}

// ==================== 工具方法 ====================
const getTypeLabel = (type: string): string => {
  const typeMap: Record<string, string> = {
    'continue_writing': '继续写作',
    'polish': '润色修改',
    'expand': '扩写段落',
    'chapter_title': '章节标题',
    'chapter_outline': '章节大纲',
    'character_dialogue': '角色对话',
    'scene_description': '场景描写',
    'conflict_design': '冲突设计',
    'foreshadowing': '伏笔设置'
  }
  return typeMap[type] || type
}

const formatTime = (time: string): string => {
  const date = new Date(time)
  return date.toLocaleDateString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  })
}
</script>

<style scoped lang="scss">
.ai-assistant-panel {
  height: 100%;
  display: flex;
  flex-direction: column;
  background-color: #f8f9fa;
}

.panel-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 16px 20px;
  background-color: white;
  border-bottom: 1px solid #e4e7ed;
  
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

.ai-functions {
  flex: 1;
  overflow: hidden;
  
  .function-tabs {
    height: 100%;
    
    :deep(.el-tabs__content) {
      height: calc(100% - 55px);
      overflow-y: auto;
      padding: 16px;
    }
  }
}

.function-content {
  height: 100%;
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.generate-type {
  .type-selector {
    width: 100%;
  }
}

.generate-params {
  background-color: white;
  border-radius: 8px;
  padding: 16px;
  border: 1px solid #e4e7ed;
  
  .params-title {
    margin: 0 0 16px 0;
    font-size: 14px;
    font-weight: 600;
    color: #303133;
  }
  
  .param-item {
    display: flex;
    align-items: center;
    margin-bottom: 12px;
    
    &:last-child {
      margin-bottom: 0;
    }
    
    .param-label {
      width: 60px;
      font-size: 13px;
      color: #606266;
      flex-shrink: 0;
    }
    
    .param-input {
      flex: 1;
    }
  }
}

.context-input {
  flex: 1;
  display: flex;
  flex-direction: column;
  
  .context-title {
    margin: 0 0 8px 0;
    font-size: 14px;
    font-weight: 600;
    color: #303133;
  }
  
  .context-tips {
    margin-top: 8px;
    font-size: 12px;
    color: #909399;
    display: flex;
    align-items: center;
    gap: 6px;
    
    .el-icon {
      font-size: 14px;
      color: #409eff;
    }
  }
}

.generate-actions {
  text-align: center;
  padding: 16px 0;
  
  .generate-btn {
    width: 100%;
    height: 40px;
    font-size: 14px;
  }
}

.history-content {
  height: 100%;
  display: flex;
  flex-direction: column;
  
  .empty-history {
    flex: 1;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  
  .history-list {
    flex: 1;
    overflow-y: auto;
    
    .history-item {
      background-color: white;
      border-radius: 8px;
      padding: 12px;
      margin-bottom: 12px;
      border: 1px solid #e4e7ed;
      cursor: pointer;
      transition: all 0.3s;
      
      &:hover {
        transform: translateY(-2px);
        box-shadow: 0 4px 12px rgba(0, 0, 0, 0.1);
      }
      
      .history-header {
        display: flex;
        justify-content: space-between;
        align-items: center;
        margin-bottom: 8px;
        
        .history-title {
          font-weight: 600;
          color: #303133;
          font-size: 14px;
        }
        
        .history-time {
          font-size: 12px;
          color: #909399;
        }
      }
      
      .history-preview {
        font-size: 13px;
        color: #606266;
        line-height: 1.5;
        margin-bottom: 8px;
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      
      .history-tags {
        display: flex;
        gap: 6px;
      }
    }
  }
  
  .history-pagination {
    padding: 16px 0;
    text-align: center;
  }
}

.templates-content {
  .templates-list {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
    gap: 16px;
    
    .template-item {
      background-color: white;
      border-radius: 8px;
      padding: 16px;
      border: 1px solid #e4e7ed;
      cursor: pointer;
      transition: all 0.3s;
      
      &:hover {
        transform: translateY(-2px);
        box-shadow: 0 4px 12px rgba(0, 0, 0, 0.1);
      }
      
      .template-header {
        display: flex;
        align-items: center;
        gap: 8px;
        margin-bottom: 8px;
        
        .el-icon {
          color: #e6a23c;
        }
        
        .template-title {
          font-weight: 600;
          color: #303133;
          font-size: 14px;
        }
      }
      
      .template-description {
        font-size: 12px;
        color: #606266;
        line-height: 1.5;
        margin-bottom: 12px;
      }
      
      .template-tags {
        display: flex;
        flex-wrap: wrap;
        gap: 4px;
      }
    }
  }
}

.result-container {
  height: 100%;
  display: flex;
  flex-direction: column;
  
  .result-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 20px;
    padding-bottom: 16px;
    border-bottom: 1px solid #e4e7ed;
    
    .result-info {
      display: flex;
      align-items: center;
      gap: 16px;
      font-size: 14px;
      
      .result-type {
        background-color: #409eff;
        color: white;
        padding: 4px 8px;
        border-radius: 4px;
      }
      
      .result-word-count,
      .result-time {
        color: #909399;
      }
    }
  }
  
  .result-content {
    flex: 1;
    overflow: hidden;
    
    .result-textarea {
      height: 100%;
      
      :deep(.el-textarea__inner) {
        font-family: 'Monaco', 'Menlo', 'Consolas', monospace;
        line-height: 1.6;
        resize: none;
      }
    }
  }
  
  .result-actions-bottom {
    margin-top: 20px;
    padding-top: 20px;
    border-top: 1px solid #e4e7ed;
    text-align: center;
  }
}

.settings-content {
  .el-form-item {
    .slider-value {
      margin-left: 12px;
      color: #409eff;
      font-weight: 600;
    }
  }
}

.settings-footer {
  display: flex;
  justify-content: flex-end;
  gap: 12px;
}

// 响应式调整
@media (max-width: 768px) {
  .templates-content {
    .templates-list {
      grid-template-columns: 1fr;
    }
  }
}
</style>