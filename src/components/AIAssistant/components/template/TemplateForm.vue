<template>
  <div class="template-form">
    <el-form 
      ref="formRef" 
      :model="formData" 
      :rules="formRules" 
      label-width="100px"
      label-position="top"
    >
      <!-- 基本信息 -->
      <div class="form-section">
        <h4 class="section-title">
          <el-icon><InfoFilled /></el-icon>
          基本信息
        </h4>
        
        <div class="section-content">
          <el-form-item label="模板标题" prop="title">
            <el-input
              v-model="formData.title"
              placeholder="请输入模板标题"
              maxlength="50"
              show-word-limit
            />
          </el-form-item>
          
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
          
          <el-form-item label="模板分类" prop="category">
            <el-select
              v-model="formData.category"
              placeholder="选择模板分类"
              style="width: 100%"
            >
              <el-option label="大纲规划" value="outline" />
              <el-option label="章节生成" value="chapter" />
              <el-option label="内容创作" value="content" />
              <el-option label="角色设定" value="character" />
              <el-option label="场景描写" value="scene" />
            </el-select>
          </el-form-item>
          
          <el-form-item label="模板类型" prop="type">
            <el-select
              v-model="formData.type"
              placeholder="选择模板类型"
              style="width: 100%"
            >
              <el-option-group label="大纲类">
                <el-option label="小说大纲" value="novel_outline" />
                <el-option label="章节大纲" value="chapter_outline_multi" />
              </el-option-group>
              
              <el-option-group label="内容类">
                <el-option label="章节内容" value="chapter_content" />
                <el-option label="继续写作" value="continue_writing" />
                <el-option label="润色修改" value="polish" />
                <el-option label="扩写段落" value="expand" />
              </el-option-group>
              
              <el-option-group label="创意类">
                <el-option label="角色对话" value="character_dialogue" />
                <el-option label="场景描写" value="scene_description" />
                <el-option label="情节转折" value="plot_twist" />
                <el-option label="冲突设计" value="conflict_design" />
                <el-option label="伏笔设置" value="foreshadowing" />
              </el-option-group>
            </el-select>
          </el-form-item>
        </div>
      </div>
      
      <!-- 标签设置 -->
      <div class="form-section">
        <h4 class="section-title">
          <el-icon><PriceTag /></el-icon>
          标签设置
        </h4>
        
        <div class="section-content">
          <el-form-item label="模板标签">
            <div class="tags-input-container">
              <el-tag
                v-for="(tag, index) in formData.tags"
                :key="index"
                closable
                @close="removeTag(index)"
                class="tag-item"
              >
                {{ tag }}
              </el-tag>
              
              <el-input
                v-if="inputVisible"
                ref="tagInputRef"
                v-model="inputValue"
                size="small"
                @keyup.enter="addTag"
                @blur="addTag"
                class="tag-input"
              />
              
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
            
            <div class="tags-tips">
              <el-icon><InfoFilled /></el-icon>
              <span>按 Enter 键添加标签，最多可添加 10 个标签</span>
            </div>
          </el-form-item>
        </div>
      </div>
      
      <!-- 模板内容 -->
      <div class="form-section">
        <h4 class="section-title">
          <el-icon><Document /></el-icon>
          模板内容
        </h4>
        
        <div class="section-content">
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
          
          <el-form-item label="变量说明">
            <div class="variable-help">
              <p class="help-text">在模板中使用 <code>{{ '{' }}{{变量名}}{{ '}' }}</code> 定义变量，例如：</p>
              <pre class="help-example">请为小说《{{novelName}}》生成章节内容...</pre>
            </div>
          </el-form-item>
        </div>
      </div>
      
      <!-- 高级设置 -->
      <div class="form-section">
        <h4 class="section-title">
          <el-icon><SetUp /></el-icon>
          高级设置
        </h4>
        
        <div class="section-content">
          <el-form-item label="设为私有模板">
            <el-switch v-model="formData.isPrivate" />
            <span class="switch-tips">私有模板仅在当前设备可见</span>
          </el-form-item>
          
          <el-form-item label="默认参数">
            <div class="default-params">
              <div class="param-item" v-for="(param, index) in formData.defaultParams" :key="index">
                <el-input
                  v-model="param.key"
                  placeholder="参数名"
                  size="small"
                  class="param-key"
                />
                <el-input
                  v-model="param.value"
                  placeholder="默认值"
                  size="small"
                  class="param-value"
                />
                <el-button
                  size="small"
                  @click="removeParam(index)"
                  class="remove-param-btn"
                >
                  <el-icon><Delete /></el-icon>
                </el-button>
              </div>
              
              <el-button
                size="small"
                @click="addParam"
                class="add-param-btn"
              >
                <el-icon><Plus /></el-icon>
                添加默认参数
              </el-button>
            </div>
          </el-form-item>
        </div>
      </div>
    </el-form>
    
    <!-- 表单操作 -->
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
import { ref, reactive, computed, watch, nextTick } from 'vue'
import { ElMessage, type FormInstance, type FormRules } from 'element-plus'
import {
  InfoFilled,
  PriceTag,
  Document,
  SetUp,
  Plus,
  Delete
} from '@element-plus/icons-vue'
import type { PromptTemplate } from '../../types'

