CREATE TABLE `chapter_snapshots` (
	`id` text PRIMARY KEY NOT NULL,
	`chapter_id` text NOT NULL,
	`kind` text NOT NULL,
	`title` text NOT NULL,
	`content_json` text NOT NULL,
	`word_count` integer NOT NULL,
	`note` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`chapter_id`) REFERENCES `chapters`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "chapter_snapshots_kind_valid" CHECK("chapter_snapshots"."kind" IN ('auto', 'manual', 'pre_restore')),
	CONSTRAINT "chapter_snapshots_content_valid_json" CHECK(json_valid("chapter_snapshots"."content_json")),
	CONSTRAINT "chapter_snapshots_word_count_non_negative" CHECK("chapter_snapshots"."word_count" >= 0)
);
--> statement-breakpoint
CREATE INDEX `idx_chapter_snapshots_chapter_created` ON `chapter_snapshots` (`chapter_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_chapter_snapshots_chapter_kind` ON `chapter_snapshots` (`chapter_id`,`kind`,`created_at`);--> statement-breakpoint
ALTER TABLE `chapters` ADD `deleted_at` integer;--> statement-breakpoint
CREATE INDEX `idx_chapters_deleted_at` ON `chapters` (`deleted_at`);--> statement-breakpoint
ALTER TABLE `volumes` ADD `deleted_at` integer;--> statement-breakpoint
CREATE INDEX `idx_volumes_deleted_at` ON `volumes` (`deleted_at`);--> statement-breakpoint
ALTER TABLE `works` ADD `deleted_at` integer;--> statement-breakpoint
CREATE INDEX `idx_works_deleted_at` ON `works` (`deleted_at`);