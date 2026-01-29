<template>
  <el-aside width="300px" class="sidebar">
    <el-card class="project-card">
      <template #header>
        <div class="card-header">
          <span>📚 我的书籍</span>
          <el-button :icon="Plus" size="small" @click="createNewBook" />
        </div>
      </template>
      <div class="project-list">
        <el-tree
          :data="booksTree"
          node-key="id"
          default-expand-all
          :expand-on-click-node="false"
          @node-contextmenu="handleRightClick"
          @node-click="handleNodeClick"
        >
          <template #default="{ node, data }">
            <span class="custom-tree-node">
              <span>{{ node.label }}</span>
            </span>
          </template>
        </el-tree>
      </div>
    </el-card>
  </el-aside>
  
  <!-- 右键菜单 -->
  <el-popover
    ref="contextMenuRef"
    placement="bottom-start"
    trigger="manual"
    v-model:visible="menuVisible"
    :virtual-ref="rightClickedNode"
  >
    <div class="context-menu-buttons">
      <el-button class="context-menu-btn edit-btn" link @click="editNode">
        编辑
      </el-button>
      <el-button class="context-menu-btn delete-btn" link @click="deleteNode">
        删除
      </el-button>
      <el-button class="context-menu-btn export-btn" link @click="exportNode">
        导出
      </el-button>
      <el-button class="context-menu-btn prompt-btn" link @click="generatePromptFromNode">
        生成 Prompt
      </el-button>
    </div>
  </el-popover>
  
  <!-- 编辑节点对话框 -->
  <el-dialog
    v-model="editingDialogVisible"
    title="编辑节点"
    width="30%"
  >
    <el-form :model="editingNodeForm">
      <el-form-item label="名称">
        <el-input v-model="editingNodeForm.label" />
      </el-form-item>
    </el-form>
    <template #footer>
      <span class="dialog-footer">
        <el-button @click="editingDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="confirmEditNode">确认</el-button>
      </span>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { ref, onMounted, defineEmits } from 'vue'
import { 
  ElAside, ElCard, ElTree, ElButton, ElPopover, 
  ElDialog, ElForm, ElFormItem, ElInput, 
  ElMessage, ElMessageBox
} from 'element-plus'
import { Plus } from '@element-plus/icons-vue'

// 定义事件
const emit = defineEmits(['node-click'])

// 数据定义
const booksTree = ref<any[]>([])
const menuVisible = ref(false)
const rightClickedNode = ref<HTMLElement | null>(null)
const editingDialogVisible = ref(false)
const editingNodeForm = ref({
  id: 0,
  label: '',
  type: ''
})

// 初始化数据
onMounted(async () => {
  try {
    const books = await window.electronAPI.getBooks();
    booksTree.value = books.map((book: any) => ({
      id: book.id,
      label: book.name,
      type: 'book',
      children: [
        {
          id: `outline-${book.id}`,
          label: '📋 故事大纲（全局）',
          type: 'outline',
        },
        {
          id: `chars-${book.id}`,
          label: '👥 人物卡（角色库）',
          type: 'characters',
          children: [], // 将动态加载
        },
        {
          id: `chapters-${book.id}`,
          label: '📚 章节目录',
          type: 'chapters',
          children: [], // 将动态加载
        },
        {
          id: `stats-${book.id}`,
          label: '📊 当前进度（自动统计）',
          type: 'progress',
        },
      ]
    }));
  } catch (error) {
    console.error('Failed to load books:', error);
  }
})

// 创建新书籍
const createNewBook = async () => {
  try {
    const bookName = await ElMessageBox.prompt('请输入书籍名称', '新建书籍', {
      confirmButtonText: '确定',
      cancelButtonText: '取消',
      inputValidator: (value) => !!value,
      inputErrorMessage: '书籍名称不能为空'
    })

    const newBookId = await window.electronAPI.createBook({
      name: bookName.value,
      description: '新书籍',
      genre: '小说',
      target_word_count: 0,
      current_progress: 0
    })

    // 添加到树中
    booksTree.value.push({
      id: newBookId,
      label: bookName.value,
        
      children: [
        {
          id: `outline-${newBookId}`,
          label: '📋 故事大纲（全局）',
          type: 'outline',
        },
        {
          id: `chars-${newBookId}`,
          label: '👥 人物卡（角色库）',
          type: 'characters',
          children: []
        },
        {
          id: `chapters-${newBookId}`,
          label: '📚 章节目录',
          type: 'chapters',
          children: []
        },
        {
          id: `stats-${newBookId}`,
          label: '📊 当前进度（自动统计）',
          type: 'progress',
        },
      ]
    })

    ElMessage.success('书籍创建成功！')
  } catch (error) {
    if (error !== 'cancel') {
      console.error('Failed to create book:', error)
      ElMessage.error('创建书籍失败')
    }
  }
}

