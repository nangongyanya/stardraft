<template>
  <div class="chapter-content-params">
    <h4 class="section-title">
      <el-icon><DocumentCopy /></el-icon>
      <span>章节内容参数</span>
    </h4>
    
    <div class="params-grid">
      <!-- 基础信息 -->
      <div class="param-group">
        <h5 class="group-title">基础信息</h5>
        <div class="group-content">
          <div class="param-item">
            <label class="param-label">章节序号</label>
            <el-input-number
              v-model="localParams.chapterNumber"
              :min="1"
              :max="999"
              placeholder="第几章"
              size="small"
              style="width: 100%"
            />
          </div>
          
          <div class="param-item">
            <label class="param-label">目标字数</label>
            <el-input-number
              v-model="localParams.wordCount"
              :min="1000"
              :max="10000"
              :step="500"
              placeholder="目标字数"
              size="small"
              style="width: 100%"
            />
          </div>
          
          <div class="param-item">
            <label class="param-label">写作风格</label>
            <el-select
              v-model="localParams.writingStyle"
              placeholder="选择写作风格"
              size="small"
              style="width: 100%"
            >
              <el-option label="文学优美" value="literary" />
              <el-option label="通俗易懂" value="simple" />
              <el-option label="悬疑紧张" value="suspense" />
              <el-option label="幽默风趣" value="humorous" />
              <el-option label="史诗宏大" value="epic" />
              <el-option label="轻松愉快" value="light" />
              <el-option label="深沉严肃" value="serious" />
              <el-option label="热血激情" value="passionate" />
            </el-select>
          </div>
          
          <div class="param-item">
            <label class="param-label">叙述视角</label>
            <el-select
              v-model="localParams.perspective"
              placeholder="选择叙述视角"
              size="small"
              style="width: 100%"
            >
              <el-option label="第一人称" value="first_person" />
              <el-option label="第三人称" value="third_person" />
              <el-option label="上帝视角" value="omniscient" />
              <el-option label="多视角切换" value="multiple" />
            </el-select>
          </div>
        </div>
      </div>
      
      <!-- 章节关联 -->
      <div class="param-group">
        <h5 class="group-title">章节关联</h5>
        <div class="group-content">
          <div class="param-item full-width">
            <label class="param-label">上一章内容</label>
            <el-input
              v-model="localParams.prevChapterContent"
              type="textarea"
              :rows="4"
              placeholder="上一章的详细内容..."
              resize="none"
            />
          </div>
          
          <div class="param-item full-width">
            <label class="param-label">本章大纲</label>
            <el-input
              v-model="localParams.currentChapterOutline"
              type="textarea"
              :rows="4"
              placeholder="本章的详细大纲和要求..."
              resize="none"
            />
          </div>
          
          <div class="param-item full-width">
            <label class="param-label">下一章大纲</label>
            <el-input
              v-model="localParams.nextChapterOutline"
              type="textarea"
              :rows="3"
              placeholder="下一章的规划大纲..."
              resize="none"
            />
          </div>
        </div>
      </div>
      
      <!-- 故事设定 -->
      <div class="param-group">
        <h5 class="group-title">故事设定</h5>
        <div class="group-content">
          <div class="param-item full-width">
            <label class="param-label">故事脉络</label>
            <el-input
              v-model="localParams.storyFlow"
              type="textarea"
              :rows="3"
              placeholder="整体故事的发展脉络..."
              resize="none"
            />
          </div>
          
          <div class="param-item full-width">
            <label class="param-label">关键情节</label>
            <el-input
              v-model="localParams.keyPlotPoints"
              type="textarea"
              :rows="3"
              placeholder="本章需要包含的关键情节点..."
              resize="none"
            />
          </div>
          
          <div class="param-item">
            <label class="param-label">章节位置</label>
            <el-select
              v-model="localParams.chapterPosition"
              placeholder="章节在故事中的位置"
              size="small"
              style="width: 100%"
            >
              <el-option label="开头" value="beginning" />
              <el-option label="发展" value="development" />
              <el-option label="高潮" value="climax" />
              <el-option label="结尾" value="ending" />
              <el-option label="过渡" value="transition" />
            </el-select>
          </div>
        </div>
      </div>
      
      <!-- 角色信息 -->
      <div class="param-group">
        <h5 class="group-title">角色信息</h5>
        <div class="group-content">
          <div class="param-item full-width">
            <label class="param-label">使用角色</label>
            <el-select
              v-model="localParams.selectedCharacters"
              multiple
              placeholder="选择本章出现的角色"
              size="small"
              style="width: 100%"
            >
              <el-option
                v-for="character in characterOptions"
                :key="character.id"
                :label="character.name"
                :value="character.id"
              >
                <span>{{ character.name }}</span>
                <span style="float: right; color: #8492a6; font-size: 13px">
                  {{ character.role }}
                </span>
              </el-option>
            </el-select>
          </div>
          
          <div class="param-item full-width">
            <label class="param-label">角色关系</label>
            <el-input
              v-model="localParams.characterRelations"
              type="textarea"
              :rows="3"
              placeholder="本章角色的关系和互动..."
              resize="none"
            />
          </div>
        </div>
      </div>
      
      <!-- 高级设置 -->
      <div class="param-group">
        <h5 class="group-title">高级设置</h5>
        <div class="group-content">
          <div class="param-item">
            <label class="param-label">情感基调</label>
            <el-select
              v-model="localParams.emotionalTone"
              placeholder="选择情感基调"
              size="small"
              style="width: 100%"
            >
              <el-option label="欢快" value="joyful" />
              <el-option label="悲伤" value="sad" />
              <el-option label="紧张" value="tense" />
              <el-option label="浪漫" value="romantic" />
              <el-option label="悬疑" value="mysterious" />
              <el-option label="激烈" value="intense" />
              <el-option label="平静" value="calm" />
              <el-option label="激昂" value="inspiring" />
            </el-select>
          </div>
          
          <div class="param-item">
            <label class="param-label">节奏控制</label>
            <el-select
              v-model="localParams.pacing"
              placeholder="选择节奏"
              size="small"
              style="width: 100%"
            >
              <el-option label="缓慢铺垫" value="slow" />
              <el-option label="适中推进" value="medium" />
              <el-option label="快速紧凑" value="fast" />
              <el-option label="张弛有度" value="balanced" />
            </el-select>
          </div>
          
          <div class="param-item">
            <label class="param-label">是否续写</label>
            <el-switch
              v-model="localParams.isContinue"
              active-text="是"
              inactive-text="否"
            />
          </div>
          
          <div v-if="localParams.isContinue" class="param-item full-width">
            <label class="param-label">续写起始</label>
            <el-input
              v-model="localParams.continueFrom"
              type="textarea"
              :rows="3"
              placeholder="从什么内容开始续写..."
              resize="none"
            />
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import { DocumentCopy } from '@element-plus/icons-vue'
import type { ChapterParams } from '../../../../types/assistant'

