CREATE TABLE `ai_generation_applications` (
	`generation_id` text PRIMARY KEY NOT NULL,
	`work_id` text NOT NULL,
	`chapter_id` text NOT NULL,
	`target_kind` text NOT NULL,
	`before_text` text NOT NULL,
	`after_text` text NOT NULL,
	`after_from` integer,
	`after_to` integer,
	`applied_at` integer NOT NULL,
	`reverted_at` integer,
	FOREIGN KEY (`generation_id`) REFERENCES `ai_generations`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "ai_generation_applications_kind" CHECK("ai_generation_applications"."target_kind" IN ('body','outline')),
	CONSTRAINT "ai_generation_applications_range" CHECK(("ai_generation_applications"."target_kind" = 'outline' AND "ai_generation_applications"."after_from" IS NULL AND "ai_generation_applications"."after_to" IS NULL) OR ("ai_generation_applications"."target_kind" = 'body' AND "ai_generation_applications"."after_from" >= 0 AND "ai_generation_applications"."after_to" > "ai_generation_applications"."after_from")),
	CONSTRAINT "ai_generation_applications_reverted_at" CHECK("ai_generation_applications"."reverted_at" IS NULL OR "ai_generation_applications"."reverted_at" >= "ai_generation_applications"."applied_at")
);
--> statement-breakpoint
CREATE TABLE `ai_generations` (
	`id` text PRIMARY KEY NOT NULL,
	`work_id` text,
	`chapter_id` text,
	`chapter_title` text DEFAULT '' NOT NULL,
	`capability` text NOT NULL,
	`provider_name` text NOT NULL,
	`model` text NOT NULL,
	`template_id` text,
	`template_name` text NOT NULL,
	`template_text` text NOT NULL,
	`instruction` text DEFAULT '' NOT NULL,
	`context_json` text NOT NULL,
	`context_chars` integer NOT NULL,
	`context_limit` integer NOT NULL,
	`template_chars` integer NOT NULL,
	`instruction_chars` integer NOT NULL,
	`rendered_prompt` text NOT NULL,
	`target_json` text,
	`status` text NOT NULL,
	`output_text` text DEFAULT '' NOT NULL,
	`usage_prompt_tokens` integer,
	`usage_completion_tokens` integer,
	`usage_total_tokens` integer,
	`error_code` text,
	`error_message` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`completed_at` integer,
	FOREIGN KEY (`work_id`) REFERENCES `works`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`chapter_id`) REFERENCES `chapters`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "ai_generations_capability" CHECK("ai_generations"."capability" IN ('continue','expand','condense','polish','names','chapter_outline','chapter_body')),
	CONSTRAINT "ai_generations_status" CHECK("ai_generations"."status" IN ('running','completed','cancelled','failed')),
	CONSTRAINT "ai_generations_context_chars" CHECK("ai_generations"."context_chars" >= 0),
	CONSTRAINT "ai_generations_context_limit" CHECK("ai_generations"."context_limit" >= 0),
	CONSTRAINT "ai_generations_template_chars" CHECK("ai_generations"."template_chars" >= 0),
	CONSTRAINT "ai_generations_instruction_chars" CHECK("ai_generations"."instruction_chars" >= 0),
	CONSTRAINT "ai_generations_usage_non_negative" CHECK(("ai_generations"."usage_prompt_tokens" IS NULL OR "ai_generations"."usage_prompt_tokens" >= 0) AND ("ai_generations"."usage_completion_tokens" IS NULL OR "ai_generations"."usage_completion_tokens" >= 0) AND ("ai_generations"."usage_total_tokens" IS NULL OR "ai_generations"."usage_total_tokens" >= 0)),
	CONSTRAINT "ai_generations_context_json" CHECK(json_valid("ai_generations"."context_json")),
	CONSTRAINT "ai_generations_target_json" CHECK("ai_generations"."target_json" IS NULL OR json_valid("ai_generations"."target_json"))
);
--> statement-breakpoint
CREATE INDEX `idx_ai_generations_work_created` ON `ai_generations` (`work_id`,`created_at`,`id`);--> statement-breakpoint
CREATE TABLE `ai_prompt_templates` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`capability` text NOT NULL,
	`prompt_text` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "ai_prompt_templates_name_length" CHECK(length(trim("ai_prompt_templates"."name")) BETWEEN 1 AND 60),
	CONSTRAINT "ai_prompt_templates_capability" CHECK("ai_prompt_templates"."capability" IN ('continue','expand','condense','polish','names','chapter_outline','chapter_body')),
	CONSTRAINT "ai_prompt_templates_prompt_length" CHECK(length(trim("ai_prompt_templates"."prompt_text")) BETWEEN 1 AND 8000)
);
--> statement-breakpoint
CREATE TABLE `ai_providers` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`base_url` text NOT NULL,
	`model` text NOT NULL,
	`api_key_ciphertext` blob,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "ai_providers_name_length" CHECK(length(trim("ai_providers"."name")) BETWEEN 1 AND 40),
	CONSTRAINT "ai_providers_base_url_length" CHECK(length(trim("ai_providers"."base_url")) BETWEEN 1 AND 2048),
	CONSTRAINT "ai_providers_model_length" CHECK(length(trim("ai_providers"."model")) BETWEEN 1 AND 200)
);