interface Props {
  template?: PromptTemplate | null
}

interface Emits {
  (e: 'submit', data: TemplateFormData): void
  (e: 'cancel'): void
}

const props = defineProps<Props>()
const emit = defineEmits<Emits>()

// 表单引用
const formRef = ref<FormInstance>()
const tagInputRef = ref<InstanceType<typeof ElInput>>()

// 表单数据
interface TemplateFormData {
  title: string
  description: string
  content: string
  tags: string[]
  type: string
  category: string
  isPrivate: boolean
  defaultParams: Array<{ key: string; value: string }>
}

const formData = reactive<TemplateFormData>({
  title: '',
  description: '',
  content: '',
  tags: [],
  type: 'chapter_content',
  category: 'content',
  isPrivate: false,
  defaultParams: []
})

// 标签输入状态
const inputVisible = ref(false)
const inputValue = ref('')
const submitting = ref(false)

// 表单验证规则
const formRules: FormRules = {
  title: [
    { required: true, message: '请输入模板标题', trigger: 'blur' },
    { min: 2, max: 50, message: '长度在 2 到 50 个字符', trigger: 'blur' }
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

// 计算属性
const contentWordCount = computed(() => {
  return formData.content.replace(/\s/g, '').length
})

const extractedVariables = computed(() => {
  // 从模板内容中提取所有 {{变量名}} 格式的变量
  const regex = /\{\{([^}]+)\}\}/g
  const matches = formData.content.match(regex) || []
  return matches.map(match => match.replace(/\{\{|\}\}/g, ''))
})

// 方法
const showTagInput = () => {
  inputVisible.value = true
  nextTick(() => {
    tagInputRef.value?.focus()
  })
}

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

const removeTag = (index: number) => {
  formData.tags.splice(index, 1)
}

const addParam = () => {
  formData.defaultParams.push({ key: '', value: '' })
}

const removeParam = (index: number) => {
  formData.defaultParams.splice(index, 1)
}

const insertVariable = (variable: string) => {
  const textarea = document.querySelector('.template-textarea textarea') as HTMLTextAreaElement
  if (!textarea) return
  
  const start = textarea.selectionStart
  const end = textarea.selectionEnd
  const variableText = `{{${variable}}}`
  
  formData.content = formData.content.substring(0, start) + variableText + formData.content.substring(end)
  
  // 设置光标位置
  nextTick(() => {
    textarea.focus()
    textarea.setSelectionRange(start + variableText.length, start + variableText.length)
  })
}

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
    
    // 提交表单数据
    emit('submit', { ...formData })
    
  } catch (error) {
    console.error('表单验证失败:', error)
  } finally {
    submitting.value = false
  }
}

// 初始化：如果有传入模板，则填充表单数据
watch(() => props.template, (template) => {
  if (template) {
    Object.assign(formData, {
      title: template.title,
      description: template.description,
      content: template.content,
      tags: template.tags || [],
      type: template.type,
      category: template.category || 'content',
      isPrivate: false,
      defaultParams: []
    })
  } else {
    // 重置表单
    Object.assign(formData, {
      title: '',
      description: '',
      content: '',
      tags: [],
      type: 'chapter_content',
      category: 'content',
      isPrivate: false,
      defaultParams: []
    })
    
    if (formRef.value) {
      formRef.value.clearValidate()
    }
  }
}, { immediate: true })
</script>

<style scoped lang="scss">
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

.switch-tips {
  margin-left: 12px;
  font-size: 13px;
  color: #909399;
}

.default-params {
  .param-item {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 8px;
    
    .param-key {
      flex: 1;
    }
    
    .param-value {
      flex: 2;
    }
    
    .remove-param-btn {
      flex-shrink: 0;
    }
  }
  
  .add-param-btn {
    margin-top: 8px;
    border-style: dashed;
  }
}

.form-actions {
  display: flex;
  justify-content: flex-end;
  gap: 12px;
  margin-top: 24px;
  padding-top: 24px;
  border-top: 1px solid #e4e7ed;
}
</style>