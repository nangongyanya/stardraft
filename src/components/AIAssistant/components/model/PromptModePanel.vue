<template>
  <div class="prompt-mode-panel">
    <!-- 提示词模板选择区域 -->
    <div class="template-selection">
      <h4 class="section-title">
        <el-icon><Collection /></el-icon>
        <span>选择提示词模板</span>
      </h4>
      <el-select
        v-model="selectedTemplate"
        placeholder="选择提示词模板"
        class="template-selector"
        size="small"
        @change="handleTemplateChange"
      >
        <el-option-group label="我的模板">
          <el-option 
            v-for="template in customTemplates" 
            :key="template.id"
            :label="template.name" 
            :value="template.id"
          />
        </el-option-group>
        <el-option-group label="核心创作模板">
          <el-option 
            v-for="template in CORE_TEMPLATES" 
            :key="template.id"
            :label="template.name" 
            :value="template.id"
          />
        </el-option-group>
        <el-option-group label="专业功能模板">
          <el-option 
            v-for="template in SPECIALIZED_TEMPLATES" 
            :key="template.id"
            :label="template.name" 
            :value="template.id"
          />
        </el-option-group>
      </el-select>
    </div>

    <!-- 模板参数填写区域 -->
    <div class="template-params" v-if="selectedTemplate">
      <h4 class="section-title">
        <el-icon><EditPen /></el-icon>
        <span>填写模板参数</span>
      </h4>
      
      <div class="params-grid">
        <div 
          v-for="param in templateParams" 
          :key="param.key"
          class="param-item"
        >
          <div class="param-label">
            <span>{{ param.label }}</span>
            <el-tooltip v-if="param.description" :content="param.description">
              <el-icon class="tip-icon"><InfoFilled /></el-icon>
            </el-tooltip>
          </div>
          
          <div class="param-input">
            <!-- 章节选择器 -->
            <el-cascader
              v-if="param.type === 'chapter-selector'"
              v-model="paramValues[param.key]"
              :options="chapterOptions"
              :props="chapterSelectorProps"
              :placeholder="param.placeholder"
              size="small"
              style="width: 100%"
              clearable
              @change="(val: string | number | (string | number)[]) => handleChapterSelect(val, param.key)"
            />

            <!-- 角色选择器 -->
            <el-select
              v-else-if="param.type === 'character-selector'"
              v-model="paramValues[param.key]"
              multiple
              :placeholder="param.placeholder"
              size="small"
              style="width: 100%"
              clearable
              @change="(val: number[]) => handleCharacterSelect(val)"
            >
              <el-option
                v-for="character in charactersList"
                :key="character.id"
                :label="character.name"
                :value="character.id"
              />
            </el-select>

            <!-- 文本输入框 -->
            <el-input
              v-else-if="param.type === 'text' || param.type === 'textarea'"
              v-model="paramValues[param.key]"
              :type="param.type === 'textarea' ? 'textarea' : 'text'"
              :rows="param.type === 'textarea' ? 4 : 2"
              :placeholder="param.placeholder"
              resize="none"
            />

            <!-- 级联选择器 -->
            <el-cascader
              v-else-if="param.type === 'cascader'"
              v-model="paramValues[param.key]"
              :options="param.options"
              :props="param.props"
              :placeholder="param.placeholder"
              size="small"
              style="width: 100%"
              clearable
            />
            
            <!-- 单选/多选下拉框 -->
            <el-select
              v-else-if="param.type === 'select' || param.type === 'select-multi'"
              v-model="paramValues[param.key]"
              :placeholder="param.placeholder"
              size="small"
              style="width: 100%"
              :multiple="param.type === 'select-multi'"
            >
              <el-option
                v-for="option in param.options"
                :key="option.value"
                :label="option.label"
                :value="option.value"
              />
            </el-select>
            
            <!-- 数字输入框 -->
            <el-input-number
              v-else-if="param.type === 'number'"
              v-model="paramValues[param.key]"
              :min="param.min || 0"
              :max="param.max || 100"
              :step="param.step || 1"
              :placeholder="param.placeholder"
              style="width: 100%"
            />
            
            <!-- 多选下拉框 -->
            <el-select
              v-else-if="param.type === 'multi-select'"
              v-model="paramValues[param.key]"
              multiple
              :placeholder="param.placeholder"
              size="small"
              style="width: 100%"
            >
              <el-option
                v-for="option in param.options"
                :key="option.value"
                :label="option.label"
                :value="option.value"
              />
            </el-select>
            
            <!-- 开关组件 -->
            <el-switch
              v-else-if="param.type === 'switch'"
              v-model="paramValues[param.key]"
              :active-text="param.activeText || '是'"
              :inactive-text="param.inactiveText || '否'"
            />
          </div>
        </div>
      </div>
    </div>

    <!-- 提示词预览区域 -->
    <div class="preview-section" v-if="selectedTemplate && templateParams.length > 0">
      <h4 class="section-title">
        <el-icon><View /></el-icon>
        <span>提示词预览</span>
        <el-button 
          size="small" 
          type="primary" 
          text 
          @click="copyPrompt"
          class="copy-btn"
        >
          <el-icon><CopyDocument /></el-icon>
          复制
        </el-button>
      </h4>
      
      <div class="preview-container">
        <el-input
          v-model="generatedPrompt"
          type="textarea"
          :rows="12"
          readonly
          resize="none"
          class="preview-textarea"
        />
        <div class="preview-info">
          <span class="word-count">{{ promptWordCount }} 字</span>
          <span class="param-count">已填写 {{ filledParamCount }}/{{ templateParams.length }} 个参数</span>
        </div>
      </div>
    </div>

    <!-- 模板说明区域 -->
    <div class="template-description" v-if="currentTemplate">
      <el-alert
        :title="currentTemplate.name"
        :description="currentTemplate.description"
        type="info"
        :closable="false"
        show-icon
      />
    </div>
  </div>
