import { sql } from 'drizzle-orm'
import { check, index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core'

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
  },
  (table) => [
    index('idx_works_updated_at').on(table.updatedAt),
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
  },
  (table) => [
    index('idx_volumes_work_order').on(table.workId, table.sortOrder),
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
  },
  (table) => [
    index('idx_chapters_volume_order').on(table.volumeId, table.sortOrder),
    check('chapters_title_not_blank', sql`length(trim(${table.title})) > 0`),
    check('chapters_content_valid_json', sql`json_valid(${table.contentJson})`),
    check('chapters_word_count_non_negative', sql`${table.wordCount} >= 0`),
    check('chapters_sort_non_negative', sql`${table.sortOrder} >= 0`),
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
