<template>
  <!-- 书籍资源管理器侧边栏 -->
  <el-aside width="200px" class="sidebar">
    <el-card class="book-card">
      <!-- 卡片头部 -->
      <template #header>
        <div class="card-header">
          <span class="card-title">📚 我的书籍</span>
        </div>
      </template>
      
      <!-- 书籍列表区域 -->
      <div class="book-list">
        <!-- 书籍树形结构 -->
        <el-tree
          v-if="booksTree.length > 0"
          :data="booksTree"
          :props="treeProps"
          node-key="id"
          default-expand-all
          :expand-on-click-node="false"
          :filter-node-method="filterNode"
          @node-contextmenu="handleRightClick"
          @node-click="handleNodeClick"
        >
          <template #default="{ node, data }">
            <div class="custom-tree-node">
              <el-tooltip 
                :content="node.label" 
                placement="top-start"
                :disabled="node.label.length <= 20"
              >
                <span 
                  :class="['node-label', `node-type-${data.type}`]"
                  :title="node.label"
                >
                  {{ node.label }}
                </span>
              </el-tooltip>
              <span v-if="data.count" class="node-count">
                ({{ data.count }})
              </span>
            </div>
          </template>
        </el-tree>
        
        <!-- 空状态显示 -->
        <el-empty v-else description="暂无书籍" class="empty-state" />
        
        <!-- 创建书籍按钮 -->
        <el-button type="primary" @click="handleCreateBook" size="small">
          创建书籍
        </el-button>
      </div>
    </el-card>
  </el-aside>
  
  <!-- 书籍编辑对话框 -->
  <el-dialog
    v-model="dialogVisible"
    :title="dialogTitle"
    width="500px"
    :before-close="handleDialogClose"
  >
    <el-form 
      ref="formRef" 
      :model="dialogForm" 
      :rules="dialogFormRules"
      label-width="120px"
    >
      <el-form-item label="名称" prop="label">
        <el-input 
          v-model="dialogForm.label" 
          placeholder="请输入书籍名称"
          maxlength="50"
          show-word-limit
        />
      </el-form-item>
      
      <el-form-item label="目标字数（万字）" prop="target_word_count">
        <el-input-number 
          v-model="dialogForm.target_word_count" 
          :min="1"
          placeholder="请输入目标字数（万字）"
          style="width: 100%"
        />
      </el-form-item>
      
      <el-form-item label="书籍分类">
        <el-cascader
          v-model="genreCascaderValue"
          :options="genreCascaderOptions"
          :props="cascaderProps"
          placeholder="请选择书籍分类"
          clearable
          style="width: 100%"
        />
      </el-form-item>
    </el-form>
    
    <template #footer>
      <div class="dialog-footer">
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button 
          type="primary" 
          @click="handleDialogSubmit"
          :loading="isSubmitting"
        >
          确认
        </el-button>
      </div>
    </template>
  </el-dialog>
  
  <!-- 右键菜单 -->
  <div
    v-if="contextMenuVisible"
    class="context-menu"
    :style="contextMenuStyle"
    @click.stop
  >
    <div class="context-menu-item" @click="handleMenuEdit">
      <el-icon><Edit /></el-icon>
      <span>编辑</span>
    </div>
    <div class="context-menu-item" @click="handleMenuDelete">
      <el-icon><Delete /></el-icon>
      <span>删除</span>
    </div>
    <el-divider class="menu-divider" />
    <div class="context-menu-item" @click="handleMenuExport">
      <el-icon><Download /></el-icon>
      <span>导出</span>
    </div>
  </div>
</template>

<script setup lang="ts">
// ======================================================================
// 依赖导入
// ======================================================================

import { ref, onMounted, watch, computed } from 'vue'
import { 
  ElAside, 
  ElCard, 
  ElTree, 
  ElButton, 
  ElDialog, 
  ElForm, 
  ElFormItem, 
  ElInput, 
  ElMessage, 
  ElMessageBox,
  ElEmpty,
  ElDivider,
  ElIcon,
  ElTooltip
} from 'element-plus'
import { 
  Edit, 
  Delete, 
  Download
} from '@element-plus/icons-vue'
import type { FormInstance, FormRules } from 'element-plus'

