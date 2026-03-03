<template>
  <div class="character-card-editor">
    <!-- 角色信息表单 -->
    <el-form 
      ref="formRef"
      :model="formModel" 
      :rules="formRules"
      label-width="100px" 
      label-position="top"
      class="character-form"
    >
      <!-- 基础信息 section -->
      <div class="form-section">
        <h3 class="section-title">基础信息</h3>
        <el-row :gutter="20">
          <el-col :span="12">
            <el-form-item label="姓名" prop="name">
              <el-input 
                v-model="formModel.name" 
                placeholder="请输入角色姓名"
                clearable
                maxlength="50"
                show-word-limit
              />
            </el-form-item>
          </el-col>
          <el-col :span="6">
            <el-form-item label="性别" prop="gender">
              <el-select
                v-model="formModel.gender"
                placeholder="请选择性别"
                clearable
                class="full-width"
              >
                <el-option label="男" value="男" />
                <el-option label="女" value="女" />
                <el-option label="其他" value="其他" />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="6">
            <el-form-item label="年龄" prop="age">
              <el-input-number
                v-model="formModel.age"
                :min="0"
                :max="150"
                placeholder="年龄"
                class="full-width"
              />
            </el-form-item>
          </el-col>
        </el-row>
      </div>

      <!-- 角色特征 section -->
      <div class="form-section">
        <h3 class="section-title">角色特征</h3>
        <el-row :gutter="20">
          <el-col :span="12">
            <el-form-item label="外貌" prop="appearance">
              <el-input
                v-model="formModel.appearance"
                type="textarea"
                :rows="3"
                placeholder="描述角色外貌特征"
                maxlength="500"
                show-word-limit
                resize="none"
              />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="性格" prop="personality">
              <el-input
                v-model="formModel.personality"
                type="textarea"
                :rows="3"
                placeholder="描述角色性格特点，可用关键词"
                maxlength="500"
                show-word-limit
                resize="none"
              />
            </el-form-item>
          </el-col>
        </el-row>
      </div>

      <!-- 背景故事 section -->
      <div class="form-section">
        <h3 class="section-title">背景故事</h3>
        <el-form-item prop="background">
          <el-input
            v-model="formModel.background"
            type="textarea"
            :rows="4"
            placeholder="详细描述角色背景故事"
            maxlength="1000"
            show-word-limit
            resize="vertical"
          />
        </el-form-item>
      </div>

      <!-- 当前状态 section -->
      <div class="form-section">
        <h3 class="section-title">当前状态</h3>
        <el-form-item prop="currentSituation">
          <el-input
            v-model="formModel.currentSituation"
            type="textarea"
            :rows="4"
            placeholder="详细描述角色当前状态，如：修为、物品、技能等"
            maxlength="1000"
            show-word-limit
            resize="vertical"
          />
        </el-form-item>
      </div>

      <!-- 角色关系 section -->
      <div class="form-section">
        <h3 class="section-title">
          角色关系
          <span class="section-subtitle">({{ formModel.relationships.length }})</span>
        </h3>
        <el-form-item prop="relationships">
          <div class="relationships-container">
            <el-table 
              :data="formModel.relationships" 
              :border="true"
              :stripe="true"
              class="relationships-table"
              empty-text="暂无角色关系"
            >
              <el-table-column 
                prop="name" 
                label="角色名" 
                width="180"
                show-overflow-tooltip
              />
              <el-table-column 
                prop="relation" 
                label="关系" 
                width="180"
                show-overflow-tooltip
              />
              <el-table-column label="操作" width="120" align="center">
                <template #default="scope">
                  <div class="action-buttons">
                    <el-button 
                      size="small" 
                      type="primary" 
                      link
                      @click="handleEditRelationship(scope.$index)"
                    >
                      编辑
                    </el-button>
                    <el-button 
                      size="small" 
                      type="danger" 
                      link
                      @click="handleRemoveRelationship(scope.$index)"
                    >
                      删除
                    </el-button>
                  </div>
                </template>
              </el-table-column>
            </el-table>
            <el-button 
              type="primary" 
              plain 
              @click="handleAddRelationship"
              class="add-relationship-btn"
            >
              <el-icon><Plus /></el-icon>
              添加关系
            </el-button>
          </div>
        </el-form-item>
      </div>

      <!-- 表单操作按钮 -->
      <div class="form-actions">
        <el-button 
          type="primary" 
          @click="handleSubmit" 
          :loading="isSaving"
          :disabled="!isFormModified"
        >
          {{ isSaving ? '提交中...' : '提交' }}
        </el-button>
        <el-button @click="handleReset" :disabled="!isFormModified">
          重置
        </el-button>
        <el-button @click="handleCancel">
          取消
        </el-button>
      </div>
    </el-form>

    <!-- 编辑关系对话框 -->
    <el-dialog
      v-model="relationshipDialogVisible"
      :title="relationshipDialogTitle"
      width="400px"
      :before-close="handleDialogClose"
    >
      <el-form 
        ref="relationFormRef"
        :model="editingRelation" 
        :rules="relationRules"
        label-width="80px"
      >
        <el-form-item label="角色名" prop="name">
          <el-input 
            v-model="editingRelation.name" 
            placeholder="请输入角色名"
            maxlength="50"
            show-word-limit
          />
        </el-form-item>
        <el-form-item label="关系" prop="relation">
          <el-input 
            v-model="editingRelation.relation" 
            placeholder="请输入关系描述"
            maxlength="100"
            show-word-limit
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <div class="dialog-footer">
          <el-button @click="relationshipDialogVisible = false">取消</el-button>
          <el-button 
            type="primary" 
            @click="handleConfirmEditRelation"
            :loading="isSavingRelation"
          >
            确定
          </el-button>
        </div>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
