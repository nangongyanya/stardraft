import { and, desc, eq, isNull, lt, or } from 'drizzle-orm'
import type {
  AiCapability,
  AiContextSourceKey,
  AiContextSourceSummary,
  AiGenerationTarget,
  AiPreparedGeneration,
} from '@shared/types'
import { pmDocSchema } from '@shared/schemas'
import { inspectAiPromptTemplate, renderAiPromptTemplate, countCodePoints, assembleContextBlocks } from '@core/ai-prompt'
import { docTextBetween, buildCursorWindow, flatOffsetForDocPosition, proseMirrorContentSize } from '@core/ai-target'
import { docToText } from '@core/document'
import type { AiPromptVariable } from '@core/ai-templates'
import type { PmDoc } from '@shared/types'
import * as schema from '../../db/schema'
import type { Db } from '../../db/repositories'
import { validation } from '../../errors'
import { listSettingLibraryForChapter } from '../settingLibrary'
import { getPlotThread, listPlotThreadsForChapter } from '../plotThreads'

export const AI_SOURCE_LABELS: Record<AiContextSourceKey, string> = {
  chapter: '当前章节正文',
  selection: '当前选区',
  cursor: '光标前后文',
  chapter_outline: '当前章节大纲',
  work_outline: '作品大纲',
  linked: '关联设定与线索',
  titles: '作品与章节标题',
  previous_tail: '上一章结尾',
}

const SOURCE_ORDER: readonly AiContextSourceKey[] = [
  'selection',
  'cursor',
  'chapter',
  'chapter_outline',
  'previous_tail',
  'work_outline',
  'linked',
  'titles',
]

export interface BuiltAiContext {
  sources: AiContextSourceSummary[]
  contextChars: number
  templateChars: number
  instructionChars: number
  promptChars: number
  overLimit: boolean
  truncated: boolean
  canStart: boolean
  blockers: string[]
  renderedPrompt: string
  target: AiGenerationTarget | null
}

interface ChapterInfo {
  id: string
  title: string
  contentJson: string
  outline: string
  workId: string
  workTitle: string
  workOutline: string
  volumeSortOrder: number
  chapterSortOrder: number
}

export const PREVIOUS_CHAPTER_TAIL_CHARS = 3000

function loadChapterInfo(db: Db, workId: string, chapterId: string): ChapterInfo {
  const row = db
    .select({
      id: schema.chapters.id,
      title: schema.chapters.title,
      contentJson: schema.chapters.contentJson,
      outline: schema.chapters.outline,
      volumeWorkId: schema.volumes.workId,
      workTitle: schema.works.title,
      workOutline: schema.works.outline,
      volumeSortOrder: schema.volumes.sortOrder,
      chapterSortOrder: schema.chapters.sortOrder,
      workDeletedAt: schema.works.deletedAt,
      volumeDeletedAt: schema.volumes.deletedAt,
      chapterDeletedAt: schema.chapters.deletedAt,
    })
    .from(schema.chapters)
    .innerJoin(schema.volumes, eq(schema.volumes.id, schema.chapters.volumeId))
    .innerJoin(schema.works, eq(schema.works.id, schema.volumes.workId))
    .where(eq(schema.chapters.id, chapterId))
    .get()
  if (row === undefined || row.chapterDeletedAt !== null) throw validation('当前章节不存在或已被删除，请重新打开后再试。')
  if (row.volumeDeletedAt !== null || row.workDeletedAt !== null) throw validation('当前章节或作品已被删除，请重新打开后再试。')
  if (row.volumeWorkId !== workId) throw validation('当前章节与作品不匹配，请重新打开后再试。')
  return {
    id: row.id,
    title: row.title,
    contentJson: row.contentJson,
    outline: row.outline,
    workId,
    workTitle: row.workTitle,
    workOutline: row.workOutline,
    volumeSortOrder: row.volumeSortOrder,
    chapterSortOrder: row.chapterSortOrder,
  }
}

