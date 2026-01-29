<template>
  <div class="common-layout">
    <el-container class="layout-container">
      <el-container class="main-content">
        <!-- 左侧：小说书籍列表与内容树 -->
        <el-aside width="300px" class="sidebar">
          <el-card class="project-card">
            <template #header>
              <div class="card-header">
                <span>📚 我的书籍</span>
                <el-button :icon="Plus" size="small" circle @click="createNewBook" />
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
                    <span><i :class="getNodeIcon(data)" /> {{ node.label }}</span>
                  </span>
                </template>
              </el-tree>
            </div>
          </el-card>
        </el-aside>
        
        <!-- 中央：当前编辑内容 -->
        <el-main class="main-editor">
          <el-card class="editor-card">
            <template #header>
              <div class="editor-header">
                <span>{{ getEditorTitle() }} - {{ currentEditing || '请选择要编辑的内容' }}</span>
                <div>
                  <el-button 
                    v-if="showSaveButton()" 
                    type="primary" 
                    size="small" 
                    @click="saveCurrentNode"
                  >保存</el-button>
                  <el-button size="small" @click="exportCurrentNode">导出</el-button>
                </div>
              </div>
            </template>
            
            <div class="editor-container">
              <!-- 人物卡编辑器 -->
              <div v-if="currentNodeType === 'character'" class="character-editor">
                <CharacterCardEditor 
                  :character-data="currentCharacter" 
                  @update="updateCharacter" 
                />
              </div>
              
              <!-- 人物卡列表编辑器 -->
              <div v-else-if="currentNodeType === 'characters'" class="characters-list-editor">
                <h3>人物卡管理</h3>
                <el-button type="primary" @click="addNewCharacter">添加人物卡</el-button>
                
                <div class="characters-list">
                  <el-card 
                    v-for="character in charactersList" 
                    :key="character.id"
                    class="character-item"
                    @click="selectCharacter(character)"
                  >
                    <template #header>
                      <div class="character-header">
                        <span class="character-name">{{ character.name || '未命名角色' }}</span>
                        <div>
                          <el-button size="small" @click.stop="editCharacter(character)">编辑</el-button>
                          <el-button size="small" type="danger" @click.stop="deleteCharacterItem(character)">删除</el-button>
                        </div>
                      </div>
                    </template>
                    <p><strong>性别：</strong>{{ character.gender || '未设置' }}</p>
                    <p><strong>年龄：</strong>{{ character.age || '未设置' }}</p>
                    <p><strong>外貌：</strong>{{ character.appearance || '未设置' }}</p>
                    <p><strong>性格：</strong>{{ character.personality || '未设置' }}</p>
                  </el-card>
                </div>
              </div>
              
              <!-- 大纲编辑器 - 使用Markdown编辑器 -->
              <div v-else-if="['outline', 'chapter-outline'].includes(currentNodeType)" class="outline-editor-wrapper">
                <div class="editor-toolbar">
                  <el-button-group>
                    <el-button size="small" @click="insertTextAtCursor('# ', 'outline')">标题</el-button>
                    <el-button size="small" @click="insertTextAtCursor('**', 'outline')">粗体</el-button>
                    <el-button size="small" @click="insertTextAtCursor('*', 'outline')">斜体</el-button>
                    <el-button size="small" @click="insertTextAtCursor('> ', 'outline')">引用</el-button>
                    <el-button size="small" @click="insertTextAtCursor('``', 'outline')">代码</el-button>
                    <el-button size="small" @click="insertTextAtCursor('\n- ', 'outline')">列表</el-button>
                    <el-button size="small" @click="insertTextAtCursor('[', 'outline')">链接</el-button>
                    <el-button size="small" @click="insertTextAtCursor('![', 'outline')">图片</el-button>
                  </el-button-group>
                </div>
                <el-input 
                  v-model="outlineContent" 
                  type="textarea" 
                  :rows="15" 
                  :placeholder="outlinePlaceholder"
                  @input="onOutlineChange"
                />
              </div>
              
              <!-- 章节内容编辑器 -->
              <div v-else-if="currentNodeType === 'chapter'" class="chapter-editor">
                <el-tabs v-model="activeTab" type="border-card">
                  <el-tab-pane label="大纲编辑" name="outline">
                    <div class="outline-editor">
                      <div class="editor-toolbar">
                        <el-button-group>
                          <el-button size="small" @click="insertTextAtCursor('\n')">换行</el-button>
                          <el-button size="small" @click="insertTextAtCursor('\n# ')">标题</el-button>
                          <el-button size="small" @click="insertTextAtCursor('\n## ')">副标题</el-button>
                          <el-button size="small" @click="insertTextAtCursor('\n- ')">列表项</el-button>
                        </el-button-group>
                      </div>
                      <el-input 
                        v-model="outlineContent" 
                        type="textarea" 
                        :rows="15" 
                        :placeholder="outlinePlaceholder"
                        @input="onOutlineChange"
                      />
                    </div>
                  </el-tab-pane>
                  <el-tab-pane label="Markdown 编辑" name="markdown">
                    <div class="editor-toolbar">
                      <el-button-group>
                        <el-button size="small" @click="insertTextAtCursor('# ', 'outline')">标题</el-button>
                        <el-button size="small" @click="insertTextAtCursor('**', 'outline')">粗体</el-button>
                        <el-button size="small" @click="insertTextAtCursor('*', 'outline')">斜体</el-button>
                        <el-button size="small" @click="insertTextAtCursor('> ', 'outline')">引用</el-button>
                        <el-button size="small" @click="insertTextAtCursor('``', 'outline')">代码</el-button>
                        <el-button size="small" @click="insertTextAtCursor('\n- ', 'outline')">列表</el-button>
                        <el-button size="small" @click="insertTextAtCursor('[', 'outline')">链接</el-button>
                        <el-button size="small" @click="insertTextAtCursor('![', 'outline')">图片</el-button>
                      </el-button-group>
                    </div>
                    <el-input 
                      v-model="outlineContent" 
                      type="textarea" 
                      :rows="15" 
                      placeholder="在此输入 Markdown 内容..."
                      @input="onOutlineChange"
                    />
                  </el-tab-pane>
                </el-tabs>
              </div>
              
              <!-- 默认编辑器（其他节点类型） -->
              <div v-else class="default-editor">
                <p>该节点类型暂无专用编辑器</p>
                <p>节点类型: {{ currentNodeType }}</p>
                <p>节点ID: {{ currentNodeId }}</p>
              </div>
            </div>
          </el-card>
        </el-main>
        
        <!-- 右侧：AI Prompt 预览与生成 -->
        <el-aside width="350px" class="ai-panel">
          <el-card class="prompt-card">
            <template #header>
              <div class="card-header">
                <span>🤖 AI Prompt 生成器</span>
              </div>
            </template>
            
            <div class="ai-controls">
              <el-button type="primary" size="large" @click="generatePrompt" class="generate-btn">
                🚀 生成 Prompt
              </el-button>
              
              <el-divider>生成的 Prompt</el-divider>
              
              <div class="prompt-preview">
                <el-input
                  v-model="generatedPrompt"
                  type="textarea"
                  :rows="12"
                  readonly
                  placeholder="点击上方按钮生成 AI Prompt"
                />
              </div>
              
              <el-divider>操作历史</el-divider>
              
              <div class="history-list">
                <el-button 
                  v-for="(item, idx) in promptHistory" 
                  :key="idx"
                  size="small" 
                  @click="selectHistoryItem(item)"
                  style="display: block; margin-bottom: 8px; width: 100%; text-align: left;"
                >
                  {{ item.title }}
                </el-button>
              </div>
            </div>
          </el-card>
        </el-aside>
      </el-container>
    </el-container>
    
    <!-- 右键菜单 -->
    <el-popover
      ref="contextMenuRef"
      placement="bottom-start"
      trigger="manual"
      v-model:visible="menuVisible"
      :virtual-ref="rightClickedNode"
    >
      <el-button link @click="editNode">编辑</el-button>
      <el-button link @click="deleteNode">删除</el-button>
      <el-button link @click="exportNode">导出</el-button>
      <el-button link @click="generatePromptFromNode">生成 Prompt</el-button>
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
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, onMounted } from 'vue'
import { ElMessage, ElMessageBox, ElTree } from 'element-plus'
import { Plus } from '@element-plus/icons-vue'
import './styles/app.css'
import CharacterCardEditor from './components/CharacterCardEditor.vue'