// ============================================================================
// 导入依赖模块
// ============================================================================

import { ref, reactive, computed, watch, nextTick, onMounted } from 'vue'
import { ElMessage, ElMessageBox, type FormInstance, type FormRules } from 'element-plus'
import { Plus } from '@element-plus/icons-vue'
import type { Character, SaveResult, Relationship } from '@/types/character'

// ============================================================================
// 类型定义
// ============================================================================

interface Props {
  character: Character
  bookId: number
}

interface Emits {
  (e: 'save', payload: SaveResult): void
  (e: 'cancel'): void
  (e: 'reset'): void
}

// ============================================================================
// Props 和 Emits 定义
// ============================================================================

const props = withDefaults(defineProps<Props>(), {
  character: () => ({
    id: null,
    name: '',
    gender: '',
    age: null,
    appearance: '',
    personality: '',
    background: '',
    currentSituation: '',
    relationships: [],
    promptTemplate: ''
  })
})

const emit = defineEmits<Emits>()

// ============================================================================
// 响应式状态管理
// ============================================================================

// 表单相关引用
const formRef = ref<FormInstance>()
const relationFormRef = ref<FormInstance>()

// 加载状态
const isSaving = ref(false)
const isSavingRelation = ref(false)

// 关系编辑对话框状态
const relationshipDialogVisible = ref(false)
const relationshipDialogTitle = ref('')
const editingIndex = ref(-1)

// 表单修改状态
const isFormModified = ref(false)
const originalData = ref<Character>({ ...props.character })

// 表单数据模型
const formModel = reactive<Character>({
  id: null,
  name: '',
  gender: '',
  age: null,
  appearance: '',
  personality: '',
  background: '',
  currentSituation: '',
  relationships: [],
  promptTemplate: ''
})

// 关系编辑模型
const editingRelation = reactive<Relationship>({
  name: '',
  relation: ''
})

// ============================================================================
// 计算属性
// ============================================================================

/**
 * 判断是否为新建角色
 */
const isCreating = computed(() => {
  return !props.character.id
})

/**
 * 获取待保存的角色数据
 */
