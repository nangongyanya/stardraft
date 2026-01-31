<template>
  <div class="history-panel">
    <div class="history-header">
      <div class="history-filters">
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
        
        <el-date-picker
          v-model="dateRange"
          type="daterange"
          range-separator="至"
          start-placeholder="开始日期"
          end-placeholder="结束日期"
          size="small"
          @change="handleDateFilter"
          class="date-filter"
        />
      </div>
    </div>

    <div class="history-content">
      <div v-if="filteredHistory.length === 0" class="empty-history">
        <el-empty description="暂无历史记录">
          <el-button size="small" type="primary" @click="$emit('refresh')">
            <el-icon><Refresh /></el-icon>
            刷新
          </el-button>
        </el-empty>
      </div>
      
      <div v-else class="history-list">
        <div 
          v-for="item in paginatedHistory" 
          :key="item.id" 
          class="history-item"
          @click="$emit('select-item', item)"
        >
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
          
          <div class="history-preview">
            <div class="preview-text">
              {{ item.preview }}
            </div>
            <div class="preview-meta">
              <span class="word-count">{{ item.wordCount }}字</span>
              <span class="time">{{ formatTime(item.createdAt) }}</span>
            </div>
          </div>
          
          <div class="history-details">
            <div class="detail-item" v-if="item.params">
              <span class="detail-label">参数：</span>
              <span class="detail-value">
                {{ formatParams(item.params) }}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>

    <div class="history-footer" v-if="filteredHistory.length > 0">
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
      
      <div class="footer-actions">
        <el-button 
          size="small" 
          @click="$emit('clear')"
          type="danger"
          plain
        >
          <el-icon><Delete /></el-icon>
          清空历史
        </el-button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { 
  Search, 
  Refresh, 
  CopyDocument, 
  Delete 
} from '@element-plus/icons-vue'
import type { HistoryItem } from '../types'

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

const props = defineProps<Props>()
const emit = defineEmits<Emits>()

// 过滤条件
const searchText = ref('')
const filterType = ref('')
const dateRange = ref<[Date, Date] | null>(null)

// 分页
const currentPage = ref(1)
const pageSize = ref(10)

// 类型选项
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

// 过滤后的历史记录
const filteredHistory = computed(() => {
  return props.historyList.filter(item => {
    // 搜索文本过滤
    if (searchText.value) {
      const searchLower = searchText.value.toLowerCase()
      const matches = 
        item.title.toLowerCase().includes(searchLower) ||
        item.content.toLowerCase().includes(searchLower) ||
        (item.params && JSON.stringify(item.params).toLowerCase().includes(searchLower))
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

// 分页后的历史记录
const paginatedHistory = computed(() => {
  const start = (currentPage.value - 1) * pageSize.value
  const end = start + pageSize.value
  return filteredHistory.value.slice(start, end)
})

// 方法
const handleSearch = () => {
  currentPage.value = 1
}

const handleFilter = () => {
  currentPage.value = 1
}

const handleDateFilter = () => {
  currentPage.value = 1
}

const handleSizeChange = (size: number) => {
  pageSize.value = size
  currentPage.value = 1
}

const handlePageChange = (page: number) => {
  currentPage.value = page
}

const getTagType = (mode: string) => {
  return mode === 'content' ? 'success' : 'warning'
}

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

const formatTime = (time: string): string => {
  const date = new Date(time)
  return date.toLocaleDateString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  })
}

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

const deleteItem = (id: string) => {
  ElMessageBox.confirm('确定要删除这条历史记录吗？', '确认删除', {
    confirmButtonText: '确定',
    cancelButtonText: '取消',
    type: 'warning'
  }).then(() => {
    emit('delete', id)
    ElMessage.success('删除成功')
  }).catch(() => {
    // 取消删除
  })
}
</script>

<style scoped lang="scss">
.history-panel {
  height: 100%;
  display: flex;
  flex-direction: column;
  padding: 16px;
}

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
      
      .history-details {
        margin-top: 12px;
        padding-top: 12px;
        border-top: 1px solid #f0f0f0;
        
        .detail-item {
          display: flex;
          align-items: flex-start;
          font-size: 12px;
          color: #606266;
          
          .detail-label {
            flex-shrink: 0;
            color: #909399;
            min-width: 40px;
          }
          
          .detail-value {
            flex: 1;
            word-break: break-all;
          }
        }
      }
    }
  }
}

.history-footer {
  margin-top: 20px;
  padding-top: 20px;
  border-top: 1px solid #e4e7ed;
  display: flex;
  justify-content: space-between;
  align-items: center;
  
  .footer-actions {
    margin-left: 20px;
  }
  
  @media (max-width: 768px) {
    flex-direction: column;
    gap: 12px;
    
    .footer-actions {
      margin-left: 0;
      width: 100%;
      
      .el-button {
        width: 100%;
      }
    }
  }
}
</style>