import { z } from 'zod'
import {
  BOOK_TITLE_MAX,
  CHAPTER_TITLE_MAX,
  GENRE_MAX,
  SYNOPSIS_MAX,
  VOLUME_TITLE_MAX,
} from './defaults'

export const codePointLength = (value: string): number => Array.from(value).length

function limitedTitle(max: number, emptyMessage: string, tooLongMessage: string) {
  return z
    .string()
    .trim()
    .superRefine((value, ctx) => {
      const length = codePointLength(value)
      if (length === 0) {
        ctx.addIssue({ code: 'custom', message: emptyMessage })
      } else if (length > max) {
        ctx.addIssue({ code: 'custom', message: tooLongMessage })
      }
    })
}

export const workTitleSchema = limitedTitle(
  BOOK_TITLE_MAX,
  '请输入书名',
  `书名不能超过 ${BOOK_TITLE_MAX} 个字符`,
)
export const chapterTitleSchema = limitedTitle(
  CHAPTER_TITLE_MAX,
  '请输入章节标题',
  `章节标题不能超过 ${CHAPTER_TITLE_MAX} 个字符`,
)
export const volumeTitleSchema = limitedTitle(
  VOLUME_TITLE_MAX,
  '请输入卷名',
  `卷名不能超过 ${VOLUME_TITLE_MAX} 个字符`,
)

export const genreSchema = z
  .string()
  .nullable()
  .transform((value) => (value ?? '').trim())
  .superRefine((value, ctx) => {
    if (codePointLength(value) > GENRE_MAX) {
      ctx.addIssue({ code: 'custom', message: `类型不能超过 ${GENRE_MAX} 个字符` })
    }
  })
  .transform((value) => (value.length === 0 ? null : value))

export const synopsisSchema = z
  .string()
  .transform((value) => value.trim())
  .superRefine((value, ctx) => {
    if (codePointLength(value) > SYNOPSIS_MAX) {
      ctx.addIssue({ code: 'custom', message: `简介不能超过 ${SYNOPSIS_MAX} 个字符` })
    }
  })

function optionalPositiveInteger(message: string) {
  return z
    .number()
    .nullable()
    .superRefine((value, ctx) => {
      if (value !== null && (!Number.isSafeInteger(value) || value <= 0)) {
        ctx.addIssue({ code: 'custom', message })
      }
    })
}

export const targetWordsSchema = optionalPositiveInteger('目标字数需为正整数，或留空')
export const dailyGoalSchema = optionalPositiveInteger('每日目标需为正整数，或留空')

export const workInputSchema = z
  .object({
    title: workTitleSchema,
    genre: genreSchema,
    synopsis: synopsisSchema,
    targetWords: targetWordsSchema,
  })
  .strict()

export const themeSchema = z.enum(['system', 'light', 'dark'])
/** system / SD-<id> / 手输字体名；只限长度，不锁死清单（P-2 字体三条路）。 */
export const fontFamilySchema = z.string().trim().min(1).max(120)

export const typographySettingsSchema = z
  .object({
    fontFamily: fontFamilySchema,
    // 旧数据没有这个字段：给默认值，避免整块排版设置被判定非法而回退
    uiFontFamily: fontFamilySchema.default('system'),
    fontSizePx: z.number().min(14, '字号范围为 14–28px').max(28, '字号范围为 14–28px'),
    lineHeight: z.number().min(1.4, '行高范围为 1.4–2.4').max(2.4, '行高范围为 1.4–2.4'),
    paragraphSpacingPx: z
      .number()
      .min(0, '段间距范围为 0–32px')
      .max(32, '段间距范围为 0–32px'),
    firstLineIndentChars: z
      .number()
      .min(0, '首行缩进范围为 0–4 字符')
      .max(4, '首行缩进范围为 0–4 字符'),
    pageWidthPx: z.number().min(560, '页宽范围为 560–960px').max(960, '页宽范围为 560–960px'),
  })
  .strict()

const pmMarkSchema = z.object({ type: z.enum(['bold', 'italic']) }).strict()

const pmTextSchema = z
  .object({
    type: z.literal('text'),
    text: z.string().min(1),
    marks: z.array(pmMarkSchema).max(2).optional(),
  })
  .strict()

const pmParagraphSchema = z
  .object({
    type: z.literal('paragraph'),
    content: z.array(pmTextSchema).optional(),
  })
  .strict()

export const pmDocSchema = z
  .object({
    type: z.literal('doc'),
    content: z.array(pmParagraphSchema).optional(),
  })
  .strict()

export const idSchema = z.uuid()
export const idListSchema = z.array(idSchema)

export const windowStateSchema = z
  .object({
    x: z.number().finite(),
    y: z.number().finite(),
    width: z.number().finite().positive(),
    height: z.number().finite().positive(),
    isMaximized: z.boolean(),
  })
  .strict()

export const emptyRequestSchema = z.undefined()

/** Upper bound mirrors the clipboard payloads we already send (bundle copy, prompt copy). */
export const copyTextRequestSchema = z.object({ text: z.string().max(5_000_000) })

export const openRepositoryRequestSchema = z.object({ channel: z.enum(['gitee', 'github']) }).strict()

/** 邀请码：允许中文，长度按「去空白后 1–64 字」收，具体对不对交给码表判断。 */
export const inviteRedeemRequestSchema = z
  .object({ code: z.string().trim().min(1, '请先填邀请码').max(64) })
  .strict()

export const workIdRequestSchema = z.object({ workId: idSchema }).strict()
export const workUpdateRequestSchema = z
  .object({ workId: idSchema, input: workInputSchema })
  .strict()

export const workspaceGetRequestSchema = z.object({ workId: idSchema }).strict()
export const markChapterOpenedRequestSchema = z
  .object({ workId: idSchema, chapterId: idSchema })
  .strict()

