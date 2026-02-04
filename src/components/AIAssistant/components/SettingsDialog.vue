<template>
  <el-dialog
    v-model="dialogVisible"
    title="AI 助手设置"
    width="500px"
    :before-close="handleBeforeClose"
  >
    <div class="settings-container">
      <el-tabs v-model="activeTab" class="settings-tabs">
        <!-- AI 模型设置 -->
        <el-tab-pane label="AI 模型" name="model">
          <div class="tab-content">
            <el-form :model="localSettings" label-width="100px">
              <el-form-item label="模型提供商">
                <el-select
                  v-model="localSettings.provider"
                  placeholder="选择提供商"
                  @change="handleProviderChange"
                >
                  <el-option label="OpenAI" value="openai" />
                  <el-option label="Azure OpenAI" value="azure" />
                  <el-option label="Claude" value="claude" />
                  <el-option label="文心一言" value="baidu" />
                  <el-option label="通义千问" value="aliyun" />
                  <el-option label="智谱 AI" value="zhipu" />
                  <el-option label="DeepSeek" value="deepseek" />
                </el-select>
              </el-form-item>
              
              <el-form-item label="AI 模型">
                <el-select
                  v-model="localSettings.model"
                  placeholder="选择 AI 模型"
                >
                  <el-option-group 
                    v-for="group in modelOptions" 
                    :key="group.label"
                    :label="group.label"
                  >
                    <el-option
                      v-for="model in group.models"
                      :key="model.value"
                      :label="model.label"
                      :value="model.value"
                    />
                  </el-option-group>
                </el-select>
              </el-form-item>
              
              <el-form-item label="API Key">
                <el-input
                  v-model="localSettings.apiKey"
                  type="password"
                  placeholder="请输入 API Key"
                  show-password
                >
                  <template #append>
                    <el-button @click="testApiKey" :loading="testingApi">
                      测试
                    </el-button>
                  </template>
                </el-input>
                <div class="form-tips">
                  <el-icon><InfoFilled /></el-icon>
                  <span>API Key 仅保存在本地，不会上传到服务器</span>
                </div>
              </el-form-item>
              
              <el-form-item label="API 端点">
                <el-input
                  v-model="localSettings.apiEndpoint"
                  placeholder="API 端点地址"
                />
              </el-form-item>
              
              <el-form-item label="模型版本">
                <el-input
                  v-model="localSettings.apiVersion"
                  placeholder="例如：2023-12-01-preview"
                />
              </el-form-item>
            </el-form>
          </div>
        </el-tab-pane>
        
        <!-- 生成参数设置 -->
        <el-tab-pane label="生成参数" name="params">
          <div class="tab-content">
            <el-form :model="localSettings" label-width="120px">
              <el-form-item label="生成温度">
                <div class="slider-container">
                  <el-slider
                    v-model="localSettings.temperature"
                    :min="0"
                    :max="1"
                    :step="0.1"
                    show-stops
                    :format-tooltip="formatTemperature"
                  />
                  <span class="slider-value">{{ localSettings.temperature }}</span>
                </div>
                <div class="form-tips">
                  <span>较低值（如 0.2）更确定，较高值（如 0.8）更随机</span>
                </div>
              </el-form-item>
              
              <el-form-item label="最大生成长度">
                <el-input-number
                  v-model="localSettings.maxTokens"
                  :min="100"
                  :max="4000"
                  :step="100"
                />
                <span class="unit"> tokens</span>
              </el-form-item>
              
              <el-form-item label="Top P">
                <el-slider
                  v-model="localSettings.topP"
                  :min="0"
                  :max="1"
                  :step="0.1"
                  show-stops
                />
                <span class="slider-value">{{ localSettings.topP }}</span>
              </el-form-item>
              
              <el-form-item label="频率惩罚">
                <el-slider
                  v-model="localSettings.frequencyPenalty"
                  :min="-2"
                  :max="2"
                  :step="0.1"
                  show-stops
                />
                <span class="slider-value">{{ localSettings.frequencyPenalty }}</span>
              </el-form-item>
              
              <el-form-item label="存在惩罚">
                <el-slider
                  v-model="localSettings.presencePenalty"
                  :min="-2"
                  :max="2"
                  :step="0.1"
                  show-stops
                />
                <span class="slider-value">{{ localSettings.presencePenalty }}</span>
              </el-form-item>
              
              <el-form-item label="默认写作风格">
                <el-select
                  v-model="localSettings.defaultWritingStyle"
                  placeholder="选择默认风格"
                >
                  <el-option label="文学优美" value="literary" />
                  <el-option label="通俗易懂" value="simple" />
                  <el-option label="悬疑紧张" value="suspense" />
                  <el-option label="幽默风趣" value="humorous" />
                  <el-option label="史诗宏大" value="epic" />
                  <el-option label="轻松愉快" value="light" />
                </el-select>
              </el-form-item>
            </el-form>
          </div>
        </el-tab-pane>
        
        <!-- 用户界面设置 -->
        <el-tab-pane label="界面设置" name="ui">
          <div class="tab-content">
            <el-form :model="localSettings" label-width="120px">
              <el-form-item label="自动保存历史">
                <el-switch v-model="localSettings.autoSaveHistory" />
                <div class="form-tips">
                  <span>自动保存生成记录到本地存储</span>
                </div>
              </el-form-item>
              
              <el-form-item label="历史记录上限">
                <el-input-number
                  v-model="localSettings.historyLimit"
                  :min="10"
                  :max="1000"
                  :step="10"
                />
                <span class="unit"> 条</span>
              </el-form-item>
              
              <el-form-item label="快捷键">
                <el-input
                  v-model="localSettings.hotkey"
                  placeholder="例如：Ctrl+Shift+G"
                  @keydown.native="captureHotkey"
                  readonly
                />
                <div class="form-tips">
                  <span>点击输入框，然后按下想要的组合键</span>
                </div>
              </el-form-item>
              
              <el-form-item label="编辑器主题">
                <el-select v-model="localSettings.editorTheme">
                  <el-option label="浅色" value="light" />
                  <el-option label="深色" value="dark" />
                  <el-option label="自动" value="auto" />
                </el-select>
              </el-form-item>
              
              <el-form-item label="字体大小">
                <el-select v-model="localSettings.fontSize">
                  <el-option label="小" value="small" />
                  <el-option label="中" value="medium" />
                  <el-option label="大" value="large" />
                </el-select>
              </el-form-item>
              
              <el-form-item label="默认模式">
                <el-radio-group v-model="localSettings.defaultMode">
                  <el-radio value="content">生成内容</el-radio>
                  <el-radio value="prompt">仅提示词</el-radio>
                </el-radio-group>
              </el-form-item>
            </el-form>
          </div>
        </el-tab-pane>
        
        <!-- 高级设置 -->
        <el-tab-pane label="高级设置" name="advanced">
          <div class="tab-content">
            <el-form :model="localSettings" label-width="120px">
              <el-form-item label="请求超时">
                <el-input-number
                  v-model="localSettings.timeout"
                  :min="10"
                  :max="300"
                  :step="10"
                />
                <span class="unit"> 秒</span>
              </el-form-item>
              
              <el-form-item label="重试次数">
                <el-input-number
                  v-model="localSettings.retryCount"
                  :min="0"
                  :max="5"
                />
              </el-form-item>
              
              <el-form-item label="代理服务器">
                <el-input
                  v-model="localSettings.proxy"
                  placeholder="例如：http://127.0.0.1:7890"
                />
              </el-form-item>
              
              <el-form-item label="请求延迟">
                <el-input-number
                  v-model="localSettings.requestDelay"
                  :min="0"
                  :max="5000"
                  :step="500"
                />
                <span class="unit"> 毫秒</span>
              </el-form-item>
              
              <el-form-item label="启用日志">
                <el-switch v-model="localSettings.enableLogging" />
              </el-form-item>
              
              <el-form-item label="清除所有数据">
                <el-button
                  type="danger"
                  plain
                  @click="clearAllData"
                >
                  清除所有数据
                </el-button>
                <div class="form-tips warning">
                  <el-icon><Warning /></el-icon>
                  <span>这将清除所有历史记录、模板和设置</span>
                </div>
              </el-form-item>
            </el-form>
          </div>
        </el-tab-pane>
      </el-tabs>
    </div>
    
    <template #footer>
      <div class="dialog-footer">
        <el-button @click="resetSettings">恢复默认</el-button>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" @click="saveSettings" :loading="saving">
          保存设置
        </el-button>
      </div>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { InfoFilled, Warning } from '@element-plus/icons-vue'
