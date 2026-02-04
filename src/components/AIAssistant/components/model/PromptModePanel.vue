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
        <el-option-group label="核心创作模板">
          <el-option 
            v-for="template in CORE_TEMPLATES" 
            :key="template.id"
            :label="template.title" 
            :value="template.id"
          />
        </el-option-group>
        <el-option-group label="专业功能模板">
          <el-option 
            v-for="template in SPECIALIZED_TEMPLATES" 
            :key="template.id"
            :label="template.title" 
            :value="template.id"
          />
        </el-option-group>
        <el-option-group label="我的模板">
          <el-option 
            v-for="template in customTemplates" 
            :key="template.id"
            :label="template.title" 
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
        :title="currentTemplate.title"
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
  SPECIALIZED_TEMPLATES 
} from '../../constants/templateOfficial'
import type { PromptTemplate } from '@/types/assistant'
import { formatCharacterInfo } from '@utils/character'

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
  return getTemplateParams(currentTemplate.value.id)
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
    if (param.defaultValue !== undefined) {
      paramValues.value[param.key] = param.defaultValue
    }
  })
  
  // 根据模板类型加载相关数据
  if (selectedTemplate.value === 'chapter_content' || selectedTemplate.value === 'chapter_outline_multi') {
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
  const data = props.currentNodeData.data
  const book = await window.electronAPI.getBookById(props.bookId)
  
  // 根据不同模板自动填充
  switch (selectedTemplate.value) {
    case 'novel_outline':
      paramValues.value.novelName = book.name || ''
      paramValues.value.genre = book.genre?.split(',') || ['男频','东方仙侠']
      paramValues.value.targetWordCount = book.target_word_count || 100
      break
      
    case 'chapter_outline_multi':
      paramValues.value.novelName = book.name || ''
      paramValues.value.startChapter = 1
      paramValues.value.endChapter = paramValues.value.startChapter + 4

      const outline = await window.electronAPI.getOutlineByBookId(props.bookId)
      paramValues.value.overallOutline = outline?.content || ''
      break
      
    case 'chapter_content':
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
    type: selectedTemplate.value,
    params: paramValues.value,
    context: generatedPrompt.value,
    mode: 'prompt'
  }
}

/**
 * 根据模板ID获取参数配置
 */