export const chapterGetRequestSchema = z.object({ chapterId: idSchema }).strict()
export const chapterCreateRequestSchema = z.object({ volumeId: idSchema }).strict()
export const saveDraftRequestSchema = z
  .object({
    chapterId: idSchema,
    title: chapterTitleSchema,
    content: pmDocSchema,
  })
  .strict()
export const chapterRenameRequestSchema = z
  .object({ chapterId: idSchema, title: chapterTitleSchema })
  .strict()
export const chapterDeleteRequestSchema = z.object({ chapterId: idSchema }).strict()
export const chaptersReorderRequestSchema = z
  .object({ volumeId: idSchema, orderedChapterIds: idListSchema })
  .strict()

export const chapterStatusSchema = z.enum([
  'draft',
  'needs_revision',
  'completed',
  'published',
])

export const chapterStatusUpdateRequestSchema = z
  .object({ chapterId: idSchema, status: chapterStatusSchema })
  .strict()

const expectedTextSchema = z.string()

export const workOutlineSaveRequestSchema = z
  .object({ workId: idSchema, text: z.string(), expectedText: expectedTextSchema.optional() })
  .strict()

export const chapterOutlineSaveRequestSchema = z
  .object({ chapterId: idSchema, text: z.string(), expectedText: expectedTextSchema.optional() })
  .strict()

export const volumeCreateRequestSchema = z.object({ workId: idSchema }).strict()
export const volumeRenameRequestSchema = z
  .object({ volumeId: idSchema, title: volumeTitleSchema })
  .strict()
export const volumeDeleteRequestSchema = z.object({ volumeId: idSchema }).strict()
export const volumesReorderRequestSchema = z
  .object({ workId: idSchema, orderedVolumeIds: idListSchema })
  .strict()

export const setThemeRequestSchema = z.object({ theme: themeSchema }).strict()
export const setTypographyRequestSchema = z
  .object({ typography: typographySettingsSchema })
  .strict()
export const setDailyGoalRequestSchema = z.object({ dailyGoal: dailyGoalSchema }).strict()

export const exportRequestSchema = z
  .object({
    workId: idSchema,
    format: z.enum(['txt', 'markdown', 'docx', 'epub']),
    selectedChapterIds: z.array(idSchema).min(1),
    includeVolumeTitles: z.boolean(),
    titleFormat: z.enum(['original', 'numbered']),
    includeWorkInfo: z.boolean(),
    mode: z.enum(['single', 'perChapter']).optional(),
  })
  .strict()

export const exportFilesRequestSchema = z
  .object({
    workId: idSchema,
    format: z.enum(['txt', 'markdown', 'docx', 'epub']),
    selectedChapterIds: z.array(idSchema).min(1),
    nameOptions: z
      .object({
        seqWidth: z.union([z.literal(4), z.literal(2), z.literal(0)]),
        includeTitle: z.boolean(),
        volumeFolders: z.boolean(),
      })
      .strict(),
    conflict: z.enum(['addSuffix', 'skip']),
    includeVolumeTitles: z.boolean(),
    titleFormat: z.enum(['original', 'numbered']),
    includeWorkInfo: z.boolean(),
  })
  .strict()
  .refine((value) => value.nameOptions.seqWidth !== 0 || value.nameOptions.includeTitle, {
    message: '序号与章节标题至少要保留一个。',
  })

export const importHeadingPatternSchema = z.enum([
  'di-nzhang',
  'chapter-n',
  'markdown-h2',
  'bracket',
  'custom',
])

export const importSplitRulesSchema = z
  .object({
    heading: z
      .object({ pattern: importHeadingPatternSchema, custom: z.string().max(200) })
      .strict()
      .nullable(),
    separator: z
      .object({ tokens: z.array(z.string().max(20)).max(10) })
      .strict()
      .nullable(),
  })
  .strict()

export const importPreviewRequestSchema = z
  .object({
    paths: z.array(z.string().min(1).max(1000)).min(1).max(50),
    rules: importSplitRulesSchema,
    volumeId: idSchema.nullable(),
  })
  .strict()

export const importPreviewEditRequestSchema = z
  .object({
    batchId: z.uuid(),
    op: z.enum(['merge', 'split', 'rename', 'ignore', 'restore', 'reset', 'setIgnoreTarget']),
    candidateIds: z.array(z.uuid()).max(500),
    title: z.string().max(200).optional(),
    paragraphIndex: z.number().int().min(0).max(100_000).optional(),
    ignoredLine: z.number().int().min(0).max(1_000_000).optional(),
    target: z.enum(['prev', 'next']).nullable().optional(),
  })
  .strict()

export const chapterMoveRequestSchema = z
  .object({
    chapterIds: z.array(idSchema).min(1).max(2000),
    targetVolumeId: idSchema,
    beforeChapterId: idSchema.nullable(),
  })
  .strict()

export const snapshotChapterRequestSchema = z.object({ chapterId: idSchema }).strict()
export const snapshotRequestSchema = z.object({ snapshotId: idSchema }).strict()
export const snapshotManualRequestSchema = z
  .object({ chapterId: idSchema, note: z.string().max(100).nullable().optional() })
  .strict()

export const trashItemRequestSchema = z
  .object({ itemType: z.enum(['work', 'volume', 'chapter']), itemId: idSchema })
  .strict()

export const backupRestoreRequestSchema = z
  .object({ backupId: z.string().min(1).max(200) })
  .strict()

export const textImportCommitRequestSchema = z
  .object({
    batchId: z.uuid(),
    volumeId: idSchema,
    items: z
      .array(z.object({ candidateId: z.uuid(), title: z.string().max(200) }).strict())
      .min(1),
    conflict: z.enum(['append', 'skip']),
  })
  .strict()

export const batchRequestSchema = z.object({ batchId: z.uuid() }).strict()
export const workPackageExportRequestSchema = z
  .object({ workId: idSchema, format: z.enum(['package', 'readable']).optional() })
  .strict()

export const plotThreadTypeSchema = z.enum(['plot_thread', 'foreshadowing'])
export const plotThreadStatusSchema = z.enum([
  'not_started',
  'in_progress',
  'resolved',
  'not_planted',
  'planted',
  'paid_off',
])

