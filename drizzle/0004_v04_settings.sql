CREATE TABLE `character_relationships` (
	`id` text PRIMARY KEY NOT NULL,
	`work_id` text NOT NULL,
	`character_low_id` text NOT NULL,
	`character_high_id` text NOT NULL,
	`name` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`work_id`) REFERENCES `works`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`character_low_id`) REFERENCES `setting_entities`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`character_high_id`) REFERENCES `setting_entities`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "character_relationships_distinct_pair" CHECK("character_relationships"."character_low_id" <> "character_relationships"."character_high_id"),
	CONSTRAINT "character_relationships_name_length" CHECK(length(trim("character_relationships"."name")) BETWEEN 1 AND 100)
);
--> statement-breakpoint
CREATE INDEX `idx_character_relationships_work_updated` ON `character_relationships` (`work_id`,`updated_at`);--> statement-breakpoint
CREATE INDEX `idx_character_relationships_low` ON `character_relationships` (`character_low_id`);--> statement-breakpoint
CREATE INDEX `idx_character_relationships_high` ON `character_relationships` (`character_high_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `uq_character_relationships_pair_name` ON `character_relationships` (`work_id`,`character_low_id`,`character_high_id`,`name`);--> statement-breakpoint
CREATE TABLE `setting_entities` (
	`id` text PRIMARY KEY NOT NULL,
	`work_id` text NOT NULL,
	`type` text NOT NULL,
	`name` text NOT NULL,
	`summary` text DEFAULT '' NOT NULL,
	`details` text DEFAULT '' NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`work_id`) REFERENCES `works`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "setting_entities_type_valid" CHECK("setting_entities"."type" IN ('character', 'location', 'faction', 'item', 'world_rule')),
	CONSTRAINT "setting_entities_name_length" CHECK(length(trim("setting_entities"."name")) BETWEEN 1 AND 100),
	CONSTRAINT "setting_entities_summary_length" CHECK(length("setting_entities"."summary") <= 500)
);
--> statement-breakpoint
CREATE INDEX `idx_setting_entities_work_updated` ON `setting_entities` (`work_id`,`updated_at`);--> statement-breakpoint
CREATE TABLE `setting_entity_aliases` (
	`entity_id` text NOT NULL,
	`alias` text NOT NULL,
	`sort_order` integer NOT NULL,
	PRIMARY KEY(`entity_id`, `alias`),
	FOREIGN KEY (`entity_id`) REFERENCES `setting_entities`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "setting_entity_aliases_name_length" CHECK(length(trim("setting_entity_aliases"."alias")) BETWEEN 1 AND 100),
	CONSTRAINT "setting_entity_aliases_sort_non_negative" CHECK("setting_entity_aliases"."sort_order" >= 0)
);
--> statement-breakpoint
CREATE INDEX `idx_setting_entity_aliases_order` ON `setting_entity_aliases` (`entity_id`,`sort_order`);--> statement-breakpoint
CREATE TABLE `setting_entity_chapters` (
	`entity_id` text NOT NULL,
	`chapter_id` text NOT NULL,
	PRIMARY KEY(`entity_id`, `chapter_id`),
	FOREIGN KEY (`entity_id`) REFERENCES `setting_entities`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`chapter_id`) REFERENCES `chapters`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_setting_entity_chapters_chapter` ON `setting_entity_chapters` (`chapter_id`);--> statement-breakpoint
CREATE TABLE `setting_entity_tags` (
	`entity_id` text NOT NULL,
	`tag` text NOT NULL,
	`sort_order` integer NOT NULL,
	PRIMARY KEY(`entity_id`, `tag`),
	FOREIGN KEY (`entity_id`) REFERENCES `setting_entities`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "setting_entity_tags_length" CHECK(length(trim("setting_entity_tags"."tag")) BETWEEN 1 AND 20),
	CONSTRAINT "setting_entity_tags_sort_non_negative" CHECK("setting_entity_tags"."sort_order" >= 0)
);
--> statement-breakpoint
CREATE INDEX `idx_setting_entity_tags_order` ON `setting_entity_tags` (`entity_id`,`sort_order`);--> statement-breakpoint
CREATE TABLE `timeline_event_chapters` (
	`event_id` text NOT NULL,
	`chapter_id` text NOT NULL,
	PRIMARY KEY(`event_id`, `chapter_id`),
	FOREIGN KEY (`event_id`) REFERENCES `timeline_events`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`chapter_id`) REFERENCES `chapters`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_timeline_event_chapters_chapter` ON `timeline_event_chapters` (`chapter_id`);--> statement-breakpoint
CREATE TABLE `timeline_events` (
	`id` text PRIMARY KEY NOT NULL,
	`work_id` text NOT NULL,
	`title` text NOT NULL,
	`time_label` text DEFAULT '' NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`sort_order` integer NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`work_id`) REFERENCES `works`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "timeline_events_title_length" CHECK(length(trim("timeline_events"."title")) BETWEEN 1 AND 100),
	CONSTRAINT "timeline_events_time_label_length" CHECK(length("timeline_events"."time_label") <= 50),
	CONSTRAINT "timeline_events_sort_non_negative" CHECK("timeline_events"."sort_order" >= 0)
);
--> statement-breakpoint
CREATE INDEX `idx_timeline_events_work_order` ON `timeline_events` (`work_id`,`sort_order`,`id`);