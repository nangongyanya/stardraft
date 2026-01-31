<template>
  <el-dialog
    v-model="dialogVisible"
    :title="dialogTitle"
    width="70%"
    fullscreen
    :before-close="handleBeforeClose"
    class="result-dialog"
  >
    <div class="result-container">
      <!-- 结果头部 -->
      <div class="result-header">
        <div class="result-info">
          <div class="info-item">
            <el-tag :type="resultMode === 'content' ? 'success' : 'warning'">
              {{ resultMode === 'content' ? '生成内容' : '提示词' }}
            </el-tag>
          </div>
          <div class="info-item">
            <el-icon><Document /></el-icon>
            <span class="info-label">类型：</span>
            <span class="info-value">{{ typeLabel }}</span>
          </div>
          <div class="info-item">
            <el-icon><Sort /></el-icon>
            <span class="info-label">字数：</span>
            <span class="info-value">{{ result?.wordCount || 0 }}字</span>
          </div>
          <div class="info-item">
            <el-icon><Clock /></el-icon>
            <span class="info-label">时间：</span>
            <span class="info-value">{{ formattedTime }}</span>
          </div>
        </div>
        
        <div class="result-actions">
          <el-button-group>
            <el-tooltip content="复制内容" placement="top">
              <el-button @click="$emit('copy')">
                <el-icon><CopyDocument /></el-icon>
              </el-button>
            </el-tooltip>
            
            <el-tooltip content="下载为文件" placement="top">
              <el-button @click="downloadContent">
                <el-icon><Download /></el-icon>
              </el-button>
            </el-tooltip>
            
            <el-tooltip content="保存到模板" placement="top">
              <el-button @click="$emit('save-template')">
                <el-icon><Star /></el-icon>
              </el-button>
            </el-tooltip>
          </el-button-group>
        </div>
      </div>

      <!-- 结果内容 -->
      <div class="result-content">
        <div v-if="resultMode === 'prompt'" class="prompt-header">
          <h4 class="section-title">
            <el-icon><Promotion /></el-icon>
            <span>生成的提示词</span>
            <span class="prompt-tip">（可直接用于 AI 工具）</span>
          </h4>
          
          <div class="prompt-meta">
            <el-tag size="small" type="info">{{ resultParamsLabel }}</el-tag>
          </div>
        </div>
        
        <div class="content-editor">
          <el-input
            v-model="content"
            type="textarea"
            :rows="20"
            resize="none"
            class="result-textarea"
            @input="handleContentChange"
          />
          
          <div class="editor-tools">
            <el-button-group size="small">
              <el-button @click="formatContent('markdown')">
                <el-icon><Document /></el-icon>
                Markdown
              </el-button>
              <el-button @click="formatContent('plain')">
                <el-icon><Edit /></el-icon>
                纯文本
              </el-button>
              <el-button @click="formatContent('json')">
                <el-icon><DataLine /></el-icon>
                JSON
              </el-button>
            </el-button-group>
            
            <div class="word-count">
              <span>{{ wordCount }} 字</span>
              <span class="char-count">{{ charCount }} 字符</span>
            </div>
          </div>
        </div>
        
        <!-- 参数展示 -->
        <div v-if="result?.params && Object.keys(result.params).length > 0" class="params-section">
          <h4 class="section-title">
            <el-icon><SetUp /></el-icon>
            <span>生成参数</span>
          </h4>
          
          <div class="params-grid">
            <div 
              v-for="(value, key) in result.params" 
              :key="key"
              class="param-display"
            >
              <div class="param-key">{{ formatParamKey(key) }}</div>
              <div class="param-value">{{ formatParamValue(value) }}</div>
            </div>
          </div>
        </div>
      </div>

      <!-- 结果底部操作 -->
      <div class="result-footer">
        <div class="footer-left">
          <el-button-group>
            <el-button 
              type="primary" 
              @click="$emit('apply')"
              :disabled="!content.trim()"
            >
              <el-icon><Check /></el-icon>
              {{ resultMode === 'content' ? '应用到编辑区' : '使用此提示词' }}
            </el-button>
            
            <el-button @click="$emit('regenerate')">
              <el-icon><Refresh /></el-icon>
              重新生成
            </el-button>
            
            <el-button 
              type="danger" 
              plain
              @click="$emit('discard')"
            >
              <el-icon><Delete /></el-icon>
              丢弃
            </el-button>
          </el-button-group>
        </div>
        
        <div class="footer-right">
          <el-button 
            size="small" 
            @click="toggleFullscreen"
            :icon="isFullscreen ? 'FullScreen' : 'FullScreen'"
          >
            {{ isFullscreen ? '退出全屏' : '全屏' }}
          </el-button>
        </div>
      </div>
    </div>
  </el-dialog>
