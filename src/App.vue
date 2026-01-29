<template>
  <div class="common-layout">
    <el-container class="layout-container">
      <el-container class="main-content">
        <!-- 左侧：小说书籍列表与内容树 -->
        <TreeView 
          @node-click="handleNodeClick" 
          @node-right-click="handleNodeRightClick"
        />
        
        <!-- 中央：当前编辑内容 -->
        <el-main class="main-editor">
          <el-card class="editor-card">
            <template #header>
              <div class="card-header">
                <span>{{ getEditorTitle() }}</span>
                <div>
                  <el-button size="small" @click="saveCurrentNode" :disabled="!currentNodeData">
                    <el-icon><Edit /></el-icon>
                    保存
                  </el-button>
                </div>
              </div>
            </template>
            <div class="editor-container">
              <!-- 编辑器内容区域，不再显示重复标题 -->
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
                
                <!-- 大纲编辑器 - 使用独立组件 -->
                <div v-else-if="['outline', 'chapter-outline'].includes(currentNodeType)" class="outline-editor-wrapper">
                  <OutlineEditor 
                    :content="outlineContent"
                    :placeholder="outlinePlaceholder"
                    @update:content="onOutlineChange"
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
                      <div class="markdown-editor">
                        <div class="editor-toolbar">
                          <el-button-group>
                            <el-button size="small" @click="insertTextAtCursor('# ', 'markdown')">标题</el-button>
                            <el-button size="small" @click="insertTextAtCursor('**', 'markdown')">粗体</el-button>
                            <el-button size="small" @click="insertTextAtCursor('*', 'markdown')">斜体</el-button>
                            <el-button size="small" @click="insertTextAtCursor('> ', 'markdown')">引用</el-button>
                            <el-button size="small" @click="insertTextAtCursor('`', 'markdown')">代码</el-button>
                            <el-button size="small" @click="insertTextAtCursor('\n- ', 'markdown')">列表</el-button>
                            <el-button size="small" @click="insertTextAtCursor('[', 'markdown')">链接</el-button>
                            <el-button size="small" @click="insertTextAtCursor('![', 'markdown')">图片</el-button>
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
                  </el-tabs>
                </div>
                
                <!-- 章节目录 -->
                <div v-else-if="currentNodeType === 'chapters'" class="chapters-list-editor">
                  <h3>章节目录</h3>
                  <el-button type="primary" @click="showAddVolumeDialog">添加分卷</el-button>
                  
                  <div class="chapters-list">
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
                            <el-button size="small" @click="showEditVolumeDialog(volume)">编辑</el-button>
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
                </div>
                
                <!-- 项目进度 -->
                <div v-else-if="currentNodeType === 'progress'" class="progress-statistics">
                  <h3>项目进度统计</h3>
                  
                  <el-row :gutter="20">
                    <el-col :span="6">
                      <el-card class="statistic-card">
                        <div class="statistic-item">
                          <div class="statistic-number">{{ currentProgress.totalWords }}</div>
                          <div class="statistic-label">总字数</div>
                        </div>
                      </el-card>
                    </el-col>
                    <el-col :span="6">
                      <el-card class="statistic-card">
                        <div class="statistic-item">
                          <div class="statistic-number">{{ currentProgress.totalChapters }}</div>
                          <div class="statistic-label">总章节数</div>
                        </div>
                      </el-card>
                    </el-col>
                    <el-col :span="6">
                      <el-card class="statistic-card">
                        <div class="statistic-item">
                          <div class="statistic-number">{{ currentProgress.completedChapters }}</div>
                          <div class="statistic-label">已完成章节</div>
                        </div>
                      </el-card>
                    </el-col>
                    <el-col :span="6">
                      <el-card class="statistic-card">
                        <div class="statistic-item">
                          <div class="statistic-number">{{ currentProgress.completionRate }}%</div>
                          <div class="statistic-label">完成率</div>
                        </div>
                      </el-card>
                    </el-col>
                  </el-row>
                  
                  <el-progress 
                    :percentage="currentProgress.completionRate" 
                    :status="currentProgress.completionRate === 100 ? 'success' : null"
                    :stroke-width="20"
                    class="progress-bar"
                  />
                  
                  <el-card class="progress-details">
                    <h4>详细统计</h4>
                    <p>您已完成 {{ currentProgress.completedChapters }} / {{ currentProgress.totalChapters }} 个章节，共计 {{ currentProgress.totalWords }} 字。</p>
                    
                    <div class="progress-tips" v-if="currentProgress.completionRate < 100">
                      <p>💡 写作提示：</p>
                      <ul>
                        <li v-if="currentProgress.completionRate === 0">开始您的创作之旅，写下第一个故事章节</li>
                        <li v-else-if="currentProgress.completionRate < 25">您刚开始创作，坚持下去会有意想不到的收获</li>
                        <li v-else-if="currentProgress.completionRate < 50">您已经完成了一部分作品，继续努力</li>
                        <li v-else-if="currentProgress.completionRate < 75">您已经过了创作中期，加油完成剩余部分</li>
                        <li v-else>您即将完成作品，坚持到最后！</li>
                      </ul>
                    </div>
                    <div class="progress-tips" v-else>
                      <p>🎉 恭喜您完成了整个项目！这是一个了不起的成就。</p>
                    </div>
                  </el-card>
                </div>
                
                <!-- 章节编辑器 -->
                <div v-else-if="isEditingChapter" class="chapter-editor">
                  <h3>{{ currentChapter.title || '新章节' }}</h3>
                  <div class="chapter-editor-actions">
                    <el-button @click="closeChapterEditor">返回目录</el-button>
                    <el-button type="primary" @click="saveChapter">保存</el-button>
                    <el-button type="success" @click="completeChapter">完成</el-button>
                  </div>
                  
                  <el-input 
                    v-model="currentChapter.title" 
                    placeholder="请输入章节标题"
                    class="chapter-title-input"
                  />
                  
                  <el-input 
                    v-model="currentChapter.content" 
                    type="textarea" 
                    :rows="20" 
                    placeholder="在此撰写章节内容..."
                  />
                </div>
                
                <!-- 默认编辑器（其他节点类型） -->
                <div v-else class="default-editor">
                  <p>该节点类型暂无专用编辑器</p>
                  <p>节点类型: {{ currentNodeType }}</p>
                  <p>节点ID: {{ currentNodeId }}</p>
                </div>
              </div>
            </div>
          </el-card>
        </el-main>
        
        <!-- 右侧：AI生成面板 -->
        <el-aside width="300px" class="ai-panel">
          <el-card class="prompt-card">
            <template #header>
              <div class="card-header">
                <span>🤖 AI 创作助手</span>
                <el-button :icon="MagicStick" size="small" @click="generatePrompt" />
              </div>
            </template>
            
            <div class="ai-controls">
              <el-button type="primary" @click="generatePrompt" class="generate-btn">
                <el-icon><MagicStick /></el-icon>
                生成 Prompt
              </el-button>
              
              <el-input
                v-model="generatedPrompt"
                type="textarea"
                :rows="12"
                placeholder="生成的 Prompt 将显示在这里..."
              />
              
              <div class="history-list">
                <h4>历史记录</h4>
                <div 
                  v-for="item in promptHistory" 
                  :key="item.id" 
                  class="history-item"
                  @click="selectHistoryItem(item)"
                >
                  <el-tag>{{ item.title }}</el-tag>
                </div>
              </div>
            </div>
          </el-card>
        </el-aside>
        
      </el-container>
      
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
      
      <!-- 章节编辑弹窗（可选，如果上面的章节编辑器不满足需求） -->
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
    </el-container>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, nextTick, computed } from 'vue'
