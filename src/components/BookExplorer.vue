<template>
  <el-aside width="300px" class="sidebar">
    <el-card class="book-card">
      <template #header>
        <div class="card-header">
          <span class="card-title">📚 我的书籍</span>
          <el-button 
            :icon="Plus" 
            size="small" 
            @click="handlecreateBook" 
            title="新建书籍"
          />
        </div>
      </template>
      
      <div class="book-list">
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
        
        <el-empty v-else description="暂无书籍" class="empty-state">
          <el-button type="primary" @click="handlecreateBook" size="small">
            创建第一本书
          </el-button>
        </el-empty>
      </div>
    </el-card>
  </el-aside>
  
  <!-- 右键菜单 -->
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
      label-width="80px"
    >
      <el-form-item label="名称" prop="label">
        <el-input 
          v-model="dialogForm.label" 
          placeholder="请输入节点名称"
          maxlength="50"
          show-word-limit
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
    ref="contextMenuRef"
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
    <div class="context-menu-item" @click="handleMenuGeneratePrompt">
      <el-icon><MagicStick /></el-icon>
      <span>生成 Prompt</span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, watch } from 'vue'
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
  ElIcon
} from 'element-plus'
import { 
  Plus, 
  Edit, 
  Delete, 
  Download, 
  MagicStick 
} from '@element-plus/icons-vue'
import type { FormInstance, FormRules } from 'element-plus'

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
}

const emit = defineEmits<{
  'node-click': [data: TreeNode]
}>()

// 响应式状态
const booksTree = ref<TreeNode[]>([])
const loading = ref<boolean>(true)
const dialogVisible = ref<boolean>(false)
const dialogTitle = ref<string>('编辑节点')
const isSubmitting = ref<boolean>(false)
const formRef = ref<FormInstance>()

// 右键菜单相关
const contextMenuVisible = ref<boolean>(false)
const contextMenuStyle = ref({
  top: '0px',
  left: '0px'
})
const selectedNode = ref<TreeNode | null>(null)

// 对话框表单
const dialogForm = ref<DialogForm>({
  id: 0,
  label: '',
  type: ''
})

const dialogFormRules: FormRules = {
  label: [
    { required: true, message: '请输入节点名称', trigger: 'blur' },
    { min: 1, max: 50, message: '长度在 1 到 50 个字符', trigger: 'blur' }
  ]
}

