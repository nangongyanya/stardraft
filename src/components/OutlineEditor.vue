<template>
  <div class="outline-editor-wrapper">
    <div class="markdown-editor">
      <div class="editor-toolbar">
        <el-button-group>
          <el-button size="small" @click="insertTextAtCursor('# ')">标题</el-button>
          <el-button size="small" @click="insertTextAtCursor('**')">粗体</el-button>
          <el-button size="small" @click="insertTextAtCursor('*')">斜体</el-button>
          <el-button size="small" @click="insertTextAtCursor('> ')">引用</el-button>
          <el-button size="small" @click="insertTextAtCursor('`')">代码</el-button>
          <el-button size="small" @click="insertTextAtCursor('\n- ')">列表</el-button>
          <el-button size="small" @click="insertTextAtCursor('[')">链接</el-button>
          <el-button size="small" @click="insertTextAtCursor('![')">图片</el-button>
        </el-button-group>
      </div>
      <el-input 
        ref="textareaRef"
        v-model="localContent" 
        type="textarea" 
        :rows="15" 
        :placeholder="placeholder"
        @input="onContentChange"
      />
    </div>
  </div>
</template>

<script setup>
import { ref, defineProps, defineEmits, watch, nextTick } from 'vue'

// 定义属性
const props = defineProps({
  content: {
    type: String,
    default: ''
  },
  placeholder: {
    type: String,
    default: '请输入内容...'
  }
})

// 定义事件
const emit = defineEmits(['update:content', 'change'])

// 本地内容状态
const localContent = ref(props.content)
const textareaRef = ref(null)

// 监听外部内容变化
watch(() => props.content, (newVal) => {
  localContent.value = newVal
})

// 内容变化处理
const onContentChange = (value) => {
  emit('update:content', value)
  emit('change', value)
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
      
      // 更新模型值
      emit('update:content', localContent.value)
      emit('change', localContent.value)
      
      // 等待DOM更新后移动光标到插入文本之后
      await nextTick()
      textarea.setSelectionRange(start + text.length, start + text.length)
      textarea.focus()
    }
  } else {
    // 如果没有聚焦的textarea，就在末尾追加
    localContent.value += text
    emit('update:content', localContent.value)
    emit('change', localContent.value)
  }
}
</script>

<style scoped>
.markdown-editor {
  width: 100%;
}

.editor-toolbar {
  margin-bottom: 10px;
}
</style>