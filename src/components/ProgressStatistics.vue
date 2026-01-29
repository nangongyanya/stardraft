<template>
  <div class="progress-statistics">
    <!-- 进度概览 -->
    <div class="progress-overview">
      <h3 class="overview-title">项目进度概览</h3>
      <div class="overview-stats">
        <el-row :gutter="20">
          <el-col :span="6">
            <el-card class="stat-card">
              <div class="stat-content">
                <div class="stat-number">{{ statistics.totalChapters }}</div>
                <div class="stat-label">总章节数</div>
              </div>
            </el-card>
          </el-col>
          <el-col :span="6">
            <el-card class="stat-card">
              <div class="stat-content">
                <div class="stat-number">{{ statistics.completedChapters }}</div>
                <div class="stat-label">已完成章节</div>
              </div>
            </el-card>
          </el-col>
          <el-col :span="6">
            <el-card class="stat-card">
              <div class="stat-content">
                <div class="stat-number">{{ statistics.totalWords }}</div>
                <div class="stat-label">总字数</div>
              </div>
            </el-card>
          </el-col>
          <el-col :span="6">
            <el-card class="stat-card">
              <div class="stat-content">
                <div class="stat-number">{{ statistics.completionRate }}%</div>
                <div class="stat-label">完成率</div>
              </div>
            </el-card>
          </el-col>
        </el-row>
      </div>
      
      <!-- 进度条 -->
      <div class="progress-bar-container">
        <el-progress 
          :percentage="statistics.completionRate" 
          :status="statistics.completionRate === 100 ? 'success' : ''"
          :stroke-width="16"
          :show-text="false"
        />
        <div class="progress-text">
          <span>完成度: {{ statistics.completionRate }}%</span>
          <span>{{ statistics.completedChapters }}/{{ statistics.totalChapters }} 章节</span>
        </div>
      </div>
    </div>
    
    <!-- 详细统计 -->
    <div class="detailed-stats">
      <h3 class="stats-title">详细统计</h3>
      <el-row :gutter="20">
        <el-col :span="8">
          <el-card class="detail-card">
            <template #header>
              <div class="detail-card-header">
                <el-icon><Document /></el-icon>
                <span>章节状态分布</span>
              </div>
            </template>
            <div class="detail-content">
              <div class="status-item">
                <span class="status-label">已写作</span>
                <span class="status-value">{{ statistics.completedChapters }} 章</span>
              </div>
              <div class="status-item">
                <span class="status-label">待写作</span>
                <span class="status-value">{{ statistics.totalChapters - statistics.completedChapters }} 章</span>
              </div>
            </div>
          </el-card>
        </el-col>
        <el-col :span="8">
          <el-card class="detail-card">
            <template #header>
              <div class="detail-card-header">
                <el-icon><Clock /></el-icon>
                <span>写作效率</span>
              </div>
            </template>
            <div class="detail-content">
              <div class="efficiency-item">
                <span class="efficiency-label">日均字数</span>
                <span class="efficiency-value">{{ statistics.dailyWords || 0 }}</span>
              </div>
              <div class="efficiency-item">
                <span class="efficiency-label">章节进度</span>
                <el-progress 
                  :percentage="statistics.completionRate" 
                  :stroke-width="8"
                  :width="120"
                />
              </div>
            </div>
          </el-card>
        </el-col>
        <el-col :span="8">
          <el-card class="detail-card">
            <template #header>
              <div class="detail-card-header">
                <el-icon><TrendCharts /></el-icon>
                <span>字数趋势</span>
              </div>
            </template>
            <div class="detail-content">
              <div class="trend-item">
                <span class="trend-label">当前进度</span>
                <span class="trend-value">{{ statistics.currentProgress || 0 }}%</span>
              </div>
              <div class="trend-item">
                <span class="trend-label">剩余字数</span>
                <span class="trend-value">{{ statistics.remainingWords || 0 }}</span>
              </div>
            </div>
          </el-card>
        </el-col>
      </el-row>
    </div>
    
    <!-- 分卷统计 -->
    <div v-if="volumeStats.length > 0" class="volume-stats">
      <h3 class="stats-title">分卷统计</h3>
      <el-table 
        :data="volumeStats" 
        :border="true"
        :stripe="true"
        class="volume-stats-table"
      >
        <el-table-column prop="title" label="分卷名称" />
        <el-table-column prop="chapterCount" label="章节数" width="100" />
        <el-table-column prop="wordCount" label="字数" width="100" />
        <el-table-column prop="completionRate" label="完成率" width="120">
          <template #default="scope">
            <el-progress 
              :percentage="scope.row.completionRate" 
              :stroke-width="6"
              :show-text="false"
            />
            <span style="margin-left: 8px;">{{ scope.row.completionRate }}%</span>
          </template>
        </el-table-column>
      </el-table>
    </div>
    
    <!-- 写作提示 -->
    <div class="writing-tips">
      <h3 class="tips-title">
        <el-icon><Lightbulb /></el-icon>
        写作提示
      </h3>
      <el-card class="tips-card">
        <div class="tips-content">
          <p v-if="statistics.completionRate === 0" class="tip-message">
            🚀 开始您的创作之旅吧！尝试写下第一个章节，让故事开始。
          </p>
          <p v-else-if="statistics.completionRate < 30" class="tip-message">
            📖 您已经开始了创作，这是最棒的开端！每天坚持写一点，逐步推进故事发展。
          </p>
          <p v-else-if="statistics.completionRate < 60" class="tip-message">
            💪 您已经完成了相当一部分内容，继续保持这个节奏，故事正在成形。
          </p>
          <p v-else-if="statistics.completionRate < 90" class="tip-message">
            🔥 创作已进入后期阶段，坚持到底，精彩的大结局正在等待您。
          </p>
          <p v-else-if="statistics.completionRate < 100" class="tip-message">
            🎯 即将完成！最后的冲刺阶段，注意保持故事的连贯性和完整性。
          </p>
          <p v-else class="tip-message">
            🎉 恭喜您完成了整个作品！这是一个了不起的成就！
          </p>
          
          <div class="tip-suggestions">
            <p>建议：</p>
            <ul>
              <li v-if="statistics.completionRate < 50">尝试设定每日写作目标，保持创作节奏</li>
              <li v-if="statistics.totalChapters - statistics.completedChapters > 5">可以先完成简单的章节，逐步推进难度</li>
              <li>定期回顾已完成的内容，保持故事一致性</li>
              <li v-if="statistics.completionRate > 80">开始规划故事的结尾，确保结局令人满意</li>
            </ul>
          </div>
        </div>
      </el-card>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, onMounted, watch } from 'vue'
