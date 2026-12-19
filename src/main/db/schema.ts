import { sql } from 'drizzle-orm'
import { check, index, integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core'

export const works = sqliteTable(
  'works',
  {
    id: text('id').primaryKey().notNull(),
    title: text('title').notNull(),
    genre: text('genre'),
    synopsis: text('synopsis').notNull().default(''),
    targetWords: integer('target_words'),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
    deletedAt: integer('deleted_at'),
    outline: text('outline').notNull().default(''),
  },
  (table) => [
    index('idx_works_updated_at').on(table.updatedAt),
    index('idx_works_deleted_at').on(table.deletedAt),
    check('works_title_not_blank', sql`length(trim(${table.title})) > 0`),
    check('works_target_positive', sql`${table.targetWords} IS NULL OR ${table.targetWords} > 0`),
  ],
)

export const volumes = sqliteTable(
  'volumes',
  {
    id: text('id').primaryKey().notNull(),
    workId: text('work_id')
      .notNull()
      .references(() => works.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    sortOrder: integer('sort_order').notNull(),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
    deletedAt: integer('deleted_at'),
  },
  (table) => [
    index('idx_volumes_work_order').on(table.workId, table.sortOrder),
    index('idx_volumes_deleted_at').on(table.deletedAt),
    check('volumes_title_not_blank', sql`length(trim(${table.title})) > 0`),
    check('volumes_sort_non_negative', sql`${table.sortOrder} >= 0`),
  ],
)

export const chapters = sqliteTable(
  'chapters',
  {
    id: text('id').primaryKey().notNull(),
    volumeId: text('volume_id')
      .notNull()
      .references(() => volumes.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    contentJson: text('content_json').notNull(),
    wordCount: integer('word_count').notNull().default(0),
    sortOrder: integer('sort_order').notNull(),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
    deletedAt: integer('deleted_at'),
    status: text('status').notNull().default('draft'),
    outline: text('outline').notNull().default(''),
  },
  (table) => [
    index('idx_chapters_volume_order').on(table.volumeId, table.sortOrder),
    index('idx_chapters_deleted_at').on(table.deletedAt),
    check('chapters_title_not_blank', sql`length(trim(${table.title})) > 0`),
    check('chapters_content_valid_json', sql`json_valid(${table.contentJson})`),
    check('chapters_word_count_non_negative', sql`${table.wordCount} >= 0`),
    check('chapters_sort_non_negative', sql`${table.sortOrder} >= 0`),
    check(
      'chapters_status_valid',
      sql`${table.status} IN ('draft', 'needs_revision', 'completed', 'published')`,
    ),
  ],
)

export const plotThreads = sqliteTable(
  'plot_threads',
  {
    id: text('id').primaryKey().notNull(),
    workId: text('work_id')
      .notNull()
      .references(() => works.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    type: text('type').notNull(),
    status: text('status').notNull(),
    notes: text('notes').notNull().default(''),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [
    index('idx_plot_threads_work_updated').on(table.workId, table.updatedAt),
    index('idx_plot_threads_work_type_status').on(table.workId, table.type, table.status),
    check('plot_threads_name_not_blank', sql`length(trim(${table.name})) > 0`),
    check(
      'plot_threads_type_status_valid',
      sql`(${table.type} = 'plot_thread' AND ${table.status} IN ('not_started', 'in_progress', 'resolved')) OR (${table.type} = 'foreshadowing' AND ${table.status} IN ('not_planted', 'planted', 'paid_off'))`,
    ),
  ],
)

export const plotThreadChapters = sqliteTable(
  'plot_thread_chapters',
  {
    threadId: text('thread_id')
      .notNull()
      .references(() => plotThreads.id, { onDelete: 'cascade' }),
    chapterId: text('chapter_id')
      .notNull()
      .references(() => chapters.id, { onDelete: 'cascade' }),
  },
  (table) => [
    primaryKey({ columns: [table.threadId, table.chapterId] }),
    index('idx_plot_thread_chapters_chapter').on(table.chapterId),
  ],
)

export const searchIndexMeta = sqliteTable(
  'search_index_meta',
  {
    id: integer('id').primaryKey().notNull(),
    version: integer('version').notNull(),
    rebuiltAt: integer('rebuilt_at').notNull(),
  },
  (table) => [check('search_index_meta_single_row', sql`${table.id} = 1`)],
)

export const searchIndexQueue = sqliteTable(
  'search_index_queue',
  {
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.entityType, table.entityId] }),
    check(
      'search_index_queue_entity_type_valid',
      sql`${table.entityType} IN ('chapter', 'work_outline')`,
    ),
  ],
)

export const workState = sqliteTable('work_state', {
  workId: text('work_id')
    .primaryKey()
    .notNull()
    .references(() => works.id, { onDelete: 'cascade' }),
  lastChapterId: text('last_chapter_id').references(() => chapters.id, { onDelete: 'set null' }),
})

export const dailyStats = sqliteTable('daily_stats', {
  day: text('day').primaryKey().notNull(),
  wordsDelta: integer('words_delta').notNull().default(0),
  updatedAt: integer('updated_at').notNull(),
})

export const chapterSnapshots = sqliteTable(
  'chapter_snapshots',
  {
    id: text('id').primaryKey().notNull(),
    chapterId: text('chapter_id')
      .notNull()
      .references(() => chapters.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    title: text('title').notNull(),
    contentJson: text('content_json').notNull(),
    wordCount: integer('word_count').notNull(),
    note: text('note'),
    createdAt: integer('created_at').notNull(),
  },
  (table) => [
    index('idx_chapter_snapshots_chapter_created').on(table.chapterId, table.createdAt),
    index('idx_chapter_snapshots_chapter_kind').on(table.chapterId, table.kind, table.createdAt),
    check(
      'chapter_snapshots_kind_valid',
      sql`${table.kind} IN ('auto', 'manual', 'pre_restore')`,
    ),
    check('chapter_snapshots_content_valid_json', sql`json_valid(${table.contentJson})`),
    check('chapter_snapshots_word_count_non_negative', sql`${table.wordCount} >= 0`),
  ],
)

export const settings = sqliteTable(
  'settings',
  {
    key: text('key').primaryKey().notNull(),
    valueJson: text('value_json').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [check('settings_value_valid_json', sql`json_valid(${table.valueJson})`)],
)

export type WorkRow = typeof works.$inferSelect
export type VolumeRow = typeof volumes.$inferSelect
export type ChapterRow = typeof chapters.$inferSelect
export type WorkStateRow = typeof workState.$inferSelect
export type DailyStatsRow = typeof dailyStats.$inferSelect
export type SettingsRow = typeof settings.$inferSelect
export type ChapterSnapshotRow = typeof chapterSnapshots.$inferSelect
export type PlotThreadRow = typeof plotThreads.$inferSelect
export type PlotThreadChapterRow = typeof plotThreadChapters.$inferSelect
