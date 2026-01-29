<template>
  <div class="character-card-editor">
    <el-form :model="localCharacter" label-width="100px" style="max-width: 600px;">
      <el-form-item label="姓名">
        <el-input v-model="localCharacter.name" placeholder="请输入角色姓名" />
      </el-form-item>

      <el-form-item label="性别">
        <el-radio-group v-model="localCharacter.gender">
          <el-radio label="男">男</el-radio>
          <el-radio label="女">女</el-radio>
          <el-radio label="其他">其他</el-radio>
        </el-radio-group>
      </el-form-item>

      <el-form-item label="年龄">
        <el-input-number v-model="localCharacter.age" :min="0" :max="150" />
      </el-form-item>

      <el-form-item label="外貌">
        <el-input
          v-model="localCharacter.appearance"
          type="textarea"
          :rows="3"
          placeholder="描述角色外貌特征"
        />
      </el-form-item>

      <el-form-item label="性格">
        <el-input
          v-model="localCharacter.personality"
          type="textarea"
          :rows="3"
          placeholder="描述角色性格特点，可用关键词"
        />
      </el-form-item>

      <el-form-item label="背景故事">
        <el-input
          v-model="localCharacter.background"
          type="textarea"
          :rows="4"
          placeholder="详细描述角色背景故事"
        />
      </el-form-item>

      <el-form-item label="角色关系">
        <el-table :data="localCharacter.relationships" style="width: 100%">
          <el-table-column prop="name" label="角色名" width="180" />
          <el-table-column prop="relation" label="关系" width="180" />
          <el-table-column label="操作">
            <template #default="scope">
              <el-button size="small" @click="editRelationship(scope.$index)">编辑</el-button>
              <el-button size="small" type="danger" @click="removeRelationship(scope.$index)">删除</el-button>
            </template>
          </el-table-column>
        </el-table>
        <el-button @click="addRelationship" style="margin-top: 10px;">添加关系</el-button>
      </el-form-item>

      <el-form-item label="提示词模板">
        <el-input
          v-model="localCharacter.promptTemplate"
          type="textarea"
          :rows="4"
          placeholder="例如：请以{{name}}的视角，表现出其{{性格}}..."
        />
      </el-form-item>

      <el-form-item>
        <el-button type="primary" @click="saveCharacter">提交</el-button>
        <el-button @click="resetForm">重置</el-button>
      </el-form-item>
    </el-form>

    <!-- 编辑关系对话框 -->
    <el-dialog v-model="dialogVisible" title="编辑关系" width="400px">
      <el-form :model="editingRelation" label-width="80px">
        <el-form-item label="角色名">
          <el-input v-model="editingRelation.name" placeholder="请输入角色名" />
        </el-form-item>
        <el-form-item label="关系">
          <el-input v-model="editingRelation.relation" placeholder="请输入关系描述" />
        </el-form-item>
      </el-form>
      <template #footer>
        <span class="dialog-footer">
          <el-button @click="cancelEditRelation">取消</el-button>
          <el-button type="primary" @click="confirmEditRelation">确定</el-button>
        </span>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { defineProps, defineEmits, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'

// 定义类型
interface Relationship {
  name: string
  relation: string
}

interface Character {
  id: number | null
  name: string
  gender: string
  age: number | null
  appearance: string
  personality: string
  background: string
  relationships: Relationship[]
  promptTemplate: string
}

const props = defineProps<{
  characterData: Character
  bookId: number
}>()

const emit = defineEmits<{
  (e: 'save-success', payload: { character: Character; isNew: boolean }): void
}>()

// 使用 local copy 避免直接修改 props
const localCharacter = ref<Character>({ ...props.characterData })

// 同步 props 变化（如果父组件动态切换角色）
watch(
  () => props.characterData,
  (newVal) => {
    localCharacter.value = { ...newVal }
  },
  { deep: true }
)

// ====== 关系编辑逻辑 ======
const dialogVisible = ref(false)
const editingIndex = ref(-1)
const editingRelation = ref<Relationship>({ name: '', relation: '' })

const addRelationship = () => {
  localCharacter.value.relationships.push({ name: '', relation: '' })
  editRelationship(localCharacter.value.relationships.length - 1)
}

const removeRelationship = (index: number) => {
  localCharacter.value.relationships.splice(index, 1)
  ElMessage.success('关系删除成功')
}

const editRelationship = (index: number) => {
  editingIndex.value = index
  // 深拷贝确保响应式
  editingRelation.value = { ...localCharacter.value.relationships[index] }
  dialogVisible.value = true
}

const cancelEditRelation = () => {
  dialogVisible.value = false
  editingIndex.value = -1
  editingRelation.value = { name: '', relation: '' }
}

const confirmEditRelation = () => {
  if (editingIndex.value >= 0) {
    localCharacter.value.relationships[editingIndex.value] = { ...editingRelation.value }
    cancelEditRelation()
    ElMessage.success('关系保存成功')
  }
}

// ====== 表单操作 ======
const resetForm = () => {
  localCharacter.value = {
    id: null,
    name: '',
    gender: '',
    age: null,
    appearance: '',
    personality: '',
    background: '',
    relationships: [],
    promptTemplate: ''
  }
  // ElMessage.info('表单已重置')
}

// ====== 保存逻辑 ======
const saveCharacter = async () => {
  console.log('localCharacter.value.id： ', localCharacter.value.id)
  const isCreating = localCharacter.value.id === null || localCharacter.value.id === undefined || localCharacter.value.id <= 0
  const characterToSave = { ...localCharacter.value }

  try {
    let savedId: number | null = null
    let success = false

    if (isCreating) {
      // 创建新角色
      const newCharacter = {
        project_id: props.bookId,
        name: characterToSave.name,
        gender: characterToSave.gender,
        age: characterToSave.age,
        appearance: characterToSave.appearance,
        personality: characterToSave.personality,
        background: characterToSave.background,
        relationships: JSON.stringify(characterToSave.relationships),
        prompt_template: characterToSave.promptTemplate
      }

      savedId = await window.electronAPI.createCharacter(newCharacter)
      success = typeof savedId === 'number' && savedId > 0
    } else {
      console.log('更新角色： ', characterToSave)
      console.log('更新角色 ID： ', localCharacter.value.id!)
      // 更新现有角色
      success = await window.electronAPI.updateCharacter(localCharacter.value.id!, {
        book_id: props.bookId,
        name: characterToSave.name,
        gender: characterToSave.gender,
        age: characterToSave.age,
        appearance: characterToSave.appearance,
        personality: characterToSave.personality,
        background: characterToSave.background,
        relationships: JSON.stringify(characterToSave.relationships),
        prompt_template: characterToSave.promptTemplate
      })
      savedId = localCharacter.value.id!
    }

    if (success) {
      // 先 emit 成功事件（使用保存前的数据 + 新 ID）
      const resultCharacter: Character = {
        ...characterToSave,
        id: savedId
      }

      emit('save-success', {
        character: resultCharacter,
        isNew: isCreating
      })

      // 再重置表单（不影响 emit 数据）
      resetForm()

      ElMessage.success(isCreating ? '角色创建成功' : '角色更新成功')
    } else {
      ElMessage.error(isCreating ? '角色创建失败' : '角色更新失败')
    }
  } catch (error) {
    console.error('Failed to save character:', error)
    ElMessage.error('保存角色时发生错误')
  }
}
</script>

<style scoped>
.character-card-editor {
  padding: 20px 0;
}
</style>