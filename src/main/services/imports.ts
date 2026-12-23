import { randomUUID } from 'node:crypto'
import { readFile, stat } from 'node:fs/promises'
import { basename } from 'node:path'
import { and, eq, isNull, sql } from 'drizzle-orm'
import type {
  ImportCandidateFlag,
  ImportCandidateSummary,
  ImportCommitRequest,
  ImportCommitResult,
  ImportFilePreview,
  ImportPreviewEditRequest,
  ImportPreviewResult,
  ImportSplitRules,
  PmDoc,
  WorkTree,
} from '@shared/types'
import { chapterTitleSchema } from '@shared/schemas'
import {
  IMPORT_MAX_FILES,
  IMPORT_MAX_FILE_BYTES,
  decodeImportTextSource,
  titleFromImportFileName,
} from '@core/import-text'
import {
  ImportSplitError,
  SPLIT_MAX_TITLE_LENGTH,
  splitCandidateAtParagraph,
  splitImportText,
  type SplitIgnored,
} from '@core/import-split'
import { countText } from '@core/word-count'
import * as schema from '../db/schema'
import { getWorkTree, type Db } from '../db/repositories'
import { asPersistence, conflict, notFound, validation } from '../errors'
import { addDailyWordsDelta, getTodayStats } from './stats'
import { markChapterSearchDirty } from './search'

const MAX_BATCHES = 5
const HEAD_LENGTH = 80
const TAIL_LENGTH = 30

interface PendingCandidate {
  id: string
  title: string
  text: string
  ignored: boolean
}

interface PendingIgnored {
  line: number
  text: string
  target: 'prev' | 'next' | null
}

interface PendingFile {
  clientId: string
  fileName: string
  path: string
  error?: ImportFilePreview['error']
  source: string
  candidates: PendingCandidate[]
  ignored: PendingIgnored[]
}

interface SplitBatch {
  id: string
  rules: ImportSplitRules
  existingTitles: Set<string>
  files: PendingFile[]
  createdAt: number
}

const splitBatches = new Map<string, SplitBatch>()

function evictOldBatches(): void {
  while (splitBatches.size > MAX_BATCHES) {
    const oldest = [...splitBatches.values()].sort((a, b) => a.createdAt - b.createdAt)[0]
    if (oldest === undefined) return
    splitBatches.delete(oldest.id)
  }
}

function firstLine(text: string): string {
  for (const line of text.split('\n')) {
    if (line.trim().length > 0) return line.trim().slice(0, HEAD_LENGTH)
  }
  return ''
}

function lastLine(text: string): string {
  const lines = text.split('\n').filter((line) => line.trim().length > 0)
  const last = lines[lines.length - 1] ?? ''
  const characters = Array.from(last.trim())
  return characters.slice(Math.max(0, characters.length - TAIL_LENGTH)).join('')
}

function candidateFlags(
  candidates: PendingCandidate[],
  existingTitles: ReadonlySet<string>,
): ImportCandidateFlag[][] {
  const seen = new Set<string>()
  return candidates.map((candidate) => {
    const flags: ImportCandidateFlag[] = []
    const title = candidate.title.trim()
    if (title.length === 0) {
      flags.push('no_title')
      return flags
    }
    if (Array.from(title).length >= SPLIT_MAX_TITLE_LENGTH) flags.push('title_too_long')
    const key = title.normalize('NFC')
    if (seen.has(key)) flags.push('duplicate')
    seen.add(key)
    if (existingTitles.has(key)) flags.push('exists')
    return flags
  })
}

function summarize(batch: SplitBatch): ImportPreviewResult {
  return {
    batchId: batch.id,
    files: batch.files.map((file) => {
      const flags = candidateFlags(file.candidates, batch.existingTitles)
      return {
        clientId: file.clientId,
        fileName: file.fileName,
        path: file.path,
        ...(file.error === undefined ? {} : { error: file.error }),
        candidates: file.candidates.map<ImportCandidateSummary>((candidate, index) => ({
          candidateId: candidate.id,
          title: candidate.title,
          head: firstLine(candidate.text),
          tail: lastLine(candidate.text),
          wordCount: countText(candidate.text),
          paragraphCount: countParagraphs(candidate.text),
          flags: candidate.ignored ? [] : (flags[index] ?? []),
          ignored: candidate.ignored,
        })),
        ignored: file.ignored.map((entry) => ({ line: entry.line, text: entry.text })),
      }
    }),
  }
}

