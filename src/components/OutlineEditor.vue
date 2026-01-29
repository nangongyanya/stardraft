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
        v-model="localContent" 
        type="textarea" 
        :rows="25" 
        :placeholder="placeholder"
        @input="onContentChange"
      />
    </div>
  </div>
</template>

<script setup>
import { ref, defineProps, watch, nextTick } from 'vue'
import { ElMessage } from 'element-plus'

// 定义属性
const props = defineProps({
  content: {
    type: String,
    default: ''
  },
  placeholder: {
    type: String,
    default: '请输入内容...'
  },
  bookId: {
    type: Number,
    required: true
  }
})

// 本地内容状态
const localContent = ref(props.content)
const textareaRef = ref(null)

// 监听外部内容变化
watch(() => props.content, (newVal) => {
  localContent.value = newVal
})

// 内容变化通知父组件
const onContentChange = () => {
  // 通知父组件内容已更改
  if (typeof props.onContentChange === 'function') {
    props.onContentChange(localContent.value)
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
    const success = await window.electronAPI.updateOutline(props.bookId, localContent.value)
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