// 树配置
const treeProps = {
  children: 'children',
  label: 'label'
}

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
          type: 'characters' as const,
          children: []
        },
        {
          id: `chapters-${book.id}`,
          label: '📚 章节目录',
          type: 'chapters' as const,
          children: []
        },
        {
          id: `stats-${book.id}`,
          label: '📊 当前进度',
          type: 'progress' as const,
          count: book.current_progress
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

const handlecreateBook = async (): Promise<void> => {
  try {
    const { value: bookName } = await ElMessageBox.prompt(
      '请输入书籍名称',
      '新建书籍',
      {
        confirmButtonText: '确定',
        cancelButtonText: '取消',
        inputPattern: /\S+/,
        inputErrorMessage: '书籍名称不能为空'
      }
    )

    const newBookId = await window.electronAPI.createBook({
      name: bookName,
      description: '新创建的书籍',
      genre: '小说',
      target_word_count: 0,
      current_progress: 0
    })

    await loadBooks()
    ElMessage.success('书籍创建成功！')
  } catch (error) {
    if (error !== 'cancel') {
      console.error('创建书籍失败:', error)
      ElMessage.error('创建书籍失败')
    }
  }
}

const handleRightClick = (event: MouseEvent, data: TreeNode): void => {
  event.preventDefault()
  event.stopPropagation()
  
  selectedNode.value = data
  dialogForm.value = {
    id: data.id,
    label: data.label,
    type: data.type
  }
  
  contextMenuStyle.value = {
    top: `${event.clientY}px`,
    left: `${event.clientX}px`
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

const handleNodeClick = (data: TreeNode): void => {
  emit('node-click', data)
}

const handleMenuEdit = (): void => {
  contextMenuVisible.value = false
  dialogTitle.value = `编辑${getNodeTypeName(selectedNode.value?.type)}`
  dialogVisible.value = true
}

const handleMenuDelete = async (): Promise<void> => {
  contextMenuVisible.value = false
  
  if (!selectedNode.value) return
  
  try {
    await ElMessageBox.confirm(
      `确定要删除 "${selectedNode.value.label}" 吗？此操作不可恢复。`,
      '删除确认',
      {
        confirmButtonText: '确定',
        cancelButtonText: '取消',
        type: 'warning',
        confirmButtonClass: 'delete-confirm-button'
      }
    )

    if (selectedNode.value.type === 'book') {
      const bookId = selectedNode.value.id as number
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

const handleMenuExport = (): void => {
  contextMenuVisible.value = false
  ElMessage.info('导出功能开发中...')
}

const handleMenuGeneratePrompt = (): void => {
  contextMenuVisible.value = false
  ElMessage.info('Prompt 生成功能开发中...')
}

const handleDialogSubmit = async (): Promise<void> => {
  if (!formRef.value) return
  
  try {
    await formRef.value.validate()
    isSubmitting.value = true
    
    if (dialogForm.value.type === 'book') {
      const success = await window.electronAPI.updateBook(
        dialogForm.value.id as number, 
        { name: dialogForm.value.label }
      )
      
      if (success) {
        await loadBooks()
        ElMessage.success('更新成功')
        dialogVisible.value = false
      } else {
        ElMessage.error('更新失败')
      }
    } else {
      // 更新其他类型节点
      updateTreeNode(booksTree.value, dialogForm.value)
      ElMessage.success('更新成功')
      dialogVisible.value = false
    }
  } catch (error) {
    console.error('表单验证或提交失败:', error)
  } finally {
    isSubmitting.value = false
  }
}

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

const updateTreeNode = (nodes: TreeNode[], formData: DialogForm): boolean => {
  for (const node of nodes) {
    if (node.id === formData.id) {
      node.label = formData.label
      return true
    }
    if (node.children) {
      if (updateTreeNode(node.children, formData)) {
        return true
      }
    }
  }
  return false
}

const getNodeTypeName = (type?: string): string => {
  const typeMap: Record<string, string> = {
    book: '书籍',
    outline: '大纲',
    chapter_outlines: '章节大纲',
    characters: '角色库',
    chapters: '章节',
    progress: '进度'
  }
  return typeMap[type || ''] || '节点'
}

const filterNode = (value: string, data: TreeNode): boolean => {
  if (!value) return true
  return data.label.toLowerCase().includes(value.toLowerCase())
}

onMounted(async () => {
  await loadBooks()
})

// 点击右键菜单外区域关闭菜单
watch(contextMenuVisible, (visible) => {
  if (!visible) {
    selectedNode.value = null
  }
})
</script>

<style scoped lang="scss">
.sidebar {
  height: 100%;
  background-color: #f5f7fa;
  border-right: 1px solid #e4e7ed;
}

.book-card {
  height: 100%;
  border: none;
  border-radius: 0;
  overflow: hidden;
  
  :deep(.el-card__body) {
    padding: 0;
    height: calc(100% - 60px);
  }
}

.card-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 0 20px;
}

.card-title {
  font-size: 16px;
  font-weight: 600;
  color: #303133;
}

.book-list {
  height: 100%;
  padding: 12px;
  overflow-y: auto;
}

.custom-tree-node {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  font-size: 14px;
  padding: 4px 0;
}

.node-label {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 200px;
  
  &.node-type-book {
    font-weight: 600;
    color: #409eff;
  }
  
  &.node-type-outline {
    color: #67c23a;
  }
  
  &.node-type-chapter_outlines {
    color: #9966cc;
  }
  
  &.node-type-characters {
    color: #e6a23c;
  }
  
  &.node-type-chapters {
    color: #909399;
  }
  
  &.node-type-progress {
    color: #f56c6c;
  }
}

.node-count {
  font-size: 12px;
  color: #909399;
  margin-left: 4px;
  flex-shrink: 0;
}

.empty-state {
  height: 300px;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
}

.context-menu {
  position: fixed;
  background: white;
  border: 1px solid #e4e7ed;
  border-radius: 4px;
  box-shadow: 0 2px 12px 0 rgba(0, 0, 0, 0.1);
  padding: 6px 0;
  z-index: 9999;
  min-width: 160px;
}

.context-menu-item {
  display: flex;
  align-items: center;
  padding: 8px 16px;
  cursor: pointer;
  transition: background-color 0.2s;
  
  &:hover {
    background-color: #f5f7fa;
  }
  
  .el-icon {
    margin-right: 8px;
    font-size: 16px;
  }
  
  span {
    font-size: 14px;
    color: #606266;
  }
}

.menu-divider {
  margin: 6px 0;
}

.dialog-footer {
  display: flex;
  justify-content: flex-end;
  gap: 12px;
}

:deep(.delete-confirm-button) {
  background-color: #f56c6c;
  border-color: #f56c6c;
  
  &:hover {
    background-color: #e65c5c;
    border-color: #e65c5c;
  }
}
</style>