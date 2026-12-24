import { and, asc, gte, lte, sql } from 'drizzle-orm'
import { writeFile } from 'node:fs/promises'
import type { WritingTimeStatsView, WritingTimeWorkView } from '@shared/types'
import { localDayKey } from '@core/local-day'
import { summarizeWritingTime, type WritingSessionRowLike } from '@core/writing-time'
import * as schema from '../db/schema'
import type { Db } from '../db/repositories'
import { AppError, asPersistence } from '../errors'

const dayPattern = /^\d{4}-\d{2}-\d{2}$/u

function rowsOf(db: Db): WritingSessionRowLike[] {
  return db
    .select({
      id: schema.writingSessions.id,
      hudSessionId: schema.writingSessions.hudSessionId,
      workId: schema.writingSessions.workId,
      chapterId: schema.writingSessions.chapterId,
      day: schema.writingSessions.day,
      startedAt: schema.writingSessions.startedAt,
      endedAt: schema.writingSessions.endedAt,
      effectiveSeconds: schema.writingSessions.effectiveSeconds,
      netChars: schema.writingSessions.netChars,
      updatedAt: schema.writingSessions.updatedAt,
    })
    .from(schema.writingSessions)
    .orderBy(asc(schema.writingSessions.startedAt))
    .all()
}

/**
 * 写作时长统计：**只读明细、查询时聚合**（tech §2.1 / T-4）。
 * 与 `daily_stats` 的字数口径并列，不混算。
 */
export function getWritingTime(db: Db, anchorDay: string | null, nowMs: number): WritingTimeStatsView {
  const anchor = anchorDay ?? localDayKey(nowMs)
  if (!dayPattern.test(anchor)) {
    throw new AppError('VALIDATION_FAILED', '日期格式为 YYYY-MM-DD')
  }
  const summary = summarizeWritingTime(rowsOf(db), anchor)
  const titles = new Map(
    db
      .select({ id: schema.works.id, title: schema.works.title })
      .from(schema.works)
      .all()
      .map((row) => [row.id, row.title]),
  )
  const byWork: WritingTimeWorkView[] = summary.byWork.map((entry) => ({
    workId: entry.workId,
    title: titles.get(entry.workId) ?? '已删除的作品',
    seconds: entry.seconds,
    segments: entry.segments,
  }))
  return {
    anchorDay: anchor,
    todaySeconds: summary.todaySeconds,
    todayNetChars: summary.todayNetChars,
    todaySegments: summary.todaySegments,
    weekSeconds: summary.weekSeconds,
    monthSeconds: summary.monthSeconds,
    averageSeconds: summary.averageSecondsPerActiveDay,
    longestSeconds: summary.longestSeconds,
    activeDays: summary.activeDays,
    totalSegments: summary.totalSegments,
    firstDay: summary.firstDay,
    byDay: summary.byDay.map((entry) => ({
      day: entry.day,
      seconds: entry.seconds,
      netChars: entry.netChars,
      segments: entry.segments,
      longestSeconds: entry.longestSeconds,
    })),
    byWork,
  }
}

/** 区间内是否有时长记录（导出前判断空表）。 */
export function hasWritingTime(db: Db): boolean {
  const row = db
    .select({ count: sql<number>`count(*)` })
    .from(schema.writingSessions)
    .get()
  return (row?.count ?? 0) > 0
}

function csvCell(value: string | number): string {
  const text = String(value)
  return /[",\n]/u.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

export interface WritingTimeExportResult {
  readonly path: string | null
  readonly rows: number
}

/** 导出 CSV：一行一个写作段，列与统计页口径一致。 */
export async function exportWritingTime(
  db: Db,
  targetPath: string,
): Promise<WritingTimeExportResult> {
  const rows = rowsOf(db)
  const titles = new Map(
    db
      .select({ id: schema.works.id, title: schema.works.title })
      .from(schema.works)
      .all()
      .map((row) => [row.id, row.title]),
  )
  const header = ['日期', '开始时间', '结束时间', '作品', '有效秒数', '净增字数']
  const lines = [header.join(',')]
  for (const row of rows) {
    const start = new Date(row.startedAt)
    const end = row.endedAt === null ? null : new Date(row.endedAt)
    lines.push(
      [
        row.day,
        start.toLocaleTimeString('zh-CN', { hour12: false }),
        end === null ? '' : end.toLocaleTimeString('zh-CN', { hour12: false }),
        titles.get(row.workId) ?? '已删除的作品',
        row.effectiveSeconds,
        row.netChars,
      ]
        .map(csvCell)
        .join(','),
    )
  }
  await asPersistence(() => writeFile(targetPath, `\uFEFF${lines.join('\r\n')}\r\n`, 'utf8')) as unknown
  return { path: targetPath, rows: rows.length }
}

/** 清空时长统计：**只动 `writing_sessions`**，`daily_stats` 字数口径不受影响。 */
export function clearWritingTime(db: Db): number {
  return asPersistence(() => {
    const count = db.select({ count: sql<number>`count(*)` }).from(schema.writingSessions).get()?.count ?? 0
    db.delete(schema.writingSessions).run()
    return count
  })
}

/** 月历用的区间查询（保留给渲染层按需拉取，避免一次全表）。 */
export function listWritingTimeBetween(db: Db, fromDay: string, toDay: string): WritingSessionRowLike[] {
  return db
    .select({
      id: schema.writingSessions.id,
      hudSessionId: schema.writingSessions.hudSessionId,
      workId: schema.writingSessions.workId,
      chapterId: schema.writingSessions.chapterId,
      day: schema.writingSessions.day,
      startedAt: schema.writingSessions.startedAt,
      endedAt: schema.writingSessions.endedAt,
      effectiveSeconds: schema.writingSessions.effectiveSeconds,
      netChars: schema.writingSessions.netChars,
      updatedAt: schema.writingSessions.updatedAt,
    })
    .from(schema.writingSessions)
    .where(and(gte(schema.writingSessions.day, fromDay), lte(schema.writingSessions.day, toDay)))
    .orderBy(asc(schema.writingSessions.startedAt))
    .all()
}
