<template>
  <el-dialog
    v-model="visible"
    :title="character?.name || '角色详情'"
    width="600px"
    custom-class="character-detail-dialog"
    @close="handleClose"
  >
    <div v-if="character" class="character-detail-content">
      <!-- 基本信息 -->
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

      <!-- 外貌描述 -->
      <div v-if="character.appearance" class="detail-section">
        <h3 class="section-title">外貌描述</h3>
        <div class="info-content">
          {{ character.appearance }}
        </div>
      </div>

      <!-- 性格特征 -->
      <div v-if="character.personality" class="detail-section">
        <h3 class="section-title">性格特征</h3>
        <div class="info-content">
          {{ character.personality }}
        </div>
      </div>

      <!-- 背景故事 -->
      <div v-if="character.background" class="detail-section">
        <h3 class="section-title">背景故事</h3>
        <div class="info-content">
          {{ character.background }}
        </div>
      </div>

      <!-- 当前状态 -->
      <div v-if="character.currentSituation" class="detail-section">
        <h3 class="section-title">当前状态</h3>
        <div class="info-content">
          {{ character.currentSituation }}
        </div>
      </div>

      <!-- 角色关系 -->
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

      <!-- 时间信息 -->
      <!-- <div class="detail-section">
        <h3 class="section-title">时间信息</h3>
        <div class="info-grid">
          <div class="info-item">
            <span class="info-label">创建时间：</span>
            <span class="info-value">{{ formatTime(character.created_at) }}</span>
          </div>
          <div class="info-item">
            <span class="info-label">最后更新：</span>
            <span class="info-value">{{ formatTime(character.updated_at) }}</span>
          </div>
        </div>
      </div> -->
    </div>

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
import { computed } from 'vue'
import type { Character } from './types'
import { copyCharacterInfo } from '@utils/character'

interface Props {
  modelValue: boolean
  character: Character | null
}

interface Emits {
  (e: 'update:modelValue', value: boolean): void
  (e: 'edit', character: Character): void
}

const props = defineProps<Props>()
const emit = defineEmits<Emits>()

const visible = computed({
  get: () => props.modelValue,
  set: (value) => emit('update:modelValue', value)
})

const handleClose = () => {
  visible.value = false
}

const handleEdit = () => {
  if (props.character) {
    emit('edit', props.character)
    handleClose()
  }
}

// 复制角色信息到剪贴板
const handleCopyInfo = async () => {
  if (!props.character) return
  
  await copyCharacterInfo(props.character)
}

const getGenderTagType = (gender: string): string => {
  const map: Record<string, string> = {
    '男': 'primary',
    '女': 'danger',
    '其他': 'info'
  }
  return map[gender] || 'info'
}

const formatTime = (time?: string): string => {
  if (!time) return '未知'
  
  try {
    const date = new Date(time)
    return date.toLocaleString('zh-CN', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    })
  } catch (error) {
    return '未知'
  }
}
</script>

<style scoped lang="scss">
.character-detail-dialog {
  .el-dialog__body {
    padding: 20px;
  }
}

.character-detail-content {
  .detail-section {
    margin-bottom: 24px;
    
    &:last-child {
      margin-bottom: 0;
    }
    
    .section-title {
      font-size: 16px;
      font-weight: 600;
      color: #303133;
      margin: 0 0 12px 0;
      padding-bottom: 8px;
      border-bottom: 1px solid #f0f0f0;
    }
    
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
    
    .info-content {
      color: #303133;
      line-height: 1.6;
      padding: 12px;
      background-color: #fafafa;
      border-radius: 4px;
      border-left: 3px solid #409eff;
    }
    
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

.dialog-footer {
  display: flex;
  justify-content: flex-end;
  gap: 12px;
}

// 响应式调整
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