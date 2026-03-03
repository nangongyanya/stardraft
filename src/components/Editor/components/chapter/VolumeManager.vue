<template>
  <div class="volume-manager">
    <!-- 分卷和章节列表视图 -->
    <div v-if="!showChapterEditor" class="list-view">
      <!-- 头部操作区域 -->
      <div class="manager-header">
        <div class="header-left">
          <h2 class="manager-title">分卷与章节管理</h2>
          <span class="statistics">
            共 {{ volumes.length }} 个分卷，{{ totalChapters }} 个章节
          </span>
        </div>
        <div class="header-right">
          <el-button type="primary" @click="handleAddChapter">
            <el-icon><Plus /></el-icon>
            新建章节
          </el-button>
          <el-button type="primary" @click="handleAddVolume">
            <el-icon><Plus /></el-icon>
            添加分卷
          </el-button>
          <el-button @click="handleRefresh" :loading="loading">
            <el-icon><Refresh /></el-icon>
            刷新
          </el-button>
        </div>
      </div>

      <!-- 分卷快速导航 -->
      <div v-if="volumes.length > 1" class="volume-navigation">
        <div class="nav-label">
          <el-icon><Location /></el-icon>
          <span>快速跳转：</span>
        </div>
        <div class="nav-buttons">
          <el-button 
            v-for="volume in volumes" 
            :key="volume.id"
            size="small"
            type="primary"
            link
            @click="scrollToVolume(volume.id)"
          >
            {{ volume.title || '未命名分卷' }}
          </el-button>
        </div>
      </div>

      <!-- 分卷列表 -->
      <div class="volumes-container">
        <!-- 已分卷内容 -->
        <div 
          v-for="volume in volumes" 
          :key="volume.id" 
          :ref="(el) => { if (el) volumeRefs[volume.id] = el as HTMLElement }"
          class="volume-section"
        >
          <el-card class="volume-card" :shadow="hoveredVolume === volume.id ? 'hover' : 'never'">
            <template #header>
              <div class="volume-card-header">
                <div class="volume-info">
                  <div class="volume-title-section">
                    <h3 class="volume-title">{{ volume.title || '未命名分卷' }}</h3>
                    <el-tag v-if="volume.description" type="info" size="small">
                      {{ volume.description }}
                    </el-tag>
                  </div>
                  <p class="chapter-summary">
                    {{ getVolumeChapters(volume.id).length }} 个章节，共 {{ getVolumeTotalWords(volume.id) }} 字
                  </p>
                </div>
                <div class="volume-actions">
                  <el-button 
                    size="small" 
                    type="primary" 
                    link
                    @click="handleEditVolume(volume)"
                  >
                    <el-icon><Edit /></el-icon>
                    编辑
                  </el-button>
                  <el-button 
                    size="small" 
                    type="danger" 
                    link
                    @click="handleDeleteVolume(volume)"
                  >
                    <el-icon><Delete /></el-icon>
                    删除
                  </el-button>
                  <el-button 
                    size="small" 
                    type="success" 
                    link
                    @click="handleAddChapterToVolume(volume)"
                  >
                    <el-icon><Plus /></el-icon>
                    添加章节
                  </el-button>
                </div>
              </div>
            </template>

            <!-- 章节列表 -->
            <div class="chapters-container">
              <div class="chapters-list">
                <div 
                  v-for="chapter in getVisibleChapters(volume.id)" 
                  :key="chapter.id || `${volume.id}-${chapter.title}`" 
                  class="chapter-item"
                  @mouseenter="hoveredChapter = chapter.id"
                  @mouseleave="hoveredChapter = null"
                >
                  <el-card 
                    class="chapter-card"
                    :class="{ 'chapter-card-hover': hoveredChapter === chapter.id }"
                    @click="handleEditChapter(chapter)"
                  >
                    <div class="chapter-content">
                      <div class="chapter-header">
                        <div class="chapter-title-section">
                          <h4 class="chapter-title">{{ chapter.title || '未命名章节' }}</h4>
                          <div class="chapter-tags">
                            <el-tag 
                              v-if="chapter.wordCount" 
                              size="small" 
                              type="success"
                            >
                              {{ chapter.wordCount }} 字
                            </el-tag>
                            <el-tag 
                              v-else 
                              size="small" 
                              type="warning"
                            >
                              待创作
                            </el-tag>
                          </div>
                        </div>
                        <div class="chapter-actions">
                          <el-button 
                            size="small" 
                            type="primary" 
                            link
                            @click.stop="handleEditChapter(chapter)"
                          >
                            编辑
                          </el-button>
                          <el-button 
                            size="small" 
                            type="danger" 
                            link
                            @click.stop="handleDeleteChapter(chapter)"
                          >
                            删除
                          </el-button>
                        </div>
                      </div>
                      <div class="chapter-preview" v-if="chapter.content">
                        {{ getContentPreview(chapter.content) }}
                      </div>
                      <div class="chapter-meta">
                        <div class="meta-item">
                          <el-icon><Document /></el-icon>
                          <span>{{ chapter.wordCount || 0 }} 字</span>
                        </div>
                        <div class="meta-item">
                          <el-icon><Clock /></el-icon>
                          <span>{{ formatTime(chapter.updatedAt) }}</span>
                        </div>
                      </div>

                    </div>
                  </el-card>
                </div>
                
                <!-- 展开/收起按钮 -->
                <div 
                  v-if="shouldShowExpandButton(volume.id)" 
                  class="expand-control"
                >
                  <el-button 
                    link 
                    type="primary" 
                    @click="toggleVolumeExpansion(volume.id)"
                  >
                    <el-icon>
                      <ArrowDown v-if="!isVolumeExpanded(volume.id)" />
                      <ArrowUp v-else />
                    </el-icon>
                    {{ isVolumeExpanded(volume.id) ? '收起章节' : `展开全部 ${getVolumeChapters(volume.id).length} 个章节` }}
                  </el-button>
                </div>
              </div>
            </div>
          </el-card>
        </div>

        <!-- 未分卷章节 -->
        <div v-if="ungroupedChapters.length > 0" class="ungrouped-section">
          <el-card class="ungrouped-card">
            <template #header>
              <div class="ungrouped-header">
                <h3 class="ungrouped-title">未分卷章节</h3>
                <span class="ungrouped-count">({{ ungroupedChapters.length }} 个)</span>
              </div>
            </template>

            <div class="chapters-list">
              <div 
                v-for="chapter in ungroupedChapters" 
                :key="chapter.id || 0" 
                class="chapter-item"
              >
                <el-card 
                  class="chapter-card"
                  @click="handleEditChapter(chapter)"
                >
                  <div class="chapter-content">
                    <div class="chapter-header">
                      <h4 class="chapter-title">{{ chapter.title || '未命名章节' }}</h4>
                      <div class="chapter-actions">
                        <el-button 
                          size="small" 
                          type="primary" 
                          link
                          @click.stop="handleEditChapter(chapter)"
                        >
                          编辑
                        </el-button>
                        <el-button 
                          size="small" 
                          type="danger" 
                          link
                          @click.stop="handleDeleteChapter(chapter)"
                        >
                          删除
                        </el-button>
                      </div>
                    </div>
                    <div class="chapter-preview" v-if="chapter.content">
                      {{ getContentPreview(chapter.content) }}
                    </div>
                    <div class="chapter-meta">
                      <div class="meta-item">
                        <el-icon><Document /></el-icon>
                        <span>{{ chapter.wordCount || 0 }} 字</span>
                      </div>
                      <div class="meta-item">
                        <el-icon><Clock /></el-icon>
                        <span>{{ formatTime(chapter.updatedAt) }}</span>
                      </div>
                    </div>
                  </div>
                </el-card>
              </div>
            </div>
          </el-card>
        </div>

        <!-- 完全空状态 -->
        <div 
          v-if="volumes.length === 0 && chapters.length === 0" 
          class="empty-state"
        >
          <el-empty description="暂无分卷和章节">
            <div class="empty-actions">
              <el-button type="primary" @click="handleAddVolume">
                创建第一个分卷
              </el-button>
              <el-button @click="handleAddChapter">
                直接创建章节
              </el-button>
            </div>
          </el-empty>
        </div>
      </div>

      <!-- 分卷编辑对话框 -->
      <el-dialog
        v-model="volumeDialogVisible"
        :title="isEditingVolume ? '编辑分卷' : '添加分卷'"
        width="500px"
        :before-close="handleVolumeDialogClose"
      >
        <el-form 
          ref="volumeFormRef"
          :model="currentVolume" 
          :rules="volumeFormRules"
          label-width="80px"
        >
          <el-form-item label="分卷标题" prop="title">
            <el-input 
              v-model="currentVolume.title" 
              placeholder="请输入分卷标题"
              maxlength="100"
              show-word-limit
            />
          </el-form-item>
          <el-form-item label="分卷描述" prop="description">
            <el-input 
              v-model="currentVolume.description" 
              type="textarea" 
              :rows="3" 
              placeholder="请输入分卷描述"
              maxlength="500"
              show-word-limit
              resize="none"
            />
          </el-form-item>
        </el-form>
        <template #footer>
          <div class="dialog-footer">
            <el-button @click="volumeDialogVisible = false">取消</el-button>
            <el-button 
              type="primary"
              :loading="isSavingVolume"
              @click="handleSaveVolume"
            >
              {{ isSavingVolume ? '保存中...' : '确定' }}
            </el-button>
          </div>
        </template>
      </el-dialog>
    </div>

    <!-- 章节编辑器视图 -->
    <ChapterEditor 
      v-else
      ref="chapterEditorRef" 
      :chapter="currentChapter"
      :book-id="bookId" 
      :volumes="volumes" 
      @save="handleSaveChapter"
      @auto-save="handleAutoSaveChapter"
      @cancel="handleChapterEditorCancel" 
      @back="handleEditorBack" 
    />
  </div>