</template>

<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { ElMessage } from 'element-plus'
import {
  Document,
  Sort,
  Clock,
  CopyDocument,
  Download,
  Star,
  Promotion,
  SetUp,
  Check,
  Refresh,
  Delete,
  FullScreen,
  Edit,
  DataLine
} from '@element-plus/icons-vue'
import type { GenerateResult } from '../types'

interface Props {
  modelValue: boolean
  result: GenerateResult | null
}

interface Emits {
  (e: 'update:modelValue', value: boolean): void
  (e: 'apply'): void
  (e: 'regenerate'): void
  (e: 'copy'): void
  (e: 'save-template'): void
  (e: 'discard'): void
}

const props = defineProps<Props>()
const emit = defineEmits<Emits>()

// 状态
const content = ref('')
const isFullscreen = ref(false)

// 计算属性
const dialogVisible = computed({
  get: () => props.modelValue,
  set: (value) => emit('update:modelValue', value)
})

const dialogTitle = computed(() => {
  if (!props.result) return '生成结果'
  return `${typeLabel.value} - ${props.result.title}`
})

const typeLabel = computed(() => {
  if (!props.result) return ''
  
  const typeMap: Record<string, string> = {
    'novel_outline': '小说大纲',
    'chapter_outline_multi': '章节大纲',
    'chapter_content': '章节内容',
    'continue_writing': '继续写作',
    'polish': '润色修改',
    'expand': '扩写段落',
    'condense': '缩写精简',
    'character_dialogue': '角色对话',
    'scene_description': '场景描写',
    'conflict_design': '冲突设计',
    'foreshadowing': '伏笔设置',
    'plot_twist': '情节转折'
  }
  
  return typeMap[props.result.type] || props.result.type
})

const resultMode = computed(() => {
  return props.result?.mode || 'content'
})

const formattedTime = computed(() => {
  if (!props.result?.createdAt) return ''
  
  const date = new Date(props.result.createdAt)
  return date.toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  })
})

const resultParamsLabel = computed(() => {
  if (!props.result?.params) return '无参数'
  
  const params = props.result.params
  if (typeof params === 'string') {
    return params.length > 20 ? params.substring(0, 20) + '...' : params
  }
  
  const keys = Object.keys(params)
  return `${keys.length} 个参数`
})

const wordCount = computed(() => {
  return content.value.replace(/\s/g, '').length
})

const charCount = computed(() => {
  return content.value.length
})

// 方法
const handleBeforeClose = (done: () => void) => {
  if (content.value.trim()) {
    ElMessage.info('结果已保留，可在历史记录中查看')
  }
  done()
}

const handleContentChange = (value: string) => {
  content.value = value
}

