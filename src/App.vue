<template>
  <div class="common-layout">
    <el-container>
      <el-header>
        <h1>StarDraft - Markdown Editor</h1>
      </el-header>
      
      <el-main>
        <el-card class="box-card">
          <template #header>
            <div class="card-header">
              <span>欢迎使用 StarDraft</span>
            </div>
          </template>
          <p>这是一个基于 Electron + Vue 3 + Element Plus 的 Markdown 编辑器</p>
          <el-button type="primary" @click="showMessage">点击了解功能</el-button>
        </el-card>
        
        <el-row :gutter="20" style="margin-top: 20px;">
          <el-col :span="8" v-for="item in features" :key="item.title">
            <el-card :header="item.title">
              <p>{{ item.description }}</p>
            </el-card>
          </el-col>
        </el-row>
      </el-main>
      
      <el-footer>
        <p>Stardraft ©2026 - 基于 Vue 和 Electron 构建</p>
      </el-footer>
    </el-container>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { ElMessage } from 'element-plus'

const showMessage = () => {
  ElMessage({
    message: '这是一款现代化的 Markdown 编辑器，支持实时预览、主题切换等功能',
    type: 'success',
    duration: 3000
  })
}

const features = ref([
  {
    title: '实时预览',
    description: '边写边看，所见即所得的编辑体验'
  },
  {
    title: '多主题支持',
    description: '白天/夜间模式自由切换，保护视力'
  },
  {
    title: '云同步',
    description: '文档自动保存到云端，永不丢失'
  }
])
</script>

<style>
.common-layout {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
}

.el-header {
  background-color: #409EFF;
  color: white;
  display: flex;
  align-items: center;
}

.el-header h1 {
  margin: 0;
}

.el-main {
  padding: 20px;
}

.el-footer {
  background-color: #f2f3f5;
  text-align: center;
  line-height: 60px;
  border-top: 1px solid #dcdfe6;
}

.box-card {
  max-width: 500px;
  margin: 0 auto;
}

.card-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.el-row {
  max-width: 1200px;
  margin: 0 auto;
}
</style>