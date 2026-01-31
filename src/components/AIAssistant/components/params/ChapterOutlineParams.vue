<template>
  <div class="chapter-outline-params">
    <h4 class="section-title">
      <el-icon><List /></el-icon>
      <span>章节大纲参数</span>
    </h4>
    
    <div class="params-grid">
      <!-- 基本信息 -->
      <div class="param-group">
        <h5 class="group-title">基本信息</h5>
        <div class="group-content">
          <div class="param-item">
            <label class="param-label">起始章节</label>
            <el-input-number
              v-model="localParams.startChapter"
              :min="1"
              :max="1000"
              placeholder="从第几章开始"
              size="small"
              style="width: 100%"
            />
          </div>
          
          <div class="param-item">
            <label class="param-label">结束章节</label>
            <el-input-number
              v-model="localParams.endChapter"
              :min="localParams.startChapter + 1"
              :max="localParams.startChapter + 50"
              placeholder="到第几章结束"
              size="small"
              style="width: 100%"
            />
          </div>
          
          <div class="param-item">
            <label class="param-label">章节数量</label>
            <el-input-number
              v-model="chapterCount"
              :min="1"
              :max="50"
              :disabled="true"
              size="small"
              style="width: 100%"
            />
          </div>
        </div>
      </div>
      
      <!-- 故事上下文 -->
      <div class="param-group">
        <h5 class="group-title">故事上下文</h5>
        <div class="group-content">
          <div class="param-item full-width">
            <label class="param-label">前情提要</label>
            <el-input
              v-model="localParams.prevContent"
              type="textarea"
              :rows="4"
              placeholder="上一章或之前章节的主要内容，为本章提供上下文"
              resize="none"
            />
          </div>
          
          <div class="param-item full-width">
            <label class="param-label">当前故事进展</label>
            <el-input
              v-model="localParams.currentProgress"
              type="textarea"
              :rows="4"
              placeholder="故事当前发展到什么阶段，主要角色处于什么状态"
              resize="none"
            />
          </div>
          
          <div class="param-item full-width">
            <label class="param-label">整体故事大纲</label>
            <el-input
              v-model="localParams.overallOutline"
              type="textarea"
              :rows="4"
              placeholder="小说的整体故事大纲，帮助理解故事脉络"
              resize="none"
            />
          </div>
        </div>
      </div>
      
      <!-- 角色状态 -->
      <div class="param-group">
        <h5 class="group-title">角色状态</h5>
        <div class="group-content">
          <div class="param-item full-width">
            <label class="param-label">主角状态</label>
            <el-input
              v-model="localParams.protagonistStatus"
              type="textarea"
              :rows="3"
              placeholder="主角当前的状态、能力、情感和心理状态"
              resize="none"
            />
          </div>
          
          <div class="param-item full-width">
            <label class="param-label">配角状态</label>
            <el-input
              v-model="localParams.supportingCharactersStatus"
              type="textarea"
              :rows="3"
              placeholder="重要配角的当前状态和关系"
              resize="none"
            />
          </div>
          
          <div class="param-item full-width">
            <label class="param-label">反派状态</label>
            <el-input
              v-model="localParams.antagonistStatus"
              type="textarea"
              :rows="3"
              placeholder="反派的当前状态、计划和威胁程度"
              resize="none"
            />
          </div>
          
          <div class="param-item full-width">
            <label class="param-label">角色关系变化</label>
            <el-input
              v-model="localParams.relationshipChanges"
              type="textarea"
              :rows="3"
              placeholder="最近发生的角色关系变化"
              resize="none"
            />
          </div>
        </div>
      </div>
      
      <!-- 章节要求 -->
      <div class="param-group">
        <h5 class="group-title">章节要求</h5>
        <div class="group-content">
          <div class="param-item full-width">
            <label class="param-label">本章核心目标</label>
            <el-input
              v-model="localParams.chapterObjectives"
              type="textarea"
              :rows="3"
              placeholder="本章需要达成的主要目标，如：推进情节、发展角色、设置伏笔等"
              resize="none"
            />
          </div>
          
          <div class="param-item full-width">
            <label class="param-label">需要解决的问题</label>
            <el-input
              v-model="localParams.problemsToSolve"
              type="textarea"
              :rows="3"
              placeholder="本章需要解决的主要问题或冲突"
              resize="none"
            />
          </div>
          
          <div class="param-item full-width">
            <label class="param-label">需要设置的伏笔</label>
            <el-input
              v-model="localParams.foreshadowingNeeded"
              type="textarea"
              :rows="3"
              placeholder="本章需要设置的伏笔或悬念"
              resize="none"
            />
          </div>
          
          <div class="param-item">
            <label class="param-label">情感基调</label>
            <el-select
              v-model="localParams.emotionalTone"
              placeholder="选择情感基调"
              size="small"
              style="width: 100%"
            >
              <el-option label="欢快轻松" value="欢快轻松" />
              <el-option label="紧张刺激" value="紧张刺激" />
              <el-option label="悲伤沉重" value="悲伤沉重" />
              <el-option label="浪漫温馨" value="浪漫温馨" />
              <el-option label="悬疑神秘" value="悬疑神秘" />
              <el-option label="热血激情" value="热血激情" />
              <el-option label="幽默诙谐" value="幽默诙谐" />
              <el-option label="严肃庄重" value="严肃庄重" />
              <el-option label="黑暗压抑" value="黑暗压抑" />
              <el-option label="温馨治愈" value="温馨治愈" />
            </el-select>
          </div>
          
          <div class="param-item">
            <label class="param-label">节奏要求</label>
            <el-select
              v-model="localParams.pacingRequirement"
              placeholder="选择节奏要求"
              size="small"
              style="width: 100%"
            >
              <el-option label="快速推进" value="快速推进" />
              <el-option label="适中节奏" value="适中节奏" />
              <el-option label="缓慢铺垫" value="缓慢铺垫" />
              <el-option label="张弛有度" value="张弛有度" />
            </el-select>
          </div>
        </div>
      </div>
      
      <!-- 结构设置 -->
      <div class="param-group">
        <h5 class="group-title">结构设置</h5>
        <div class="group-content">
          <div class="param-item">
            <label class="param-label">每章字数建议</label>
            <el-input-number
              v-model="localParams.wordsPerChapter"
              :min="1000"
              :max="10000"
              :step="500"
              placeholder="每章建议字数"
              size="small"
              style="width: 100%"
            />
          </div>
          
          <div class="param-item">
            <label class="param-label">是否需要章节标题</label>
            <el-switch
              v-model="localParams.needChapterTitles"
              active-text="是"
              inactive-text="否"
            />
          </div>
          
          <div class="param-item">
            <label class="param-label">是否需要章节摘要</label>
            <el-switch
              v-model="localParams.needChapterSummaries"
              active-text="是"
              inactive-text="否"
            />
          </div>
          
          <div class="param-item">
            <label class="param-label">是否需要场景划分</label>
            <el-switch
              v-model="localParams.needSceneDivision"
              active-text="是"
              inactive-text="否"
            />
          </div>
        </div>
      </div>
      
      <!-- 高级选项 -->
      <div class="param-group">
        <h5 class="group-title">高级选项</h5>
        <div class="group-content">
          <div class="param-item full-width">
            <label class="param-label">特殊要求</label>
            <el-input
              v-model="localParams.specialRequirements"
              type="textarea"
              :rows="3"
              placeholder="特殊要求或需要注意的事项"
              resize="none"
            />
          </div>
          
          <div class="param-item">
            <label class="param-label">详细程度</label>
            <el-select
              v-model="localParams.detailLevel"
              placeholder="选择详细程度"
              size="small"
              style="width: 100%"
            >
              <el-option label="简洁概要" value="简洁概要" />
              <el-option label="适中详细" value="适中详细" />
              <el-option label="非常详细" value="非常详细" />
            </el-select>
          </div>
          
          <div class="param-item">
            <label class="param-label">包含对话建议</label>
            <el-switch
              v-model="localParams.includeDialogueSuggestions"
              active-text="是"
              inactive-text="否"
            />
          </div>
          
          <div class="param-item">
            <label class="param-label">包含描写建议</label>
            <el-switch
              v-model="localParams.includeDescriptionSuggestions"
              active-text="是"
              inactive-text="否"
            />
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { List } from '@element-plus/icons-vue'

