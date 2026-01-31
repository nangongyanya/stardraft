<template>
  <div class="novel-outline-params">
    <h4 class="section-title">
      <el-icon><Notebook /></el-icon>
      <span>小说大纲参数</span>
    </h4>
    
    <div class="params-grid">
      <!-- 基本信息 -->
      <div class="param-group">
        <h5 class="group-title">基本信息</h5>
        <div class="group-content">
          <div class="param-item">
            <label class="param-label">作品名称</label>
            <el-input
              v-model="localParams.novelName"
              placeholder="请输入小说名称"
              size="small"
            />
          </div>
          
          <div class="param-item">
            <label class="param-label">作品类型</label>
            <el-select
              v-model="localParams.genre"
              placeholder="选择作品类型"
              size="small"
              style="width: 100%"
            >
              <el-option label="玄幻" value="玄幻" />
              <el-option label="奇幻" value="奇幻" />
              <el-option label="武侠" value="武侠" />
              <el-option label="仙侠" value="仙侠" />
              <el-option label="都市" value="都市" />
              <el-option label="历史" value="历史" />
              <el-option label="科幻" value="科幻" />
              <el-option label="悬疑" value="悬疑" />
              <el-option label="言情" value="言情" />
              <el-option label="耽美" value="耽美" />
              <el-option label="玄幻言情" value="玄幻言情" />
              <el-option label="古代言情" value="古代言情" />
              <el-option label="现代言情" value="现代言情" />
              <el-option label="穿越重生" value="穿越重生" />
              <el-option label="系统流" value="系统流" />
              <el-option label="无限流" value="无限流" />
              <el-option label="种田文" value="种田文" />
              <el-option label="美食文" value="美食文" />
              <el-option label="娱乐圈" value="娱乐圈" />
              <el-option label="校园" value="校园" />
            </el-select>
          </div>
          
          <div class="param-item">
            <label class="param-label">目标字数（万）</label>
            <el-input-number
              v-model="localParams.targetWordCount"
              :min="10"
              :max="1000"
              :step="10"
              placeholder="单位：万字"
              size="small"
              style="width: 100%"
            />
          </div>
          
          <div class="param-item full-width">
            <label class="param-label">核心主题</label>
            <el-input
              v-model="localParams.theme"
              type="textarea"
              :rows="3"
              placeholder="例如：成长、复仇、爱情、友情、正义、自由、救赎等"
              resize="none"
            />
          </div>
        </div>
      </div>
      
      <!-- 故事设定 -->
      <div class="param-group">
        <h5 class="group-title">故事设定</h5>
        <div class="group-content">
          <div class="param-item">
            <label class="param-label">目标读者</label>
            <el-select
              v-model="localParams.targetAudience"
              placeholder="选择目标读者"
              size="small"
              style="width: 100%"
            >
              <el-option label="青少年" value="青少年" />
              <el-option label="成年人" value="成年人" />
              <el-option label="女性读者" value="女性读者" />
              <el-option label="男性读者" value="男性读者" />
              <el-option label="全年龄" value="全年龄" />
              <el-option label="网络文学爱好者" value="网络文学爱好者" />
              <el-option label="文学爱好者" value="文学爱好者" />
            </el-select>
          </div>
          
          <div class="param-item">
            <label class="param-label">世界观类型</label>
            <el-select
              v-model="localParams.worldviewType"
              placeholder="选择世界观类型"
              size="small"
              style="width: 100%"
            >
              <el-option label="东方玄幻" value="东方玄幻" />
              <el-option label="西方奇幻" value="西方奇幻" />
              <el-option label="现代都市" value="现代都市" />
              <el-option label="古代历史" value="古代历史" />
              <el-option label="未来科幻" value="未来科幻" />
              <el-option label="末日废土" value="末日废土" />
              <el-option label="仙侠修真" value="仙侠修真" />
              <el-option label="武侠江湖" value="武侠江湖" />
              <el-option label="星际宇宙" value="星际宇宙" />
              <el-option label="游戏异界" value="游戏异界" />
            </el-select>
          </div>
          
          <div class="param-item">
            <label class="param-label">时间背景</label>
            <el-input
              v-model="localParams.timeBackground"
              placeholder="例如：现代、古代、未来、架空"
              size="small"
            />
          </div>
          
          <div class="param-item">
            <label class="param-label">主要地点</label>
            <el-input
              v-model="localParams.mainLocation"
              placeholder="例如：都市、学院、宗门、宇宙"
              size="small"
            />
          </div>
        </div>
      </div>
      
      <!-- 故事梗概 -->
      <div class="param-group">
        <h5 class="group-title">故事梗概</h5>
        <div class="group-content">
          <div class="param-item full-width">
            <label class="param-label">一句话梗概</label>
            <el-input
              v-model="localParams.oneLineSummary"
              placeholder="用一句话概括整个故事"
              size="small"
            />
          </div>
          
          <div class="param-item full-width">
            <label class="param-label">详细梗概</label>
            <el-input
              v-model="localParams.summary"
              type="textarea"
              :rows="4"
              placeholder="详细描述故事的核心情节、主要冲突和发展方向"
              resize="none"
            />
          </div>
          
          <div class="param-item full-width">
            <label class="param-label">关键事件</label>
            <el-input
              v-model="localParams.keyEvents"
              type="textarea"
              :rows="3"
              placeholder="列出故事中的关键事件或转折点（每行一个）"
              resize="none"
            />
          </div>
        </div>
      </div>
      
      <!-- 角色信息 -->
      <div class="param-group">
        <h5 class="group-title">角色信息</h5>
        <div class="group-content">
          <div class="param-item full-width">
            <label class="param-label">主角设定</label>
            <el-input
              v-model="localParams.protagonist"
              type="textarea"
              :rows="3"
              placeholder="描述主角的基本信息、性格特点、成长轨迹等"
              resize="none"
            />
          </div>
          
          <div class="param-item full-width">
            <label class="param-label">重要配角</label>
            <el-input
              v-model="localParams.supportingCharacters"
              type="textarea"
              :rows="3"
              placeholder="描述重要配角的角色定位和特点"
              resize="none"
            />
          </div>
          
          <div class="param-item full-width">
            <label class="param-label">反派角色</label>
            <el-input
              v-model="localParams.antagonist"
              type="textarea"
              :rows="3"
              placeholder="描述反派角色的动机、能力和特点"
              resize="none"
            />
          </div>
          
          <div class="param-item full-width">
            <label class="param-label">主要关系</label>
            <el-input
              v-model="localParams.characterRelations"
              type="textarea"
              :rows="3"
              placeholder="描述主要角色之间的关系和互动"
              resize="none"
            />
          </div>
        </div>
      </div>
      
      <!-- 结构设置 -->
      <div class="param-group">
        <h5 class="group-title">结构设置</h5>
        <div class="group-content">
          <div class="param-item">
            <label class="param-label">预计章节数</label>
            <el-input-number
              v-model="localParams.totalChapters"
              :min="10"
              :max="1000"
              :step="10"
              placeholder="预计总章节数"
              size="small"
              style="width: 100%"
            />
          </div>
          
          <div class="param-item">
            <label class="param-label">分卷数量</label>
            <el-input-number
              v-model="localParams.volumeCount"
              :min="1"
              :max="20"
              placeholder="分卷数量"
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
            <label class="param-label">包含人物关系图</label>
            <el-switch
              v-model="localParams.includeCharacterChart"
              active-text="是"
              inactive-text="否"
            />
          </div>
          
          <div class="param-item">
            <label class="param-label">包含世界观设定</label>
            <el-switch
              v-model="localParams.includeWorldSetting"
              active-text="是"
              inactive-text="否"
            />
          </div>
          
          <div class="param-item">
            <label class="param-label">包含章节标题</label>
            <el-switch
              v-model="localParams.includeChapterTitles"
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
import { ref, watch } from 'vue'
import { Notebook } from '@element-plus/icons-vue'
import type { OutlineParams } from '../../types'