function toPending(ignored: SplitIgnored[]): PendingIgnored[] {
  return ignored.map((entry) => ({ line: entry.line, text: entry.text, target: null }))
}

/** Count of non-empty lines: the same boundaries the split panel offers. */
function countParagraphs(text: string): number {
  return text.split('\n').filter((line) => line.trim().length > 0).length
}

function applySplit(file: PendingFile, rules: ImportSplitRules): void {
  const result = splitImportText(file.source, rules)
  file.candidates = result.candidates.map((candidate) => ({
    id: randomUUID(),
    title: candidate.title,
    text: candidate.text,
    ignored: false,
  }))
  file.ignored = toPending(result.ignored)
}

function mapSplitError(error: unknown): { code: 'regex_invalid' | 'too_large'; message: string } {
  if (error instanceof ImportSplitError) {
    return {
      code: error.code === 'regex_invalid' || error.code === 'pattern_too_long' ? 'regex_invalid' : 'too_large',
      message: error.message,
    }
  }
  return { code: 'regex_invalid', message: '拆章失败：请检查拆章规则。' }
}

/** Reads the selected files and splits them into chapter candidates (tech §5.1). */
export async function createSplitPreviewBatch(
  db: Db,
  paths: string[],
  rules: ImportSplitRules,
  volumeId: string | null,
  nowMs: number,
): Promise<ImportPreviewResult> {
  if (paths.length === 0) throw validation('请先选择要导入的文件。')
  if (paths.length > IMPORT_MAX_FILES) {
    throw validation(`一次最多导入 ${IMPORT_MAX_FILES} 个文件。`)
  }

  const existingTitles = readExistingTitles(db, volumeId)
  const files: PendingFile[] = []
  for (const path of paths) {
    const clientId = randomUUID()
    const fileName = basename(path)
    const base: PendingFile = {
      clientId,
      fileName,
      path,
      source: '',
      candidates: [],
      ignored: [],
    }
    try {
      const fileStat = await stat(path)
      if (fileStat.size > IMPORT_MAX_FILE_BYTES) {
        files.push({
          ...base,
          error: { code: 'too_large', message: '无法导入：文件超过 5 MB。' },
        })
        continue
      }
      const bytes = await readFile(path)
      const decoded = decodeImportTextSource(bytes, fileName)
      if (!decoded.ok) {
        files.push({ ...base, error: { code: decoded.code, message: decoded.message } })
        continue
      }
      base.source = decoded.text
      try {
        const result = splitImportText(decoded.text, rules, existingTitles)
        base.candidates = result.candidates.map((candidate) => ({
          id: randomUUID(),
          title: candidate.title,
          text: candidate.text,
          ignored: false,
        }))
        base.ignored = toPending(result.ignored)
      } catch (error) {
        const mapped = mapSplitError(error)
        files.push({ ...base, error: mapped })
        continue
      }
      files.push(base)
    } catch {
      files.push({
        ...base,
        error: { code: 'read_failed', message: '无法读取文件，请检查文件是否存在。' },
      })
    }
  }

  const batch: SplitBatch = {
    id: randomUUID(),
    rules,
    existingTitles,
    files,
    createdAt: nowMs,
  }
  splitBatches.set(batch.id, batch)
  evictOldBatches()
  return summarize(batch)
}

function readExistingTitles(db: Db, volumeId: string | null): Set<string> {
  if (volumeId === null) return new Set()
  const rows = db
    .select({ title: schema.chapters.title })
    .from(schema.chapters)
    .where(and(eq(schema.chapters.volumeId, volumeId), isNull(schema.chapters.deletedAt)))
    .all()
  return new Set(rows.map((row) => row.title.normalize('NFC')))
}

function requireBatch(batchId: string): SplitBatch {
  const batch = splitBatches.get(batchId)
  if (batch === undefined) throw notFound('导入预览已失效，请重新选择文件。')
  return batch
}

function findFileOfCandidate(batch: SplitBatch, candidateId: string): PendingFile {
  for (const file of batch.files) {
    if (file.candidates.some((candidate) => candidate.id === candidateId)) return file
  }
  throw validation('导入预览已变化，请重新选择文件。')
}