import { 
  Document, 
  Clock, 
  TrendCharts, 
  Lightbulb 
} from '@element-plus/icons-vue'

interface Props {
  bookId: number
  chapters: any[]
}

interface VolumeStat {
  id: number
  title: string
  chapterCount: number
  wordCount: number
  completionRate: number
}

const props = defineProps<Props>()

// ==================== 响应式状态 ====================
const loading = ref(false)
const statistics = reactive({
  totalChapters: 0,
  completedChapters: 0,
  totalWords: 0,
  completionRate: 0,
  dailyWords: 0,
  currentProgress: 0,
  remainingWords: 0
})

const volumeStats = ref<VolumeStat[]>([])

// ==================== 生命周期 ====================
onMounted(() => {
  if (props.bookId) {
    refresh()
  }
})

watch(() => props.bookId, () => {
  if (props.bookId) {
    refresh()
  }
})

watch(() => props.chapters, () => {
  calculateStatistics()
}, { deep: true })

// ==================== 方法 ====================
const refresh = async () => {
  try {
    loading.value = true
    
    // 如果提供了章节数据，直接使用
    if (props.chapters && props.chapters.length > 0) {
      calculateStatistics()
      await loadVolumeStats()
    } else {
      // 否则从数据库加载
      await Promise.all([
        loadChapters(),
        loadVolumeStats()
      ])
    }
  } catch (error) {
    console.error('刷新进度统计失败:', error)
  } finally {
    loading.value = false
  }
}

const loadChapters = async () => {
  try {
    const chapters = await window.electronAPI.getChaptersByBookId(props.bookId)
    calculateStatisticsFromChapters(chapters)
  } catch (error) {
    console.error('加载章节失败:', error)
  }
}

const loadVolumeStats = async () => {
  try {
    const volumes = await window.electronAPI.getVolumesByBookId(props.bookId)
    const chapters = props.chapters || await window.electronAPI.getChaptersByBookId(props.bookId)
    
    volumeStats.value = volumes.map((volume: any) => {
      const volumeChapters = chapters.filter((ch: any) => ch.volume_id === volume.id)
      const completedChapters = volumeChapters.filter((ch: any) => 
        ch.content && ch.content.trim().length > 0
      ).length
      const wordCount = volumeChapters.reduce((sum: number, ch: any) => 
        sum + (ch.word_count || 0), 0
      )
      
      return {
        id: volume.id,
        title: volume.title,
        chapterCount: volumeChapters.length,
        wordCount,
        completionRate: volumeChapters.length > 0 
          ? Math.round((completedChapters / volumeChapters.length) * 100) 
          : 0
      }
    })
  } catch (error) {
    console.error('加载分卷统计失败:', error)
    volumeStats.value = []
  }
}

