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
      <!-- 结果头部信息区域 -->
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
          </el-button-group>
        </div>
      </div>

      <!-- 结果内容展示区域 -->
      <div class="result-content">
        <!-- 提示词模式头部 -->
        <div v-if="resultMode === 'prompt'" class="prompt-header">
          <h4 class="section-title">
            <el-icon><Promotion /></el-icon>
            <span>生成的提示词</span>
            <span class="prompt-tip">（可直接用于 AI 工具）</span>
          </h4>
        </div>
        
        <!-- 内容编辑区域 -->
        <div class="content-editor">
          <el-input
            v-model="content"
            type="textarea"
            :rows="20"
            resize="none"
            class="result-textarea"
            @input="handleContentChange"
          />
          
          <!-- 内容编辑工具栏 -->
          <div v-if="resultMode === 'content'" class="editor-tools">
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
      </div>

      <!-- 结果底部操作区域 -->
      <div v-if="resultMode === 'content'" class="result-footer">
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
          >
            <el-icon><FullScreen /></el-icon> {{ isFullscreen ? '退出全屏' : '全屏' }}
          </el-button>
        </div>
      </div>
    </div>
  </el-dialog>
</template>

<script setup lang="ts">
// ============================================================================
// 导入依赖模块
// ============================================================================

import { ref, computed, watch } from 'vue'
import { ElMessage } from 'element-plus'
import {
  Document,
  Sort,
  Clock,
  CopyDocument,
  Download,
  Promotion,
  Check,
  Refresh,
  Delete,
  FullScreen,
  Edit,
  DataLine
} from '@element-plus/icons-vue'
import type { GenerateResult } from '../../../types/assistant'

// ============================================================================
// 接口定义
// ============================================================================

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

// ============================================================================
// Props 和 Emits 定义
// ============================================================================

const props = defineProps<Props>()
const emit = defineEmits<Emits>()

// ============================================================================
// 响应式状态管理
// ============================================================================

// 内容编辑状态
const content = ref('')

// 全屏显示状态
const isFullscreen = ref(false)

// ============================================================================
// 计算属性
// ============================================================================

/**
 * 控制对话框显示状态
 */
const dialogVisible = computed({
  get: () => props.modelValue,
  set: (value) => emit('update:modelValue', value)
})

/**
 * 对话框标题
 */
const dialogTitle = computed(() => {
  if (!props.result) return '生成结果'
  return props.result.title
})

/**
 * 结果类型显示标签
 */
const typeLabel = computed(() => {
  if (!props.result) return ''
  
  const typeMap: Record<string, string> = {
    'static_novel_outline': '小说大纲',
    'static_chapter_outline': '章节大纲',
    'static_chapter_content': '章节内容',
    'static_character_dialogue': '角色对话',
    'static_scene_description': '场景描写',
    'static_plot_twist': '情节转折',
    'novel_outline': '小说大纲',
    'chapter_outline_single': '单章大纲',
    'multi_chapter_outline': '章节大纲',
    'chapter_content': '章节内容',
    'continue_writing': '继续写作',
    'polish': '润色修改',
    'expand': '扩写段落',
    'character_dialogue': '角色对话',
    'character_profile': '角色档案',
    'scene_description': '场景描写',
    'setting_world': '世界观设定'
  }
  
  return typeMap[props.result.type] || props.result.type
})

/**
 * 结果模式（内容/提示词）
 */
const resultMode = computed(() => {
  return props.result?.mode || 'content'
})

/**
 * 格式化的时间显示
 */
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

/**
 * 字数统计
 */
const wordCount = computed(() => {
  return content.value.replace(/\s/g, '').length
})

/**
 * 字符统计
 */
const charCount = computed(() => {
  return content.value.length
})

// ============================================================================
// 事件处理方法
// ============================================================================

/**
 * 处理对话框关闭前的逻辑
 */
const handleBeforeClose = (done: () => void) => {
  if (content.value.trim()) {
    ElMessage.info('结果已保留，可在历史记录中查看')
  }
  done()
}

/**
 * 处理内容变化
 */
const handleContentChange = (value: string) => {
  content.value = value
}

// ============================================================================
// 内容操作方法
// ============================================================================

/**
 * 下载内容为文件
 */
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

/**
 * 格式化内容
 */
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

/**
 * 切换全屏显示
 */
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

// ============================================================================
// 数据监听
// ============================================================================

/**
 * 监听结果变化，同步内容
 */
watch(() => props.result, (newResult) => {
  if (newResult) {
    content.value = newResult.content || ''
  }
}, { immediate: true })
</script>

<style scoped lang="scss">
// ============================================================================
// 对话框样式
// ============================================================================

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

// ============================================================================
// 主容器样式
// ============================================================================

.result-container {
  height: 100%;
  display: flex;
  flex-direction: column;
}

// ============================================================================
// 头部区域样式
// ============================================================================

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

// ============================================================================
// 内容区域样式
// ============================================================================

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
}

// ============================================================================
// 底部区域样式
// ============================================================================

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