/** Applies one preview edit and returns the refreshed preview (tech §4.1). */
export function editSplitPreviewBatch(
  request: ImportPreviewEditRequest,
  nowMs: number,
): ImportPreviewResult {
  const batch = requireBatch(request.batchId)
  const ids = request.candidateIds

  switch (request.op) {
    case 'rename': {
      const candidateId = ids[0]
      if (candidateId === undefined) throw validation('请选择要改名的章节。')
      const file = findFileOfCandidate(batch, candidateId)
      const candidate = file.candidates.find((entry) => entry.id === candidateId)
      if (candidate === undefined) throw validation('导入预览已变化，请重新选择文件。')
      candidate.title = (request.title ?? '').trim().slice(0, SPLIT_MAX_TITLE_LENGTH)
      break
    }
    case 'merge': {
      if (ids.length < 2) throw validation('请选择至少两章再合并。')
      const file = findFileOfCandidate(batch, ids[0] as string)
      const indexes = ids.map((id) => file.candidates.findIndex((entry) => entry.id === id))
      if (indexes.some((index) => index < 0)) throw validation('导入预览已变化，请重新选择文件。')
      const sorted = [...indexes].sort((a, b) => a - b)
      for (let i = 1; i < sorted.length; i += 1) {
        if ((sorted[i] as number) !== (sorted[i - 1] as number) + 1) {
          throw validation('只有相邻的章节可以合并。')
        }
      }
      const first = sorted[0] as number
      const group = file.candidates.slice(first, first + sorted.length)
      const merged: PendingCandidate = {
        id: group[0]?.id ?? randomUUID(),
        title: group[0]?.title ?? '',
        text: group.map((entry) => entry.text).join('\n\n'),
        ignored: false,
      }
      file.candidates.splice(first, sorted.length, merged)
      break
    }
    case 'split': {
      const candidateId = ids[0]
      if (candidateId === undefined) throw validation('请选择要拆分的章节。')
      const file = findFileOfCandidate(batch, candidateId)
      const index = file.candidates.findIndex((entry) => entry.id === candidateId)
      const candidate = file.candidates[index]
      if (candidate === undefined) throw validation('导入预览已变化，请重新选择文件。')
      const halves = splitCandidateAtParagraph(candidate, request.paragraphIndex ?? 0)
      if (halves === null) throw validation('这个位置不能拆分，请换一个段落边界。')
      file.candidates.splice(
        index,
        1,
        { id: randomUUID(), title: halves.first.title, text: halves.first.text, ignored: false },
        { id: randomUUID(), title: halves.second.title, text: halves.second.text, ignored: false },
      )
      break
    }
    case 'ignore':
    case 'restore': {
      for (const candidateId of ids) {
        const file = findFileOfCandidate(batch, candidateId)
        const candidate = file.candidates.find((entry) => entry.id === candidateId)
        if (candidate === undefined) continue
        candidate.ignored = request.op === 'ignore'
      }
      break
    }
    case 'reset': {
      for (const file of batch.files) {
        applySplit(file, batch.rules)
      }
      break
    }
    case 'setIgnoreTarget': {
      const line = request.ignoredLine ?? 0
      for (const file of batch.files) {
        const entry = file.ignored.find((item) => item.line === line)
        if (entry === undefined) continue
        if (request.target === null || request.target === undefined) {
          entry.target = null
          break
        }
        const anchor = request.target === 'prev' ? file.candidates.at(-1) : file.candidates[0]
        if (anchor === undefined) throw validation('附近没有可并入的章节。')
        anchor.text = `${anchor.text}\n${entry.text}`.trim()
        file.ignored = file.ignored.filter((item) => item !== entry)
        break
      }
      break
    }
  }

  void nowMs
  return summarize(batch)
}

export function cancelTextImportBatch(batchId: string): void {
  splitBatches.delete(batchId)
}

export function clearTextImportBatches(): void {
  splitBatches.clear()
}

function uniqueTitle(title: string, used: Set<string>, conflictMode: 'append' | 'skip'): string {
  if (!used.has(title)) return title
  if (conflictMode === 'skip') return ''
  const suffixes = ['（二）', '（三）', '（四）', '（五）', '（六）', '（七）', '（八）', '（九）', '（十）']
  for (const suffix of suffixes) {
    const candidate = `${title}${suffix}`
    if (!used.has(candidate)) return candidate
  }
  let index = 11
  while (index < 1000) {
    const candidate = `${title}（${index}）`
    if (!used.has(candidate)) return candidate
    index += 1
  }
  return title
}

function docFromText(text: string): PmDoc {
  const paragraphs = text
    .split('\n')
    .filter((line) => line.trim().length > 0)
    .map((line) => ({ type: 'paragraph' as const, content: [{ type: 'text' as const, text: line }] }))
  return { type: 'doc', content: paragraphs }
}