function previousChapterTail(db: Db, chapter: ChapterInfo): string {
  const previous = db
    .select({
      title: schema.chapters.title,
      contentJson: schema.chapters.contentJson,
    })
    .from(schema.chapters)
    .innerJoin(schema.volumes, eq(schema.volumes.id, schema.chapters.volumeId))
    .where(
      and(
        eq(schema.volumes.workId, chapter.workId),
        isNull(schema.chapters.deletedAt),
        isNull(schema.volumes.deletedAt),
        or(
          lt(schema.volumes.sortOrder, chapter.volumeSortOrder),
          and(eq(schema.volumes.sortOrder, chapter.volumeSortOrder), lt(schema.chapters.sortOrder, chapter.chapterSortOrder)),
        ),
      ),
    )
    .orderBy(desc(schema.volumes.sortOrder), desc(schema.chapters.sortOrder))
    .limit(1)
    .get()
  if (previous === undefined) return ''
  let previousDoc: PmDoc
  try {
    const parsed = pmDocSchema.safeParse(JSON.parse(previous.contentJson) as unknown)
    if (!parsed.success) throw new Error('invalid previous document')
    previousDoc = parsed.data
  } catch {
    throw validation('上一章正文无法读取，未发送生成请求。')
  }
  const text = docToText(previousDoc)
  if (text.trim().length === 0) return ''
  const characters = Array.from(text)
  const clipped = characters.length > PREVIOUS_CHAPTER_TAIL_CHARS
  const tail = clipped ? characters.slice(-PREVIOUS_CHAPTER_TAIL_CHARS).join('') : text
  return `上一章《${previous.title}》结尾${clipped ? `（最近 ${PREVIOUS_CHAPTER_TAIL_CHARS} 字）` : ''}：\n${tail}`
}

function loadWorkTitle(db: Db, workId: string): string {
  const row = db
    .select({ title: schema.works.title })
    .from(schema.works)
    .where(and(eq(schema.works.id, workId), isNull(schema.works.deletedAt)))
    .get()
  if (row === undefined) throw validation('当前作品不存在或已被删除，请重新打开后再试。')
  return row.title
}

function parseSavedDoc(contentJson: string): PmDoc {
  try {
    const parsed = pmDocSchema.safeParse(JSON.parse(contentJson) as unknown)
    if (parsed.success) return parsed.data
  } catch {
    // fall through to the user-facing validation message
  }
  throw validation('当前章节正文无法读取，未发送生成请求。')
}

function linkedContext(db: Db, chapterId: string): string {
  const lookup = listSettingLibraryForChapter(db, chapterId)
  const blocks: string[] = []
  for (const entity of lookup.entities) {
    const header = `[设定·${entity.type}] ${entity.name}`
    const aliases = entity.aliases.length > 0 ? `；别名：${entity.aliases.join('、')}` : ''
    const tags = entity.tags.length > 0 ? `；标签：${entity.tags.join('、')}` : ''
    const summary = entity.summary.trim()
    blocks.push(`${header}${aliases}${tags}${summary.length > 0 ? `\n${summary}` : ''}`)
  }
  for (const event of lookup.timelineEvents) {
    const details = event.description.trim()
    blocks.push(`[时间线] ${event.timeLabel} · ${event.title}${details.length > 0 ? `\n${details}` : ''}`)
  }
  for (const summary of listPlotThreadsForChapter(db, chapterId)) {
    const detail = getPlotThread(db, summary.id)
    const notes = detail.notes.trim()
    blocks.push(`[${detail.type === 'foreshadowing' ? '伏笔' : '情节线'}] ${detail.name}（${detail.status}）${notes.length > 0 ? `\n${notes}` : ''}`)
  }
  return blocks.join('\n\n')
}

