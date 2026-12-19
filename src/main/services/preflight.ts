import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { and, asc, eq, isNull } from 'drizzle-orm'
import { BUILTIN_SENSITIVE_TERMS } from '@core/builtin-sensitive-words'
import { docToText } from '@core/document'
import {
  buildLexiconMatcher,
  normalizeTermKey,
  scanPunctuation,
  scanSensitive,
} from '@core/preflight'
import { makeSearchSnippet, proseMirrorRangeForTextOffset } from '@core/search'
import { codePointLength, pmDocSchema } from '@shared/schemas'
import type {
  CustomTerm,
  CustomTermAddResult,
  LexiconImportResult,
  PreflightCounts,
  PreflightIssue,
  PreflightJobState,
  PreflightReport,
  PmDoc,
} from '@shared/types'
import * as schema from '../db/schema'
import type { Db } from '../db/repositories'
import { AppError, asPersistence, notFound } from '../errors'

interface CustomTermRow {
  termKey: string
  term: string
  createdAt: number
}

function toCustomTerm(row: CustomTermRow): CustomTerm {
  return { termKey: row.termKey, term: row.term, createdAt: row.createdAt }
}

export function listCustomTerms(db: Db): CustomTerm[] {
  return asPersistence(() =>
    db
      .select({
        termKey: schema.customSensitiveTerms.termKey,
        term: schema.customSensitiveTerms.term,
        createdAt: schema.customSensitiveTerms.createdAt,
      })
      .from(schema.customSensitiveTerms)
      .orderBy(asc(schema.customSensitiveTerms.createdAt), asc(schema.customSensitiveTerms.termKey))
      .all()
      .map(toCustomTerm),
  )
}

export function addCustomTerm(db: Db, term: string, nowMs: number): CustomTermAddResult {
  const trimmed = term.trim()
  const termKey = normalizeTermKey(trimmed)
  return asPersistence(() =>
    db.transaction((tx) => {
      const existing = tx
        .select({
          termKey: schema.customSensitiveTerms.termKey,
          term: schema.customSensitiveTerms.term,
          createdAt: schema.customSensitiveTerms.createdAt,
        })
        .from(schema.customSensitiveTerms)
        .where(eq(schema.customSensitiveTerms.termKey, termKey))
        .get()
      if (existing !== undefined) return { outcome: 'duplicate' as const, term: toCustomTerm(existing) }
      tx.insert(schema.customSensitiveTerms)
        .values({ termKey, term: trimmed, createdAt: nowMs })
        .run()
      return {
        outcome: 'added' as const,
        term: { termKey, term: trimmed, createdAt: nowMs },
      }
    }),
  )
}

export function removeCustomTerm(db: Db, termKey: string): { removed: boolean } {
  return asPersistence(() => {
    const result = db
      .delete(schema.customSensitiveTerms)
      .where(eq(schema.customSensitiveTerms.termKey, termKey))
      .run()
    return { removed: result.changes > 0 }
  })
}

const MAX_LEXICON_FILE_BYTES = 2 * 1024 * 1024

export async function importCustomTermsFromFile(
  db: Db,
  filePath: string,
  nowMs: number,
): Promise<LexiconImportResult> {
  let raw: Buffer
  try {
    raw = await readFile(filePath)
  } catch (error) {
    throw new AppError('IO_FAILED', '无法读取词库文件，请重试。', { cause: error })
  }
  if (raw.byteLength > MAX_LEXICON_FILE_BYTES) {
    throw new AppError('VALIDATION_FAILED', '词库文件过大（最多 2 MB），请拆分后再导入。')
  }
  let decoded: string
  try {
    decoded = new TextDecoder('utf-8', { fatal: true }).decode(raw)
  } catch {
    throw new AppError('VALIDATION_FAILED', '无法读取词库文件，请确认它是 UTF-8 文本。')
  }
  const text = decoded.startsWith('\uFEFF') ? decoded.slice(1) : decoded
  const candidates: { term: string; termKey: string }[] = []
  let skippedTooLong = 0
  for (const rawLine of text.split(/\r?\n/u)) {
    const term = rawLine.trim()
    if (term.length === 0) continue
    if (codePointLength(term) > 32) {
      skippedTooLong += 1
      continue
    }
    candidates.push({ term, termKey: normalizeTermKey(term) })
  }
  if (candidates.length === 0 && skippedTooLong === 0) {
    throw new AppError('VALIDATION_FAILED', '未找到可导入的词条。')
  }
  return asPersistence(() =>
    db.transaction((tx) => {
      let added = 0
      let duplicates = 0
      for (const candidate of candidates) {
        const result = tx
          .insert(schema.customSensitiveTerms)
          .values({ termKey: candidate.termKey, term: candidate.term, createdAt: nowMs })
          .onConflictDoNothing({ target: schema.customSensitiveTerms.termKey })
          .run()
        if (result.changes > 0) added += 1
        else duplicates += 1
      }
      return { canceled: false as const, added, duplicates, skippedTooLong }
    }),
  )
}