export function isPlotThreadStatusForType(
  type: z.infer<typeof plotThreadTypeSchema>,
  status: z.infer<typeof plotThreadStatusSchema>,
): boolean {
  return type === 'plot_thread'
    ? status === 'not_started' || status === 'in_progress' || status === 'resolved'
    : status === 'not_planted' || status === 'planted' || status === 'paid_off'
}

export const plotThreadNameSchema = limitedTitle(
  100,
  '请输入名称',
  '名称不能超过 100 个字符',
)

export const plotThreadListRequestSchema = z
  .object({
    workId: idSchema,
    type: plotThreadTypeSchema.optional(),
    status: plotThreadStatusSchema.optional(),
    chapterId: idSchema.optional(),
  })
  .strict()

export const plotThreadGetRequestSchema = z.object({ threadId: idSchema }).strict()
export const plotThreadChapterRequestSchema = z.object({ chapterId: idSchema }).strict()

export const plotThreadCreateRequestSchema = z
  .object({
    workId: idSchema,
    name: plotThreadNameSchema,
    type: plotThreadTypeSchema,
    status: plotThreadStatusSchema,
    notes: z.string(),
    chapterIds: z.array(idSchema),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (!isPlotThreadStatusForType(value.type, value.status)) {
      ctx.addIssue({ code: 'custom', path: ['status'], message: '状态与类型不匹配' })
    }
  })

export const plotThreadUpdateRequestSchema = z
  .object({
    threadId: idSchema,
    name: plotThreadNameSchema,
    status: plotThreadStatusSchema,
    notes: z.string(),
    chapterIds: z.array(idSchema),
  })
  .strict()

export const plotThreadDeleteRequestSchema = z.object({ threadId: idSchema }).strict()

export const searchQueryRequestSchema = z
  .object({
    query: z.string().superRefine((value, ctx) => {
      const length = codePointLength(value.trim())
      if (length < 2) ctx.addIssue({ code: 'custom', message: '至少输入 2 个字符' })
      else if (length > 100) ctx.addIssue({ code: 'custom', message: '搜索内容最多 100 个字符' })
    }),
    workId: idSchema.optional(),
    volumeId: idSchema.optional(),
    chapterId: idSchema.optional(),
    offset: z.number().int().min(0).optional(),
    limit: z.number().int().min(1).max(50).optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.volumeId !== undefined && value.workId === undefined) {
      ctx.addIssue({ code: 'custom', path: ['volumeId'], message: '按卷筛选前请先选择作品' })
    }
    if (value.chapterId !== undefined && value.workId === undefined) {
      ctx.addIssue({ code: 'custom', path: ['chapterId'], message: '按章筛选前请先选择作品' })
    }
  })

export const searchRebuildRequestSchema = z.undefined()

export const settingEntityTypeSchema = z.enum([
  'character',
  'creature',
  'location',
  'faction',
  'item',
  'world_rule',
])

const settingEntityNameSchema = z
  .string()
  .trim()
  .superRefine((value, ctx) => {
    const length = codePointLength(value)
    if (length === 0) ctx.addIssue({ code: 'custom', message: '请输入名称' })
    else if (length > 100) ctx.addIssue({ code: 'custom', message: '名称不能超过 100 个字符' })
  })

const settingAliasSchema = z
  .string()
  .trim()
  .superRefine((value, ctx) => {
    const length = codePointLength(value)
    if (length === 0) ctx.addIssue({ code: 'custom', message: '别名不能为空' })
    else if (length > 100) ctx.addIssue({ code: 'custom', message: '别名不能超过 100 个字符' })
  })

const settingAliasesSchema = z
  .array(settingAliasSchema)
  .superRefine((value, ctx) => {
    if (new Set(value).size > 20) {
      ctx.addIssue({ code: 'custom', message: '最多添加 20 个别名' })
    }
  })

const settingTagSchema = z
  .string()
  .trim()
  .superRefine((value, ctx) => {
    const length = codePointLength(value)
    if (length === 0) ctx.addIssue({ code: 'custom', message: '标签不能为空' })
    else if (length > 20) ctx.addIssue({ code: 'custom', message: '标签不能超过 20 个字符' })
  })

const settingTagsSchema = z
  .array(settingTagSchema)
  .superRefine((value, ctx) => {
    if (new Set(value).size > 20) {
      ctx.addIssue({ code: 'custom', message: '最多添加 20 个标签' })
    }
  })

const settingSummarySchema = z.string().superRefine((value, ctx) => {
  if (codePointLength(value) > 500) {
    ctx.addIssue({ code: 'custom', message: '摘要不能超过 500 个字符' })
  }
})

const settingTimelineTitleSchema = z
  .string()
  .trim()
  .superRefine((value, ctx) => {
    const length = codePointLength(value)
    if (length === 0) ctx.addIssue({ code: 'custom', message: '请输入事件标题' })
    else if (length > 100) ctx.addIssue({ code: 'custom', message: '事件标题不能超过 100 个字符' })
  })

const settingTimeLabelSchema = z.string().trim().superRefine((value, ctx) => {
  if (codePointLength(value) > 50) {
    ctx.addIssue({ code: 'custom', message: '时间标签不能超过 50 个字符' })
  }
})

const settingRelationshipNameSchema = z
  .string()
  .trim()
  .superRefine((value, ctx) => {
    const length = codePointLength(value)
    if (length === 0) ctx.addIssue({ code: 'custom', message: '请输入关系名称' })
    else if (length > 100) ctx.addIssue({ code: 'custom', message: '关系名称不能超过 100 个字符' })
  })

export const createSettingEntityRequestSchema = z
  .object({
    workId: idSchema,
    type: settingEntityTypeSchema,
    name: settingEntityNameSchema,
    aliases: settingAliasesSchema,
    tags: settingTagsSchema,
    summary: settingSummarySchema,
    details: z.string(),
    chapterIds: z.array(idSchema).max(5000),
  })
  .strict()