interface Props {
  bookId?: number
  currentNodeData?: any
  modelValue: any
}

const props = defineProps<Props>()
const emit = defineEmits(['update:modelValue'])

// 本地参数
const localParams = ref({
  startChapter: 1,
  endChapter: 5,
  prevContent: '',
  currentProgress: '',
  overallOutline: '',
  protagonistStatus: '',
  supportingCharactersStatus: '',
  antagonistStatus: '',
  relationshipChanges: '',
  chapterObjectives: '',
  problemsToSolve: '',
  foreshadowingNeeded: '',
  emotionalTone: '适中节奏',
  pacingRequirement: '适中节奏',
  wordsPerChapter: 3000,
  needChapterTitles: true,
  needChapterSummaries: true,
  needSceneDivision: true,
  specialRequirements: '',
  detailLevel: '适中详细',
  includeDialogueSuggestions: true,
  includeDescriptionSuggestions: true
})

// 计算属性
const chapterCount = computed(() => {
  return localParams.value.endChapter - localParams.value.startChapter + 1
})

// 监听本地参数变化，更新父组件
watch(localParams, (newVal) => {
  emit('update:modelValue', newVal)
}, { deep: true })

// 监听父组件参数变化，更新本地参数
watch(() => props.modelValue, (newVal) => {
  if (newVal) {
    localParams.value = { ...localParams.value, ...newVal }
  }
}, { immediate: true })

