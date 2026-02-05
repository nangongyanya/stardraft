<template>
  <div class="template-form">
    <el-form 
      ref="formRef" 
      :model="formData" 
      :rules="formRules" 
      label-width="100px"
      label-position="top"
    >
      <!-- 基本信息配置区域 -->
      <div class="form-section">
        <h4 class="section-title">
          <el-icon><InfoFilled /></el-icon>
          基本信息
        </h4>
        
        <div class="section-content">
          <!-- 模板标题 -->
          <el-form-item label="模板标题" prop="title">
            <el-input
              v-model="formData.name"
              placeholder="请输入模板标题"
              maxlength="50"
              show-word-limit
            />
          </el-form-item>
          
          <!-- 模板描述 -->
          <el-form-item label="模板描述" prop="description">
            <el-input
              v-model="formData.description"
              type="textarea"
              :rows="3"
              placeholder="请输入模板描述"
              maxlength="200"
              show-word-limit
            />
          </el-form-item>
          
          <!-- 模板分类选择 -->
          <el-form-item label="模板分类" prop="category">
            <el-select
              v-model="formData.category"
              placeholder="选择模板分类"
              style="width: 100%"
              @change="handleCategoryChange"
            >
              <el-option 
                v-for="category in categoryOptions" 
                :key="category.value" 
                :label="category.label" 
                :value="category.value" 
              />
            </el-select>
          </el-form-item>
          
          <!-- 模板类型选择 -->
          <el-form-item label="模板类型" prop="type">
            <el-select
              v-model="formData.type"
              placeholder="请先选择模板分类"
              style="width: 100%"
              :disabled="!formData.category"
              @change="handleTypeChange"
            >
              <el-option-group 
                v-for="group in typeGroups" 
                :key="group.category" 
                :label="group.label"
              >
                <el-option 
                  v-for="type in group.types" 
                  :key="type.value" 
                  :label="type.label" 
                  :value="type.value" 
                />
              </el-option-group>
            </el-select>
            
            <!-- 类型选择确认提示 -->
            <div v-if="selectedTypeConfig" class="type-description">
              <el-alert 
                :title="`已选择：${selectedTypeConfig.label}`"
                :description="`该类型属于${getCategoryLabel(selectedTypeConfig.category)}分类，自动为您填充默认内容和参数`"
                type="success"
                :closable="false"
                show-icon
                class="type-info-alert"
              />
            </div>
          </el-form-item>
        </div>
      </div>
      
      <!-- 标签设置区域 -->
      <div class="form-section">
        <h4 class="section-title">
          <el-icon><PriceTag /></el-icon>
          标签设置
        </h4>
        
        <div class="section-content">
          <el-form-item label="模板标签">
            <div class="tags-input-container">
              <!-- 已添加的标签 -->
              <el-tag
                v-for="(tag, index) in formData.tags"
                :key="index"
                closable
                @close="removeTag(index)"
                class="tag-item"
              >
                {{ tag }}
              </el-tag>
              
              <!-- 标签输入框 -->
              <el-input
                v-if="inputVisible"
                ref="tagInputRef"
                v-model="inputValue"
                size="small"
                @keyup.enter="addTag"
                @blur="addTag"
                class="tag-input"
              />
              
              <!-- 添加标签按钮 -->
              <el-button
                v-else
                size="small"
                @click="showTagInput"
                class="add-tag-btn"
              >
                <el-icon><Plus /></el-icon>
                添加标签
              </el-button>
            </div>
            
            <!-- 标签操作提示 -->
            <div class="tags-tips">
              <el-icon><InfoFilled /></el-icon>
              <span>按 Enter 键添加标签，最多可添加 10 个标签</span>
            </div>
          </el-form-item>
        </div>
      </div>
      
      <!-- 模板内容编辑区域 -->
      <div class="form-section">
        <h4 class="section-title">
          <el-icon><Document /></el-icon>
          模板内容
        </h4>
        
        <div class="section-content">
          <!-- 提示词模板输入 -->
          <el-form-item label="提示词模板" prop="content">
            <div class="template-content-container">
              <el-input
                v-model="formData.content"
                type="textarea"
                :rows="12"
                placeholder="请输入提示词模板内容，可使用 {{变量名}} 的形式定义变量"
                resize="none"
                class="template-textarea"
              />
              
              <!-- 模板编辑工具 -->
              <div class="template-tools">
                <div class="variables-list">
                  <span class="variables-title">可用变量：</span>
                  <el-tag
                    v-for="variable in extractedVariables"
                    :key="variable"
                    size="small"
                    type="info"
                    class="variable-tag"
                    @click="insertVariable(variable)"
                  >
                    {{ variable }}
                  </el-tag>
                </div>
                
                <div class="template-info">
                  <span class="word-count">{{ contentWordCount }} 字</span>
                  <span class="variable-count">{{ extractedVariables.length }} 个变量</span>
                </div>
              </div>
            </div>
          </el-form-item>
          
          <!-- 变量使用说明 -->
          <el-form-item label="变量说明">
            <div class="variable-help">
              <p class="help-text">在模板中使用 <code>{{ '{' }}变量名{{ '}' }}</code> 定义变量，例如：</p>
              <pre class="help-example">请为小说《{novelName}》生成章节内容...</pre>
            </div>
          </el-form-item>
        </div>
      </div>
      
      <!-- 默认参数设置区域 -->
      <div class="form-section">
        <h4 class="section-title">
          <el-icon><SetUp /></el-icon>
          默认参数设置
        </h4>
        
        <div class="section-content">
          <!-- 参数配置提示 -->
          <el-alert 
            v-if="defaultParamsInfo"
            :title="defaultParamsInfo.title"
            :description="defaultParamsInfo.description"
            type="info"
            :closable="false"
            show-icon
            class="params-info-alert"
          />
          
          <!-- 参数配置说明 -->
          <div class="params-tips">
            <p>• "参数名" 对应模板中的变量名，不可修改</p>
            <p>• "输入框类型" 控制用户输入界面的展现形式</p>
          </div>
          
          <!-- 参数列表 -->
          <div v-if="formData.defaultParams.length > 0" class="default-params-section">
            <div class="param-item" v-for="(param, index) in formData.defaultParams" :key="index">
              <div class="param-config-grid">
                <!-- 参数名 -->
                <el-form-item 
                  label="参数名" 
                  :prop="`defaultParams.${index}.key`"
                  :rules="[{ required: true, message: '请输入参数名', trigger: 'blur' }]"
                >
                  <el-input
                    v-model="param.key"
                    placeholder="变量名"
                    size="small"
                    :disabled="true"
                    class="param-key"
                  />
                </el-form-item>

                <!-- 显示标签 -->
                <el-form-item 
                  label="显示标签" 
                  :prop="`defaultParams.${index}.label`"
                  :rules="[{ required: true, message: '请输入显示标签', trigger: 'blur' }]"
                >
                  <el-input
                    v-model="param.label"
                    placeholder="参数显示名称"
                    size="small"
                    class="param-label"
                  />
                </el-form-item>

                <!-- 参数类型 -->
                <el-form-item 
                  label="参数类型" 
                  :prop="`defaultParams.${index}.type`"
                  :rules="[{ required: true, message: '请选择参数类型', trigger: 'change' }]"
                >
                  <el-select 
                    v-model="param.type"
                    placeholder="选择参数类型"
                    size="small"
                    class="param-type"
                  >
                    <el-option label="单行文本" value="text" />
                    <el-option label="多行文本" value="textarea" />
                    <el-option label="数字输入" value="number" />
                    <el-option label="下拉选择" value="select" />
                    <el-option label="级联选择" value="cascader" />
                  </el-select>
                </el-form-item>

                <!-- 占位符 -->
                <el-form-item 
                  label="占位提示" 
                  :prop="`defaultParams.${index}.placeholder`"
                >
                  <el-input
                    v-model="param.placeholder"
                    placeholder="输入框占位提示"
                    size="small"
                  />
                </el-form-item>

                <!-- 操作按钮 -->
                <div class="param-actions">
                  <el-button
                    size="small"
                    @click="removeParam(index)"
                    type="danger"
                    plain
                    circle
                  >
                    <el-icon><Delete /></el-icon>
                  </el-button>
                </div>
              </div>
            </div>
          </div>
          
          <!-- 参数操作按钮 -->
          <el-button
            v-if="selectedTypeConfig"
            size="small"
            @click="loadDefaultParams"
            type="primary"
            plain
            class="load-default-btn"
          >
            <el-icon><Refresh /></el-icon>
            加载推荐参数 ({{ selectedTypeConfig.defaultParams.length }}个)
          </el-button>
          
          <el-button
            size="small"
            @click="addParam"
            class="add-param-btn"
          >
            <el-icon><Plus /></el-icon>
            添加自定义参数
          </el-button>
        </div>
      </div>
      
      <!-- 高级设置区域 -->
      <!-- <div class="form-section">
        <h4 class="section-title">
          <el-icon><SetUp /></el-icon>
          高级设置
        </h4>
        
        <div class="section-content">
          <el-form-item label="设为共享模板">
            <el-switch 
              v-model="formData.isShared" 
              @change="handleShareToggle"
            />
            <span class="switch-tips">开启后将模板上传到云端供其他用户使用</span> -->
            
            <!-- 共享状态显示 -->
            <!-- <div v-if="formData.isShared" class="share-status-info">
              <el-alert 
                v-if="shareStatusInfo"
                :title="shareStatusInfo.title"
                :description="shareStatusInfo.description"
                :type="shareStatusInfo.type"
                :closable="false"
                show-icon
                class="share-status-alert"
              />
            </div>
          </el-form-item>
        </div>
      </div> -->
    </el-form>
    
    <!-- 表单操作按钮 -->
    <div class="form-actions">
      <el-button @click="$emit('cancel')">取消</el-button>
      <el-button 
        type="primary" 
        @click="handleSubmit"
        :loading="submitting"
      >
        {{ props.template ? '更新模板' : '创建模板' }}
      </el-button>
    </div>
  </div>