</template>

<script setup lang="ts">
// ============================================================================
// 导入依赖模块
// ============================================================================

import { ref, computed, watch, onMounted } from 'vue'
import { ElMessage } from 'element-plus'
import { 
  Collection, 
  EditPen, 
  View, 
  CopyDocument,
  InfoFilled 
} from '@element-plus/icons-vue'
import { 
  PROMPT_TEMPLATES, 
  SPECIALIZED_TEMPLATES,
  getTemplateParams 
} from '../../constants/templateOfficial'
import type { PromptTemplate } from '@/types/assistant'
import { formatCharacterInfo } from '@utils/character'
import DefaultParams from '../params/DefaultParams.vue'

// ============================================================================
// 接口定义
// ============================================================================

interface Props {
  bookId: number
  currentNodeType: string
  currentNodeData: any
}

interface Emits {
  (e: 'submit', data: any): void
}

// ============================================================================
// Props 和 Emits 定义
// ============================================================================

const props = defineProps<Props>()
const emit = defineEmits<Emits>()

// ============================================================================
// 响应式状态管理
// ============================================================================

// 模板相关状态
const CORE_TEMPLATES = PROMPT_TEMPLATES
const selectedTemplate = ref('')
const paramValues = ref<Record<string, any>>({})
const customTemplates = ref<PromptTemplate[]>([])

// 章节数据状态
const volumes = ref<any[]>([])
const chapters = ref<any[]>([])
const chapterOptions = ref<any[]>([])

// 角色数据状态
const charactersList = ref<any[]>([])

// 章节选择器配置
const chapterSelectorProps = {
  value: 'value',
  label: 'label',
  children: 'children',
  emitPath: false,
  checkStrictly: true
}

// ============================================================================
// 计算属性
// ============================================================================

/**
 * 获取当前选中的模板
 */
const currentTemplate = computed(() => {
  const allTemplates = [...CORE_TEMPLATES, ...SPECIALIZED_TEMPLATES, ...customTemplates.value]
  return allTemplates.find(t => t.id === selectedTemplate.value)
})

/**
 * 根据模板获取参数配置
 */
const templateParams = computed(() => {
  if (!currentTemplate.value) return []
  // console.log('currentTemplate.value:', currentTemplate.value)  

  // 官方模版
  if (currentTemplate.value.type.startsWith('static_')) {
    const templateParams = getTemplateParams(currentTemplate.value.id)
    return templateParams
  }

  // 自定义模版 - 需要类型检查确保有 defaultParams 属性
  const customParams: Array<{
    key: string
    label: string
    type: string
    placeholder: string
  }> = []
  
  if ('defaultParams' in currentTemplate.value && currentTemplate.value.defaultParams) {
    currentTemplate.value.defaultParams.forEach(param => {
      customParams.push({
          key: param.key,
          label: param.label,
          type: param.type || 'text',
          placeholder: param.placeholder || `请输入${param.label}`
      })
    })
  }
  return customParams
})

