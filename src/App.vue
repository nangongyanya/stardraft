<template>
  <div class="common-layout">
    <el-container class="layout-container">
      <!-- 顶部菜单栏 -->
      <el-header class="top-header">
        <div class="logo">
          <h1>🌟 StarDraft - 星尘手稿</h1>
        </div>
        <div class="menu-bar">
          <el-menu mode="horizontal" default-active="file" @select="handleMenuSelect">
            <el-sub-menu index="file">
              <template #title>文件</template>
              <el-menu-item index="new-project">新建项目</el-menu-item>
              <el-menu-item index="open-project">打开项目</el-menu-item>
              <el-menu-item index="save-project">保存项目</el-menu-item>
            </el-sub-menu>
            <el-sub-menu index="view">
              <template #title>视图</template>
              <el-menu-item index="toggle-sidebar">切换侧边栏</el-menu-item>
            </el-sub-menu>
            <el-sub-menu index="ai">
              <template #title>AI</template>
              <el-menu-item index="ai-settings">AI 设置</el-menu-item>
              <el-menu-item index="generate-content">生成内容</el-menu-item>
            </el-sub-menu>
            <el-sub-menu index="help">
              <template #title>帮助</template>
              <el-menu-item index="docs">文档</el-menu-item>
              <el-menu-item index="feedback">反馈</el-menu-item>
            </el-sub-menu>
          </el-menu>
        </div>
      </el-header>
      
      <el-container class="main-content">
        <!-- 左侧：小说项目列表与内容树 -->
        <el-aside width="300px" class="sidebar">
          <el-card class="project-card">
            <template #header>
              <div class="card-header">
                <span>📚 我的项目</span>
                <el-button icon="Plus" size="small" circle @click="createNewProject" />
              </div>
            </template>
            <div class="project-list">
              <el-tree
                :data="projectsTree"
                node-key="id"
                default-expand-all
                :expand-on-click-node="false"
                @node-contextmenu="handleRightClick"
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
                <span>📝 编辑区域 - {{ currentEditing || '请选择要编辑的内容' }}</span>
                <div>
                  <el-button type="primary" size="small">保存</el-button>
                  <el-button size="small">导出</el-button>
                </div>
              </div>
            </template>
            
            <div class="editor-container">
              <el-tabs v-model="activeTab" type="border-card">
                <el-tab-pane label="大纲编辑" name="outline">
                  <el-input 
                    v-model="outlineContent" 
                    type="textarea" 
                    :rows="15" 
                    placeholder="请输入故事大纲..."
                  />
                </el-tab-pane>
                <el-tab-pane label="Markdown 编辑" name="markdown">
                  <el-input 
                    v-model="markdownContent" 
                    type="textarea" 
                    :rows="15" 
                    placeholder="在此输入 Markdown 内容..."
                  />
                </el-tab-pane>
                <el-tab-pane label="人物卡" name="character">
                  <CharacterCardEditor :character-data="currentCharacter" @update="updateCharacter" />
                </el-tab-pane>
              </el-tabs>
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
      ref="contextMenu"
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
  </div>
</template>

<script setup lang="ts">
import { ref, reactive } from 'vue'
import { ElMessage } from 'element-plus'
import CharacterCardEditor from './components/CharacterCardEditor.vue'

// 当前编辑状态
const currentEditing = ref('')
const activeTab = ref('outline')
const outlineContent = ref('')
const markdownContent = ref('')
const generatedPrompt = ref('')
const menuVisible = ref(false)
const rightClickedNode = ref(null)

// 项目树数据
const projectsTree = ref([
  {
    id: 1,
    label: '小说《星辰传说》',
    type: 'project',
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
])

// 历史记录
const promptHistory = ref([
  { id: 1, title: '第1章 Prompt', content: '...' },
  { id: 2, title: '人物卡 Prompt', content: '...' },
])

// 当前人物卡数据
const currentCharacter = ref({
  name: '',
  gender: '',
  age: '',
  appearance: '',
  personality: '',
  background: '',
  relationships: [],
  promptTemplate: ''
})

// 更新人物卡
const updateCharacter = (data: any) => {
  currentCharacter.value = data
}

// 获取节点图标
const getNodeIcon = (data: any) => {
  switch (data.type) {
    case 'project': return 'el-icon-folder'
    case 'volume': return 'el-icon-folder'
    case 'chapter': return 'el-icon-document'
    case 'outline': return 'el-icon-tickets'
    case 'chapter-outline': return 'el-icon-edit-outline'
    case 'characters': return 'el-icon-user'
    case 'character': return 'el-icon-user-filled'
    case 'progress': return 'el-icon-data-analysis'
    default: return 'el-icon-folder'
  }
}

// 菜单选择事件
const handleMenuSelect = (key: string) => {
  switch(key) {
    case 'new-project':
      ElMessage.success('新建项目')
      break
    case 'open-project':
      ElMessage.success('打开项目')
      break
    case 'save-project':
      ElMessage.success('保存项目')
      break
    default:
      ElMessage.info(`点击了 ${key}`)
  }
}

// 创建新项目
const createNewProject = () => {
  ElMessage.success('创建新项目')
}

// 右键菜单事件
const handleRightClick = (event: Event, data: any, node: any) => {
  event.preventDefault()
  rightClickedNode.value = event.target as HTMLElement
  menuVisible.value = true
  currentEditing.value = data.label
}

// 编辑节点
const editNode = () => {
  ElMessage.info('编辑节点')
  menuVisible.value = false
}

// 删除节点
const deleteNode = () => {
  ElMessage.info('删除节点')
  menuVisible.value = false
}

// 导出节点
const exportNode = () => {
  ElMessage.info('导出节点')
  menuVisible.value = false
}

// 从节点生成Prompt
const generatePromptFromNode = () => {
  ElMessage.info('生成 Prompt')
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
</script>

<style>
.layout-container {
  height: 100vh;
  overflow: hidden;
}

.top-header {
  background-color: #409EFF;
  color: white;
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 0 20px;
}

.logo h1 {
  margin: 0;
  font-size: 1.5em;
}

.menu-bar {
  flex-grow: 1;
  margin-left: 20px;
}

.main-content {
  height: calc(100vh - 60px);
}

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

.main-editor {
  padding: 10px;
  background-color: #fff;
}

.editor-card {
  height: 100%;
}

.editor-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.editor-container {
  min-height: 500px;
}

.ai-panel {
  background-color: #f8f9ff;
  border-left: 1px solid #dcdfe6;
  height: 100%;
  overflow-y: auto;
}

.prompt-card {
  height: 100%;
  border: none;
  border-radius: 0;
}

.ai-controls {
  display: flex;
  flex-direction: column;
}

.generate-btn {
  width: 100%;
  margin-bottom: 20px;
}

.history-list {
  max-height: 200px;
  overflow-y: auto;
}

.card-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.tree-node-context-menu {
  position: fixed;
  background: white;
  border: 1px solid #e4e7ed;
  border-radius: 4px;
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.1);
  z-index: 1000;
}

.tree-node-context-menu button {
  display: block;
  width: 100%;
  text-align: left;
  padding: 8px 16px;
  border: none;
  background: none;
  cursor: pointer;
}
</style>