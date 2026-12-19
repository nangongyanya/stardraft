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
export const fontFamilySchema = z.enum(['system', 'simsun', 'microsoft-yahei', 'kaiti'])

export const typographySettingsSchema = z
  .object({
    fontFamily: fontFamilySchema,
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
    orderedClientIds: z.array(z.uuid()).min(1),
  })
  .strict()

export const batchRequestSchema = z.object({ batchId: z.uuid() }).strict()
export const workPackageExportRequestSchema = z.object({ workId: idSchema }).strict()

export const workPackageManifestSchema = z
  .object({
    format: z.literal('stardraft-work-package'),
    version: z.literal(1),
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

export function zodFieldErrors(error: z.ZodError): Record<string, string> {
  const fieldErrors: Record<string, string> = {}
  for (const issue of error.issues) {
    const first = issue.path[0]
    const key = first === undefined ? '_form' : String(first)
    if (fieldErrors[key] === undefined) fieldErrors[key] = issue.message
  }
  return fieldErrors
}