export const updateSettingEntityRequestSchema = z
  .object({
    entityId: idSchema,
    type: settingEntityTypeSchema,
    name: settingEntityNameSchema,
    aliases: settingAliasesSchema,
    tags: settingTagsSchema,
    summary: settingSummarySchema,
    details: z.string(),
    chapterIds: z.array(idSchema).max(5000),
  })
  .strict()

export const settingEntityIdRequestSchema = z.object({ entityId: idSchema }).strict()
export const settingLibraryWorkRequestSchema = z.object({ workId: idSchema }).strict()
export const settingLibraryChapterRequestSchema = z.object({ chapterId: idSchema }).strict()
export const setEntityChapterLinkRequestSchema = z
  .object({ entityId: idSchema, chapterId: idSchema, linked: z.boolean() })
  .strict()
export const setTimelineChapterLinkRequestSchema = z
  .object({ eventId: idSchema, chapterId: idSchema, linked: z.boolean() })
  .strict()

export const createCharacterRelationshipRequestSchema = z
  .object({
    workId: idSchema,
    characterAId: idSchema,
    characterBId: idSchema,
    name: settingRelationshipNameSchema,
    description: z.string(),
  })
  .strict()

export const updateCharacterRelationshipRequestSchema = z
  .object({
    relationshipId: idSchema,
    characterAId: idSchema,
    characterBId: idSchema,
    name: settingRelationshipNameSchema,
    description: z.string(),
  })
  .strict()

export const relationshipIdRequestSchema = z.object({ relationshipId: idSchema }).strict()

const timelineTimeKindSchema = z.enum(['ordered', 'relative', 'unknown'])
const timelineChapterRoleSchema = z
  .object({ chapterId: idSchema, narrativeRole: z.enum(['present', 'flashback', 'mentioned']) })
  .strict()

export const createTimelineEventRequestSchema = z
  .object({
    workId: idSchema,
    title: settingTimelineTitleSchema,
    timeLabel: settingTimeLabelSchema,
    description: z.string(),
    chapterIds: z.array(idSchema).max(5000),
    timeKind: timelineTimeKindSchema.optional(),
    chapterRoles: z.array(timelineChapterRoleSchema).max(5000).optional(),
  })
  .strict()

export const updateTimelineEventRequestSchema = z
  .object({
    eventId: idSchema,
    title: settingTimelineTitleSchema,
    timeLabel: settingTimeLabelSchema,
    description: z.string(),
    chapterIds: z.array(idSchema).max(5000),
    timeKind: timelineTimeKindSchema.optional(),
    chapterRoles: z.array(timelineChapterRoleSchema).max(5000).optional(),
  })
  .strict()

export const timelineEventIdRequestSchema = z.object({ eventId: idSchema }).strict()

export const reorderTimelineEventsRequestSchema = z
  .object({
    workId: idSchema,
    orderedEventIds: z.array(idSchema),
  })
  .strict()

const materialTitleSchema = z
  .string()
  .transform((value) => value.trim())
  .superRefine((value, ctx) => {
    const length = codePointLength(value)
    if (length === 0) ctx.addIssue({ code: 'custom', message: '请输入素材标题' })
    else if (length > 100) ctx.addIssue({ code: 'custom', message: '标题不能超过 100 个字符' })
  })

const materialBodySchema = z
  .string()
  .transform((value) => value.trim())
  .superRefine((value, ctx) => {
    const length = codePointLength(value)
    if (length === 0) ctx.addIssue({ code: 'custom', message: '请输入素材正文' })
    else if (length > 5000) ctx.addIssue({ code: 'custom', message: '正文不能超过 5,000 个字符' })
  })

const materialTagSchema = z
  .string()
  .transform((value) => value.trim())
  .superRefine((value, ctx) => {
    const length = codePointLength(value)
    if (length === 0) ctx.addIssue({ code: 'custom', message: '标签不能为空' })
    else if (length > 20) ctx.addIssue({ code: 'custom', message: '标签不能超过 20 个字符' })
  })

const materialTagsSchema = z
  .array(materialTagSchema)
  .transform((tags) => Array.from(new Set(tags)))
  .superRefine((value, ctx) => {
    if (value.length > 10) ctx.addIssue({ code: 'custom', message: '最多添加 10 个标签' })
  })

const materialSourceSchema = z
  .string()
  .transform((value) => value.trim())
  .superRefine((value, ctx) => {
    if (codePointLength(value) > 200) {
      ctx.addIssue({ code: 'custom', message: '来源不能超过 200 个字符' })
    }
    if (/[\r\n]/.test(value)) ctx.addIssue({ code: 'custom', message: '来源不能包含换行' })
  })

export const materialInputSchema = z
  .object({
    title: materialTitleSchema,
    body: materialBodySchema,
    tags: materialTagsSchema,
    source: materialSourceSchema,
  })
  .strict()

export const materialIdRequestSchema = z.object({ id: idSchema }).strict()
export const materialUpdateRequestSchema = z
  .object({ id: idSchema, input: materialInputSchema })
  .strict()
export const materialsListRequestSchema = z
  .object({
    query: z.string().max(200).optional(),
    tag: z.string().max(20).nullable().optional(),
  })
  .strict()

export const customTermInputSchema = z
  .string()
  .transform((value) => value.trim())
  .superRefine((value, ctx) => {
    const length = codePointLength(value)
    if (length === 0) ctx.addIssue({ code: 'custom', message: '请输入词条' })
    else if (length > 32) ctx.addIssue({ code: 'custom', message: '词条不能超过 32 个字符' })
    if (/[\r\n]/.test(value)) ctx.addIssue({ code: 'custom', message: '词条不能包含换行' })
  })

export const addCustomTermRequestSchema = z.object({ term: customTermInputSchema }).strict()
export const removeCustomTermRequestSchema = z.object({ termKey: z.string().min(1).max(200) }).strict()
export const preflightStartCheckRequestSchema = z.object({ workId: idSchema }).strict()
export const preflightJobIdRequestSchema = z.object({ jobId: idSchema }).strict()