interface Props {
  bookId?: number
  currentNodeData?: any
  modelValue: ChapterParams
}

const props = defineProps<Props>()
const emit = defineEmits(['update:modelValue'])

// 本地参数
const localParams = ref<ChapterParams>({
  chapterNumber: 1,
  prevChapterContent: '',
  currentChapterOutline: '',
  nextChapterOutline: '',
  storyFlow: '',
  characterCards: [],
  writingStyle: 'literary',
  perspective: 'third_person',
  wordCount: 3000,
  chapterTitle: '',
  keyPlotPoints: '',
  chapterPosition: 'development',
  selectedCharacters: [],
  characterRelations: '',
  emotionalTone: 'balanced',
  pacing: 'medium',
  isContinue: false,
  continueFrom: ''
})

// 角色选项
const characterOptions = ref([
  { id: 1, name: '林风', role: '主角' },
  { id: 2, name: '李青', role: '挚友' },
  { id: 3, name: '赵天宇', role: '反派' },
  { id: 4, name: '师父', role: '导师' }
])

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
      localParams.value.chapterNumber = data.chapterNumber
    }
    if (data.chapterTitle) {
      localParams.value.chapterTitle = data.chapterTitle
    }
    if (data.outline) {
      localParams.value.currentChapterOutline = data.outline
    }
    if (data.content) {
      localParams.value.prevChapterContent = data.content.substring(0, 1000) + '...'
    }
  }
}, { immediate: true })
</script>

<style scoped lang="scss">
.chapter-content-params {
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