export function commitTextImport(
  db: Db,
  request: ImportCommitRequest,
  nowMs: number,
): ImportCommitResult {
  const batch = requireBatch(request.batchId)
  const seen = new Set<string>()
  for (const item of request.items) {
    if (seen.has(item.candidateId)) throw validation('存在重复提交的章节，请刷新后重试。')
    seen.add(item.candidateId)
  }

  const planned: Array<{ title: string; text: string }> = []
  let skippedCount = 0
  for (const item of request.items) {
    const file = findFileOfCandidate(batch, item.candidateId)
    const candidate = file.candidates.find((entry) => entry.id === item.candidateId)
    if (candidate === undefined) throw validation('导入预览已变化，请重新选择文件。')
    if (candidate.ignored) throw validation('存在已忽略的章节，请先恢复或移除。')
    const fallbackTitle =
      file.candidates.filter((entry) => !entry.ignored).length === 1
        ? titleFromImportFileName(file.fileName)
        : `第 ${planned.length + 1} 章`
    const typed = item.title.trim()
    const title = typed.length > 0 ? typed : candidate.title.trim().length > 0 ? candidate.title.trim() : fallbackTitle
    planned.push({ title, text: candidate.text })
  }
  if (planned.length === 0) throw validation('没有可导入的章节。')

  const result = asPersistence(() =>
    db.transaction((tx) => {
      const volume = tx
        .select({ id: schema.volumes.id, workId: schema.volumes.workId })
        .from(schema.volumes)
        .innerJoin(schema.works, eq(schema.works.id, schema.volumes.workId))
        .where(
          and(
            eq(schema.volumes.id, request.volumeId),
            isNull(schema.volumes.deletedAt),
            isNull(schema.works.deletedAt),
          ),
        )
        .get()
      if (volume === undefined) throw notFound('目标卷不存在或已被删除。')

      const existingRows = tx
        .select({ title: schema.chapters.title })
        .from(schema.chapters)
        .where(and(eq(schema.chapters.volumeId, volume.id), isNull(schema.chapters.deletedAt)))
        .all()
      const used = new Set(existingRows.map((row) => row.title.normalize('NFC')))

      const maxRow = tx
        .select({ maxSortOrder: sql<number>`coalesce(max(${schema.chapters.sortOrder}), -1)` })
        .from(schema.chapters)
        .where(and(eq(schema.chapters.volumeId, volume.id), isNull(schema.chapters.deletedAt)))
        .get()
      let nextSortOrder = (maxRow?.maxSortOrder ?? -1) + 1
      const importedChapterIds: string[] = []
      let totalWords = 0

      for (const entry of planned) {
        const parsedTitle = chapterTitleSchema.safeParse(entry.title)
        const title = parsedTitle.success ? parsedTitle.data : '新章节'
        const key = title.normalize('NFC')
        let finalTitle = title
        if (used.has(key)) {
          if (request.conflict === 'skip') {
            skippedCount += 1
            continue
          }
          finalTitle = uniqueTitle(key, used, 'append')
        }
        used.add(finalTitle.normalize('NFC'))

        const doc = docFromText(entry.text)
        const wordCount = countText(entry.text)
        const chapterId = randomUUID()
        tx.insert(schema.chapters)
          .values({
            id: chapterId,
            volumeId: volume.id,
            title: finalTitle,
            contentJson: JSON.stringify(doc),
            wordCount,
            sortOrder: nextSortOrder,
            createdAt: nowMs,
            updatedAt: nowMs,
          })
          .run()
        nextSortOrder += 1
        importedChapterIds.push(chapterId)
        totalWords += wordCount
      }

      if (importedChapterIds.length === 0) {
        throw validation(
          skippedCount > 0 ? '所选章节的标题都与目标卷同名，已全部跳过。' : '没有可导入的章节。',
        )
      }
      tx.update(schema.works)
        .set({ updatedAt: nowMs })
        .where(eq(schema.works.id, volume.workId))
        .run()
      if (totalWords !== 0) addDailyWordsDelta(tx, totalWords, nowMs)
      markChapterSearchDirty(tx, importedChapterIds)
      return { workId: volume.workId, importedChapterIds }
    }),
  )

  splitBatches.delete(request.batchId)
  const tree: WorkTree | null = getWorkTree(db, result.workId)
  if (tree === null) throw conflict('导入后无法读取作品，请刷新后重试。')
  return {
    tree,
    today: getTodayStats(db, nowMs),
    importedChapterIds: result.importedChapterIds,
    skippedCount,
  }
}
