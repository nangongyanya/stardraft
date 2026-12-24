/**
 * 新手引导的步骤数据与推进（v1.6 tech §3.6）。
 *
 * 文案**逐字**取自 design §8.3 / §9.2，改动文案必须同时改 design。
 * 这里只描述「第几步、锚点在哪、按钮叫什么」，锚点定位与渲染在 `TourOverlay`。
 */

export type TourId = 'base' | 'advanced'

export type TourAction = 'fill'

export type TourEnter = 'library' | 'create-work' | 'open-work' | 'view-write' | 'view-outline' | 'view-settings'

export interface TourStep {
  readonly id: string
  /** `data-tour` 属性值；`null` = 屏幕居中，无镂空。 */
  readonly anchor: string | null
  readonly title: string
  readonly body: string
  /** 主按钮文案；最后一步是「完成」。 */
  readonly primary: string
  /** 次按钮（「帮我填好」「重试」等），`null` = 无。 */
  readonly secondary: string | null
  /** 该步可执行的一次性动作。 */
  readonly action: TourAction | null
  /** 该步失败可重试的动作，与 `action` 共用一个实现。 */
  readonly retryable: boolean
  /** 进入这一步时把界面带到该去的地方（回书库 / 开表单 / 进作品 / 切面板）；`null` = 原地不动。 */
  readonly enter: TourEnter | null
}

export const BASE_TOUR_STEPS: readonly TourStep[] = [
  {
    id: 'base-1',
    anchor: 'home-new-work',
    title: '从一本书开始',
    body: '每部作品有自己的卷、章、大纲和设定。点「新建作品」，一分钟就能建好第一本。',
    primary: '下一步',
    secondary: null,
    action: null,
    retryable: false,
    enter: 'library',
  },
  {
    id: 'base-2',
    anchor: 'work-form-fields',
    title: '先给书起个名',
    body: '书名、笔名、简介都能随时改。点「帮我填好」，我先把示例内容填进表单，你看看合不合口味。',
    primary: '下一步',
    secondary: '帮我填好',
    action: 'fill',
    retryable: true,
    enter: 'create-work',
  },
  {
    id: 'base-3',
    anchor: 'writing-hud',
    title: '这里是写字的地方',
    body: '中间是正文，停手 0.8 秒就自动保存；上面这条显示你这次写了多久、每分钟写多少字，右边是番茄钟。',
    primary: '下一步',
    secondary: null,
    action: null,
    retryable: false,
    enter: 'view-write',
  },
  {
    id: 'base-4',
    anchor: 'outline-view-toggle',
    title: '大纲可以看成一棵树',
    body: '大纲就是你的骨架。点右边「导图」，同一份文字会画成树状图，改哪边都算数。',
    primary: '下一步',
    secondary: '帮我填好',
    action: 'fill',
    retryable: true,
    enter: 'view-outline',
  },
  {
    id: 'base-5',
    anchor: 'setting-people',
    title: '人物和关系放这里',
    body: '设定库存人物、地点、势力。建两个人物加一条关系，切到「人物图谱」就能看到连线。',
    primary: '下一步',
    secondary: '帮我填好',
    action: 'fill',
    retryable: true,
    enter: 'view-settings',
  },
  {
    id: 'base-6',
    anchor: 'settings-entry',
    title: '剩下的慢慢来',
    body: '备份、导出、AI 服务都在设置里；写作时长与字数在「创作中心 → 写作统计」。这本「引导示例」是给你练手的，留着或删掉都行。',
    primary: '完成',
    secondary: null,
    action: null,
    retryable: false,
    enter: null,
  },
]

export const ADVANCED_TOUR_STEPS: readonly TourStep[] = [
  {
    id: 'advanced-1',
    anchor: 'ai-assistant-entry',
    title: 'AI 能帮你写，但要先接电源',
    body: '先在设置里配一个 AI 服务（模型与密钥只存在这台电脑）。每次调用按服务商计费，失败会有提示，不会静默吞掉内容。',
    primary: '下一步',
    secondary: null,
    action: null,
    retryable: false,
    enter: null,
  },
  {
    id: 'advanced-2',
    anchor: 'story-bible-entry',
    title: '故事圣经是给全书做体检的',
    body: '它读你已有的设定与正文，帮你找前后矛盾、维护设定卡和人物关系。运行前可以预览会读哪些内容。',
    primary: '下一步',
    secondary: null,
    action: null,
    retryable: false,
    enter: null,
  },
  {
    id: 'advanced-3',
    anchor: 'chapter-creation-entry',
    title: '一章一章地一起写',
    body: '五步：选章 → 喂上下文 → 出候选 → 逐段采纳 → 定稿写回。只有整轮成功完成后才会写回正文，中途失败原稿不动。',
    primary: '完成',
    secondary: null,
    action: null,
    retryable: false,
    enter: null,
  },
]

/** 基础引导第 6 步没有额外收尾动作：示例默认保留，用户要删自己去首页删（v1.6 收尾简化）。 */

export const SAMPLE_WORK_TITLE = '引导示例 · 可随时删除'

export function tourSteps(tour: TourId): readonly TourStep[] {
  return tour === 'base' ? BASE_TOUR_STEPS : ADVANCED_TOUR_STEPS
}

/** 下一步下标；已到最后一步返回 null（调用方据此走「完成」）。 */
export function nextStepIndex(tour: TourId, index: number): number | null {
  const steps = tourSteps(tour)
  const next = index + 1
  return next < steps.length ? next : null
}

/** 上一步下标；第 0 步返回 0（按钮禁用）。 */
export function prevStepIndex(index: number): number {
  return index <= 0 ? 0 : index - 1
}

export interface TourProgress {
  readonly completed: boolean
  readonly stepIndex: number
}

export const EMPTY_BASE_TOUR: TourProgress = { completed: false, stepIndex: 0 }
export const SKIPPED_BASE_TOUR: TourProgress = { completed: true, stepIndex: 0 }
export const EMPTY_ADVANCED_TOUR: TourProgress = { completed: false, stepIndex: 0 }

export function progressLabel(tour: TourId, index: number): string {
  return `${index + 1} / ${tourSteps(tour).length}`
}

/** 越界的进度值一律夹回合法范围（旧库或被手改过也不能让引导崩）。 */
export function clampTourProgress(tour: TourId, progress: TourProgress): TourProgress {
  const max = tourSteps(tour).length - 1
  const stepIndex = Number.isFinite(progress.stepIndex)
    ? Math.min(Math.max(0, Math.trunc(progress.stepIndex)), max)
    : 0
  return { completed: progress.completed === true, stepIndex }
}

/**
 * 首屏要不要问「继续吗」：上次没走完（stepIndex > 0 且未完成）才问（design §8.6）。
 * 第 0 步就退出的不算「没走完」，不打扰。
 */
export function shouldPromptResume(progress: TourProgress): boolean {
  return !progress.completed && progress.stepIndex > 0
}