</template>

<script setup lang="ts">
// ============================================================================
// 导入依赖模块
// ============================================================================

import { ref, reactive, computed, onMounted, nextTick, watch } from 'vue'
import { ElMessage, ElMessageBox, type FormInstance, type FormRules } from 'element-plus'
import { 
  Plus, 
  Refresh, 
  Edit, 
  Delete, 
  Document, 
  Clock,
  ArrowDown,
  ArrowUp,
  Location
} from '@element-plus/icons-vue'
import ChapterEditor from './ChapterEditor.vue'
import type { Volume, Chapter } from '@/types/chapter'

// ============================================================================
// 类型定义
// ============================================================================

interface Props {
  bookId: number
}

interface Emits {
  (e: 'update:chaptersList', chapters: Chapter[]): void
  (e: 'chapter-saved', chapter: Chapter): void
  (e: 'chapter-deleted', chapterId: number): void
  (e: 'volume-saved', volume: Volume): void
  (e: 'volume-deleted', volumeId: number): void
}

// ============================================================================
// Props 和 Emits 定义
// ============================================================================

const props = defineProps<Props>()
const emit = defineEmits<Emits>()

// ============================================================================
// 响应式状态管理
// ============================================================================

// 数据状态
const volumes = ref<Volume[]>([])
const chapters = ref<Chapter[]>([])
const loading = ref(false)

