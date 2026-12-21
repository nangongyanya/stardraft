CREATE TABLE `creation_arc_plans` (
	`id` text PRIMARY KEY NOT NULL,
	`work_id` text NOT NULL,
	`volume_id` text NOT NULL,
	`goal` text DEFAULT '' NOT NULL,
	`conflict` text DEFAULT '' NOT NULL,
	`turns_json` text DEFAULT '[]' NOT NULL,
	`threads_json` text DEFAULT '[]' NOT NULL,
	`taboos_json` text DEFAULT '[]' NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`locked_at` integer,
	FOREIGN KEY (`work_id`) REFERENCES `works`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`volume_id`) REFERENCES `volumes`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "creation_arc_plans_status" CHECK("creation_arc_plans"."status" IN ('draft','locked')),
	CONSTRAINT "creation_arc_plans_version" CHECK("creation_arc_plans"."version" >= 1),
	CONSTRAINT "creation_arc_plans_json" CHECK(json_valid("creation_arc_plans"."turns_json") AND json_valid("creation_arc_plans"."threads_json") AND json_valid("creation_arc_plans"."taboos_json"))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_creation_arc_plans_volume` ON `creation_arc_plans` (`volume_id`);--> statement-breakpoint
CREATE INDEX `idx_creation_arc_plans_work` ON `creation_arc_plans` (`work_id`);--> statement-breakpoint
CREATE TABLE `creation_candidate_scenes` (
	`chapter_candidate_id` text NOT NULL,
	`scene_id` text NOT NULL,
	`scene_candidate_id` text NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`scene_title_snapshot` text DEFAULT '' NOT NULL,
	PRIMARY KEY(`chapter_candidate_id`, `scene_id`),
	FOREIGN KEY (`chapter_candidate_id`) REFERENCES `creation_candidates`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`scene_candidate_id`) REFERENCES `creation_candidates`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "creation_candidate_scenes_order" CHECK("creation_candidate_scenes"."sort_order" >= 0)
);
--> statement-breakpoint
CREATE INDEX `idx_creation_candidate_scenes_source` ON `creation_candidate_scenes` (`scene_candidate_id`);--> statement-breakpoint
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
	CONSTRAINT "creation_candidates_kind" CHECK("creation_candidates"."kind" IN ('scene','chapter')),
	CONSTRAINT "creation_candidates_origin" CHECK("creation_candidates"."origin_skill" IN ('scene-drafter','targeted-reviser','manual','assemble')),
	CONSTRAINT "creation_candidates_status" CHECK("creation_candidates"."status" IN ('active','applied','deleted')),
	CONSTRAINT "creation_candidates_version" CHECK("creation_candidates"."version" >= 1),
	CONSTRAINT "creation_candidates_length" CHECK(length("creation_candidates"."content_text") BETWEEN 1 AND 200000)
);
--> statement-breakpoint
CREATE INDEX `idx_creation_candidates_chapter_status` ON `creation_candidates` (`chapter_id`,`kind`,`status`);--> statement-breakpoint
CREATE INDEX `idx_creation_candidates_scene` ON `creation_candidates` (`scene_id`);--> statement-breakpoint
CREATE TABLE `creation_carry_packs` (
	`id` text PRIMARY KEY NOT NULL,
	`work_id` text NOT NULL,
	`source_chapter_id` text NOT NULL,
	`run_id` text,
	`items_json` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`source_chapter_updated_at` integer NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`work_id`) REFERENCES `works`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`source_chapter_id`) REFERENCES `chapters`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`run_id`) REFERENCES `creation_runs`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "creation_carry_packs_version" CHECK("creation_carry_packs"."version" >= 1),
	CONSTRAINT "creation_carry_packs_json" CHECK(json_valid("creation_carry_packs"."items_json"))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_creation_carry_packs_source` ON `creation_carry_packs` (`source_chapter_id`);--> statement-breakpoint