interface CheckChapter {
  id: string
  title: string
  volumeTitle: string
  contentJson: string
  wordCount: number
}

interface InternalJob {
  state: PreflightJobState
  cancelRequested: boolean
  report?: PreflightReport
}

const jobs = new Map<string, InternalJob>()
let activeJobId: string | null = null

function parseDoc(contentJson: string): { doc: PmDoc; text: string } | null {
  try {
    const parsed = pmDocSchema.safeParse(JSON.parse(contentJson) as unknown)
    if (!parsed.success) return null
    return { doc: parsed.data, text: docToText(parsed.data) }
  } catch {
    return null
  }
}

interface ReportAccumulator {
  counts: PreflightCounts
  issues: PreflightIssue[]
}

function createTitleGroups(chapters: CheckChapter[]): Map<string, CheckChapter[]> {
  const titleGroups = new Map<string, CheckChapter[]>()
  for (const chapter of chapters) {
    const group = titleGroups.get(chapter.title.trim()) ?? []
    group.push(chapter)
    titleGroups.set(chapter.title.trim(), group)
  }
  return titleGroups
}

function scanChapter(
  chapter: CheckChapter,
  titleGroups: Map<string, CheckChapter[]>,
  matcher: ReturnType<typeof buildLexiconMatcher>,
  accumulator: ReportAccumulator,
): void {
  const { counts, issues } = accumulator
  const base = {
    chapterId: chapter.id,
    chapterTitle: chapter.title,
    volumeTitle: chapter.volumeTitle,
  }
  if (chapter.wordCount === 0) {
    issues.push({ type: 'empty_chapter', ...base })
    counts.emptyChapter += 1
  }
  const titleKey = chapter.title.trim()
  const group = titleGroups.get(titleKey) ?? []
  if (group.length > 1) {
    const otherChapterTitles = group
      .filter((item) => item.id !== chapter.id)
      .map((item) => item.title)
    issues.push({
      type: 'duplicate_title',
      ...base,
      otherChapterTitles,
      groupTitle: titleKey,
    })
    counts.duplicateTitle += 1
  }
  const parsed = parseDoc(chapter.contentJson)
  if (parsed === null) return
  const { doc, text } = parsed
  const seen = new Set<string>()
  for (const match of scanSensitive(text, matcher)) {
    const marker = `${match.offset}:${match.length}`
    if (seen.has(marker)) continue
    seen.add(marker)
    const snippet = makeSearchSnippet(text, match.offset, match.length, 24)
    const range = proseMirrorRangeForTextOffset(doc, match.offset, match.length)
    issues.push({
      type: 'sensitive',
      ...base,
      term: match.term,
      offset: match.offset,
      length: match.length,
      snippet,
      from: range?.from ?? null,
      to: range?.to ?? null,
    })
    counts.sensitive += 1
  }
  for (const finding of scanPunctuation(text)) {
    const snippet = makeSearchSnippet(text, finding.offset, finding.length, 24)
    const range = proseMirrorRangeForTextOffset(doc, finding.offset, finding.length)
    issues.push({
      type: 'punctuation',
      ...base,
      rule: finding.rule,
      offset: finding.offset,
      length: finding.length,
      snippet,
      from: range?.from ?? null,
      to: range?.to ?? null,
    })
    counts.punctuation += 1
  }
}

function finalizeReport(
  workId: string,
  chapterCount: number,
  nowMs: number,
  accumulator: ReportAccumulator,
): PreflightReport {
  return {
    workId,
    checkedAt: nowMs,
    totalChapters: chapterCount,
    counts: accumulator.counts,
    issues: accumulator.issues,
  }
}