// 悬停状态
const hoveredVolume = ref<number | null>(null)
const hoveredChapter = ref<number | null>(null)

// 分卷展开控制
const expandedVolumes = ref<Set<number>>(new Set()) // 记录展开的分卷
const volumeRefs = ref<Record<number, HTMLElement>>({}) // 分卷DOM引用

// 视图控制
const showChapterEditor = ref(false) // 控制章节编辑器显示

// 分卷对话框相关
const volumeDialogVisible = ref(false)
const volumeFormRef = ref<FormInstance>()
const isSavingVolume = ref(false)
const isEditingVolume = ref(false)

// 章节编辑器相关
const chapterDialogVisible = ref(false)
const chapterEditorRef = ref<InstanceType<typeof ChapterEditor>>()

// ============================================================================
// 数据模型
// ============================================================================

/**
 * 当前编辑的分卷数据
 */
const currentVolume = reactive<Volume>({
  id: 0,
  bookId: 0,
  title: '',
  description: ''
})

/**
 * 当前编辑的章节数据
 */
const currentChapter = ref<Chapter>({
  id: null,
  bookId: null,
  volumeId: -1,
  title: '',
  outline: '',
  content: '',
  wordCount: 0,
  createdAt: undefined,
  updatedAt: undefined
})

// ============================================================================
// 表单验证规则
// ============================================================================

