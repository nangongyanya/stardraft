CREATE TABLE `custom_sensitive_terms` (
	`term_key` text PRIMARY KEY NOT NULL,
	`term` text NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT "custom_sensitive_terms_term_length" CHECK(length(trim("custom_sensitive_terms"."term")) BETWEEN 1 AND 32),
	CONSTRAINT "custom_sensitive_terms_term_single_line" CHECK(instr("custom_sensitive_terms"."term", char(10)) = 0 AND instr("custom_sensitive_terms"."term", char(13)) = 0)
);
--> statement-breakpoint
CREATE TABLE `daily_goal_history` (
	`day` text PRIMARY KEY NOT NULL,
	`goal` integer,
	`updated_at` integer NOT NULL,
	CONSTRAINT "daily_goal_history_goal_positive" CHECK("daily_goal_history"."goal" IS NULL OR "daily_goal_history"."goal" > 0),
	CONSTRAINT "daily_goal_history_day_format" CHECK("daily_goal_history"."day" GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]')
);
--> statement-breakpoint
CREATE TABLE `material_tags` (
	`material_id` text NOT NULL,
	`tag` text NOT NULL,
	`sort_order` integer NOT NULL,
	PRIMARY KEY(`material_id`, `tag`),
	FOREIGN KEY (`material_id`) REFERENCES `materials`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "material_tags_tag_length" CHECK(length(trim("material_tags"."tag")) BETWEEN 1 AND 20),
	CONSTRAINT "material_tags_sort_non_negative" CHECK("material_tags"."sort_order" >= 0)
);
--> statement-breakpoint
CREATE INDEX `idx_material_tags_tag` ON `material_tags` (`tag`,`material_id`);--> statement-breakpoint
CREATE TABLE `materials` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`body` text NOT NULL,
	`source` text DEFAULT '' NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "materials_title_length" CHECK(length(trim("materials"."title")) BETWEEN 1 AND 100),
	CONSTRAINT "materials_body_length" CHECK(length(trim("materials"."body")) BETWEEN 1 AND 5000),
	CONSTRAINT "materials_source_length" CHECK(length("materials"."source") <= 200)
);
--> statement-breakpoint
CREATE INDEX `idx_materials_updated_at` ON `materials` (`updated_at`,`id`);