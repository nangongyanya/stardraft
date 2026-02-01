<template>
  <el-aside width="200px" class="sidebar">
    <el-card class="book-card">
      <template #header>
        <div class="card-header">
          <span class="card-title">📚 我的书籍</span>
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
        </el-empty>
        <el-button type="primary" @click="handlecreateBook" size="small">
          创建书籍
        </el-button>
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
          placeholder="请输入书籍名称"
          maxlength="50"
          show-word-limit
        />
      </el-form-item>
      
      <el-form-item label="目标字数" prop="target_word_count">
        <el-input-number 
          v-model="dialogForm.target_word_count" 
          :min="1"
          placeholder="请输入目标字数（万字）"
          controls-position="right"
        />
      </el-form-item>
      
      <el-form-item label="书籍分类">
        <el-select 
          v-model="dialogForm.genre" 
          placeholder="请选择书籍分类"
          clearable
        >
          <el-option
            v-for="item in genreOptions"
            :key="item.value"
            :label="item.label"
            :value="item.value"
          />
        </el-select>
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
    <!-- <div class="context-menu-item" @click="handleMenuGeneratePrompt">
      <el-icon><MagicStick /></el-icon>
      <span>生成 Prompt</span>
    </div> -->
  </div>
</template>

<script setup lang="ts">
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
  ElSelect,
  ElOption,
  ElTooltip
} from 'element-plus'
import { 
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
  genre?: string
  target_word_count?: number
}

// ==================== Props ====================
interface Props {
  collapsed?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  collapsed: false
})

// ==================== Emit ====================
const emit = defineEmits<{
  (e: 'node-click', data: TreeNode): void
}>()

// ==================== 响应式状态 ====================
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

// 折叠状态下的快捷项目
const collapsedItems = computed(() => [
  { type: 'book', label: '新建书籍', icon: 'Collection' },
  { type: 'outline', label: '故事大纲', icon: 'Tickets' },
  { type: 'characters', label: '角色库', icon: 'User' },
  { type: 'chapters', label: '章节目录', icon: 'Notebook' },
  { type: 'progress', label: '写作进度', icon: 'DataAnalysis' }
])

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

// 书籍分类选项
const genreOptions = [
  // 主流大类
  { value: '玄幻', label: '玄幻' },
  { value: '仙侠', label: '仙侠' },
  { value: '奇幻', label: '奇幻' },
  { value: '科幻', label: '科幻' },
  { value: '都市', label: '都市' },
  { value: '现实', label: '现实' },
  { value: '历史', label: '历史' },
  { value: '军事', label: '军事' },
  { value: '游戏', label: '游戏' },
  { value: '体育', label: '体育' },
  { value: '悬疑', label: '悬疑' },
  { value: '灵异', label: '灵异' },
  
  // 言情相关分类（尤其在女频平台常见）
  { value: '现言', label: '现代言情' },
  { value: '古言', label: '古代言情' },
  { value: '幻言', label: '幻想言情' },
  { value: '青春', label: '青春文学' },
  { value: '纯爱', label: '纯爱/耽美' },
  { value: '百合', label: '百合' },
  
  // 轻小说与二次元
  { value: '轻小说', label: '轻小说' },
  { value: '二次元', label: '二次元' },
  { value: '同人', label: '同人衍生' },
  
  // 细分热门类型
  { value: '系统', label: '系统流' },
  { value: '无限', label: '无限流' },
  { value: '重生', label: '重生' },
  { value: '穿越', label: '穿越' },
  { value: '穿书', label: '穿书' },
  { value: '快穿', label: '快穿' },
  { value: '年代', label: '年代文' },
  { value: '种田', label: '种田文' },
  { value: '星际', label: '星际未来' },
  { value: '末世', label: '末世废土' },
  { value: '西幻', label: '西方奇幻' },
  { value: '克苏鲁', label: '克苏鲁' },
  { value: '蒸汽朋克', label: '蒸汽朋克' },
  { value: '赛博朋克', label: '赛博朋克' },
  
  // 题材混搭类型
  { value: '都市异能', label: '都市异能' },
  { value: '历史架空', label: '历史架空' },
  { value: '玄幻言情', label: '玄幻言情' },
  { value: '科幻修真', label: '科幻修真' },
  { value: '游戏异界', label: '游戏异界' },
  
  // 传统文学分类
  { value: '武侠', label: '武侠' },
  { value: '职场', label: '职场商战' },
  { value: '家庭', label: '家庭伦理' },
  { value: '乡土', label: '乡土农村' },
  { value: '官场', label: '官场沉浮' },
  
  // 短篇类型
  { value: '短篇', label: '短篇小说' },
  { value: '微小说', label: '微小说' },
  { value: '故事', label: '故事汇' },
  
  // 其他
  { value: '诸天', label: '诸天万界' },
  { value: '无敌', label: '无敌流' },
  { value: '迪化', label: '迪化流' },
  { value: '聊天群', label: '聊天群' },
  { value: '末世囤货', label: '末世囤货' },
  { value: '马甲', label: '马甲文' },
  { value: '群像', label: '群像文' },
  { value: '治愈', label: '治愈系' },
  { value: '反套路', label: '反套路' },
  { value: '其他', label: '其他' }
];