// 当前编辑状态
const currentEditing = ref('')
const currentNodeId = ref('')
const currentNodeType = ref('')
const activeTab = ref('outline')
const outlineContent = ref('')
const markdownContent = ref('')
const generatedPrompt = ref('')
const menuVisible = ref(false)
const rightClickedNode = ref<HTMLElement | null>(null)
const editingDialogVisible = ref(false)
const editingNodeForm = ref({
  id: 0,
  label: '',
  type: ''
})
const currentNodeData = ref<any>(null)

// 大纲占位符
const outlinePlaceholder = ref('请输入内容...')

// 书籍树数据
const booksTree = ref<any[]>([])

// 历史记录
const promptHistory = ref([
  { id: 1, title: '第1章 Prompt', content: '...' },
  { id: 2, title: '人物卡 Prompt', content: '...' },
])

// 当前人物卡数据
const currentCharacter = ref({
  name: '',
  gender: '',
  age: null,
  appearance: '',
  personality: '',
  background: '',
  relationships: [],
  promptTemplate: ''
})

// 人物卡列表数据
const charactersList = ref([])

// 获取编辑器标题
const getEditorTitle = () => {
  switch(currentNodeType.value) {
    case 'character': return '👤 人物卡编辑'
    case 'characters': return '👥 人物卡列表'
    case 'outline': return '📋 全局大纲编辑'
    case 'chapter-outline': return '📝 章节细纲编辑'
    case 'chapter': return '📄 章节内容编辑'
    default: return '📝 编辑区域'
  }
}

