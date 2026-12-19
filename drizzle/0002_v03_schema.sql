CREATE TABLE `plot_thread_chapters` (
	`thread_id` text NOT NULL,
	`chapter_id` text NOT NULL,
	PRIMARY KEY(`thread_id`, `chapter_id`),
	FOREIGN KEY (`thread_id`) REFERENCES `plot_threads`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`chapter_id`) REFERENCES `chapters`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_plot_thread_chapters_chapter` ON `plot_thread_chapters` (`chapter_id`);--> statement-breakpoint
CREATE TABLE `plot_threads` (
	`id` text PRIMARY KEY NOT NULL,
	`work_id` text NOT NULL,
	`name` text NOT NULL,
	`type` text NOT NULL,
	`status` text NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`work_id`) REFERENCES `works`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "plot_threads_name_not_blank" CHECK(length(trim("plot_threads"."name")) > 0),
	CONSTRAINT "plot_threads_type_status_valid" CHECK(("plot_threads"."type" = 'plot_thread' AND "plot_threads"."status" IN ('not_started', 'in_progress', 'resolved')) OR ("plot_threads"."type" = 'foreshadowing' AND "plot_threads"."status" IN ('not_planted', 'planted', 'paid_off')))
);
--> statement-breakpoint
CREATE INDEX `idx_plot_threads_work_updated` ON `plot_threads` (`work_id`,`updated_at`);--> statement-breakpoint
CREATE INDEX `idx_plot_threads_work_type_status` ON `plot_threads` (`work_id`,`type`,`status`);--> statement-breakpoint
CREATE TABLE `search_index_meta` (
	`id` integer PRIMARY KEY NOT NULL,
	`version` integer NOT NULL,
	`rebuilt_at` integer NOT NULL,
	CONSTRAINT "search_index_meta_single_row" CHECK("search_index_meta"."id" = 1)
);
--> statement-breakpoint
CREATE TABLE `search_index_queue` (
	`entity_type` text NOT NULL,
	`entity_id` text NOT NULL,
	PRIMARY KEY(`entity_type`, `entity_id`),
	CONSTRAINT "search_index_queue_entity_type_valid" CHECK("search_index_queue"."entity_type" IN ('chapter', 'work_outline'))
);
--> statement-breakpoint
ALTER TABLE `chapters` ADD `status` text DEFAULT 'draft' NOT NULL CHECK("status" IN ('draft', 'needs_revision', 'completed', 'published'));--> statement-breakpoint
ALTER TABLE `chapters` ADD `outline` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `works` ADD `outline` text DEFAULT '' NOT NULL;