</template>

<script setup lang="ts">
// ============================================================================
// 导入依赖模块
// ============================================================================

import { ref, reactive, computed, watch, nextTick } from 'vue'
import { ElMessage, ElInput, ElMessageBox, type FormInstance, type FormRules } from 'element-plus'
import {
  InfoFilled,
  PriceTag,
  Document,
  SetUp,
  Plus,
  Delete,
  Refresh
} from '@element-plus/icons-vue'
import type { PromptTemplate } from '../../../../types/assistant'
import { TEMPLATE_CATEGORIES, TEMPLATE_TYPES, getTypesByCategory, getTemplateConfig } from '../../constants/templateConfig'
import type { TemplateTypeConfig } from '../../constants/templateConfig'

// ============================================================================
// 接口定义
// ============================================================================

interface Props {
  template?: PromptTemplate | null
}

interface Emits {
  (e: 'submit', data: TemplateFormData): void
  (e: 'cancel'): void
}

// ============================================================================
// Props 和 Emits 定义
// ============================================================================

const props = defineProps<Props>()
const emit = defineEmits<Emits>()

// ============================================================================
// 响应式状态管理
// ============================================================================

// 表单引用
const formRef = ref<FormInstance>()
const tagInputRef = ref<InstanceType<typeof ElInput>>()