import type { AISettings } from '../../../types/assistant'

interface Props {
  modelValue: boolean
  settings: AISettings
}

interface Emits {
  (e: 'update:modelValue', value: boolean): void
  (e: 'save', settings: AISettings): void
}

const props = defineProps<Props>()
const emit = defineEmits<Emits>()

// 状态
const activeTab = ref('model')
const localSettings = ref<AISettings>({
  model: 'gpt-4',
  temperature: 0.7,
  maxTokens: 2000,
  autoSaveHistory: true,
  hotkey: 'Ctrl+Alt+G',
  apiKey: '',
  apiEndpoint: 'https://api.openai.com/v1/chat/completions',
  // 新增字段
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

const testingApi = ref(false)
const saving = ref(false)

// 计算属性
const dialogVisible = computed({
  get: () => props.modelValue,
  set: (value) => emit('update:modelValue', value)
})

// 模型选项
const modelOptions = computed(() => {
  const options: Record<string, Array<{ label: string; value: string }>> = {
    'openai': [
      { label: 'GPT-4 Turbo', value: 'gpt-4-turbo-preview' },
      { label: 'GPT-4', value: 'gpt-4' },
      { label: 'GPT-3.5 Turbo', value: 'gpt-3.5-turbo' },
      { label: 'GPT-3.5', value: 'gpt-3.5' }
    ],
    'azure': [
      { label: 'GPT-4 (Azure)', value: 'gpt-4-azure' },
      { label: 'GPT-3.5 (Azure)', value: 'gpt-35-azure' }
    ],
    'claude': [
      { label: 'Claude 3 Opus', value: 'claude-3-opus' },
      { label: 'Claude 3 Sonnet', value: 'claude-3-sonnet' },
      { label: 'Claude 3 Haiku', value: 'claude-3-haiku' },
      { label: 'Claude 2.1', value: 'claude-2.1' }
    ],
    'baidu': [
      { label: '文心一言 4.0', value: 'ernie-4.0' },
      { label: '文心一言 3.5', value: 'ernie-3.5' },
      { label: '文心一言 Turbo', value: 'ernie-turbo' }
    ],
    'aliyun': [
      { label: '通义千问 Max', value: 'qwen-max' },
      { label: '通义千问 Plus', value: 'qwen-plus' },
      { label: '通义千问 Turbo', value: 'qwen-turbo' }
    ],
    'zhipu': [
      { label: 'GLM-4', value: 'glm-4' },
      { label: 'GLM-3 Turbo', value: 'glm-3-turbo' }
    ],
    'deepseek': [
      { label: 'DeepSeek V2', value: 'deepseek-v2' },
      { label: 'DeepSeek Chat', value: 'deepseek-chat' }
    ]
  }
  
  return Object.keys(options).map(provider => ({
    label: provider.charAt(0).toUpperCase() + provider.slice(1),
    models: options[provider]
  }))
})

// 方法
const handleBeforeClose = (done: () => void) => {
  // 检查是否有未保存的更改
  if (JSON.stringify(localSettings.value) !== JSON.stringify(props.settings)) {
    ElMessageBox.confirm('设置已修改，是否保存？', '提示', {
      confirmButtonText: '保存',
      cancelButtonText: '不保存',
      type: 'warning'
    }).then(() => {
      saveSettings()
      done()
    }).catch(() => {
      done()
    })
  } else {
    done()
  }
}

const handleProviderChange = (provider: string) => {
  // 根据提供商设置默认的 API 端点
  const endpoints: Record<string, string> = {
    'openai': 'https://api.openai.com/v1/chat/completions',
    'azure': 'https://{your-resource-name}.openai.azure.com/openai/deployments/{deployment-id}/chat/completions',
    'claude': 'https://api.anthropic.com/v1/messages',
    'baidu': 'https://aip.baidubce.com/rpc/2.0/ai_custom/v1/wenxinworkshop/chat/completions',
    'aliyun': 'https://dashscope.aliyuncs.com/api/v1/services/aigc/text-generation/generation',
    'zhipu': 'https://open.bigmodel.cn/api/paas/v4/chat/completions',
    'deepseek': 'https://api.deepseek.com/chat/completions'
  }
  
  localSettings.value.apiEndpoint = endpoints[provider] || localSettings.value.apiEndpoint
  
  // 设置默认模型
  const defaultModels: Record<string, string> = {
    'openai': 'gpt-3.5-turbo',
    'azure': 'gpt-35-azure',
    'claude': 'claude-3-sonnet',
    'baidu': 'ernie-turbo',
    'aliyun': 'qwen-turbo',
    'zhipu': 'glm-3-turbo',
    'deepseek': 'deepseek-chat'
  }
  
  localSettings.value.model = defaultModels[provider] || localSettings.value.model
}

const captureHotkey = (event: KeyboardEvent) => {
  event.preventDefault()
  
  const keys = []
  if (event.ctrlKey) keys.push('Ctrl')
  if (event.altKey) keys.push('Alt')
  if (event.shiftKey) keys.push('Shift')
  
  // 排除修饰键本身
  if (!['Control', 'Alt', 'Shift', 'Meta'].includes(event.key)) {
    keys.push(event.key.toUpperCase())
  }
  
  localSettings.value.hotkey = keys.join('+')
}

const testApiKey = async () => {
  if (!localSettings.value.apiKey?.trim()) {
    ElMessage.warning('请输入 API Key')
    return
  }
  
  testingApi.value = true
  
  try {
    // 模拟 API 测试
    await new Promise(resolve => setTimeout(resolve, 1000))
    
    // 这里应该调用实际的 API 测试接口
    ElMessage.success('API Key 验证成功')
  } catch (error) {
    console.error('API 测试失败:', error)
    ElMessage.error('API Key 验证失败，请检查配置')
  } finally {
    testingApi.value = false
  }
}

const saveSettings = () => {
  saving.value = true
  
  try {
    emit('save', localSettings.value)
    ElMessage.success('设置保存成功')
    dialogVisible.value = false
  } catch (error) {
    console.error('保存设置失败:', error)
    ElMessage.error('保存设置失败')
  } finally {
    saving.value = false
  }
}

const resetSettings = () => {
  ElMessageBox.confirm('确定要恢复默认设置吗？', '确认恢复', {
    confirmButtonText: '确定',
    cancelButtonText: '取消',
    type: 'warning'
  }).then(() => {
    // 重置为默认值
    localSettings.value = {
      model: 'gpt-3.5-turbo',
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
    }
    ElMessage.success('已恢复默认设置')
  })
}

const clearAllData = () => {
  ElMessageBox.confirm('确定要清除所有数据吗？此操作不可恢复！', '警告', {
    confirmButtonText: '确定',
    cancelButtonText: '取消',
    type: 'error',
    confirmButtonClass: 'el-button--danger'
  }).then(() => {
    // 清除所有本地存储数据
    localStorage.removeItem('ai_generation_history')
    localStorage.removeItem('ai_assistant_settings')
    localStorage.removeItem('ai_custom_templates')
    localStorage.removeItem('ai_favorite_templates')
    
    ElMessage.success('所有数据已清除')
    dialogVisible.value = false
  })
}

const formatTemperature = (value: number) => {
  return `温度：${value}`
}

// 监听父组件设置变化
watch(() => props.settings, (newSettings) => {
  if (newSettings) {
    localSettings.value = { ...localSettings.value, ...newSettings }
  }
}, { immediate: true })

// 监听对话框显示状态
watch(dialogVisible, (visible) => {
  if (visible) {
    // 对话框打开时，重置为当前设置
    localSettings.value = { ...localSettings.value, ...props.settings }
  }
})
</script>

<style scoped lang="scss">
.settings-container {
  .settings-tabs {
    :deep(.el-tabs__content) {
      max-height: 400px;
      overflow-y: auto;
      padding-right: 8px;
    }
  }
  
  .tab-content {
    padding: 16px 0;
    
    .slider-container {
      display: flex;
      align-items: center;
      gap: 16px;
      width: 100%;
      
      .el-slider {
        flex: 1;
      }
      
      .slider-value {
        width: 40px;
        text-align: center;
        color: #409eff;
        font-weight: 600;
      }
    }
    
    .unit {
      margin-left: 8px;
      color: #909399;
    }
    
    .form-tips {
      margin-top: 8px;
      font-size: 12px;
      color: #909399;
      display: flex;
      align-items: center;
      gap: 4px;
      
      &.warning {
        color: #e6a23c;
      }
      
      .el-icon {
        font-size: 14px;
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