/**
 * 生成最终的提示词内容
 */
const generatedPrompt = computed(() => {
  if (!currentTemplate.value || !templateParams.value.length) {
    return currentTemplate.value?.content || ''
  }
  
  let prompt = currentTemplate.value.content
  
  // 替换模板中的变量占位符
  templateParams.value.forEach(param => {
    const value = paramValues.value[param.key] || ''
    const placeholder = `{${param.key}}`
    prompt = prompt.replaceAll(placeholder, value.toString())
  })
  
  return prompt
})

/**
 * 提示词字数统计
 */
const promptWordCount = computed(() => {
  return generatedPrompt.value.replace(/\s/g, '').length
})

/**
 * 已填写参数数量统计
 */
const filledParamCount = computed(() => {
  return templateParams.value.filter(param => {
    const value = paramValues.value[param.key]
    return value !== undefined && value !== null && value !== ''
  }).length
})

/**
 * 是否可以生成（基于模板选择和参数填写情况）
 */
const canGenerate = computed(() => {
  return !!selectedTemplate.value && templateParams.value.length > 0
})

// ============================================================================
// 模板选择处理
// ============================================================================

/**
 * 处理模板选择变化
 */
const handleTemplateChange = async () => {
  paramValues.value = {}
  
  // 为参数设置默认值
  templateParams.value.forEach(param => {
    paramValues.value[param.key] = param.defaultValue
  })
  
  // 根据模板类型加载相关数据
  if (selectedTemplate.value === 'static_chapter_content' 
    || selectedTemplate.value === 'static_chapter_outline') {
    await loadChapterData()
    await loadCharactersData()
  }
  
  // 根据当前节点数据自动填充参数
  if (props.currentNodeData) {
    autoFillParams()
  }
}

// ============================================================================
// 数据加载方法
// ============================================================================

/**
 * 加载模板数据
 */
const loadCustomTemplates = async () => {
  try {
    // 加载我的已应用模板
    const templates = await window.electronAPI.getAppliedTemplates()
    customTemplates.value = templates.map((template: any) => ({
      ...template,
      id: template.id.toString(),
      defaultParams: template.default_params
    }))
    // console.log('从数据库加载模板:', customTemplates.value)
  } catch (error) {
    console.error('加载模板数据失败:', error)
    ElMessage.error('加载模板数据失败')
  }
}

/**
 * 加载章节数据
 */
const loadChapterData = async () => {
  try {
    // 获取分卷数据
    volumes.value = await window.electronAPI.getVolumesByBookId(props.bookId)
    
    // 获取所有章节数据
    chapters.value = await window.electronAPI.getChaptersByBookId(props.bookId)
    
    // 构建章节选择器选项
    buildChapterOptions()
  } catch (error) {
    console.error('加载章节数据失败:', error)
    ElMessage.error('加载章节数据失败')
  }
}

/**
 * 加载角色数据
 */
const loadCharactersData = async () => {
  try {
    const rawCharacters = await window.electronAPI.getCharactersByBookId(props.bookId)
    // 转换数据结构以匹配前端使用的格式
    charactersList.value = rawCharacters.map((char: any) => ({
      id: char.id,
      name: char.name,
      gender: char.gender,
      age: char.age,
      appearance: char.appearance,
      personality: char.personality,
      background: char.background,
      currentSituation: char.current_situation || '', 
      relationships: char.relationships ? JSON.parse(char.relationships) : []
    }))
  } catch (error) {
    console.error('加载角色数据失败:', error)
    ElMessage.error('加载角色数据失败')
  }
}

/**
 * 构建章节选择器选项树
 */
const buildChapterOptions = () => {
  const options: any[] = []
  
  // 添加分卷选项
  volumes.value.forEach(volume => {
    const volumeOption = {
      value: `volume_${volume.id}`,
      label: volume.title,
      children: [] as any[]
    }
    
    // 添加该分卷下的章节
    const volumeChapters = chapters.value.filter(chapter => chapter.volume_id === volume.id)
    volumeChapters.forEach(chapter => {
      volumeOption.children.push({
        value: `chapter_${chapter.id}`,
        label: chapter.title
      })
    })
    
    options.push(volumeOption)
  })
  
  // 添加无分卷的章节
  const noVolumeChapters = chapters.value.filter(chapter => !chapter.volume_id)
  if (noVolumeChapters.length > 0) {
    const noVolumeOption = {
      value: 'no_volume',
      label: '无分卷',
      children: [] as any[]
    }
    
    noVolumeChapters.forEach(chapter => {
      noVolumeOption.children.push({
        value: `chapter_${chapter.id}`,
        label: chapter.title
      })
    })
    
    options.push(noVolumeOption)
  }
  
  chapterOptions.value = options
}

