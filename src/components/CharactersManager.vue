<template>
  <div class="characters-manager">
    <div v-if="viewMode === 'list'" class="characters-list-header">
      <el-button size="small" type="success" @click="createCharacter">
        <el-icon><Plus /></el-icon>
        新增
      </el-button>
    </div>
    <!-- 人物卡列表视图 -->
    <div v-if="viewMode === 'list'" class="characters-list-view">
      <CharactersListEditor 
        :book-id="bookId"
        @character-selected="selectCharacter"
        @character-edited="editCharacter"
        @characters-loaded="onCharactersLoaded"
        @add-new-character="createCharacter"
      />
    </div>

    <!-- 人物卡编辑视图 -->
    <div v-else-if="viewMode === 'edit'" class="character-edit-view">
      <div class="character-editor-header">
        <el-button size="small" @click="goBackToList">
          <el-icon><ArrowLeft /></el-icon>
          返回列表
        </el-button>
      </div>
      <CharacterCardEditor 
        :character-data="currentCharacter" 
        :book-id="bookId"
        @save-success="onCharacterSaveSuccess"
      />
    </div>

    <!-- 新建人物卡视图 -->
    <div v-else-if="viewMode === 'create'" class="character-create-view">
      <div class="character-editor-header">
        <el-button size="small" @click="goBackToList">
          <el-icon><ArrowLeft /></el-icon>
          返回列表
        </el-button>
      </div>
      <CharacterCardEditor 
        :character-data="emptyCharacter"
        :book-id="bookId"
        @save-success="onCharacterSaveSuccess"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive } from 'vue'
import { ElButton, ElIcon } from 'element-plus'
import { Plus, ArrowLeft } from '@element-plus/icons-vue'
import CharactersListEditor from './CharactersListEditor.vue'
import CharacterCardEditor from './CharacterCardEditor.vue'

// 定义 props
interface Props {
  bookId: number
}
const props = withDefaults(defineProps<Props>(), {})

// 定义 emits
interface Emits {
  (e: 'character-saved', result: { character: any; isNew: boolean }): void
  (e: 'character-deleted', characterId: number): void
}
const emit = defineEmits<Emits>()

// 视图模式
const viewMode = ref<'list' | 'edit' | 'create'>('list')

// 当前人物卡数据
const currentCharacter = ref<any>({
  name: '',
  gender: '',
  age: null,
  appearance: '',
  personality: '',
  background: '',
  relationships: [],
  promptTemplate: ''
})

// 空人物卡数据（用于新建）
const emptyCharacter = reactive({
  id: null, 
  name: '',
  gender: '',
  age: null,
  appearance: '',
  personality: '',
  background: '',
  relationships: [],
  promptTemplate: ''
})

// 人物卡列表数据
const charactersList = ref<any[]>([])

// 选择人物卡进行编辑
const selectCharacter = (character: any) => {
  currentCharacter.value = {
    id: character.id,
    name: character.name,
    gender: character.gender,
    age: character.age,
    appearance: character.appearance,
    personality: character.personality,
    background: character.background,
    relationships: JSON.parse(character.relationships || '[]'),
    promptTemplate: character.prompt_template
  }
  viewMode.value = 'edit'
}

// 编辑人物卡
const editCharacter = (character: any) => {
  selectCharacter(character)
}

// 新建人物卡
const createCharacter = () => {
  currentCharacter.value = { ...emptyCharacter }
  viewMode.value = 'create'
}

// 从编辑/创建视图返回列表视图
const goBackToList = () => {
  viewMode.value = 'list'
  currentCharacter.value = { ...emptyCharacter }
}

// 处理人物卡保存成功
const onCharacterSaveSuccess = (result: { character: any; isNew: boolean }) => {
  goBackToList()
}

// 处理人物卡列表加载完成
const onCharactersLoaded = (characters: any[]) => {
  charactersList.value = characters
}

// 暴露方法供父组件调用
defineExpose({
  createCharacter,
  refreshList: () => {
    viewMode.value = 'list'
  }
})
</script>

<style scoped>
.characters-manager {
  width: 100%;
  height: 100%;
}

.characters-list-view,
.character-edit-view,
.character-create-view {
  width: 100%;
  height: 100%;
}

.character-editor-header {
  margin-bottom: 1rem;
}
</style>