// 表单提交状态
const submitting = ref(false)

// 标签输入状态
const inputVisible = ref(false)
const inputValue = ref('')

// ============================================================================
// 表单数据结构
// ============================================================================

interface OptionItem {
  label: string
  value: string
}

interface TemplateParam {
  key: string
  label: string
  type: 'text' | 'textarea' | 'number' | 'select' | 'cascader'
  defaultValue: string
  placeholder: string
  options?: OptionItem[]
}

interface TemplateFormData {
  name: string
  description: string
  content: string
  tags: string[]
  type: string
  category: string
  isPrivate: boolean
  isShared: boolean  // 添加共享字段
  shareStatus: 'local' | 'pending' | 'shared' | 'failed'  // 添加共享状态字段
  defaultParams: TemplateParam[]
}

const formData = reactive<TemplateFormData>({
  name: '',
  description: '',
  content: '',
  tags: [],
  type: '',
  category: '',
  isPrivate: false,
  isShared: false,  // 默认不共享
  shareStatus: 'local',  // 默认本地状态
  defaultParams: []
})

// ============================================================================
// 计算属性
// ============================================================================

/**
 * 分类选项列表
 */
const categoryOptions = computed(() => TEMPLATE_CATEGORIES)

/**
 * 根据选中分类动态生成类型分组
 */
const typeGroups = computed(() => {
  if (!formData.category) {
    return []
  }
  
  const types = getTypesByCategory(formData.category)
  const categoryLabel = getCategoryLabel(formData.category)
  
  return [{
    category: formData.category,
    label: `${categoryLabel}模板`,
    types: types.map(type => ({
      value: type.value,
      label: type.label
    }))
  }]
})

