<template>
  <div class="progress-statistics">
    <!-- 进度概览区域 -->
    <div class="progress-overview">
      <h3 class="overview-title">项目进度概览</h3>
      
      <!-- 核心统计数据卡片 -->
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
      
      <!-- 总体进度条 -->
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
    
    <!-- 详细统计信息 -->
    <div class="detailed-stats">
      <h3 class="stats-title">详细统计</h3>
      <el-row :gutter="20">
        <!-- 章节状态分布 -->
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
        
        <!-- 写作效率分析 -->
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
                <span class="efficiency-value">{{ statistics.completionRate || 0 }}%</span>
              </div>
            </div>
          </el-card>
        </el-col>
        
        <!-- 字数趋势 -->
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
    
    <!-- 分卷详细统计 -->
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
    
    <!-- 个性化写作提示 -->
    <div class="writing-tips">
      <h3 class="tips-title">
        <el-icon><Star /></el-icon>
        写作提示
      </h3>
      <el-card class="tips-card">
        <div class="tips-content">
          <!-- 根据完成率显示不同的鼓励信息 -->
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
          
          <!-- 个性化建议 -->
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
// ============================================================================
// 导入依赖模块
// ============================================================================

import { ref, reactive, onMounted, watch } from 'vue'
import { 
  Document, 
  Clock, 
  TrendCharts, 
  Star 
} from '@element-plus/icons-vue'

// ============================================================================
// 类型定义
// ============================================================================

interface Props {
  bookId: number
}

interface VolumeStat {
  id: number
  title: string
  chapterCount: number
  wordCount: number
  completionRate: number
}

// ============================================================================
// Props 定义
// ============================================================================

const props = defineProps<Props>()

// ============================================================================
// 响应式状态管理
// ============================================================================

// 加载状态
const loading = ref(false)

// 核心统计数据
const statistics = reactive({
  totalChapters: 0,
  completedChapters: 0,
  totalWords: 0,
  completionRate: 0,
  dailyWords: 0,
  currentProgress: 0,
  remainingWords: 0
})

// 分卷统计数据
const volumeStats = ref<VolumeStat[]>([])

// ============================================================================
// 生命周期钩子
// ============================================================================

/**
 * 组件挂载时初始化数据
 */
onMounted(() => {
  if (props.bookId) {
    refresh()
  }
})

/**
 * 监听书籍ID变化，重新加载数据
 */
watch(() => props.bookId, (newBookId, oldBookId) => {
  if (newBookId && newBookId !== oldBookId) {
    refresh()
  }
})

// ============================================================================
// 数据加载方法
// ============================================================================

/**
 * 刷新所有统计数据
 */
const refresh = async () => {
  try {
    loading.value = true
    
    await Promise.all([
      loadChapters(),
      loadVolumeStats()
    ])
  } catch (error) {
    console.error('刷新进度统计失败:', error)
  } finally {
    loading.value = false
  }
}

/**
 * 加载章节数据并计算统计信息
 */
const loadChapters = async () => {
  try {
    const chapters = await window.electronAPI.getChaptersByBookId(props.bookId)
    calculateStatisticsFromChapters(chapters)
  } catch (error) {
    console.error('加载章节失败:', error)
  }
}

/**
 * 加载分卷统计数据
 */
const loadVolumeStats = async () => {
  try {
    const volumes = await window.electronAPI.getVolumesByBookId(props.bookId)
    const chapters = await window.electronAPI.getChaptersByBookId(props.bookId)
    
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

// ============================================================================
// 数据计算方法
// ============================================================================

/**
 * 根据章节数据计算各项统计指标
 */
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

// ============================================================================
// 暴露给父组件的方法
// ============================================================================

defineExpose({
  refresh
})
</script>

<style scoped lang="scss">
// ============================================================================
// 主容器样式
// ============================================================================

.progress-statistics {
  height: 100%;
  overflow-y: auto;
  padding: 4px;
}

// ============================================================================
// 进度概览区域样式
// ============================================================================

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

// ============================================================================
// 详细统计区域样式
// ============================================================================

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
        padding: 12px;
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
    }
  }
}

// ============================================================================
// 分卷统计区域样式
// ============================================================================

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

// ============================================================================
// 写作提示区域样式
// ============================================================================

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
          margin: 12px;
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

// ============================================================================
// 响应式设计
// ============================================================================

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