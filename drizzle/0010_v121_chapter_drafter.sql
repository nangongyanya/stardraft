-- v1.2.1: allow the new `chapter-drafter` run skill and candidate origin.
-- SQLite cannot alter a CHECK constraint, so the two parent tables are rebuilt in place.
-- Child tables carry ON DELETE CASCADE foreign keys, therefore their rows are parked in
-- `hold_*` copies first and restored after both parents are recreated. No table is renamed,
-- so child foreign keys keep pointing at the same table names.
PRAGMA defer_foreign_keys = ON;--> statement-breakpoint
CREATE TABLE `hold_candidate_scenes` AS SELECT * FROM `creation_candidate_scenes`;--> statement-breakpoint
CREATE TABLE `hold_review_findings` AS SELECT * FROM `creation_review_findings`;--> statement-breakpoint
CREATE TABLE `hold_memory_proposals` AS SELECT * FROM `creation_memory_proposals`;--> statement-breakpoint
CREATE TABLE `hold_plan_proposals` AS SELECT * FROM `creation_plan_proposals`;--> statement-breakpoint
CREATE TABLE `hold_carry_packs` AS SELECT * FROM `creation_carry_packs`;--> statement-breakpoint
DELETE FROM `creation_candidate_scenes`;--> statement-breakpoint
DELETE FROM `creation_review_findings`;--> statement-breakpoint
DELETE FROM `creation_memory_proposals`;--> statement-breakpoint
DELETE FROM `creation_plan_proposals`;--> statement-breakpoint
DELETE FROM `creation_carry_packs`;--> statement-breakpoint
CREATE TABLE `hold_candidates` AS SELECT * FROM `creation_candidates`;--> statement-breakpoint
DROP TABLE `creation_candidates`;--> statement-breakpoint
CREATE TABLE `creation_candidates` (
	`id` text PRIMARY KEY NOT NULL,
	`work_id` text NOT NULL,
	`chapter_id` text NOT NULL,
	`kind` text NOT NULL,
	`scene_id` text,
	`scene_title_snapshot` text DEFAULT '' NOT NULL,
	`version` integer NOT NULL,
	`content_text` text NOT NULL,
	`origin_skill` text NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`run_id` text,
	`parent_candidate_id` text,
	`plan_version` integer,
	`context_fingerprint` text,
	`provider_name` text,
	`model` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`applied_at` integer,
	FOREIGN KEY (`work_id`) REFERENCES `works`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`chapter_id`) REFERENCES `chapters`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`run_id`) REFERENCES `creation_runs`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "creation_candidates_kind" CHECK("kind" IN ('scene','chapter')),
	CONSTRAINT "creation_candidates_origin" CHECK("origin_skill" IN ('scene-drafter','chapter-drafter','targeted-reviser','manual','assemble')),
	CONSTRAINT "creation_candidates_status" CHECK("status" IN ('active','applied','deleted')),
	CONSTRAINT "creation_candidates_version" CHECK("version" >= 1),
	CONSTRAINT "creation_candidates_length" CHECK(length("content_text") BETWEEN 1 AND 200000)
);
--> statement-breakpoint
INSERT INTO `creation_candidates` (
	`id`, `work_id`, `chapter_id`, `kind`, `scene_id`, `scene_title_snapshot`, `version`, `content_text`, `origin_skill`, `status`,
	`run_id`, `parent_candidate_id`, `plan_version`, `context_fingerprint`, `provider_name`, `model`, `created_at`, `updated_at`, `applied_at`
) SELECT
	`id`, `work_id`, `chapter_id`, `kind`, `scene_id`, `scene_title_snapshot`, `version`, `content_text`, `origin_skill`, `status`,
	`run_id`, `parent_candidate_id`, `plan_version`, `context_fingerprint`, `provider_name`, `model`, `created_at`, `updated_at`, `applied_at`