const volumeFormRules: FormRules = {
  title: [
    { required: true, message: '请输入分卷标题', trigger: 'blur' },
    { min: 1, max: 100, message: '长度在 1 到 100 个字符', trigger: 'blur' }
  ],
  description: [
    { max: 500, message: '描述不能超过 500 个字符', trigger: 'blur' }
  ]
}

// ============================================================================
// 计算属性
// ============================================================================

/**
 * 总章节数统计
 */
const totalChapters = computed(() => chapters.value.length)

/**
 * 未分卷的章节列表
 */
const ungroupedChapters = computed(() => {
  return chapters.value.filter(chapter => !chapter.volumeId)
})

/**
 * 获取分卷的可见章节（用于折叠显示）
 */
const getVisibleChapters = (volumeId: number): Chapter[] => {
  const allChapters = getVolumeChapters(volumeId)
  if (expandedVolumes.value.has(volumeId)) {
    return allChapters
  }
  return allChapters.slice(0, 3) // 默认只显示前3个章节
}

/**
 * 判断分卷是否需要折叠按钮
 */
const shouldShowExpandButton = (volumeId: number): boolean => {
  return getVolumeChapters(volumeId).length > 3
}

/**
 * 判断分卷是否已展开
 */
const isVolumeExpanded = (volumeId: number): boolean => {
  return expandedVolumes.value.has(volumeId)
}

// ============================================================================
// 生命周期钩子
// ============================================================================

onMounted(() => {
  if (props.bookId) {
    loadData()
  }
})

// ============================================================================
// 数据监听器
// ============================================================================

// 监听书籍ID变化，自动重新加载数据
watch(() => props.bookId, (newBookId, oldBookId) => {
  if (newBookId && newBookId !== oldBookId) {
    loadData()
  }
})

// ============================================================================
// 数据加载方法
// ============================================================================

/**
 * 加载所有数据（分卷和章节）
 */
const loadData = async () => {
  loading.value = true
  
  try {
    await Promise.all([
      loadVolumes(),
      loadChapters()
    ])
  } catch (error) {
    console.error('加载数据失败:', error)
    ElMessage.error('加载数据失败，请重试')
  } finally {
    loading.value = false
  }
}

/**
 * 加载分卷数据
 */
const loadVolumes = async () => {
  try {
    const data = await window.electronAPI.getVolumesByBookId(props.bookId)
    volumes.value = data.map((item: any) => ({
      id: item.id,
      bookId: item.book_id,
      title: item.title,
      description: item.description,
      createdAt: item.created_at,
      updatedAt: item.updated_at
    }))
  } catch (error) {
    console.error('加载分卷失败:', error)
    volumes.value = []
  }
}

/**
 * 加载章节数据
 */