/**
 * 获取选中的类型配置信息
 */
const selectedTypeConfig = computed(() => {
  return getTemplateConfig(formData.type)
})

/**
 * 默认参数信息提示
 */
const defaultParamsInfo = computed(() => {
  if (!selectedTypeConfig.value) return null
  
  return {
    title: `推荐参数配置`,
    description: `检测到${selectedTypeConfig.value.defaultParams.length}个推荐参数，点击"加载推荐参数"按钮可快速添加`
  }
})

/**
 * 模板内容字数统计
 */
const contentWordCount = computed(() => {
  return formData.content.replace(/\s/g, '').length
})

/**
 * 从模板内容中提取变量
 */
const extractedVariables = computed(() => {
  const regex = /\{([^}]+)\}/g
  const matches = formData.content.match(regex) || []
  return matches.map(match => match.replace(/[\{\}]/g, ''))
})

/**
 * 共享状态信息提示
 */
const shareStatusInfo = computed(() => {
  if (!formData.isShared) return null
  
  // 根据共享状态返回不同的提示信息
  switch (formData.shareStatus) {
    case 'local':
      return {
        title: '本地私有模板',
        description: '当前模板仅在本地保存，未进行共享',
        type: 'info' as const
      }
    case 'pending':
      return {
        title: '共享处理中',
        description: '正在准备上传共享，请稍候...',
        type: 'warning' as const
      }
    case 'shared':
      return {
        title: '已共享',
        description: '模板已成功上传到云端，其他用户可以使用',
        type: 'success' as const
      }
    case 'failed':
      return {
        title: '共享失败',
        description: '模板共享失败，请检查网络连接后重试',
        type: 'error' as const
      }
    default:
      return {
        title: '准备共享',
        description: '开启共享后，模板将上传到云端供其他用户使用',
        type: 'info' as const
      }
  }
})

// ============================================================================
// 表单验证规则
// ============================================================================

const formRules: FormRules = {
  name: [
    { required: true, message: '请输入模板名称', trigger: 'blur' },
    { min: 1, max: 50, message: '模板名称长度应在1-50字符之间', trigger: 'blur' }
  ],
  description: [
    { required: true, message: '请输入模板描述', trigger: 'blur' },
    { min: 10, max: 200, message: '长度在 10 到 200 个字符', trigger: 'blur' }
  ],
  content: [
    { required: true, message: '请输入模板内容', trigger: 'blur' },
    { min: 50, max: 5000, message: '长度在 50 到 5000 个字符', trigger: 'blur' }
  ],
  category: [
    { required: true, message: '请选择模板分类', trigger: 'change' }
  ],
  type: [
    { required: true, message: '请选择模板类型', trigger: 'change' }
  ]
}

// ============================================================================
// 工具方法
// ============================================================================

/**
 * 获取分类显示标签
 */
const getCategoryLabel = (category: string): string => {
  const categoryMap: Record<string, string> = {
    'outline': '大纲规划',
    'chapter': '章节生成',
    'content': '内容创作',
    'character': '角色设定',
    'scene': '场景描写'
  }
  return categoryMap[category] || category
}

// ============================================================================
// 事件处理方法
// ============================================================================

/**
 * 处理分类选择变化
 */
const handleCategoryChange = () => {
  // 清空类型选择
  formData.type = ''
  // 清空内容和参数
  formData.content = ''
  formData.defaultParams = []
  formData.tags = []
}

/**
 * 处理类型选择变化
 */
const handleTypeChange = () => {
  const config = selectedTypeConfig.value
  if (config) {
    // 自动填充默认内容
    formData.content = config.defaultContent
    // 自动填充推荐标签
    formData.tags = [...config.tags]
  }
}

/**
 * 加载默认参数配置
 */
const loadDefaultParams = () => {
  const config = selectedTypeConfig.value
  if (config) {
    formData.defaultParams = config.defaultParams.map(param => ({
      key: param.key,
      label: param.label,
      type: param.type || 'text',
      defaultValue: param.defaultValue || '',
      placeholder: param.placeholder || `请输入${param.label}`,
      options: param.options || []
    }))
    ElMessage.success(`已加载${config.defaultParams.length}个推荐参数`)
  }
}