const calculateStatistics = () => {
  if (props.chapters && props.chapters.length > 0) {
    calculateStatisticsFromChapters(props.chapters)
  }
}

const calculateStatisticsFromChapters = (chapters: any[]) => {
  const totalChapters = chapters.length
  const completedChapters = chapters.filter(ch => 
    ch.content && ch.content.trim().length > 0
  ).length
  const totalWords = chapters.reduce((sum, ch) => 
    sum + (ch.word_count || 0), 0
  )
  const completionRate = totalChapters > 0 
    ? Math.round((completedChapters / totalChapters) * 100) 
    : 0
  
  // 简单估算其他统计数据
  const dailyWords = totalWords > 0 ? Math.round(totalWords / 30) : 0 // 假设30天
  const remainingWords = totalWords > 0 ? totalWords * (100 - completionRate) / 100 : 0
  
  Object.assign(statistics, {
    totalChapters,
    completedChapters,
    totalWords,
    completionRate,
    dailyWords,
    currentProgress: completionRate,
    remainingWords: Math.round(remainingWords)
  })
}

// 暴露方法
defineExpose({
  refresh
})
</script>

<style scoped lang="scss">
.progress-statistics {
  height: 100%;
  overflow-y: auto;
  padding: 4px;
}

.progress-overview {
  margin-bottom: 32px;
  
  .overview-title {
    font-size: 18px;
    font-weight: 600;
    color: #303133;
    margin: 0 0 20px 0;
  }
  
  .overview-stats {
    margin-bottom: 24px;
    
    .stat-card {
      text-align: center;
      transition: transform 0.3s;
      
      &:hover {
        transform: translateY(-2px);
      }
      
      .stat-content {
        padding: 20px 0;
        
        .stat-number {
          font-size: 32px;
          font-weight: 700;
          color: #409eff;
          margin-bottom: 8px;
        }
        
        .stat-label {
          font-size: 14px;
          color: #909399;
        }
      }
    }
  }
  
  .progress-bar-container {
    background-color: #f5f7fa;
    border-radius: 8px;
    padding: 24px;
    
    .progress-text {
      display: flex;
      justify-content: space-between;
      margin-top: 12px;
      font-size: 14px;
      color: #606266;
    }
  }
}

.detailed-stats {
  margin-bottom: 32px;
  
  .stats-title {
    font-size: 18px;
    font-weight: 600;
    color: #303133;
    margin: 0 0 20px 0;
  }
  
  .detail-card {
    height: 100%;
    
    .detail-card-header {
      display: flex;
      align-items: center;
      gap: 8px;
      
      .el-icon {
        color: #409eff;
      }
    }
    
    .detail-content {
      .status-item,
      .efficiency-item,
      .trend-item {
        display: flex;
        justify-content: space-between;
        align-items: center;
        padding: 12px 0;
        border-bottom: 1px solid #f0f0f0;
        
        &:last-child {
          border-bottom: none;
        }
        
        .status-label,
        .efficiency-label,
        .trend-label {
          font-size: 14px;
          color: #606266;
        }
        
        .status-value,
        .efficiency-value,
        .trend-value {
          font-size: 16px;
          font-weight: 600;
          color: #303133;
        }
      }
      
      .efficiency-item {
        flex-direction: column;
        align-items: flex-start;
        gap: 8px;
      }
    }
  }
}

.volume-stats {
  margin-bottom: 32px;
  
  .stats-title {
    font-size: 18px;
    font-weight: 600;
    color: #303133;
    margin: 0 0 20px 0;
  }
  
  .volume-stats-table {
    margin-top: 16px;
  }
}

.writing-tips {
  .tips-title {
    font-size: 18px;
    font-weight: 600;
    color: #303133;
    margin: 0 0 20px 0;
    display: flex;
    align-items: center;
    gap: 8px;
    
    .el-icon {
      color: #e6a23c;
    }
  }
  
  .tips-card {
    .tips-content {
      .tip-message {
        font-size: 16px;
        line-height: 1.6;
        color: #303133;
        margin: 0 0 20px 0;
        padding: 12px;
        background-color: #f8f9fa;
        border-radius: 4px;
      }
      
      .tip-suggestions {
        p {
          font-weight: 600;
          color: #606266;
          margin-bottom: 12px;
        }
        
        ul {
          margin: 0;
          padding-left: 20px;
          
          li {
            margin-bottom: 8px;
            color: #606266;
            line-height: 1.5;
          }
        }
      }
    }
  }
}

// 响应式调整
@media (max-width: 768px) {
  .progress-overview {
    .overview-stats {
      .el-col {
        margin-bottom: 16px;
      }
    }
  }
  
  .detailed-stats {
    .el-col {
      margin-bottom: 16px;
    }
  }
}
</style>