CREATE TABLE `chapters` (
	`id` text PRIMARY KEY NOT NULL,
	`volume_id` text NOT NULL,
	`title` text NOT NULL,
	`content_json` text NOT NULL,
	`word_count` integer DEFAULT 0 NOT NULL,
	`sort_order` integer NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`volume_id`) REFERENCES `volumes`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "chapters_title_not_blank" CHECK(length(trim("chapters"."title")) > 0),
	CONSTRAINT "chapters_content_valid_json" CHECK(json_valid("chapters"."content_json")),
	CONSTRAINT "chapters_word_count_non_negative" CHECK("chapters"."word_count" >= 0),
	CONSTRAINT "chapters_sort_non_negative" CHECK("chapters"."sort_order" >= 0)
);
--> statement-breakpoint
CREATE INDEX `idx_chapters_volume_order` ON `chapters` (`volume_id`,`sort_order`);--> statement-breakpoint
CREATE TABLE `daily_stats` (
	`day` text PRIMARY KEY NOT NULL,
	`words_delta` integer DEFAULT 0 NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value_json` text NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "settings_value_valid_json" CHECK(json_valid("settings"."value_json"))
);
--> statement-breakpoint
CREATE TABLE `volumes` (
	`id` text PRIMARY KEY NOT NULL,
	`work_id` text NOT NULL,
	`title` text NOT NULL,
	`sort_order` integer NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`work_id`) REFERENCES `works`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "volumes_title_not_blank" CHECK(length(trim("volumes"."title")) > 0),
	CONSTRAINT "volumes_sort_non_negative" CHECK("volumes"."sort_order" >= 0)
);
--> statement-breakpoint
CREATE INDEX `idx_volumes_work_order` ON `volumes` (`work_id`,`sort_order`);--> statement-breakpoint
CREATE TABLE `work_state` (
	`work_id` text PRIMARY KEY NOT NULL,
	`last_chapter_id` text,
	FOREIGN KEY (`work_id`) REFERENCES `works`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`last_chapter_id`) REFERENCES `chapters`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `works` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`genre` text,
	`synopsis` text DEFAULT '' NOT NULL,
	`target_words` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "works_title_not_blank" CHECK(length(trim("works"."title")) > 0),
	CONSTRAINT "works_target_positive" CHECK("works"."target_words" IS NULL OR "works"."target_words" > 0)
);
--> statement-breakpoint
CREATE INDEX `idx_works_updated_at` ON `works` (`updated_at`);