function targetAndSelection(
  capability: AiCapability,
  chapter: ChapterInfo | null,
  selection: { from: number; to: number } | null,
): { target: AiGenerationTarget | null; doc: PmDoc | null; selectedText: string } {
  if (capability === 'names') return { target: null, doc: null, selectedText: '' }
  if (chapter === null) throw validation('请先打开作品中的章节。')
  if (capability === 'chapter_outline') {
    return {
      target: { kind: 'outline', workId: chapter.workId, chapterId: chapter.id, expectedOutline: chapter.outline },
      doc: null,
      selectedText: '',
    }
  }
  if (capability === 'chapter_body') {
    const doc = parseSavedDoc(chapter.contentJson)
    const beforeText = docToText(doc)
    return {
      target: {
        kind: 'body',
        workId: chapter.workId,
        chapterId: chapter.id,
        mode: 'replace_all',
        from: 0,
        to: proseMirrorContentSize(doc),
        expectedText: beforeText,
      },
      doc,
      selectedText: '',
    }
  }
  if (selection === null) throw validation('请先在正文中放置光标或选择文字。')
  const doc = parseSavedDoc(chapter.contentJson)
  const size = proseMirrorContentSize(doc)
  if (selection.from < 0 || selection.to < selection.from || selection.to > size) {
    throw validation('正文选区或光标位置无效，请重新选择。')
  }
  const selectedText = docTextBetween(doc, selection.from, selection.to)
  if (capability === 'continue') {
    const insertAt = selection.to
    return {
      target: { kind: 'body', workId: chapter.workId, chapterId: chapter.id, mode: 'insert', from: insertAt, to: insertAt, expectedText: '' },
      doc,
      selectedText,
    }
  }
  if (selectedText.trim().length === 0) throw validation('请先在正文选中要处理的非空文字。')
  return {
    target: { kind: 'body', workId: chapter.workId, chapterId: chapter.id, mode: 'replace', from: selection.from, to: selection.to, expectedText: selectedText },
    doc,
    selectedText,
  }
}