const characterToSave = computed(() => {
  return {
    id: formModel.id,
    name: formModel.name,
    gender: formModel.gender,
    age: formModel.age,
    appearance: formModel.appearance,
    personality: formModel.personality,
    background: formModel.background,
    currentSituation: formModel.currentSituation,
    relationships: formModel.relationships,
    promptTemplate: formModel.promptTemplate,
    bookId: props.bookId
  }
})

// ============================================================================
// 表单验证规则
// ============================================================================

const formRules: FormRules = {
  name: [
    { required: true, message: '请输入角色姓名', trigger: 'blur' },
    { min: 1, max: 50, message: '长度在 1 到 50 个字符', trigger: 'blur' }
  ],
  gender: [
    { required: true, message: '请选择性别', trigger: 'change' }
  ],
  age: [
    { 
      validator: (rule, value, callback) => {
        // 允许空值或空字符串
        if (!value || value === '') {
          callback()
          return
        }
        const num = Number(value)
        if (isNaN(num) || num < 0 || num > 150) {
          callback(new Error('年龄必须在 0 到 150 之间'))
        } else {
          callback()
        }
      }, 
      trigger: 'blur' 
    }
  ],
  appearance: [
    { max: 500, message: '不能超过 500 个字符', trigger: 'blur' }
  ],
  personality: [
    { max: 500, message: '不能超过 500 个字符', trigger: 'blur' }
  ],
  background: [
    { max: 1000, message: '不能超过 1000 个字符', trigger: 'blur' }
  ],
  promptTemplate: [
    { max: 2000, message: '不能超过 2000 个字符', trigger: 'blur' }
  ]
}

const relationRules: FormRules = {
  name: [
    { required: true, message: '请输入角色名', trigger: 'blur' },
    { min: 1, max: 50, message: '长度在 1 到 50 个字符', trigger: 'blur' }
  ],
  relation: [
    { required: true, message: '请输入关系描述', trigger: 'blur' },
    { min: 1, max: 100, message: '长度在 1 到 100 个字符', trigger: 'blur' }
  ]
}

// ============================================================================
// 生命周期钩子
// ============================================================================

onMounted(() => {
  initForm()
})

// ============================================================================
// 数据监听器
// ============================================================================

/**
 * 监听传入角色数据变化，重新初始化表单
 */
watch(() => props.character, (newCharacter) => {
  if (newCharacter) {
    initForm()
  }
}, { deep: true })

/**
 * 监听表单数据变化，检测是否被修改
 */
watch(formModel, () => {
  checkFormModified()
}, { deep: true })

// ============================================================================
// 初始化方法
// ============================================================================

/**
 * 初始化表单数据
 */
const initForm = () => {
  formModel.id = props.character.id
  formModel.name = props.character.name
  formModel.gender = props.character.gender
  // 将数据库返回的年龄字符串转换为数字，如果为空则设为 null
  const ageValue = props.character.age as string | number | null | undefined
  formModel.age = (ageValue !== null && ageValue !== '' && ageValue !== undefined) ? Number(ageValue) : null
  formModel.appearance = props.character.appearance
  formModel.personality = props.character.personality
  formModel.background = props.character.background
  formModel.currentSituation = props.character.currentSituation
  formModel.relationships = [...props.character.relationships]
  formModel.promptTemplate = props.character.promptTemplate
  
  originalData.value = { ...props.character }
  isFormModified.value = false
}

// ============================================================================
// 表单状态管理
// ============================================================================

/**
 * 检测表单是否被修改
 */
const checkFormModified = () => {
  const current = JSON.stringify({
    name: formModel.name,
    gender: formModel.gender,
    age: formModel.age,
    appearance: formModel.appearance,
    personality: formModel.personality,
    background: formModel.background,
    currentSituation: formModel.currentSituation,
    relationships: formModel.relationships,
    promptTemplate: formModel.promptTemplate
  })
  
  const original = JSON.stringify(originalData.value)
  isFormModified.value = current !== original
}

