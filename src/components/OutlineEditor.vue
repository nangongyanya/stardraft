<template>
  <div class="outline-editor-wrapper">
    <div class="markdown-editor">
      <div class="editor-toolbar">
        <el-button-group>
          <el-button size="small" @click="insertTextAtCursor('## ')">大章节</el-button>
          <el-button size="small" @click="insertTextAtCursor('### ')">小章节</el-button>
          <el-button size="small" @click="insertTextAtCursor('- 角色：')">角色</el-button>
          <el-button size="small" @click="insertTextAtCursor('- 地点：')">地点</el-button>
          <el-button size="small" @click="insertTextAtCursor('- 事件：')">事件</el-button>
          <el-button size="small" @click="insertTextAtCursor('- 冲突：')">冲突</el-button>
          <el-button size="small" @click="insertTextAtCursor('- 解决：')">解决</el-button>
          <el-button size="small" @click="insertTextAtCursor('- 伏笔：')">伏笔</el-button>
        </el-button-group>
        <el-button-group style="margin-left: 10px;">
          <el-button size="small" type="success" @click="saveOutline">保存</el-button>
        </el-button-group>
      </div>
      <el-input 
        ref="textareaRef"
        v-model="outlineContent" 
        type="textarea" 
        :rows="25" 
        placeholder="请输入大纲内容..."
      />
    </div>
  </div>
</template>

<script setup>
import { ref, defineProps, onMounted, watchEffect } from 'vue'
import { ElMessage } from 'element-plus'

// 定义属性
const props = defineProps({
  bookId: {
    type: Number,
    required: true
  }
})

// 本地大纲内容状态
const outlineContent = ref('')
const textareaRef = ref(null)

// 获取大纲内容 
const loadOutline = async () => {
  try {
      const outline = await window.electronAPI.getOutlineByBookId(props.bookId)
      outlineContent.value = outline?.content || ''
    } catch (error) {
      console.error('Failed to load outline:', error)
      ElMessage.error('加载大纲失败')
    }
}

// 插入文本到光标位置
const insertTextAtCursor = async (text) => {
  if (textareaRef.value) {
    const textarea = textareaRef.value.$el.querySelector('textarea')
    if (textarea) {
      const start = textarea.selectionStart
      const end = textarea.selectionEnd
      const oldValue = localContent.value
      
      // 在光标位置插入文本
      localContent.value = oldValue.substring(0, start) + text + oldValue.substring(end)
      
      // 等待DOM更新后移动光标到插入文本之后
      await nextTick()
      textarea.setSelectionRange(start + text.length, start + text.length)
      textarea.focus()
    }
  } else {
    // 如果没有聚焦的textarea，就在末尾追加
    localContent.value += text
  }
}

// 保存大纲
const saveOutline = async () => {
  if (!props.bookId) {
    ElMessage.error('缺少书籍ID，无法保存')
    return
  }

  try {
    const success = await window.electronAPI.updateOutline(props.bookId, outlineContent.value)
    if (success) {
      ElMessage.success('大纲保存成功')
    } else {
      ElMessage.error('大纲保存失败')
    }
  } catch (error) {
    console.error('Failed to save outline:', error)
    ElMessage.error('大纲保存失败')
  }
}

// 组件挂载时加载大纲内容
onMounted(async () => {
  loadOutline()
})

// 自动追踪依赖并响应变化
watchEffect(() => {
  loadOutline()
})
</script>

<style scoped>
.markdown-editor {
  width: 100%;
}

.editor-toolbar {
  margin-bottom: 10px;
  display: flex;
  justify-content: space-between;
}
</style>