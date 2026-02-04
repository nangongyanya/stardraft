<template>
  <div class="history-panel">
    <!-- 历史记录头部区域 -->
    <div class="history-header">
      <div class="history-filters">
        <!-- 搜索输入框 -->
        <el-input
          v-model="searchText"
          placeholder="搜索历史记录..."
          size="small"
          clearable
          @input="handleSearch"
          class="search-input"
        >
          <template #prefix>
            <el-icon><Search /></el-icon>
          </template>
        </el-input>
        
        <!-- 类型筛选下拉框 -->
        <el-select
          v-model="filterType"
          placeholder="全部类型"
          size="small"
          clearable
          @change="handleFilter"
          class="type-filter"
        >
          <el-option
            v-for="type in typeOptions"
            :key="type.value"
            :label="type.label"
            :value="type.value"
          />
        </el-select>
      </div>
    </div>

    <!-- 历史记录内容区域 -->
    <div class="history-content">
      <!-- 空状态显示 -->
      <div v-if="filteredHistory.length === 0" class="empty-history">
        <el-empty description="暂无历史记录">
          <el-button size="small" type="primary" @click="$emit('refresh')">
            <el-icon><Refresh /></el-icon>
            刷新
          </el-button>
        </el-empty>
      </div>
      
      <!-- 历史记录列表 -->
      <div v-else class="history-list">
        <div 
          v-for="item in paginatedHistory" 
          :key="item.id" 
          class="history-item"
          @click="$emit('select-item', item)"
        >
          <!-- 历史项头部 -->
          <div class="history-item-header">
            <div class="history-title">
              <h4 class="title-text">{{ item.title }}</h4>
              <div class="history-tags">
                <el-tag size="small" :type="getTagType(item.mode)">
                  {{ item.mode === 'content' ? '内容' : '提示词' }}
                </el-tag>
                <el-tag size="small" type="info">
                  {{ getTypeLabel(item.type) }}
                </el-tag>
              </div>
            </div>
            <div class="history-actions">
              <el-button-group size="small">
                <el-button @click.stop="copyItem(item)">
                  <el-icon><CopyDocument /></el-icon>
                </el-button>
                <el-button type="danger" @click.stop="deleteItem(item.id)">
                  <el-icon><Delete /></el-icon>
                </el-button>
              </el-button-group>
            </div>
          </div>
          
          <!-- 历史项预览 -->
          <div class="history-preview">
            <div class="preview-text">
              {{ item.preview }}
            </div>
            <div class="preview-meta">
              <span class="word-count">{{ item.wordCount }}字</span>
              <span class="time">{{ formatTime(item.createdAt) }}</span>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- 历史记录底部区域 -->
    <div class="history-footer" v-if="filteredHistory.length > 0">
      <!-- 分页控件 -->
      <el-pagination
        v-model:current-page="currentPage"
        :page-size="pageSize"
        :total="filteredHistory.length"
        layout="total, sizes, prev, pager, next, jumper"
        :page-sizes="[5, 10, 20, 50]"
        @size-change="handleSizeChange"
        @current-change="handlePageChange"
        size="small"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
// ============================================================================
// 导入依赖模块
// ============================================================================

import { ref, computed } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { 
  Search, 
  Refresh, 
  CopyDocument, 
  Delete 
} from '@element-plus/icons-vue'
import type { HistoryItem } from '../../../types/assistant'

// ============================================================================
// 接口定义
// ============================================================================

interface Props {
  historyList: HistoryItem[]
}

interface Emits {
  (e: 'select-item', item: HistoryItem): void
  (e: 'clear'): void
  (e: 'refresh'): void
  (e: 'delete', id: string): void
  (e: 'copy', content: string): void
}

// ============================================================================
// Props 和 Emits 定义
// ============================================================================

const props = defineProps<Props>()
const emit = defineEmits<Emits>()

// ============================================================================
// 响应式状态管理
// ============================================================================

// 过滤条件
const searchText = ref('')
const filterType = ref('')
const dateRange = ref<[Date, Date] | null>(null)

// 分页状态
const currentPage = ref(1)
const pageSize = ref(10)

// ============================================================================
// 计算属性
// ============================================================================

/**
 * 动态生成类型筛选选项
 */
const typeOptions = computed(() => {
  const types = new Set<string>()
  props.historyList.forEach(item => {
    types.add(item.type)
  })
  
  return Array.from(types).map(type => ({
    value: type,
    label: getTypeLabel(type)
  }))
})

/**
 * 过滤后的历史记录（支持搜索、类型筛选和日期筛选）
 */
const filteredHistory = computed(() => {
  return props.historyList.filter(item => {
    // 搜索文本过滤
    if (searchText.value) {
      const searchLower = searchText.value.toLowerCase()
      const matches = 
        item.title.toLowerCase().includes(searchLower) ||
        item.content.toLowerCase().includes(searchLower)
      if (!matches) return false
    }
    
    // 类型过滤
    if (filterType.value && item.type !== filterType.value) {
      return false
    }
    
    // 日期过滤
    if (dateRange.value) {
      const [start, end] = dateRange.value
      const itemDate = new Date(item.createdAt)
      if (itemDate < start || itemDate > end) {
        return false
      }
    }
    
    return true
  }).sort((a, b) => {
    // 按时间倒序排列
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  })
})

/**
 * 分页后的历史记录
 */
const paginatedHistory = computed(() => {
  const start = (currentPage.value - 1) * pageSize.value
  const end = start + pageSize.value
  return filteredHistory.value.slice(start, end)
})