export const writingStatsRequestSchema = z
  .object({
    anchorDay: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/u, '日期格式无效')
      .nullable()
      .optional(),
  })
  .strict()

export const workTemplateIdSchema = z.enum([
  'eastern-fantasy',
  'urban-mystery',
  'western-fantasy',
])
export const createWorkFromTemplateRequestSchema = z
  .object({ input: workInputSchema, templateId: workTemplateIdSchema })
  .strict()

export const workPackageManifestSchema = z
  .object({
    format: z.literal('stardraft-work-package'),
    version: z.union([
      z.literal(1),
      z.literal(2),
      z.literal(3),
      z.literal(4),
      z.literal(5),
      z.literal(6),
    ]),
    exportedAt: z.number(),
    appVersion: z.string(),
  })
  .strict()

export const workPackageChapterSchema = z
  .object({ title: chapterTitleSchema, content: pmDocSchema })
  .strict()

export const workPackageVolumeSchema = z
  .object({ title: volumeTitleSchema, chapters: z.array(workPackageChapterSchema) })
  .strict()

export const workPackagePayloadSchema = z
  .object({
    title: workTitleSchema,
    genre: genreSchema,
    synopsis: synopsisSchema,
    targetWords: targetWordsSchema,
    volumes: z.array(workPackageVolumeSchema).min(1),
  })
  .strict()

export const workPackageV2ChapterSchema = z
  .object({
    key: z.string().min(1).max(200),
    title: chapterTitleSchema,
    content: pmDocSchema,
    status: chapterStatusSchema,
    outline: z.string(),
  })
  .strict()

export const workPackageV2VolumeSchema = z
  .object({ title: volumeTitleSchema, chapters: z.array(workPackageV2ChapterSchema) })
  .strict()

export const workPackageV2PlotThreadSchema = z
  .object({
    name: plotThreadNameSchema,
    type: plotThreadTypeSchema,
    status: plotThreadStatusSchema,
    notes: z.string(),
    chapterKeys: z.array(z.string().min(1).max(200)),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (!isPlotThreadStatusForType(value.type, value.status)) {
      ctx.addIssue({ code: 'custom', path: ['status'], message: '状态与类型不匹配' })
    }
  })

export const workPackageV2PayloadSchema = z
  .object({
    title: workTitleSchema,
    genre: genreSchema,
    synopsis: synopsisSchema,
    targetWords: targetWordsSchema,
    workOutline: z.string(),
    volumes: z.array(workPackageV2VolumeSchema).min(1),
    plotThreads: z.array(workPackageV2PlotThreadSchema),
  })
  .strict()

const workPackageKeySchema = z.string().min(1).max(200)

export const workPackageV3SettingEntitySchema = z
  .object({
    key: workPackageKeySchema,
    type: settingEntityTypeSchema,
    name: settingEntityNameSchema,
    aliases: settingAliasesSchema,
    tags: settingTagsSchema,
    summary: settingSummarySchema,
    details: z.string(),
    chapterKeys: z.array(workPackageKeySchema),
  })
  .strict()

export const workPackageV3CharacterRelationshipSchema = z
  .object({
    characterAKey: workPackageKeySchema,
    characterBKey: workPackageKeySchema,
    name: settingRelationshipNameSchema,
    description: z.string(),
  })
  .strict()

export const workPackageV3TimelineEventSchema = z
  .object({
    title: settingTimelineTitleSchema,
    timeLabel: settingTimeLabelSchema,
    description: z.string(),
    chapterKeys: z.array(workPackageKeySchema),
  })
  .strict()

export const workPackageV3PayloadSchema = z
  .object({
    title: workTitleSchema,
    genre: genreSchema,
    synopsis: synopsisSchema,
    targetWords: targetWordsSchema,
    workOutline: z.string(),
    volumes: z.array(workPackageV2VolumeSchema).min(1),
    plotThreads: z.array(workPackageV2PlotThreadSchema),
    settingEntities: z.array(workPackageV3SettingEntitySchema),
    characterRelationships: z.array(workPackageV3CharacterRelationshipSchema),
    timelineEvents: z.array(workPackageV3TimelineEventSchema),
  })
  .strict()

const workPackageV4EvidenceSchema = z
  .object({
    chapterKey: workPackageKeySchema.nullable(),
    chapterTitle: z.string().max(200),
    quoteText: z.string().trim().min(1).max(2000),
    createdAt: z.number(),
  })
  .strict()

const workPackageV4StoryEntrySchema = z
  .object({
    key: workPackageKeySchema,
    kind: z.enum(['fact', 'state', 'rule', 'knowledge', 'observation']),
    subjectEntityKey: workPackageKeySchema.nullable(),
    predicateKey: z.string().trim().min(1).max(80),
    valueText: z.string().max(500),
    payload: z.record(z.string(), z.unknown()),
    statement: z.string().trim().min(1).max(2000),
    scopeFromChapterKey: workPackageKeySchema.nullable(),
    scopeToChapterKey: workPackageKeySchema.nullable(),
    storyTimeText: z.string().max(200),
    status: z.enum(['confirmed', 'locked', 'void']),
    origin: z.enum(['manual', 'ai_confirmed']),
    notes: z.string().max(1000),
    version: z.number().int().positive(),
    createdAt: z.number(),
    updatedAt: z.number(),
    confirmedAt: z.number().nullable(),
    lockedAt: z.number().nullable(),
    voidedAt: z.number().nullable(),
    evidence: z.array(workPackageV4EvidenceSchema).max(20),
  })
  .strict()

const workPackageV4CommitmentEvidenceSchema = z
  .object({
    chapterKey: workPackageKeySchema.nullable(),
    chapterTitle: z.string().max(200),
    quoteText: z.string().trim().min(1).max(2000),
    kind: z.enum(['progress', 'resolved']),
    createdAt: z.number(),
  })
  .strict()