/**
 * 处理共享开关切换
 */
const handleShareToggle = (value: boolean) => {
  if (value) {
    // 开启共享时的处理
    ElMessageBox.confirm(
      '开启共享后，您的模板将上传到云端供其他用户使用。当前为演示版本，实际共享功能将在后续版本中实现。',
      '共享模板提醒',
      {
        confirmButtonText: '我知道了',
        cancelButtonText: '取消',
        type: 'warning'
      }
    ).then(() => {
      // 模拟共享上传过程
      formData.shareStatus = 'pending'
      
      // 模拟异步上传过程
      setTimeout(() => {
        // 这里应该是实际的网络请求
        // 由于当前是单机版本，我们模拟上传成功
        formData.shareStatus = 'shared'
        ElMessage.success('模板共享成功！（演示版本）')
      }, 2000)
      
    }).catch(() => {
      // 用户取消共享
      formData.isShared = false
      formData.shareStatus = 'local'
    })
  } else {
    // 关闭共享
    formData.shareStatus = 'local'
    ElMessage.info('已关闭模板共享')
  }
}

// ============================================================================
// 标签管理方法
// ============================================================================

/**
 * 显示标签输入框
 */
const showTagInput = () => {
  inputVisible.value = true
  nextTick(() => {
    tagInputRef.value?.focus()
  })
}

/**
 * 添加标签
 */
const addTag = () => {
  if (inputValue.value.trim()) {
    if (formData.tags.length >= 10) {
      ElMessage.warning('最多只能添加 10 个标签')
      return
    }
    
    if (!formData.tags.includes(inputValue.value.trim())) {
      formData.tags.push(inputValue.value.trim())
    }
  }
  
  inputVisible.value = false
  inputValue.value = ''
}

/**
 * 删除标签
 */
const removeTag = (index: number) => {
  formData.tags.splice(index, 1)
}

// ============================================================================
// 参数管理方法
// ============================================================================

/**
 * 添加自定义参数
 */
const addParam = () => {
  formData.defaultParams.push({
    key: '',
    label: '',
    type: 'text',
    defaultValue: '',
    placeholder: '',
    options: []
  })
}

/**
 * 删除参数
 */
const removeParam = (index: number) => {
  formData.defaultParams.splice(index, 1)
}

// ============================================================================
// 模板编辑方法
// ============================================================================

/**
 * 插入变量到模板内容
 */
const insertVariable = (variable: string) => {
  const textarea = document.querySelector('.template-textarea textarea') as HTMLTextAreaElement
  if (!textarea) return
  
  const start = textarea.selectionStart
  const end = textarea.selectionEnd
  const variableText = `{${variable}}`
  
  formData.content = formData.content.substring(0, start) + variableText + formData.content.substring(end)
  
  // 设置光标位置
  nextTick(() => {
    textarea.focus()
    textarea.setSelectionRange(start + variableText.length, start + variableText.length)
  })
}

// ============================================================================
// 表单提交方法
// ============================================================================

/**
 * 处理表单提交
 */
const handleSubmit = async () => {
  if (!formRef.value) return
  
  try {
    await formRef.value.validate()
    
    // 验证标签
    if (formData.tags.length === 0) {
      ElMessage.warning('请至少添加一个标签')
      return
    }
    
    // 验证变量格式
    const invalidVariables = extractedVariables.value.filter(v => !v.trim())
    if (invalidVariables.length > 0) {
      ElMessage.warning('存在空的变量名，请检查模板内容')
      return
    }
    
    submitting.value = true
    
    // 数据净化：确保传递给IPC的是可克隆的基本类型对象
    const cleanFormData = {
      name: formData.name,
      description: formData.description,
      content: formData.content,
      tags: [...formData.tags], // 创建新数组避免响应式代理
      type: formData.type,
      category: formData.category,
      isPrivate: formData.isPrivate,
      isShared: formData.isShared,
      shareStatus: formData.shareStatus,
      defaultParams: Array.isArray(formData.defaultParams) 
        ? formData.defaultParams.map((param: any) => ({
            key: String(param.key || ''),
            label: String(param.label || ''),
            type: (param.type && ['text', 'textarea', 'number', 'select', 'cascader'].includes(param.type)) 
              ? param.type as 'text' | 'textarea' | 'number' | 'select' | 'cascader' 
              : 'text',
            defaultValue: String(param.defaultValue || ''),
            placeholder: String(param.placeholder || ''),
            options: param.options ? [...param.options] : [] // 创建新数组
          }))
        : []
    }

    console.log('提交表单数据:', cleanFormData)
    
    // 添加序列化预检日志
    try {
      const serializedData = JSON.stringify(cleanFormData);
      // console.log('数据可序列化检查通过，大小:', serializedData.length, '字符');
    } catch (serializeError) {
      console.error('数据序列化失败:', serializeError);
      throw new Error('提交的数据包含不可序列化的属性');
    }
    
    // 提交净化后的表单数据
    emit('submit', cleanFormData)
    
  } catch (error) {
    console.error('表单验证失败:', error)
  } finally {
    submitting.value = false
  }
}