// ============================================================================
// 参数选择处理
// ============================================================================

/**
 * 处理章节选择
 */
const handleChapterSelect = async (value: string | number | (string | number)[], paramKey: string) => {
  // 类型安全检查
  if (!value || typeof value !== 'string' || !value.startsWith('chapter_')) return
  
  const chapterId = parseInt(value.split('_')[1])
  const selectedChapter = chapters.value.find(chapter => chapter.id === chapterId)
  
  if (!selectedChapter) return
  
  // 根据不同的参数键执行不同的操作
  switch (paramKey) {
    case 'chapterSelection':
      // 填充当前章节信息
      paramValues.value.chapterTitle = selectedChapter.title
      
      // 获取并填充本章大纲
      paramValues.value.currentChapterOutline = selectedChapter.outline || ''

      // 获取并填充上一章信息
      const preChapter = await getPreviousChapter(selectedChapter.id)
      paramValues.value.prevChapterContent = preChapter?.content || ''
      paramValues.value.prevChapterSelection = 'chapter_' + preChapter?.id

      // 获取并填充下一章信息
      const nextChapter = await getNextChapter(selectedChapter.id)
      paramValues.value.nextChapterOutline = nextChapter?.outline || ''
      paramValues.value.nextChapterSelection = 'chapter_' + nextChapter?.id
      break
      
    case 'prevChapterSelection':
      // 填充上一章内容
      paramValues.value.prevChapterContent = selectedChapter.content || ''
      break
      
    case 'nextChapterSelection':
      // 填充下一章大纲
      paramValues.value.nextChapterOutline = selectedChapter.outline || ''
      break
  }
}

/**
 * 处理角色选择
 */
const handleCharacterSelect = async (selectedCharacterIds: number[]) => {
  if (!selectedCharacterIds || selectedCharacterIds.length === 0) {
    paramValues.value.characterCards = ''
    return
  }
  
  try {
    // 获取选中的角色信息
    const selectedCharacters = charactersList.value.filter((char: any) => 
      selectedCharacterIds.includes(char.id)
    )
    
    // 格式化每个角色的信息
    const characterInfos = selectedCharacters.map((character: any) => 
      formatCharacterInfo(character)
    )
    
    // 用 \n---\n 连接多个角色信息
    paramValues.value.characterCards = characterInfos.join('\n---\n')
  } catch (error) {
    console.error('处理角色选择失败:', error)
    ElMessage.error('处理角色选择失败')
  }
}

// ============================================================================
// 章节导航方法
// ============================================================================

/**
 * 获取上一章
 */
const getPreviousChapter = async (currentChapterId: number) => {
  const currentIndex = chapters.value.findIndex(chapter => chapter.id === currentChapterId)
  if (currentIndex > 0) {
    return chapters.value[currentIndex + 1]
  }
  return null
}

/**
 * 获取下一章
 */
const getNextChapter = async (currentChapterId: number) => {
  const currentIndex = chapters.value.findIndex(chapter => chapter.id === currentChapterId)
  if (currentIndex < chapters.value.length - 1) {
    return chapters.value[currentIndex - 1]
  }
  return null
}

// ============================================================================
// 自动填充和工具方法
// ============================================================================

/**
 * 根据当前节点数据自动填充参数
 */
const autoFillParams = async() => {
  const book = await window.electronAPI.getBookById(props.bookId)
  
  // 根据不同模板自动填充
  switch (selectedTemplate.value) {
    case 'static_novel_outline':
      paramValues.value.novelName = book.name || ''
      paramValues.value.genre = book.genre?.split(',') || ['男频','东方仙侠']
      paramValues.value.targetWordCount = book.target_word_count || 100
      break
      
    case 'static_chapter_outline_multi':
      paramValues.value.novelName = book.name || ''
      paramValues.value.startChapter = 1
      paramValues.value.endChapter = paramValues.value.startChapter + 4

      const outline = await window.electronAPI.getOutlineByBookId(props.bookId)
      paramValues.value.overallOutline = outline?.content || ''
      break
      
    case 'static_chapter_content':
      paramValues.value.novelName = book.name || ''
      // 章节相关信息由章节选择器处理
      break
  }
}