// ======================================================================
// 类型定义
// ======================================================================

interface Book {
  id: number
  name: string
  description?: string
  genre?: string
  target_word_count?: number
  current_progress?: number
  created_at?: string
  updated_at?: string
}

interface TreeNode {
  id: string | number
  label: string
  type: 'book' | 'outline' | 'chapter_outlines' | 'characters' | 'chapters' | 'progress'
  children?: TreeNode[]
  count?: number
  data?: any
}

interface DialogForm {
  id: number | string
  label: string
  type: string
  genre?: string
  target_word_count?: number
}

// ======================================================================
// 组件接口定义
// ======================================================================

interface Props {
  collapsed?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  collapsed: false
})

const emit = defineEmits<{
  (e: 'node-click', data: TreeNode): void
}>()

// ======================================================================
// 响应式状态管理
// ======================================================================

// 核心数据状态
const booksTree = ref<TreeNode[]>([])
const loading = ref<boolean>(true)

// 对话框相关状态
const dialogVisible = ref<boolean>(false)
const dialogTitle = ref<string>('编辑节点')
const isSubmitting = ref<boolean>(false)
const formRef = ref<FormInstance>()

// 右键菜单状态
const contextMenuVisible = ref<boolean>(false)
const contextMenuStyle = ref({
  top: '0px',
  left: '0px'
})
const selectedNode = ref<TreeNode | null>(null)

// 表单数据
const dialogForm = ref<DialogForm>({
  id: 0,
  label: '',
  type: ''
})

// 分类选择器状态
const genreCascaderValue = ref<string[]>([])

// ======================================================================
// 配置数据
// ======================================================================

// 树形控件配置
const treeProps = {
  children: 'children',
  label: 'label'
}

// 级联选择器配置
const cascaderProps = {
  value: 'value',
  label: 'label',
  children: 'children',
  expandTrigger: 'hover' as const
}

// 书籍分类选项数据
const genreCascaderOptions = [
  {
    value: '男频',
    label: '男频',
    children: [
      { value: '西方奇幻', label: '西方奇幻' },
      { value: '东方仙侠', label: '东方仙侠' },
      { value: '科幻末世', label: '科幻末世' },
      { value: '都市日常', label: '都市日常' },
      { value: '都市修真', label: '都市修真' },
      { value: '都市高武', label: '都市高武' },
      { value: '历史古代', label: '历史古代' },
      { value: '战神赘婿', label: '战神赘婿' },
      { value: '都市种田', label: '都市种田' },
      { value: '传统玄幻', label: '传统玄幻' },
      { value: '历史脑洞', label: '历史脑洞' },
      { value: '悬疑脑洞', label: '悬疑脑洞' },
      { value: '都市脑洞', label: '都市脑洞' },
      { value: '悬疑灵异', label: '悬疑灵异' },
      { value: '抗战谍战', label: '抗战谍战' },
      { value: '游戏体育', label: '游戏体育' },
      { value: '动漫衍生', label: '动漫衍生' },
      { value: '男频衍生', label: '男频衍生' }
    ]
  },
  {
    value: '女频',
    label: '女频',
    children: [
      { value: '古风言情', label: '古风言情' },
      { value: '科幻末世', label: '科幻末世' },
      { value: '游戏体育', label: '游戏体育' },
      { value: '女频衍生', label: '女频衍生' },
      { value: '玄幻言情', label: '玄幻言情' },
      { value: '种田', label: '种田' },
      { value: '年代', label: '年代' },
      { value: '现言脑洞', label: '现言脑洞' },
      { value: '宫斗宅斗', label: '宫斗宅斗' },
      { value: '悬疑脑洞', label: '悬疑脑洞' },
      { value: '古言脑洞', label: '古言脑洞' },
      { value: '快穿', label: '快穿' },
      { value: '青春甜宠', label: '青春甜宠' },
      { value: '星光璀璨', label: '星光璀璨' },
      { value: '女频悬疑', label: '女频悬疑' },
      { value: '职场婚恋', label: '职场婚恋' },
      { value: '豪门总裁', label: '豪门总裁' },
      { value: '民国言情', label: '民国言情' }
    ]
  }
]

