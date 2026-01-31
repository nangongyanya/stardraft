<template>
  <div class="default-params">
    <h4 class="section-title">
      <el-icon><SetUp /></el-icon>
      <span>生成参数设置</span>
    </h4>
    
    <div class="params-grid">
      <!-- 通用参数 -->
      <div class="param-group">
        <h5 class="group-title">通用参数</h5>
        <div class="group-content">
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
          
          <div class="param-item">
            <label class="param-label">目标字数</label>
            <el-input-number
              v-model="localParams.wordCount"
              :min="100"
              :max="5000"
              :step="100"
              placeholder="目标字数"
              size="small"
              style="width: 100%"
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
        </div>
      </div>
      
      <!-- 内容要求 -->
      <div class="param-group">
        <h5 class="group-title">内容要求</h5>
        <div class="group-content">
          <div class="param-item full-width">
            <label class="param-label">内容主题</label>
            <el-input
              v-model="localParams.contentTheme"
              type="textarea"
              :rows="3"
              placeholder="指定生成内容的主题或中心思想"
              resize="none"
            />
          </div>
          
          <div class="param-item full-width">
            <label class="param-label">关键要素</label>
            <el-input
              v-model="localParams.keyElements"
              type="textarea"
              :rows="3"
              placeholder="需要包含的关键元素、情节或场景"
              resize="none"
            />
          </div>
          
          <div class="param-item full-width">
            <label class="param-label">避免内容</label>
            <el-input
              v-model="localParams.avoidContent"
              type="textarea"
              :rows="2"
              placeholder="需要避免的内容或元素"
              resize="none"
            />
          </div>
        </div>
      </div>
      
      <!-- 角色设置 -->
      <div class="param-group" v-if="showCharacterSettings">
        <h5 class="group-title">角色设置</h5>
        <div class="group-content">
          <div class="param-item full-width">
            <label class="param-label">主要角色</label>
            <el-input
              v-model="localParams.mainCharacters"
              type="textarea"
              :rows="3"
              placeholder="涉及的主要角色及其特点"
              resize="none"
            />
          </div>
          
          <div class="param-item full-width">
            <label class="param-label">角色关系</label>
            <el-input
              v-model="localParams.characterRelations"
              type="textarea"
              :rows="3"
              placeholder="角色之间的关系和互动"
              resize="none"
            />
          </div>
          
          <div class="param-item">
            <label class="param-label">角色视角</label>
            <el-select
              v-model="localParams.characterPerspective"
              placeholder="选择角色视角"
              size="small"
              style="width: 100%"
            >
              <el-option label="主角视角" value="protagonist" />
              <el-option label="配角视角" value="supporting" />
              <el-option label="反派视角" value="antagonist" />
              <el-option label="多角色视角" value="multiple" />
            </el-select>
          </div>
        </div>
      </div>
      
      <!-- 场景设置 -->
      <div class="param-group" v-if="showSceneSettings">
        <h5 class="group-title">场景设置</h5>
        <div class="group-content">
          <div class="param-item">
            <label class="param-label">场景时间</label>
            <el-input
              v-model="localParams.sceneTime"
              placeholder="例如：清晨、深夜、午后"
              size="small"
            />
          </div>
          
          <div class="param-item">
            <label class="param-label">场景地点</label>
            <el-input
              v-model="localParams.sceneLocation"
              placeholder="例如：森林、城市、宫殿"
              size="small"
            />
          </div>
          
          <div class="param-item">
            <label class="param-label">天气环境</label>
            <el-input
              v-model="localParams.weather"
              placeholder="例如：晴天、雨天、雪天"
              size="small"
            />
          </div>
          
          <div class="param-item full-width">
            <label class="param-label">场景氛围</label>
            <el-input
              v-model="localParams.sceneAtmosphere"
              type="textarea"
              :rows="2"
              placeholder="场景的整体氛围和感觉"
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
            <label class="param-label">创意程度</label>
            <el-slider
              v-model="localParams.creativityLevel"
              :min="0"
              :max="10"
              :step="1"
              show-stops
              show-input
            />
          </div>
          
          <div class="param-item">
            <label class="param-label">逻辑严谨性</label>
            <el-slider
              v-model="localParams.logicRigor"
              :min="0"
              :max="10"
              :step="1"
              show-stops
              show-input
            />
          </div>
          
          <div class="param-item">
            <label class="param-label">细节丰富度</label>
            <el-slider
              v-model="localParams.detailRichness"
              :min="0"
              :max="10"
              :step="1"
              show-stops
              show-input
            />
          </div>
          
          <div class="param-item full-width">
            <label class="param-label">特殊指令</label>
            <el-input
              v-model="localParams.specialInstructions"
              type="textarea"
              :rows="3"
              placeholder="额外的特殊要求或指令"
              resize="none"
            />
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { SetUp } from '@element-plus/icons-vue'

interface Props {
  bookId?: number
  currentNodeData?: any
  modelValue: any
  selectedType?: string
}

const props = defineProps<Props>()
const emit = defineEmits(['update:modelValue'])

// 本地参数
const localParams = ref({
  writingStyle: 'simple',
  perspective: 'third_person',
  wordCount: 1000,
  emotionalTone: '',
  contentTheme: '',
  keyElements: '',
  avoidContent: '',
  mainCharacters: '',
  characterRelations: '',
  characterPerspective: 'protagonist',
  sceneTime: '',
  sceneLocation: '',
  weather: '',
  sceneAtmosphere: '',
  creativityLevel: 7,
  logicRigor: 8,
  detailRichness: 6,
  specialInstructions: ''
})

// 计算属性：根据生成类型显示不同的参数
const showCharacterSettings = computed(() => {
  const characterTypes = [
    'character_dialogue',
    'character_description',
    'character_background',
    'continue_writing',
    'expand'
  ]
  return characterTypes.includes(props.selectedType || '')
})

const showSceneSettings = computed(() => {
  const sceneTypes = [
    'scene_description',
    'environment_design',
    'atmosphere_building',
    'continue_writing',
    'expand'
  ]
  return sceneTypes.includes(props.selectedType || '')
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

// 监听生成类型变化，重置某些参数
watch(() => props.selectedType, (newType) => {
  if (newType) {
    // 根据类型设置默认参数
    switch (newType) {
      case 'character_dialogue':
        localParams.value.wordCount = 500
        localParams.value.writingStyle = 'simple'
        break
        
      case 'scene_description':
        localParams.value.wordCount = 800
        localParams.value.writingStyle = 'literary'
        localParams.value.detailRichness = 8
        break
        
      case 'continue_writing':
        localParams.value.wordCount = 1000
        break
        
      case 'expand':
        localParams.value.wordCount = 800
        break
        
      case 'polish':
        localParams.value.wordCount = 0 // 保持原文字数
        break
    }
  }
})
</script>

<style scoped lang="scss">
.default-params {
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
      :deep(.el-slider) {
        width: 100%;
      }
      
      :deep(.el-textarea) textarea {
        font-size: 13px;
        line-height: 1.5;
      }
      
      :deep(.el-slider) {
        .el-slider__runway {
          margin: 10px 0;
        }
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