import { 
  ElContainer, ElAside, ElMain, ElHeader, ElCard, 
  ElButton, ElTree, ElInput, ElTabs, ElTabPane, 
  ElButtonGroup, ElDivider, ElPopover, ElDialog, 
  ElForm, ElFormItem, ElMessage, ElMessageBox, ElDropdown, 
  ElDropdownItem, ElDropdownMenu
} from 'element-plus'
import { Plus, Edit, Delete, Download, MagicStick } from '@element-plus/icons-vue'  // 更正：使用MagicStick而不是Wand2或Wand
import CharacterCardEditor from './components/CharacterCardEditor.vue'  // 人物卡编辑器组件
import OutlineEditor from './components/OutlineEditor.vue'  // 新增：大纲编辑器组件
import TreeView from './components/TreeView.vue'  // 新增：树视图组件
import './styles/app.css'

// 当前编辑状态
const currentEditing = ref('')
const currentNodeId = ref('')
const currentNodeType = ref('')
const activeTab = ref('outline')
const outlineContent = ref('')
const markdownContent = ref('')
const generatedPrompt = ref('')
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

// 历史记录
const promptHistory = ref([
  { id: 1, title: '第1章 Prompt', content: '...' },
  { id: 2, title: '人物卡 Prompt', content: '...' },
])