const workPackageV4CommitmentSchema = z
  .object({
    trackingState: z.enum(['tracking', 'resolved', 'abandoned']),
    expectedFromChapterKey: workPackageKeySchema.nullable(),
    expectedToChapterKey: workPackageKeySchema.nullable(),
    lastProgressChapterKey: workPackageKeySchema.nullable(),
    resolvedChapterKey: workPackageKeySchema.nullable(),
    reason: z.string().max(1000),
    updatedAt: z.number(),
    evidence: z.array(workPackageV4CommitmentEvidenceSchema).max(200),
  })
  .strict()

export const workPackageV4PlotThreadSchema = z
  .object({
    key: workPackageKeySchema,
    name: plotThreadNameSchema,
    type: plotThreadTypeSchema,
    status: plotThreadStatusSchema,
    notes: z.string(),
    chapterKeys: z.array(z.string().min(1).max(200)),
    commitment: workPackageV4CommitmentSchema.nullable(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (!isPlotThreadStatusForType(value.type, value.status)) {
      ctx.addIssue({ code: 'custom', path: ['status'], message: '状态与类型不匹配' })
    }
  })

const workPackageV4VolumeSchema = z
  .object({ key: workPackageKeySchema, title: volumeTitleSchema, chapters: z.array(workPackageV2ChapterSchema) })
  .strict()

const workPackageV4TimelineEventSchema = z
  .object({
    key: workPackageKeySchema,
    title: settingTimelineTitleSchema,
    timeLabel: settingTimeLabelSchema,
    description: z.string(),
    timeKind: z.enum(['ordered', 'relative', 'unknown']),
    links: z
      .array(z.object({ chapterKey: workPackageKeySchema, narrativeRole: z.enum(['present', 'flashback', 'mentioned']) }).strict())
      .max(5000),
  })
  .strict()

const workPackageV4SummarySchema = z
  .object({
    key: workPackageKeySchema,
    targetKind: z.enum(['chapter', 'volume']),
    targetKey: workPackageKeySchema,
    targetTitleSnapshot: z.string().max(200),
    content: z.string().trim().min(1).max(4000),
    status: z.enum(['draft', 'confirmed', 'superseded']),
    origin: z.enum(['manual', 'ai']),
    providerName: z.string().max(100).nullable(),
    model: z.string().max(100).nullable(),
    sourceHash: z.string().max(128),
    stale: z.boolean(),
    generatedAt: z.number().nullable(),
    confirmedAt: z.number().nullable(),
    createdAt: z.number(),
    updatedAt: z.number(),
    version: z.number().int().positive(),
  })
  .strict()

const workPackageV4VoiceSampleSchema = z
  .object({
    chapterKey: workPackageKeySchema.nullable(),
    chapterTitle: z.string().max(200),
    quoteText: z.string().trim().min(1).max(2000),
    note: z.string().max(500),
    createdAt: z.number(),
  })
  .strict()

const workPackageV4VoiceProfileSchema = z
  .object({
    key: workPackageKeySchema,
    scope: z.enum(['narrative', 'character']),
    entityKey: workPackageKeySchema.nullable(),
    name: z.string().max(80),
    pov: z.string().max(80),
    tense: z.string().max(80),
    styleNotes: z.string().max(4000),
    forbiddenPhrases: z.array(z.string().max(50)).max(100),
    createdAt: z.number(),
    updatedAt: z.number(),
    version: z.number().int().positive(),
    samples: z.array(workPackageV4VoiceSampleSchema).max(200),
  })
  .strict()

export const workPackageV4PayloadSchema = z
  .object({
    title: workTitleSchema,
    genre: genreSchema,
    synopsis: synopsisSchema,
    targetWords: targetWordsSchema,
    workOutline: z.string(),
    volumes: z.array(workPackageV4VolumeSchema).min(1),
    plotThreads: z.array(workPackageV4PlotThreadSchema),
    settingEntities: z.array(workPackageV3SettingEntitySchema),
    characterRelationships: z.array(workPackageV3CharacterRelationshipSchema),
    timelineEvents: z.array(workPackageV4TimelineEventSchema),
    storyEntries: z.array(workPackageV4StoryEntrySchema).max(20000),
    storySummaries: z.array(workPackageV4SummarySchema).max(10000),
    storyVoiceProfiles: z.array(workPackageV4VoiceProfileSchema).max(2000),
  })
  .strict()

const workPackageCreationThreadSchema = z
  .object({ threadKey: z.string(), intent: z.enum(['advance', 'resolve']), note: z.string().optional() })
  .strict()

const workPackageCreationArcPlanSchema = z
  .object({
    volumeKey: z.string(),
    goal: z.string().max(4000),
    conflict: z.string().max(4000),
    turns: z.array(z.string()).max(100),
    threads: z.array(workPackageCreationThreadSchema).max(100),
    taboos: z.array(z.string()).max(100),
    status: z.enum(['draft', 'locked']),
    version: z.number().int().positive(),
    createdAt: z.number(),
    updatedAt: z.number(),
    lockedAt: z.number().nullable(),
  })
  .strict()

const workPackageCreationSceneSchema = z
  .object({
    title: z.string().max(120),
    goal: z.string().max(2000),
    obstacle: z.string().max(2000),
    turn: z.string().max(2000),
    result: z.string().max(2000),
    targetWords: z.number().int().min(0).nullable(),
    entityKeys: z.array(z.string()).max(100),
    threads: z.array(workPackageCreationThreadSchema).max(100),
    sortOrder: z.number().int().min(0),
    createdAt: z.number(),
    updatedAt: z.number(),
  })
  .strict()

const workPackageCreationChapterPlanSchema = z
  .object({
    chapterKey: z.string(),
    goal: z.string().max(4000),
    pov: z.string().max(500),
    timeLabel: z.string().max(500),
    place: z.string().max(500),
    entryState: z.string().max(4000),
    targetWords: z.number().int().min(0).nullable(),
    mustHappen: z.array(z.string()).max(100),
    mustNotHappen: z.array(z.string()).max(100),
    threads: z.array(workPackageCreationThreadSchema).max(100),
    endHook: z.string().max(4000),
    status: z.enum(['draft', 'locked']),
    version: z.number().int().positive(),
    createdAt: z.number(),
    updatedAt: z.number(),
    lockedAt: z.number().nullable(),
    scenes: z.array(workPackageCreationSceneSchema).max(60),
  })
  .strict()

export const workPackageV5PayloadSchema = workPackageV4PayloadSchema
  .extend({
    creationPlans: z
      .object({
        arcPlans: z.array(workPackageCreationArcPlanSchema).max(500),
        chapterPlans: z.array(workPackageCreationChapterPlanSchema).max(5000),
      })
      .strict(),
  })
  .strict()

/** v6 头像：实体 key + 256×256 JPEG 的 base64（上限与 core/avatar 的 512 KB 对齐）。 */
export const workPackageAvatarSchema = z
  .object({
    entityKey: workPackageKeySchema,
    data: z.string().min(1).max(700_000),
  })
  .strict()

export const workPackageV6PayloadSchema = workPackageV5PayloadSchema
  .extend({
    avatars: z.array(workPackageAvatarSchema).max(5000),
  })
  .strict()

export const aiCapabilitySchema = z.enum([
  'continue',
  'expand',
  'condense',
  'polish',
  'names',
  'chapter_outline',
  'chapter_body',
])

export const aiContextSourceKeySchema = z.enum([
  'chapter',
  'selection',
  'cursor',
  'chapter_outline',
  'work_outline',
  'linked',
  'titles',
  'previous_tail',
])

const aiNameSchema = z
  .string()
  .trim()
  .superRefine((value, ctx) => {
    const length = codePointLength(value)
    if (length < 1 || length > 60) ctx.addIssue({ code: 'custom', message: '名称需为 1–60 个字符' })
  })

const aiProviderNameSchema = z
  .string()
  .trim()
  .superRefine((value, ctx) => {
    const length = codePointLength(value)
    if (length < 1 || length > 40) ctx.addIssue({ code: 'custom', message: '配置名称需为 1–40 个字符' })
  })

const aiTextLength = (minimum: number, maximum: number, message: string) =>
  z.string().superRefine((value, ctx) => {
    const length = codePointLength(value)
    if (length < minimum || length > maximum) ctx.addIssue({ code: 'custom', message })
  })

export const aiProviderSaveRequestSchema = z
  .object({
    id: idSchema.optional(),
    name: aiProviderNameSchema,
    baseUrl: z.string().trim().min(1, '请输入 Base URL').max(2048, 'Base URL 不能超过 2048 个字符'),
    model: z.string().trim().min(1, '请输入模型名').max(200, '模型名不能超过 200 个字符'),
    apiKey: z.string().max(4096, 'API Key 过长').optional(),
    reasoningEnabled: z.boolean().optional(),
  })
  .strict()

export const aiProviderTestRequestSchema = aiProviderSaveRequestSchema

export const aiTemplateInputSchema = z
  .object({
    name: aiNameSchema,
    capability: aiCapabilitySchema,
    promptText: z.string().trim().min(1, '提示词不能为空').max(8000, '提示词不能超过 8000 个字符'),
  })
  .strict()

export const aiTemplateUpdateRequestSchema = z
  .object({ id: idSchema, input: aiTemplateInputSchema })
  .strict()

const aiPositionSchema = z.number().int().nonnegative().max(5_000_000)

export const aiPrepareRequestSchema = z
  .object({
    capability: aiCapabilitySchema,
    templateId: z.string().trim().min(1).max(200),
    workId: idSchema.nullable(),
    chapterId: idSchema.nullable(),
    selection: z.object({ from: aiPositionSchema, to: aiPositionSchema }).strict().nullable(),
    instruction: aiTextLength(0, 2000, '补充要求不能超过 2000 个字符'),
    sourceKeys: z.array(aiContextSourceKeySchema).max(8),
    limitChars: z.number().int().min(1000).max(50_000),
    truncate: z.enum(['none', 'cursor-window']),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.selection !== null && value.selection.to < value.selection.from) {
      ctx.addIssue({ code: 'custom', path: ['selection'], message: '选区范围无效。' })
    }
  })