/**
 * 复制提示词到剪贴板
 */
const copyPrompt = async () => {
  try {
    await navigator.clipboard.writeText(generatedPrompt.value)
    ElMessage.success('提示词已复制到剪贴板')
  } catch (error) {
    console.error('复制失败:', error)
    ElMessage.error('复制失败')
  }
}

// ============================================================================
// 数据获取方法
// ============================================================================

/**
 * 获取生成数据供父组件使用
 */
const getGenerateData = () => {
  return {
    name: (currentTemplate.value as any)?.name || '',
    type: (currentTemplate.value as any)?.type || '',
    params: paramValues.value,
    context: generatedPrompt.value,
    mode: 'prompt'
  }
}

// ============================================================================
// 刷新方法（供父组件调用）
// ============================================================================

/**
 * 刷新角色列表
 */
const refreshCharactersList = async () => {
  if (props.bookId) {
    await loadCharactersData()
  }
}

/**
 * 刷新章节列表
 */
const refreshChapterList = async () => {
  if (props.bookId && (selectedTemplate.value === 'chapter_content' || selectedTemplate.value === 'chapter_outline_multi')) {
    await loadChapterData()
  }
}

// ============================================================================
// 监听器和生命周期
// ============================================================================

/**
 * 监听参数变化，触发预览更新
 */
watch(paramValues, () => {
  // 参数变化时自动更新预览
}, { deep: true })

/**
 * 组件挂载时初始化数据
 */
onMounted(async () => {
  if (props.bookId && (selectedTemplate.value === 'chapter_content' || selectedTemplate.value === 'chapter_outline_multi')) {
    await loadChapterData()
    await loadCharactersData()
  }
  await loadCustomTemplates()
})

// ============================================================================
// 暴露给父组件的方法
// ============================================================================

defineExpose({
  canGenerate,
  getGenerateData,
  refreshCharactersList,
  refreshChapterList,
  loadCustomTemplates
})
</script>

<style scoped lang="scss">
// ============================================================================
// 主容器样式
// ============================================================================

.prompt-mode-panel {
  height: 100%;
  display: flex;
  flex-direction: column;
  gap: 20px;
}

// ============================================================================
// 模板选择区域样式
// ============================================================================

.template-selection {
  .template-selector {
    width: 100%;
  }
}

// ============================================================================
// 参数填写区域样式
// ============================================================================

.params-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: 16px;
  margin-bottom: 20px;
}

.param-item {
  .param-label {
    margin-bottom: 8px;
    font-size: 13px;
    color: #606266;
    display: flex;
    align-items: center;
    gap: 4px;
    
    .tip-icon {
      color: #909399;
      cursor: help;
    }
  }
  
  .param-input {
    :deep(.el-textarea__inner),
    :deep(.el-input__inner) {
      font-size: 13px;
    }
  }
}

// ============================================================================
// 预览区域样式
// ============================================================================

.preview-section {
  .section-title {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 12px;
    
    .copy-btn {
      padding: 0;
      margin-left: auto;
    }
  }
  
  .preview-container {
    position: relative;
    
    .preview-textarea {
      :deep(.el-textarea__inner) {
        font-family: 'Monaco', 'Menlo', 'Consolas', monospace;
        line-height: 1.6;
        font-size: 13px;
      }
    }
    
    .preview-info {
      position: absolute;
      bottom: 8px;
      right: 12px;
      display: flex;
      gap: 12px;
      font-size: 12px;
      color: #909399;
      background: rgba(255, 255, 255, 0.9);
      padding: 2px 8px;
      border-radius: 4px;
    }
  }
}

// ============================================================================
// 模板说明区域样式
// ============================================================================

.template-description {
  margin-top: auto;
}

// ============================================================================
// 通用样式
// ============================================================================

.section-title {
  margin: 0 0 12px 0;
  font-size: 14px;
  font-weight: 600;
  color: #303133;
  display: flex;
  align-items: center;
  gap: 8px;
}

// ============================================================================
// 响应式设计
// ============================================================================

@media (max-width: 768px) {
  .params-grid {
    grid-template-columns: 1fr;
  }
}
</style>