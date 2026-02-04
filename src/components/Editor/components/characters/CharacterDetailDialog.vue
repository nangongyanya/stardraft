<template>
  <el-dialog
    v-model="visible"
    :title="character?.name || '角色详情'"
    width="600px"
    custom-class="character-detail-dialog"
    @close="handleClose"
  >
    <!-- 角色详细信息展示区域 -->
    <div v-if="character" class="character-detail-content">
      <!-- 基本信息 section -->
      <div class="detail-section">
        <h3 class="section-title">基本信息</h3>
        <div class="info-grid">
          <div class="info-item">
            <span class="info-label">姓名：</span>
            <span class="info-value">{{ character.name || '未设置' }}</span>
          </div>
          <div class="info-item">
            <span class="info-label">性别：</span>
            <el-tag 
              v-if="character.gender" 
              :type="getGenderTagType(character.gender)"
              size="small"
            >
              {{ character.gender }}
            </el-tag>
            <span v-else class="info-value">未设置</span>
          </div>
          <div v-if="character.age" class="info-item">
            <span class="info-label">年龄：</span>
            <span class="info-value">{{ character.age }}岁</span>
          </div>
        </div>
      </div>

      <!-- 外貌描述 section -->
      <div v-if="character.appearance" class="detail-section">
        <h3 class="section-title">外貌描述</h3>
        <div class="info-content">
          {{ character.appearance }}
        </div>
      </div>

      <!-- 性格特征 section -->
      <div v-if="character.personality" class="detail-section">
        <h3 class="section-title">性格特征</h3>
        <div class="info-content">
          {{ character.personality }}
        </div>
      </div>

      <!-- 背景故事 section -->
      <div v-if="character.background" class="detail-section">
        <h3 class="section-title">背景故事</h3>
        <div class="info-content">
          {{ character.background }}
        </div>
      </div>

      <!-- 当前状态 section -->
      <div v-if="character.currentSituation" class="detail-section">
        <h3 class="section-title">当前状态</h3>
        <div class="info-content">
          {{ character.currentSituation }}
        </div>
      </div>

      <!-- 角色关系 section -->
      <div v-if="character.relationships && character.relationships.length > 0" class="detail-section">
        <h3 class="section-title">角色关系</h3>
        <div class="relationships-list">
          <div 
            v-for="(relation, index) in character.relationships" 
            :key="index"
            class="relationship-item"
          >
            <div class="relation-header">
              <span class="relation-name">{{ relation.name || '未知角色' }}</span>
              <el-tag 
                v-if="relation.relation" 
                size="small" 
                type="info"
              >
                {{ relation.relation }}
              </el-tag>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- 对话框底部操作按钮 -->
    <template #footer>
      <div class="dialog-footer">
        <el-button @click="handleClose">关闭</el-button>
        <el-button 
          type="warning" 
          @click="handleCopyInfo"
        >
          复制信息
        </el-button>
        <el-button 
          type="primary" 
          @click="handleEdit"
        >
          编辑角色
        </el-button>
      </div>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
// ============================================================================
// 导入依赖模块
// ============================================================================

import { computed } from 'vue'
import type { Character } from '@/types/character'
import { copyCharacterInfo } from '@utils/character'

// ============================================================================
// 类型定义
// ============================================================================

interface Props {
  modelValue: boolean
  character: Character | null
}

interface Emits {
  (e: 'update:modelValue', value: boolean): void
  (e: 'edit', character: Character): void
}

// ============================================================================
// Props 和 Emits 定义
// ============================================================================

const props = defineProps<Props>()
const emit = defineEmits<Emits>()

// ============================================================================
// 响应式状态管理
// ============================================================================

/**
 * 控制对话框显示状态的计算属性
 * 实现 v-model 双向绑定
 */
const visible = computed({
  get: () => props.modelValue,
  set: (value) => emit('update:modelValue', value)
})

// ============================================================================
// 对话框操作方法
// ============================================================================

/**
 * 关闭对话框
 */
const handleClose = () => {
  visible.value = false
}

/**
 * 编辑角色信息
 */
const handleEdit = () => {
  if (props.character) {
    emit('edit', props.character)
    handleClose()
  }
}

/**
 * 复制角色信息到剪贴板
 */
const handleCopyInfo = async () => {
  if (!props.character) return
  
  await copyCharacterInfo(props.character)
}

// ============================================================================
// 工具方法
// ============================================================================

/**
 * 根据性别获取对应的标签类型
 * @param gender 性别字符串
 * @returns Element Plus 标签类型
 */
const getGenderTagType = (gender: string): string => {
  const map: Record<string, string> = {
    '男': 'primary',
    '女': 'danger',
    '其他': 'info'
  }
  return map[gender] || 'info'
}
</script>

<style scoped lang="scss">
// ============================================================================
// 对话框整体样式
// ============================================================================

.character-detail-dialog {
  .el-dialog__body {
    padding: 20px;
  }
}

// ============================================================================
// 内容区域样式
// ============================================================================

.character-detail-content {
  .detail-section {
    margin-bottom: 24px;
    
    &:last-child {
      margin-bottom: 0;
    }
    
    // section 标题样式
    .section-title {
      font-size: 16px;
      font-weight: 600;
      color: #303133;
      margin: 0 0 12px 0;
      padding-bottom: 8px;
      border-bottom: 1px solid #f0f0f0;
    }
    
    // 信息网格布局
    .info-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 12px;
      
      .info-item {
        display: flex;
        align-items: center;
        gap: 8px;
        
        .info-label {
          font-weight: 500;
          color: #606266;
          white-space: nowrap;
        }
        
        .info-value {
          color: #303133;
          flex: 1;
        }
      }
    }
    
    // 文本内容区域样式
    .info-content {
      color: #303133;
      line-height: 1.6;
      padding: 12px;
      background-color: #fafafa;
      border-radius: 4px;
      border-left: 3px solid #409eff;
    }
    
    // 角色关系列表样式
    .relationships-list {
      .relationship-item {
        padding: 12px;
        background-color: #fafafa;
        border-radius: 4px;
        margin-bottom: 8px;
        
        &:last-child {
          margin-bottom: 0;
        }
        
        .relation-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: 6px;
          
          .relation-name {
            font-weight: 500;
            color: #303133;
          }
        }
      }
    }
  }
}

// ============================================================================
// 底部操作按钮样式
// ============================================================================

.dialog-footer {
  display: flex;
  justify-content: flex-end;
  gap: 12px;
}

// ============================================================================
// 响应式设计
// ============================================================================

@media (max-width: 768px) {
  .character-detail-dialog {
    width: 90% !important;
    
    .el-dialog__body {
      padding: 16px;
    }
  }
  
  .character-detail-content {
    .detail-section {
      .info-grid {
        grid-template-columns: 1fr;
        gap: 8px;
      }
    }
  }
}
</style>