// ============================================================================
// 数据初始化和监听
// ============================================================================

/**
 * 重置表单数据到初始状态
 */
const resetFormData = () => {
  Object.assign(formData, {
    title: '',
    description: '',
    content: '',
    tags: [],
    type: '',
    category: '',
    isPrivate: false,
    isShared: false,
    shareStatus: 'local',
    defaultParams: []
  })
  
  // 清除表单验证状态
  if (formRef.value) {
    formRef.value.clearValidate()
  }
  
  // 重置标签输入状态
  inputVisible.value = false
  inputValue.value = ''
  
  // 重置提交状态
  submitting.value = false
}

/**
 * 监听模板数据变化，初始化表单
 */
watch(() => props.template, (template) => {
  if (template) {
    // 编辑模式：回显模板数据
    Object.assign(formData, {
      name: template.name || '',
      description: template.description,
      content: template.content,
      tags: template.tags || [],
      type: template.type,
      category: template.category || '',
      isPrivate: template.isPrivate || false,
      isShared: template.isShared || false,
      shareStatus: template.shareStatus || 'local'
    })
    
    // 回显默认参数设置 - 修复：只使用TemplateParam接口中存在的字段
    if (template.defaultParams && template.defaultParams.length > 0) {
      formData.defaultParams = template.defaultParams.map(param => ({
        key: param.key || '',
        label: param.label || '',
        type: param.type || 'text',
        defaultValue: param.defaultValue || '',
        placeholder: param.placeholder || ''
      }))
    } else {
      // 如果没有参数设置，则初始化为空数组
      formData.defaultParams = []
    }
  } else {
    // 创建模式：完全清空表单数据
    resetFormData()
  }
}, { immediate: true })

</script>

<style scoped lang="scss">
// ============================================================================
// 主容器样式
// ============================================================================

.template-form {
  .form-section {
    margin-bottom: 24px;
    
    .section-title {
      margin: 0 0 16px 0;
      font-size: 14px;
      font-weight: 600;
      color: #303133;
      display: flex;
      align-items: center;
      gap: 8px;
      padding-bottom: 8px;
      border-bottom: 1px solid #e4e7ed;
    }
    
    .section-content {
      padding: 0 16px;
    }
  }
}

// ============================================================================
// 类型选择提示样式
// ============================================================================

.type-description {
  margin-top: 12px;
  
  .type-info-alert {
    :deep(.el-alert__title) {
      font-weight: 500;
    }
    
    :deep(.el-alert__description) {
      margin-top: 4px;
      font-size: 12px;
    }
  }
}

// ============================================================================
// 参数配置样式
// ============================================================================

.params-info-alert {
  margin-bottom: 16px;
  
  :deep(.el-alert__title) {
    font-weight: 500;
  }
  
  :deep(.el-alert__description) {
    margin-top: 4px;
    font-size: 12px;
  }
}

