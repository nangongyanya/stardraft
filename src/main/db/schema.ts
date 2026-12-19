import { sql } from 'drizzle-orm'
import {
  check,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core'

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

export const settingEntities = sqliteTable(
  'setting_entities',
  {
    id: text('id').primaryKey().notNull(),
    workId: text('work_id')
      .notNull()
      .references(() => works.id, { onDelete: 'cascade' }),
    type: text('type').notNull(),
    name: text('name').notNull(),
    summary: text('summary').notNull().default(''),
    details: text('details').notNull().default(''),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [
    index('idx_setting_entities_work_updated').on(table.workId, table.updatedAt),
    check(
      'setting_entities_type_valid',
      sql`${table.type} IN ('character', 'location', 'faction', 'item', 'world_rule')`,
    ),
    check('setting_entities_name_length', sql`length(trim(${table.name})) BETWEEN 1 AND 100`),
    check('setting_entities_summary_length', sql`length(${table.summary}) <= 500`),
  ],
)

export const settingEntityAliases = sqliteTable(
  'setting_entity_aliases',
  {
    entityId: text('entity_id')
      .notNull()
      .references(() => settingEntities.id, { onDelete: 'cascade' }),
    alias: text('alias').notNull(),
    sortOrder: integer('sort_order').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.entityId, table.alias] }),
    index('idx_setting_entity_aliases_order').on(table.entityId, table.sortOrder),
    check('setting_entity_aliases_name_length', sql`length(trim(${table.alias})) BETWEEN 1 AND 100`),
    check('setting_entity_aliases_sort_non_negative', sql`${table.sortOrder} >= 0`),
  ],
)

export const settingEntityTags = sqliteTable(
  'setting_entity_tags',
  {
    entityId: text('entity_id')
      .notNull()
      .references(() => settingEntities.id, { onDelete: 'cascade' }),
    tag: text('tag').notNull(),
    sortOrder: integer('sort_order').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.entityId, table.tag] }),
    index('idx_setting_entity_tags_order').on(table.entityId, table.sortOrder),
    check('setting_entity_tags_length', sql`length(trim(${table.tag})) BETWEEN 1 AND 20`),
    check('setting_entity_tags_sort_non_negative', sql`${table.sortOrder} >= 0`),
  ],
)

export const settingEntityChapters = sqliteTable(
  'setting_entity_chapters',
  {
    entityId: text('entity_id')
      .notNull()
      .references(() => settingEntities.id, { onDelete: 'cascade' }),
    chapterId: text('chapter_id')
      .notNull()
      .references(() => chapters.id, { onDelete: 'cascade' }),
  },
  (table) => [
    primaryKey({ columns: [table.entityId, table.chapterId] }),
    index('idx_setting_entity_chapters_chapter').on(table.chapterId),
  ],
)

export const characterRelationships = sqliteTable(
  'character_relationships',
  {
    id: text('id').primaryKey().notNull(),
    workId: text('work_id')
      .notNull()
      .references(() => works.id, { onDelete: 'cascade' }),
    characterLowId: text('character_low_id')
      .notNull()
      .references(() => settingEntities.id, { onDelete: 'cascade' }),
    characterHighId: text('character_high_id')
      .notNull()
      .references(() => settingEntities.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [
    index('idx_character_relationships_work_updated').on(table.workId, table.updatedAt),
    index('idx_character_relationships_low').on(table.characterLowId),
    index('idx_character_relationships_high').on(table.characterHighId),
    uniqueIndex('uq_character_relationships_pair_name').on(
      table.workId,
      table.characterLowId,
      table.characterHighId,
      table.name,
    ),
    check('character_relationships_distinct_pair', sql`${table.characterLowId} <> ${table.characterHighId}`),
    check('character_relationships_name_length', sql`length(trim(${table.name})) BETWEEN 1 AND 100`),
  ],
)

export const timelineEvents = sqliteTable(
  'timeline_events',
  {
    id: text('id').primaryKey().notNull(),
    workId: text('work_id')
      .notNull()
      .references(() => works.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    timeLabel: text('time_label').notNull().default(''),
    description: text('description').notNull().default(''),
    sortOrder: integer('sort_order').notNull(),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [
    index('idx_timeline_events_work_order').on(table.workId, table.sortOrder, table.id),
    check('timeline_events_title_length', sql`length(trim(${table.title})) BETWEEN 1 AND 100`),
    check('timeline_events_time_label_length', sql`length(${table.timeLabel}) <= 50`),
    check('timeline_events_sort_non_negative', sql`${table.sortOrder} >= 0`),
  ],
)

export const timelineEventChapters = sqliteTable(
  'timeline_event_chapters',
  {
    eventId: text('event_id')
      .notNull()
      .references(() => timelineEvents.id, { onDelete: 'cascade' }),
    chapterId: text('chapter_id')
      .notNull()
      .references(() => chapters.id, { onDelete: 'cascade' }),
  },
  (table) => [
    primaryKey({ columns: [table.eventId, table.chapterId] }),
    index('idx_timeline_event_chapters_chapter').on(table.chapterId),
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

export const materials = sqliteTable(
  'materials',
  {
    id: text('id').primaryKey().notNull(),
    title: text('title').notNull(),
    body: text('body').notNull(),
    source: text('source').notNull().default(''),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [
    index('idx_materials_updated_at').on(table.updatedAt, table.id),
    check('materials_title_length', sql`length(trim(${table.title})) BETWEEN 1 AND 100`),
    check('materials_body_length', sql`length(trim(${table.body})) BETWEEN 1 AND 5000`),
    check('materials_source_length', sql`length(${table.source}) <= 200`),
  ],
)

export const materialTags = sqliteTable(
  'material_tags',
  {
    materialId: text('material_id')
      .notNull()
      .references(() => materials.id, { onDelete: 'cascade' }),
    tag: text('tag').notNull(),
    sortOrder: integer('sort_order').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.materialId, table.tag] }),
    index('idx_material_tags_tag').on(table.tag, table.materialId),
    check('material_tags_tag_length', sql`length(trim(${table.tag})) BETWEEN 1 AND 20`),
    check('material_tags_sort_non_negative', sql`${table.sortOrder} >= 0`),
  ],
)

export const customSensitiveTerms = sqliteTable(
  'custom_sensitive_terms',
  {
    termKey: text('term_key').primaryKey().notNull(),
    term: text('term').notNull(),
    createdAt: integer('created_at').notNull(),
  },
  (table) => [
    check('custom_sensitive_terms_term_length', sql`length(trim(${table.term})) BETWEEN 1 AND 32`),
    check('custom_sensitive_terms_term_single_line', sql`instr(${table.term}, char(10)) = 0 AND instr(${table.term}, char(13)) = 0`),
  ],
)

export const dailyGoalHistory = sqliteTable(
  'daily_goal_history',
  {
    day: text('day').primaryKey().notNull(),
    goal: integer('goal'),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [
    check('daily_goal_history_goal_positive', sql`${table.goal} IS NULL OR ${table.goal} > 0`),
    check('daily_goal_history_day_format', sql`${table.day} GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'`),
  ],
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
export type SettingEntityRow = typeof settingEntities.$inferSelect
export type CharacterRelationshipRow = typeof characterRelationships.$inferSelect
export type TimelineEventRow = typeof timelineEvents.$inferSelect
export type MaterialRow = typeof materials.$inferSelect
export type MaterialTagRow = typeof materialTags.$inferSelect
export type CustomSensitiveTermRow = typeof customSensitiveTerms.$inferSelect
export type DailyGoalHistoryRow = typeof dailyGoalHistory.$inferSelect