// ============================================================================
// 表单操作方法
// ============================================================================

/**
 * 提交表单数据
 */
const handleSubmit = async () => {
  if (!formRef.value) return

  try {
    const valid = await formRef.value.validate()
    if (!valid) return

    isSaving.value = true

    try {
      let savedId: number
      let success: boolean
      
      if (isCreating.value) {
        // 新建角色
        savedId = await window.electronAPI.createCharacter({
          book_id: props.bookId,
          name: formModel.name,
          gender: formModel.gender,
          age: formModel.age !== null ? String(formModel.age) : null,
          appearance: formModel.appearance,
          personality: formModel.personality,
          background: formModel.background,
          current_situation: formModel.currentSituation,
          relationships: JSON.stringify(formModel.relationships),
          prompt_template: formModel.promptTemplate
        })
        success = savedId > 0
      } else {
        // 更新角色
        success = await window.electronAPI.updateCharacter(formModel.id!, {
          book_id: props.bookId,
          name: formModel.name,
          gender: formModel.gender,
          age: formModel.age !== null ? String(formModel.age) : null,
          appearance: formModel.appearance,
          personality: formModel.personality,
          background: formModel.background,
          current_situation: formModel.currentSituation,
          relationships: JSON.stringify(formModel.relationships),
          prompt_template: formModel.promptTemplate
        })
        savedId = formModel.id!
      }

      if (success) {
        const resultCharacter: Character = {
          ...characterToSave.value,
          id: savedId
        }

        ElMessage.success(isCreating.value ? '角色创建成功' : '角色更新成功')
        originalData.value = { ...resultCharacter }
        isFormModified.value = false

        emit('save', {
          character: resultCharacter,
          isNew: isCreating.value
        })
      } else {
        ElMessage.error(isCreating.value ? '角色创建失败' : '角色更新失败')
      }
    } catch (error) {
      console.error('保存角色失败:', error)
      ElMessage.error('保存角色时发生错误')
    }
  } catch (error) {
    console.error('表单验证失败:', error)
    ElMessage.warning('请检查表单数据')
  } finally {
    isSaving.value = false
  }
}

/**
 * 重置表单
 */
const handleReset = () => {
  ElMessageBox.confirm(
    '确定要重置表单吗？所有未保存的更改将会丢失。',
    '重置确认',
    {
      confirmButtonText: '确定',
      cancelButtonText: '取消',
      type: 'warning'
    }
  ).then(() => {
    initForm()
    ElMessage.success('表单已重置')
    emit('reset')
  }).catch(() => {
    // 取消重置
  })
}

/**
 * 取消编辑
 */
const handleCancel = () => {
  if (isFormModified.value) {
    ElMessageBox.confirm(
      '您有未保存的更改，确定要取消吗？',
      '确认离开',
      {
        confirmButtonText: '确定',
        cancelButtonText: '取消',
        type: 'warning'
      }
    ).then(() => {
      emit('cancel')
    }).catch(() => {
      // 取消操作
    })
  } else {
    emit('cancel')
  }
}

// ============================================================================
// 角色关系管理方法
// ============================================================================

/**
 * 添加新关系
 */
const handleAddRelationship = () => {
  editingIndex.value = -1
  relationshipDialogTitle.value = '添加角色关系'
  editingRelation.name = ''
  editingRelation.relation = ''
  relationshipDialogVisible.value = true
  nextTick(() => {
    relationFormRef.value?.clearValidate()
  })
}

/**
 * 编辑现有关系
 */
const handleEditRelationship = (index: number) => {
  editingIndex.value = index
  relationshipDialogTitle.value = '编辑角色关系'
  const relation = formModel.relationships[index]
  editingRelation.name = relation.name
  editingRelation.relation = relation.relation
  relationshipDialogVisible.value = true
  nextTick(() => {
    relationFormRef.value?.clearValidate()
  })
}

/**
 * 删除关系
 */