export const aiStartRequestSchema = z
  .object({ requestId: idSchema, preparationId: idSchema })
  .strict()

export const aiRequestIdSchema = z.object({ requestId: idSchema }).strict()

export const aiHistoryBucketRequestSchema = z.object({ workId: idSchema.nullable() }).strict()

export const aiGenerationIdRequestSchema = z.object({ id: idSchema }).strict()

export const aiApplyCommitRequestSchema = z
  .object({
    generationId: idSchema,
    afterFrom: aiPositionSchema.nullable(),
    afterTo: aiPositionSchema.nullable(),
  })
  .strict()

export const aiCommitRevertRequestSchema = z
  .object({
    generationId: idSchema,
    restoredFrom: aiPositionSchema.nullable(),
    restoredTo: aiPositionSchema.nullable(),
  })
  .strict()

export function zodFieldErrors(error: z.ZodError): Record<string, string> {
  const fieldErrors: Record<string, string> = {}
  for (const issue of error.issues) {
    const first = issue.path[0]
    const key = first === undefined ? '_form' : String(first)
    if (fieldErrors[key] === undefined) fieldErrors[key] = issue.message
  }
  return fieldErrors
}

export const batchReplaceOptionsSchema = z
  .object({ caseSensitive: z.boolean(), regex: z.boolean() })
  .strict()