// 是否显示保存按钮
const showSaveButton = () => {
  return ['character', 'outline', 'chapter-outline', 'chapter'].includes(currentNodeType.value);
}

// 初始化数据
onMounted(async () => {
  // 获取书籍列表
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
          children: [] // 将动态加载
        },
        {
          id: `chapters-${book.id}`,
          label: '📚 章节目录',
          type: 'chapters',
          children: [] // 将动态加载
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
    // 初始化默认数据
    booksTree.value = [
      {
        id: 1,
        label: '小说《星辰传说》',
        type: 'book',
        children: [
          {
            id: 2,
            label: '📁 分卷 1：序章之始',
            type: 'volume',
            children: [
              { id: 3, label: '📄 第1章：风起青萍', type: 'chapter' },
              { id: 4, label: '📄 第2章：暗流涌动', type: 'chapter' },
            ],
          },
          {
            id: 5,
            label: '📋 故事大纲（全局）',
            type: 'outline',
          },
          {
            id: 6,
            label: '📝 章节细纲（按章关联）',
            type: 'chapter-outline',
          },
          {
            id: 7,
            label: '👥 人物卡（角色库）',
            type: 'characters',
            children: [
              { id: 8, label: '👤 林风（主角）', type: 'character' },
              { id: 9, label: '👤 赵天宇（反派）', type: 'character' },
            ],
          },
          {
            id: 10,
            label: '📊 当前进度（自动统计）',
            type: 'progress',
          },
        ],
      },
    ];
  }
})

// 更新人物卡
const updateCharacter = (data: any) => {
  currentCharacter.value = data
}

// 获取节点图标
const getNodeIcon = (data: any) => {
  switch (data.type) {
    case 'book': return 'el-icon-folder'
    case 'volume': return 'el-icon-folder'
    case 'chapter': return 'el-icon-document'
    case 'outline': return 'el-icon-tickets'
    case 'chapter-outline': return 'el-icon-edit-outline'
    case 'characters': return 'el-icon-user'
    case 'character': return 'el-icon-user-filled'
    case 'progress': return 'el-icon-data-analysis'
    case 'chapters': return 'el-icon-notebook'
    default: return 'el-icon-folder'
  }
}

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
      type: 'book',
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
  currentNodeData.value = data
}