export function buildAiContext(
  db: Db,
  template: { name: string; promptText: string },
  input: {
    capability: AiCapability
    workId: string | null
    chapterId: string | null
    selection: { from: number; to: number } | null
    instruction: string
    sourceKeys: AiContextSourceKey[]
    limitChars: number
    truncate: 'none' | 'cursor-window'
  },
): BuiltAiContext {
  const hasWork = input.workId !== null
  const hasChapter = input.chapterId !== null
  if (hasChapter && !hasWork) throw validation('当前章节缺少作品信息，请重新打开作品。')
  let chapter: ChapterInfo | null = null
  let workTitle = ''
  if (hasWork && hasChapter) {
    chapter = loadChapterInfo(db, input.workId!, input.chapterId!)
    workTitle = chapter.workTitle
  } else if (hasWork) {
    workTitle = loadWorkTitle(db, input.workId!)
  }
  if (input.capability !== 'names' && chapter === null) throw validation('请先打开作品中的章节。')
  const { target, doc, selectedText } = targetAndSelection(input.capability, chapter, input.selection)
  const selected = new Set<AiContextSourceKey>(input.sourceKeys)
  if (input.capability === 'expand' || input.capability === 'condense' || input.capability === 'polish') {
    selected.add('selection')
  }
  const instruction = input.instruction.trim()
  const raw: Record<AiContextSourceKey, string> = {
    chapter: '',
    selection: '',
    cursor: '',
    chapter_outline: '',
    work_outline: '',
    linked: '',
    titles: '',
    previous_tail: '',
  }
  let beforeCursor = ''
  let afterCursor = ''
  let fullText = ''
  if (chapter !== null) {
    const savedDoc = doc ?? parseSavedDoc(chapter.contentJson)
    fullText = docToText(savedDoc)
    raw.chapter = fullText
    raw.selection = selectedText
    raw.chapter_outline = chapter.outline
    raw.work_outline = chapter.workOutline
    raw.linked = linkedContext(db, chapter.id)
    const titleText = `作品：${chapter.workTitle}\n章节：${chapter.title}`
    raw.titles = titleText
    if (selected.has('previous_tail')) raw.previous_tail = previousChapterTail(db, chapter)
    if (input.selection !== null) {
      const beforeOffset = flatOffsetForDocPosition(savedDoc, input.selection.from) ?? 0
      const afterOffset = flatOffsetForDocPosition(savedDoc, input.selection.to) ?? beforeOffset
      const window = buildCursorWindow(fullText, beforeOffset, afterOffset, input.limitChars)
      beforeCursor = window.before
      afterCursor = window.after
      const selectedSlice = fullText.slice(beforeOffset, afterOffset)
      raw.cursor = `${window.before}${selectedSlice}${window.after}`
    }
  } else if (hasWork) {
    raw.titles = `作品：${workTitle}`
  }

  const inspection = inspectAiPromptTemplate(template.promptText)
  const templateVars = new Set<AiPromptVariable>(inspection.variables)
  const instructionText = instruction
  if (templateVars.has('instruction')) {
    // instruction is passed directly; it is not part of the manuscript-source budget.
  }
  const contextBlocks: Array<{ key: AiContextSourceKey; label: string; text: string }> = []
  let truncated = false
  let chapterTextForContext = raw.chapter
  let cursorTextForContext = raw.cursor

  const contextTokenCount = (template.promptText.match(/\{\{\s*context\s*\}\}/gu) ?? []).length
  const instructionTokenCount = (template.promptText.match(/\{\{\s*instruction\s*\}\}/gu) ?? []).length
  const contextOccurrences = contextTokenCount > 0 ? contextTokenCount : 1
  const effectiveText = (key: AiContextSourceKey): string =>
    key === 'chapter' ? chapterTextForContext : key === 'cursor' ? cursorTextForContext : raw[key]
  const rawVariableCounts: Record<AiContextSourceKey, number> = {
    chapter: 0,
    selection: (template.promptText.match(/\{\{\s*selection\s*\}\}/gu) ?? []).length,
    cursor:
      (template.promptText.match(/\{\{\s*before_cursor\s*\}\}/gu) ?? []).length +
      (template.promptText.match(/\{\{\s*after_cursor\s*\}\}/gu) ?? []).length,
    chapter_outline: 0,
    work_outline: 0,
    linked: 0,
    titles:
      (template.promptText.match(/\{\{\s*work_title\s*\}\}/gu) ?? []).length +
      (template.promptText.match(/\{\{\s*chapter_title\s*\}\}/gu) ?? []).length,
    previous_tail: 0,
  }
  const direct = (key: AiContextSourceKey): boolean => rawVariableCounts[key] > 0
  for (const key of SOURCE_ORDER) {
    if (!selected.has(key)) continue
    if (key === 'chapter' && direct('chapter')) continue
    if (key === 'cursor' && (direct('cursor') || selected.has('chapter'))) continue
    if (key === 'selection' && direct('selection')) continue
    if (key === 'titles' && direct('titles')) continue
    if (key === 'chapter_outline' || key === 'work_outline' || key === 'linked') {
      // These sources only enter through {{context}}.
    }
    const text = effectiveText(key)
    if (text.trim().length > 0) contextBlocks.push({ key, label: AI_SOURCE_LABELS[key], text })
  }
  // Track which context blocks are generated from truncated cursor/chapter source.
  const contributionOf = (key: AiContextSourceKey): number => {
    let total = 0
    const isInContext = contextBlocks.some((block) => block.key === key)
    if (isInContext) total += contextOccurrences * countCodePoints(effectiveText(key))
    const rawCount = rawVariableCounts[key]
    if (rawCount > 0) total += rawCount * countCodePoints(effectiveText(key))
    return total
  }
  const sumContext = (): number => SOURCE_ORDER.reduce((sum, key) => sum + contributionOf(key), 0)
  let contextChars = sumContext()
  if (contextChars > input.limitChars && input.truncate === 'cursor-window' && chapter !== null && input.selection !== null) {
    const selectedChapter = selected.has('chapter')
    const selectedCursor = selected.has('cursor')
    const anchorFrom = flatOffsetForDocPosition(doc ?? parseSavedDoc(chapter.contentJson), input.selection.from) ?? 0
    const anchorTo = flatOffsetForDocPosition(doc ?? parseSavedDoc(chapter.contentJson), input.selection.to) ?? anchorFrom
    if (selectedChapter) {
      const others = contextChars - contributionOf('chapter')
      const factor = (contextBlocks.some((b) => b.key === 'chapter') ? contextOccurrences : 0) + rawVariableCounts.chapter
      if (factor > 0) {
        const allowed = Math.max(0, Math.floor((input.limitChars - others) / factor))
        const window = buildCursorWindow(fullText, anchorFrom, anchorTo, allowed)
        const winText = `${window.before}${fullText.slice(anchorFrom, anchorTo)}${window.after}`
        chapterTextForContext = winText
        truncated = window.truncated || truncated
      }
    } else if (selectedCursor && !selected.has('chapter')) {
      const others = contextChars - contributionOf('cursor')
      const factor = (contextBlocks.some((b) => b.key === 'cursor') ? contextOccurrences : 0) + rawVariableCounts.cursor
      if (factor > 0) {
        const allowed = Math.max(0, Math.floor((input.limitChars - others) / factor))
        const window = buildCursorWindow(fullText, anchorFrom, anchorTo, allowed)
        cursorTextForContext = `${window.before}${fullText.slice(anchorFrom, anchorTo)}${window.after}`
        truncated = window.truncated || truncated
      }
    }
    contextChars = sumContext()
  }
  const overLimit = contextChars > input.limitChars
  const blocksForPrompt = contextBlocks.map((block) => ({ ...block, text: effectiveText(block.key) }))
  const contextText = assembleContextBlocks(blocksForPrompt)
  const variables: Partial<Record<AiPromptVariable, string>> = {
    selection: selected.has('selection') ? raw.selection : '',
    before_cursor: selected.has('cursor') ? beforeCursor : '',
    after_cursor: selected.has('cursor') ? afterCursor : '',
    context: contextText,
    instruction: instructionText,
    chapter_title: selected.has('titles') ? (chapter?.title ?? '') : '',
    work_title: selected.has('titles') ? workTitle : '',
  }
  let renderedPrompt = renderAiPromptTemplate(template.promptText, variables)
  if (contextTokenCount === 0 && contextText.trim().length > 0) renderedPrompt += `\n\n【所选上下文】\n${contextText}`
  if (instructionTokenCount === 0 && instructionText.length > 0) renderedPrompt += `\n\n【作者本次要求】\n${instructionText}`
  const instructionChars = countCodePoints(instructionText)
  const templateChars = countCodePoints(template.promptText)
  const sources: AiContextSourceSummary[] = SOURCE_ORDER.filter((key) => selected.has(key)).map((key) => ({
    key,
    label: AI_SOURCE_LABELS[key],
    rawChars: countCodePoints(raw[key]),
    includedChars: contributionOf(key),
    truncated: truncated && (key === 'chapter' || key === 'cursor') && effectiveText(key) !== raw[key],
  }))
  // Instruction is intentionally not part of sources/contextChars.
  const blockers: string[] = []
  if (overLimit) blockers.push(`已选上下文 ${contextChars} / 上限 ${input.limitChars} 字，超出 ${contextChars - input.limitChars} 字。请减少来源或确认仅发送截取后的内容。`)
  return {
    sources,
    contextChars,
    templateChars,
    instructionChars,
    promptChars: countCodePoints(renderedPrompt),
    overLimit,
    truncated,
    canStart: !overLimit,
    blockers,
    renderedPrompt,
    target,
  }
}

export function toPreparedGeneration(
  preparationId: string,
  provider: { id: string; name: string; model: string },
  template: { id: string; name: string; promptText: string; builtin: boolean },
  input: { capability: AiCapability; instruction: string; limitChars: number },
  built: BuiltAiContext,
): AiPreparedGeneration {
  return {
    preparationId,
    provider,
    capability: input.capability,
    template,
    instruction: input.instruction.trim(),
    contextLimit: input.limitChars,
    ...built,
  }
}
