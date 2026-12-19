CREATE VIRTUAL TABLE `search_fts` USING fts5(
	`doc_type` UNINDEXED,
	`work_id` UNINDEXED,
	`volume_id` UNINDEXED,
	`chapter_id` UNINDEXED,
	`title`,
	`body`,
	`chapter_outline`,
	`work_outline`,
	tokenize = 'trigram'
);
