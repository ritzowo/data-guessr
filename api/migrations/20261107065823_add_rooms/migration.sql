CREATE TABLE `rooms` (
	`id` text PRIMARY KEY,
	`owner_id` text NOT NULL,
	`mode` text NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT `fk_rooms_owner_id_users_id_fk` FOREIGN KEY (`owner_id`) REFERENCES `users`(`id`)
);
--> statement-breakpoint
CREATE INDEX `rooms_owner_id_idx` ON `rooms` (`owner_id`);