interface Props {
  bookId?: number
  currentNodeData?: any
  modelValue: OutlineParams
}

const props = defineProps<Props>()
const emit = defineEmits(['update:modelValue'])

// 本地参数
const localParams = ref<OutlineParams>({
  genre: '玄幻',
  theme: '',
  mainCharacters: [],
  storySummary: '',
  totalChapters: 100,
  keyEvents: [],
  // 新增字段
  novelName: '',
  targetWordCount: 100,
  targetAudience: '网络文学爱好者',
  worldviewType: '',
  timeBackground: '',
  mainLocation: '',
  oneLineSummary: '',
  summary: '',
  protagonist: '',
  supportingCharacters: '',
  antagonist: '',
  characterRelations: '',
  volumeCount: 1,
  writingStyle: 'simple',
  perspective: 'third_person',
  specialRequirements: '',
  includeCharacterChart: true,
  includeWorldSetting: true,
  includeChapterTitles: true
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

// 如果当前节点数据有书籍信息，自动填充
watch(() => props.currentNodeData, (data) => {
  if (data && props.bookId) {
    // 可以在这里加载书籍信息来填充参数
    if (data.name) {
      localParams.value.novelName = data.name
    }
    if (data.genre) {
      localParams.value.genre = data.genre
    }
    if (data.target_word_count) {
      localParams.value.targetWordCount = data.target_word_count
    }
  }
}, { immediate: true })
</script>

<style scoped lang="scss">
.novel-outline-params {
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
      
      :deep(.el-switch) {
        height: auto;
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