// 树配置
const treeProps = {
  children: 'children',
  label: 'label'
}

const filterNode = (value: string, data: any): boolean => {
  if (!value) return true
  return data.label?.toLowerCase().includes(value.toLowerCase()) || false
}

const handleRightClick = (event: Event, data: any, node: any): void => {
  event.preventDefault()
  event.stopPropagation()
  
  // 只对书籍类型节点显示右键菜单
  if (data.type !== 'book') {
    return
  }

  selectedNode.value = data
  dialogForm.value = {
    id: data.id,
    label: data.label,
    type: data.type
  }
  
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
 * 处理节点点击事件
 */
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

const handlecreateBook = async (): Promise<void> => {
  // 重置表单
  dialogForm.value = {
    id: 0,
    label: '',
    type: 'book',
    genre: '小说',
    target_word_count: 0
  }
  dialogTitle.value = '新建书籍'
  dialogVisible.value = true
}

const handleDialogSubmit = async () => {
  if (!formRef.value) return
  
  await formRef.value.validate(async (valid) => {
    if (valid) {
      isSubmitting.value = true
      
      try {
        const newBookId = await window.electronAPI.createBook({
          name: dialogForm.value.label,
          description: '新创建的书籍',
          genre: dialogForm.value.genre || '小说',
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
      } catch (error) {
        console.error('创建书籍失败:', error)
        ElMessage.error('创建书籍失败')
      } finally {
        isSubmitting.value = false
      }
    }
  })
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
    book: '书籍信息',
    outline: '故事大纲',
    chapter_outlines: '章节大纲',
    characters: '人物角色',
    chapters: '章节目录',
    progress: '当前进度'
  }
  return typeMap[type || ''] || '节点'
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
          count: book.current_progress || 0, // 这里正确设置 count 属性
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

onMounted(async () => {
  await loadBooks()
})

// 点击右键菜单外区域关闭菜单
watch(contextMenuVisible, (visible) => {
  if (!visible) {
    selectedNode.value = null
  }
})

// 监听折叠状态变化
watch(() => props.collapsed, (collapsed) => {
  if (!collapsed) {
    loadBooks()
  }
}, { immediate: true })
</script>

<style scoped lang="scss">
@use "sass:color";
@import '../../assets/styles/variables';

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

.custom-tree-node {
  display: flex;
  align-items: center;
  width: 100%;
  padding: 8px 12px;
  border-radius: $border-radius-sm;
  cursor: pointer;
  transition: background-color 0.3s;
  
  &:hover {
    background-color: color.adjust($primary-color, $lightness: 96%);
  }
  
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

.context-menu {
  position: fixed;
  z-index: 1000;
  background: white;
  border: 1px solid $border-color-light;
  border-radius: $border-radius-sm;
  box-shadow: $box-shadow-hover;
  min-width: 160px;
  
  .context-menu-item {
    display: flex;
    align-items: center;
    padding: $spacing-sm $spacing-md;
    cursor: pointer;
    transition: background-color 0.3s;
    font-size: 14px;
    
    &:hover {
      background-color: $bg-color-light;
    }
    
    .el-icon {
      margin-right: $spacing-sm;
      font-size: 16px;
      color: $text-secondary;
    }
    
    span {
      color: $text-primary;
    }
  }
  
  .menu-divider {
    margin: 4px 0;
  }
}

.dialog-footer {
  display: flex;
  justify-content: flex-end;
  gap: $spacing-sm;
  margin-top: $spacing-lg;
}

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