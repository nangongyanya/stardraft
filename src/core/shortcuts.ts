export interface ShortcutHelpItem {
  id: string
  keys: readonly string[]
  action: string
  scope: string
  note?: string
}

/**
 * 星尘助手的开关信号：App 层统一收键，页面各自监听后翻转自己的助手列，
 * 免得每条页面都各写一遍「什么时候不该响应」。
 */
export const TOGGLE_ASSISTANT_EVENT = 'stardraft:toggle-assistant'

/**
 * Single display source for the shortcut help. Keep this list aligned with the
 * handlers in App/WorkspacePage and TipTap's editor bindings.
 */
export const SHORTCUT_HELP_ITEMS: readonly ShortcutHelpItem[] = Object.freeze([
  { id: 'help', keys: ['F1'], action: '打开快捷键帮助', scope: '全应用', note: '输入法组合输入时不触发' },
  { id: 'assistant', keys: ['Ctrl', 'J'], action: '打开或收起星尘助手', scope: '全应用', note: '专注写作模式、对话框打开时不可用' },
  { id: 'save', keys: ['Ctrl', 'S'], action: '立即保存当前内容', scope: '写作 / 大纲 / 设定视图' },
  { id: 'search', keys: ['Ctrl', 'F'], action: '打开全文搜索', scope: '作品工作区', note: '专注模式或对话框打开时不可用' },
  { id: 'batch-replace', keys: ['Ctrl', 'R'], action: '打开批量替换', scope: '作品工作区', note: '范围默认整个作品，可切到当前章' },
  { id: 'focus', keys: ['Ctrl', 'Shift', 'F'], action: '进入或退出专注写作模式', scope: '写作视图' },
  { id: 'escape-focus', keys: ['Esc'], action: '退出专注模式', scope: '专注写作模式', note: '章节标题输入框中不会误触发' },
  { id: 'escape-dialog', keys: ['Esc'], action: '关闭最上层弹窗', scope: '对话框 / 弹窗' },
  { id: 'undo', keys: ['Ctrl', 'Z'], action: '撤销上一步编辑', scope: '正文编辑器 / 可编辑文本框' },
])