FROM `hold_candidates`;
--> statement-breakpoint
DROP TABLE `hold_candidates`;--> statement-breakpoint
CREATE INDEX `idx_creation_candidates_chapter_status` ON `creation_candidates` (`chapter_id`,`kind`,`status`);--> statement-breakpoint
CREATE INDEX `idx_creation_candidates_scene` ON `creation_candidates` (`scene_id`);--> statement-breakpoint
CREATE TABLE `hold_runs` AS SELECT * FROM `creation_runs`;--> statement-breakpoint
DROP TABLE `creation_runs`;--> statement-breakpoint
CREATE TABLE `creation_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`work_id` text NOT NULL,
	`skill` text NOT NULL,
	`status` text DEFAULT 'running' NOT NULL,
	`stage` text DEFAULT '' NOT NULL,
	`processed` integer DEFAULT 0 NOT NULL,
	`total` integer DEFAULT 0 NOT NULL,
	`scope_json` text NOT NULL,
	`plan_version` integer,
	`story_revision` integer,
	`context_fingerprint` text,
	`context_manifest_json` text,
	`context_chars` integer,
	`budget_chars` integer,
	`provider_name` text,
	`model` text,
	`estimated_requests` integer,
	`usage_prompt_tokens` integer,
	`usage_completion_tokens` integer,
	`usage_total_tokens` integer,
	`error_code` text,
	`error_message` text,
	`interrupted` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`finished_at` integer,
	FOREIGN KEY (`work_id`) REFERENCES `works`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "creation_runs_skill" CHECK("skill" IN ('arc-planner','chapter-planner','chapter-drafter','scene-drafter','review','targeted-reviser','memory-steward')),
	CONSTRAINT "creation_runs_status" CHECK("status" IN ('running','completed','cancelled','failed')),
	CONSTRAINT "creation_runs_json" CHECK(json_valid("scope_json") AND ("context_manifest_json" IS NULL OR json_valid("context_manifest_json"))),
	CONSTRAINT "creation_runs_counts" CHECK("processed" >= 0 AND "total" >= 0 AND ("estimated_requests" IS NULL OR "estimated_requests" >= 0))
);
--> statement-breakpoint
INSERT INTO `creation_runs` (
	`id`, `work_id`, `skill`, `status`, `stage`, `processed`, `total`, `scope_json`, `plan_version`, `story_revision`,
	`context_fingerprint`, `context_manifest_json`, `context_chars`, `budget_chars`, `provider_name`, `model`, `estimated_requests`,
	`usage_prompt_tokens`, `usage_completion_tokens`, `usage_total_tokens`, `error_code`, `error_message`, `interrupted`,
	`created_at`, `updated_at`, `finished_at`
) SELECT
	`id`, `work_id`, `skill`, `status`, `stage`, `processed`, `total`, `scope_json`, `plan_version`, `story_revision`,
	`context_fingerprint`, `context_manifest_json`, `context_chars`, `budget_chars`, `provider_name`, `model`, `estimated_requests`,
	`usage_prompt_tokens`, `usage_completion_tokens`, `usage_total_tokens`, `error_code`, `error_message`, `interrupted`,
	`created_at`, `updated_at`, `finished_at`
FROM `hold_runs`;
--> statement-breakpoint
DROP TABLE `hold_runs`;--> statement-breakpoint
CREATE INDEX `idx_creation_runs_work_status` ON `creation_runs` (`work_id`,`status`);--> statement-breakpoint
INSERT INTO `creation_candidate_scenes` SELECT * FROM `hold_candidate_scenes`;--> statement-breakpoint
INSERT INTO `creation_review_findings` SELECT * FROM `hold_review_findings`;--> statement-breakpoint
INSERT INTO `creation_memory_proposals` SELECT * FROM `hold_memory_proposals`;--> statement-breakpoint
INSERT INTO `creation_plan_proposals` SELECT * FROM `hold_plan_proposals`;--> statement-breakpoint
INSERT INTO `creation_carry_packs` SELECT * FROM `hold_carry_packs`;--> statement-breakpoint
DROP TABLE `hold_candidate_scenes`;--> statement-breakpoint
DROP TABLE `hold_review_findings`;--> statement-breakpoint
DROP TABLE `hold_memory_proposals`;--> statement-breakpoint
DROP TABLE `hold_plan_proposals`;--> statement-breakpoint
DROP TABLE `hold_carry_packs`;
