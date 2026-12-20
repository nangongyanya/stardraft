CREATE TABLE `story_commitment_evidence` (
	`id` text PRIMARY KEY NOT NULL,
	`thread_id` text NOT NULL,
	`chapter_id` text,
	`chapter_title_snapshot` text DEFAULT '' NOT NULL,
	`quote_text` text NOT NULL,
	`quote_digest` text NOT NULL,
	`quote_start` integer,
	`quote_end` integer,
	`kind` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`thread_id`) REFERENCES `plot_threads`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`chapter_id`) REFERENCES `chapters`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "story_commitment_evidence_kind" CHECK("story_commitment_evidence"."kind" IN ('progress','resolved')),
	CONSTRAINT "story_commitment_evidence_quote_length" CHECK(length(trim("story_commitment_evidence"."quote_text")) BETWEEN 1 AND 2000)
);
--> statement-breakpoint
CREATE INDEX `idx_story_commitment_evidence_thread` ON `story_commitment_evidence` (`thread_id`);--> statement-breakpoint
CREATE TABLE `story_commitments` (
	`thread_id` text PRIMARY KEY NOT NULL,
	`work_id` text NOT NULL,
	`expected_from_chapter_id` text,
	`expected_to_chapter_id` text,
	`tracking_state` text DEFAULT 'tracking' NOT NULL,
	`last_progress_chapter_id` text,
	`resolved_chapter_id` text,
	`reason` text DEFAULT '' NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`thread_id`) REFERENCES `plot_threads`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`work_id`) REFERENCES `works`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`expected_from_chapter_id`) REFERENCES `chapters`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`expected_to_chapter_id`) REFERENCES `chapters`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`last_progress_chapter_id`) REFERENCES `chapters`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`resolved_chapter_id`) REFERENCES `chapters`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "story_commitments_tracking_state" CHECK("story_commitments"."tracking_state" IN ('tracking','resolved','abandoned'))
);
--> statement-breakpoint
CREATE INDEX `idx_story_commitments_work` ON `story_commitments` (`work_id`);--> statement-breakpoint
CREATE TABLE `story_entries` (
	`id` text PRIMARY KEY NOT NULL,
	`work_id` text NOT NULL,
	`kind` text NOT NULL,
	`subject_entity_id` text,
	`predicate_key` text NOT NULL,
	`value_text` text DEFAULT '' NOT NULL,
	`payload_json` text NOT NULL,
	`statement` text NOT NULL,
	`scope_from_chapter_id` text,
	`scope_to_chapter_id` text,
	`story_time_text` text DEFAULT '' NOT NULL,
	`status` text DEFAULT 'confirmed' NOT NULL,
	`origin` text DEFAULT 'manual' NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`confirmed_at` integer,
	`locked_at` integer,
	`voided_at` integer,
	FOREIGN KEY (`work_id`) REFERENCES `works`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`subject_entity_id`) REFERENCES `setting_entities`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`scope_from_chapter_id`) REFERENCES `chapters`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`scope_to_chapter_id`) REFERENCES `chapters`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "story_entries_kind" CHECK("story_entries"."kind" IN ('fact','state','rule','knowledge','observation')),
	CONSTRAINT "story_entries_status" CHECK("story_entries"."status" IN ('confirmed','locked','void')),
	CONSTRAINT "story_entries_origin" CHECK("story_entries"."origin" IN ('manual','ai_confirmed')),
	CONSTRAINT "story_entries_statement_length" CHECK(length(trim("story_entries"."statement")) BETWEEN 1 AND 2000),
	CONSTRAINT "story_entries_json" CHECK(json_valid("story_entries"."payload_json")),
	CONSTRAINT "story_entries_version_positive" CHECK("story_entries"."version" >= 1)
);
--> statement-breakpoint
CREATE INDEX `idx_story_entries_work_status_kind` ON `story_entries` (`work_id`,`status`,`kind`);--> statement-breakpoint
CREATE INDEX `idx_story_entries_work_subject` ON `story_entries` (`work_id`,`subject_entity_id`);--> statement-breakpoint
CREATE INDEX `idx_story_entries_work_predicate` ON `story_entries` (`work_id`,`predicate_key`);--> statement-breakpoint
CREATE TABLE `story_entry_evidence` (
	`id` text PRIMARY KEY NOT NULL,
	`entry_id` text NOT NULL,
	`chapter_id` text,
	`chapter_title_snapshot` text DEFAULT '' NOT NULL,
	`quote_text` text NOT NULL,
	`quote_start` integer,
	`quote_end` integer,
	`quote_digest` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`entry_id`) REFERENCES `story_entries`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`chapter_id`) REFERENCES `chapters`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "story_entry_evidence_quote_length" CHECK(length(trim("story_entry_evidence"."quote_text")) BETWEEN 1 AND 2000)
);
--> statement-breakpoint
CREATE INDEX `idx_story_entry_evidence_entry` ON `story_entry_evidence` (`entry_id`);--> statement-breakpoint
CREATE TABLE `story_entry_revisions` (
	`id` text PRIMARY KEY NOT NULL,
	`entry_id` text NOT NULL,
	`version` integer NOT NULL,
	`changed_at` integer NOT NULL,
	`changed_fields_json` text NOT NULL,
	`actor_kind` text NOT NULL,
	`proposal_id` text,
	FOREIGN KEY (`entry_id`) REFERENCES `story_entries`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "story_entry_revisions_version_positive" CHECK("story_entry_revisions"."version" >= 1),
	CONSTRAINT "story_entry_revisions_actor" CHECK("story_entry_revisions"."actor_kind" IN ('author_manual','author_proposal_accept','author_conflict_resolve')),
	CONSTRAINT "story_entry_revisions_json" CHECK(json_valid("story_entry_revisions"."changed_fields_json"))
);
--> statement-breakpoint
CREATE INDEX `idx_story_entry_revisions_entry_version` ON `story_entry_revisions` (`entry_id`,`version`);--> statement-breakpoint
CREATE TABLE `story_findings` (
	`id` text PRIMARY KEY NOT NULL,
	`report_id` text NOT NULL,
	`work_id` text NOT NULL,
	`kind` text NOT NULL,
	`severity` text NOT NULL,
	`rule_id` text,
	`category` text NOT NULL,
	`title` text NOT NULL,
	`explanation` text NOT NULL,
	`suggestion` text NOT NULL,
	`status` text DEFAULT 'open' NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`evidence_json` text NOT NULL,
	`basis_json` text NOT NULL,
	`dedupe_key` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`report_id`) REFERENCES `story_reports`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`work_id`) REFERENCES `works`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "story_findings_kind" CHECK("story_findings"."kind" IN ('deterministic','ai_tip')),
	CONSTRAINT "story_findings_severity" CHECK("story_findings"."severity" IN ('hard','risk','suggestion','unverified')),
	CONSTRAINT "story_findings_status" CHECK("story_findings"."status" IN ('open','handled','ignored','false_positive')),
	CONSTRAINT "story_findings_authority" CHECK(("story_findings"."kind" = 'deterministic' AND "story_findings"."severity" IN ('hard','risk','suggestion') AND "story_findings"."rule_id" IS NOT NULL) OR ("story_findings"."kind" = 'ai_tip' AND "story_findings"."severity" = 'unverified')),
	CONSTRAINT "story_findings_json" CHECK(json_valid("story_findings"."evidence_json") AND json_valid("story_findings"."basis_json"))
);
--> statement-breakpoint
CREATE INDEX `idx_story_findings_report` ON `story_findings` (`report_id`);--> statement-breakpoint
CREATE TABLE `story_proposals` (
	`id` text PRIMARY KEY NOT NULL,
	`work_id` text NOT NULL,
	`run_id` text,
	`kind` text NOT NULL,
	`operation` text NOT NULL,
	`target_id` text,
	`target_version` integer,
	`payload_json` text NOT NULL,
	`evidence_json` text NOT NULL,
	`rationale` text DEFAULT '' NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`conflict_json` text,
	`created_at` integer NOT NULL,
	`decided_at` integer,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`work_id`) REFERENCES `works`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`run_id`) REFERENCES `story_runs`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "story_proposals_kind" CHECK("story_proposals"."kind" IN ('entity','fact','state','rule','knowledge','observation','timeline','commitment','voice')),
	CONSTRAINT "story_proposals_operation" CHECK("story_proposals"."operation" IN ('create','update')),
	CONSTRAINT "story_proposals_status" CHECK("story_proposals"."status" IN ('pending','accepted','rejected','stale')),
	CONSTRAINT "story_proposals_json" CHECK(json_valid("story_proposals"."payload_json") AND json_valid("story_proposals"."evidence_json"))
);
--> statement-breakpoint
CREATE INDEX `idx_story_proposals_work_status` ON `story_proposals` (`work_id`,`status`);--> statement-breakpoint
CREATE TABLE `story_reports` (
	`id` text PRIMARY KEY NOT NULL,
	`work_id` text NOT NULL,
	`run_id` text NOT NULL,
	`parent_report_id` text,
	`skill` text NOT NULL,
	`mode` text NOT NULL,
	`scope_json` text NOT NULL,
	`rule_set_version` text NOT NULL,
	`story_revision` integer NOT NULL,
	`scope_snapshot_json` text NOT NULL,
	`provider_name` text,
	`model` text,
	`created_at` integer NOT NULL,
	`completed_at` integer NOT NULL,
	FOREIGN KEY (`work_id`) REFERENCES `works`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`parent_report_id`) REFERENCES `story_reports`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "story_reports_mode" CHECK("story_reports"."mode" IN ('local','ai_tips')),
	CONSTRAINT "story_reports_skill" CHECK("story_reports"."skill" IN ('continuity-auditor','thread-auditor')),
	CONSTRAINT "story_reports_json" CHECK(json_valid("story_reports"."scope_json") AND json_valid("story_reports"."scope_snapshot_json"))
);
--> statement-breakpoint
CREATE INDEX `idx_story_reports_work_created` ON `story_reports` (`work_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `story_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`work_id` text NOT NULL,
	`skill` text NOT NULL,
	`mode` text NOT NULL,
	`scope_json` text NOT NULL,
	`status` text NOT NULL,
	`stage` text DEFAULT '' NOT NULL,
	`processed` integer DEFAULT 0 NOT NULL,
	`total` integer DEFAULT 0 NOT NULL,
	`provider_name` text,
	`model` text,
	`error_code` text,
	`error_message` text,
	`usage_total_tokens` integer,
	`interrupted` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`finished_at` integer,
	FOREIGN KEY (`work_id`) REFERENCES `works`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "story_runs_skill" CHECK("story_runs"."skill" IN ('canon-extractor','continuity-auditor','thread-auditor','memory-steward')),
	CONSTRAINT "story_runs_mode" CHECK("story_runs"."mode" IN ('local','ai')),
	CONSTRAINT "story_runs_status" CHECK("story_runs"."status" IN ('running','completed','cancelled','failed')),
	CONSTRAINT "story_runs_progress" CHECK("story_runs"."processed" >= 0 AND "story_runs"."total" >= 0),
	CONSTRAINT "story_runs_scope_json" CHECK(json_valid("story_runs"."scope_json"))
);
--> statement-breakpoint
CREATE INDEX `idx_story_runs_work_created` ON `story_runs` (`work_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `story_summaries` (
	`id` text PRIMARY KEY NOT NULL,
	`work_id` text NOT NULL,
	`target_kind` text NOT NULL,
	`target_id` text NOT NULL,
	`target_title_snapshot` text DEFAULT '' NOT NULL,
	`range_from_chapter_id` text,
	`range_to_chapter_id` text,
	`content` text NOT NULL,
	`status` text DEFAULT 'confirmed' NOT NULL,
	`origin` text DEFAULT 'manual' NOT NULL,
	`provider_name` text,
	`model` text,
	`source_hash` text NOT NULL,
	`generated_at` integer,
	`confirmed_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`work_id`) REFERENCES `works`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`range_from_chapter_id`) REFERENCES `chapters`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`range_to_chapter_id`) REFERENCES `chapters`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "story_summaries_kind" CHECK("story_summaries"."target_kind" IN ('chapter','volume')),
	CONSTRAINT "story_summaries_status" CHECK("story_summaries"."status" IN ('draft','confirmed','superseded')),
	CONSTRAINT "story_summaries_origin" CHECK("story_summaries"."origin" IN ('manual','ai')),
	CONSTRAINT "story_summaries_content_length" CHECK(length(trim("story_summaries"."content")) BETWEEN 1 AND 4000)
);
--> statement-breakpoint
CREATE INDEX `idx_story_summaries_work_target` ON `story_summaries` (`work_id`,`target_kind`,`target_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `uq_story_summaries_confirmed_target` ON `story_summaries` (`work_id`,`target_kind`,`target_id`) WHERE "story_summaries"."status" = 'confirmed';--> statement-breakpoint
CREATE UNIQUE INDEX `uq_story_summaries_draft_target` ON `story_summaries` (`work_id`,`target_kind`,`target_id`) WHERE "story_summaries"."status" = 'draft';--> statement-breakpoint
CREATE TABLE `story_voice_profiles` (
	`id` text PRIMARY KEY NOT NULL,
	`work_id` text NOT NULL,
	`scope` text NOT NULL,
	`entity_id` text,
	`name` text NOT NULL,
	`pov` text DEFAULT '' NOT NULL,
	`tense` text DEFAULT '' NOT NULL,
	`style_notes` text DEFAULT '' NOT NULL,
	`forbidden_phrases_json` text DEFAULT '[]' NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`work_id`) REFERENCES `works`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`entity_id`) REFERENCES `setting_entities`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "story_voice_profiles_scope" CHECK("story_voice_profiles"."scope" IN ('narrative','character')),
	CONSTRAINT "story_voice_profiles_forbidden_json" CHECK(json_valid("story_voice_profiles"."forbidden_phrases_json"))
);
--> statement-breakpoint
CREATE INDEX `idx_story_voice_profiles_work` ON `story_voice_profiles` (`work_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `uq_story_voice_profiles_narrative` ON `story_voice_profiles` (`work_id`) WHERE "story_voice_profiles"."scope" = 'narrative';--> statement-breakpoint
CREATE UNIQUE INDEX `uq_story_voice_profiles_character` ON `story_voice_profiles` (`work_id`,`entity_id`) WHERE "story_voice_profiles"."scope" = 'character' AND "story_voice_profiles"."entity_id" IS NOT NULL;--> statement-breakpoint
CREATE TABLE `story_voice_samples` (
	`id` text PRIMARY KEY NOT NULL,
	`profile_id` text NOT NULL,
	`chapter_id` text,
	`chapter_title_snapshot` text DEFAULT '' NOT NULL,
	`quote_text` text NOT NULL,
	`quote_start` integer,
	`quote_end` integer,
	`quote_digest` text NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`profile_id`) REFERENCES `story_voice_profiles`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`chapter_id`) REFERENCES `chapters`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "story_voice_samples_quote_length" CHECK(length(trim("story_voice_samples"."quote_text")) BETWEEN 1 AND 2000)
);
--> statement-breakpoint
CREATE INDEX `idx_story_voice_samples_profile` ON `story_voice_samples` (`profile_id`);--> statement-breakpoint
CREATE TABLE `story_work_revisions` (
	`work_id` text PRIMARY KEY NOT NULL,
	`revision` integer DEFAULT 0 NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`work_id`) REFERENCES `works`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `timeline_events` ADD COLUMN `time_kind` text DEFAULT 'unknown' NOT NULL CHECK(`time_kind` IN ('ordered','relative','unknown'));
--> statement-breakpoint
ALTER TABLE `timeline_event_chapters` ADD COLUMN `narrative_role` text DEFAULT 'present' NOT NULL CHECK(`narrative_role` IN ('present','flashback','mentioned'));