// 表单验证规则
const dialogFormRules: FormRules = {
  label: [
    { required: true, message: '请输入节点名称', trigger: 'blur' },
    { min: 1, max: 50, message: '长度在 1 到 50 个字符', trigger: 'blur' }
  ],
  target_word_count: [
    { 
      validator: (rule, value, callback) => {
        if (value !== undefined && value !== null && value < 0) {
          callback(new Error('目标字数不能为负数'))
        } else {
          callback()
        }
      },
      trigger: 'blur'
    }
  ]
}

// ======================================================================
// 核心业务逻辑
// ======================================================================

/**
 * 加载书籍数据并构建树形结构
 */
const loadBooks = async (): Promise<void> => {
  loading.value = true
  
  try {
    const books = await window.electronAPI.getBooks()
    booksTree.value = await Promise.all(books.map(async (book: Book) => ({
      id: book.id,
      label: book.name,
      type: 'book' as const,
      data: book,
      children: [
        {
          id: `outline-${book.id}`,
          label: '📋 故事大纲',
          type: 'outline' as const,
        },
        {
          id: `chapter_outlines-${book.id}`,
          label: '📑 章节大纲',
          type: 'chapter_outlines' as const,
        },
        {
          id: `chars-${book.id}`,
          label: '👥 人物角色',
          type: 'characters' as const
        },
        {
          id: `chapters-${book.id}`,
          label: '📚 章节目录',
          type: 'chapters' as const
        },
        {
          id: `stats-${book.id}`,
          label: '📊 当前进度',
          type: 'progress' as const,
          count: book.current_progress || 0,
          data: { progress: book.current_progress || 0 }
        },
      ]
    })))
  } catch (error) {
    console.error('加载书籍失败:', error)
    ElMessage.error('加载书籍列表失败，请重试')
  } finally {
    loading.value = false
  }
}

/**
 * 处理节点点击事件
 */
const handleNodeClick = (data: TreeNode): void => {
  emit('node-click', data)
}

/**
 * 处理树节点过滤
 */
const filterNode = (value: string, data: any): boolean => {
  if (!value) return true
  return data.label?.toLowerCase().includes(value.toLowerCase()) || false
}

// ======================================================================
// 右键菜单处理
// ======================================================================

/**
 * 处理右键点击事件
 */
const handleRightClick = (event: Event, data: any): void => {
  event.preventDefault()
  event.stopPropagation()
  
  // 只对书籍类型节点显示右键菜单
  if (data.type !== 'book') {
    return
  }

  selectedNode.value = data
  // 完整设置表单数据
  dialogForm.value = {
    id: data.id,
    label: data.label,
    type: data.type,
    target_word_count: data.data?.target_word_count || 0,
    genre: data.data?.genre || ''
  }
  
  // 解析并设置分类选择器的值
  if (data.data?.genre) {
    const genreParts = data.data.genre.split(',')
    if (genreParts.length >= 2) {
      genreCascaderValue.value = [genreParts[0], genreParts[1]]
    } else if (genreParts.length === 1) {
      genreCascaderValue.value = [genreParts[0]]
    }
  } else {
    genreCascaderValue.value = []
  }
  
  // 定位并显示右键菜单
  contextMenuStyle.value = {
    top: `${(event as MouseEvent).clientY}px`,
    left: `${(event as MouseEvent).clientX}px`
  }
  
  contextMenuVisible.value = true
  
  // 点击页面其他位置关闭菜单
  const closeMenu = () => {
    contextMenuVisible.value = false
    document.removeEventListener('click', closeMenu)
  }
  
  setTimeout(() => {
    document.addEventListener('click', closeMenu)
  }, 0)
}

/**
 * 处理编辑菜单项点击
 */
const handleMenuEdit = (): void => {
  contextMenuVisible.value = false
  dialogTitle.value = '编辑书籍'
  dialogVisible.value = true
}

/**
 * 处理删除菜单项点击
 */
