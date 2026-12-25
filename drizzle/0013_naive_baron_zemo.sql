PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_setting_entities` (
	`id` text PRIMARY KEY NOT NULL,
	`work_id` text NOT NULL,
	`type` text NOT NULL,
	`name` text NOT NULL,
	`summary` text DEFAULT '' NOT NULL,
	`details` text DEFAULT '' NOT NULL,
	`avatar_file` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`work_id`) REFERENCES `works`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "setting_entities_type_valid" CHECK("__new_setting_entities"."type" IN ('character', 'creature', 'location', 'faction', 'item', 'world_rule')),
	CONSTRAINT "setting_entities_name_length" CHECK(length(trim("__new_setting_entities"."name")) BETWEEN 1 AND 100),
	CONSTRAINT "setting_entities_summary_length" CHECK(length("__new_setting_entities"."summary") <= 500)
);
--> statement-breakpoint
INSERT INTO `__new_setting_entities`("id", "work_id", "type", "name", "summary", "details", "avatar_file", "created_at", "updated_at") SELECT "id", "work_id", "type", "name", "summary", "details", "avatar_file", "created_at", "updated_at" FROM `setting_entities`;--> statement-breakpoint
DROP TABLE `setting_entities`;--> statement-breakpoint
ALTER TABLE `__new_setting_entities` RENAME TO `setting_entities`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `idx_setting_entities_work_updated` ON `setting_entities` (`work_id`,`updated_at`);