// 节点点击事件
const handleNodeClick = async (data: any, node: any) => {
  currentEditing.value = data.label
  currentNodeData.value = data
  currentNodeId.value = data.id
  currentNodeType.value = data.type

  // 根据节点类型加载相应内容
  switch(data.type) {
    case 'outline':
      // 尝试获取大纲内容
      try {
        const outline = await window.electronAPI.getOutlineByBookId(data.id.replace('outline-', ''))
        markdownContent.value = outline?.content || ''  // 修改：使用markdownContent而不是outlineContent
        outlinePlaceholder.value = '请输入全局故事大纲...'
        activeTab.value = 'markdown'
      } catch (error) {
        console.error('Failed to load outline:', error)
        markdownContent.value = ''  // 修改：使用markdownContent而不是outlineContent
        outlinePlaceholder.value = '请输入全局故事大纲...'
      }
      break
    case 'chapter-outline':
      // 尝试获取章节细纲内容
      try {
        const outline = await window.electronAPI.getChapterOutlineByChapterId(data.id.replace('chapter-outline-', ''))
        markdownContent.value = outline?.content || ''  // 修改：使用markdownContent而不是outlineContent
        outlinePlaceholder.value = '请输入章节细纲...'
        activeTab.value = 'markdown'
      } catch (error) {
        console.error('Failed to load chapter outline:', error)
        markdownContent.value = ''  // 修改：使用markdownContent而不是outlineContent
        outlinePlaceholder.value = '请输入章节细纲...'
      }
      break
    case 'character':
      // 加载人物卡
      try {
        const parts = data.id.split('-')
        if (parts.length >= 3) {
          const bookId = parseInt(parts[1])
          const characterId = parseInt(parts[2])
          
          const characters = await window.electronAPI.getCharactersByBookId(bookId)
          const char = characters.find((c: any) => c.id === characterId)
          if (char) {
            currentCharacter.value = {
              name: char.name,
              gender: char.gender,
              age: char.age,
              appearance: char.appearance,
              personality: char.personality,
              background: char.background,
              relationships: JSON.parse(char.relationships || '[]'),
              promptTemplate: char.prompt_template
            }
          } else {
            // 如果找不到角色，初始化为空
            currentCharacter.value = {
              name: '',
              gender: '',
              age: null,
              appearance: '',
              personality: '',
              background: '',
              relationships: [],
              promptTemplate: ''
            }
          }
        }
      } catch (error) {
        console.error('Failed to load character:', error)
        // 初始化为空
        currentCharacter.value = {
          name: '',
          gender: '',
          age: null,
          appearance: '',
          personality: '',
          background: '',
          relationships: [],
          promptTemplate: ''
        }
      }
      break
    case 'characters':
      // 加载人物卡列表
      try {
        const projectId = parseInt(data.id.replace('chars-', ''))
        if (!isNaN(projectId)) {
          await loadCharactersList(projectId)
        } else {
          charactersList.value = []
        }
      } catch (error) {
        console.error('Failed to load characters list:', error)
        charactersList.value = []
      }
      break
    case 'chapter':
      // 加载章节内容
      try {
        const chapterOutline = await window.electronAPI.getChapterOutlineByChapterId(data.id.split('-')[1])
        outlineContent.value = chapterOutline?.content || ''
        outlinePlaceholder.value = '请输入章节内容大纲...'
        activeTab.value = 'outline'
        markdownContent.value = ''
      } catch (error) {
        console.error('Failed to load chapter outline:', error)
        outlineContent.value = ''
        outlinePlaceholder.value = '请输入章节内容大纲...'
      }
      break
    default:
      // 对于其他类型，清空内容
      outlineContent.value = ''
      markdownContent.value = ''
      outlinePlaceholder.value = '请输入内容...'
  }
}

// 编辑节点
const editNode = () => {
  if (currentNodeData.value) {
    editingNodeForm.value = {
      id: currentNodeData.value.id,
      label: currentNodeData.value.label,
      type: currentNodeData.value.type
    }
    editingDialogVisible.value = true
    menuVisible.value = false
  }
}

