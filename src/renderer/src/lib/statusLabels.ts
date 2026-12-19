import type {
  ChapterStatus,
  PlotThreadStatus,
  PlotThreadType,
} from '@shared/types'

export const CHAPTER_STATUS_OPTIONS: Array<{ value: ChapterStatus; label: string }> = [
  { value: 'draft', label: '草稿' },
  { value: 'needs_revision', label: '待修' },
  { value: 'completed', label: '已完成' },
  { value: 'published', label: '已发布' },
]

export const CHAPTER_STATUS_LABELS: Record<ChapterStatus, string> = {
  draft: '草稿',
  needs_revision: '待修',
  completed: '已完成',
  published: '已发布',
}

export const PLOT_THREAD_TYPE_LABELS: Record<PlotThreadType, string> = {
  plot_thread: '情节线',
  foreshadowing: '伏笔',
}

export const PLOT_THREAD_STATUS_OPTIONS: Record<
  PlotThreadType,
  Array<{ value: PlotThreadStatus; label: string }>
> = {
  plot_thread: [
    { value: 'not_started', label: '未开始' },
    { value: 'in_progress', label: '进行中' },
    { value: 'resolved', label: '已收束' },
  ],
  foreshadowing: [
    { value: 'not_planted', label: '未埋设' },
    { value: 'planted', label: '已埋设' },
    { value: 'paid_off', label: '已回收' },
  ],
}

export const PLOT_THREAD_STATUS_LABELS: Record<PlotThreadStatus, string> = {
  not_started: '未开始',
  in_progress: '进行中',
  resolved: '已收束',
  not_planted: '未埋设',
  planted: '已埋设',
  paid_off: '已回收',
}

export function defaultPlotThreadStatus(type: PlotThreadType): PlotThreadStatus {
  return type === 'plot_thread' ? 'not_started' : 'not_planted'
}
