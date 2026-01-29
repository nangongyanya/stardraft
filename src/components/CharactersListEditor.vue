<template>
  <div class="characters-list-editor">
    <div class="characters-list">
      <el-card 
        v-for="character in charactersList" 
        :key="character.id"
        class="character-item"
        @click="selectCharacter(character)"
      >
        <template #header>
          <div class="character-header">
            <span class="character-name">{{ character.name || '未命名角色' }}</span>
            <div>
              <el-button size="small" type="primary" @click.stop="editCharacter(character)">编辑</el-button>
              <el-button size="small" type="danger" @click.stop="deleteCharacterItem(character)">删除</el-button>
            </div>
          </div>
        </template>
        <p><strong>性别：</strong>{{ character.gender || '未设置' }}</p>
        <p><strong>年龄：</strong>{{ character.age || '未设置' }}</p>
        <p><strong>外貌：</strong>{{ character.appearance || '未设置' }}</p>
        <p><strong>性格：</strong>{{ character.personality || '未设置' }}</p>
      </el-card>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, watchEffect } from 'vue'
import { ElCard, ElButton, ElMessage, ElMessageBox } from 'element-plus'

// 定义 props
interface Props {
  bookId: number
}
const props = defineProps<Props>()

// 定义 emits
interface Emits {
  (e: 'character-selected', character: any): void
  (e: 'character-edited', character: any): void
  (e: 'character-deleted', characterId: number): void
  (e: 'characters-loaded', characters: any[]): void
  (e: 'add-new-character'): void
}
const emit = defineEmits<Emits>()

// 人物卡列表数据
const charactersList = ref<any[]>([])

// 加载人物卡列表
const loadCharactersList = async (projectId: number) => {
  try {
    const characters = await window.electronAPI.getCharactersByBookId(projectId)
    charactersList.value = characters
    emit('characters-loaded', characters)
  } catch (error) {
    console.error('Failed to load characters:', error)
    charactersList.value = []
    ElMessage.error('加载人物卡列表失败')
  }
}

// 选择一个人物卡进行编辑
const selectCharacter = (character: any) => {
  emit('character-selected', character)
}

// 编辑人物卡
const editCharacter = (character: any) => {
  emit('character-edited', character)
}

// 删除人物卡
const deleteCharacterItem = async (character: any) => {
  try {
    await ElMessageBox.confirm(
      `确定要删除 "${character.name || '未命名角色'}" 吗？`,
      '删除确认',
      {
        confirmButtonText: '确定',
        cancelButtonText: '取消',
        type: 'warning'
      }
    )
    
    const success = await window.electronAPI.deleteCharacter(character.id)
    if (success) {
      // 从列表中移除
      const index = charactersList.value.findIndex((c: any) => c.id === character.id)
      if (index !== -1) {
        charactersList.value.splice(index, 1)
      }
      
      ElMessage.success('人物卡删除成功')
      emit('character-deleted', character.id)
    } else {
      ElMessage.error('人物卡删除失败')
    }
  } catch (error) {
    if (error !== 'cancel') {
      console.error('Failed to delete character:', error)
      ElMessage.error('删除人物卡失败')
    }
  }
}

// 加载数据
onMounted(() => {
  loadCharactersList(props.bookId)
})

// 自动追踪依赖并响应变化
watchEffect(() => {
  if (props.bookId !== undefined && props.bookId !== null) {
    loadCharactersList(props.bookId)
  }
})
</script>

<style scoped>
.characters-list-editor {
  width: 100%;
}

.characters-list-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 1rem;
}

.character-item {
  margin-bottom: 1rem;
  cursor: pointer;
}

.character-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.character-name {
  font-weight: bold;
  font-size: 1.1em;
}

.character-item:hover {
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
  transform: translateY(-2px);
}
</style>