// 确认编辑节点
const confirmEditNode = async () => {
  if (currentNodeData.value) {
    // 更新节点数据
    currentNodeData.value.label = editingNodeForm.value.label
    
    // 如果是书籍类型，更新数据库
    if (currentNodeData.value.type === 'book') {
      try {
        await window.electronAPI.updateBook(currentNodeData.value.id, {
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
}

// 删除节点
const deleteNode = async () => {
  if (!currentNodeData.value) {
    menuVisible.value = false
    return
  }

  try {
    await ElMessageBox.confirm(
      `确定要删除 "${currentNodeData.value.label}" 吗？`,
      '删除确认',
      {
        confirmButtonText: '确定',
        cancelButtonText: '取消',
        type: 'warning'
      }
    )

    // 根据节点类型执行不同的删除操作
    if (currentNodeData.value.type === 'book') {
      // 删除书籍
      const success = await window.electronAPI.deleteBook(currentNodeData.value.id)
      if (success) {
        // 从树中移除
        const index = booksTree.value.findIndex(b => b.id === currentNodeData.value.id)
        if (index !== -1) {
          booksTree.value.splice(index, 1)
        }
        ElMessage.success('书籍删除成功')
      } else {
        ElMessage.error('书籍删除失败')
      }
    } else if (currentNodeData.value.type === 'character') {
      // 删除人物卡
      const parts = currentNodeData.value.id.split('-')
      if (parts.length >= 3) {
        const characterId = parseInt(parts[2])
        const success = await window.electronAPI.deleteCharacter(characterId)
        if (success) {
          // 从树中移除
          const bookId = parseInt(parts[1])
          const bookNode = booksTree.value.find(b => {
            const idPart = isNaN(b.id) ? b.id.replace('chars-', '') : b.id
            return parseInt(idPart) === bookId
          })
          if (bookNode) {
            const charsNode = bookNode.children.find((c: any) => c.type === 'characters')
            if (charsNode && charsNode.children) {
              const charIndex = charsNode.children.findIndex((c: any) => c.id === currentNodeData.value.id)
              if (charIndex !== -1) {
                charsNode.children.splice(charIndex, 1)
              }
            }
          }
          ElMessage.success('人物卡删除成功')
        } else {
          ElMessage.error('人物卡删除失败')
        }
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

// 生成Prompt
const generatePrompt = () => {
  generatedPrompt.value = `你是一位资深小说家，请根据以下设定创作一章小说：

【小说类型】玄幻修仙  
【当前分卷】第一卷：问道初途  
【章节标题】第三章：灵根觉醒  
【故事上下文】主角林风在测灵大会前夕，内心忐忑……（来自故事大纲）  
【本章细纲】  
- 林风排队等待测试  
- 遭到赵家少爷嘲讽  
- 测试石爆发出异光，震惊全场  
- 暗示其灵根特殊  
【出场角色】  
- 林风：16岁，坚韧隐忍，身身世成谜  
- 赵天宇：反派，嚣张跋扈，嫉妒心强  
【写作风格】文笔细腻，节奏紧凑，突出心理描写与场面张力  
【输出要求】约2000字，以第三人称有限视角叙述，结尾留悬念`
  ElMessage.success('Prompt 生成成功！')
}

// 选择历史项
const selectHistoryItem = (item: any) => {
  generatedPrompt.value = item.content
  ElMessage.info(`已加载历史记录: ${item.title}`)
}

// 添加新人物卡
const addNewCharacter = async () => {
  if (!currentNodeId.value) {
    ElMessage.error('请先选择一个项目')
    return
  }
  
  try {
    // 从当前节点ID中提取项目ID
    const projectId = parseInt(currentNodeId.value.replace('chars-', ''))
    if (isNaN(projectId)) {
      ElMessage.error('无效的项目ID')
      return
    }
    
    const newCharacter = {
      project_id: projectId,  // 修改：使用project_id而不是book_id
      name: '新人物',
      gender: '',
      age: null,
      appearance: '',
      personality: '',
      background: '',
      relationships: JSON.stringify([]),
      prompt_template: ''
    }
    
    const characterId = await window.electronAPI.createCharacter(newCharacter)
    
    // 重新加载人物卡列表
    await loadCharactersList(projectId)
    
    ElMessage.success('人物卡创建成功')
  } catch (error) {
    console.error('Failed to create character:', error)
    ElMessage.error('创建人物卡失败')
  }
}

// 加载人物卡列表
const loadCharactersList = async (projectId: number) => {
  try {
    const characters = await window.electronAPI.getCharactersByBookId(projectId)
    charactersList.value = characters
  } catch (error) {
    console.error('Failed to load characters:', error)
    charactersList.value = []
    ElMessage.error('加载人物卡列表失败')
  }
}

// 选择一个人物卡进行编辑
const selectCharacter = (character: any) => {
  // 更新当前编辑状态
  currentEditing.value = `${character.name || '未命名角色'} (人物卡)`
  currentNodeData.value = {
    id: `char-${character.book_id}-${character.id}`,
    label: character.name || '未命名角色',
    type: 'character'
  }
  currentNodeId.value = `char-${character.book_id}-${character.id}`
  currentNodeType.value = 'character'
  
  // 设置当前人物卡数据
  currentCharacter.value = {
    name: character.name,
    gender: character.gender,
    age: character.age,
    appearance: character.appearance,
    personality: character.personality,
    background: character.background,
    relationships: JSON.parse(character.relationships || '[]'),
    promptTemplate: character.prompt_template
  }
}

// 编辑人物卡
const editCharacter = (character: any) => {
  selectCharacter(character)
}

// 删除人物卡
const deleteCharacterItem = async (character: any) => {
  try {
    await ElMessageBox.confirm(
      `确定要删除 "${character.name || '未命名角色'}" 吗？`,
      '删除确认',
      {
        confirmButtonText: '确定',
        cancelButtonText: '取消',
        type: 'warning'
      }
    )
    
    const success = await window.electronAPI.deleteCharacter(character.id)
    if (success) {
      // 从列表中移除
      const index = charactersList.value.findIndex((c: any) => c.id === character.id)
      if (index !== -1) {
        charactersList.value.splice(index, 1)
      }
      
      // 如果当前正在编辑这个角色，清空编辑器
      if (currentNodeId.value === `char-${character.book_id}-${character.id}`) {
        resetCharacterEditor()
      }
      
      ElMessage.success('人物卡删除成功')
    } else {
      ElMessage.error('人物卡删除失败')
    }
  } catch (error) {
    if (error !== 'cancel') {
      console.error('Failed to delete character:', error)
      ElMessage.error('删除人物卡失败')
    }
  }
}

// 重置人物卡编辑器
const resetCharacterEditor = () => {
  currentEditing.value = ''
  currentNodeData.value = null
  currentNodeId.value = ''
  currentNodeType.value = ''
  currentCharacter.value = {
    name: '',
    gender: '',
    age: null,
    appearance: '',
    personality: '',
    background: '',
    relationships: [],
    promptTemplate: ''
  }
}

// 保存当前节点
const saveCurrentNode = async () => {
  if (!currentNodeData.value) {
    ElMessage.warning('请先选择要保存的内容')
    return
  }

  try {
    if (currentNodeType.value === 'outline') {
      // 保存全局大纲
      const bookId = currentNodeId.value.replace('outline-', '')
      const success = await window.electronAPI.updateOutline(parseInt(bookId), markdownContent.value) // 修改：使用markdownContent而不是outlineContent
      if (success) {
        ElMessage.success('大纲保存成功')
      } else {
        ElMessage.error('大纲保存失败')
      }
    } else if (currentNodeType.value === 'chapter-outline') {
      // 保存章节细纲
      const chapterId = parseInt(currentNodeId.value.replace('chapter-outline-', ''))
      const success = await window.electronAPI.updateChapterOutline(chapterId, markdownContent.value) // 修改：使用markdownContent而不是outlineContent
      if (success) {
        ElMessage.success('章节细纲保存成功')
      } else {
        ElMessage.error('章节细纲保存失败')
      }
    } else if (currentNodeType.value === 'character') {
      // 保存人物卡
      const parts = currentNodeId.value.split('-')
      if (parts.length >= 3) {
        const bookId = parseInt(parts[1])
        const characterId = parseInt(parts[2])
        
        const success = await window.electronAPI.updateCharacter(characterId, {
          book_id: bookId,
          name: currentCharacter.value.name,
          gender: currentCharacter.value.gender,
          age: currentCharacter.value.age,
          appearance: currentCharacter.value.appearance,
          personality: currentCharacter.value.personality,
          background: currentCharacter.value.background,
          relationships: JSON.stringify(currentCharacter.value.relationships),
          prompt_template: currentCharacter.value.promptTemplate
        })
        
        if (success) {
          ElMessage.success('人物卡保存成功')
          
          // 更新列表中的角色信息
          const listIndex = charactersList.value.findIndex((c: any) => c.id === characterId)
          if (listIndex !== -1) {
            charactersList.value[listIndex].name = currentCharacter.value.name
            charactersList.value[listIndex].gender = currentCharacter.value.gender
            charactersList.value[listIndex].age = currentCharacter.value.age
            charactersList.value[listIndex].appearance = currentCharacter.value.appearance
            charactersList.value[listIndex].personality = currentCharacter.value.personality
            charactersList.value[listIndex].background = currentCharacter.value.background
          }
        } else {
          ElMessage.error('人物卡保存失败')
        }
      }
    } else if (currentNodeType.value === 'chapter') {
      // 保存章节大纲
      const chapterId = parseInt(currentNodeId.value.split('-')[1])
      const success = await window.electronAPI.updateChapterOutline(chapterId, outlineContent.value)
      if (success) {
        ElMessage.success('章节大纲保存成功')
      } else {
        ElMessage.error('章节大纲保存失败')
      }
    }
  } catch (error) {
    console.error('Failed to save:', error)
    ElMessage.error('保存失败')
  }
}

// 导出当前节点
const exportCurrentNode = () => {
  ElMessage.info('导出功能开发中...')
}

// 插入文本到光标位置
const insertTextAtCursor = (text: string, editorType: string = 'outline') => {
  let textarea: HTMLTextAreaElement | null = null;
  let content: string;
  let cursorPos: number;

  if (editorType === 'outline') {
    content = outlineContent.value;
    // 在Vue中，我们需要手动获取textarea元素
    const outlineTextarea = document.querySelector('.outline-editor textarea') as HTMLTextAreaElement;
    textarea = outlineTextarea;
  } else {
    content = markdownContent.value;
    const markdownTextarea = document.querySelector('.markdown-editor textarea') as HTMLTextAreaElement;
    textarea = markdownTextarea;
  }

  if (textarea) {
    // 获取当前光标位置
    cursorPos = textarea.selectionStart;
    // 计算插入后的新光标位置
    const newCursorPos = cursorPos + text.length;
    // 插入文本
    const newContent = content.slice(0, cursorPos) + text + content.slice(textarea.selectionEnd);
    
    if (editorType === 'outline') {
      outlineContent.value = newContent;
    } else {
      markdownContent.value = newContent;
    }
    
    // 在下一个tick设置光标位置
    setTimeout(() => {
      if (textarea) {
        textarea.selectionStart = newCursorPos;
        textarea.selectionEnd = newCursorPos;
        textarea.focus();
      }
    }, 0);
  } else {
    // 如果无法获取textarea元素，则直接在末尾添加
    if (editorType === 'outline') {
      outlineContent.value += text;
    } else {
      markdownContent.value += text;
    }
  }
};

// 大纲内容变化处理
const onOutlineChange = (value: string) => {
  // 这里可以添加实时保存或其他处理逻辑
};

// Markdown内容变化处理
const onMarkdownChange = (value: string) => {
  // 这里可以添加实时保存或其他处理逻辑
};
</script>

<style>
/* 引入app.css后这里不需要定义样式 */
</style>