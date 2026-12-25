CREATE TABLE `agent_messages` (
	`id` text PRIMARY KEY NOT NULL,
	`session_id` text NOT NULL,
	`seq` integer NOT NULL,
	`role` text NOT NULL,
	`content` text NOT NULL,
	`run_id` text,
	`degraded` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`session_id`) REFERENCES `agent_sessions`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "agent_messages_role" CHECK("agent_messages"."role" IN ('user','assistant')),
	CONSTRAINT "agent_messages_content_length" CHECK(length("agent_messages"."content") BETWEEN 1 AND 20000),
	CONSTRAINT "agent_messages_degraded" CHECK("agent_messages"."degraded" IN (0,1)),
	CONSTRAINT "agent_messages_seq" CHECK("agent_messages"."seq" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_agent_messages_session_seq` ON `agent_messages` (`session_id`,`seq`);--> statement-breakpoint
CREATE TABLE `agent_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`session_id` text NOT NULL,
	`work_id` text,
	`intent` text NOT NULL,
	`plan_json` text NOT NULL,
	`status` text NOT NULL,
	`risk` text NOT NULL,
	`total_steps` integer DEFAULT 0 NOT NULL,
	`done_steps` integer DEFAULT 0 NOT NULL,
	`tokens_in` integer DEFAULT 0 NOT NULL,
	`tokens_out` integer DEFAULT 0 NOT NULL,
	`tokens_estimated` integer DEFAULT 0 NOT NULL,
	`error_code` text,
	`created_at` integer NOT NULL,
	`started_at` integer,
	`ended_at` integer,
	FOREIGN KEY (`session_id`) REFERENCES `agent_sessions`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`work_id`) REFERENCES `works`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "agent_runs_status" CHECK("agent_runs"."status" IN ('pending','running','paused','completed','failed','cancelled','interrupted','rolled_back')),
	CONSTRAINT "agent_runs_risk" CHECK("agent_runs"."risk" IN ('low','mid','high')),
	CONSTRAINT "agent_runs_intent" CHECK("agent_runs"."intent" IN ('build_work','write_chapters','rewrite_chapter','diagnose','chat')),
	CONSTRAINT "agent_runs_steps" CHECK("agent_runs"."total_steps" >= 0 AND "agent_runs"."done_steps" >= 0 AND "agent_runs"."done_steps" <= "agent_runs"."total_steps"),
	CONSTRAINT "agent_runs_tokens" CHECK("agent_runs"."tokens_in" >= 0 AND "agent_runs"."tokens_out" >= 0),
	CONSTRAINT "agent_runs_tokens_estimated" CHECK("agent_runs"."tokens_estimated" IN (0,1)),
	CONSTRAINT "agent_runs_plan_json" CHECK(json_valid("agent_runs"."plan_json"))
);
--> statement-breakpoint
CREATE INDEX `idx_agent_runs_session` ON `agent_runs` (`session_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_agent_runs_work_status` ON `agent_runs` (`work_id`,`status`);--> statement-breakpoint
CREATE TABLE `agent_sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`work_id` text,
	`title` text DEFAULT '' NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`message_count` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`last_message_at` integer NOT NULL,
	FOREIGN KEY (`work_id`) REFERENCES `works`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "agent_sessions_status" CHECK("agent_sessions"."status" IN ('active','archived')),
	CONSTRAINT "agent_sessions_message_count" CHECK("agent_sessions"."message_count" >= 0),
	CONSTRAINT "agent_sessions_title_length" CHECK(length("agent_sessions"."title") <= 60)
);
--> statement-breakpoint
CREATE INDEX `idx_agent_sessions_work` ON `agent_sessions` (`work_id`,`updated_at`);--> statement-breakpoint
CREATE INDEX `idx_agent_sessions_updated` ON `agent_sessions` (`updated_at`);--> statement-breakpoint
CREATE TABLE `agent_steps` (
	`id` text PRIMARY KEY NOT NULL,
	`run_id` text NOT NULL,
	`seq` integer NOT NULL,
	`tool` text NOT NULL,
	`args_json` text NOT NULL,
	`level` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`impact_json` text,
	`before_json` text,
	`result_json` text,
	`error_code` text,
	`error_message` text,
	`tokens` integer DEFAULT 0 NOT NULL,
	`attempt` integer DEFAULT 1 NOT NULL,
	`started_at` integer,
	`ended_at` integer,
	FOREIGN KEY (`run_id`) REFERENCES `agent_runs`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "agent_steps_level" CHECK("agent_steps"."level" IN ('read','write','destructive')),
	CONSTRAINT "agent_steps_status" CHECK("agent_steps"."status" IN ('pending','running','succeeded','failed','skipped','cancelled')),
	CONSTRAINT "agent_steps_seq" CHECK("agent_steps"."seq" >= 0),
	CONSTRAINT "agent_steps_attempt" CHECK("agent_steps"."attempt" >= 1),
	CONSTRAINT "agent_steps_tokens" CHECK("agent_steps"."tokens" >= 0),
	CONSTRAINT "agent_steps_args_json" CHECK(json_valid("agent_steps"."args_json")),
	CONSTRAINT "agent_steps_optional_json" CHECK(("agent_steps"."impact_json" IS NULL OR json_valid("agent_steps"."impact_json")) AND ("agent_steps"."before_json" IS NULL OR json_valid("agent_steps"."before_json")) AND ("agent_steps"."result_json" IS NULL OR json_valid("agent_steps"."result_json")))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_agent_steps_run_seq` ON `agent_steps` (`run_id`,`seq`);--> statement-breakpoint
ALTER TABLE `creation_candidates` ADD `agent_run_id` text;--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_writing_sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`hud_session_id` text NOT NULL,
	`work_id` text NOT NULL,
	`chapter_id` text,
	`day` text NOT NULL,
	`started_at` integer NOT NULL,
	`ended_at` integer,
	`effective_seconds` integer DEFAULT 0 NOT NULL,
	`net_chars` integer DEFAULT 0 NOT NULL,
	`ai_chars` integer DEFAULT 0 NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`work_id`) REFERENCES `works`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`chapter_id`) REFERENCES `chapters`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "writing_sessions_day_format" CHECK("__new_writing_sessions"."day" GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
	CONSTRAINT "writing_sessions_effective_non_negative" CHECK("__new_writing_sessions"."effective_seconds" >= 0),
	CONSTRAINT "writing_sessions_started_positive" CHECK("__new_writing_sessions"."started_at" > 0),
	CONSTRAINT "writing_sessions_ended_after_start" CHECK("__new_writing_sessions"."ended_at" IS NULL OR "__new_writing_sessions"."ended_at" >= "__new_writing_sessions"."started_at"),
	CONSTRAINT "writing_sessions_ai_chars_non_negative" CHECK("__new_writing_sessions"."ai_chars" >= 0),
	CONSTRAINT "writing_sessions_ai_chars_within_net" CHECK("__new_writing_sessions"."ai_chars" <= max("__new_writing_sessions"."net_chars", 0))
);
--> statement-breakpoint
INSERT INTO `__new_writing_sessions`("id", "hud_session_id", "work_id", "chapter_id", "day", "started_at", "ended_at", "effective_seconds", "net_chars", "ai_chars", "updated_at") SELECT "id", "hud_session_id", "work_id", "chapter_id", "day", "started_at", "ended_at", "effective_seconds", "net_chars", 0, "updated_at" FROM `writing_sessions`;--> statement-breakpoint
DROP TABLE `writing_sessions`;--> statement-breakpoint
ALTER TABLE `__new_writing_sessions` RENAME TO `writing_sessions`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `idx_writing_sessions_day` ON `writing_sessions` (`day`);--> statement-breakpoint
CREATE INDEX `idx_writing_sessions_work_day` ON `writing_sessions` (`work_id`,`day`);--> statement-breakpoint
CREATE INDEX `idx_writing_sessions_hud` ON `writing_sessions` (`hud_session_id`);