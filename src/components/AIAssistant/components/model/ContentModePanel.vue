<template>
  <div class="content-mode-panel">
    <!-- 生成类型选择 -->
    <div class="generate-type">
      <el-select
        v-model="selectedType"
        placeholder="选择生成类型"
        class="type-selector"
        size="small"
        @change="handleTypeChange"
      >
        <el-option-group label="小说结构">
          <el-option label="小说大纲" value="novel_outline" />
          <el-option label="章节大纲" value="chapter_outline" />
          <el-option label="生成章节" value="chapter_content" />
          <el-option label="继续写作" value="continue_writing" />
        </el-option-group>
        <el-option-group label="内容优化">
          <el-option label="润色修改" value="polish" />
          <el-option label="扩写段落" value="expand" />
          <el-option label="缩写精简" value="condense" />
        </el-option-group>
        <el-option-group label="创意元素">
          <el-option label="角色对话" value="character_dialogue" />
          <el-option label="场景描写" value="scene_description" />
          <el-option label="冲突设计" value="conflict_design" />
          <el-option label="伏笔设置" value="foreshadowing" />
          <el-option label="情节转折" value="plot_twist" />
        </el-option-group>
      </el-select>
    </div>

    <!-- 动态参数区域 -->
    <div class="dynamic-params" v-if="selectedType">
      <component
        :is="paramComponent"
        :book-id="bookId"
        :current-node-data="currentNodeData"
        v-model="generateParams"
      />
    </div>

    <!-- 上下文输入 -->
    <div class="context-input">
      <h4 class="section-title">
        <el-icon><Document /></el-icon>
        <span>上下文内容</span>
        <el-tooltip content="可粘贴当前编辑的内容作为上下文参考">
          <el-icon class="tip-icon"><InfoFilled /></el-icon>
        </el-tooltip>
      </h4>
      <el-input
        v-model="contextText"
        type="textarea"
        :rows="8"
        placeholder="输入上下文内容（选填）..."
        resize="none"
        @keydown.ctrl.enter="$emit('submit', getGenerateData())"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, defineAsyncComponent, markRaw } from 'vue'
import { Document, InfoFilled } from '@element-plus/icons-vue'
import type { GenerateRequest, GenerateParams } from '@/types/assistant'

// 异步加载参数组件
const NovelOutlineParams = defineAsyncComponent(() => import('../params/OutlineParams.vue'))
const ChapterOutlineParams = defineAsyncComponent(() => import('../params/ChapterOutlineParams.vue'))
const ChapterContentParams = defineAsyncComponent(() => import('../params/ChapterContentParams.vue'))
const DefaultParams = defineAsyncComponent(() => import('../params/DefaultParams.vue'))

interface Props {
  bookId: number
  currentNodeType: string
  currentNodeData: any
}

interface Emits {
  (e: 'submit', data: GenerateRequest): void
}

const props = defineProps<Props>()
const emit = defineEmits<Emits>()

const selectedType = ref('')
const contextText = ref('')
const generateParams = ref<GenerateParams>({})

// 根据类型选择对应的参数组件
const paramComponent = computed(() => {
  const componentMap: Record<string, any> = {
    'novel_outline': markRaw(NovelOutlineParams),
    'chapter_outline': markRaw(ChapterOutlineParams),
    'chapter_content': markRaw(ChapterContentParams),
  }
  return componentMap[selectedType.value] || markRaw(DefaultParams)
})

const canGenerate = computed(() => {
  if (!selectedType.value) return false
  
  // 不同类型有不同的必填参数
  switch (selectedType.value) {
    case 'novel_outline':
      return !!generateParams.value.genre && !!generateParams.value.theme
    case 'chapter_outline':
      return !!generateParams.value.chapterRange
    case 'chapter_content':
      return !!generateParams.value.chapterNumber && !!generateParams.value.currentChapterOutline
    default:
      return true
  }
})

const handleTypeChange = () => {
  // 重置参数
  generateParams.value = {}
  
  // 根据当前节点数据自动填充部分参数
  if (props.currentNodeData) {
    switch (selectedType.value) {
      case 'continue_writing':
        contextText.value = props.currentNodeData.content || ''
        break
      case 'chapter_content':
        generateParams.value.chapterNumber = props.currentNodeData.chapterNumber
        generateParams.value.currentChapterOutline = props.currentNodeData.outline || ''
        break
    }
  }
}

const getGenerateData = (): GenerateRequest => {
  return {
    name: "请求名称",
    type: selectedType.value,
    params: generateParams.value,
    context: contextText.value,
    mode: 'content'
  }
}

defineExpose({
  canGenerate,
  getGenerateData
})
</script>

<style scoped lang="scss">
.content-mode-panel {
  height: 100%;
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.generate-type {
  .type-selector {
    width: 100%;
  }
}

.dynamic-params {
  flex: 1;
  overflow-y: auto;
  padding-right: 4px;
}

.section-title {
  margin: 0 0 12px 0;
  font-size: 14px;
  font-weight: 600;
  color: #303133;
  display: flex;
  align-items: center;
  gap: 8px;
  
  .tip-icon {
    color: #909399;
    cursor: help;
  }
}

.context-input {
  margin-top: auto;
}
</style>