export const batchReplaceScopeSchema = z
  .object({
    workOutline: z.boolean(),
    chapterOutlines: z.boolean(),
    settingLibrary: z
      .object({
        summary: z.boolean(),
        detail: z.boolean(),
        relationship: z.boolean(),
        timeline: z.boolean(),
      })
      .strict()
      .nullable(),
    storyBible: z
      .object({ readable: z.boolean(), summaryDraft: z.boolean(), voiceNote: z.boolean() })
      .strict()
      .nullable(),
    materials: z.boolean(),
    chapterBody: z.enum(['none', 'all', 'volume', 'selected']),
    volumeId: idSchema.optional(),
    chapterIds: z.array(idSchema).optional(),
  })
  .strict()
  .superRefine((scope, ctx) => {
    if (scope.chapterBody === 'volume' && scope.volumeId === undefined) {
      ctx.addIssue({ code: 'custom', message: '按卷替换时需要指定卷。', path: ['volumeId'] })
    }
    if (scope.chapterBody === 'selected' && (scope.chapterIds === undefined || scope.chapterIds.length === 0)) {
      ctx.addIssue({ code: 'custom', message: '按章节替换时至少要包含一章。', path: ['chapterIds'] })
    }
  })

export const batchReplacePreviewRequestSchema = z
  .object({
    workId: idSchema,
    query: z.string().min(1, '查找内容不能为空。').max(200),
    replacement: z.string().max(2000),
    options: batchReplaceOptionsSchema,
    scope: batchReplaceScopeSchema,
  })
  .strict()

export const batchReplacePrepareRequestSchema = z.object({ workId: idSchema }).strict()

export const batchTextTargetSchema = z
  .object({
    kind: z.enum([
      'work_outline',
      'chapter_outline',
      'setting_summary',
      'setting_detail',
      'setting_relationship',
      'setting_timeline',
      'story_readable',
      'story_summary',
      'story_voice',
      'material_body',
    ]),
    id: idSchema,
    field: z.string().min(1).max(40),
    hits: z.number().int().nonnegative(),
  })
  .strict()

export const batchReplaceApplyRequestSchema = z
  .object({
    workId: idSchema,
    batchId: z.string().min(8).max(80),
    query: z.string().min(1).max(200),
    replacement: z.string().max(2000),
    options: batchReplaceOptionsSchema,
    chapterIds: z.array(idSchema).max(50),
    textTargets: z.array(batchTextTargetSchema).optional(),
  })
  .strict()

export const batchReplaceUndoRequestSchema = z.object({ batchId: z.string().min(8).max(80) }).strict()

// ---------------------------------------------------------------------------
// v1.6「个性书房与写作节律」请求校验
// ---------------------------------------------------------------------------

const hexColorSchema = z
  .string()
  .trim()
  .regex(/^#[0-9a-fA-F]{6}$/u, '颜色必须是 #RRGGBB')

export const appearanceThemeTokensSchema = z
  .object({
    canvas: hexColorSchema,
    text: hexColorSchema,
    accent: hexColorSchema,
    uiText: hexColorSchema,
    border: hexColorSchema,
  })
  .strict()

export const appearanceThemeTypographySchema = z
  .object({
    fontSizePx: z.number().min(14).max(28),
    lineHeight: z.number().min(1.4).max(2.4),
  })
  .strict()

export const appearanceThemeInputSchema = z
  .object({
    id: z.string().min(1).max(64).nullish(),
    name: z.string().trim().min(1, '主题需要名称').max(20, '名称不超过 20 个字'),
    tokens: appearanceThemeTokensSchema,
    typography: appearanceThemeTypographySchema,
  })
  .strict()

export const appearanceUpsertThemeRequestSchema = z
  .object({ theme: appearanceThemeInputSchema })
  .strict()

export const appearanceThemeIdSchema = z.object({ id: z.string().min(1).max(64) }).strict()
export const appearanceSetActiveThemeSchema = z
  .object({ id: z.string().min(1).max(64).nullable() })
  .strict()

export const appearanceThemeFileRequestSchema = z
  .object({
    action: z.enum(['import', 'export']),
    id: z.string().min(1).max(64).nullish(),
    mode: z.enum(['overwrite', 'duplicate']).optional(),
  })
  .strict()

export const appearanceFontSchema = z.object({ id: z.string().min(1).max(64) }).strict()
export const appearanceRenameFontSchema = z
  .object({ id: z.string().min(1).max(64), name: z.string().trim().min(1).max(60) })
  .strict()

export const reminderSettingsSchema = z
  .object({
    enabled: z.boolean(),
    weekdays: z.array(z.number().int().min(1).max(7)).max(7),
    time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/u, '时间格式为 HH:mm'),
    sound: z.boolean(),
  })
  .strict()

export const pomodoroSettingsSchema = z
  .object({
    focusMinutes: z.number().int().min(1).max(120),
    shortBreakMinutes: z.number().int().min(1).max(60),
    longBreakMinutes: z.number().int().min(1).max(120),
    longBreakEvery: z.number().int().min(1).max(12),
  })
  .strict()

export const writingRhythmSettingsSchema = z
  .object({
    reminder: reminderSettingsSchema,
    pomodoro: pomodoroSettingsSchema,
    hud: z
      .object({ enabled: z.boolean(), collapsed: z.boolean() })
      .strict(),
  })
  .strict()

export const setWritingRhythmRequestSchema = z
  .object({ settings: writingRhythmSettingsSchema })
  .strict()

export const tourProgressSchema = z
  .object({ completed: z.boolean(), stepIndex: z.number().int().min(0).max(20) })
  .strict()

export const setTourProgressRequestSchema = z
  .object({ tour: z.enum(['base', 'advanced']), completed: z.boolean(), stepIndex: z.number().int().min(0).max(20) })
  .strict()

export const writingBeginSessionSchema = z.object({ workId: z.string().min(1) }).strict()
export const writingHeartbeatSchema = z
  .object({ workId: z.string().min(1), chapterId: z.string().min(1).nullable() })
  .strict()
export const pomodoroActionSchema = z
  .object({ action: z.enum(['start', 'pause', 'resume', 'skip', 'stop']) })
  .strict()

export const writingTimeRequestSchema = z.object({ anchorDay: z.string().nullish() }).strict()