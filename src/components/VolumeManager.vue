<!-- src/components/VolumeManager.vue -->
<template>
  <div class="volume-manager">
    <h3>分卷管理</h3>
    <el-button type="primary" @click="showAddVolumeDialog">添加分卷</el-button>

    <div class="volumes-list">
      <el-card 
        v-for="volume in volumesList" 
        :key="volume.id" 
        class="volume-card"
      >
        <template #header>
          <div class="volume-header">
            <div>
              <strong class="volume-title">{{ volume.title || '未命名分卷' }}</strong>
              <p class="volume-description">{{ volume.description || '暂无描述' }}</p>
            </div>
            <div>
              <el-button size="small" type="primary" @click="showEditVolumeDialog(volume)">编辑</el-button>
              <el-button size="small" type="danger" @click="deleteVolume(volume)">删除</el-button>
            </div>
          </div>
        </template>

        <div class="volume-chapters">
          <div 
            v-for="chapter in chaptersList.filter(c => c.volume_id === volume.id)" 
            :key="chapter.id" 
            class="chapter-item"
          >
            <el-card class="chapter-card" @click="openChapterEditor(chapter)">
              <div class="chapter-header">
                <span class="chapter-title">{{ chapter.title || '未命名章节' }}</span>
                <div>
                  <el-button size="small" @click.stop="openChapterEditor(chapter)">编辑</el-button>
                  <el-button size="small" type="danger" @click.stop="deleteChapter(chapter)">删除</el-button>
                </div>
              </div>
              <p class="chapter-meta">
                <span>字数: {{ chapter.word_count || 0 }}</span>
                <span>状态: {{ chapter.content && chapter.content.trim().length > 0 ? '已写作' : '待写作' }}</span>
              </p>
            </el-card>
          </div>

          <!-- 添加章节按钮 -->
          <div class="add-chapter-section">
            <el-button 
              size="small" 
              @click="showAddChapterDialog(volume.id)"
            >
              + 添加章节
            </el-button>
          </div>
        </div>
      </el-card>

      <!-- 没有分卷的章节 -->
      <el-card v-if="ungroupedChapters.length > 0" class="volume-card">
        <template #header>
          <div class="volume-header">
            <div>
              <strong class="volume-title">未分卷章节</strong>
            </div>
          </div>
        </template>
        <div class="volume-chapters">
          <div 
            v-for="chapter in ungroupedChapters" 
            :key="chapter.id" 
            class="chapter-item"
          >
            <el-card class="chapter-card" @click="openChapterEditor(chapter)">
              <div class="chapter-header">
                <span class="chapter-title">{{ chapter.title || '未命名章节' }}</span>
                <div>
                  <el-button size="small" @click.stop="openChapterEditor(chapter)">编辑</el-button>
                  <el-button size="small" type="danger" @click.stop="deleteChapter(chapter)">删除</el-button>
                </div>
              </div>
              <p class="chapter-meta">
                <span>字数: {{ chapter.word_count || 0 }}</span>
                <span>状态: {{ chapter.content && chapter.content.trim().length > 0 ? '已写作' : '待写作' }}</span>
              </p>
            </el-card>
          </div>
        </div>
      </el-card>
    </div>

    <!-- 分卷编辑弹窗 -->
    <el-dialog 
      v-model="volumeDialogVisible" 
      :title="currentVolume.id ? '编辑分卷' : '添加分卷'"
      width="500px"
    >
      <el-form :model="currentVolume" label-width="80px">
        <el-form-item label="分卷标题">
          <el-input v-model="currentVolume.title" placeholder="请输入分卷标题" />
        </el-form-item>
        <el-form-item label="分卷描述">
          <el-input 
            v-model="currentVolume.description" 
            type="textarea" 
            :rows="3" 
            placeholder="请输入分卷描述" 
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <span class="dialog-footer">
          <el-button @click="volumeDialogVisible = false">取消</el-button>
          <el-button type="primary" @click="saveVolume">确定</el-button>
        </span>
      </template>
    </el-dialog>

    <!-- 章节编辑弹窗 -->
    <el-dialog 
      v-model="chapterDialogVisible" 
      :title="currentChapter.id ? '编辑章节' : '添加章节'"
      width="80%"
    >
      <el-form :model="currentChapter" label-width="80px">
        <el-form-item label="章节标题">
          <el-input v-model="currentChapter.title" placeholder="请输入章节标题" />
        </el-form-item>
        <el-form-item label="章节内容">
          <el-input 
            v-model="currentChapter.content" 
            type="textarea" 
            :rows="15" 
            placeholder="在此撰写章节内容..." 
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <span class="dialog-footer">
          <el-button @click="closeChapterEditor">取消</el-button>
          <el-button type="primary" @click="saveChapter">保存</el-button>
          <el-button type="success" @click="completeChapter">完成</el-button>
        </span>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, computed, defineProps, defineEmits, onMounted, watchEffect } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'