const getTemplateParams = (templateId: string) => {
  // 这里定义各个模板的参数配置
  const paramsConfig: Record<string, any[]> = {
    'novel_outline': [
      {
        key: 'novelName',
        label: '作品名称',
        type: 'text',
        placeholder: '请输入小说名称',
        required: true
      },
      {
        key: 'genre',
        label: '作品类型',
        type: 'cascader',
        options: [
          {
            value: '男频',
            label: '男频',
            children: [
              { value: '西方奇幻', label: '西方奇幻' },
              { value: '东方仙侠', label: '东方仙侠' },
              { value: '科幻末世', label: '科幻末世' },
              { value: '都市日常', label: '都市日常' },
              { value: '都市修真', label: '都市修真' },
              { value: '都市高武', label: '都市高武' },
              { value: '历史古代', label: '历史古代' },
              { value: '战神赘婿', label: '战神赘婿' },
              { value: '都市种田', label: '都市种田' },
              { value: '传统玄幻', label: '传统玄幻' },
              { value: '历史脑洞', label: '历史脑洞' },
              { value: '悬疑脑洞', label: '悬疑脑洞' },
              { value: '都市脑洞', label: '都市脑洞' },
              { value: '悬疑灵异', label: '悬疑灵异' },
              { value: '抗战谍战', label: '抗战谍战' },
              { value: '游戏体育', label: '游戏体育' },
              { value: '动漫衍生', label: '动漫衍生' },
              { value: '男频衍生', label: '男频衍生' }
            ]
          },
          {
            value: '女频',
            label: '女频',
            children: [
              { value: '古风言情', label: '古风言情' },
              { value: '科幻末世', label: '科幻末世' },
              { value: '游戏体育', label: '游戏体育' },
              { value: '女频衍生', label: '女频衍生' },
              { value: '玄幻言情', label: '玄幻言情' },
              { value: '种田', label: '种田' },
              { value: '年代', label: '年代' },
              { value: '现言脑洞', label: '现言脑洞' },
              { value: '宫斗宅斗', label: '宫斗宅斗' },
              { value: '悬疑脑洞', label: '悬疑脑洞' },
              { value: '古言脑洞', label: '古言脑洞' },
              { value: '快穿', label: '快穿' },
              { value: '青春甜宠', label: '青春甜宠' },
              { value: '星光璀璨', label: '星光璀璨' },
              { value: '女频悬疑', label: '女频悬疑' },
              { value: '职场婚恋', label: '职场婚恋' },
              { value: '豪门总裁', label: '豪门总裁' },
              { value: '民国言情', label: '民国言情' }
            ]
          },
        ],
        props: {
          value: 'value',
          label: 'label',
          children: 'children'
        },
        placeholder: '请选择作品类型',
        required: true
      },
      {
        key: 'theme',
        label: '核心主题',
        type: 'textarea',
        placeholder: '例如：成长、复仇、爱情、友情、正义等',
        required: true
      },
      {
        key: 'targetWordCount',
        label: '目标字数(万字)',
        type: 'number',
        placeholder: '单位：万字',
        min: 1,
        max: 1000,
        step: 1,
        defaultValue: 100
      },
      {
        key: 'targetAudience',
        label: '目标读者',
        type: 'text',
        placeholder: '例如：青少年、成年人、女性读者等',
        defaultValue: '网络文学爱好者'
      },
      {
        key: 'summary',
        label: '故事梗概',
        type: 'textarea',
        placeholder: '简要描述故事的核心情节',
        required: true
      },
      {
        key: 'characters',
        label: '主要角色',
        type: 'textarea',
        placeholder: '描述主要角色的基本信息、性格特点、背景故事等',
      }
    ],
    
    'chapter_outline_multi': [
      {
        key: 'novelName',
        label: '作品名称',
        type: 'text',
        placeholder: '请输入小说名称',
        required: true
      },
      {
        key: 'startChapter',
        label: '起始章节',
        type: 'number',
        placeholder: '从第几章开始',
        min: 1,
        max: 1000,
        defaultValue: 1
      },
      {
        key: 'endChapter',
        label: '结束章节',
        type: 'number',
        placeholder: '到第几章结束',
        min: 1,
        max: 1000,
        defaultValue: 5
      },
      {
        key: 'overallOutline',
        label: '整体大纲',
        type: 'textarea',
        placeholder: '小说的整体故事大纲',
        required: true
      },
      {
        key: 'prevContent',
        label: '前情提要',
        type: 'textarea',
        placeholder: '上一章或之前章节的主要内容'
      },
      {
        key: 'currentProgress',
        label: '当前进展',
        type: 'textarea',
        placeholder: '故事当前发展到什么阶段',
        required: true
      },
      {
        key: 'characterSelection',
        label: '选择角色',
        type: 'character-selector',
        placeholder: '请选择相关角色（可多选）',
        required: false
      },
      {
        key: 'characterCards',
        label: '角色信息',
        type: 'textarea',
        placeholder: '主要角色当前的状态和关系',
        required: true
      }
    ],
    
    'chapter_content': [
      {
        key: 'novelName',
        label: '作品名称',
        type: 'text',
        placeholder: '请输入小说名称',
        required: true
      },
      {
        key: 'chapterSelection',
        label: '选择章节',
        type: 'chapter-selector',
        placeholder: '请选择要生成内容的章节',
        required: true
      },
      {
        key: 'chapterTitle',
        label: '章节标题',
        type: 'text',
        placeholder: '本章的标题',
        required: true
      },
      {
        key: 'currentChapterOutline',
        label: '本章大纲',
        type: 'textarea',
        placeholder: '本章的详细大纲和要求',
        required: true
      },
      {
        key: 'prevChapterSelection',
        label: '上一章',
        type: 'chapter-selector',
        placeholder: '选择上一章（可选）',
        required: false
      },
      {
        key: 'prevChapterContent',
        label: '上一章内容',
        type: 'textarea',
        placeholder: '上一章的详细内容',
        required: false
      },
      {
        key: 'nextChapterSelection',
        label: '下一章',
        type: 'chapter-selector',
        placeholder: '选择下一章（可选）',
        required: false
      },
      {
        key: 'nextChapterOutline',
        label: '下一章大纲',
        type: 'textarea',
        placeholder: '下一章的规划大纲' 
      },
      {
        key: 'characterSelection',
        label: '选择角色',
        type: 'character-selector',
        placeholder: '请选择相关角色（可多选）',
        required: false
      },
      {
        key: 'characterCards',
        label: '角色信息',
        type: 'textarea',
        placeholder: '本章涉及的角色信息和关系'
      },
      {
        key: 'writingStyle',
        label: '写作风格',
        type: 'select-multi',
        options: [
          { label: '文学优美', value: '文学优美' },
          { label: '通俗易懂', value: '通俗易懂' },
          { label: '悬疑紧张', value: '悬疑紧张' },
          { label: '幽默风趣', value: '幽默风趣' },
          { label: '史诗宏大', value: '史诗宏大' },
          { label: '轻松愉快', value: '轻松愉快' },
          { label: '白描直叙', value: '白描直叙' },
          { label: '热血中二', value: '热血中二' },
          { label: '黑暗压抑', value: '黑暗压抑' },
          { label: '冰冷数据流', value: '冰冷数据流' },
          { label: '对话驱动', value: '对话驱动' },
          { label: '意识流心理', value: '意识流心理' },
          { label: '玩梗吐槽', value: '玩梗吐槽' },
          { label: '快节奏剧情流', value: '快节奏剧情流' },
          { label: '细水长流日常', value: '细水长流日常' },
        ],
        defaultValue: ['通俗易懂','幽默风趣']
      },
      {
        key: 'perspective',
        label: '叙述视角',
        type: 'select',
        options: [
          { label: '第一人称', value: '第一人称' },
          { label: '第三人称', value: '第三人称' },
          { label: '上帝视角', value: '上帝视角' },
          { label: '多视角切换', value: '多视角切换' }
        ],
        defaultValue: '第三人称'
      },
      {
        key: 'wordCount',
        label: '章节字数',
        type: 'number',
        min: 200,
        max: 10000,
        step: 100,
        defaultValue: 2500
      }
    ],
    
    'character_dialogue': [
      {
        key: 'characterName',
        label: '角色名称',
        type: 'text',
        placeholder: '主要角色姓名',
        required: true
      },
      {
        key: 'characterDescription',
        label: '角色描述',
        type: 'textarea',
        placeholder: '角色的性格、背景、特点等',
        required: true
      },
      {
        key: 'dialogueContext',
        label: '对话背景',
        type: 'textarea',
        placeholder: '对话发生的时间、地点、情境',
        required: true
      },
      {
        key: 'personalityTraits',
        label: '性格特点',
        type: 'text',
        placeholder: '需要体现的性格特点',
        defaultValue: '符合角色设定'
      },
      {
        key: 'otherCharacters',
        label: '对话对象',
        type: 'text',
        placeholder: '与谁对话，多个用逗号分隔',
        defaultValue: '其他角色'
      },
      {
        key: 'dialogueTopic',
        label: '对话主题',
        type: 'textarea',
        placeholder: '对话的主要内容',
        required: true
      },
      {
        key: 'emotionalTone',
        label: '情感基调',
        type: 'select',
        options: [
          { label: '轻松愉快', value: '轻松愉快' },
          { label: '紧张刺激', value: '紧张刺激' },
          { label: '悲伤沉重', value: '悲伤沉重' },
          { label: '浪漫温馨', value: '浪漫温馨' },
          { label: '悬疑神秘', value: '悬疑神秘' },
          { label: '激烈争吵', value: '激烈争吵' }
        ],
        defaultValue: '符合情境'
      }
    ],
    
    'scene_description': [
      {
        key: 'sceneDescription',
        label: '场景描述',
        type: 'textarea',
        placeholder: '请描述需要描写的场景',
        required: true
      },
      {
        key: 'timeOfDay',
        label: '时间段',
        type: 'select',
        options: [
          { label: '清晨', value: '清晨' },
          { label: '上午', value: '上午' },
          { label: '中午', value: '中午' },
          { label: '下午', value: '下午' },
          { label: '黄昏', value: '黄昏' },
          { label: '夜晚', value: '夜晚' },
          { label: '深夜', value: '深夜' }
        ],
        defaultValue: '白天'
      },
      {
        key: 'location',
        label: '地点',
        type: 'text',
        placeholder: '场景发生的地点'
      },
      {
        key: 'perspective',
        label: '观察视角',
        type: 'select',
        options: [
          { label: '第一人称视角', value: '第一人称视角' },
          { label: '第三人称全知视角', value: '第三人称全知视角' },
          { label: '第三人称有限视角', value: '第三人称有限视角' },
          { label: '客观镜头视角', value: '客观镜头视角' }
        ],
        defaultValue: '第三人称全知视角'
      }
    ],
    
    'plot_twist': [
      {
        key: 'currentPlot',
        label: '当前情节',
        type: 'textarea',
        placeholder: '当前的故事发展情况',
        required: true
      },
      {
        key: 'characterStatus',
        label: '角色状态',
        type: 'textarea',
        placeholder: '主要角色当前的状态和处境'
      },
      {
        key: 'existingForeshadowing',
        label: '已有伏笔',
        type: 'textarea',
        placeholder: '之前埋下的伏笔和线索'
      },
      {
        key: 'twistType',
        label: '转折类型',
        type: 'select',
        options: [
          { label: '真相揭露', value: '真相揭露' },
          { label: '身份反转', value: '身份反转' },
          { label: '关系变化', value: '关系变化' },
          { label: '目标改变', value: '目标改变' },
          { label: '环境突变', value: '环境突变' },
          { label: '记忆恢复', value: '记忆恢复' },
          { label: '能力觉醒', value: '能力觉醒' }
        ],
        defaultValue: '真相揭露'
      }
    ]
  }
  
  return paramsConfig[templateId] || []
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
})

// ============================================================================
// 暴露给父组件的方法
// ============================================================================

defineExpose({
  canGenerate,
  getGenerateData,
  refreshCharactersList,
  refreshChapterList  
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