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
INSERT INTO `__new_writing_sessions`("id", "hud_session_id", "work_id", "chapter_id", "day", "started_at", "ended_at", "effective_seconds", "net_chars", "ai_chars", "updated_at") SELECT "id", "hud_session_id", "work_id", "chapter_id", "day", "started_at", "ended_at", "effective_seconds", "net_chars", "ai_chars", "updated_at" FROM `writing_sessions`;--> statement-breakpoint
DROP TABLE `writing_sessions`;--> statement-breakpoint
ALTER TABLE `__new_writing_sessions` RENAME TO `writing_sessions`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `idx_writing_sessions_day` ON `writing_sessions` (`day`);--> statement-breakpoint
CREATE INDEX `idx_writing_sessions_work_day` ON `writing_sessions` (`work_id`,`day`);--> statement-breakpoint
CREATE INDEX `idx_writing_sessions_hud` ON `writing_sessions` (`hud_session_id`);