function loadCheckChapters(db: Db, workId: string): CheckChapter[] {
  const work = db
    .select({ id: schema.works.id })
    .from(schema.works)
    .where(and(eq(schema.works.id, workId), isNull(schema.works.deletedAt)))
    .get()
  if (work === undefined) throw notFound('作品不存在或已被删除。')
  return db
    .select({
      id: schema.chapters.id,
      title: schema.chapters.title,
      volumeTitle: schema.volumes.title,
      contentJson: schema.chapters.contentJson,
      wordCount: schema.chapters.wordCount,
    })
    .from(schema.chapters)
    .innerJoin(schema.volumes, eq(schema.volumes.id, schema.chapters.volumeId))
    .where(
      and(
        eq(schema.volumes.workId, workId),
        isNull(schema.volumes.deletedAt),
        isNull(schema.chapters.deletedAt),
      ),
    )
    .orderBy(
      asc(schema.volumes.sortOrder),
      asc(schema.chapters.sortOrder),
      asc(schema.chapters.id),
    )
    .all()
}

function compileMatcher(db: Db): ReturnType<typeof buildLexiconMatcher> {
  const custom = db
    .select({ term: schema.customSensitiveTerms.term })
    .from(schema.customSensitiveTerms)
    .all()
  return buildLexiconMatcher([
    ...BUILTIN_SENSITIVE_TERMS.map((term) => ({ term, source: 'builtin' as const })),
    ...custom.map((item) => ({ term: item.term, source: 'custom' as const })),
  ])
}

export function startPreflightCheck(
  db: Db,
  workId: string,
  nowMs: number,
): { jobId: string; totalChapters: number } {
  const chapters = asPersistence(() => loadCheckChapters(db, workId))
  const matcher = asPersistence(() => compileMatcher(db))
  for (const id of jobs.keys()) {
    const previous = jobs.get(id)
    if (previous?.state.status === 'running') {
      previous.cancelRequested = true
      previous.state = {
        status: 'cancelled',
        scanned: previous.state.scanned,
        totalChapters: previous.state.totalChapters,
      }
    }
  }
  jobs.clear()
  const jobId = randomUUID()
  const job: InternalJob = {
    state: { status: 'running', scanned: 0, totalChapters: chapters.length },
    cancelRequested: false,
  }
  jobs.set(jobId, job)
  activeJobId = jobId
  const titleGroups = createTitleGroups(chapters)
  const accumulator: ReportAccumulator = {
    counts: { sensitive: 0, emptyChapter: 0, duplicateTitle: 0, punctuation: 0 },
    issues: [],
  }
  let cursor = 0

  const runNextChapter = (): void => {
    if (job.cancelRequested || activeJobId !== jobId || job.state.status !== 'running') return
    const chapter = chapters[cursor]
    if (chapter === undefined) {
      const report = finalizeReport(workId, chapters.length, nowMs, accumulator)
      job.report = report
      job.state = {
        status: 'completed',
        scanned: chapters.length,
        totalChapters: chapters.length,
        report,
      }
      return
    }
    try {
      scanChapter(chapter, titleGroups, matcher, accumulator)
    } catch (error) {
      job.state = {
        status: 'failed',
        scanned: cursor,
        totalChapters: chapters.length,
        message: error instanceof Error ? error.message : '发布前检查失败，请重试。',
      }
      return
    }
    cursor += 1
    if (job.cancelRequested || activeJobId !== jobId || job.state.status !== 'running') return
    job.state = {
      status: 'running',
      scanned: cursor,
      totalChapters: chapters.length,
    }
    // Yield between chapters so the renderer can read progress and cancel.
    setImmediate(runNextChapter)
  }
  setImmediate(runNextChapter)
  return { jobId, totalChapters: chapters.length }
}

export function getPreflightCheck(jobId: string): PreflightJobState {
  const job = jobs.get(jobId)
  if (job === undefined) throw notFound('检查任务不存在或已过期，请重新检查。')
  return job.state
}

export function cancelPreflightCheck(jobId: string): { cancelled: boolean } {
  const job = jobs.get(jobId)
  if (job === undefined) return { cancelled: false }
  if (job.state.status !== 'running') return { cancelled: false }
  job.cancelRequested = true
  job.state = {
    status: 'cancelled',
    scanned: job.state.scanned,
    totalChapters: job.state.totalChapters,
  }
  return { cancelled: true }
}

export function cancelAllPreflightChecks(): void {
  for (const job of jobs.values()) job.cancelRequested = true
  jobs.clear()
  activeJobId = null
}
