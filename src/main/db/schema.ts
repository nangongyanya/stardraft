import { sql } from 'drizzle-orm'
import {
  type AnySQLiteColumn,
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
    avatarFile: text('avatar_file'),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [
    index('idx_setting_entities_work_updated').on(table.workId, table.updatedAt),
    check(
      'setting_entities_type_valid',
      sql`${table.type} IN ('character', 'creature', 'location', 'faction', 'item', 'world_rule')`,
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
    timeKind: text('time_kind').notNull().default('unknown'),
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
    check('timeline_events_time_kind', sql`${table.timeKind} IN ('ordered','relative','unknown')`),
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
    narrativeRole: text('narrative_role').notNull().default('present'),
  },
  (table) => [
    primaryKey({ columns: [table.eventId, table.chapterId] }),
    index('idx_timeline_event_chapters_chapter').on(table.chapterId),
    check('timeline_event_chapters_narrative_role', sql`${table.narrativeRole} IN ('present','flashback','mentioned')`),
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

/**
 * v1.6 写作时长明细。**只有明细，没有日聚合表**（tech §2.1 / T-4）：
 * 时长统计一律在查询时 GROUP BY，避免同一数字出现两条计算路径。
 */
export const writingSessions = sqliteTable(
  'writing_sessions',
  {
    id: text('id').primaryKey().notNull(),
    hudSessionId: text('hud_session_id').notNull(),
    workId: text('work_id')
      .notNull()
      .references(() => works.id, { onDelete: 'cascade' }),
    chapterId: text('chapter_id').references(() => chapters.id, { onDelete: 'set null' }),
    day: text('day').notNull(),
    startedAt: integer('started_at').notNull(),
    endedAt: integer('ended_at'),
    effectiveSeconds: integer('effective_seconds').notNull().default(0),
    netChars: integer('net_chars').notNull().default(0),
    aiChars: integer('ai_chars').notNull().default(0),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [
    index('idx_writing_sessions_day').on(table.day),
    index('idx_writing_sessions_work_day').on(table.workId, table.day),
    index('idx_writing_sessions_hud').on(table.hudSessionId),
    check('writing_sessions_day_format', sql`${table.day} GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'`),
    check('writing_sessions_effective_non_negative', sql`${table.effectiveSeconds} >= 0`),
    check('writing_sessions_started_positive', sql`${table.startedAt} > 0`),
    check('writing_sessions_ended_after_start', sql`${table.endedAt} IS NULL OR ${table.endedAt} >= ${table.startedAt}`),
    check('writing_sessions_ai_chars_non_negative', sql`${table.aiChars} >= 0`),
    // 净增字可以是负的（一天里删的比写的多），此时 AI 字数只能是 0，所以上限取 max(net, 0)。
    check('writing_sessions_ai_chars_within_net', sql`${table.aiChars} <= max(${table.netChars}, 0)`),
  ],
)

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
    reasoningEnabled: integer('reasoning_enabled', { mode: 'boolean' }).notNull().default(true),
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

export const storyEntries = sqliteTable(
  'story_entries',
  {
    id: text('id').primaryKey().notNull(),
    workId: text('work_id').notNull().references(() => works.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    subjectEntityId: text('subject_entity_id').references(() => settingEntities.id, { onDelete: 'set null' }),
    predicateKey: text('predicate_key').notNull(),
    valueText: text('value_text').notNull().default(''),
    payloadJson: text('payload_json').notNull(),
    statement: text('statement').notNull(),
    scopeFromChapterId: text('scope_from_chapter_id').references(() => chapters.id, { onDelete: 'set null' }),
    scopeToChapterId: text('scope_to_chapter_id').references(() => chapters.id, { onDelete: 'set null' }),
    storyTimeText: text('story_time_text').notNull().default(''),
    status: text('status').notNull().default('confirmed'),
    origin: text('origin').notNull().default('manual'),
    notes: text('notes').notNull().default(''),
    version: integer('version').notNull().default(1),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
    confirmedAt: integer('confirmed_at'),
    lockedAt: integer('locked_at'),
    voidedAt: integer('voided_at'),
  },
  (table) => [
    index('idx_story_entries_work_status_kind').on(table.workId, table.status, table.kind),
    index('idx_story_entries_work_subject').on(table.workId, table.subjectEntityId),
    index('idx_story_entries_work_predicate').on(table.workId, table.predicateKey),
    check('story_entries_kind', sql`${table.kind} IN ('fact','state','rule','knowledge','observation')`),
    check('story_entries_status', sql`${table.status} IN ('confirmed','locked','void')`),
    check('story_entries_origin', sql`${table.origin} IN ('manual','ai_confirmed')`),
    check('story_entries_statement_length', sql`length(trim(${table.statement})) BETWEEN 1 AND 2000`),
    check('story_entries_json', sql`json_valid(${table.payloadJson})`),
    check('story_entries_version_positive', sql`${table.version} >= 1`),
  ],
)

export const storyEntryEvidence = sqliteTable(
  'story_entry_evidence',
  {
    id: text('id').primaryKey().notNull(),
    entryId: text('entry_id').notNull().references(() => storyEntries.id, { onDelete: 'cascade' }),
    chapterId: text('chapter_id').references(() => chapters.id, { onDelete: 'set null' }),
    chapterTitleSnapshot: text('chapter_title_snapshot').notNull().default(''),
    quoteText: text('quote_text').notNull(),
    quoteStart: integer('quote_start'),
    quoteEnd: integer('quote_end'),
    quoteDigest: text('quote_digest').notNull(),
    createdAt: integer('created_at').notNull(),
  },
  (table) => [
    index('idx_story_entry_evidence_entry').on(table.entryId),
    check('story_entry_evidence_quote_length', sql`length(trim(${table.quoteText})) BETWEEN 1 AND 2000`),
  ],
)

export const storyProposals = sqliteTable(
  'story_proposals',
  {
    id: text('id').primaryKey().notNull(),
    workId: text('work_id').notNull().references(() => works.id, { onDelete: 'cascade' }),
    runId: text('run_id').references(() => storyRuns.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    operation: text('operation').notNull(),
    targetId: text('target_id'),
    targetVersion: integer('target_version'),
    payloadJson: text('payload_json').notNull(),
    evidenceJson: text('evidence_json').notNull(),
    rationale: text('rationale').notNull().default(''),
    status: text('status').notNull().default('pending'),
    conflictJson: text('conflict_json'),
    createdAt: integer('created_at').notNull(),
    decidedAt: integer('decided_at'),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [
    index('idx_story_proposals_work_status').on(table.workId, table.status),
    check('story_proposals_kind', sql`${table.kind} IN ('entity','fact','state','rule','knowledge','observation','timeline','commitment','voice')`),
    check('story_proposals_operation', sql`${table.operation} IN ('create','update')`),
    check('story_proposals_status', sql`${table.status} IN ('pending','accepted','rejected','stale')`),
    check('story_proposals_json', sql`json_valid(${table.payloadJson}) AND json_valid(${table.evidenceJson})`),
  ],
)

export const storyRuns = sqliteTable(
  'story_runs',
  {
    id: text('id').primaryKey().notNull(),
    workId: text('work_id').notNull().references(() => works.id, { onDelete: 'cascade' }),
    skill: text('skill').notNull(),
    mode: text('mode').notNull(),
    scopeJson: text('scope_json').notNull(),
    status: text('status').notNull(),
    stage: text('stage').notNull().default(''),
    processed: integer('processed').notNull().default(0),
    total: integer('total').notNull().default(0),
    providerName: text('provider_name'),
    model: text('model'),
    errorCode: text('error_code'),
    errorMessage: text('error_message'),
    usageTotalTokens: integer('usage_total_tokens'),
    interrupted: integer('interrupted').notNull().default(0),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
    finishedAt: integer('finished_at'),
  },
  (table) => [
    index('idx_story_runs_work_created').on(table.workId, table.createdAt),
    check('story_runs_skill', sql`${table.skill} IN ('canon-extractor','continuity-auditor','thread-auditor','memory-steward')`),
    check('story_runs_mode', sql`${table.mode} IN ('local','ai')`),
    check('story_runs_status', sql`${table.status} IN ('running','completed','cancelled','failed')`),
    check('story_runs_progress', sql`${table.processed} >= 0 AND ${table.total} >= 0`),
    check('story_runs_scope_json', sql`json_valid(${table.scopeJson})`),
  ],
)

export const storyReports = sqliteTable(
  'story_reports',
  {
    id: text('id').primaryKey().notNull(),
    workId: text('work_id').notNull().references(() => works.id, { onDelete: 'cascade' }),
    runId: text('run_id').notNull(),
    parentReportId: text('parent_report_id').references((): AnySQLiteColumn => storyReports.id, { onDelete: 'set null' }),
    skill: text('skill').notNull(),
    mode: text('mode').notNull(),
    scopeJson: text('scope_json').notNull(),
    ruleSetVersion: text('rule_set_version').notNull(),
    storyRevision: integer('story_revision').notNull(),
    scopeSnapshotJson: text('scope_snapshot_json').notNull(),
    providerName: text('provider_name'),
    model: text('model'),
    createdAt: integer('created_at').notNull(),
    completedAt: integer('completed_at').notNull(),
  },
  (table) => [
    index('idx_story_reports_work_created').on(table.workId, table.createdAt),
    check('story_reports_mode', sql`${table.mode} IN ('local','ai_tips')`),
    check('story_reports_skill', sql`${table.skill} IN ('continuity-auditor','thread-auditor')`),
    check('story_reports_json', sql`json_valid(${table.scopeJson}) AND json_valid(${table.scopeSnapshotJson})`),
  ],
)

export const storyFindings = sqliteTable(
  'story_findings',
  {
    id: text('id').primaryKey().notNull(),
    reportId: text('report_id').notNull().references(() => storyReports.id, { onDelete: 'cascade' }),
    workId: text('work_id').notNull().references(() => works.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    severity: text('severity').notNull(),
    ruleId: text('rule_id'),
    category: text('category').notNull(),
    title: text('title').notNull(),
    explanation: text('explanation').notNull(),
    suggestion: text('suggestion').notNull(),
    status: text('status').notNull().default('open'),
    note: text('note').notNull().default(''),
    evidenceJson: text('evidence_json').notNull(),
    basisJson: text('basis_json').notNull(),
    dedupeKey: text('dedupe_key').notNull(),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [
    index('idx_story_findings_report').on(table.reportId),
    check('story_findings_kind', sql`${table.kind} IN ('deterministic','ai_tip')`),
    check('story_findings_severity', sql`${table.severity} IN ('hard','risk','suggestion','unverified')`),
    check('story_findings_status', sql`${table.status} IN ('open','handled','ignored','false_positive')`),
    check('story_findings_authority', sql`(${table.kind} = 'deterministic' AND ${table.severity} IN ('hard','risk','suggestion') AND ${table.ruleId} IS NOT NULL) OR (${table.kind} = 'ai_tip' AND ${table.severity} = 'unverified')`),
    check('story_findings_json', sql`json_valid(${table.evidenceJson}) AND json_valid(${table.basisJson})`),
  ],
)

export const storyWorkRevisions = sqliteTable('story_work_revisions', {
  workId: text('work_id').primaryKey().notNull().references(() => works.id, { onDelete: 'cascade' }),
  revision: integer('revision').notNull().default(0),
  updatedAt: integer('updated_at').notNull(),
})

export const storySummaries = sqliteTable(
  'story_summaries',
  {
    id: text('id').primaryKey().notNull(),
    workId: text('work_id').notNull().references(() => works.id, { onDelete: 'cascade' }),
    targetKind: text('target_kind').notNull(),
    targetId: text('target_id').notNull(),
    targetTitleSnapshot: text('target_title_snapshot').notNull().default(''),
    rangeFromChapterId: text('range_from_chapter_id').references(() => chapters.id, { onDelete: 'set null' }),
    rangeToChapterId: text('range_to_chapter_id').references(() => chapters.id, { onDelete: 'set null' }),
    content: text('content').notNull(),
    status: text('status').notNull().default('confirmed'),
    origin: text('origin').notNull().default('manual'),
    providerName: text('provider_name'),
    model: text('model'),
    sourceHash: text('source_hash').notNull(),
    generatedAt: integer('generated_at'),
    confirmedAt: integer('confirmed_at'),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
    version: integer('version').notNull().default(1),
  },
  (table) => [
    index('idx_story_summaries_work_target').on(table.workId, table.targetKind, table.targetId),
    uniqueIndex('uq_story_summaries_confirmed_target').on(table.workId, table.targetKind, table.targetId).where(sql`${table.status} = 'confirmed'`),
    uniqueIndex('uq_story_summaries_draft_target').on(table.workId, table.targetKind, table.targetId).where(sql`${table.status} = 'draft'`),
    check('story_summaries_kind', sql`${table.targetKind} IN ('chapter','volume')`),
    check('story_summaries_status', sql`${table.status} IN ('draft','confirmed','superseded')`),
    check('story_summaries_origin', sql`${table.origin} IN ('manual','ai')`),
    check('story_summaries_content_length', sql`length(trim(${table.content})) BETWEEN 1 AND 4000`),
  ],
)

export const storyVoiceProfiles = sqliteTable(
  'story_voice_profiles',
  {
    id: text('id').primaryKey().notNull(),
    workId: text('work_id').notNull().references(() => works.id, { onDelete: 'cascade' }),
    scope: text('scope').notNull(),
    entityId: text('entity_id').references(() => settingEntities.id, { onDelete: 'set null' }),
    name: text('name').notNull(),
    pov: text('pov').notNull().default(''),
    tense: text('tense').notNull().default(''),
    styleNotes: text('style_notes').notNull().default(''),
    forbiddenPhrasesJson: text('forbidden_phrases_json').notNull().default('[]'),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
    version: integer('version').notNull().default(1),
  },
  (table) => [
    index('idx_story_voice_profiles_work').on(table.workId),
    uniqueIndex('uq_story_voice_profiles_narrative').on(table.workId).where(sql`${table.scope} = 'narrative'`),
    uniqueIndex('uq_story_voice_profiles_character').on(table.workId, table.entityId).where(sql`${table.scope} = 'character' AND ${table.entityId} IS NOT NULL`),
    check('story_voice_profiles_scope', sql`${table.scope} IN ('narrative','character')`),
    check('story_voice_profiles_forbidden_json', sql`json_valid(${table.forbiddenPhrasesJson})`),
  ],
)

export const storyVoiceSamples = sqliteTable(
  'story_voice_samples',
  {
    id: text('id').primaryKey().notNull(),
    profileId: text('profile_id').notNull().references(() => storyVoiceProfiles.id, { onDelete: 'cascade' }),
    chapterId: text('chapter_id').references(() => chapters.id, { onDelete: 'set null' }),
    chapterTitleSnapshot: text('chapter_title_snapshot').notNull().default(''),
    quoteText: text('quote_text').notNull(),
    quoteStart: integer('quote_start'),
    quoteEnd: integer('quote_end'),
    quoteDigest: text('quote_digest').notNull(),
    note: text('note').notNull().default(''),
    createdAt: integer('created_at').notNull(),
  },
  (table) => [
    index('idx_story_voice_samples_profile').on(table.profileId),
    check('story_voice_samples_quote_length', sql`length(trim(${table.quoteText})) BETWEEN 1 AND 2000`),
  ],
)

export const storyEntryRevisions = sqliteTable(
  'story_entry_revisions',
  {
    id: text('id').primaryKey().notNull(),
    entryId: text('entry_id')
      .notNull()
      .references(() => storyEntries.id, { onDelete: 'cascade' }),
    version: integer('version').notNull(),
    changedAt: integer('changed_at').notNull(),
    changedFieldsJson: text('changed_fields_json').notNull(),
    actorKind: text('actor_kind').notNull(),
    proposalId: text('proposal_id'),
  },
  (table) => [
    index('idx_story_entry_revisions_entry_version').on(table.entryId, table.version),
    check('story_entry_revisions_version_positive', sql`${table.version} >= 1`),
    check('story_entry_revisions_actor', sql`${table.actorKind} IN ('author_manual','author_proposal_accept','author_conflict_resolve')`),
    check('story_entry_revisions_json', sql`json_valid(${table.changedFieldsJson})`),
  ],
)

export const storyCommitments = sqliteTable(
  'story_commitments',
  {
    threadId: text('thread_id')
      .primaryKey()
      .notNull()
      .references(() => plotThreads.id, { onDelete: 'cascade' }),
    workId: text('work_id')
      .notNull()
      .references(() => works.id, { onDelete: 'cascade' }),
    expectedFromChapterId: text('expected_from_chapter_id').references(() => chapters.id, { onDelete: 'set null' }),
    expectedToChapterId: text('expected_to_chapter_id').references(() => chapters.id, { onDelete: 'set null' }),
    trackingState: text('tracking_state').notNull().default('tracking'),
    lastProgressChapterId: text('last_progress_chapter_id').references(() => chapters.id, { onDelete: 'set null' }),
    resolvedChapterId: text('resolved_chapter_id').references(() => chapters.id, { onDelete: 'set null' }),
    reason: text('reason').notNull().default(''),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [
    index('idx_story_commitments_work').on(table.workId),
    check('story_commitments_tracking_state', sql`${table.trackingState} IN ('tracking','resolved','abandoned')`),
  ],
)

export const storyCommitmentEvidence = sqliteTable(
  'story_commitment_evidence',
  {
    id: text('id').primaryKey().notNull(),
    threadId: text('thread_id')
      .notNull()
      .references(() => plotThreads.id, { onDelete: 'cascade' }),
    chapterId: text('chapter_id').references(() => chapters.id, { onDelete: 'set null' }),
    chapterTitleSnapshot: text('chapter_title_snapshot').notNull().default(''),
    quoteText: text('quote_text').notNull(),
    quoteDigest: text('quote_digest').notNull(),
    quoteStart: integer('quote_start'),
    quoteEnd: integer('quote_end'),
    kind: text('kind').notNull(),
    createdAt: integer('created_at').notNull(),
  },
  (table) => [
    index('idx_story_commitment_evidence_thread').on(table.threadId),
    check('story_commitment_evidence_kind', sql`${table.kind} IN ('progress','resolved')`),
    check('story_commitment_evidence_quote_length', sql`length(trim(${table.quoteText})) BETWEEN 1 AND 2000`),
  ],
)

// v1.2 章节共创
export const creationArcPlans = sqliteTable(
  'creation_arc_plans',
  {
    id: text('id').primaryKey().notNull(),
    workId: text('work_id').notNull().references(() => works.id, { onDelete: 'cascade' }),
    volumeId: text('volume_id').notNull().references(() => volumes.id, { onDelete: 'cascade' }),
    goal: text('goal').notNull().default(''),
    conflict: text('conflict').notNull().default(''),
    turnsJson: text('turns_json').notNull().default('[]'),
    threadsJson: text('threads_json').notNull().default('[]'),
    taboosJson: text('taboos_json').notNull().default('[]'),
    status: text('status').notNull().default('draft'),
    version: integer('version').notNull().default(1),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
    lockedAt: integer('locked_at'),
  },
  (table) => [
    uniqueIndex('idx_creation_arc_plans_volume').on(table.volumeId),
    index('idx_creation_arc_plans_work').on(table.workId),
    check('creation_arc_plans_status', sql`${table.status} IN ('draft','locked')`),
    check('creation_arc_plans_version', sql`${table.version} >= 1`),
    check('creation_arc_plans_json', sql`json_valid(${table.turnsJson}) AND json_valid(${table.threadsJson}) AND json_valid(${table.taboosJson})`),
  ],
)

export const creationChapterPlans = sqliteTable(
  'creation_chapter_plans',
  {
    id: text('id').primaryKey().notNull(),
    workId: text('work_id').notNull().references(() => works.id, { onDelete: 'cascade' }),
    chapterId: text('chapter_id').notNull().references(() => chapters.id, { onDelete: 'cascade' }),
    goal: text('goal').notNull().default(''),
    pov: text('pov').notNull().default(''),
    timeLabel: text('time_label').notNull().default(''),
    place: text('place').notNull().default(''),
    entryState: text('entry_state').notNull().default(''),
    targetWords: integer('target_words'),
    mustHappenJson: text('must_happen_json').notNull().default('[]'),
    mustNotHappenJson: text('must_not_happen_json').notNull().default('[]'),
    threadsJson: text('threads_json').notNull().default('[]'),
    endHook: text('end_hook').notNull().default(''),
    status: text('status').notNull().default('draft'),
    version: integer('version').notNull().default(1),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
    lockedAt: integer('locked_at'),
  },
  (table) => [
    uniqueIndex('idx_creation_chapter_plans_chapter').on(table.chapterId),
    index('idx_creation_chapter_plans_work').on(table.workId),
    check('creation_chapter_plans_status', sql`${table.status} IN ('draft','locked')`),
    check('creation_chapter_plans_version', sql`${table.version} >= 1 AND (${table.targetWords} IS NULL OR ${table.targetWords} >= 0)`),
    check('creation_chapter_plans_json', sql`json_valid(${table.mustHappenJson}) AND json_valid(${table.mustNotHappenJson}) AND json_valid(${table.threadsJson})`),
  ],
)

export const creationScenes = sqliteTable(
  'creation_scenes',
  {
    id: text('id').primaryKey().notNull(),
    chapterPlanId: text('chapter_plan_id').notNull().references(() => creationChapterPlans.id, { onDelete: 'cascade' }),
    workId: text('work_id').notNull().references(() => works.id, { onDelete: 'cascade' }),
    chapterId: text('chapter_id').notNull().references(() => chapters.id, { onDelete: 'cascade' }),
    title: text('title').notNull().default(''),
    goal: text('goal').notNull().default(''),
    obstacle: text('obstacle').notNull().default(''),
    turn: text('turn').notNull().default(''),
    result: text('result').notNull().default(''),
    targetWords: integer('target_words'),
    entityIdsJson: text('entity_ids_json').notNull().default('[]'),
    threadsJson: text('threads_json').notNull().default('[]'),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
    deletedAt: integer('deleted_at'),
  },
  (table) => [
    index('idx_creation_scenes_plan_order').on(table.chapterPlanId, table.sortOrder),
    index('idx_creation_scenes_chapter').on(table.chapterId),
    check('creation_scenes_order_non_negative', sql`${table.sortOrder} >= 0`),
    check('creation_scenes_json', sql`json_valid(${table.entityIdsJson}) AND json_valid(${table.threadsJson})`),
  ],
)

export const creationRuns = sqliteTable(
  'creation_runs',
  {
    id: text('id').primaryKey().notNull(),
    workId: text('work_id').notNull().references(() => works.id, { onDelete: 'cascade' }),
    skill: text('skill').notNull(),
    status: text('status').notNull().default('running'),
    stage: text('stage').notNull().default(''),
    processed: integer('processed').notNull().default(0),
    total: integer('total').notNull().default(0),
    scopeJson: text('scope_json').notNull(),
    planVersion: integer('plan_version'),
    storyRevision: integer('story_revision'),
    contextFingerprint: text('context_fingerprint'),
    contextManifestJson: text('context_manifest_json'),
    contextChars: integer('context_chars'),
    budgetChars: integer('budget_chars'),
    providerName: text('provider_name'),
    model: text('model'),
    estimatedRequests: integer('estimated_requests'),
    usagePromptTokens: integer('usage_prompt_tokens'),
    usageCompletionTokens: integer('usage_completion_tokens'),
    usageTotalTokens: integer('usage_total_tokens'),
    errorCode: text('error_code'),
    errorMessage: text('error_message'),
    interrupted: integer('interrupted').notNull().default(0),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
    finishedAt: integer('finished_at'),
  },
  (table) => [
    index('idx_creation_runs_work_status').on(table.workId, table.status),
    check('creation_runs_skill', sql`${table.skill} IN ('arc-planner','chapter-planner','chapter-drafter','scene-drafter','review','targeted-reviser','memory-steward')`),
    check('creation_runs_status', sql`${table.status} IN ('running','completed','cancelled','failed')`),
    check('creation_runs_json', sql`json_valid(${table.scopeJson}) AND (${table.contextManifestJson} IS NULL OR json_valid(${table.contextManifestJson}))`),
    check('creation_runs_counts', sql`${table.processed} >= 0 AND ${table.total} >= 0 AND (${table.estimatedRequests} IS NULL OR ${table.estimatedRequests} >= 0)`),
  ],
)

export const creationCandidates = sqliteTable(
  'creation_candidates',
  {
    id: text('id').primaryKey().notNull(),
    workId: text('work_id').notNull().references(() => works.id, { onDelete: 'cascade' }),
    chapterId: text('chapter_id').notNull().references(() => chapters.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    sceneId: text('scene_id'),
    sceneTitleSnapshot: text('scene_title_snapshot').notNull().default(''),
    version: integer('version').notNull(),
    contentText: text('content_text').notNull(),
    originSkill: text('origin_skill').notNull(),
    status: text('status').notNull().default('active'),
    runId: text('run_id').references(() => creationRuns.id, { onDelete: 'set null' }),
    agentRunId: text('agent_run_id'),
    parentCandidateId: text('parent_candidate_id'),
    planVersion: integer('plan_version'),
    contextFingerprint: text('context_fingerprint'),
    providerName: text('provider_name'),
    model: text('model'),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
    appliedAt: integer('applied_at'),
  },
  (table) => [
    index('idx_creation_candidates_chapter_status').on(table.chapterId, table.kind, table.status),
    index('idx_creation_candidates_scene').on(table.sceneId),
    check('creation_candidates_kind', sql`${table.kind} IN ('scene','chapter')`),
    check('creation_candidates_origin', sql`${table.originSkill} IN ('scene-drafter','chapter-drafter','targeted-reviser','manual','assemble')`),
    check('creation_candidates_status', sql`${table.status} IN ('active','applied','deleted')`),
    check('creation_candidates_version', sql`${table.version} >= 1`),
    check('creation_candidates_length', sql`length(${table.contentText}) BETWEEN 1 AND 200000`),
  ],
)

export const creationCandidateScenes = sqliteTable(
  'creation_candidate_scenes',
  {
    chapterCandidateId: text('chapter_candidate_id').notNull().references(() => creationCandidates.id, { onDelete: 'cascade' }),
    sceneId: text('scene_id').notNull(),
    sceneCandidateId: text('scene_candidate_id').notNull().references(() => creationCandidates.id, { onDelete: 'cascade' }),
    sortOrder: integer('sort_order').notNull().default(0),
    sceneTitleSnapshot: text('scene_title_snapshot').notNull().default(''),
  },
  (table) => [
    primaryKey({ columns: [table.chapterCandidateId, table.sceneId] }),
    index('idx_creation_candidate_scenes_source').on(table.sceneCandidateId),
    check('creation_candidate_scenes_order', sql`${table.sortOrder} >= 0`),
  ],
)

export const creationPlanProposals = sqliteTable(
  'creation_plan_proposals',
  {
    id: text('id').primaryKey().notNull(),
    workId: text('work_id').notNull().references(() => works.id, { onDelete: 'cascade' }),
    runId: text('run_id').notNull().references(() => creationRuns.id, { onDelete: 'cascade' }),
    targetKind: text('target_kind').notNull(),
    targetId: text('target_id').notNull(),
    field: text('field').notNull(),
    valueJson: text('value_json').notNull(),
    rationale: text('rationale').notNull().default(''),
    status: text('status').notNull().default('pending'),
    createdAt: integer('created_at').notNull(),
    decidedAt: integer('decided_at'),
  },
  (table) => [
    index('idx_creation_plan_proposals_work_status').on(table.workId, table.status),
    check('creation_plan_proposals_target', sql`${table.targetKind} IN ('arc','chapter')`),
    check('creation_plan_proposals_status', sql`${table.status} IN ('pending','accepted','rejected')`),
    check('creation_plan_proposals_json', sql`json_valid(${table.valueJson})`),
  ],
)

export const creationReviewFindings = sqliteTable(
  'creation_review_findings',
  {
    id: text('id').primaryKey().notNull(),
    workId: text('work_id').notNull().references(() => works.id, { onDelete: 'cascade' }),
    chapterId: text('chapter_id').notNull().references(() => chapters.id, { onDelete: 'cascade' }),
    candidateId: text('candidate_id').notNull().references(() => creationCandidates.id, { onDelete: 'cascade' }),
    runId: text('run_id').notNull().references(() => creationRuns.id, { onDelete: 'cascade' }),
    skill: text('skill').notNull(),
    category: text('category').notNull(),
    title: text('title').notNull(),
    explanation: text('explanation').notNull(),
    suggestion: text('suggestion').notNull().default(''),
    quoteText: text('quote_text').notNull(),
    quoteStart: integer('quote_start'),
    quoteEnd: integer('quote_end'),
    status: text('status').notNull().default('open'),
    note: text('note').notNull().default(''),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [
    index('idx_creation_review_findings_candidate_status').on(table.candidateId, table.status),
    check('creation_review_findings_skill', sql`${table.skill} IN ('voice-guardian','de-ai-prose-editor')`),
    check('creation_review_findings_status', sql`${table.status} IN ('open','handled','ignored','false_positive')`),
    check('creation_review_findings_quote', sql`length(trim(${table.quoteText})) BETWEEN 1 AND 5000`),
  ],
)

export const creationMemoryProposals = sqliteTable(
  'creation_memory_proposals',
  {
    id: text('id').primaryKey().notNull(),
    workId: text('work_id').notNull().references(() => works.id, { onDelete: 'cascade' }),
    chapterId: text('chapter_id').notNull().references(() => chapters.id, { onDelete: 'cascade' }),
    runId: text('run_id').notNull().references(() => creationRuns.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    operation: text('operation').notNull(),
    targetId: text('target_id'),
    payloadJson: text('payload_json').notNull(),
    baseSnapshotJson: text('base_snapshot_json'),
    evidenceJson: text('evidence_json').notNull(),
    rationale: text('rationale').notNull().default(''),
    sourceChapterUpdatedAt: integer('source_chapter_updated_at').notNull(),
    status: text('status').notNull().default('pending'),
    acceptedTargetId: text('accepted_target_id'),
    conflictCode: text('conflict_code'),
    decidedAt: integer('decided_at'),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [
    index('idx_creation_memory_proposals_chapter_status').on(table.chapterId, table.status),
    check('creation_memory_proposals_kind', sql`${table.kind} IN ('summary','entry','timeline','commitment')`),
    check('creation_memory_proposals_operation', sql`${table.operation} IN ('create','update')`),
    check('creation_memory_proposals_status', sql`${table.status} IN ('pending','accepted','rejected')`),
    check('creation_memory_proposals_json', sql`json_valid(${table.payloadJson}) AND json_valid(${table.evidenceJson}) AND (${table.baseSnapshotJson} IS NULL OR json_valid(${table.baseSnapshotJson}))`),
  ],
)

export const creationCarryPacks = sqliteTable(
  'creation_carry_packs',
  {
    id: text('id').primaryKey().notNull(),
    workId: text('work_id').notNull().references(() => works.id, { onDelete: 'cascade' }),
    sourceChapterId: text('source_chapter_id').notNull().references(() => chapters.id, { onDelete: 'cascade' }),
    runId: text('run_id').references(() => creationRuns.id, { onDelete: 'set null' }),
    itemsJson: text('items_json').notNull(),
    version: integer('version').notNull().default(1),
    sourceChapterUpdatedAt: integer('source_chapter_updated_at').notNull(),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [
    uniqueIndex('idx_creation_carry_packs_source').on(table.sourceChapterId),
    check('creation_carry_packs_version', sql`${table.version} >= 1`),
    check('creation_carry_packs_json', sql`json_valid(${table.itemsJson})`),
  ],
)

export const agentSessions = sqliteTable(
  'agent_sessions',
  {
    id: text('id').primaryKey().notNull(),
    workId: text('work_id').references(() => works.id, { onDelete: 'cascade' }),
    title: text('title').notNull().default(''),
    status: text('status').notNull().default('active'),
    messageCount: integer('message_count').notNull().default(0),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
    lastMessageAt: integer('last_message_at').notNull(),
  },
  (table) => [
    index('idx_agent_sessions_work').on(table.workId, table.updatedAt),
    index('idx_agent_sessions_updated').on(table.updatedAt),
    check('agent_sessions_status', sql`${table.status} IN ('active','archived')`),
    check('agent_sessions_message_count', sql`${table.messageCount} >= 0`),
    check('agent_sessions_title_length', sql`length(${table.title}) <= 60`),
  ],
)

export const agentMessages = sqliteTable(
  'agent_messages',
  {
    id: text('id').primaryKey().notNull(),
    sessionId: text('session_id')
      .notNull()
      .references(() => agentSessions.id, { onDelete: 'cascade' }),
    seq: integer('seq').notNull(),
    role: text('role').notNull(),
    content: text('content').notNull(),
    runId: text('run_id'),
    degraded: integer('degraded').notNull().default(0),
    createdAt: integer('created_at').notNull(),
  },
  (table) => [
    uniqueIndex('idx_agent_messages_session_seq').on(table.sessionId, table.seq),
    check('agent_messages_role', sql`${table.role} IN ('user','assistant')`),
    check('agent_messages_content_length', sql`length(${table.content}) BETWEEN 1 AND 20000`),
    check('agent_messages_degraded', sql`${table.degraded} IN (0,1)`),
    check('agent_messages_seq', sql`${table.seq} >= 0`),
  ],
)

export const agentRuns = sqliteTable(
  'agent_runs',
  {
    id: text('id').primaryKey().notNull(),
    sessionId: text('session_id')
      .notNull()
      .references(() => agentSessions.id, { onDelete: 'cascade' }),
    workId: text('work_id').references(() => works.id, { onDelete: 'cascade' }),
    intent: text('intent').notNull(),
    planJson: text('plan_json').notNull(),
    status: text('status').notNull(),
    risk: text('risk').notNull(),
    totalSteps: integer('total_steps').notNull().default(0),
    doneSteps: integer('done_steps').notNull().default(0),
    tokensIn: integer('tokens_in').notNull().default(0),
    tokensOut: integer('tokens_out').notNull().default(0),
    tokensEstimated: integer('tokens_estimated').notNull().default(0),
    errorCode: text('error_code'),
    createdAt: integer('created_at').notNull(),
    startedAt: integer('started_at'),
    endedAt: integer('ended_at'),
  },
  (table) => [
    index('idx_agent_runs_session').on(table.sessionId, table.createdAt),
    index('idx_agent_runs_work_status').on(table.workId, table.status),
    check(
      'agent_runs_status',
      sql`${table.status} IN ('pending','running','paused','completed','failed','cancelled','interrupted','rolled_back')`,
    ),
    check('agent_runs_risk', sql`${table.risk} IN ('low','mid','high')`),
    check(
      'agent_runs_intent',
      sql`${table.intent} IN ('build_work','write_chapters','rewrite_chapter','diagnose','chat')`,
    ),
    check('agent_runs_steps', sql`${table.totalSteps} >= 0 AND ${table.doneSteps} >= 0 AND ${table.doneSteps} <= ${table.totalSteps}`),
    check('agent_runs_tokens', sql`${table.tokensIn} >= 0 AND ${table.tokensOut} >= 0`),
    check('agent_runs_tokens_estimated', sql`${table.tokensEstimated} IN (0,1)`),
    check('agent_runs_plan_json', sql`json_valid(${table.planJson})`),
  ],
)

export const agentSteps = sqliteTable(
  'agent_steps',
  {
    id: text('id').primaryKey().notNull(),
    runId: text('run_id')
      .notNull()
      .references(() => agentRuns.id, { onDelete: 'cascade' }),
    seq: integer('seq').notNull(),
    tool: text('tool').notNull(),
    argsJson: text('args_json').notNull(),
    level: text('level').notNull(),
    status: text('status').notNull().default('pending'),
    impactJson: text('impact_json'),
    beforeJson: text('before_json'),
    resultJson: text('result_json'),
    errorCode: text('error_code'),
    errorMessage: text('error_message'),
    tokens: integer('tokens').notNull().default(0),
    attempt: integer('attempt').notNull().default(1),
    startedAt: integer('started_at'),
    endedAt: integer('ended_at'),
  },
  (table) => [
    uniqueIndex('idx_agent_steps_run_seq').on(table.runId, table.seq),
    check('agent_steps_level', sql`${table.level} IN ('read','write','destructive')`),
    check(
      'agent_steps_status',
      sql`${table.status} IN ('pending','running','succeeded','failed','skipped','cancelled')`,
    ),
    check('agent_steps_seq', sql`${table.seq} >= 0`),
    check('agent_steps_attempt', sql`${table.attempt} >= 1`),
    check('agent_steps_tokens', sql`${table.tokens} >= 0`),
    check('agent_steps_args_json', sql`json_valid(${table.argsJson})`),
    check(
      'agent_steps_optional_json',
      sql`(${table.impactJson} IS NULL OR json_valid(${table.impactJson})) AND (${table.beforeJson} IS NULL OR json_valid(${table.beforeJson})) AND (${table.resultJson} IS NULL OR json_valid(${table.resultJson}))`,
    ),
  ],
)

export type WorkRow = typeof works.$inferSelect
export type VolumeRow = typeof volumes.$inferSelect
export type ChapterRow = typeof chapters.$inferSelect
export type WorkStateRow = typeof workState.$inferSelect
export type DailyStatsRow = typeof dailyStats.$inferSelect
export type WritingSessionRow = typeof writingSessions.$inferSelect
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
export type StoryEntryRow = typeof storyEntries.$inferSelect
export type StoryEvidenceRow = typeof storyEntryEvidence.$inferSelect
export type StoryProposalRow = typeof storyProposals.$inferSelect
export type StoryRunRow = typeof storyRuns.$inferSelect
export type StoryReportRow = typeof storyReports.$inferSelect
export type StoryFindingRow = typeof storyFindings.$inferSelect
export type StorySummaryRow = typeof storySummaries.$inferSelect
export type StoryVoiceProfileRow = typeof storyVoiceProfiles.$inferSelect
export type StoryVoiceSampleRow = typeof storyVoiceSamples.$inferSelect
export type StoryEntryRevisionRow = typeof storyEntryRevisions.$inferSelect
export type StoryCommitmentRow = typeof storyCommitments.$inferSelect
export type StoryCommitmentEvidenceRow = typeof storyCommitmentEvidence.$inferSelect
export type CreationArcPlanRow = typeof creationArcPlans.$inferSelect
export type CreationChapterPlanRow = typeof creationChapterPlans.$inferSelect
export type CreationSceneRow = typeof creationScenes.$inferSelect
export type CreationRunRow = typeof creationRuns.$inferSelect
export type CreationCandidateRow = typeof creationCandidates.$inferSelect
export type CreationCandidateSceneRow = typeof creationCandidateScenes.$inferSelect
export type CreationPlanProposalRow = typeof creationPlanProposals.$inferSelect
export type CreationReviewFindingRow = typeof creationReviewFindings.$inferSelect
export type CreationMemoryProposalRow = typeof creationMemoryProposals.$inferSelect
export type CreationCarryPackRow = typeof creationCarryPacks.$inferSelect
export type AgentSessionRow = typeof agentSessions.$inferSelect
export type AgentMessageRow = typeof agentMessages.$inferSelect
export type AgentRunRow = typeof agentRuns.$inferSelect
export type AgentStepRow = typeof agentSteps.$inferSelect