// 当前章节数据
const currentChapter = ref({
  id: null,
  title: '',
  content: '',
  outline: '',
  wordCount: 0,
  volumeId: null  // 添加卷ID字段
})

// 当前进度数据
const currentProgress = ref({
  totalWords: 0,
  totalChapters: 0,
  completedChapters: 0,
  completionRate: 0
})

// 章节目录数据
const chaptersList = ref([])
const volumesList = ref([])

// 分卷管理相关
const volumeDialogVisible = ref(false)
const currentVolume = ref({
  id: null,
  projectId: null,
  title: '',
  description: ''
})

// 章节编辑相关
const chapterDialogVisible = ref(false)
const isEditingChapter = ref(false)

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
  if (!currentNodeData.value) {
    return '📝 编辑区域 - 请选择要编辑的内容'
  }
  
  switch(currentNodeType.value) {
    case 'character': return `👤 人物卡 - ${currentNodeData.value.label}`
    case 'characters': return '👥 人物卡（角色库）'
    case 'outline': return '📋 故事大纲（全局）'
    case 'chapter-outline': return '📝 章节细纲编辑'
    case 'chapter': return '📄 章节内容编辑'
    case 'chapters': return '📚 章节目录'
    case 'progress': return '📊 当前进度（自动统计）'
    default: return currentNodeData.value.label || '📝 编辑区域'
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

// 节点点击事件处理
const handleNodeClick = async (data: any) => {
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
        outlineContent.value = outline?.content || ''
        outlinePlaceholder.value = '请输入全局故事大纲...'
        activeTab.value = 'outline'
      } catch (error) {
        console.error('Failed to load outline:', error)
        outlineContent.value = ''
        outlinePlaceholder.value = '请输入全局故事大纲...'
      }
      break
    case 'chapter-outline':
      // 尝试获取章节细纲内容
      try {
        const outline = await window.electronAPI.getChapterOutlineByChapterId(data.id.replace('chapter-outline-', ''))
        outlineContent.value = outline?.content || ''
        outlinePlaceholder.value = '请输入章节细纲...'
        activeTab.value = 'outline'
      } catch (error) {
        console.error('Failed to load chapter outline:', error)
        outlineContent.value = ''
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
    case 'chapters':
      // 加载章节目录
      try {
        const projectId = parseInt(data.id.replace('chapters-', ''))
        if (!isNaN(projectId)) {
          await loadChaptersList(projectId)
        } else {
          chaptersList.value = []
        }
      } catch (error) {
        console.error('Failed to load chapters list:', error)
        chaptersList.value = []
      }
      break
    case 'progress':
      // 计算项目进度
      try {
        const projectId = parseInt(data.id.replace('progress-', ''))
        if (!isNaN(projectId)) {
          await calculateProgress(projectId)
        } else {
          currentProgress.value = {
            totalWords: 0,
            totalChapters: 0,
            completedChapters: 0,
            completionRate: 0
          }
        }
      } catch (error) {
        console.error('Failed to calculate progress:', error)
        currentProgress.value = {
          totalWords: 0,
          totalChapters: 0,
          completedChapters: 0,
          completionRate: 0
        }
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

// 处理节点右键点击
const handleNodeRightClick = (data: any) => {
  currentNodeData.value = data
}
// 右键菜单事件
const handleRightClick = (event: Event, data: any, node: any) => {
  event.preventDefault()
  rightClickedNode.value = event.target as HTMLElement
  menuVisible.value = true
  currentNodeData.value = data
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
    
    // 设置当前编辑状态为新建人物卡
    currentEditing.value = '新建人物卡'
    currentNodeData.value = {
      id: `new-char-${projectId}-0`,
      label: '新建人物卡',
      type: 'character'
    }
    currentNodeId.value = `new-char-${projectId}-0`
    currentNodeType.value = 'character'
    
    // 初始化空白人物卡数据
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
    
    // 切换到人物卡编辑器
    activeTab.value = 'character'
  } catch (error) {
    console.error('Failed to prepare new character form:', error)
    ElMessage.error('准备新建人物卡表单失败')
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

// 加载章节列表
const loadChaptersList = async (projectId: number) => {
  try {
    // 获取分卷
    const volumes = await window.electronAPI.getVolumesByProjectId(projectId)
    volumesList.value = volumes
    
    // 获取所有章节
    const chapters = await window.electronAPI.getChaptersByProjectId(projectId)
    chaptersList.value = chapters
    
    // 将章节按分卷分组
    const groupedChapters = volumes.map(volume => {
      return {
        ...volume,
        chapters: chapters.filter((chapter: any) => chapter.volume_id === volume.id)
      }
    })
    
    // 添加没有分卷的章节
    const ungroupedChapters = chapters.filter(chapter => !chapter.volume_id)
    if (ungroupedChapters.length > 0) {
      groupedChapters.push({
        id: 0,
        title: '未分卷章节',
        description: '不属于任何分卷的章节',
        chapters: ungroupedChapters
      })
    }
    
    chaptersList.value = groupedChapters
  } catch (error) {
    console.error('Failed to load chapters:', error)
    chaptersList.value = []
    ElMessage.error('加载章节目录失败')
  }
}

// 计算项目进度
const calculateProgress = async (projectId: number) => {
  try {
    const chapters = await window.electronAPI.getChaptersByProjectId(projectId)
    
    const totalChapters = chapters.length
    const completedChapters = chapters.filter((chapter: any) => chapter.content && chapter.content.trim().length > 0).length
    const totalWords = chapters.reduce((sum: number, chapter: any) => sum + (chapter.word_count || 0), 0)
    const completionRate = totalChapters > 0 ? Math.round((completedChapters / totalChapters) * 100) : 0
    
    currentProgress.value = {
      totalWords,
      totalChapters,
      completedChapters,
      completionRate
    }
  } catch (error) {
    console.error('Failed to calculate progress:', error)
    currentProgress.value = {
      totalWords: 0,
      totalChapters: 0,
      completedChapters: 0,
      completionRate: 0
    }
    ElMessage.error('计算项目进度失败')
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

// 添加新章节
const addNewChapter = async () => {
  if (!currentNodeId.value || !currentNodeId.value.startsWith('chapters-')) {
    ElMessage.error('请先选择一个项目')
    return
  }
  
  try {
    const projectId = parseInt(currentNodeId.value.replace('chapters-', ''))
    if (isNaN(projectId)) {
      ElMessage.error('无效的项目ID')
      return
    }
    
    // 创建一个新章节
    const newChapter = {
      project_id: projectId,
      title: '新章节',
      content: '',
      outline: '',
      word_count: 0
    }
    
    const chapterId = await window.electronAPI.createChapter(newChapter)
    
    // 重新加载章节列表
    await loadChaptersList(projectId)
    
    ElMessage.success('章节创建成功')
  } catch (error) {
    console.error('Failed to create chapter:', error)
    ElMessage.error('创建章节失败')
  }
}

// 选择一个章节进行编辑
const selectChapter = (chapter: any) => {
  // 更新当前编辑状态
  currentEditing.value = `${chapter.title || '未命名章节'} (章节)`
  currentNodeData.value = {
    id: `chapter-${chapter.id}`,
    label: chapter.title || '未命名章节',
    type: 'chapter'
  }
  currentNodeId.value = `chapter-${chapter.id}`
  currentNodeType.value = 'chapter'
  
  // 设置当前章节数据（暂时只设置名称，具体内容会在handleNodeClick中加载）
  currentChapter.value = {
    title: chapter.title,
    content: chapter.content,
    outline: chapter.outline
  }
}

// 编辑章节
const editChapter = (chapter: any) => {
  selectChapter(chapter)
}

// 删除章节
const deleteChapter = async (chapter: any) => {
  try {
    await ElMessageBox.confirm(
      `确定要删除 "${chapter.title || '未命名章节'}" 吗？`,
      '删除确认',
      {
        confirmButtonText: '确定',
        cancelButtonText: '取消',
        type: 'warning'
      }
    )
    
    const success = await window.electronAPI.deleteChapter(chapter.id)
    if (success) {
      // 重新加载章节列表
      const projectId = parseInt(currentNodeId.value.replace('chapters-', ''))
      await loadChaptersList(projectId)
      
      ElMessage.success('章节删除成功')
    } else {
      ElMessage.error('章节删除失败')
    }
  } catch (error) {
    if (error !== 'cancel') {
      console.error('Failed to delete chapter:', error)
      ElMessage.error('删除章节失败')
    }
  }
}

// 编辑分卷
const editVolume = (volume: any) => {
  console.log('Edit volume:', volume)
  // TODO: 实现分卷编辑功能
}

// 删除分卷
const deleteVolume = async (volume: any) => {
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
      // 重新加载章节列表
      const projectId = parseInt(currentNodeId.value.replace('chapters-', ''))
      await loadChaptersList(projectId)
      
      ElMessage.success('分卷删除成功')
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
      const success = await window.electronAPI.updateOutline(parseInt(bookId), outlineContent.value)
      if (success) {
        ElMessage.success('大纲保存成功')
      } else {
        ElMessage.error('大纲保存失败')
      }
    } else if (currentNodeType.value === 'chapter-outline') {
      // 保存章节细纲
      const chapterId = parseInt(currentNodeId.value.replace('chapter-outline-', ''))
      const success = await window.electronAPI.updateChapterOutline(chapterId, outlineContent.value)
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
        let characterId = parseInt(parts[2])
        
        let success;
        
        if (isNaN(characterId)) { // 新建人物卡
          // 创建新人物卡
          const newCharacter = {
            project_id: bookId,
            name: currentCharacter.value.name,
            gender: currentCharacter.value.gender,
            age: currentCharacter.value.age,
            appearance: currentCharacter.value.appearance,
            personality: currentCharacter.value.personality,
            background: currentCharacter.value.background,
            relationships: JSON.stringify(currentCharacter.value.relationships),
            prompt_template: currentCharacter.value.promptTemplate
          }
          
          characterId = await window.electronAPI.createCharacter(newCharacter)
          success = characterId > 0
        } else { // 更新现有角色
          success = await window.electronAPI.updateCharacter(characterId, {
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
        }
        
        if (success) {
          ElMessage.success(isNaN(characterId) ? '人物卡创建成功' : '人物卡保存成功')
          
          // 更新列表中的角色信息
          if (!isNaN(characterId)) {
            const listIndex = charactersList.value.findIndex((c: any) => c.id === characterId)
            if (listIndex !== -1) {
              charactersList.value[listIndex].name = currentCharacter.value.name
              charactersList.value[listIndex].gender = currentCharacter.value.gender
              charactersList.value[listIndex].age = currentCharacter.value.age
              charactersList.value[listIndex].appearance = currentCharacter.value.appearance
              charactersList.value[listIndex].personality = currentCharacter.value.personality
              charactersList.value[listIndex].background = currentCharacter.value.background
            } else {
              // 如果列表中没有该角色，重新加载列表
              await loadCharactersList(bookId)
            }
          } else {
            // 如果是新建的角色，重新加载列表
            await loadCharactersList(bookId)
          }
          
          // 如果是从新建角色页面保存的，返回到角色列表页面
          if (currentNodeId.value.startsWith('new-char-')) {
            // 切换回角色列表页面
            const charsNodeId = `chars-${bookId}`
            
            // 更新当前节点信息
            const projectNode = treeData.value.find((node: any) => node.id === `book-${bookId}`)
            if (projectNode) {
              const charsNode = projectNode.children?.find((child: any) => child.id === charsNodeId)
              if (charsNode) {
                currentEditing.value = charsNode.label
                currentNodeData.value = charsNode
                currentNodeId.value = charsNodeId
                currentNodeType.value = charsNode.type
                
                // 加载角色列表
                await loadCharactersList(bookId)
              }
            }
          }
        } else {
          ElMessage.error(isNaN(characterId) ? '人物卡创建失败' : '人物卡保存失败')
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

// 显示添加分卷弹窗
const showAddVolumeDialog = () => {
  currentVolume.value = {
    id: null,
    projectId: parseInt(currentNodeId.value.replace('chapters-', '')),
    title: '',
    description: ''
  }
  volumeDialogVisible.value = true
}

// 显示编辑分卷弹窗
const showEditVolumeDialog = (volume: any) => {
  currentVolume.value = {
    id: volume.id,
    projectId: parseInt(currentNodeId.value.replace('chapters-', '')),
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
    let success;
    if (currentVolume.value.id) {
      // 更新现有分卷
      success = await window.electronAPI.updateVolume(currentVolume.value.id, {
        title: currentVolume.value.title,
        description: currentVolume.value.description
      })
    } else {
      // 创建新分卷
      const projectId = parseInt(currentNodeId.value.replace('chapters-', ''))
      const newVolume = {
        project_id: projectId,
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
      const projectId = parseInt(currentNodeId.value.replace('chapters-', ''))
      await loadChaptersList(projectId)
    } else {
      ElMessage.error(currentVolume.value.id ? '分卷更新失败' : '分卷创建失败')
    }
  } catch (error) {
    console.error('Failed to save volume:', error)
    ElMessage.error(currentVolume.value.id ? '分卷更新失败' : '分卷创建失败')
  }
}

// 显示添加章节弹窗
const showAddChapterDialog = async (volumeId: number) => {
  try {
    if (!currentNodeId.value || !currentNodeId.value.startsWith('chapters-')) {
      ElMessage.error('请先选择一个项目')
      return
    }
    
    const projectId = parseInt(currentNodeId.value.replace('chapters-', ''))
    if (isNaN(projectId)) {
      ElMessage.error('无效的项目ID')
      return
    }
    
    // 初始化一个新的空章节
    currentChapter.value = {
      id: null, // 新章节没有ID
      title: '新章节',
      content: '',
      outline: '',
      wordCount: 0,
      volumeId: volumeId  // 设置所属卷ID
    }
    
    // 设置章节编辑状态
    isEditingChapter.value = true
    
    // 强制更新UI
    await nextTick()
  } catch (error) {
    console.error('Failed to prepare new chapter editor:', error)
    ElMessage.error('准备章节编辑器失败')
  }
}

// 打开章节编辑器
const openChapterEditor = (chapter: any) => {
  currentChapter.value = {
    id: chapter.id,
    title: chapter.title,
    content: chapter.content,
    outline: chapter.outline,
    wordCount: chapter.word_count
  }
  isEditingChapter.value = true
}

// 关闭章节编辑器
const closeChapterEditor = () => {
  isEditingChapter.value = false
  currentChapter.value = {
    id: null,
    title: '',
    content: '',
    outline: '',
    wordCount: 0
  }
}

// 保存章节
const saveChapter = async () => {
  if (!currentChapter.value.title.trim()) {
    ElMessage.error('请输入章节标题')
    return
  }

  try {
    let success = false;
    let chapterId = null;
    
    if (currentChapter.value.id) {
      // 更新现有章节
      success = await window.electronAPI.updateChapter(currentChapter.value.id, {
        title: currentChapter.value.title,
        content: currentChapter.value.content,
        outline: currentChapter.value.outline,
        word_count: currentChapter.value.content.length // 简单估算字数
      })
    } else {
      // 创建新章节
      const projectId = parseInt(currentNodeId.value.replace('chapters-', ''))
      
      const newChapter = {
        project_id: projectId,
        volume_id: currentChapter.value.volumeId, // 使用章节中存储的卷ID
        title: currentChapter.value.title,
        content: currentChapter.value.content,
        outline: currentChapter.value.outline,
        word_count: currentChapter.value.content.length
      }
      
      chapterId = await window.electronAPI.createChapter(newChapter)
      success = chapterId > 0
    }

    if (success) {
      if (!currentChapter.value.id) {
        // 如果是新章节，更新ID
        currentChapter.value.id = chapterId
      }
      
      ElMessage.success('章节保存成功')
      
      // 重新加载章节列表以反映更新
      const projectId = parseInt(currentNodeId.value.replace('chapters-', ''))
      await loadChaptersList(projectId)
    } else {
      ElMessage.error('章节保存失败')
    }
  } catch (error) {
    console.error('Failed to save chapter:', error)
    ElMessage.error('章节保存失败')
  }
}

// 完成章节编辑
const completeChapter = async () => {
  await saveChapter()
  closeChapterEditor()
}

// 计算没有分卷的章节
const ungroupedChapters = computed(() => {
  return chaptersList.value.filter((chapter: any) => !chapter.volume_id)
})

// Markdown内容变化处理
const onMarkdownChange = (value: string) => {
  // 这里可以添加实时保存或其他处理逻辑
};
</script>

<style>
/* 引入app.css后这里不需要定义样式 */
</style>