const handleMenuDelete = async (): Promise<void> => {
  const currentNode = selectedNode.value
  contextMenuVisible.value = false
  
  if (!currentNode) return
  
  try {
    await ElMessageBox.confirm(
      `确定要删除 "${currentNode.label}" 吗？此操作不可恢复。`,
      '删除确认',
      {
        confirmButtonText: '确定',
        cancelButtonText: '取消',
        type: 'warning',
        confirmButtonClass: 'delete-confirm-button'
      }
    )

    if (currentNode.type === 'book') {
      const bookId = currentNode.id as number
      const success = await window.electronAPI.deleteBook(bookId)
      
      if (success) {
        await loadBooks()
        ElMessage.success('书籍删除成功')
      } else {
        ElMessage.error('书籍删除失败')
      }
    } else {
      ElMessage.warning('该类型节点暂不支持删除')
    }
  } catch (error) {
    if (error !== 'cancel') {
      console.error('删除失败:', error)
    }
  }
}

/**
 * 处理导出菜单项点击
 */
const handleMenuExport = async (): Promise<void> => {
  const currentNode = selectedNode.value
  contextMenuVisible.value = false
  
  if (!currentNode) {
    ElMessage.warning('请选择要导出的书籍')
    return
  }

  try {
    const exportPath = await window.electronAPI.getUserDocumentsPath()
    const bookId = currentNode.id as number
    
    const exportResult = await window.electronAPI.exportBook(bookId, exportPath)
    
    if (exportResult.success) {
      ElMessage.success(`书籍导出成功！导出路径：${exportResult.path}`)
    } else {
      ElMessage.error(`导出失败：${exportResult.error}`)
    }
  } catch (error) {
    console.error('导出失败:', error)
    ElMessage.error('导出功能暂时不可用')
  }
}

// ======================================================================
// 对话框处理
// ======================================================================

/**
 * 处理创建书籍按钮点击
 */
const handleCreateBook = async (): Promise<void> => {
  // 重置表单数据
  dialogForm.value = {
    id: 0,
    label: '',
    type: 'book',
    genre: '',
    target_word_count: 0
  }
  genreCascaderValue.value = []
  dialogTitle.value = '新建书籍'
  dialogVisible.value = true
}

/**
 * 处理对话框提交
 */
const handleDialogSubmit = async () => {
  if (!formRef.value) return
  
  await formRef.value.validate(async (valid) => {
    if (valid) {
      isSubmitting.value = true
      
      try {
        // 转换分类数据格式
        let genreString = ''
        if (genreCascaderValue.value && genreCascaderValue.value.length >= 2) {
          genreString = `${genreCascaderValue.value[0]},${genreCascaderValue.value[1]}`
        } else if (genreCascaderValue.value && genreCascaderValue.value.length === 1) {
          genreString = genreCascaderValue.value[0]
        }
        
        // 根据ID判断是创建还是更新操作
        if (dialogForm.value.id === 0) {
          // 创建新书籍
          const newBookId = await window.electronAPI.createBook({
            name: dialogForm.value.label,
            description: '新创建的书籍',
            genre: genreString || '小说',
            target_word_count: dialogForm.value.target_word_count || 0,
            current_progress: 0
          })

          if (newBookId > 0) {
            ElMessage.success('书籍创建成功')
            dialogVisible.value = false
            await loadBooks()
          } else {
            ElMessage.error('书籍创建失败')
          }
        } else {
          // 更新现有书籍
          const updates: any = {
            name: dialogForm.value.label
          }
          
          if (genreString) {
            updates.genre = genreString
          }
          
          if (dialogForm.value.target_word_count !== undefined && dialogForm.value.target_word_count !== null) {
            updates.target_word_count = dialogForm.value.target_word_count
          }
          
          const success = await window.electronAPI.updateBook(
            dialogForm.value.id as number,
            updates
          )
          
          if (success) {
            ElMessage.success('书籍更新成功')
            dialogVisible.value = false
            await loadBooks()
          } else {
            ElMessage.error('书籍更新失败')
          }
        }
      } catch (error) {
        console.error('书籍操作失败:', error)
        ElMessage.error(dialogForm.value.id === 0 ? '创建书籍失败' : '更新书籍失败')
      } finally {
        isSubmitting.value = false
      }
    }
  })
}

/**
 * 处理对话框关闭确认
 */
const handleDialogClose = (done: () => void): void => {
  ElMessageBox.confirm('确定要放弃修改吗？', '提示', {
    confirmButtonText: '确定',
    cancelButtonText: '取消',
    type: 'warning'
  }).then(() => {
    done()
  }).catch(() => {
    // 取消关闭
  })
}