const handleRemoveRelationship = async (index: number) => {
  try {
    await ElMessageBox.confirm(
      '确定要删除这条关系吗？',
      '删除确认',
      {
        confirmButtonText: '确定',
        cancelButtonText: '取消',
        type: 'warning'
      }
    )
    formModel.relationships.splice(index, 1)
    ElMessage.success('关系删除成功')
  } catch (error) {
    if (error !== 'cancel') {
      console.error('删除关系失败:', error)
    }
  }
}

/**
 * 确认编辑关系
 */
const handleConfirmEditRelation = async () => {
  if (!relationFormRef.value) return

  try {
    const valid = await relationFormRef.value.validate()
    if (!valid) return

    isSavingRelation.value = true

    if (editingIndex.value >= 0) {
      formModel.relationships[editingIndex.value] = { ...editingRelation }
      ElMessage.success('关系更新成功')
    } else {
      formModel.relationships.push({ ...editingRelation })
      ElMessage.success('关系添加成功')
    }

    relationshipDialogVisible.value = false
    editingIndex.value = -1
    // 重置编辑关系对象，避免残留数据
    editingRelation.name = ''
    editingRelation.relation = ''
  } catch (error) {
    console.error('保存关系失败:', error)
  } finally {
    isSavingRelation.value = false
  }
}

/**
 * 处理对话框关闭
 */
const handleDialogClose = (done: () => void) => {
  ElMessageBox.confirm('确定要关闭吗？编辑的内容将不会保存。', '提示', {
    confirmButtonText: '确定',
    cancelButtonText: '取消',
    type: 'warning'
  }).then(() => {
    // 重置编辑关系对象
    editingRelation.name = ''
    editingRelation.relation = ''
    editingIndex.value = -1
    done()
  }).catch(() => {
    // 取消关闭
  })
}

// ============================================================================
// 暴露给父组件的属性和方法
// ============================================================================

defineExpose({
  isFormModified
})
</script>

<style scoped lang="scss">
// ============================================================================
// 组件容器样式
// ============================================================================

.character-card-editor {
  height: 100%;
  overflow-y: auto;
  padding: 20px;
}

.character-form {
  max-width: 900px;
  margin: 0 auto;
}

// ============================================================================
// 表单区块样式
// ============================================================================

.form-section {
  margin-bottom: 32px;
  
  &:last-child {
    margin-bottom: 0;
  }
}

.section-title {
  font-size: 16px;
  font-weight: 600;
  color: #303133;
  margin: 0 0 16px 0;
  padding-bottom: 8px;
  border-bottom: 1px solid #e4e7ed;
  
  .section-subtitle {
    font-size: 14px;
    color: #909399;
    margin-left: 8px;
  }
}

.full-width {
  width: 100%;
}

// ============================================================================
// 角色关系表格样式
// ============================================================================

.relationships-container {
  .relationships-table {
    margin-bottom: 16px;
    border-radius: 4px;
    overflow: hidden;
    
    :deep(.el-table__body) {
      .action-buttons {
        display: flex;
        gap: 8px;
      }
    }
  }
  
  .add-relationship-btn {
    width: 100%;
  }
}

// ============================================================================
// 表单操作按钮样式
// ============================================================================

.form-actions {
  margin-top: 32px;
  padding-top: 20px;
  border-top: 1px solid #e4e7ed;
  display: flex;
  justify-content: center;
  gap: 12px;
}

.dialog-footer {
  display: flex;
  justify-content: flex-end;
  gap: 12px;
}

// ============================================================================
// 响应式设计
// ============================================================================

@media (max-width: 768px) {
  .character-card-editor {
    padding: 12px;
  }
  
  .form-section {
    margin-bottom: 24px;
  }
  
  .form-actions {
    flex-direction: column;
    
    .el-button {
      width: 100%;
      margin-bottom: 8px;
      
      &:last-child {
        margin-bottom: 0;
      }
    }
  }
}
</style>