// 如果当前节点数据有章节信息，自动填充
watch(() => props.currentNodeData, (data) => {
  if (data) {
    if (data.chapterNumber) {
      localParams.value.startChapter = data.chapterNumber
      localParams.value.endChapter = data.chapterNumber + 4
    }
    if (data.content) {
      localParams.value.prevContent = data.content.substring(0, 500) + '...'
    }
    if (data.outline) {
      localParams.value.overallOutline = data.outline
    }
  }
}, { immediate: true })
</script>

<style scoped lang="scss">
.chapter-outline-params {
  height: 100%;
  overflow-y: auto;
  padding-right: 8px;
}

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

.params-grid {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.param-group {
  background-color: white;
  border-radius: 8px;
  padding: 16px;
  border: 1px solid #e4e7ed;
  
  .group-title {
    margin: 0 0 16px 0;
    font-size: 13px;
    font-weight: 600;
    color: #409eff;
    display: flex;
    align-items: center;
    gap: 6px;
    
    &::before {
      content: '';
      width: 4px;
      height: 14px;
      background-color: #409eff;
      border-radius: 2px;
    }
  }
  
  .group-content {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
    gap: 16px;
    
    .param-item {
      display: flex;
      flex-direction: column;
      gap: 6px;
      
      &.full-width {
        grid-column: 1 / -1;
      }
      
      .param-label {
        font-size: 12px;
        color: #606266;
        font-weight: 500;
      }
      
      :deep(.el-input),
      :deep(.el-select),
      :deep(.el-input-number),
      :deep(.el-switch) {
        width: 100%;
      }
      
      :deep(.el-textarea) textarea {
        font-size: 13px;
        line-height: 1.5;
      }
    }
  }
}

@media (max-width: 768px) {
  .param-group {
    .group-content {
      grid-template-columns: 1fr;
    }
  }
}
</style>    