CREATE TABLE `writing_sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`hud_session_id` text NOT NULL,
	`work_id` text NOT NULL,
	`chapter_id` text,
	`day` text NOT NULL,
	`started_at` integer NOT NULL,
	`ended_at` integer,
	`effective_seconds` integer DEFAULT 0 NOT NULL,
	`net_chars` integer DEFAULT 0 NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`work_id`) REFERENCES `works`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`chapter_id`) REFERENCES `chapters`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "writing_sessions_day_format" CHECK("writing_sessions"."day" GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
	CONSTRAINT "writing_sessions_effective_non_negative" CHECK("writing_sessions"."effective_seconds" >= 0),
	CONSTRAINT "writing_sessions_started_positive" CHECK("writing_sessions"."started_at" > 0),
	CONSTRAINT "writing_sessions_ended_after_start" CHECK("writing_sessions"."ended_at" IS NULL OR "writing_sessions"."ended_at" >= "writing_sessions"."started_at")
);
--> statement-breakpoint
CREATE INDEX `idx_writing_sessions_day` ON `writing_sessions` (`day`);--> statement-breakpoint
CREATE INDEX `idx_writing_sessions_work_day` ON `writing_sessions` (`work_id`,`day`);--> statement-breakpoint
CREATE INDEX `idx_writing_sessions_hud` ON `writing_sessions` (`hud_session_id`);