const downloadContent = () => {
  if (!content.value.trim()) {
    ElMessage.warning('没有内容可下载')
    return
  }
  
  try {
    const blob = new Blob([content.value], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    const fileName = props.result?.title || `ai_result_${Date.now()}.txt`
    
    a.href = url
    a.download = fileName
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
    
    ElMessage.success('下载成功')
  } catch (error) {
    console.error('下载失败:', error)
    ElMessage.error('下载失败')
  }
}

const formatContent = (format: 'markdown' | 'plain' | 'json') => {
  if (!content.value.trim()) return
  
  switch (format) {
    case 'markdown':
      // 简单的 Markdown 格式化
      content.value = content.value
        .replace(/^#{1,6}\s+/gm, '') // 移除原有标题
        .replace(/\n{3,}/g, '\n\n') // 标准化空行
        .trim()
      break
      
    case 'plain':
      // 转换为纯文本
      content.value = content.value
        .replace(/[#*_`~]/g, '') // 移除 Markdown 符号
        .replace(/\n{3,}/g, '\n\n')
        .trim()
      break
      
    case 'json':
      // 尝试格式化为 JSON
      try {
        const json = JSON.parse(content.value)
        content.value = JSON.stringify(json, null, 2)
      } catch {
        ElMessage.warning('内容不是有效的 JSON')
      }
      break
  }
}

const formatParamKey = (key: string): string => {
  const keyMap: Record<string, string> = {
    'novelName': '作品名称',
    'genre': '作品类型',
    'theme': '核心主题',
    'targetWordCount': '目标字数',
    'targetAudience': '目标读者',
    'summary': '故事梗概',
    'characters': '主要角色',
    'startChapter': '起始章节',
    'endChapter': '结束章节',
    'overallOutline': '整体大纲',
    'prevContent': '前情提要',
    'currentProgress': '当前进展',
    'characterStatus': '角色状态',
    'chapterNumber': '章节序号',
    'chapterTitle': '章节标题',
    'writingStyle': '写作风格',
    'perspective': '叙述视角',
    'prevChapterContent': '上一章内容',
    'currentChapterOutline': '本章大纲',
    'nextChapterOutline': '下一章大纲',
    'storyFlow': '故事脉络',
    'keyPlotPoints': '关键情节',
    'themes': '体现主题',
    'characterCards': '角色卡',
    'scenes': '场景设定',
    'continueFrom': '续写起始'
  }
  
  return keyMap[key] || key
}

const formatParamValue = (value: any): string => {
  if (value === null || value === undefined) return '未设置'
  
  if (typeof value === 'string') {
    return value.length > 50 ? value.substring(0, 50) + '...' : value
  }
  
  if (typeof value === 'object') {
    try {
      const str = JSON.stringify(value)
      return str.length > 100 ? str.substring(0, 100) + '...' : str
    } catch {
      return '[复杂对象]'
    }
  }
  
  return String(value)
}

const toggleFullscreen = () => {
  isFullscreen.value = !isFullscreen.value
  
  const dialogEl = document.querySelector('.result-dialog .el-dialog')
  if (dialogEl) {
    if (isFullscreen.value) {
      dialogEl.classList.add('fullscreen-mode')
    } else {
      dialogEl.classList.remove('fullscreen-mode')
    }
  }
}

// 监听结果变化
watch(() => props.result, (newResult) => {
  if (newResult) {
    content.value = newResult.content || ''
  }
}, { immediate: true })
</script>

<style scoped lang="scss">
.result-dialog {
  :deep(.el-dialog) {
    margin: 20px;
    max-height: calc(100vh - 40px);
    
    &.fullscreen-mode {
      margin: 0;
      width: 100% !important;
      height: 100vh !important;
    }
  }
}

.result-container {
  height: 100%;
  display: flex;
  flex-direction: column;
}

.result-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding-bottom: 16px;
  margin-bottom: 20px;
  border-bottom: 1px solid #e4e7ed;
  
  .result-info {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 16px;
    
    .info-item {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 14px;
      color: #606266;
      
      .el-icon {
        color: #909399;
        font-size: 16px;
      }
      
      .info-label {
        color: #909399;
      }
      
      .info-value {
        color: #303133;
        font-weight: 500;
      }
    }
  }
}

.result-content {
  flex: 1;
  overflow-y: auto;
  padding-right: 8px;
  
  .prompt-header {
    margin-bottom: 20px;
    
    .section-title {
      display: flex;
      align-items: center;
      gap: 8px;
      margin: 0 0 12px 0;
      font-size: 14px;
      font-weight: 600;
      color: #303133;
      
      .prompt-tip {
        font-size: 12px;
        color: #909399;
        font-weight: normal;
      }
    }
    
    .prompt-meta {
      display: flex;
      gap: 8px;
    }
  }
  
  .content-editor {
    margin-bottom: 24px;
    
    .result-textarea {
      margin-bottom: 12px;
      
      :deep(.el-textarea__inner) {
        font-family: 'Monaco', 'Menlo', 'Consolas', monospace;
        line-height: 1.6;
        font-size: 14px;
        padding: 16px;
        background-color: #f8f9fa;
      }
    }
    
    .editor-tools {
      display: flex;
      justify-content: space-between;
      align-items: center;
      
      .word-count {
        font-size: 12px;
        color: #909399;
        
        .char-count {
          margin-left: 12px;
          color: #606266;
        }
      }
    }
  }
  
  .params-section {
    margin-top: 24px;
    padding-top: 24px;
    border-top: 1px solid #e4e7ed;
    
    .section-title {
      display: flex;
      align-items: center;
      gap: 8px;
      margin: 0 0 16px 0;
      font-size: 14px;
      font-weight: 600;
      color: #303133;
    }
    
    .params-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(250px, 1fr));
      gap: 12px;
      
      .param-display {
        background-color: #f8f9fa;
        border-radius: 6px;
        padding: 12px;
        border: 1px solid #e4e7ed;
        
        .param-key {
          font-size: 12px;
          color: #909399;
          margin-bottom: 4px;
        }
        
        .param-value {
          font-size: 13px;
          color: #303133;
          word-break: break-all;
          line-height: 1.4;
        }
      }
    }
  }
}

.result-footer {
  margin-top: 20px;
  padding-top: 20px;
  border-top: 1px solid #e4e7ed;
  display: flex;
  justify-content: space-between;
  align-items: center;
  
  .footer-left {
    .el-button-group {
      .el-button {
        &:first-child {
          border-radius: 4px 0 0 4px;
        }
        
        &:last-child {
          border-radius: 0 4px 4px 0;
        }
      }
    }
  }
}
</style>