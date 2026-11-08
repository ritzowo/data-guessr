CREATE TABLE `dataset_values` (
	`dataset_id` text NOT NULL,
	`prefecture_id` integer NOT NULL,
	`value` real NOT NULL,
	`rank` integer,
	CONSTRAINT `dataset_values_pk` PRIMARY KEY(`dataset_id`, `prefecture_id`),
	CONSTRAINT `fk_dataset_values_dataset_id_datasets_id_fk` FOREIGN KEY (`dataset_id`) REFERENCES `datasets`(`id`),
	CONSTRAINT "dataset_values_prefecture_id_check" CHECK("prefecture_id" BETWEEN 1 AND 47)
);
--> statement-breakpoint
CREATE TABLE `datasets` (
	`id` text PRIMARY KEY,
	`name` text NOT NULL UNIQUE,
	`note` text NOT NULL,
	`reference_year` text NOT NULL,
	`average` real,
	`source_url` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `dataset_values_prefecture_id_rank_idx` ON `dataset_values` (`prefecture_id`,`rank`);