const props = defineProps({
  bookId: {
    type: Number,
    required: true
  }
})

// 定义事件
const emit = defineEmits(['update:chaptersList'])

// 分卷管理相关
const volumesList = ref([])
const volumeDialogVisible = ref(false)
const currentVolume = ref({
  id: null,
  projectId: null,
  title: '',
  description: ''
})

// 章节编辑相关
const chapterDialogVisible = ref(false)
const currentChapter = ref({
  id: null,
  title: '',
  content: '',
  outline: '',
  wordCount: 0,
  volumeId: null
})

// 计算未分卷章节
const ungroupedChapters = computed(() => {
  return props.chaptersList.filter((chapter) => !chapter.volume_id)
})

// 显示添加分卷弹窗
const showAddVolumeDialog = () => {
  currentVolume.value = {
    id: null,
    projectId: props.bookId,
    title: '',
    description: ''
  }
  volumeDialogVisible.value = true
}

// 显示编辑分卷弹窗
const showEditVolumeDialog = (volume) => {
  currentVolume.value = {
    id: volume.id,
    projectId: props.bookId,
    title: volume.title,
    description: volume.description
  }
  volumeDialogVisible.value = true
}

// 保存分卷
const saveVolume = async () => {
  if (!currentVolume.value.title.trim()) {
    ElMessage.error('请输入分卷标题')
    return
  }

  try {
    let success
    if (currentVolume.value.id) {
      // 更新现有分卷
      success = await window.electronAPI.updateVolume(currentVolume.value.id, {
        title: currentVolume.value.title,
        description: currentVolume.value.description
      })
    } else {
      // 创建新分卷
      const newVolume = {
        project_id: props.bookId,
        title: currentVolume.value.title,
        description: currentVolume.value.description
      }
      const volumeId = await window.electronAPI.createVolume(newVolume)
      success = volumeId > 0
    }

    if (success) {
      ElMessage.success(currentVolume.value.id ? '分卷更新成功' : '分卷创建成功')
      volumeDialogVisible.value = false
      // 重新加载分卷列表
      await loadVolumesAndChapters()
    } else {
      ElMessage.error(currentVolume.value.id ? '分卷更新失败' : '分卷创建失败')
    }
  } catch (error) {
    console.error('Failed to save volume:', error)
    ElMessage.error(currentVolume.value.id ? '分卷更新失败' : '分卷创建失败')
  }
}

// 删除分卷
const deleteVolume = async (volume) => {
  try {
    await ElMessageBox.confirm(
      `确定要删除 "${volume.title || '未命名分卷'}" 吗？这将会删除该分卷下的所有章节！`,
      '删除确认',
      {
        confirmButtonText: '确定',
        cancelButtonText: '取消',
        type: 'warning'
      }
    )

    const success = await window.electronAPI.deleteVolume(volume.id)
    if (success) {
      ElMessage.success('分卷删除成功')
      // 重新加载分卷列表
      await loadVolumesAndChapters()
    } else {
      ElMessage.error('分卷删除失败')
    }
  } catch (error) {
    if (error !== 'cancel') {
      console.error('Failed to delete volume:', error)
      ElMessage.error('删除分卷失败')
    }
  }
}

// 加载分卷和章节数据
const loadVolumesAndChapters = async () => {
  try {
    const volumes = await window.electronAPI.getVolumesByProjectId(props.bookId)
    volumesList.value = volumes

    const chapters = await window.electronAPI.getChaptersByProjectId(props.bookId)
    emit('update:chaptersList', chapters)
  } catch (error) {
    console.error('Failed to load volumes and chapters:', error)
    ElMessage.error('加载分卷和章节失败')
  }
}

// 组件挂载时加载大纲内容
onMounted(async () => {
  loadVolumesAndChapters()
})

// 自动追踪依赖并响应变化
watchEffect(() => {
  loadVolumesAndChapters()
})
</script>

<style scoped>
/* 样式迁移 */
</style>