const loadChapters = async () => {
  try {
    const data = await window.electronAPI.getChaptersByBookId(props.bookId)
    chapters.value = data.map((item: any) => ({
      id: item.id,
      bookId: item.book_id,
      volumeId: item.volume_id,
      title: item.title,
      outline: item.outline,
      content: item.content,
      wordCount: item.word_count,
      createdAt: item.created_at,
      updatedAt: item.updated_at
    }))
    
    // 数据库已按创建时间和 ID 倒序排序，无需再次排序
    emit('update:chaptersList', chapters.value)
  } catch (error) {
    console.error('加载章节失败:', error)
    chapters.value = []
  }
}

// ============================================================================
// 辅助工具方法
// ============================================================================

/**
 * 获取指定分卷的所有章节
 */
const getVolumeChapters = (volumeId: number): Chapter[] => {
  return chapters.value.filter(chapter => chapter.volumeId === volumeId)
}

/**
 * 计算分卷总字数
 */
const getVolumeTotalWords = (volumeId: number): number => {
  return getVolumeChapters(volumeId).reduce((total, chapter) => total + (chapter.wordCount || 0), 0)
}

/**
 * 获取内容预览文本
 */
const getContentPreview = (content: string): string => {
  const plainText = content.replace(/[#*`>\[\]]/g, '').trim()
  return plainText.length > 100 ? plainText.substring(0, 100) + '...' : plainText
}

/**
 * 格式化时间显示
 */
const formatTime = (time?: string): string => {
  if (!time) return '未知时间'
  
  try {
    const date = new Date(time)
    return date.toLocaleDateString('zh-CN', {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    })
  } catch (error) {
    return '未知时间'
  }
}

// ============================================================================
// 分卷操作方法
// ============================================================================

/**
 * 添加新分卷
 */
const handleAddVolume = () => {
  isEditingVolume.value = false
  currentVolume.id = 0
  currentVolume.bookId = props.bookId
  currentVolume.title = ''
  currentVolume.description = ''
  volumeDialogVisible.value = true
  
  nextTick(() => {
    volumeFormRef.value?.clearValidate()
  })
}

/**
 * 编辑分卷
 */
const handleEditVolume = (volume: Volume) => {
  isEditingVolume.value = true
  currentVolume.id = volume.id
  currentVolume.bookId = volume.bookId
  currentVolume.title = volume.title
  currentVolume.description = volume.description
  volumeDialogVisible.value = true
  
  nextTick(() => {
    volumeFormRef.value?.clearValidate()
  })
}

/**
 * 删除分卷
 */
const handleDeleteVolume = async (volume: Volume) => {
  try {
    await ElMessageBox.confirm(
      `确定要删除分卷 "${volume.title}" 吗？该分卷下的所有章节也将被删除。`,
      '删除确认',
      {
        confirmButtonText: '确定删除',
        cancelButtonText: '取消',
        type: 'warning',
        confirmButtonClass: 'delete-confirm-btn'
      }
    )

    const success = await window.electronAPI.deleteVolume(volume.id)
    if (success) {
      await loadData()
      ElMessage.success('分卷删除成功')
      emit('volume-deleted', volume.id)
    } else {
      ElMessage.error('分卷删除失败')
    }
  } catch (error) {
    if (error !== 'cancel') {
      console.error('删除分卷失败:', error)
    }
  }
}

/**
 * 保存分卷（新增或更新）
 */
const handleSaveVolume = async () => {
  if (!volumeFormRef.value) return

  try {
    const valid = await volumeFormRef.value.validate()
    if (!valid) return

    isSavingVolume.value = true

    try {
      let success = false
      
      if (isEditingVolume.value) {
        // 更新分卷
        success = await window.electronAPI.updateVolume(currentVolume.id, {
          title: currentVolume.title,
          description: currentVolume.description
        })
      } else {
        // 创建新分卷
        const newVolume = {
          book_id: props.bookId,
          title: currentVolume.title,
          description: currentVolume.description
        }
        
        const volumeId = await window.electronAPI.createVolume(newVolume)
        success = volumeId > 0
      }

      if (success) {
        await loadVolumes()
        volumeDialogVisible.value = false
        ElMessage.success(isEditingVolume.value ? '分卷更新成功' : '分卷创建成功')
        emit('volume-saved', { ...currentVolume })
      } else {
        ElMessage.error(isEditingVolume.value ? '分卷更新失败' : '分卷创建失败')
      }
    } catch (error) {
      console.error('保存分卷失败:', error)
      ElMessage.error('保存分卷失败')
    }
  } catch (error) {
    console.error('表单验证失败:', error)
    ElMessage.warning('请检查表单数据')
  } finally {
    isSavingVolume.value = false
  }
}

/**
 * 处理分卷对话框关闭
 */
const handleVolumeDialogClose = (done: () => void) => {
  if (currentVolume.title.trim() || currentVolume.description.trim()) {
    ElMessageBox.confirm('您有未保存的更改，确定要关闭吗？', '提示', {
      confirmButtonText: '确定',
      cancelButtonText: '取消',
      type: 'warning'
    }).then(() => {
      done()
    }).catch(() => {
      // 取消关闭
    })
  } else {
    done()
  }
}

// ============================================================================
// 章节操作方法
// ============================================================================

/**
 * 添加新章节（未分卷）
 */
const handleAddChapter = () => {
  currentChapter.value = {
    id: null,
    bookId: props.bookId,
    volumeId: -1, // 使用-1代替null
    title: '',
    outline: '',
    content: '',
    wordCount: 0
  }
  showChapterEditor.value = true
}

/**
 * 返回章节列表视图
 */
const handleEditorBack = () => {
  showChapterEditor.value = false
  // 重新加载数据确保显示最新状态
  loadData()
}

/**
 * 为指定分卷添加章节
 */
const handleAddChapterToVolume = (volume: Volume) => {
  currentChapter.value = {
    id: null,
    bookId: props.bookId,
    volumeId: volume.id,
    title: '',
    outline: '',
    content: '',
    wordCount: 0
  }
  showChapterEditor.value = true
}

/**
 * 编辑章节
 */
const handleEditChapter = (chapter: Chapter) => {
  currentChapter.value = { 
    id: chapter.id,
    bookId: chapter.bookId,
    volumeId: chapter.volumeId ?? -1,
    title: chapter.title,
    outline: chapter.outline,
    content: chapter.content,
    wordCount: chapter.wordCount,
    createdAt: chapter.createdAt,
    updatedAt: chapter.updatedAt
  };
  
  showChapterEditor.value = true;
}

/**
 * 删除章节
 */
const handleDeleteChapter = async (chapter: Chapter) => {
  try {
    await ElMessageBox.confirm(
      `确定要删除章节 "${chapter.title}" 吗？`,
      '删除确认',
      {
        confirmButtonText: '确定删除',
        cancelButtonText: '取消',
        type: 'warning'
      }
    )

    const success = await window.electronAPI.deleteChapter(chapter.id!)
    if (success) {
      // 从列表中移除
      const index = chapters.value.findIndex(c => c.id === chapter.id)
      if (index !== -1) {
        chapters.value.splice(index, 1)
      }
      
      ElMessage.success('章节删除成功')
      emit('chapter-deleted', chapter.id!)
      emit('update:chaptersList', chapters.value)
    } else {
      ElMessage.error('章节删除失败')
    }
  } catch (error) {
    if (error !== 'cancel') {
      console.error('删除章节失败:', error)
    }
  }
}

/**
 * 保存章节（新增或更新）
 */
const handleSaveChapter = async (chapter: Chapter) => {
  try {
    let success = false
    let savedChapterId: number | null = null

    if (chapter.id) {
      // 更新现有章节
      success = await window.electronAPI.updateChapter(chapter.id, {
        title: chapter.title,
        outline: chapter.outline,
        content: chapter.content,
        word_count: chapter.wordCount,
        volume_id: chapter.volumeId
      })
      savedChapterId = chapter.id
    } else {
      // 创建新章节
      const newChapter = {
        book_id: props.bookId,
        volume_id: chapter.volumeId,
        title: chapter.title,
        outline: chapter.outline,
        content: chapter.content,
        word_count: chapter.wordCount
      }

      savedChapterId = await window.electronAPI.createChapter(newChapter)
      success = savedChapterId > 0
    }

    if (success) {
      await loadChapters()
      ElMessage.success(chapter.id ? '章节更新成功' : '章节创建成功')
      emit('chapter-saved', { ...chapter, id: savedChapterId })
      
      // 重要：更新currentChapter的id，避免重复创建
      if (!chapter.id && savedChapterId) {
        currentChapter.value.id = savedChapterId
        currentChapter.value.bookId = props.bookId
      }
      
      // 保存成功后自动返回列表视图
      showChapterEditor.value = false
    } else {
      ElMessage.error(chapter.id ? '章节更新失败' : '章节创建失败')
    }
  } catch (error) {
    console.error('保存章节失败:', error)
    ElMessage.error('保存章节失败')
  }
}

/**
 * 自动保存章节
 */
const handleAutoSaveChapter = async (chapter: Chapter) => {
  try {
    if (!chapter.id) return
    
    // 只更新现有章节的自动保存
    const success = await window.electronAPI.updateChapter(chapter.id, {
      title: chapter.title,
      outline: chapter.outline,
      content: chapter.content,
      word_count: chapter.wordCount,
      volume_id: chapter.volumeId
    })

    if (success) {
      // 更新本地章节列表中的对应章节
      const index = chapters.value.findIndex(c => c.id === chapter.id)
      if (index !== -1) {
        chapters.value[index] = { ...chapter }
      }
      console.log('章节自动保存成功')
    }
  } catch (error) {
    console.error('章节自动保存失败:', error)
  }
}

/**
 * 取消章节编辑
 */
const handleChapterEditorCancel = () => {
  showChapterEditor.value = false
}

// ============================================================================
// UI交互方法
// ============================================================================

/**
 * 切换分卷展开状态
 */
const toggleVolumeExpansion = (volumeId: number) => {
  if (expandedVolumes.value.has(volumeId)) {
    expandedVolumes.value.delete(volumeId)
  } else {
    expandedVolumes.value.add(volumeId)
  }
}

/**
 * 跳转到指定分卷
 */
const scrollToVolume = (volumeId: number) => {
  const volumeElement = volumeRefs.value[volumeId]
  if (volumeElement) {
    volumeElement.scrollIntoView({ 
      behavior: 'smooth',
      block: 'start'
    })
  }
}

/**
 * 刷新数据
 */
const handleRefresh = () => {
  loadData()
}

// ============================================================================
// 暴露给父组件的方法
// ============================================================================

defineExpose({
  refresh: loadData,
  addChapter: handleAddChapter,
  addVolume: handleAddVolume
})
</script>

<style scoped lang="scss">
// ============================================================================
// 组件容器样式
// ============================================================================

.volume-manager {
  height: 100%;
  display: flex;
  flex-direction: column;
}

// ============================================================================
// 头部操作区域样式
// ============================================================================

.manager-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 24px;
  padding-bottom: 16px;
  border-bottom: 1px solid #e4e7ed;
  
  .header-left {
    .manager-title {
      margin: 0 0 8px 0;
      font-size: 24px;
      font-weight: 600;
      color: #303133;
    }
    
    .statistics {
      font-size: 14px;
      color: #909399;
    }
  }
  
  .header-right {
    display: flex;
    gap: 12px;
  }
}

// ============================================================================
// 分卷导航样式
// ============================================================================

.volume-navigation {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 20px;
  padding: 12px 16px;
  background-color: #fff;
  border-radius: 8px;
  box-shadow: 0 2px 4px rgba(0, 0, 0, 0.05);
  
  .nav-label {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 14px;
    color: #606266;
    font-weight: 500;
    
    .el-icon {
      color: #409eff;
    }
  }
  
  .nav-buttons {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    flex: 1;
  }
}

// ============================================================================
// 分卷容器样式
// ============================================================================

.volumes-container {
  flex: 1;
  overflow-y: auto;
  padding-right: 4px;
  
  // 自定义滚动条样式
  &::-webkit-scrollbar {
    width: 6px;
  }
  
  &::-webkit-scrollbar-track {
    background: #f1f1f1;
    border-radius: 3px;
  }
  
  &::-webkit-scrollbar-thumb {
    background: #c1c1c1;
    border-radius: 3px;
    
    &:hover {
      background: #a8a8a8;
    }
  }
}

.volume-section {
  margin-bottom: 24px;
  
  &:last-child {
    margin-bottom: 0;
  }
}

.volume-card {
  transition: box-shadow 0.3s;
  
  .volume-card-header {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 12px;
    
    .volume-info {
      flex: 1;
      
      .volume-title-section {
        display: flex;
        align-items: center;
        gap: 8px;
        margin-bottom: 4px;
        
        .volume-title {
          margin: 0;
          font-size: 18px;
          font-weight: 600;
          color: #303133;
        }
      }
      
      .chapter-summary {
        margin: 0;
        font-size: 14px;
        color: #606266;
        font-weight: 500;
      }
    }
    
    .volume-actions {
      display: flex;
      gap: 4px;
    }
  }
}

// ============================================================================
// 章节列表样式
// ============================================================================

.chapters-container {
  margin: 12px;
}

.chapters-list {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
  gap: 16px;
  padding: 12px;
}

.chapter-item {
  .chapter-card {
    cursor: pointer;
    transition: all 0.3s;
    height: 100%;
    
    &:hover,
    &.chapter-card-hover {
      transform: translateY(-2px);
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
    }
    
    .chapter-content {
      padding: 12px;
      
      .chapter-header {
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        margin-bottom: 12px;
        
        .chapter-title-section {
          flex: 1;
          display: flex;
          align-items: center;
          gap: 8px;
          
          .chapter-title {
            margin: 0;
            font-size: 14px;
            font-weight: 600;
            color: #303133;
            word-break: break-all;
          }
        }
        
        .chapter-actions {
          display: flex;
          gap: 4px;
        }
      }
      
      .chapter-meta {
        display: flex;
        
        .meta-item {
          display: flex;
          align-items: center;
          gap: 4px;
          font-size: 12px;
          color: #909399;
          padding-top: 12px;
          padding-right: 12px;
          
          .el-icon {
            font-size: 14px;
          }
        }
      }
      
      .chapter-preview {
        margin: 0;
        font-size: 13px;
        color: #606266;
        line-height: 1.5;
        display: -webkit-box;
        -webkit-box-orient: vertical;
        overflow: hidden;
        text-overflow: ellipsis;
      }
    }
  }
}

// ============================================================================
// 未分卷章节样式
// ============================================================================

.ungrouped-section {
  margin-top: 32px;
  
  .ungrouped-card {
    .ungrouped-header {
      display: flex;
      align-items: center;
      gap: 8px;
      
      .ungrouped-title {
        margin: 0;
        font-size: 16px;
        font-weight: 600;
        color: #303133;
      }
      
      .ungrouped-count {
        font-size: 14px;
        color: #909399;
      }
    }
  }
}

// ============================================================================
// 空状态样式
// ============================================================================

.empty-state {
  height: 300px;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  
  .empty-actions {
    margin-top: 20px;
    display: flex;
    gap: 12px;
  }
}

// ============================================================================
// 响应式设计
// ============================================================================

@media (max-width: 768px) {
  .volume-manager {
    padding: 16px;
  }
  
  .manager-header {
    flex-direction: column;
    align-items: flex-start;
    gap: 16px;
  }
  
  .volume-navigation {
    flex-direction: column;
    align-items: flex-start;
    
    .nav-buttons {
      width: 100%;
    }
  }
  
  .chapters-list {
    grid-template-columns: 1fr;
  }
}
</style>