// ======================================================================
// 生命周期和监听器
// ======================================================================

onMounted(async () => {
  await loadBooks()
})

// 右键菜单状态监听
watch(contextMenuVisible, (visible) => {
  if (!visible) {
    selectedNode.value = null
  }
})

// 折叠状态监听
watch(() => props.collapsed, (collapsed) => {
  if (!collapsed) {
    loadBooks()
  }
}, { immediate: true })
</script>

<style scoped lang="scss">
// ======================================================================
// 样式导入
// ======================================================================

@use '../../assets/styles/variables' as *;
@use '../../assets/styles/mixins' as *;

// ======================================================================
// 布局样式
// ======================================================================

.sidebar {
  height: 100%;
  overflow-y: auto;
  background-color: $bg-color;
  border-right: 1px solid $border-color;
}

.book-card {
  height: 100%;
  display: flex;
  flex-direction: column;
  border: none;
  border-radius: 0;
  background-color: white;
  
  :deep(.el-card__header) {
    padding: $spacing-md $spacing-lg;
    background-color: $bg-color-light;
    border-bottom: 1px solid $border-color-light;
  }
  
  :deep(.el-card__body) {
    flex: 1;
    overflow-y: auto;
    padding: $spacing-md;
  }
}

.card-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  
  .card-title {
    font-size: 18px;
    font-weight: 600;
    color: $text-primary;
  }
}

.book-list {
  flex: 1;
  overflow-y: auto;
  padding-right: 4px;
  
  .el-tree {
    height: 100%;
    
    :deep(.el-tree-node__content) {
      height: 36px;
    }
  }
  
  .empty-state {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    height: 200px;
    
    :deep(.el-empty__description) {
      margin-top: 8px;
      color: $text-secondary;
    }
  }
  
  .el-button {
    width: 100%;
    margin-top: $spacing-md;
  }
}

// ======================================================================
// 树节点样式
// ======================================================================

.custom-tree-node {
  display: flex;
  align-items: center;
  width: 100%;
  padding: 8px 12px;
  border-radius: $border-radius-sm;
  cursor: pointer;
  transition: background-color 0.3s;
  
  .node-label {
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    max-width: 200px;
    
    &.node-type-book {
      font-weight: 600;
      color: $primary-color;
    }
    
    &.node-type-outline {
      color: $success-color;
    }
    
    &.node-type-chapter_outlines {
      color: #9966cc;
    }
    
    &.node-type-characters {
      color: $warning-color;
    }
    
    &.node-type-chapters {
      color: $text-secondary;
    }
    
    &.node-type-progress {
      color: $danger-color;
      font-weight: 500;
    }
  }
  
  .node-count {
    background-color: $primary-color;
    color: white;
    font-size: 11px;
    font-weight: bold;
    padding: 2px 6px;
    border-radius: 10px;
    margin-left: $spacing-sm;
    min-width: 20px;
    text-align: center;
  }
}

// ======================================================================
// 右键菜单样式
// ======================================================================

.context-menu {
  position: fixed;
  z-index: 1000;
  background: white;
  border: 1px solid $border-color-light;
  border-radius: $border-radius-sm;
  min-width: 160px;
  
  .context-menu-item {
    display: flex;
    align-items: center;
    padding: $spacing-sm $spacing-md;
    cursor: pointer;
    transition: background-color 0.3s;
    font-size: 14px;
    
    .el-icon {
      margin-right: $spacing-sm;
      font-size: 16px;
      color: $text-secondary;
    }
    
    span {
      color: $text-primary;
    }
    
    &:hover {
      background-color: $bg-color-light;
    }
  }
  
  .menu-divider {
    margin: 4px 0;
  }
}

// ======================================================================
// 对话框样式
// ======================================================================

.dialog-footer {
  display: flex;
  justify-content: flex-end;
  gap: $spacing-sm;
  margin-top: $spacing-lg;
}

// ======================================================================
// 响应式样式
// ======================================================================

@media (max-width: 768px) {
  .sidebar {
    width: 180px !important;
  }
  
  .custom-tree-node {
    padding: 6px 8px;
    
    .node-label {
      max-width: 140px;
    }
  }
}
</style>