// 右键菜单事件
const handleRightClick = (event: Event, data: any, node: any) => {
  event.preventDefault()
  rightClickedNode.value = event.target as HTMLElement
  menuVisible.value = true
  
  // 更新编辑表单
  editingNodeForm.value = {
    id: data.id,
    label: data.label,
    type: data.type
  }
}

// 节点点击事件
const handleNodeClick = async (data: any, node: any) => {
  emit('node-click', data)
}

// 编辑节点
const editNode = () => {
  editingDialogVisible.value = true
  menuVisible.value = false
}

// 确认编辑节点
const confirmEditNode = async () => {
  // 更新节点数据
  const findAndUpdateNode = (nodes: any[]) => {
    for (const node of nodes) {
      if (node.id === editingNodeForm.value.id) {
        node.label = editingNodeForm.value.label
        break
      }
      if (node.children) {
        findAndUpdateNode(node.children)
      }
    }
  }
  
  findAndUpdateNode(booksTree.value)
  
  // 如果是书籍类型，更新数据库
  if (editingNodeForm.value.type === 'book') {
    try {
      await window.electronAPI.updateBook(editingNodeForm.value.id, {
        name: editingNodeForm.value.label
      })
      ElMessage.success('书籍名称更新成功')
    } catch (error) {
      console.error('Failed to update book:', error)
      ElMessage.error('更新书籍失败')
    }
  }
  
  editingDialogVisible.value = false
}

// 删除节点
const deleteNode = async () => {
  try {
    await ElMessageBox.confirm(
      `确定要删除 "${editingNodeForm.value.label}" 吗？`,
      '删除确认',
      {
        confirmButtonText: '确定',
        cancelButtonText: '取消',
        type: 'warning'
      }
    )

    // 根据节点类型执行不同的删除操作
    if (editingNodeForm.value.type === 'book') {
      // 删除书籍
      const success = await window.electronAPI.deleteBook(editingNodeForm.value.id)
      if (success) {
        // 从树中移除
        const index = booksTree.value.findIndex(b => b.id === editingNodeForm.value.id)
        if (index !== -1) {
          booksTree.value.splice(index, 1)
        }
        ElMessage.success('书籍删除成功')
      } else {
        ElMessage.error('书籍删除失败')
      }
    }
  } catch (error) {
    if (error !== 'cancel') {
      console.error('Failed to delete node:', error)
      ElMessage.error('删除失败')
    }
  }

  menuVisible.value = false
}

// 导出节点
const exportNode = () => {
  ElMessage.info('导出功能开发中...')
  menuVisible.value = false
}

// 从节点生成Prompt
const generatePromptFromNode = () => {
  ElMessage.info('从节点生成Prompt功能开发中...')
  menuVisible.value = false
}
</script>

<style scoped>
.sidebar {
  background-color: #f2f3f5;
  border-right: 1px solid #dcdfe6;
  height: 100%;
  overflow-y: auto;
}

.project-card {
  height: 100%;
  border: none;
  border-radius: 0;
  overflow-y: auto;
}

.custom-tree-node {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 14px;
  padding-right: 8px;
}

.card-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

/* 右键菜单按钮样式 */
.context-menu-buttons {
  display: flex;
  flex-direction: column;
}

/* 为每个按钮定义样式，使用更高特异性的选择器 */
.context-menu-buttons :deep(.el-button) {
  text-align: left;
  margin: 2px 0;
  padding: 8px 16px !important;
  border-radius: 4px;
  width: 100%;
  justify-content: flex-start;
  transition: all 0.2s ease-in-out;
}

.context-menu-buttons :deep(.el-button:hover) {
  background-color: #f5f5f5;
}

.context-menu-buttons :deep(.el-button.edit-btn) {
  color: #409eff !important; /* 蓝色 */
}

.context-menu-buttons :deep(.el-button.delete-btn) {
  color: #f56c6c !important; /* 红色 */
}

.context-menu-buttons :deep(.el-button.export-btn) {
  color: #67c23a !important; /* 绿色 */
}

.context-menu-buttons :deep(.el-button.prompt-btn) {
  color: #e6a23c !important; /* 橙色 */
}
</style>