.default-params-section {
  margin-bottom: 16px;
  
  .param-item {
    margin-bottom: 12px;
    padding: 16px;
    background-color: #f8f9fa;
    border-radius: 4px;
    position: relative;
    
    :deep(.el-form-item) {
      margin-bottom: 12px !important;
      
      .el-form-item__label {
        font-size: 12px;
        padding: 0;
        line-height: 1.2;
      }
      
      .el-form-item__content {
        margin-left: 0 !important;
      }
    }
    
    .param-config-grid {
      display: grid;
      grid-template-columns: repeat(5, 1fr);
      gap: 12px;
      align-items: flex-start;
      
      /* 为不同屏幕尺寸调整布局 */
      @media (max-width: 768px) {
        grid-template-columns: repeat(3, 1fr);
      }
      
      @media (max-width: 480px) {
        grid-template-columns: 1fr;
      }
      
      > .el-form-item {
        margin-bottom: 12px;
      }
      
      .param-key {
        :deep(.el-input__inner) {
          font-family: monospace;
          font-size: 12px;
          background-color: #eee;
        }
      }
      
      .param-label {
        :deep(.el-input__inner) {
          font-size: 13px;
        }
      }
      
      .param-type,
      .param-input-type {
        :deep(.el-input__inner) {
          font-size: 13px;
        }
        
        :deep(.el-select__tags) {
          max-height: 32px;
          overflow: hidden;
        }
      }
      
      .param-actions {
        display: flex;
        justify-content: center;
        align-items: center;
        height: 56px;
        
        .el-button {
          height: 32px;
          width: 32px;
          padding: 0;
        }
      }
    }
  }
}

.load-default-btn,
.add-param-btn {
  margin-right: 12px;
  margin-bottom: 8px;
}

.params-tips {
  margin-top: 12px;
  font-size: 12px;
  color: #909399;
  
  p {
    margin: 4px 0;
    line-height: 1.4;
  }
}

// ============================================================================
// 标签输入样式
// ============================================================================

.tags-input-container {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 8px;
  border: 1px solid #dcdfe6;
  border-radius: 4px;
  min-height: 40px;
  
  .tag-item {
    margin: 2px;
  }
  
  .tag-input {
    width: 100px;
  }
  
  .add-tag-btn {
    border-style: dashed;
  }
}

.tags-tips {
  margin-top: 8px;
  font-size: 12px;
  color: #909399;
  display: flex;
  align-items: center;
  gap: 4px;
  
  .el-icon {
    font-size: 14px;
  }
}

// ============================================================================
// 模板内容编辑样式
// ============================================================================

.template-content-container {
  .template-textarea {
    margin-bottom: 12px;
    
    :deep(.el-textarea__inner) {
      font-family: 'Monaco', 'Menlo', 'Consolas', monospace;
      line-height: 1.6;
    }
  }
  
  .template-tools {
    display: flex;
    justify-content: space-between;
    align-items: center;
    flex-wrap: wrap;
    gap: 12px;
    
    .variables-list {
      flex: 1;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
      
      .variables-title {
        font-size: 12px;
        color: #909399;
        flex-shrink: 0;
      }
      
      .variable-tag {
        cursor: pointer;
        user-select: none;
        transition: all 0.2s;
        
        &:hover {
          background-color: #409eff;
          color: white;
          transform: translateY(-1px);
        }
      }
    }
    
    .template-info {
      display: flex;
      gap: 12px;
      font-size: 12px;
      color: #909399;
      
      .word-count {
        color: #409eff;
      }
      
      .variable-count {
        color: #67c23a;
      }
    }
  }
}

.variable-help {
  .help-text {
    margin: 0 0 8px 0;
    font-size: 13px;
    color: #606266;
    
    code {
      background-color: #f0f2f5;
      padding: 2px 6px;
      border-radius: 3px;
      font-family: 'Monaco', 'Menlo', 'Consolas', monospace;
      color: #e6a23c;
    }
  }
  
  .help-example {
    background-color: #f8f9fa;
    border: 1px solid #e4e7ed;
    border-radius: 4px;
    padding: 12px;
    font-family: 'Monaco', 'Menlo', 'Consolas', monospace;
    font-size: 13px;
    color: #409eff;
    margin: 0;
    white-space: pre-wrap;
    word-break: break-all;
  }
}

// ============================================================================
// 高级设置样式
// ============================================================================

.switch-tips {
  margin-left: 12px;
  font-size: 13px;
  color: #909399;
}

.share-status-info {
  margin-top: 12px;
  
  .share-status-alert {
    :deep(.el-alert__title) {
      font-weight: 500;
    }
    
    :deep(.el-alert__description) {
      margin-top: 4px;
      font-size: 12px;
    }
  }
}

// ============================================================================
// 表单操作按钮样式
// ============================================================================

.form-actions {
  display: flex;
  justify-content: flex-end;
  gap: 12px;
  margin-top: 24px;
  padding-top: 24px;
  border-top: 1px solid #e4e7ed;
}
</style>