CREATE TABLE `creation_chapter_plans` (
	`id` text PRIMARY KEY NOT NULL,
	`work_id` text NOT NULL,
	`chapter_id` text NOT NULL,
	`goal` text DEFAULT '' NOT NULL,
	`pov` text DEFAULT '' NOT NULL,
	`time_label` text DEFAULT '' NOT NULL,
	`place` text DEFAULT '' NOT NULL,
	`entry_state` text DEFAULT '' NOT NULL,
	`target_words` integer,
	`must_happen_json` text DEFAULT '[]' NOT NULL,
	`must_not_happen_json` text DEFAULT '[]' NOT NULL,
	`threads_json` text DEFAULT '[]' NOT NULL,
	`end_hook` text DEFAULT '' NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`locked_at` integer,
	FOREIGN KEY (`work_id`) REFERENCES `works`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`chapter_id`) REFERENCES `chapters`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "creation_chapter_plans_status" CHECK("creation_chapter_plans"."status" IN ('draft','locked')),
	CONSTRAINT "creation_chapter_plans_version" CHECK("creation_chapter_plans"."version" >= 1 AND ("creation_chapter_plans"."target_words" IS NULL OR "creation_chapter_plans"."target_words" >= 0)),
	CONSTRAINT "creation_chapter_plans_json" CHECK(json_valid("creation_chapter_plans"."must_happen_json") AND json_valid("creation_chapter_plans"."must_not_happen_json") AND json_valid("creation_chapter_plans"."threads_json"))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_creation_chapter_plans_chapter` ON `creation_chapter_plans` (`chapter_id`);--> statement-breakpoint
CREATE INDEX `idx_creation_chapter_plans_work` ON `creation_chapter_plans` (`work_id`);--> statement-breakpoint
CREATE TABLE `creation_memory_proposals` (
	`id` text PRIMARY KEY NOT NULL,
	`work_id` text NOT NULL,
	`chapter_id` text NOT NULL,
	`run_id` text NOT NULL,
	`kind` text NOT NULL,
	`operation` text NOT NULL,
	`target_id` text,
	`payload_json` text NOT NULL,
	`base_snapshot_json` text,
	`evidence_json` text NOT NULL,
	`rationale` text DEFAULT '' NOT NULL,
	`source_chapter_updated_at` integer NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`accepted_target_id` text,
	`conflict_code` text,
	`decided_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`work_id`) REFERENCES `works`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`chapter_id`) REFERENCES `chapters`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`run_id`) REFERENCES `creation_runs`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "creation_memory_proposals_kind" CHECK("creation_memory_proposals"."kind" IN ('summary','entry','timeline','commitment')),
	CONSTRAINT "creation_memory_proposals_operation" CHECK("creation_memory_proposals"."operation" IN ('create','update')),
	CONSTRAINT "creation_memory_proposals_status" CHECK("creation_memory_proposals"."status" IN ('pending','accepted','rejected')),
	CONSTRAINT "creation_memory_proposals_json" CHECK(json_valid("creation_memory_proposals"."payload_json") AND json_valid("creation_memory_proposals"."evidence_json") AND ("creation_memory_proposals"."base_snapshot_json" IS NULL OR json_valid("creation_memory_proposals"."base_snapshot_json")))
);
--> statement-breakpoint
CREATE INDEX `idx_creation_memory_proposals_chapter_status` ON `creation_memory_proposals` (`chapter_id`,`status`);--> statement-breakpoint
CREATE TABLE `creation_plan_proposals` (
	`id` text PRIMARY KEY NOT NULL,
	`work_id` text NOT NULL,
	`run_id` text NOT NULL,
	`target_kind` text NOT NULL,
	`target_id` text NOT NULL,
	`field` text NOT NULL,
	`value_json` text NOT NULL,
	`rationale` text DEFAULT '' NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`created_at` integer NOT NULL,
	`decided_at` integer,
	FOREIGN KEY (`work_id`) REFERENCES `works`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`run_id`) REFERENCES `creation_runs`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "creation_plan_proposals_target" CHECK("creation_plan_proposals"."target_kind" IN ('arc','chapter')),
	CONSTRAINT "creation_plan_proposals_status" CHECK("creation_plan_proposals"."status" IN ('pending','accepted','rejected')),
	CONSTRAINT "creation_plan_proposals_json" CHECK(json_valid("creation_plan_proposals"."value_json"))
);
--> statement-breakpoint
CREATE INDEX `idx_creation_plan_proposals_work_status` ON `creation_plan_proposals` (`work_id`,`status`);--> statement-breakpoint
CREATE TABLE `creation_review_findings` (
	`id` text PRIMARY KEY NOT NULL,
	`work_id` text NOT NULL,
	`chapter_id` text NOT NULL,
	`candidate_id` text NOT NULL,
	`run_id` text NOT NULL,
	`skill` text NOT NULL,
	`category` text NOT NULL,
	`title` text NOT NULL,
	`explanation` text NOT NULL,
	`suggestion` text DEFAULT '' NOT NULL,
	`quote_text` text NOT NULL,
	`quote_start` integer,
	`quote_end` integer,
	`status` text DEFAULT 'open' NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`work_id`) REFERENCES `works`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`chapter_id`) REFERENCES `chapters`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`candidate_id`) REFERENCES `creation_candidates`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`run_id`) REFERENCES `creation_runs`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "creation_review_findings_skill" CHECK("creation_review_findings"."skill" IN ('voice-guardian','de-ai-prose-editor')),
	CONSTRAINT "creation_review_findings_status" CHECK("creation_review_findings"."status" IN ('open','handled','ignored','false_positive')),
	CONSTRAINT "creation_review_findings_quote" CHECK(length(trim("creation_review_findings"."quote_text")) BETWEEN 1 AND 5000)
);
--> statement-breakpoint
CREATE INDEX `idx_creation_review_findings_candidate_status` ON `creation_review_findings` (`candidate_id`,`status`);--> statement-breakpoint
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
	CONSTRAINT "creation_runs_skill" CHECK("creation_runs"."skill" IN ('arc-planner','chapter-planner','scene-drafter','review','targeted-reviser','memory-steward')),
	CONSTRAINT "creation_runs_status" CHECK("creation_runs"."status" IN ('running','completed','cancelled','failed')),
	CONSTRAINT "creation_runs_json" CHECK(json_valid("creation_runs"."scope_json") AND ("creation_runs"."context_manifest_json" IS NULL OR json_valid("creation_runs"."context_manifest_json"))),
	CONSTRAINT "creation_runs_counts" CHECK("creation_runs"."processed" >= 0 AND "creation_runs"."total" >= 0 AND ("creation_runs"."estimated_requests" IS NULL OR "creation_runs"."estimated_requests" >= 0))
);
--> statement-breakpoint
CREATE INDEX `idx_creation_runs_work_status` ON `creation_runs` (`work_id`,`status`);--> statement-breakpoint
CREATE TABLE `creation_scenes` (
	`id` text PRIMARY KEY NOT NULL,
	`chapter_plan_id` text NOT NULL,
	`work_id` text NOT NULL,
	`chapter_id` text NOT NULL,
	`title` text DEFAULT '' NOT NULL,
	`goal` text DEFAULT '' NOT NULL,
	`obstacle` text DEFAULT '' NOT NULL,
	`turn` text DEFAULT '' NOT NULL,
	`result` text DEFAULT '' NOT NULL,
	`target_words` integer,
	`entity_ids_json` text DEFAULT '[]' NOT NULL,
	`threads_json` text DEFAULT '[]' NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer,
	FOREIGN KEY (`chapter_plan_id`) REFERENCES `creation_chapter_plans`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`work_id`) REFERENCES `works`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`chapter_id`) REFERENCES `chapters`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "creation_scenes_order_non_negative" CHECK("creation_scenes"."sort_order" >= 0),
	CONSTRAINT "creation_scenes_json" CHECK(json_valid("creation_scenes"."entity_ids_json") AND json_valid("creation_scenes"."threads_json"))
);
--> statement-breakpoint
CREATE INDEX `idx_creation_scenes_plan_order` ON `creation_scenes` (`chapter_plan_id`,`sort_order`);--> statement-breakpoint
CREATE INDEX `idx_creation_scenes_chapter` ON `creation_scenes` (`chapter_id`);