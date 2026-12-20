import { sql } from 'drizzle-orm'
import {
  blob,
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

export const aiProviders = sqliteTable(
  'ai_providers',
  {
    id: text('id').primaryKey().notNull(),
    name: text('name').notNull(),
    baseUrl: text('base_url').notNull(),
    model: text('model').notNull(),
    apiKeyCiphertext: blob('api_key_ciphertext', { mode: 'buffer' }),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [
    check('ai_providers_name_length', sql`length(trim(${table.name})) BETWEEN 1 AND 40`),
    check('ai_providers_base_url_length', sql`length(trim(${table.baseUrl})) BETWEEN 1 AND 2048`),
    check('ai_providers_model_length', sql`length(trim(${table.model})) BETWEEN 1 AND 200`),
  ],
)

export const aiPromptTemplates = sqliteTable(
  'ai_prompt_templates',
  {
    id: text('id').primaryKey().notNull(),
    name: text('name').notNull(),
    capability: text('capability').notNull(),
    promptText: text('prompt_text').notNull(),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [
    check('ai_prompt_templates_name_length', sql`length(trim(${table.name})) BETWEEN 1 AND 60`),
    check(
      'ai_prompt_templates_capability',
      sql`${table.capability} IN ('continue','expand','condense','polish','names','chapter_outline','chapter_body')`,
    ),
    check(
      'ai_prompt_templates_prompt_length',
      sql`length(trim(${table.promptText})) BETWEEN 1 AND 8000`,
    ),
  ],
)

export const aiGenerations = sqliteTable(
  'ai_generations',
  {
    id: text('id').primaryKey().notNull(),
    workId: text('work_id').references(() => works.id, { onDelete: 'cascade' }),
    chapterId: text('chapter_id').references(() => chapters.id, { onDelete: 'set null' }),
    chapterTitle: text('chapter_title').notNull().default(''),
    capability: text('capability').notNull(),
    providerName: text('provider_name').notNull(),
    model: text('model').notNull(),
    templateId: text('template_id'),
    templateName: text('template_name').notNull(),
    templateText: text('template_text').notNull(),
    instruction: text('instruction').notNull().default(''),
    contextJson: text('context_json').notNull(),
    contextChars: integer('context_chars').notNull(),
    contextLimit: integer('context_limit').notNull(),
    templateChars: integer('template_chars').notNull(),
    instructionChars: integer('instruction_chars').notNull(),
    renderedPrompt: text('rendered_prompt').notNull(),
    targetJson: text('target_json'),
    status: text('status').notNull(),
    outputText: text('output_text').notNull().default(''),
    usagePromptTokens: integer('usage_prompt_tokens'),
    usageCompletionTokens: integer('usage_completion_tokens'),
    usageTotalTokens: integer('usage_total_tokens'),
    errorCode: text('error_code'),
    errorMessage: text('error_message'),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
    completedAt: integer('completed_at'),
  },
  (table) => [
    index('idx_ai_generations_work_created').on(table.workId, table.createdAt, table.id),
    check(
      'ai_generations_capability',
      sql`${table.capability} IN ('continue','expand','condense','polish','names','chapter_outline','chapter_body')`,
    ),
    check('ai_generations_status', sql`${table.status} IN ('running','completed','cancelled','failed')`),
    check('ai_generations_context_chars', sql`${table.contextChars} >= 0`),
    check('ai_generations_context_limit', sql`${table.contextLimit} >= 0`),
    check('ai_generations_template_chars', sql`${table.templateChars} >= 0`),
    check('ai_generations_instruction_chars', sql`${table.instructionChars} >= 0`),
    check(
      'ai_generations_usage_non_negative',
      sql`(${table.usagePromptTokens} IS NULL OR ${table.usagePromptTokens} >= 0) AND (${table.usageCompletionTokens} IS NULL OR ${table.usageCompletionTokens} >= 0) AND (${table.usageTotalTokens} IS NULL OR ${table.usageTotalTokens} >= 0)`,
    ),
    check('ai_generations_context_json', sql`json_valid(${table.contextJson})`),
    check(
      'ai_generations_target_json',
      sql`${table.targetJson} IS NULL OR json_valid(${table.targetJson})`,
    ),
  ],
)

export const aiGenerationApplications = sqliteTable(
  'ai_generation_applications',
  {
    generationId: text('generation_id')
      .primaryKey()
      .notNull()
      .references(() => aiGenerations.id, { onDelete: 'cascade' }),
    workId: text('work_id').notNull(),
    chapterId: text('chapter_id').notNull(),
    targetKind: text('target_kind').notNull(),
    beforeText: text('before_text').notNull(),
    afterText: text('after_text').notNull(),
    afterFrom: integer('after_from'),
    afterTo: integer('after_to'),
    appliedAt: integer('applied_at').notNull(),
    revertedAt: integer('reverted_at'),
  },
  (table) => [
    check('ai_generation_applications_kind', sql`${table.targetKind} IN ('body','outline')`),
    check(
      'ai_generation_applications_range',
      sql`(${table.targetKind} = 'outline' AND ${table.afterFrom} IS NULL AND ${table.afterTo} IS NULL) OR (${table.targetKind} = 'body' AND ${table.afterFrom} >= 0 AND ${table.afterTo} > ${table.afterFrom})`,
    ),
    check(
      'ai_generation_applications_reverted_at',
      sql`${table.revertedAt} IS NULL OR ${table.revertedAt} >= ${table.appliedAt}`,
    ),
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
export type AiProviderRow = typeof aiProviders.$inferSelect
export type AiPromptTemplateRow = typeof aiPromptTemplates.$inferSelect
export type AiGenerationRow = typeof aiGenerations.$inferSelect
export type AiGenerationApplicationRow = typeof aiGenerationApplications.$inferSelect