// ============================================================================
// 事件处理方法
// ============================================================================

/**
 * 处理搜索输入
 */
const handleSearch = () => {
  currentPage.value = 1
}

/**
 * 处理类型筛选
 */
const handleFilter = () => {
  currentPage.value = 1
}

/**
 * 处理日期筛选
 */
const handleDateFilter = () => {
  currentPage.value = 1
}

/**
 * 处理分页大小变化
 */
const handleSizeChange = (size: number) => {
  pageSize.value = size
  currentPage.value = 1
}

/**
 * 处理页码变化
 */
const handlePageChange = (page: number) => {
  currentPage.value = page
}

// ============================================================================
// 工具方法
// ============================================================================

/**
 * 获取模式标签类型
 */
const getTagType = (mode: string) => {
  return mode === 'content' ? 'success' : 'warning'
}

/**
 * 获取类型显示标签
 */
const getTypeLabel = (type: string): string => {
  const typeMap: Record<string, string> = {
    'novel_outline': '小说大纲',
    'chapter_outline_multi': '章节大纲',
    'chapter_content': '章节内容',
    'continue_writing': '继续写作',
    'polish': '润色修改',
    'expand': '扩写段落',
    'condense': '缩写精简',
    'character_dialogue': '角色对话',
    'scene_description': '场景描写',
    'conflict_design': '冲突设计',
    'foreshadowing': '伏笔设置',
    'plot_twist': '情节转折'
  }
  return typeMap[type] || type
}

/**
 * 格式化时间显示
 */
const formatTime = (time: string): string => {
  const date = new Date(time)
  return date.toLocaleDateString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  })
}

/**
 * 格式化参数显示
 */
const formatParams = (params: any): string => {
  if (!params) return '无'
  
  try {
    if (typeof params === 'string') {
      return params.length > 50 ? params.substring(0, 50) + '...' : params
    }
    
    if (typeof params === 'object') {
      const str = JSON.stringify(params)
      return str.length > 50 ? str.substring(0, 50) + '...' : str
    }
    
    return String(params)
  } catch {
    return '解析失败'
  }
}

// ============================================================================
// 操作方法
// ============================================================================

/**
 * 复制历史记录内容
 */
const copyItem = async (item: HistoryItem) => {
  try {
    await navigator.clipboard.writeText(item.content)
    ElMessage.success('已复制到剪贴板')
    emit('copy', item.content)
  } catch (error) {
    console.error('复制失败:', error)
    ElMessage.error('复制失败')
  }
}

/**
 * 删除历史记录
 */
const deleteItem = (id: string) => {
  ElMessageBox.confirm('确定要删除这条历史记录吗？', '确认删除', {
    confirmButtonText: '确定',
    cancelButtonText: '取消',
    type: 'warning'
  }).then(() => {
    emit('delete', id)
    ElMessage.success('删除成功')
  }).catch(() => {
    // 取消删除操作
  })
}
</script>

<style scoped lang="scss">
// ============================================================================
// 主容器样式
// ============================================================================

.history-panel {
  height: 100%;
  display: flex;
  flex-direction: column;
  padding: 16px;
}

// ============================================================================
// 头部区域样式
// ============================================================================

.history-header {
  margin-bottom: 20px;
  
  .history-filters {
    display: flex;
    gap: 12px;
    align-items: center;
    
    .search-input {
      flex: 1;
      max-width: 300px;
    }
    
    .type-filter {
      width: 150px;
    }
    
    .date-filter {
      width: 280px;
    }
    
    @media (max-width: 768px) {
      flex-direction: column;
      align-items: stretch;
      
      .search-input,
      .type-filter,
      .date-filter {
        width: 100%;
        max-width: none;
      }
    }
  }
}

// ============================================================================
// 内容区域样式
// ============================================================================

.history-content {
  flex: 1;
  overflow: hidden;
  
  .empty-history {
    height: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  
  .history-list {
    height: 100%;
    overflow-y: auto;
    padding-right: 8px;
    
    .history-item {
      background-color: white;
      border-radius: 8px;
      padding: 16px;
      margin-bottom: 12px;
      border: 1px solid #e4e7ed;
      cursor: pointer;
      transition: all 0.3s;
      
      &:hover {
        transform: translateY(-2px);
        box-shadow: 0 4px 12px rgba(0, 0, 0, 0.1);
        border-color: #409eff;
      }
      
      .history-item-header {
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        margin-bottom: 12px;
        
        .history-title {
          flex: 1;
          
          .title-text {
            margin: 0 0 8px 0;
            font-size: 14px;
            font-weight: 600;
            color: #303133;
          }
          
          .history-tags {
            display: flex;
            gap: 6px;
          }
        }
        
        .history-actions {
          margin-left: 12px;
        }
      }
      
      .history-preview {
        .preview-text {
          font-size: 13px;
          color: #606266;
          line-height: 1.6;
          margin-bottom: 8px;
          display: -webkit-box;
          -webkit-line-clamp: 3;
          -webkit-box-orient: vertical;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        
        .preview-meta {
          display: flex;
          justify-content: space-between;
          font-size: 12px;
          color: #909399;
          
          .word-count {
            color: #409eff;
            font-weight: 500;
          }
        }
      }
    }
  }
}

// ============================================================================
// 底部区域样式
// ============================================================================

.history-footer {
  margin-top: 20px;
  padding-top: 20px;
  border-top: 1px solid #e4e7ed;
  display: flex;
  justify-content: space-between;
  align-items: center;
  
  @media (max-width: 768px) {
    flex-direction: column;
    gap: 12px;
  }
}
</style>